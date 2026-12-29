import {orders} from "./filters.js";
import {normalizeSyntax} from "./query.js";

const mode = {supported:"p",recommended:"rp",best:"bp"};
const kind = {all:"",base:"!x",expansion:"扩展"};
const integer = (minimum,maximum,description) => ({type:"integer",minimum,maximum,description});
const choice = (values,description) => ({type:"string",enum:values,description});
const object = (properties,required = []) => ({type:"object",properties,required,additionalProperties:false});
const search = {
  name:"bbgs_search",title:"检索桌游",
  description:"检索公开的 BoardGameGeek 桌游目录，返回匹配总数 count、资料不足数 unknown、每页最多 24 款游戏和可打开的 url。请把用户需求转成参数。未指定玩家偏好时用 supported。不能查询本机清单。",
  inputSchema:object({
    players:integer(1,999,"人数"),
    playerMode:choice(Object.keys(mode),"supported 规则支持，recommended 玩家推荐，best 玩家票选最佳。与 players 一起用。"),
    maxMinutes:integer(1,99999,"最长游戏时间上限，单位为分钟"),
    kind:choice(Object.keys(kind),"all 全部（默认），base 本体，expansion 扩展"),
    query:{type:"string",maxLength:960,description:'可选的 BBGS 条件，与其他参数同时满足。空格表示同时满足，| 表示任选，! 排除。例子有 r<=100 s>=7 w<3、合作|推理、c:动物 m:手牌管理、n:"Ark Nova"、id:342942、d:"Martin Wallace"（设计师）、a:Loic（艺术家）、pub:Asmodee（各版本出版社）、首发:SM社（根据首年版本和署名顺序推测）。'},
    sort:choice([...orders.keys()],[...orders].map(([key,title]) => key+" "+title).join("，")),
    page:integer(1,100000,"从 1 开始，默认第 1 页"),
  }),
};
const comment = {type:"string",description:"可选短评，最多 140 个可见字符，可换行。保留原评或按用户要求据实概括原文，不编造评价。"};
function listSchema(extra = {}) {
  return object({
    title:{type:"string",minLength:1,maxLength:80,description:"清单标题"},
    games:{type:"array",minItems:1,maxItems:100,items:object({
      name:{type:"string",minLength:1,maxLength:240,description:"准确的游戏名、原名或别名，不附加书名号、人数或说明"},
      id:integer(1,2147483647,"BGG 条目 ID"),
      year:integer(-10000,9999,"出版年份，重名时可用来区分"),
      ...extra,
    })},
  },["title","games"]);
}
const list = {
  name:"bbgs_preview_list",title:"核对游戏并预览清单",
  description:"将外部名单与 BBGS 公开目录核对。每项提供 name 或已知的 BGG id，可附 year。按原顺序报告重名、缺失、冲突和重复。不要猜 ID。遇到歧义请向用户确认后重新核对。全部明确后提供只读 previewURL，用户打开后可自行保存。不会读取或写入本机清单。",
  inputSchema:listSchema(),
};
const prepare = {
  name:"bbgs_prepare_list_import",title:"预览待导入的清单和短评",
  description:"用户要在 BBGS 导入外部名单时使用。每批 1 至 100 项，每项提供 name 或核实过的 BGG id，可附 year 和 comment。遇到重名、缺失、信息或短评冲突时，按 row 向用户核对后再提交整批。previewOpened 为 true 仅表示已在当前页打开预览。请让用户自行确认保存，不代点、不声称已保存。用户要求表格时直接交付表格。",
  inputSchema:listSchema({comment}),
};

// Do not depend on the browser implementing every JSON Schema constraint.
function validate(value,schema,field = "参数") {
  const invalid = () => { throw new Error(field + " 不符合工具参数要求。"); };
  switch (schema.type) {
    case "object":
      if (!value || typeof value !== "object" || Array.isArray(value)) invalid();
      for (const key of schema.required) if (!Object.prototype.hasOwnProperty.call(value,key)) throw new Error("请提供 " + key);
      for (const key of Object.keys(value)) {
        if (!Object.prototype.hasOwnProperty.call(schema.properties,key)) invalid();
        validate(value[key],schema.properties[key],key);
      }
      break;
    case "array":
      if (!Array.isArray(value) || value.length < schema.minItems || value.length > schema.maxItems) invalid();
      for (const item of value) validate(item,schema.items,field);
      break;
    case "integer":
      if (!Number.isSafeInteger(value) || value < schema.minimum || value > schema.maximum) invalid();
      break;
    case "string":
      // reviewOf counts graphemes and permits line breaks in comments.
      if (schema === comment) {
        if (typeof value !== "string") invalid();
        break;
      }
      if (typeof value !== "string" || (schema.enum && !schema.enum.includes(value)) ||
          (schema.minLength && !value.trim()) || value.length > schema.maxLength * 2 ||
          [...value].length > schema.maxLength || /[\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069\ud800-\udfff]/u.test(value))
        invalid();
  }
}

export function toolsFor(run, base, previewImport) {
  const home = new URL(base);
  home.username = home.password = home.search = home.hash = "";
  function tool(spec, execute) {
    return {...spec,annotations:{readOnlyHint:spec !== prepare,untrustedContentHint:true},async execute(args,options) {
      try {
        validate(args,spec.inputSchema);
        const signal = AbortSignal.timeout(30000);
        const active = options?.signal ? AbortSignal.any([signal,options.signal]) : signal;
        active.throwIfAborted();
        return await execute(args,active);
      } catch (error) {
        if (error.name === "AbortError") return {error:"已取消。"};
        if (error.name === "TimeoutError") return {error:"加载超时，请稍后再试。"};
        return {error:error.message};
      }
    }};
  }
  function match(games,signal) {
    // Only catalog fields go to the worker. Keep comments on the page.
    const rows = games.map(({name,id,year}) => {
      if (!name && !id) throw new Error("每款游戏需要提供 name 或 BGG id。");
      return {name:name?.trim(),id,year};
    });
    return run({games:rows},signal);
  }
  return [
    tool(search, async ({query="",players,playerMode,maxMinutes,kind:type="all",sort="rank",page=1},signal) => {
      if (playerMode && !players) throw new Error("请同时提供 players。");
      const q = [players && mode[playerMode ?? "supported"] + players, maxMinutes && maxMinutes + "m",
        kind[type], normalizeSyntax(query.trim())].filter(Boolean).join(" ");
      const result = await run({q,sort,page},signal);
      const url = new URL(home);
      const params = new URLSearchParams();
      if (q) params.set("q",q);
      if (sort !== "rank") params.set("sort",sort);
      if (result.page > 1) params.set("page",result.page);
      url.hash = params.toString();
      return {q,sort,url:url.href,...result};
    }),
    tool(list, async ({title,games},signal) => {
      const {ids,items,unresolved} = await match(games,signal);
      const result = {items,unresolved,unique:ids.length,saved:false};
      if (!unresolved) {
        const {makeShareURL} = await import("./share.js");
        signal.throwIfAborted();
        result.previewURL = await makeShareURL({type:"list",title:title.trim(),groups:[ids]},home.href);
      }
      return result;
    }),
    tool(prepare, async (args,signal) => {
      const {prepareImport} = await import("./agent-import.js");
      signal.throwIfAborted();
      return prepareImport(args,match,previewImport,signal);
    }),
  ];
}

function ask(worker,job,signal) {
  return new Promise((resolve,reject) => {
    const {port1,port2} = new MessageChannel();
    const stop = () => { port1.close(); reject(signal.reason); };
    port1.onmessage = ({data}) => {
      signal.removeEventListener("abort",stop);
      port1.close();
      if (data.error) reject(new Error(data.error));
      else resolve(data);
    };
    signal.addEventListener("abort",stop,{once:true});
    worker.postMessage({type:"agent",job,port:port2},[port2]);
  });
}

export function register(context,{worker,load,failures,urls,library}) {
  const waiting = new Set();
  function ready(part,signal) {
    signal.throwIfAborted();
    const state = document.documentElement.dataset;
    const satisfied = () => {
      if (part === "top") return !!state.index && state.index !== "top-head";
      if (part === "rest") return state.index === "full";
      if (part === "top-tail") return !urls["top-tail"] || state.index === "top" || state.index === "full";
      return state[part] === "ready";
    };
    if (satisfied()) return;
    const failed = () => new Error("目录加载失败，请在页面重试。");
    const catalogPart = part === "top" || part === "rest" || part === "top-tail";
    const broken = () => failures.has("worker") || failures.has(part) ||
      (catalogPart && (failures.has("top") || failures.has("top-tail")));
    if (!urls[part] || broken()) throw failed();
    return new Promise((resolve,reject) => {
      const stop = () => { waiting.delete(check); reject(signal.reason); };
      function check(key,ok) {
        // app.js reports after dataset and failures settle.
        const keep = ok
          ? key === part || (catalogPart && (key === "top" || key === "top-tail" || key === "rest"))
          : key === "worker" || key === part || (catalogPart && (key === "top" || key === "top-tail"));
        if (!keep || (ok && !satisfied())) return;
        waiting.delete(check);
        signal.removeEventListener("abort",stop);
        if (ok) resolve();
        else reject(failed());
      }
      waiting.add(check);
      signal.addEventListener("abort",stop,{once:true});
      load(part);
      if ((part === "top" || part === "rest") && urls["top-tail"]) load("top-tail","high");
    });
  }
  async function run(job,signal) {
    await ready("top",signal);
    await ready("rest",signal);
    const loaded = new Set();
    for (;;) {
      signal.throwIfAborted();
      const result = await ask(worker,job,signal);
      if (!result.need) return result;
      if (loaded.has(result.need)) throw new Error("检索资料不完整，请重试。");
      loaded.add(result.need);
      await ready(result.need,signal);
    }
  }
  // Some trial builds return a promise, others register synchronously.
  for (const tool of toolsFor(run,location.origin + location.pathname,library.previewImport))
    Promise.resolve().then(() => context.registerTool(tool)).catch(() => {});
  return (part,ok) => { for (const report of waiting) report(part,ok); };
}
