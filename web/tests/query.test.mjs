import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {Search} from "../engine.js";
import {packPollColumns} from "../build.mjs";
import {dictionary, compile, fold, normalizeSyntax, personalWord} from "../query.js";
import {changeLanguageMode, filterLabel, rangeSuggestions, summaries, insertSuggestion, menu, orders, selectedFilters, suggestions, tagWord, toggleTag, toggleToken, removeCondition} from "../filters.js";
import {simplified, simplifiedTitle} from "../han.js";
import {boxInfo, cards, coverage, details, reader, pollBreakdown} from "../render.js";
import {topics} from "../guides.mjs";

test("the agent guide uses portable links with valid, single-encoded search conditions", () => {
  const file = readFileSync(new URL("../llms.txt",import.meta.url),"utf8");
  assert.doesNotMatch(file,/localhost|127\.0\.0\.1|192\.168\./);
  const urls = Array.from(file.matchAll(/\]\((\.\/#q=[^)]+)\)/g),m=>new URL(m[1],"https://example.com/bbgs/llms.txt"));
  const guideDict = dictionary({
    ...terms,
    1010:{kind:"category", title:"奇幻", english:"Fantasy", aliases:["幻想"], count:22424},
    1024:{kind:"category", title:"恐怖", english:"Horror", aliases:[], count:5723},
    1030:{kind:"category", title:"聚会", english:"Party Game", aliases:["派对"], count:17213},
    2082:{kind:"mechanic", title:"工人放置", english:"Worker Placement", aliases:["工放","工人派遣"], count:4187},
  },["Chinese","English","Japanese"]);
  const examples = urls.map(url => {
    assert.equal(url.pathname,"/bbgs/");
    assert.equal(url.search,"");
    const parameters = new URLSearchParams(url.hash.slice(1));
    const q = parameters.get("q"), sort = parameters.get("sort") ?? "rank";
    assert.ok(orders.has(sort));
    compile(q,guideDict);
    return [q,sort];
  });
  assert.deepEqual(examples,[
    ["rp2 60m !x", "rank"],
    ["bp2 !x", "rank"],
    ["p2 !x", "rank"],
    ["minp:2 maxp:2 !x", "rank"],
    ["rp1 !x", "rank"],
    ["rp4 !x", "rank"],
    ["p6 c:聚会 !x", "rank"],
    ["rage<=8 30m ld<=2 !x", "rank"],
    ["age<=8 !x", "rank"],
    ["ld1 !x", "rank"],
    ["ld<=2 !x", "rank"],
    ["有中文 rp2 !x", "rank"],
    ["mono:中文", "rank"],
    ["!有中文", "rank"],
    ["lang:日语 !x", "rank"],
    ["w<=2 45m !x", "rank"],
    ["w>=3 m:工人放置 !x", "rank"],
    ["合作 rp2 !x", "rank"],
    ["合作 !c:恐怖 !x", "rank"],
    ["c:奇幻 rp2 !x", "rank"],
    ["p5 (合作|推理)", "-year"],
    ["w<2 !x", "-geek"],
    ["s>=7.5 v>=1000 !x", "-geek"],
    ["v>=1000 s>=8 !x", "rank"],
    ["y>=2020 s>=8 !x", "rank"],
    ["y<=2015 !x", "rank"],
    ["y>=2026 rp2 !x", "-year"],
    ["mt>=120 w>=3.5 !x", "rank"],
    ["r<=100 !x", "rank"],
    ["r<=100", "average"],
    ["r<=1000 !x", "-votes"],
    ["rp2 45m !x", "time"],
    ["n:伯明翰", "rank"],
    ["\"Ark Nova\"", "rank"],
    ["o:\"Ark Nova\"", "rank"],
    ["id:342942", "rank"],
    ["pub:FFG rp2 !x", "rank"],
    ["pub:艾赐魔袋 rp2 !x", "rank"],
    ["d:\"Martin Wallace\" !x", "rank"],
    ["d:Wallace rp2 !x", "rank"],
  ]);
  for (const [id,,filter] of topics) {
    assert.ok(file.includes(`https://bbgs.a-zan.xyz/guides/${id}/ |`),"guide URL missing: "+id);
    assert.ok(file.includes(`| \`${filter} !x\` |`),"guide filter mismatch: "+id);
  }
  assert.ok(file.includes("https://bbgs.a-zan.xyz/guides/ |"));
});

const terms = {
  2023:{title:"合作", english:"Cooperative Game", aliases:["协作"], kind:"mechanic", count:2},
  1039:{title:"推理", english:"Deduction", aliases:[], kind:"category", count:1},
  3002:{title:"推理", english:"Deduction", aliases:[], kind:"mechanic", count:1},
};
const top = {
  id:[20,21,22,23], name:["Ark Nova", "Test: One", "Test: Two", "Unknown"],
  rank:[1,2,3,4], display:{0:"方舟动物园"}, alias:{0:["方舟動物園"]}, stone:{0:123},
  year:[2020,2023,2024,null], expansion:[0,0,0,0], average:[8.45678,7.3,8.9,null], geek:[8.01,7.1,7.9,null],
  minPlayers:[2,1,4,null], maxPlayers:[5,2,6,null], recommended:[[2,4],[1,1,2,null],[4,6],null],
  minTime:[30,45,10,null],
  best:[[3,3],[2,2],[4,4],null], time:[60,90,40,null], weight:[2.9,3.5,2.5,null],
  mechanic:[[2023],[2023,3002],[],null], category:[[],[],[1039],null],
  box:{0:[[111,40,10,4],[222,20,30,6]], 1:[[333,25,24,6]]},
};
const rest = {id:[24,25,26], name:["Bonus", "Vanilla", "Unknown type"], average:[9.0, 6.0, null],
  alias:{},box:{},stone:{},expansion:[1,0,null],rank:[null,null,null],year:[2023,2022,2024]};
const meta = {top:4,total:7,restTypes:[1,1,1]};
function engine(full=true) {
  const index = new Search(top,meta,terms);
  if (full) index.complete(rest);
  return index;
}
function find(q) {
  const {rows, unknown, topUnknown} = engine().page({q});
  return [rows.map(row=>row.id), unknown, topUnknown];
}

test("duration labels on cards distinguish minutes from a score", () => {
  const [a,b,c] = engine().page({}).rows;
  const html = cards([a,{...b,time:60,minTime:60},{...c,time:null,minTime:null}],terms,[]);
  assert.match(html,/class="minutes">30–60<i> 分钟<\/i>/);
  assert.match(html,/class="minutes">60<i> 分钟<\/i>/);
  assert.doesNotMatch(html,/<i> 分<\/i>/);
});

test("a bounded shelf never truncates the draw or duplicates the winner", t => {
  const id = Array.from({length:130},(_,i)=>i+1);
  const data = {id,rank:id,name:id.map(String),alias:{},box:{}};
  const index = new Search(data,{top:id.length,total:id.length,restTypes:[],missingDetails:[3,54]},terms);
  const random = t.mock.method(Math,"random");
  for (const [roll,previousId,winner] of [[.99999,null,130],[.99999,130,129],[0,1,2],[0,null,1]]) {
    random.mock.mockImplementationOnce(()=>roll);
    const page = index.page({page:3,random:true,previousId});
    assert.equal(page.randomCount,128);
    assert.equal(page.rows[0].id,winner);
    assert.equal(page.rows[0].pack,0);
    assert.equal(page.rows.length,56);
    assert.equal(new Set(page.rows.map(r=>r.id)).size,56);
    assert(!page.rows.some(r=>r.id===4 || r.id===55));
    assert(page.rows.slice(1).every(r=>r.pack===undefined && r.category===undefined));
  }
  assert.equal(random.mock.callCount(),4);
});

test("random draws only matching detail records across sorts, holes and partial loads", t => {
  const index = new Search(top, {...meta,missingDetails:[3]}, terms);
  assert.equal(index.page({random:true}).pending, false);
  assert.equal(index.page({}).randomCount, 3);
  index.complete(rest);
  const random = t.mock.method(Math, "random");
  for (const sort of ["rank","-rank","-average","year"]) {
    const ids = [];
    for (const value of [0,0.5,0.999999]) {
      random.mock.mockImplementationOnce(() => value);
      ids.push(index.page({sort,random:true}).rows[0].id);
    }
    assert.deepEqual(ids.sort(), [20,21,22]);
    for (const previousId of [20,21,22,23,25,999]) {
      const expected = ids.filter(id => id !== previousId);
      const alternatives = expected.map((_,i) => {
        random.mock.mockImplementationOnce(() => (i + 0.5) / expected.length);
        const draw = index.page({sort,random:true,previousId});
        assert.equal(draw.randomCount,3);
        assert.equal(draw.rows[0].pack,0);
        return draw.rows[0].id;
      });
      assert.deepEqual(alternatives.sort(),expected);
    }
    assert.equal(index.page({sort,q:"id:20",random:true,previousId:20}).rows[0].id,20);
    assert.deepEqual(index.page({sort,q:"rp2 60m !x",random:true}).rows.map(r=>r.id), [20]);
  }
  for (const q of ["id:23", "扩展", "Unknown", "id:999"]) {
    assert.equal(index.page({q}).randomCount, 0);
    assert.deepEqual(index.page({q,random:true}).rows, []);
  }
  assert.equal(index.page({q:"Unknown"}).count, 2);
});

test("compound filters preserve a third unknown state, including after exclusion", () => {
  assert.deepEqual(find("推荐人数:2 时长<=60 !扩展"), [[20],3,1]);
  assert.deepEqual(find("推荐双人、60 分钟内、排除扩展"), [[20],3,1]);
  assert.deepEqual(find("推荐人数：２ 时长 ≤ 60 ！扩展"), [[20],3,1]);
  assert.deepEqual(find("最佳双人 时长<=60 !扩展"), [[],3,1]);
  assert.deepEqual(find("!最佳人数:2"), [[20,22],4,1]);
  assert.deepEqual(find("!扩展"), [[20,21,22,23,25],1,0]);
  assert.deepEqual(find("扩展 !合作"), [[],2,0]);
  assert.deepEqual(find("排名<=4 推荐双人 时长<=60 !扩展"), [[20],3,1]);
});

test("list names are private predicates over the full catalog, independent of BGG tags and votes", () => {
  const index = engine(false);
  index.setPersonalIndex(new Map([["周五 晚",new Set([20])],["已玩",new Set([20,24,999])],
    ["推理",new Set([20])],["a|b (2)",new Set([26])]]));
  assert.equal(index.page({q:"@已玩"}).pending, true);
  index.complete(rest);
  const ids = q => index.page({q}).rows.map(r=>r.id);
  for (const q of ["@已玩","＠已玩","清单:已玩","清單：已玩","list:已玩","我的：已玩","my:已玩","个人标签:已玩"]) assert.deepEqual(ids(q), [20,24]);
  assert.deepEqual(ids('@"周五 晚" rp2 60m !x'), [20]);
  assert.deepEqual(ids("推理"), [21,22]);
  assert.deepEqual(ids("@推理"), [20]);
  assert.deepEqual(ids("!@已玩"), [21,22,23,25,26]);
  assert.deepEqual(ids("my!=已玩"), [21,22,23,25,26]);
  assert.deepEqual(ids("(@已玩|" + personalWord("A|B (2)") + ")"), [20,24,26]);
  assert.deepEqual(ids("!@不存在"), [20,21,22,23,24,25,26]);
  assert.equal(index.page({q:"@已玩 rp2"}).unknown, 1);
  assert.equal(index.page({q:"@已玩"}).randomCount, 1);
  index.setPersonalIndex(new Map([["已玩",new Set([25])]]));
  assert.deepEqual(ids("@已玩"), [25]); // invalidate both query and mask caches
  assert.deepEqual(ids("!@已玩"), [20,21,22,23,24,26]);
  assert.equal(index.page({q:"@已玩"}).randomCount, 0);
  assert.deepEqual(index.resolve([25,999,20]).map(row=>[row.id,row.pack]), [[25,undefined],[20,0]]);
  assert.equal(index.resolve([20],true)[0].maxPlayers, 5);
  assert.equal(index.resolve([20])[0].maxPlayers, undefined);
});

test("list names survive insertion and toggling even with Chinese operator shortcuts", () => {
  const index = engine();
  for (const label of ["朋友丨聚会","Ｄ丨Ｌ","上周 5","♡","首选（家人）","@第2批","已购！","《收藏》","1,2",'互相"推荐"的游戏','“A” | 「B」','"','" !x @"朋友"','a"b c','🎲'.repeat(160)]) {
    index.setPersonalIndex(new Map([[fold(label),new Set([20])]]));
    const token = personalWord(label), q = normalizeSyntax("rp2 " + token);
    assert.deepEqual(index.page({q}).rows.map(row => row.id), [20], label);
    assert.equal(toggleToken(q,token),"rp2",label);
  }
});

test("personal completion handles punctuation, negation and typed field names", () => {
  const personal = [{title:"周五 晚", count:3, words:["周五 晚"]}, {title:"已玩", count:2, words:["已玩"]}];
  const complete = text => suggestions(text, terms, text.length, false, personal);
  assert.equal(complete("@").length, 2);
  assert.equal(complete("清单:周")[0].value, '清单:"周五 晚"');
  assert.equal(complete("个人标签:周")[0].value, '个人标签:"周五 晚"');
  assert.equal(complete("已")[0].value, "@已玩");
  assert.equal(insertSuggestion("rp2 !@周", complete("rp2 !@周")[0]).text, 'rp2 !@"周五 晚"');
  assert.deepEqual(complete("@已玩"), []);
  assert.deepEqual(complete("my!=已")[0].value, "my!=已玩");
  assert.equal(toggleToken("rp2 我的:已玩","@已玩"),"rp2");
  assert.equal(toggleToken('my!="周五 晚" !x','!@"周五 晚"'),"!x");
  assert.equal(toggleToken("my:NEW !x","!@new"),"!x !@new");
  assert.equal(toggleToken("(@已玩|@想玩) !x","@想玩"),"(@已玩|@想玩) !x @想玩");
});

test("printed limits constrain community ranges", () => {
  assert.deepEqual(find("推荐人数:10")[0], []);
  assert.deepEqual(find("人数:2")[0], [20,21]);
  assert.deepEqual(find("最佳双人")[0], [21]);
  assert.deepEqual(find("最多人数>=4 重度<3")[0],[20,22]);
});

test("the 30–120 minute guide example uses t for the upper bound and mt for the lower", () => {
  const durations = {minTime:[30], time:[120]};
  const matches = q => compile(q, dictionary(terms)).test(durations, 0);
  assert.equal(matches("t<=90"), false);
  assert.equal(matches("mt>=15"), true);
  assert.equal(matches("mt>=30 t<=120"), true);
  assert.deepEqual(find("60m"), find("最长时长<=60"));
  assert.deepEqual(find("t<=90"), find("最长时长<=90"));
  assert.deepEqual(find("mt>=15"), find("最短时长>=15"));
});

test("shortcuts preserve votes, printed support, time limits and unknown fields", () => {
  const target = find("推荐人数:2 时长<=60 !扩展");
  for (const query of ["rp2 60m !x", "rp:2 t<=60 !exp", "REC2 60min 本体",
    "ｒｐ：２，ｔ≤６０；！ｘ", "推荐人数 ： ２、时长 《＝ ６０、！扩展", "tj2 t<=60m x:0"]) {
    assert.deepEqual(find(query), target, query);
  }
  assert.deepEqual(find("p2"), find("人数:2"));
  assert.deepEqual(find("BP2"), find("最佳人数:2"));
  assert.deepEqual(find("zj:2"), find("最佳双人"));
  assert.deepEqual(find("minp:2 maxp:4"), find("最少人数:2 最多人数:4"));
  assert.deepEqual(find("mt≥１５"),[[20,21],4,1]);
  assert.deepEqual(find("（m：推理｜c：推理） s≥７。５"), find("(机制:推理|类别:推理) 评分>=7.5"));
  assert.deepEqual(find("y》＝２０２０ w《３．５ r≤3"), find("年份>=2020 重度<3.5 排名<=3"));
  assert.deepEqual(find("x"), find("名称:x"));
  assert.throws(() => find("rp0"), /正整数/);
  assert.throws(() => find("bp:2.5"), /正整数/);
});

test("correct full-width syntax but keep punctuation inside quoted titles", () => {
  assert.equal(normalizeSyntax("ｒｐ：２，时长≤６０　！扩展"), "rp:2 时长<=60 !扩展");
  assert.equal(normalizeSyntax("（合作｜推理）　评分≠８"), "(合作|推理) 评分!=8");
  assert.equal(normalizeSyntax("原名：“Ｂ：２，！Ａ”"), '原名:"Ｂ：２，！Ａ"');
  assert.equal(normalizeSyntax("时长《＝６０ 评分》７"), "时长<=60 评分>7");
  assert.equal(normalizeSyntax("名称：“《工业革命：伯明翰》”"), '名称:"《工业革命：伯明翰》"');
  assert.equal(normalizeSyntax("＃２"), "#2");
  assert.deepEqual(find("原名：「Ａｒｋ　Ｎｏｖａ」")[0],[20]);
  assert.deepEqual(find("o： “Test: One”")[0],[21]);
  let input = "";
  for (const c of "“Test: One”") input = normalizeSyntax(input + c);
  assert.deepEqual(find(input)[0],[21]);
});

test("filter buttons replace equivalent typed shortcuts without touching groups or phrases", () => {
  const q = "rp2 60m !x";
  assert.deepEqual([...selectedFilters(q)], ["推荐人数:2","时长<=60","!扩展"]);
  assert.equal(toggleToken(q, "推荐人数:2", "推荐人数:"), "60m !x");
  assert.equal(toggleToken(q, "时长<=90", "时长<="), "rp2 !x 时长<=90");
  assert.equal(toggleToken(q, "!扩展"), "rp2 60m");
  assert.equal(toggleToken("rp2 ！ ｘ", "!扩展"), "rp2");
  assert.equal(toggleToken("本体", "!扩展", "", false), "");
  assert.equal(toggleToken('原名:"Test: One" (rp2 | rp3) bp2', "最佳人数:2", "最佳人数:"), '原名:"Test: One" (rp2 | rp3)');
  assert.equal(toggleToken("m:推理", "机制:推理"), "");
  assert.equal(suggestions("rp", terms)[0].value, "rp:");
  assert.deepEqual(suggestions("rp2", terms), []);
});

test("clicking a renamed tag toggles the spelling in an existing search link", () => {
  const labels = {...terms, 2072:{title:"投骰子", english:"Dice Rolling", aliases:["掷骰","掷骰子","投骰"], kind:"mechanic"}};
  const click = (q, negative = false) => toggleTag(q,2072,labels,negative);
  for (const text of ["投骰子", "掷骰", "m:掷骰", "机制：擲骰子", 'm:"Dice Rolling"']) {
    assert.equal(click("rp2 " + text), "rp2", text);
    assert.equal(click("rp2 !" + text, true), "rp2", text);
  }
  assert.equal(click("rp2 m:掷骰", true), "rp2 !机制:掷骰");
  assert.equal(click('名称:掷骰 "投骰子" (掷骰|合作)'), '名称:掷骰 "投骰子" (掷骰|合作) 投骰子');
  assert.equal(tagWord(3002,labels,"推理 c:推理"), "机制:推理");
});

test("clicking a tag treats != and a leading ! as the same exclusion", () => {
  const labels = {...terms,2072:{title:"投骰子",english:"Dice Rolling",aliases:["掷骰"],kind:"mechanic"}};
  for (const word of ["投骰子", "掷骰", "Dice Rolling", '"Dice Rolling"']) {
    const q = "rp2 m!=" + word + " !x";
    assert.equal(toggleTag(q,2072,labels,true), "rp2 !x");
    assert.equal(toggleTag(q,2072,labels), "rp2 !x 机制:" + word);
    assert.equal(toggleTag("!m!=" + word + " !x",2072,labels), "!x");
  }
  assert.equal(toggleTag("标签≠合作",2023,labels,true), "");
  assert.equal(toggleTag("m!=推理 c:推理",1039,labels), "m!=推理");
  assert.equal(toggleTag('名称:"m!=推理" (m!=推理|合作)',3002,labels), '名称:"m!=推理" (m!=推理|合作) 机制:推理');
});

test("standalone traditional shortcuts and expansion comparisons use catalog flags", () => {
  for (const q of ["!擴展", "!擴展包", "排除擴展", "本體", "基礎遊戲", "基礎游戏", "非擴展", "x!=1", "扩展≠1", "!exp!=0"]) {
    assert.deepEqual(find(q), find("!x"), q);
    assert.deepEqual([...selectedFilters(q)], ["!扩展"], q);
    assert.equal(toggleToken("rp2 " + q, "!扩展"), "rp2", q);
  }
  for (const q of ["擴展", "擴展包", "x!=0", "!扩展!=1"]) {
    assert.deepEqual(find(q), find("扩展"), q);
    assert.deepEqual([...selectedFilters(q)], ["扩展"], q);
    assert.equal(toggleToken(q, "!扩展"), "!扩展", q);
  }
  assert.deepEqual(find("推薦雙人 60 分鐘內 排除擴展"), find("rp2 60m !x"));
  assert.deepEqual(find("支持兩人"), find("p2"));
  assert.deepEqual(find("最佳單人"), find("bp1"));
  const titles = new Search({...top, name:["扩展","新扩展包","基础游戏","其他"]},meta,terms);
  assert.deepEqual(titles.page({q:'"擴展"'}).rows.map(r=>r.id), [20,21]);
  assert.deepEqual(titles.page({q:"新擴展包"}).rows.map(r=>r.id), [21]);
  assert.deepEqual(titles.page({q:"名称:基礎遊戲"}).rows.map(r=>r.id), [22]);
});

test("the expansion category stays distinct from the catalog expansion flag", () => {
  const labels = {1042:{kind:"category", title:"扩展", english:"Expansion for Base-game", aliases:["本体扩展"]}};
  const index = new Search({...top,category:[[1042],[],[],null]},meta,labels);
  index.complete(rest);
  for (const q of ["本体扩展", "c:扩展", "类别:本体扩展", "c:扩展 !扩展", "c:擴展 !擴展"]) {
    assert.deepEqual(index.page({q}).rows.map(row => row.id), [20], q);
  }
  assert.deepEqual(index.page({q:"扩展"}).rows.map(row => row.id), [24]);
  assert.equal(index.page({q:"!扩展"}).count, 5);
  assert.equal(index.page({q:"!擴展"}).count, 5);
  assert.equal(index.page({q:"c!=擴展"}).count, 2);
  assert.equal(toggleTag("x!=1 c!=擴展",1042,labels,true), "x!=1");
  assert.equal(toggleToken("x!=1 c!=擴展","!扩展","",false,labels), "c!=擴展");
  assert.equal(tagWord("1042",labels), "类别:扩展");
  assert.equal(tagWord("1042",labels,"!扩展"), "类别:扩展");
  assert.equal(tagWord("1042",labels,"本体扩展"), "本体扩展");
  assert.equal(toggleTag("!扩展",1042,labels), "!扩展 类别:扩展");
  assert.equal(toggleTag("!扩展 标签:扩展",1042,labels), "!扩展");
  assert.equal(toggleTag("!扩展 !c:扩展",1042,labels,true), "!扩展");
  const exclusion = "!Expansion for Base-game";
  assert.ok(!selectedFilters(exclusion,labels).has("!扩展"));
  assert.equal(toggleToken(exclusion, "!扩展", "", true, labels), exclusion + " !扩展");
  assert.equal(toggleTag(exclusion,1042,labels,true), "");
  assert.equal(suggestions("本体扩展",labels)[0].value, "类别:扩展");
  assert.equal(suggestions("c:扩",labels)[0].value, "c:扩展");
});

test("complete English tag names can be pasted without quoting or splitting the phrase", () => {
  const labels = {...terms,
    1017:{kind:"category",title:"骰子",english:"Dice",aliases:[]},
    2072:{kind:"mechanic",title:"投骰子",english:"Dice Rolling",aliases:["掷骰"]},
    1120:{kind:"category",title:"PNP",english:"Print & Play",aliases:["打印自制"]},
    1041:{kind:"category",title:"儿童游戏",english:"Children's Game",aliases:["儿童"]},
    1081:{kind:"category",title:"特工",english:"Spies / Secret Agents",aliases:["间谍"]},
  };
  const tags = dictionary(labels);
  const active = text => [...compile(text,tags).active];
  for (const q of ["Dice Rolling","!DICE  rolling","m:Dice Rolling",'m:"Dice Rolling"', "机制：Dice Rolling rp2"]) {
    assert.deepEqual(active(q), [2072], q);
  }
  for (const q of ["PNP","PnP","pnp","打印自制","Print & Play","c:Print & Play"]) {
    assert.deepEqual(active(q), [1120], q);
  }
  assert.deepEqual(active("rp2 (Cooperative Game|Dice Rolling) !c:Print & Play"),[2023,2072,1120]);
  assert.deepEqual(active("Dice Print & Play"),[1017,1120]);
  assert.deepEqual(active("Dice RollingX"),[1017]);
  assert.equal(toggleTag("rp2 !m:Dice Rolling 60m",2072,labels,true), "rp2 60m");
  assert.equal(toggleTag("rp2 c:Print & Play 60m",1120,labels), "rp2 60m");
  assert.equal(toggleTag("PnP",1120,labels), "");
  assert.deepEqual(active('"Dice Rolling"'),[]);
  assert.deepEqual(active('名称:"Dice Rolling"'),[]);
  assert.deepEqual(active("原名:Dice Rolling"),[]);
  assert.throws(() => active("c:Dice Rolling"),/未找到标签/);
  for (const [raw,expected] of [["c:Children's Game","c:儿童游戏"],["Spies / Secret Agents","特工"],
    ["c:Print & Play","c:PNP"],["m:Dice Rolling","m:投骰子"],["c!=Print & Pl","c!=PNP"],
    ["m!=Dice Roll","m!=投骰子"],["类别!=Spies / Sec","类别!=特工"]]) {
    for (const prefix of ["rp2 ", "rp2 !"]) {
      const input = prefix + raw;
      const [option] = suggestions(input,labels);
      assert.equal(insertSuggestion(input,option).text, prefix + expected);
    }
  }
});

test("the player filter distinguishes the rules from player votes", () => {
  const html = menu("players",{q:"rp2"},terms,[]);
  assert.equal(html.match(/支持人数/g).length,1);
  assert.match(html,/支持人数 <small class="players-hint">游戏规则/);
  for (const label of ["推荐人数","最佳人数"])
    assert.ok(html.includes(`<h3>${label} <small class="players-hint">BGG 玩家投票</small></h3>`));
  assert.match(html,/data-word="推荐人数:2"[^>]+aria-pressed="true"/);
});

test("the filter bar follows the parsed query, including aliases and scoped or grouped tags", () => {
  const search = new Search(top,meta,terms);
  search.complete(rest);
  const check = (q,...groups) => assert.deepEqual(search.page({q}).filterGroups.sort(),groups.sort(),q);
  check("rp2 60m !x","players","time");
  check("推荐人数：２，时长≤６０，！扩展","players","time");
  check("minp:2 maxp:5 mt>=15 w<3.5","players","time","weight");
  check('n:"rp2 60m 合作" !x');
  check("协作","mechanic");
  check("!c:推理","category");
  check("推理","category","mechanic");
  check("(m:推理|合作) bp2","players","mechanic");
  check("");
});

test("coverage uses the current index totals without assuming a collection order", () => {
  for (const [data, counts] of [
    [{...meta,details:3,boxes:0}, ["7","3","0"]],
    [{...meta,total:12345,details:6789,expansionDetails:3000,boxes:1234}, ["12,345","6,789","1,234"]],
  ]) {
    const html = coverage(data,null,false);
    assert.deepEqual([...html.matchAll(/<dd>([\d,]+) <span>款<\/span>/g)].map(m=>m[1]), counts);
    assert.match(html,/人数、时长、重度、机制和类别等。/);
    assert.match(html,/部分游戏的资料可能不完整。/);
    assert.doesNotMatch(html,/按综合排名收录|按玩家均分收录|前 [\d,]+ 名的/);
  }
});

test("coverage splits matches and unknowns between the top segment and remaining catalog", () => {
  const data = {...meta,details:3,boxes:1};
  const result = engine().page({q:"rp2 60m !x"});
  assert.equal(result.topCount,1);
  assert.equal(result.topUnknown,1);
  const html = coverage(data,result,true);
  assert.match(html,/全目录<\/th>\s*<td>1<\/td><td>3<\/td><td>3<\/td>/);
  assert.match(html,/前 4 名<\/th>\s*<td>1<\/td><td>2<\/td><td>1<\/td>/);
  assert.match(html,/符合<\/dt><dd>1<\/dd>[\s\S]*不符合<\/dt><dd>3<\/dd>[\s\S]*资料不足<\/dt><dd>3<\/dd>/);
  assert.match(html,/<details>\s*<summary>按排名分段查看/);
  assert.match(html,/其余<\/th>\s*<td>0<\/td><td>1<\/td><td>2<\/td>/);
  const overview = coverage(data,engine().page({}),false);
  for (const view of [overview, html]) {
    const inventory = view.match(/<dl class="inventory">([\s\S]*?)<\/dl>/)[1];
    assert.deepEqual([...inventory.matchAll(/<dt>([^<]+)<\/dt>/g)].map(m=>m[1]), ["全部桌游","玩法详情","包装尺寸"]);
    assert.doesNotMatch(view,/简体中文标题|集石链接|优先用集石|已按 BGG ID 核对/);
  }
  assert.doesNotMatch(overview,/本次检索/);
  assert.doesNotMatch(coverage(data,{pending:true},true),/本次检索/);
  assert.doesNotMatch(overview,/排名归档|索引更新|排名快照/);
  const dates = {...data,indexDate:"2026-12-15",archiveDate:"2026-12-06"};
  const archived = coverage(dates,null,false);
  assert.match(archived,/索引更新<\/dt><dd><time>2026-12-15[\s\S]*排名归档<\/dt><dd><time>2026-12-06/);
  const known = coverage({...dates,rankDate:"2026-12-04"},null,false);
  assert.match(known,/排名快照<\/dt><dd><time>2026-12-04/);
  assert.doesNotMatch(known,/排名归档/);
  for (const panel of [archived,known]) {
    const datesHtml = panel.match(/<dl class="dates">([\s\S]*?)<\/dl>/)[1];
    assert.equal(datesHtml.match(/<dd\b/g).length, 2);
  }
  const one = coverage({...data,top:data.total},{count:2,unknown:0},true,true);
  assert.match(one,/虚构的演示数据/);
  assert.doesNotMatch(one,/按排名分段|NaN|资料不足的游戏|综合榜/);
});

test("tag completion scopes the dictionary and ranks names, aliases and English prefixes", () => {
  const labels = {...terms,
    2082:{title:"工人放置", english:"Worker Placement", aliases:["工放"], kind:"mechanic", count:5},
    2000:{title:"骰子工放", english:"Worker Placement with Dice Workers", aliases:[], kind:"mechanic", count:7},
    1000:{title:"工业", english:"Industry", aliases:[], kind:"category", count:9},
    1089:{title:"动物", english:"Animals", aliases:[], kind:"category", count:10},
  };
  const values = text => suggestions(normalizeSyntax(text),labels).map(option => option.value);
  assert.deepEqual(values("推理"), ["类别:推理","机制:推理"]);
  assert.deepEqual(values("机制：推"), ["机制:推理"]);
  assert.deepEqual(values("c:推"), ["c:推理"]);
  assert.deepEqual(values("工放"), ["工人放置","骰子工放"]);
  assert.deepEqual(values("协作"), ["合作"]);
  assert.deepEqual(values("m:COOP"), ["m:合作"]);
  assert.deepEqual(values("ｃ：動"), ["c:动物"]);
  assert.deepEqual(values("机制 ： 工"), ["机制:工人放置","机制:骰子工放"]);
  assert.deepEqual(values("m:WoRk"), ["m:骰子工放","m:工人放置"]);
  assert.deepEqual(values('m:"Worker Placement"'), ["m:工人放置","m:骰子工放"]);
  const phrase = "rp2 !m:Worker Place";
  assert.deepEqual(suggestions(phrase, labels).map(option => insertSuggestion(phrase, option).text),
    ["rp2 !m:骰子工放","rp2 !m:工人放置"]);
  assert.equal(values("Worker Placement")[0], "工人放置");
  assert.equal(values("m:").length,4);
  assert.equal(values("类别:").length,3);
  assert.equal(values("分类:").length,3);
  assert.equal(values("m")[0],"m:");
  assert.deepEqual(suggestions("",labels,0,true).map(option=>option.value),["机制:","类别:"]);
  for (const q of ["名称:工","o:hand",'"test 工','明天 "test 工"', "评分:7", "p2", "rp2 !x", "rp2 "]) {
    assert.deepEqual(values(q),[],q);
  }
});

test("completion edits only the word at the caret", () => {
  for (const [text, caret, expected] of [
    ["!m:推",4,"!m:推理"],
    ["rp2 (!c:推|合作) !x",9,"rp2 (!c:推理|合作) !x"],
    ['名称:"A B" !机制:协 !扩展',14,'名称:"A B" !机制:合作 !扩展'],
    ["机制 : 协",6,"机制:合作"],
    ["!m!=推",5,"!m!=推理"],
  ]) {
    const [option]=suggestions(text,terms,caret);
    const result=insertSuggestion(text,option);
    assert.equal(result.text,expected);
    assert.equal(result.text.slice(result.caret),text.slice(option.to));
  }
});

test("Chinese titles, aliases, original names and tag terms fold to the same script", () => {
  const data = {...top,display:{0:"魔戒圣战",1:"魔戒圣战：卡牌游戏"},alias:{0:["復仇女神號"]}};
  const index = new Search(data,meta,{...terms,1089:{title:"动物",english:"Animals",kind:"category",aliases:[]}});
  for (const q of ["魔戒圣战","魔戒聖戰","魔戒圣戰","名称:魔戒聖战",'“魔戒聖戰”']) {
    assert.deepEqual(index.page({q}).rows.map(r=>r.id),[20,21],q);
  }
  assert.equal(index.page({q:"复仇女神号"}).count,1);
  assert.equal(index.page({q:"原名:魔戒聖戰"}).count,0);
  assert.deepEqual(index.page({q:"類別:動物"}).active,[1089]);
  assert.equal(simplifiedTitle("魔鎮驚魂 (魔镇惊魂 )"),"魔镇惊魂");
  assert.equal(simplifiedTitle("星蝕：黎明重現"),"星蚀：黎明重现");
  assert.equal(simplifiedTitle("火情瞭望塔"),"火情瞭望塔");
  assert.equal(simplified("築夢計畫 乾坤 俱乐部 摔跤 大阪 巨著"),"筑梦计划 乾坤 俱乐部 摔跤 大阪 巨著");
});
test("alternatives bind before space, parentheses work, category and mechanism may share a label", () => {
  assert.deepEqual(find("合作|推理 时长<=60")[0],[20,22]);
  assert.deepEqual(find("协作 | (类别:推理 评分>8)")[0],[20,21,22]);
  assert.deepEqual(find("!(合作 | 推理)")[0],[]);
  assert.deepEqual(find("机制:推理")[0],[21]);
  assert.deepEqual(find('机制:"Cooperative Game"')[0],[20,21]);
  assert.equal(tagWord("1039",terms),"类别:推理");
  assert.equal(tagWord("2023",terms),"合作");
});
test("search real names, aliases and precise, unrounded ratings", () => {
  assert.deepEqual(find("方舟動物園")[0],[20]);
  assert.deepEqual(find('名称:"Ark Nova" 有集石')[0],[20]);
  assert.deepEqual(find('原名:"test: ONE"')[0],[21]);
  assert.deepEqual(find("id:20 BGG评分<8.46")[0],[20]);
  assert.deepEqual(find("!年份>=2022"),[[20],1,1]);
  assert.deepEqual(find("年份>=2024|扩展")[0],[22,24,26]);
});
test("box constraints may never combine dimensions from different editions", () => {
  assert.deepEqual(find("长<=30 宽<=25 高<=8"),[[21],5,2]);
  assert.deepEqual(find("高<=5 长<30")[0],[]);
  const result=engine().page({q:"(长<=21cm | 长>50) 宽:30 高:6"});
  assert.deepEqual(result.rows[0].box,[222,20,30,6]);
  assert.deepEqual(find("!长>25")[0],[20,21]);
});
test("separate edition columns can arrive on either side of the catalog", () => {
  const info = {...meta, separateBoxes:true, boxes:2, restBoxes:1};
  const columns = [[2,0,0,0,0,1], [111,222,333], [40000,20000,14567], [10000,30000,9432], [4000,6000,1123]];
  for (const early of [true, false]) {
    const index = new Search({...top,box:{}},info,terms);
    if (early) index.complete({...rest,box:{}});
    assert.equal(index.page({}).count, 7);
    assert.equal(index.page({q:"rp2 60m !x"}).count, 1);
    const pending = index.page({q:"长<30"});
    assert.ok(pending.pending && pending.waitingForBoxes);
    assert.equal(pending.count, undefined);
    assert.ok(index.resolve([20],true)[0].waitingForBoxes);
    assert.ok(index.page({q:"长<30", random:true}).pending);
    assert.throws(() => index.setBoxes([[2],...columns.slice(1)]), /尺寸/);
    assert.throws(() => index.setBoxes([columns[0], [111,-2,333], ...columns.slice(2)]), /尺寸/);
    assert.throws(() => index.setBoxes([columns[0], columns[1], [20001,null,9000], ...columns.slice(3)]), /尺寸/);
    assert.ok(index.page({q:"长<30"}).pending);
    index.setBoxes(columns);
    if (!early) {
      assert.ok(index.page({q:"长<30"}).pending);
      index.complete({...rest,box:{}});
    }
    const page = index.page({q:"长<30"});
    assert.deepEqual(page.rows.map(r=>r.box), [[222,20,30,6],[333,14.567,9.432,1.123]]);
    assert.equal(page.unknown, 5);
    assert.equal(page.randomCount, 1);
    assert.equal(index.page({q:"长<30 宽<15"}).count, 1);
    assert.equal(index.page({q:"长:14.567 宽:9.432 高:1.123"}).count, 1);
    assert.equal(index.resolve([20],true)[0].box[0], 111);
  }
});
test("the compact tail summary is identical to scanning individual rows", () => {
  const partial = engine(false), full = engine();
  for (const q of ["", "合作", "!扩展", "推荐双人 时长<=60 !扩展", "类别:推理 | 扩展", "重度<3", "!最佳双人", "长<10"]) {
    const before = partial.page({q}), after = full.page({q});
    assert.equal(before.count, after.count, q);
    assert.equal(before.unknown, after.unknown, q);
    const predicate = compile(q,dictionary(terms)).test;
    const brute = [];
    for(const data of [top,rest]) data.id.forEach((id,i)=>brute.push([id,predicate(data,i)]));
    assert.deepEqual(after.rows.map(r=>r.id),brute.filter(([,match])=>match).map(([id])=>id),q);
    assert.equal(after.unknown,brute.filter(([,match])=>match==null).length,q);
  }
  assert.equal(partial.page({q:"Bonus"}).pending,true);
  assert.equal(partial.page({q:"推荐双人 !扩展"}).pending,false);
  assert.equal(partial.page({q:"",random:false}).pending,true);
});
test("numeric sorting keeps missing values last and stable rank order", () => {
  assert.deepEqual(engine().page({sort:"-average"}).rows.map(r=>r.id),[24,22,20,21,25,23,26]);
  assert.deepEqual(engine().page({sort:"time"}).rows.map(r=>r.id),[22,20,21,23,24,25,26]);
});
test("unfinished and malformed expressions are visible errors, never an implicit match-all", () => {
  for (const q of ["(", ")", "评分>", "时长<xyz", "!","人数:0",'名称:"broken',"A|","合作||推理","重读>=2"]) {
    assert.throws(()=>engine().page({q}),Error,q);
  }
});
test("tag shortcuts preserve other conditions and escaped markup remains text", () => {
  assert.equal(toggleToken('名称:"a b" 合作','!合作'),'名称:"a b" !合作');
  assert.equal(toggleToken("评分>7 时长<=120","时长<=60","时长<="),"评分>7 时长<=60");
  assert.equal(toggleToken("时长<=60","时长<=60","时长<="),"");
  const content = cards([{name:'<img src=x onerror="1">',id:1}],terms,[]);
  assert.ok(!content.includes("<img src=x"));
  assert.match(content,/&lt;img/);
});

test("details pair each category and mechanism with its escaped BGG name on the same button", () => {
  const labels = {...terms, 2023:{...terms[2023], english:'Team <Play> & "Cooperation"'}};
  const row = {id:1, name:"Example", category:[1039], mechanic:[3002, 2023]};
  const html = details(row, labels, [3002]);
  assert.match(html, /类别<\/h3>.*data-tag="1039" aria-pressed="false"[^>]*>推理<span lang="en">Deduction<\/span><\/button>/);
  assert.match(html, /机制<\/h3>.*data-tag="3002" aria-pressed="true"[^>]*>推理<span lang="en">Deduction<\/span><\/button>/);
  assert.ok(html.includes('合作<span lang="en">Team &lt;Play&gt; &amp; &quot;Cooperation&quot;</span>'));
  assert.doesNotMatch(html, /<Play>/);
  const compact = cards([row], labels, []);
  assert.doesNotMatch(compact, /lang="en"/);
  assert.match(compact, /title="机制 · Deduction · 点击筛选，右键排除">推理<\/button>/);
  assert.doesNotMatch(details({id:2, name:"Other"}, labels, []), /all-tags/);
});

test("random details reuse the cover pack and offer another draw only when requested", () => {
  const [row] = engine().page({q:"id:20"}).rows;
  const draw = details(row,terms,[],true,{picture:true,reroll:true});
  assert.match(draw,/class="cover detail-cover" data-id="20" data-pack="0"/);
  assert.match(draw,/id="reroll" data-previous="20"/);
  assert.equal((draw.match(/class="links"/g) ?? []).length,1);
  assert.doesNotMatch(draw,/data-open/);
  assert.doesNotMatch(details(row,terms,[],false,{picture:true}),/id="reroll"/);
  assert.doesNotMatch(details(row,terms,[]),/detail-cover|id="reroll"/);
});

test("book and side pane share bilingual terms, links and the selected edition", () => {
  const [base] = engine().page({q:"id:20 宽>=30"}).rows;
  const row = {...base, display:'示例 <script>', name:'Title & "Subtitle"'};
  const book = details(row, terms, [2023], true);
  const pane = reader(row, terms, [2023]);
  for (const html of [book, pane]) {
    assert.equal((html.match(/gstonegames.com/g) ?? []).length, 1);
    assert.ok(html.includes("boardgameversion/222"));
    assert.ok(html.includes("20 × 30 × 6 cm"));
    assert.match(html, /data-tag="2023" aria-pressed="true"[^>]*>合作<span lang="en">Cooperative Game/);
    assert.ok(html.includes("示例 &lt;script&gt;"));
    assert.ok(html.includes("Title &amp; &quot;Subtitle&quot;"));
    assert.equal((html.match(/<dt>/g) ?? []).length, 10);
    assert.match(html,/<details class="detail-fold info-fold"><summary>包装与卡套[\s\S]*<dt>包装尺寸<\/dt>[\s\S]*boardgameversion\/222[\s\S]*<\/dl>/);
    assert.ok(html.includes('popovertarget='));
    assert.doesNotMatch(html,/<h3>包装/);
  }
  assert.ok(book.indexOf('class="links"') < book.indexOf('class="metrics"'));
});

test("box dimensions round only the visible text to the nearest half cm", () => {
  assert.equal(boxInfo({id:1}),'<dd class="box-size">—</dd>');
  assert.match(boxInfo({id:1,waitingForBoxes:true}),/data-box-for="1" hidden/);
  const view = boxInfo({box:[77,29.749,29.75,8.25]});
  assert.ok(view.includes('title="BGG 版本 #77 · 长 × 宽 × 高 29.749 × 29.75 × 8.25 cm"'));
  assert.ok(view.includes(">29.5 × 30 × 8.5 cm<"));
  assert.ok(boxInfo({box:[78,1.01,1.5,0.025]}).includes(">1 × 1.5 × &lt;0.5 cm<"));
});

test("index header reverse sorts keep missing values last", () => {
  const index = engine();
  const ids = sort => index.page({sort}).rows.map(row => row.id);
  assert.deepEqual(ids("-rank"), [23,22,21,20,24,25,26]);
  assert.deepEqual(ids("average"), [25,21,20,22,24,23,26]);
});

test("bit masks preserve high bits, an incomplete final word and unknowns through eviction", () => {
  const tail = {id:Array.from({length:101}, (_,i)=>100+i), alias:{}, box:{}, stone:{}};
  tail.name=tail.id.map(id=>"entry "+id);
  tail.year=tail.id.map(id=>id%7===0 ? null : id+1800);
  tail.expansion=tail.id.map(id=>id%5===0 ? null : id%2);
  tail.rank=tail.id.map(()=>null);
  const index = new Search(top,{top:4,total:105,restTypes:[40,40,21]},terms);
  index.complete(tail);
  for (let k=0;k<50;k++) {
    const q="(年份>=" + (1900 + k%40) + "|id:131) !扩展";
    const {test} = compile(q, dictionary(terms));
    const expected = [];
    let missing = 0;
    for (const table of [top,tail]) {
      table.id.forEach((id,i) => {
        const result = test(table,i);
        if (result) expected.push(id);
        if (result == null) missing++;
      });
    }
    const first = index.page({q});
    const actual = [];
    for (let page=1; page<=first.pages; page++) actual.push(...index.page({q,page}).rows.map(r=>r.id));
    assert.deepEqual(actual,expected);
    assert.equal(first.unknown,missing);
  }
});

test("rank pagination crosses into the unranked tail without dropping records", () => {
  const tail = {id:Array.from({length:49}, (_,i)=>100+i), alias:{}, box:{}, stone:{}};
  tail.name=tail.id.map(String);
  tail.expansion=tail.id.map(()=>0);
  const index=new Search(top,{top:4,total:53,restTypes:[49,0,0]},terms);
  assert.equal(index.page({page:3}).pending,true);
  index.complete(tail);
  const results = [1,2,3].flatMap(page=>index.page({page}).rows.map(r=>r.id));
  assert.deepEqual(results,[...top.id,...tail.id]);
  assert.equal(index.page({page:9}).page,3);
});

test("Chinese alias punctuation and fully quoted names are searchable", () => {
  const index = new Search({...top,alias:{0:["工业革命：伯明翰"]}},{top:4,total:4,restTypes:[0,0,0]},terms);
  assert.equal(index.page({q:"工业革命：伯明翰"}).count,1);
  assert.equal(index.page({q:'"Test: One"'}).count,1);
});

test("localized display titles stay searchable alongside aliases and the original", () => {
  const data = {...top, name:["Brass: Birmingham", ...top.name.slice(1)],
    display:{0:"工业革命：伯明翰"}, alias:{0:["工業革命：伯明翰"]}};
  const index = new Search(data,{top:4,total:4,restTypes:[0,0,0]},terms);
  for (const q of ["工业革命：伯明翰", "名称:伯明翰", "工業革命", '原名:"Brass: Birmingham"']) {
    assert.deepEqual(index.page({q}).rows.map(row => row.id), [20]);
  }
  assert.equal(index.page({q:"原名:伯明翰"}).count, 0);
  const {rows} = index.page({q:"伯明翰"});
  assert.match(cards(rows, terms, []), />工业革命：伯明翰<\/button>/);
  for (const view of [details(rows[0],terms,[]),reader(rows[0],terms,[])]) {
    assert.match(view,/class="copy-name"[^>]*>工业革命：伯明翰<\/button><\/h2>/);
    assert.match(view,/class="copy-name"[^>]*>Brass: Birmingham<\/button><\/p>/);
  }
});

function expansions() {
  const meta = {top:4, total:44, restTypes:[36,4,0], missingDetails:[3], details:6,
    expansionDetails:3, restDetails:3, boxes:2, restBoxes:2, separateBoxes:true};
  const catalog = {
    id:Array.from({length:40},(_,i) => 100+i),
    name:Array.from({length:40},(_,i) => "Extra " + i),
    rank:Array(40).fill(null), expansion:Array.from({length:40},(_,i) => +[1,5,31,37].includes(i)),
    average:Array(40).fill(7), alias:{31:["Bonus Card"]}, display:{31:"特别篇"}, stone:{31:701}, box:{},
    extra:{rows:[1,31,37],minPlayers:[1,1,3],maxPlayers:[4,2,6],minTime:[30,10,null],time:[70,45,null],
      weight:[3.2,2,null],weightVotes:[6,1,0],recommended:[null,[1,2],[3,4]],best:[null,[2,2],[4,4]],
      category:[[1039],null,[1039]],mechanic:[null,[2023],[3002]]},
  };
  const boxes = [Array.from({length:36},(_,i) => i===5?1:i===35?2:0),
    [401,402,403],[12000,21000,8000],[21000,8000,28000],[1200,2400,4600]];
  return {index:new Search(structuredClone(top),meta,terms),catalog,boxes};
}

test("packed expansions preserve the original order, unknowns and the !x fast path", () => {
  const {index,catalog,boxes} = expansions();
  assert.equal(index.page({q:"rp2 60m !x"}).pending,false);
  assert.equal(index.page({q:"rp2 60m"}).pending,true);
  assert.equal(index.page({q:"扩展"}).pending,true);
  assert.equal(index.page({}).randomCount,6);
  assert.equal(index.page({random:true}).pending,true);
  index.complete(catalog);
  const search = (q,sort) => index.page({q,sort});
  const ids = (q,sort) => search(q,sort).rows.map(x => x.id);
  assert.deepEqual(ids("扩展"),[101,105,131,137]);
  assert.deepEqual(ids("有详情"),[20,21,22,101,131,137]);
  assert.deepEqual(ids("扩展 有详情"),[101,131,137]);
  assert.deepEqual(ids("扩展 !有详情"),[105]);
  assert.equal(search("!有详情").randomCount,0);
  assert.equal(search("有详情").unknown,0);
  assert.equal(search("!有详情").count,38);
  assert.ok(suggestions("有详",terms).some(s => s.value==="有详情"));
  assert.deepEqual(ids("扩展 p2"),[101,131]);
  assert.deepEqual(ids("扩展 !p2"),[137]);
  assert.equal(search("扩展 !p2").unknown,1);
  assert.deepEqual(ids("扩展 !合作"),[137]);
  assert.equal(search("扩展 !合作").unknown,2);
  assert.deepEqual(ids("rp2 60m"),[20,131]);
  assert.deepEqual(ids("rp2 60m !x"),[20]);
  assert.deepEqual(ids("扩展|合作"),[20,21,101,105,131,137]);
  assert.deepEqual(ids("扩展","-time"),[101,131,105,137]);
  assert.deepEqual(ids("扩展","weight"),[131,101,105,137]);
  assert.deepEqual(ids("名称:特别篇"),[131]);
  assert.deepEqual(ids('"Bonus Card" m:合作'),[131]);
  assert.equal(index.page({page:2}).rows[11].id,131);
  const row = search("扩展 bp2").rows[0];
  assert.equal(row.rank,null);
  assert.equal(row.pack,1);
  assert.equal(row.stone,701);
  assert.equal(row.waitingForBoxes,true);
  assert.equal(search("扩展 长<=10").waitingForBoxes,true);
  index.setBoxes(boxes);
  assert.deepEqual(ids("扩展 长<=10 宽<=10"),[]);
  assert.equal(search("扩展 长<=10 合作").rows[0].box[0],403);
  assert.deepEqual(ids("扩展 !长<=10"),[101,131]); // 131 also has a 21 cm edition.
  assert.deepEqual(index.resolve([105,131]).map(r => r.pack),[undefined,1]);
  assert.equal(index.resolve([131],true)[0].box[0],402);
  assert.equal(index.resolve([131],true)[0].time,45);
  index.setPersonalIndex(new Map([["已玩",new Set([105,131])]]));
  assert.deepEqual(ids("@已玩 扩展 rp2"),[131]);
  assert.equal(search("@已玩").randomCount,1);
  assert.match(coverage(index.meta,search("扩展"),true),/玩法详情<\/dt><dd>6 <span>款<\/span>/);
});

test("later base games join filters and random draws even with expansions excluded", t => {
  const {index:source,catalog} = expansions();
  const index = new Search(structuredClone(top),
    {...source.meta,restDetailTypes:[1,2,0],restTypes:[37,3,0],expansionDetails:2},terms);
  catalog.expansion[31] = 0;
  assert.equal(index.page({q:"rp2 60m !x"}).pending,true);
  assert.equal(index.page({}).randomCount,6);
  index.complete(catalog);
  const result = index.page({q:"rp2 60m !x"});
  assert.deepEqual(result.rows.map(row=>row.id),[20,131]);
  assert.equal(result.randomCount,2);
  assert.equal(result.topCount,1);
  assert.equal(index.page({q:"!x"}).randomCount,4);
  assert.equal(index.page({q:"扩展"}).randomCount,2);
  assert.equal(index.page({q:"扩展 有详情"}).count,2);
  t.mock.method(Math,"random",()=>0.99999);
  assert.equal(index.page({q:"rp2 60m !x",random:true}).rows[0].id,131);
});

test("random draws include each detailed expansion exactly once and skip the previous one", t => {
  const {index,catalog,boxes} = expansions();
  index.setBoxes(boxes);
  index.complete(catalog);
  const random = t.mock.method(Math,"random");
  for (const [q,all] of [["",[20,21,22,101,131,137]],["扩展",[101,131,137]],["!扩展",[20,21,22]],
    ["扩展 rp2",[131]],["!扩展|合作",[20,21,22,131]],["扩展 长<=10",[131]]]) {
    for (const sort of ["rank","-weight","time","-average"]) for (const previousId of [0,20,105,131,137,999]) {
      const eligible = all.filter(id => all.length === 1 || id !== previousId);
      const sample = eligible.map((_,i) => {
        random.mock.mockImplementationOnce(() => (i+0.5)/eligible.length);
        const result = index.page({q,sort,random:true,previousId});
        assert.equal(result.randomCount,all.length);
        assert.deepEqual(result.rows.map(r=>r.id).sort((a,b)=>a-b),all);
        const [row] = result.rows;
        assert.equal(row.pack,+(row.id>=100));
        return row.id;
      });
      assert.deepEqual(sample.sort((a,b) => a-b),eligible,q + " " + sort);
    }
  }
});

test("reject inconsistent detail rows and protect the boundary between cover packs", () => {
  for (const rows of [[1,31],[1,1,37],[1,31,39],[1,37,31],[1,31,401]]) {
    const {index,catalog} = expansions();
    catalog.extra.rows = rows;
    assert.throws(() => index.complete(catalog), /补充详情/);
  }
  const {index,catalog} = expansions();
  index.complete(catalog);
  assert.equal(index.pack({slot:[500,501]},0),1);
  assert.equal(index.pack({slot:[500,501]},1),2);
});

test("sorting a full catalog keeps unmeasured and equal values in rank order", () => {
  const {index,catalog} = expansions();
  const size = 30003;
  index.meta.total = size + 4;
  index.meta.restTypes = [size - 4,4,0];
  catalog.id = Array.from({length:size},(_,i) => i+100);
  catalog.name = Array(size).fill("Extra");
  catalog.expansion.push(...Array(size-40).fill(0));
  catalog.rank = Array(size).fill(null);
  catalog.extra.weight[1] = top.weight[0];
  index.complete(catalog);
  for (const sort of ["weight","-weight","time","-time","weight"]) {
    const key = sort.replace("-","");
    const read = i => i<4 ? top[key][i] : catalog.extra[key][catalog.extra.rows.indexOf(i-4)];
    const expected = Array.from({length:size+4},(_,i) => i);
    expected.sort((a,b) => {
      const left = read(a), right = read(b);
      return left == null ? +(right != null) : right == null ? -1 : (sort[0]==="-" ? right-left : left-right);
    });
    assert.deepEqual(index.search("",sort).hits,expected);
    assert.deepEqual(index.search("扩展",sort).hits,[5,35,9,41].sort((a,b) => expected.indexOf(a)-expected.indexOf(b)));
  }
});

test("edition filters refine only uncertain rows, even without gameplay details", () => {
  const {index,catalog,boxes} = expansions();
  index.meta.boxes = index.meta.restBoxes = 3;
  boxes[0].push(1);
  for (const [i,value] of [404,9000,12000,2000].entries()) boxes[i+1].push(value);
  index.complete(catalog);
  index.setBoxes(boxes);
  const ids = q => index.page({q}).rows.map(r=>r.id);
  assert.deepEqual(ids("长<=10"),[131,132]);
  assert.deepEqual(ids("!有详情 长<=10"),[132]);
  assert.deepEqual(ids("扩展|长<=10"),[101,105,131,132,137]);
  assert.deepEqual(ids("!扩展 长<=10"),[132]);
  assert.deepEqual(ids("!(扩展|长<=10)"),[]);
  assert.deepEqual(ids("长<=10 宽<=15"),[132]);
  assert.deepEqual(ids("扩展 长<=10 宽<=15"),[]);
  assert.deepEqual(ids("!有详情 长<=10"),[132]);
  boxes[2][3] = 14000;
  index.setBoxes(boxes);
  assert.deepEqual(ids("!有详情 长<=10"),[]);
  assert.deepEqual(ids("!(扩展|长<=10)"),[132]);
});

test("spoken conditions agree with the compact filters and intervals require confirmation", () => {
  for (const [phrase,key] of [["两个人 半小时","p2 30m"],["兩個人 一小時以內","p2 60m"],
      ["不超过90分钟","90m"],["推荐三个人","rp3"],["!两个人","!p2"]]) {
    assert.deepEqual(find(phrase),find(key));
    assert.deepEqual(selectedFilters(phrase),selectedFilters(key));
  }
  assert.deepEqual(find('"两个人"')[0],[]);
  const q = "合作 2-4人 30-60分钟";
  const options = rangeSuggestions(q);
  assert.equal(options.length,3);
  assert.equal(insertSuggestion(q,options[2]).text,"合作 p2 p4 mt>=30 t<=60");
  assert.equal(rangeSuggestions('@"我的 2-4人 备用"').length,0);
  assert.deepEqual(summaries("rp5 bp4 45m",terms).players.map(x=>x.label),["荐5","佳4"]);
  assert.deepEqual(summaries("(rp5|bp4)",terms),{});
});

test("interval separators stay local to unquoted ranges, with independently removable limits", () => {
  for (const separator of ["-","－","–","—","~","～","到","至"]) {
    const text = "2"+separator+"4人 30"+separator+"60分钟";
    assert.equal(rangeSuggestions('"'+text+'"').length,0);
    const options = rangeSuggestions(text);
    assert.equal(insertSuggestion(text,options[2]).text,"p2 p4 mt>=30 t<=60");
  }
  for (const q of ["mt>=30 t<=60","时长<=60 最短时长>=30","60m minplaytime>=30"]) {
    const {time} = summaries(q,terms);
    assert.equal(filterLabel("time",time,false),"30–60 分钟");
    assert.equal(filterLabel("time",time,true),"30–60分");
    assert.equal(time.length,2);
    for (const item of time) assert.equal(selectedFilters(toggleToken(q,item.raw)).size,1);
  }
  assert.equal(filterLabel("time",summaries("mt>=30",terms).time,false),"最短≥30 分钟");
  assert.equal(filterLabel("players",summaries("两个人",terms).players,false),"支持 2 人");
  assert.equal(filterLabel("players",summaries("rp5 bp4",terms).players,false),"推荐 5 · 最佳 4");
});

test("an open poll stays open when no upper rule bound is known", () => {
  const data = {...top,maxPlayers:[5,null,6,null]};
  const index = new Search(data,meta,terms);
  assert.deepEqual(index.page({q:"rp10"}).rows.map(r=>r.id),[21]);
  assert.deepEqual(find("!rp10")[0],[20,21,22]);
});

test("age aliases preserve subtitle searches with and without a space", () => {
  const name = ["Blood Rage: Valhalla","Stone Age: The New Huts","Blood Rage:5th Player Expansion","Dark Age: 2017 Master Rules"];
  const index = new Search({...top,name,expansion:[0,0,1,0]},meta,terms);
  name.forEach((q,i) => assert.ok(index.page({q}).rows.some(row => row.id === top.id[i]),q));
});

test("age sources and language levels are distinct, including unknowns and exclusions", () => {
  const index = new Search({...top, age:[10,7,6,null], rage:[8,8,null,null], ld:[1,2,4,null], fewVotes:[0,1,2,null]},
    {...meta,total:4,restTypes:[0,0,0]},terms);
  for (const [q,ids,unknown] of [
    ["age : 7",[21],1],["age<=8",[21,22],1],["官方年龄≤8",[21,22],1],["rage<=8",[20,21],2],
    ["玩家年龄<=8 ld<=2",[20,21],1],["ld2",[21],1],["!ld2",[20,22],1],
    ["语言依赖度=1",[20],1],["r<=1",[20],0],["Age",[],0],["Rage",[],0]
  ]) {
    const page = index.page({q:normalizeSyntax(q)});
    assert.deepEqual(page.rows.map(r=>r.id),ids,q);
    assert.equal(page.unknown,unknown,q);
  }
  for (const bad of ["ld0","ld6","age=-1","rage=2.5"]) assert.throws(()=>index.page({q:bad}));
  for (const q of ["!ld2","age<=8","rage<=8"])
    assert.throws(() => engine().page({q}), /暂未收录建议年龄和语言依赖度/);
});

test("age completion edits only its fragment and language keeps the chosen operator", () => {
  const q = "rp2 8岁 30m";
  const ages = suggestions(q,terms,6);
  assert.deepEqual(ages.map(a=>insertSuggestion(q,a).text),["rp2 厂商年龄<=8 30m","rp2 玩家年龄<=8 30m"]);
  assert.deepEqual(suggestions('"8岁"',terms),[]);
  for (const token of ["语","语言","语言依赖","ld"]) {
    assert.deepEqual(suggestions(token,terms).map(a=>a.value),["ld1","ld2","ld3","ld4","ld5"]);
  }
  assert.equal(suggestions("ld<=",terms)[1].value,"ld<=2");
  assert.equal(toggleToken("rp2 rage<=8","玩家年龄<=10","玩家年龄<=",true,terms),"rp2 玩家年龄<=10");
  assert.equal(toggleToken("rp2 ld2","语言依赖<=1","语言依赖"),"rp2 语言依赖<=1");
  assert.equal(toggleToken("ld<=1 (ld2|ld3)","语言依赖:3","语言依赖"),"(ld2|ld3) 语言依赖:3");
  assert.deepEqual(summaries("ld<=2 age<=8",terms).more.map(a=>a.full),["≤少量文字","厂商≤8 岁"]);
});

test("partial age columns are rejected and traditional Chinese invokes the same options", () => {
  assert.throws(()=>new Search({...top,age:[8,7,6,null]},meta,terms),/年龄或语言/);
  assert.deepEqual(suggestions("８歲",terms).map(a=>a.value),["厂商年龄<=8","玩家年龄<=8"]);
  assert.equal(suggestions("語言",terms).length,5);
});

test("language mode keeps the selected level and unrelated query terms in place", () => {
  for (const alias of ["ld02","ld=2.0"]) {
    assert.equal(changeLanguageMode(alias,"<=",terms),"语言依赖<=2");
    assert.equal(toggleToken(alias,"语言依赖:3","语言依赖",undefined,terms),"语言依赖:3");
  }
  const q = 'rp2 ld2 !ld3 (ld4|ld5) "ld1" age<=8';
  const upper = changeLanguageMode(q,"<=",terms);
  assert.equal(upper,'rp2 语言依赖<=2 !ld3 (ld4|ld5) "ld1" age<=8');
  assert.equal(changeLanguageMode(upper,":",terms),q.replace("ld2","语言依赖:2"));
  assert.equal(changeLanguageMode("rp2 30m",":",terms),"rp2 30m");
});

test("only player counts expand and each breakdown uses its own denominator", () => {
  const row = {id:42,name:"Sample",age:10,rage:8,ld:2,fewVotes:3,best:[2,2]};
  for (const render of [details,reader]) {
    const plain = render(row,terms,[]);
    assert.doesNotMatch(plain,/player-toggle|玩家投票详情/);
    assert.match(plain,/8 岁起/);
    assert.match(plain,/少量文字，容易记忆/);
    assert.doesNotMatch(plain,/票少/);
    const html = render({...row,hasPlayerVotes:true},terms,[]);
    assert.match(html,/data-poll-id="42"[^>]*>最佳人数/);
    assert.equal(html.match(/class="poll-details"/g).length,1);
  }
  const votes = pollBreakdown([["2",241,5,1],["2+",2,1,195]]);
  assert.match(votes,/247 票.*97.6%.*241 票/);
  assert.match(votes,/2[+] 人.*198 票.*98.5%.*195 票/);
  assert.doesNotMatch(votes,/有效票数计算占比/);
  assert.throws(() => pollBreakdown([["2",2,-1,0]]));
});

test("packed poll columns round-trip missing data, high ages and zero flags", () => {
  const columns = {age:[196,7,6,null],rage:[8,8,null,null],ld:[1,2,4,null],fewVotes:[0,1,7,null]};
  const packed = structuredClone(columns);
  assert.equal(packPollColumns(packed),true);
  assert.equal(packPollColumns(packed),false);
  const index = new Search({...top,...packed},meta,terms);
  for (const [key,values] of Object.entries(columns)) assert.deepEqual(index.top[key],values);
  assert.throws(() => packPollColumns({...columns,age:[255]}),/编码范围/);
  assert.throws(() => new Search({...top,...packed,ld:"AQ=="},meta,terms),/列长度/);
});

test("player summaries only display counts supported by the rules", () => {
  const row = {id:482837,name:"Sample",minPlayers:2,maxPlayers:6,recommended:[4,null],best:[5,6]};
  for (const render of [details,reader]) {
    const html = render(row,terms,[]);
    assert.match(html,/推荐人数<\/dt><dd>4–6 人</);
    assert.match(html,/最佳人数<\/dt><dd>5–6 人</);
    assert.doesNotMatch(html,/投票范围超出|检索以规则/);
    const split = render({...row,recommended:[1,2,4,8],best:[7,null]},terms,[]);
    assert.match(split,/2、4–6 人/);
    assert.match(split,/最佳人数<\/dt><dd>—</);
    assert.match(render({...row,maxPlayers:null},terms,[]),/4\+ 人/);
  }
});

test("missing metrics use a dash while one-sided ranges keep their question mark", () => {
  const row = {id:42,name:"Sample",age:null,rage:null,ld:null};
  for (const render of [details,reader]) {
    const html = render(row,terms,[]);
    assert.doesNotMatch(html,/暂无数据|资料不足/);
    for (const label of ["支持人数","推荐人数","最佳人数",render === reader ? "游戏时长" : "时长","重度","厂商建议年龄","玩家建议年龄","语言依赖度"])
      assert.ok(html.includes("<dt>"+label+"</dt><dd>—</dd>"),label);
    const partial = render({...row,minPlayers:2,time:30},terms,[]);
    assert.match(partial,/2–\? 人/);
    assert.match(partial,/\?–30 分钟/);
  }
});

test("edition languages distinguish joint and separate editions and preserve unknowns", () => {
  const source = {...top,editionGroups:[[],[[0],[1]],[[0,1]],[[1]]],editionRows:[1,2,3,0]};
  const info = {...meta,editionLanguages:["Chinese","English"],restDetails:1,restDetailTypes:[1,0,0]};
  const index = new Search(source,info,terms);
  const extra = {rows:[1],editionRows:[1],editionGroups:[[],[[0],[0,1]]]};
  for (const key of ["minPlayers","maxPlayers","minTime","time","weight","weightVotes","recommended","best","category","mechanic"])
    extra[key] = [null];
  index.complete({...rest,extra});
  const ids = q=>index.page({q}).rows.map(row=>row.id);
  for (const q of ["有中文","lang:zh","版本語言：中文","出版语言:Chinese","lang=中文"])
    assert.deepEqual(ids(q),[20,21,25]);
  assert.deepEqual(ids("单语:中文"),[20,25]);
  assert.deepEqual(ids("multi:中文"),[21,25]);
  assert.deepEqual(ids("单语:中文 多语:中文"),[25]);
  assert.deepEqual(ids("!lang:中文"),[22]);
  assert.deepEqual(ids("lang!=Chinese"),[22]);
  assert.equal(index.page({q:"lang:中文"}).unknown,3);
  assert.deepEqual(ids("lang:中文 rp2 60m !x"),[20]);
  assert.deepEqual(index.resolve([25],true)[0].editionLanguages,["中文","英语"]);
  assert.throws(()=>ids("lang:简体中文"),/未收录版本语言/);
  assert.throws(()=>engine().page({q:"lang:zh"}),/暂未收录版本语言/);
  assert.throws(()=>new Search({...source,editionRows:[1,2,3,9]},info,terms),/版本语言索引/);
});

test("有中文 toggles the same condition as older links without editing groups or quoted titles", () => {
  const q = 'lang:zh !lang:日语 (单语:中文|多语:英语) "有中文"';
  assert.equal(toggleToken(q,"有中文","",false,terms),q.slice(8));
  assert.equal(toggleToken("rp2 !有中文","有中文","",true,terms),"rp2 有中文");
  assert.ok(selectedFilters("有中文").has("版本语言:中文"));
  assert.ok(!selectedFilters('(有中文|rp2) "有中文"').has("版本语言:中文"));
  assert.ok(suggestions("有中",terms).some(x=>x.value==="有中文"));
  assert.doesNotMatch(menu("more",{q:""},terms,[]),/data-edition/);
});

test("edition details list each language once and keep short lists inline", () => {
  const index = new Search({...top,editionRows:[1,2,0,0],
    editionGroups:[[],[[0,4,5],[1],[2,3,0],[4]],[[2],[4,3]]]},
    {...meta,editionLanguages:["Chinese","English","German","French","Korean","Japanese"]},terms);
  const [a,b] = index.resolve([20,21],true);
  assert.deepEqual(a.editionLanguages,["中文","英语","日语","韩语","德语","法语"]);
  assert.deepEqual(b.editionLanguages,["韩语","德语","法语"]);
  const render = editionLanguages => details({id:1,name:"Test",pack:0,editionLanguages},terms,[])
    .match(/class="credit-row edition-row"><dt>版本语言<\/dt><dd>(.*?)<\/dd>/)[1];
  assert.equal(render([]),"未知");
  assert.equal(render(["中文"]),"<bdi>中文</bdi>");
  assert.equal(render(["中文","英语","日语"]).replaceAll(/<\/?bdi>/g,""),"中文、英语、日语");
  assert.doesNotMatch(render(a.editionLanguages),/单语|多语/);
});

test("catalog editions are independent of gameplay slots and random eligibility", () => {
  for (const partial of [false,true]) {
    const index = new Search({...top,editionRows:[0,0,0,0],editionGroups:[[]]},
      {...meta,editionLanguages:["Chinese","English"],restDetails:+partial,restDetailTypes:[+partial,0,0]},terms);
    assert.equal(index.page({q:"有中文"}).pending,true);
    const tail = {...rest,editionRows:[1,2,0],editionGroups:[[],[[0]],[[1]]]};
    if (partial) {
      tail.extra = {rows:[1]};
      for (const key of ["minPlayers","maxPlayers","minTime","time","weight","weightVotes","recommended","best","category","mechanic"])
        tail.extra[key] = [null];
    }
    index.complete(tail);
    const result = index.page({q:"有中文"});
    assert.deepEqual(result.rows.map(row=>row.id),[24]);
    assert.equal(result.randomCount,0);
    assert.equal(result.unknown,5);
    const [game] = index.resolve([24],true);
    assert.deepEqual(game.editionLanguages,["中文"]);
    for (const render of [details,reader]) {
      const html = render(game,terms,[]);
      assert.match(html,/版本语言.*中文/);
      assert.doesNotMatch(html,/data-credits-for/);
    }
    assert.deepEqual(index.page({q:"!有中文"}).rows.map(row=>row.id),[25]);
    assert.equal(index.page({q:"有中文 rp2"}).count,0);
    assert.throws(()=>compile("lang:简体中文",dictionary(terms,["Chinese"])),/未收录版本语言/);
  }
});

test("checkboxes leave unfinished fields at the end for completion", () => {
  for (const draft of ["pub:","!pub:","m:","lang:","评分>="]) {
    const q = "rp2 "+draft;
    for (const word of ["有中文","!扩展"]) {
      const next = toggleToken(q,word,"",true,terms);
      assert.equal(next,"rp2 "+word+" "+draft);
      assert.equal(toggleToken(next,word,"",false,terms),q);
    }
  }
  assert.equal(toggleToken("(rp2|pub:","有中文"),"有中文 (rp2|pub:");
  assert.equal(toggleToken("rp2 | pub:","有中文"),"有中文 rp2 | pub:");
  assert.equal(toggleToken('"pub:"',"有中文"),'"pub:" 有中文');
});

test("a checkbox cannot become the operand of an unfinished expression", () => {
  for (const q of ['rp2 !','rp2 |','rp2|','rp2 | !','rp2 (','rp2 (bp2 | 60m',
    'rp2 "partial  title','rp2 pub:"Foo !扩展 有中文','rp2 (pub:"Foo | Bar','rp2 名称:"有中文']) {
    for (const [word,key] of [["有中文","版本语言:中文"],["!扩展","!扩展"]]) {
      const next = toggleToken(q,word,"",true,terms);
      assert.ok(selectedFilters(next,terms).has(key),next);
      assert.equal(toggleToken(next,word,"",false,terms),q);
    }
  }
  assert.equal(toggleToken("rp2 !","有中文"),"rp2 有中文 !");
  assert.equal(toggleToken("rp2 |","有中文"),"有中文 rp2 |");
  assert.equal(toggleToken('rp2 pub:"Foo Bar',"有中文"),'rp2 有中文 pub:"Foo Bar');
  assert.equal(toggleToken('rp2 "Foo Bar"',"有中文"),'rp2 "Foo Bar" 有中文');
});

test("only the positive Chinese filter is represented by the checkbox alone", () => {
  for (const q of ["!有中文","!lang:zh","lang!=zh","版本语言!=中文"]) {
    assert.ok(compile(q,dictionary(terms,["Chinese"])).filterGroups.has("more"));
    assert.equal(summaries(q,terms).more[0].label,"排除中文版");
    assert.equal(toggleToken(q,summaries(q,terms).more[0].raw),"");
  }
  for (const q of ["有中文","lang:zh","!lang!=zh"])
    assert.ok(!compile(q,dictionary(terms,["Chinese"])).filterGroups.has("more"));
});

test("finishing a negated title or field keeps both quick filters outside the draft", () => {
  for (const [draft,end] of [['! "方舟','"'],['| ! "方舟','"'],['! "Ark Nova','"'],
    ['"方舟','"'],['"方舟  2 人 有中文','"'],['!!pub:','FFG'],['!!m:','合作']]) {
    const q = "rp2 "+draft;
    for (const word of ["有中文","!扩展"]) {
      const next = toggleToken(q,word,"",true,terms);
      assert.equal(toggleToken(next,word,"",false,terms),q);
      const completed = normalizeSyntax(next+end);
      assert.ok(completed.startsWith(word+" ") || completed.startsWith("rp2 "+word+" "),completed);
      assert.equal(toggleToken(completed,word,"",false,terms),normalizeSyntax(q+end));
    }
  }
});

test("independent filter toggles agree with repeated negations and inequality", () => {
  for (const prefix of ["!","!!","!!!","!!!!","! ! ","!! ! "]) {
    const odd = prefix.replaceAll(" ","").length % 2 === 1;
    for (const term of ["有中文","lang:zh","lang!=zh"]) {
      const q = prefix + term;
      const excluded = odd !== term.includes("!=");
      assert.equal(selectedFilters(q).has("版本语言:中文"),!excluded,q);
      assert.equal(summaries(q,terms).more?.[0].label,excluded ? "排除中文版" : undefined,q);
      assert.equal(toggleToken(q,"有中文","",true,terms),"有中文");
      assert.equal(toggleToken(q,"有中文","",false,terms),"");
    }
    assert.equal(selectedFilters(prefix+"x").has("!扩展"),odd);
  }
  assert.equal(toggleToken('"!!!有中文" (!!有中文|rp2)',"有中文"),'"!!!有中文" (!!有中文|rp2) 有中文');
});

test("a spaced comparison keeps its operand slot when adding a checkbox", () => {
  for (const op of [">=","<=","=","!=","==",">","<"]) {
    const draft = "rp2 评分 "+op;
    for (const word of ["有中文","!扩展"]) {
      const edited = toggleToken(draft,word,"",true,terms);
      assert.ok(edited.endsWith("评分 "+op),edited);
      assert.equal(toggleToken(edited,word,"",false,terms),draft);
      assert.equal(toggleToken(edited+"7",word,"",false,terms),"rp2 评分"+op+"7");
    }
  }
});

test("removing a chip preserves the opposite condition and grouped filters", () => {
  for (const yes of ["有中文","!!有中文","lang:zh"]) {
    const q = "rp2 "+yes+" lang!=zh";
    assert.equal(removeCondition(q,"lang!=zh",terms),"rp2 "+yes);
    assert.equal(removeCondition(q,yes,terms),"rp2 lang!=zh");
    assert.equal(toggleToken(q,"有中文","",true,terms),"rp2 有中文");
  }
  assert.equal(removeCondition("!rp2 rp2 (rp2|rp3)","rp2",terms),"!rp2 (rp2|rp3)");
});

test("tag toggles recognize long English phrases after repeated negation", () => {
  const labels = {...terms,
    2082:{title:"工人放置",english:"Worker Placement",aliases:[],kind:"mechanic",count:5},
    2000:{title:"骰子工放",english:"Worker Placement with Dice Workers",aliases:[],kind:"mechanic",count:7},
  };
  for (const id of [2082,2000]) for (const scope of ["","m:"]) {
    const term = scope+labels[id].english;
    for (const prefix of ["!!!","! ! ! "]) {
      const q = "rp2 "+prefix+term;
      assert.equal(toggleTag(q,id,labels),"rp2 "+term.replace(/^m:/,"机制:"));
      assert.equal(toggleTag(q,id,labels,true),"rp2");
    }
    assert.equal(toggleTag("rp2 !!"+term,id,labels),"rp2");
  }
});

test("a negated expansion accepts legacy numeric comparisons", () => {
  for (const prefix of ["!x","! x","！ ｘ","!扩展","! 扩展"]) {
    for (const [raw,op] of [["《=0","<=0"],["《＝０","<=0"],["《1","<1"],["《 １","<1"]]) {
      assert.deepEqual(find(prefix+" "+raw),find("!x"+op));
      assert.deepEqual(find(prefix+" "+raw+" rp2"),find("!x"+op+" rp2"));
    }
  }
});

test("numeric expansion comparisons stop at Chinese separators and later comparisons", () => {
  for (const prefix of ["!x","! x","！ ｘ","!扩展","! 扩展"]) {
    for (const sep of [" ","，","、","；","　"]) {
      for (const [suffix,expected] of [["rp2","rp2"],["评分》7","评分>7"],["评分 》＝ ７","评分>=7"]]) {
        const query = prefix+" 《1"+sep+suffix;
        assert.deepEqual(find(query),find("!x<1 "+expected),query);
      }
    }
  }
});

test("legacy comparisons accept units for numeric fields", () => {
  for (const suffix of ["时长》60m","t》60分钟","t》=60m","最短时长》30分","rp2 t》60MIN",
    "t》 = 60m","rp2 t》 60min","时长》 60分钟","Time》60m",
    "长》30cm","宽》=20厘米","盒高》8.5CM","评分》7.5"]) {
    const raw = "!x 《1 "+suffix;
    const canonical = "!x <1 "+suffix.replace("》",">");
    assert.equal(normalizeSyntax(raw),canonical);
    assert.deepEqual(find(raw),find(canonical),raw);
  }
  assert.equal(normalizeSyntax("!x 《=1 t》 60m"),"!x <=1 t> 60m");
});

test("logical operators before a duration field use legacy comparison syntax", () => {
  for (const suffix of ["!t》 60m","(t》 60m | rp2)","|t》 60m","| t》 60m","!!t》 60m",
    "( !t》 60m | rp2)","((t》 60m))","！ｔ》 ６０ｍ","｜ｔ》 ６０ｍ","（ 时长》 60min ）"]) {
    const raw = "!x 《1 "+suffix;
    const canonical = normalizeSyntax("!x <1 "+suffix.replace("》",">"));
    assert.equal(normalizeSyntax(raw),canonical);
    assert.deepEqual(find(raw),find(canonical),raw);
  }
});

test("legacy comparisons are identical when typed or pasted", () => {
  for (const [raw,canonical] of [
    ["!x 《1 评分》7","!x <1 评分>7"],
    ["!扩展 《1 时长》60m","!扩展 <1 时长>60m"],
    ["!x 《1 !t》 60m","!x <1 !t> 60m"],
    ["!x 《1 (t》 60m | rp2)","!x <1 (t> 60m | rp2)"],
  ]) {
    let typed = "";
    for (const c of raw) typed = normalizeSyntax(typed+c);
    assert.equal(typed,canonical,raw);
    assert.equal(normalizeSyntax(raw),canonical,raw);
    assert.deepEqual(find(typed),find(canonical),raw);
  }
});

test("pasted comparison chains retain their meaning on toggle", () => {
  for (const prefix of ["!x","! x","!扩展"]) {
    for (const rest of ["1 rp2","1，rp2","1 60m","1 评分>=7","1 评分》7"]) {
      const q = prefix+" 《"+rest;
      const edited = toggleToken(q,"有中文","",true,terms);
      assert.deepEqual(find(toggleToken(edited,"有中文","",false,terms)),find(q),edited);
      assert.ok(selectedFilters(edited,terms).has("版本语言:中文"),edited);
      assert.equal(selectedFilters(edited,terms).has("!扩展"),false,edited);
    }
  }
});
