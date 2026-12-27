// node benchmark/personal-web.mjs [--smoke] [--json] [--delay-vault] [--distinct] [--pick]
// Test the existing static deployment without rebuilding it. All probes and
// synthetic list memberships are confined to disposable Chromium contexts.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {cpus} from "node:os";
import {join} from "node:path";
import {parseArgs} from "node:util";
import {chromium} from "playwright";
import {serve} from "../web/serve.mjs";
import {reference} from "./ui-probe.mjs";
import {mergeTop} from "../web/engine.js";

const {values:args} = parseArgs({options:{
  smoke:{type:"boolean"},json:{type:"boolean"},"delay-vault":{type:"boolean"},distinct:{type:"boolean"},pick:{type:"boolean"},
}});
const changes = args.smoke ? 6 : 100;
const {meta,urls,sizes} = JSON.parse(readFileSync(".benchmark/web-dist.json"));
for (const path of Object.values(urls)) assert.match(path,/^\.\/data\/[a-z0-9-]+\.[a-f0-9]+\.json$/);
const data = key => JSON.parse(readFileSync(join("dist",urls[key])));
const rawTop = data("top"), top = urls["top-tail"] ? mergeTop(rawTop, data("top-tail")) : rawTop, rest = data("rest");
if (urls["rest-extra"]) rest.extra = data("rest-extra");
assert.equal(top.id.length,meta.top);
assert.equal(top.id.length+rest.id.length,meta.total);

// Match the seeded 1k and 10k samples in benchmark/personal.mjs. Half of the
// games in lists are from the tail and 60% of them are in @已玩.
let seed = 0xbb65;
function shuffle(ids) {
  const copy = ids.slice();
  for (let i = copy.length-1; i > 0; i--) {
    seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
    const j = (seed >>> 0) % (i+1);
    [copy[i],copy[j]] = [copy[j],copy[i]];
  }
  return copy;
}
const sources = [shuffle(top.id),shuffle(rest.id)];
const labels = [["已玩"],["已玩"],["已玩","周末"],["周末"],["收藏"]];
const sample = Array.from({length:10000},(_,i) => [sources[i%2][i>>1],
  args.distinct ? [...labels[i%5],"编号 "+i] : labels[i%5]]);
assert.equal(new Set(sample.map(entry => entry[0])).size,sample.length);

function install() {
  const probe = window.personalProbe = {tick:0, opening:[]};
  let start = 0;
  document.addEventListener("input", event => {
    if (event.target.id !== "query") return;
    start = performance.now();
    probe.tick++;
  },true);
  const number = selector => Number(document.querySelector(selector)?.textContent.replace(/\D/g,"") || 0);
  new MutationObserver(records => {
    const list = records.find(r => r.target.id === "results")?.target;
    if (!list) return;
    const pending = list.getAttribute("aria-busy") !== "false";
    const seq = list.dataset.sequence, tick = probe.tick, from = start;
    if (!tick && document.querySelector("#query").value.startsWith("@")) {
      const frame = {seq,pending,count:number("#count b"),ms:Math.round(performance.now())};
      probe.opening.push(frame);
      if (!frame.count) requestAnimationFrame(() => {
        frame.zeroAtFrame = !document.documentElement.hasAttribute("data-wait") &&
          list.dataset.sequence === seq && document.querySelector("#count b")?.textContent === "0";
      });
    }
    if (pending) return;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (probe.tick !== tick || list.dataset.sequence !== seq || list.getAttribute("aria-busy") !== "false") return;
      const elapsed = performance.now()-from;
      probe.result = {tick,elapsed,q:document.querySelector("#query").value,
        count:number("#count b"),unknown:Number(list.dataset.unknown),
        ids:Array.from(list.children,node => Number(node.dataset.id))};
    }));
  }).observe(document,{subtree:true,attributes:true,attributeFilter:["data-sequence"]});
}

async function prepare({entries,pick}) {
  if (localStorage.getItem("bbgs-revision")) throw new Error("测试上下文不为空");
  const app = document.querySelector('script[type="module"][src]').src;
  if (entries.length) {
    const {openVault} = await import(new URL("./vault.js",app).href);
    const vault = await openVault(() => {});
    if (vault.temporary || vault.data.boards.length) throw new Error("无法取得空白的 IndexedDB");
    const {createBoard} = await import(new URL("./collection.js",app).href);
    const boards = pick ? [createBoard("list","待玩",entries.map(([id]) => id))] : [];
    const lists = new Map();
    for (const [id,names] of entries) for (const title of names) {
      if (!lists.has(title)) lists.set(title,[]);
      lists.get(title).push(id);
    }
    for (const [title,ids] of lists) boards.push(createBoard("list",title,ids,{color:"green"}));
    await vault.save({...vault.data,boards},vault.data);
    if (!localStorage.getItem("bbgs-revision")) throw new Error("保存后没有找到 IndexedDB 版本标记");
  }
  return new URL(app).pathname.split("/").at(-2);
}

function stats(times) {
  times.sort((a,b) => a-b);
  const n = times.length;
  return {n,median:+((times[(n-1)>>1]+times[n>>1])/2).toFixed(1),p95:+times[Math.ceil(n*.95)-1].toFixed(1)};
}

// Time the actual option list in the browser. Jumping from first to last
// exercises keyboard navigation without paying for unseen rows in between.
async function completion(input, {tagged,changes}) {
  const popup = document.querySelector("#suggestions");
  const painted = () => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
  const open = [], last = [];
  input.focus();
  for (let i=0;i<changes;i++) {
    input.value = i%2 ? "@编" : "@";
    const size = tagged + (i%2 ? 0 : 3);
    const start = performance.now();
    input.dispatchEvent(new InputEvent("input",{bubbles:true}));
    await painted();
    open.push(performance.now()-start);
    const first = popup.querySelector("button");
    if (popup.hidden || !first?.offsetWidth || +first.getAttribute("aria-setsize") !== size)
      throw new Error("补全候选数量有误");
    const pressed = performance.now();
    input.dispatchEvent(new KeyboardEvent("keydown",{key:"ArrowUp",bubbles:true,cancelable:true}));
    await painted();
    last.push(performance.now()-pressed);
    const active = document.getElementById(input.getAttribute("aria-activedescendant"));
    if (!active?.offsetWidth || +active.getAttribute("aria-posinset") !== size ||
        active.getBoundingClientRect().bottom > popup.getBoundingClientRect().bottom + 1 ||
        popup.querySelectorAll("button").length > 24) throw new Error("补全键盘跳转或分页异常");
  }
  return {open,last};
}

const viewport = {width:390,height:844};
async function measure(browser,url,tagged) {
  const entries = sample.slice(0,tagged);
  const membership = args.pick ? new Set(entries.map(([id]) => id)) : null;
  const played = new Set(entries.filter(([,names]) => names.includes("已玩")).map(([id]) => id));
  const ordinary = reference(top,rest), mine = reference(top,rest,played);
  const context = await browser.newContext({viewport,isMobile:true,hasTouch:true});
  const page = await context.newPage(), errors = [];
  let offline = false;
  context.on("request", req => {
    if (offline || !req.url().startsWith(url)) errors.push("意外请求 " + req.url());
  });
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", e => { if (["warning","error"].includes(e.type())) errors.push(e.text()); });
  await page.addInitScript(install);
  const input = page.locator("#query");
  let tick = 0;
  async function result(want) {
    const handle = await page.waitForFunction(({tick,expected}) => {
      const r = window.personalProbe?.result;
      if (document.documentElement.dataset.index !== "full" || r?.tick !== tick) return null;
      // On reload the saved lists may arrive after the initial response.
      return tick || r.count === expected ? r : null;
    },{tick,expected:want.count});
    const {elapsed,tick:observed,...got} = await handle.jsonValue();
    await handle.dispose();
    assert.equal(observed,tick);
    assert.deepEqual(got,want,tagged + " 款在清单中，第 " + tick + " 次输入 " + want.q);
    if (membership && offline) {
      const displayed = await page.locator("#results .assign").allTextContents();
      assert.deepEqual(displayed,want.ids.map(id=>membership.has(id) ? "已加入" : "加入清单"),want.q);
    }
    return elapsed;
  }
  async function run(cycle,alreadyAtStart = false) {
    const times = [];
    for (let i = alreadyAtStart ? 1 : 0; i <= changes; i++) {
      const want = cycle[i % cycle.length];
      tick++;
      await input.fill(want.q);
      const ms = await result(want);
      if (i) times.push(ms); // Establish the starting condition outside the timed cycle.
    }
    return stats(times);
  }
  async function switchWhileRestoring() {
    // Start on a personal link again, but this time change the query before
    // the database can even open. A plain result must paint without waiting.
    const gate = Promise.withResolvers();
    let held = false;
    await page.route("**/vault.js",async route => {
      held = true;
      await gate.promise;
      await route.continue();
    },{times:1});
    const saved = new Map(entries);
    const want = ordinary.find(r => r.ids.some(id => saved.has(id))) ??
      {q:"id:" + entries[0][0],count:1,unknown:0,ids:[entries[0][0]]};
    let seq,elapsed;
    try {
      await page.reload({waitUntil:"commit"});
      await page.waitForSelector("html[data-index=full]",{state:"attached"});
      assert.ok(held,"普通检索前没有挂起清单模块");
      assert.equal(await input.inputValue(),mine[0].q);
      tick = 1;
      await input.fill(want.q);
      elapsed = await result(want);
      seq = await page.getAttribute("#results","data-sequence");
    } finally { gate.resolve(); }
    // A saved indicator proves the real vault has loaded and painted. Its
    // late response must not resubmit the obsolete personal query.
    await page.waitForSelector("#results .quick.saved",{state:"attached"});
    assert.equal(await input.inputValue(),want.q);
    assert.equal(await page.getAttribute("#results","data-sequence"),seq);
    tick++;
    await input.fill(mine[0].q);
    await result(mine[0]);
    return {q:want.q,count:want.count,ms:+elapsed.toFixed(1)};
  }
  try {
    const dev = await context.newCDPSession(page);
    await dev.send("Emulation.setCPUThrottlingRate",{rate:4});
    await dev.send("Network.emulateNetworkConditions",{offline:false,latency:80,
      downloadThroughput:1250000,uploadThroughput:1250000});
    await page.goto(url,{waitUntil:"commit"});
    await page.waitForSelector('html[data-index=full] #results[aria-busy=false]',{state:"attached"});
    const bundle = await page.evaluate(prepare,{entries,pick:args.pick});
    const first = tagged ? mine[0] : ordinary[0];
    await page.evaluate(q => history.replaceState(null,"","#q=" + encodeURIComponent(q)),first.q);
    // Optional race check. Delay only the real database module on refresh,
    // leaving the application and its storage untouched. Not a timing profile.
    let delayed = false;
    if (args["delay-vault"] && tagged) {
      await page.route("**/vault.js",async route => {
        delayed = true;
        try {
          await page.waitForFunction(() => document.documentElement.dataset.index === "full",null,{timeout:6000});
        } catch (error) {
          if (error.name !== "TimeoutError") throw error;
        }
        await route.continue();
      },{times:1});
    }
    await page.reload({waitUntil:"commit"});
    await result(first);
    if (args["delay-vault"] && tagged) assert.ok(delayed,"未命中 vault.js 延迟探针");
    const opening = await page.evaluate(() => window.personalProbe.opening);
    const switched = delayed ? await switchWhileRestoring() : undefined;
    if (urls.boxes) await page.waitForSelector("html[data-boxes=ready]",{state:"attached"});
    if (membership) {
      await page.click("#mine");
      await page.click("[data-tab=list]");
      await page.waitForSelector(".game-tile:not([data-resolving])");
      await page.click("[data-action=pick]");
      await page.waitForSelector("#picking button");
    }
    if (!tagged) {
      // Cache just the module so the first personal query can open its new
      // database offline. Ordinary searches must still see a pristine origin.
      await page.evaluate(async () => {
        const app = document.querySelector('script[type="module"][src]').src;
        await import(new URL("./vault.js",app).href);
      });
    }
    await context.setOffline(true);
    offline = true;
    assert.equal(await page.evaluate(() => navigator.onLine),false);
    const plain = await run(ordinary,!tagged);
    if (!tagged) assert.deepEqual(await page.evaluate(() => indexedDB.databases()),[]);
    const personal = await run(mine);
    let options;
    if (args.distinct && tagged) {
      const {open,last} = await input.evaluate(completion,{tagged,changes});
      options = {distinct:tagged+3,open:stats(open),last:stats(last)};
    }
    assert.deepEqual(errors,[]);
    return {bundle,tagged,played:played.size,plain,personal,options,opening,switched,ordinary:ordinary[0],mine:mine[0]};
  } finally { await context.close(); }
}

const server = await serve("dist");
// Preserve the browser cache across reload while allowing only this local
// fixture to supply scripts, workers, images and data. Never load remote art.
server.prependListener("request",(_,res) => {
  res.setHeader("Content-Security-Policy","default-src 'self' data: blob: 'unsafe-inline'");
});
const url = "http://127.0.0.1:" + server.address().port + "/";
let browser;
try {
  browser = await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE || undefined});
  const report = {browser:browser.version(),cpu:cpus()[0].model,viewport,cpuRate:4,latency:80,mbps:10,
    delayVault:!!args["delay-vault"],distinct:!!args.distinct,pick:!!args.pick,
    total:meta.total,details:meta.details,urls,sizes,runs:[]};
  for (const tagged of (args.pick ? [1000,10000] : [0,1000,10000])) {
    const run = await measure(browser,url,tagged);
    report.runs.push(run);
    if (!args.json) console.log(JSON.stringify(run));
  }
  if (args.json) console.log(JSON.stringify(report,null,2));
  else console.log("已离线核对每次输入的首批 ID、命中及资料不足数。耗时单位为毫秒。");
  for (const run of report.runs) {
    if (run.mine.count && run.opening.some(row => row.zeroAtFrame)) {
      console.error(run.tagged + " 款在清单中时，刷新后首次个人检索曾显示错误的 0 条。");
      process.exitCode = 1;
    }
  }
} finally {
  await browser?.close();
  server.close();
}
