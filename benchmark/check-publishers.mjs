// Run against a complete local export. Counts come from the source columns,
// independently of the search engine and of the small detail packs.
import {unpackDetails} from "../web/engine.js";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import {uiBrowser} from "./ui-browser.mjs";
import {serve} from "../web/serve.mjs";

const {urls,meta} = JSON.parse(readFileSync(".benchmark/web-dist.json"));
const part = key => JSON.parse(readFileSync(join("dist",urls[key])));
const packs = [urls["credits-front"] && part("credits-front"),part("credits")].filter(Boolean);
const names = packs.flatMap(p => p.names);
const rows = packs.flatMap(p => p.publisher);
const first = packs.flatMap(p => p.first);
assert.equal(first.length,rows.length);
assert.equal(first.filter(Boolean).length,meta.credits.first);
const firstId = i => first[i] ? names[rows[i][first[i]-1]][0] : null;
assert.equal(rows.filter(Boolean).length,meta.credits.publisher);
const count = id => rows.filter(row => row?.some(n => names[n][0] === id)).length;
const brand = new Set([60468,57274,60462]);
const brandCount = rows.filter(row => row?.some(n => brand.has(names[n][0]))).length;
// The rendered word may use a quoted name, but every shard must also
// retain the same BGG IDs, roles and ordering as the searchable columns.
function checkDetailPacks() {
  const html = readFileSync("dist/index.html","utf8");
  const {creditFiles} = JSON.parse(html.match(/<script id="config" type="application\/json">(.*?)<\/script>/)[1]);
  const rest = part("rest");
  const extra = urls["rest-extra"] ? unpackDetails(part("rest-extra"),rest.id.length) : rest.extra;
  const ids = top.concat((extra?.rows ?? []).map(i => rest.id[i]));
  const columns = [packs.flatMap(p => p.designer),packs.flatMap(p => p.artist),rows];
  let pack, last;
  for (const [i,id] of ids.entries()) {
    const index = i < meta.top ? Math.floor(i/500) : Math.ceil(meta.top/500)+Math.floor((i-meta.top)/500);
    if (index !== last) {
      pack = JSON.parse(readFileSync(join("dist",creditFiles.prefix+index+".json")));
      last = index;
    }
    assert.equal(pack[id]?.[3] ?? 0,first[i],"BGG " + id + " first publisher");
    columns.forEach((column,role) => {
      const actual = pack[id]?.[role]?.map(([name,ambiguous,identity]) => [identity ?? ambiguous,name]);
      assert.deepEqual(actual,column[i]?.map(n => names[n]),"BGG "+id+" role "+role);
    });
  }
  assert.equal(last+1,creditFiles.count);
  console.log(ids.length,"款游戏的署名与",creditFiles.count,"个详情分片逐项一致");
}
const top = part("top").id.concat(urls["top-tail"] ? part("top-tail").id : []);
const wingspan = rows[top.indexOf(266192)];
checkDetailPacks();
const server = await serve("dist");
const base = "http://127.0.0.1:" + server.address().port + "/";
const browser = await uiBrowser();
try {
  {
    const ctx = await browser.newContext();
    await ctx.route(url => /^https?:$/.test(url.protocol) && !url.href.startsWith(base),r => r.abort());
    const page = await ctx.newPage();
    ctx.setDefaultTimeout(12000);
    const errors = [];
    ctx.on("page",tab => tab.on("pageerror",e => errors.push(e.message)));
    page.on("pageerror",e => errors.push(e.message));
    const ready = 'html[data-index=full] #results[aria-busy=false] .record';
    await page.goto(base + "#q=id:266192");
    await page.waitForSelector(ready);
    await page.locator(".record h2 [data-open]").first().click();
    const detail = page.locator("#detail");
    await detail.locator(".first-publisher").waitFor();
    const original = page.url();
    const middle = {button:"middle"};
    for (const [role,options] of [["d",middle],["a",middle],["pub",middle],["first",middle],
      ["pub",{modifiers:["ControlOrMeta"]}]]) {
      const link = detail.locator('[data-credit^="'+role+':"]').first();
      const word = await link.getAttribute("data-credit");
      const [tab] = await Promise.all([ctx.waitForEvent("page"),link.click(options)]);
      await tab.waitForSelector(ready);
      assert.equal(await tab.inputValue("#query"),word);
      assert.deepEqual([...new URLSearchParams(new URL(tab.url()).hash.slice(1))],[["q",word]]);
      assert.equal(await tab.evaluate(()=>window.opener),null);
      await tab.close();
      assert.equal(page.url(),original);
      assert.equal(await page.inputValue("#query"),"id:266192");
      assert.ok(await detail.isVisible());
    }
    await detail.locator(".first-publisher").click();
    await page.waitForSelector('html[data-credits=ready] #results[aria-busy=false] .record');
    assert.equal(await page.inputValue("#query"),'id:266192 first:"Stonemaier Games"');
    assert.match(await page.innerText("#notice"),/推测/);
    const sm = first.filter((_,i)=>firstId(i)===23202).length;
    const imported = rows.filter((row,i)=>row?.some(n=>names[n][0]===8147) &&
      first[i] && firstId(i)!==8147).length;
    for (const [q,n] of [["sm",count(23202)],["Ar",count(29412)],["首发:ar",first.filter((_,i)=>firstId(i)===29412).length],
      ["dw",count(33706)],["筹码社",count(22593)],["gF9",count(11420)],
      ["鳐鳐鱼",count(54519)],["桌木鳥",count(57363)],["游隙时光",brandCount],
      ["pub:#60462",count(60462)],["Gap Times",brandCount],['pub:"YaoPlay"',count(57274)],
      ["!pub:遊隙時光",meta.credits.publisher-brandCount],
      ["首发:ctg",first.filter((_,i)=>firstId(i)===22593).length],["游戏工坊",count(26)],
      ["遊人碼頭",count(12540)],["出版方：香蕉",count(35928)],["米宝海豚",count(36763)],
      ["首發：一刻館",first.filter((_,i)=>firstId(i)===30552).length],["原石桌游",count(45510)],
      ["首發：SM社",sm],["出版社:奇思工作室",count(8147)],
      ["pub:游卡 !首发:游卡",imported],["!首发:SM社",meta.credits.first-sm]]) {
      await page.fill("#query",q);
      await page.press("#query","Enter");
      await page.waitForFunction(n=>document.querySelector("#count b")?.textContent===n,n.toLocaleString("en-US"));
    }
    assert.equal(await page.getAttribute("#results","data-unknown"),String(meta.total-meta.credits.first));
    for (const q of ["游隙","pub:Gap Ti"]) {
      await page.fill("#query",q);
      const option = page.locator("#suggestions [role=option]").filter({hasText:"YaoPlay"});
      await option.waitFor();
      assert.ok((await option.innerText()).includes(brandCount+" 款"));
      await option.click();
      assert.equal(await page.inputValue("#query"),"pub:游隙时光");
      await page.waitForFunction(n=>document.querySelector("#count b")?.textContent===String(n),brandCount);
    }
    await page.locator(".record h2 [data-open]").first().click();
    const publisher = detail.locator('[data-credit="pub:游隙时光"]').first();
    await publisher.waitFor({state:"attached"});
    if (!await publisher.isVisible()) await detail.locator(".credit-row:has(.publisher-list) summary").click();
    assert.match(await publisher.innerText(),/^(游隙时光|YaoPlay|Gap Times)$/);
    assert.equal(new URLSearchParams((await publisher.getAttribute("href")).slice(1)).get("q"),"pub:游隙时光");
    await publisher.click({button:"right"});
    assert.equal(await page.inputValue("#query"),"!pub:游隙时光");
    await page.fill("#query","码头");
    await page.locator("#suggestions [role=option]").filter({hasText:"Game Harbor"}).click();
    await page.waitForFunction(n=>document.querySelector("#count b")?.textContent===n,count(12540).toLocaleString("en-US"));
    assert.equal(await page.inputValue("#query"),"pub:#12540");
    await page.click("#help");
    await page.click("#codes-tab");
    await page.click("#codes details summary");
    await page.click("[data-first-publisher]");
    await page.waitForFunction(n=>document.querySelector("#count b")?.textContent===n,sm.toLocaleString("en-US"));
    assert.equal(await page.inputValue("#query"),"首发:SM社");
    const input = page.locator("#query");
    await input.focus();
    await input.evaluate(el=>{
      el.dispatchEvent(new CompositionEvent("compositionstart",{bubbles:true}));
      el.value = "首发：you";
      el.dispatchEvent(new InputEvent("input",{bubbles:true,isComposing:true}));
    });
    assert.equal(await input.inputValue(),"首发：you");
    await input.evaluate(el=>{
      el.value = "首发：游卡";
      el.dispatchEvent(new CompositionEvent("compositionend",{bubbles:true}));
    });
    assert.equal(await input.inputValue(),"首发:游卡");
    await page.waitForFunction(n=>document.querySelector("#count b")?.textContent===n,
      first.filter((_,i)=>firstId(i)===8147).length.toLocaleString("en-US"));
    await input.evaluate(el=>{
      el.value = "出版社：奇思工作室 ！首发：游卡";
      el.dispatchEvent(new InputEvent("input",{bubbles:true,inputType:"insertFromPaste"}));
    });
    await page.waitForFunction(n=>document.querySelector("#count b")?.textContent===n,imported.toLocaleString("en-US"));
    await page.fill("#query","首发:sm");
    await page.locator("#suggestions [role=option]").filter({hasText:"Stonemaier Games"}).first().click();
    await page.waitForFunction(n=>document.querySelector("#count b")?.textContent===n,sm.toLocaleString("en-US"));
    for (const q of ["七连翻","七連翻","7连翻"]) {
      const previous = await page.getAttribute("#results","data-sequence");
      await page.fill("#query",q);
      await page.press("#query","Enter");
      await page.waitForSelector('#results[aria-busy=false]:not([data-sequence="'+previous+'"]) .record[data-id="420087"]');
      assert.ok(await page.isVisible('.record[data-id="463441"]'));
    }
    assert.deepEqual(errors,[]);
    console.log("署名独立新标签页、首发与排除、出版社别名、数字别名通过",{sm,imported});
    await ctx.close();
  }
  for (const token of ["FFG","#17",'"Fantasy Flight Games"', "#017", '"Fantasy  Flight Games"', "Fantasy Flight Games","Fantasy"]) {
    const page = await browser.newPage({viewport:{width:390,height:844}});
    await page.route(url => /^https?:$/.test(url.protocol) && !url.href.startsWith(base),r => r.abort());
    await page.goto(base+"#q="+encodeURIComponent("pub:"+token));
    await page.waitForSelector('html[data-index=full][data-credits=ready] #results[aria-busy=false] .record');
    if (token === "Fantasy Flight Games") {
      await page.click("#random");
      await page.click("#draw[open] .draw-close");
    }
    await page.locator(".record h2 [data-open]").first().click();
    const company = page.locator('#detail [data-credit^="pub:"]').filter({hasText:"Fantasy Flight Games"}).first();
    await company.waitFor({state:"attached"});
    if (!await company.isVisible()) await page.click("#detail .credit-row:has(.publisher-list) summary");
    await company.click({button:"right"});
    const fuzzy = token === "Fantasy";
    assert.equal(await page.inputValue("#query"),(fuzzy ? "pub:Fantasy " : "")+'!pub:"Fantasy Flight Games"');
    await page.waitForFunction(n => document.querySelector("#count b")?.textContent === n,
      (fuzzy ? rows.filter(row => row?.some(n => /fantasy/i.test(names[n][1])) &&
        !row.some(n => names[n][0] === 17)).length : meta.credits.publisher-count(17)).toLocaleString("en-US"));
    await page.close();
  }
  for (const [q,role,id,expected] of [
    ["a:The Mico","a",70533,"75,914"],["复杂哥","d",12396,"127,348"],
    ["颜欧图","a",64844,"76,065"],["!!pub:FFG","pub",17,"160,902"],
    ["!pub!=FFG","pub",17,"160,902"],["pub:Roxley","pub",21765,"162,826"]
  ]) {
    const page = await browser.newPage({viewport:{width:390,height:844}});
    page.setDefaultTimeout(10000);
    await page.route(url => /^https?:$/.test(url.protocol) && !url.href.startsWith(base),r => r.abort());
    await page.goto(base+"#q="+encodeURIComponent(q));
    await page.waitForSelector('html[data-index=full][data-credits=ready] #results[aria-busy=false] .record');
    if (q === "pub:Roxley") {
      await page.click("#random");
      await page.click("#draw[open] .draw-close");
    }
    await page.locator(".record h2 [data-open]").first().click();
    const credit = page.locator('#detail [data-credit^="'+role+':"][data-credit-id="'+id+'"]').first();
    await credit.waitFor({state:"attached"});
    if (!await credit.isVisible()) await credit.locator("xpath=ancestor::details/summary").click();
    const word = await credit.getAttribute("data-credit");
    await credit.click({button:"right"});
    assert.equal(await page.inputValue("#query"),"!"+word);
    await page.waitForSelector('#results[aria-busy=false] .record');
    assert.equal(await page.innerText("#count b"),expected);
    await page.close();
    console.log(q,"切换排除通过");
  }
  {
    const page = await browser.newPage({viewport:{width:390,height:844}});
    page.setDefaultTimeout(10000);
    await page.route(url => /^https?:$/.test(url.protocol) && !url.href.startsWith(base),r => r.abort());
    await page.goto(base);
    for (const [name,n] of [["Level 99 Games","251"],["Selchow & Righter","207"],
      ["Salt & Pepper Games","106"],["Competo / Marektoy","132"],["Thames & Kosmos","93"],
      ["2M Giochi","1"],["P24 Solutions","1"],["#14 Productions","2"]]) {
      await page.fill("#query","pub:"+name);
      await page.waitForFunction(n => document.querySelector("#count b")?.textContent === n,n);
      await page.locator("#suggestions button").filter({hasText:name}).first().click();
      assert.equal((await page.inputValue("#query")).trim(),'pub:"'+name+'"');
      console.log(name,"搜索和补全通过");
    }
    for (const [q,prefix,n] of [
      ["pub:FFG pub:","","2,007"],["pub:FFG !pub:","!","160,902"],
      ["pub:Fantasy Flight Games pub:","","2,007"],["pub:FFG | pub:","pub:FFG | ","2,007"]
    ]) {
      await page.fill("#query",q);
      await page.locator("#suggestions button").filter({hasText:"Fantasy Flight Games"}).first().click();
      await page.waitForFunction(q => document.querySelector("#query").value === q,prefix+'pub:"Fantasy Flight Games"');
      await page.waitForSelector("#results[aria-busy=false] .record");
      assert.equal(await page.innerText("#count b"),n);
    }
    console.log("下拉补全去重、排除和保留或条件通过");
    await page.close();
  }
  if (urls["credits-front"]) for (const waitForTail of [false,true]) {
    const page = await browser.newPage({viewport:{width:390,height:844}});
    page.setDefaultTimeout(10000);
    const tail = Promise.withResolvers();
    await page.route(url => /^https?:$/.test(url.protocol) && !url.href.startsWith(base),r => r.abort());
    await page.route("**/credits.*.json",async route => { await tail.promise; await route.continue(); });
    await page.goto(base+"#q=pub:%2321765",{waitUntil:"domcontentloaded"});
    await page.locator('.record[data-id="224517"] h2 [data-open]').click();
    const publisher = page.locator('#detail [data-credit^="pub:"]').filter({hasText:/^Roxley$/});
    await publisher.waitFor({state:"attached"});
    if (!await publisher.isVisible()) await page.click("#detail .credit-row:has(.publisher-list) summary");
    if (waitForTail) {
      tail.resolve();
      await page.waitForSelector("html[data-credits=ready]");
    }
    await publisher.click({button:"right"});
    assert.equal(await page.inputValue("#query"),'!pub:"Roxley"');
    tail.resolve();
    await page.waitForFunction(n => document.querySelector("#count b")?.textContent === n,
      (meta.credits.publisher-count(21765)).toLocaleString("en-US"));
    await page.close();
  }
  if (urls["credits-front"]) {
    // First publisher click on a fully loaded catalog, with both downloads held.
    const page = await browser.newPage({viewport:{width:390,height:844},hasTouch:true});
    page.setDefaultTimeout(10000);
    await page.route(url => /^https?:$/.test(url.protocol) && !url.href.startsWith(base),r => r.abort());
    const front = Promise.withResolvers(), tail = Promise.withResolvers();
    await page.route("**/credits-front.*.json",async route => { await front.promise; await route.continue(); });
    await page.route("**/credits.*.json",async route => { await tail.promise; await route.continue(); });
    await page.goto(base + "#q=id:266192");
    await page.waitForSelector('html[data-index=full] #results[aria-busy=false] .record');
    await page.locator(".record h2 [data-open]").first().tap();
    await page.locator('#detail [data-credit^="pub:"]').first().tap();
    await page.waitForFunction(() => document.querySelector("#count").textContent === "检索中…");
    await page.locator('#results .record[data-id="266192"] h2 [data-open]').tap();
    await page.waitForSelector("#detail[open]");
    await page.tap("#detail .close");
    assert.equal(await page.isVisible("#progress"),false);
    assert.equal(await page.locator("#count b").count(),0);
    front.resolve();
    await page.waitForSelector('#results:not([inert])[aria-busy=true] .record[data-id="266192"]');
    assert.equal(await page.textContent("#count b"),"1");
    assert.equal(await page.isVisible("#notice"),false);
    await page.fill("#query","rp2 60m !x");
    await page.press("#query","Enter");
    await page.waitForSelector('#results[aria-busy=false] .record');
    const countBefore = await page.textContent("#count b");
    tail.resolve();
    await page.waitForSelector('html[data-credits=ready] #results[aria-busy=false] .record');
    assert.equal(await page.textContent("#count b"),countBefore);
    assert.equal(await page.inputValue("#query"),"rp2 60m !x");
    await page.close();
  }
  for (const [variant,width] of [["A",390],["B",320],["C",1280],["D",1280],["E",390]]) {
    const page = await browser.newPage({viewport:{width,height:844},hasTouch:width<500});
    page.setDefaultTimeout(12000);
    const errors = [], requests = [];
    page.on("pageerror",e => errors.push(e.message));
    page.on("request",r => { if (/\/credits(?:-front)?\./.test(r.url())) requests.push(r.url()); });
    await page.route(url => /^https?:$/.test(url.protocol) && !url.href.startsWith(base),r => r.abort());
    await page.goto(base + "?variant=" + variant + "#q=id:266192");
    const choose = page.locator('.record[data-id="266192"] h2 [data-open]');
    await choose.click();
    const root = page.locator(variant === "D" ? "#reader" : "#detail");
    const companies = root.locator('[data-credit^="pub:"]');
    await companies.first().waitFor();
    assert.equal(requests.length,0);
    assert.equal(await companies.count(),wingspan.length);
    assert.equal(await root.locator('[data-credit^="pub:"]:visible').count(),2);
    const toggle = root.locator(".credit-row:has(.publisher-list) summary");
    assert.match(await toggle.innerText(),new RegExp("另 " + (wingspan.length-2) + " 家"));
    const checkTarget = async () => {
      const box = await toggle.boundingBox();
      assert.ok(box.width >= 44 && box.height >= 36);
    };
    await checkTarget();
    await toggle.click();
    await checkTarget();
    const list = root.locator(".publisher-list");
    assert.ok(await list.evaluate(el => el.scrollWidth <= el.clientWidth && el.clientHeight <= 320));
    assert.ok((await list.boundingBox()).y >= (await toggle.boundingBox()).y + 30);
    await list.evaluate(el => { el.scrollTop = el.scrollHeight; });
    assert.ok(await list.evaluate(el => el.scrollTop > 0 && getComputedStyle(el).backgroundAttachment.includes("local")));
    await toggle.click();
    await toggle.click();
    const company = companies.nth(4);
    await company.click({button:variant === "B" ? "right" : "left"});
    await page.waitForSelector('html[data-credits="ready"] #results[aria-busy="false"]',{state:"attached"});
    assert.equal(await page.inputValue("#query"),'id:266192 ' + (variant === "B" ? "!" : "") + 'pub:"asmodee"');
    const option = page.locator("#suggestions [role=option]").first();
    await page.fill("#query","pub:ffg");
    await page.locator("#suggestions [role=option]").filter({hasText:"Fantasy Flight Games"}).first().waitFor();
    assert.match(await option.innerText(),/Fantasy Flight Games.*FFG/);
    await page.fill("#query","出版社:艾");
    await page.locator("#suggestions [role=option]").filter({hasText:"艾赐魔袋"}).first().waitFor();
    await option.waitFor();
    assert.match(await option.innerText(),/asmodee.*艾赐魔袋/i);
    await option.click();
    await page.waitForFunction(n => Number(document.querySelector("#count b")?.textContent.replaceAll(",","")) === n,count(157));
    assert.equal(await page.locator("#results").getAttribute("data-unknown"),String(meta.total-meta.credits.publisher));
    assert.deepEqual(errors,[]);
    console.log(variant,width,"出版社展示、展开、筛选与补全通过");
    await page.close();
  }
} finally {
  await browser.close();
  server.close();
}
