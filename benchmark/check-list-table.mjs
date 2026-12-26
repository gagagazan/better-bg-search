// Exercise the published browser UI with files in memory, in separate temporary profiles.
import assert from "node:assert/strict";
import {uiBrowser} from "./ui-browser.mjs";
import {serve} from "../web/serve.mjs";
import {parseBackup, ratingSteps} from "../web/collection.js";
import {readShareURL} from "../web/share.js";
import {csvRows, decodeCSV} from "../web/list-table.js";
import {oldCSV,oldXLSX,expectedList} from "../web/tests/published-tables.mjs";

const remote = process.argv[2] ? null : process.env.BBGS_SITE;
const server = remote ? null : await serve(process.argv[2] || "dist");
const base = remote || "http://127.0.0.1:" + server.address().port + "/";
const browser = await uiBrowser(), errors = [];
const description = "每周五人局🎲\n👩🏽‍🚀e\u0301".repeat(31) + "棋";
const note = '=这是一句“短评”, "双引号" 👩🏽‍🚀\n<标记> & e\u0301 _x000D_ 🎲';
const comment = note + "好".repeat(140 - [...new Intl.Segmenter("zh").segment(note)].length);
const click = (page,selector) => page.locator(selector).first().click();
const close = page => click(page,"#manage[open] .close");
const backup = page => click(page,'#library [data-action="backup"]');
const closed = page => page.waitForSelector("#manage",{state:"hidden"});
const upload = (page,file) => page.setInputFiles('#manage[open] input[type="file"]',file);
async function session(mobile, agent = false, context) {
  const page = context ? await context.newPage() : await browser.newPage({viewport:mobile ? {width:390,height:844} : {width:1366,height:850},
    isMobile:mobile, hasTouch:mobile, reducedMotion:"reduce"});
  page.setDefaultTimeout(8000);
  // Exercise the registered callbacks without requiring trial tokens on localhost.
  if (agent) await page.addInitScript(() => {
    window.tools = {};
    Object.defineProperty(document,"modelContext",{value:{
      registerTool(tool) { window.tools[tool.name] = tool.execute; },
    }});
  });
  const requests = [];
  page.on("pageerror",e => errors.push(e.message));
  page.on("console",m => { if (m.type() === "error") errors.push(m.text()); });
  await page.route("**/*",route => {
    const r = route.request(), url = new URL(r.url());
    if (r.method() !== "GET") errors.push("Unexpected " + r.method());
    // Keep the table test offline even for builds that include BGG cover URLs.
    if (url.origin === "https://cf.geekdo-images.com" && r.resourceType() === "image")
      return route.fulfill({contentType:"image/svg+xml",body:'<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"/>'});
    if (url.origin !== new URL(base).origin) {
      errors.push("Unexpected external request to " + url.origin);
      return route.abort();
    }
    requests.push(url.pathname);
    return route.continue();
  });
  await page.goto(base);
  await page.waitForSelector("html[data-index=full] #results[aria-busy=false]");
  assert.equal(await page.title(),"BBGS · 更好的桌游检索｜BGG 中文查询与桌游筛选");
  assert(!requests.some(url => /\/(sheet-actions|list-table|xlsx|table-zip|agent-import)\.js$/.test(url)));
  return {page,requests};
}
async function download(page,selector) {
  const [transfer] = await Promise.all([page.waitForEvent("download"),click(page,"#manage[open] "+selector)]);
  const chunks = [];
  for await (const part of await transfer.createReadStream()) chunks.push(part);
  return {name:transfer.suggestedFilename(),buffer:Buffer.concat(chunks),mimeType:"application/octet-stream"};
}
async function json(page) {
  const file = await download(page,"#export-file");
  return parseBackup(file.buffer.toString("utf8"));
}
const hasReview = (page,id) => page.waitForSelector('[data-game="' + id + '"] .book-review');
async function listShare(page, rated) {
  await click(page,"[data-action=share]");
  const link = await page.inputValue("#manage[open] #share-link");
  assert.doesNotMatch(await page.innerText("#manage[open]"), /只读副本|不含短评/);
  const reviews = Object.values((await readShareURL(link)).reviews ?? {});
  assert.equal(reviews.some(review => Number.isFinite(review.rating)), rated);
  assert.ok(reviews.every(review => !("comment" in review)));
  await close(page);
  return link;
}
async function point(page,value) {
  const {x,y,width,height} = await page.locator('[data-rating="' + value + '"]').boundingBox();
  return {x:x+width/2,y:y+height/2};
}
async function slide(page) {
  const start = await point(page,2), end = await point(page,8.5);
  await page.mouse.move(start.x,start.y);
  await page.mouse.down();
  await page.mouse.move(end.x,end.y,{steps:7});
  await page.mouse.up();
  assert.equal(await page.getAttribute('[data-rating="8.5"]',"aria-checked"),"true");
}
async function swipe(page) {
  const cdp = await page.context().newCDPSession(page);
  const send = (type,...touchPoints) => cdp.send("Input.dispatchTouchEvent",{type,touchPoints});
  const start = await point(page,2), end = await point(page,6.5);
  for (const cancel of [true,false]) {
    await send("touchStart",start);
    await send("touchMove",end);
    await send(cancel ? "touchCancel" : "touchEnd");
    assert.equal(await page.textContent("#my-rating"),(cancel ? "0" : "6.5") + " 分");
  }
  await cdp.detach();
}
async function agentPreview() {
  const {page,requests} = await session(true,true);
  await page.waitForFunction(()=>window.tools.bbgs_prepare_list_import);
  const id = Number(await page.locator("#results [data-id]").first().getAttribute("data-id"));
  const title = "周末 <试玩>";
  const preview = text => page.evaluate(args=>window.tools.bbgs_prepare_list_import(args),
    {title,games:[{id,comment:text}]});
  const save = async () => {
    await click(page,".import-actions .primary");
    await closed(page);
  };
  const result = await preview(comment);
  assert.equal(result.previewOpened,true,result.error);
  assert.equal(result.saved,false);
  assert.equal(await page.textContent(".import-games p"),comment);
  assert.equal(await page.locator(".import-games .book-pic").count(),1);
  assert.ok((await preview("另一份")).error);
  assert.equal(await page.textContent(".import-games p"),comment);
  await page.evaluate(()=>document.querySelector(".import-actions .primary").click());
  await click(page,".import-actions [data-cancel]");
  await page.waitForSelector(".import-games",{state:"detached"});
  assert(!requests.some(url=>url.endsWith("/vault.js")));
  assert.equal(await page.evaluate(()=>localStorage.getItem("bbgs-revision")),null);
  assert.equal(new URL(page.url()).hash,"");

  await preview(comment);
  await save();
  await hasReview(page,id);
  assert.equal((await readShareURL(await listShare(page,false))).reviews,undefined);
  await preview(comment);
  await save();
  await preview("另一份");
  await save();
  await backup(page);
  const {boards} = await json(page);
  assert.deepEqual(boards.map(b=>b.title),[title,title+"（2）"]);
  assert.deepEqual(boards.map(b=>b.reviews[id].comment),[comment,"另一份"]);
  assert(!requests.some(url=>/\/(sheet-actions|list-table|xlsx|table-zip)\.js$/.test(url)));
  await page.close();
}
async function concurrentImport(confirm) {
  const context = await browser.newContext();
  try {
    const {page:a} = await session(false,true,context);
    const {page:b} = await session(false,true,context);
    // The first visit to the library starts listening for external updates.
    await click(a,"#mine");
    await click(a,'#library [data-action="close"]');
    const id = Number(await a.locator("#results [data-id]").first().getAttribute("data-id"));
    for (const [page,text] of [[a,"未保存甲"],[b,"已确认乙"]]) {
      await page.waitForFunction(()=>window.tools.bbgs_prepare_list_import);
      const result = await page.evaluate(args=>window.tools.bbgs_prepare_list_import(args),
        {title:"周末",games:[{id,comment:text}]});
      assert.equal(result.previewOpened,true,result.error);
    }
    await click(b,".import-actions .primary");
    await hasReview(b,id);
    await a.waitForFunction(()=>document.querySelector("#saved-note").textContent.includes("另一个页面"));
    assert.equal(await a.locator("#manage[open]").count(),1,"另一页保存时应保留尚未确认的导入预览");
    assert.equal(await a.textContent(".import-games p"),"未保存甲");
    await backup(b);
    const rows = async () => (await json(b)).boards.map(board=>[board.title,board.reviews[id].comment]);
    const saved = [["周末","已确认乙"]];
    assert.deepEqual(await rows(),saved);
    await click(a,confirm ? ".import-actions .primary" : ".import-actions [data-cancel]");
    await closed(a);
    if (confirm) {
      // Unlike a new draft, B's open backup is tied to an older snapshot.
      await closed(b);
      await backup(b);
      saved.push(["周末（2）","未保存甲"]);
    }
    assert.deepEqual(await rows(),saved);
  } finally { await context.close(); }
}

async function publishedTables() {
  for (const [name,buffer] of [["旧清单.csv",Buffer.from(oldCSV)],["旧清单.xlsx",oldXLSX]]) {
    const {page} = await session(false);
    await click(page,"#mine");
    await backup(page);
    await upload(page,{name,buffer,mimeType:"application/octet-stream"});
    await click(page,"#import-lists");
    await closed(page);
    await backup(page);
    const {boards} = await json(page);
    assert.deepEqual(boards.map(({id,...board})=>board),[expectedList],name);
    await page.close();
  }
}

async function run() {
  await concurrentImport(true);
  await concurrentImport(false);
  await publishedTables();
  console.log("跨页预览、取消、同名另存及旧版 CSV / XLSX 导入通过");
  await agentPreview();
  const {page,requests} = await session(false);
  const first = await page.locator("#results [data-id]").first().getAttribute("data-id");
  await page.fill("#query","id:" + first);
  await page.waitForFunction(()=>document.querySelectorAll("#results .record").length === 1);
  assert.equal(await page.locator("#results [data-id]").first().getAttribute("data-id"),first);
  await click(page,".quick");
  await click(page,"[data-create=list]");
  await page.fill("#board-name","常玩 🎲");
  await page.fill("#board-description",description);
  assert.equal(await page.textContent("#intro-length"),"280 / 280");
  await click(page,'[data-color="green"]');
  await click(page,"#manage [type=submit]");
  await click(page,"#mine");
  const game = page.locator("[data-game]").first();
  const id = Number(await game.getAttribute("data-game"));
  const beforeReview = await listShare(page,false);
  await game.click();
  await page.waitForSelector("#review-text");
  assert.equal(await page.textContent("#my-rating"),"未评分");
  const privacy = page.locator("#review-privacy");
  assert(await privacy.isVisible());
  assert.equal(await privacy.textContent(),"评分会分享，短评不会");
  for (const field of [".rating-scale","#review-text"])
    assert.match(await page.getAttribute(field,"aria-describedby"),/\breview-privacy\b/);
  assert.deepEqual(await page.locator("[data-rating]").evaluateAll(els=>els.map(e=>+e.dataset.rating)),ratingSteps);
  for (const score of ratingSteps) {
    await click(page,'[data-rating="' + score + '"]');
    assert.equal(await page.textContent("#my-rating"),score + " 分");
    assert.equal(await page.locator(".review-star[data-fill=full]").count(),Math.floor(score));
    assert.equal(await page.locator(".review-star[data-fill=half]").count(),score % 1 ? 1 : 0);
  }
  await slide(page);
  await click(page,"[data-clear-rating]");
  assert.equal(await page.textContent("#my-rating"),"未评分");
  await click(page,'[data-rating="5"]');
  await page.keyboard.press("ArrowRight");
  assert.equal(await page.textContent("#my-rating"),"6 分");
  await page.keyboard.press("ArrowRight");
  assert.equal(await page.textContent("#my-rating"),"6.5 分");
  await click(page,'[data-rating="0"]');
  const family = "👩‍👩‍👧‍👦";
  await page.fill("#review-text",family.repeat(140));
  assert.equal(await page.textContent("#review-length"),"140 / 140");
  await page.fill("#review-text",family.repeat(140)+"甲");
  await click(page,"[data-save-review]");
  await page.waitForSelector("#manage .form-error:not([hidden])");
  assert.match(await page.textContent(".form-error"),/140/);
  await page.fill("#review-text",comment);
  assert.equal(await page.textContent("#review-length"),"140 / 140");
  assert(await privacy.isVisible());
  await click(page,"[data-save-review]");
  await closed(page);
  await hasReview(page,id);
  await page.reload();
  await page.waitForSelector("html[data-index=full]");
  await click(page,"#mine");
  await hasReview(page,id);
  await game.click();
  assert.equal(await page.textContent("#my-rating"),"0 分");
  assert.equal(await page.inputValue("#review-text"),comment);
  await close(page);
  const afterReview = await listShare(page,true);
  assert.notEqual(afterReview,beforeReview);
  const shared = await readShareURL(afterReview);
  assert.deepEqual(shared.reviews,{[id]:{rating:0}});
  assert.equal(shared.description,description);
  assert.deepEqual(shared.groups,[[id]]);
  const {page:friend} = await session(true);
  await friend.goto(afterReview);
  await hasReview(friend,id);
  assert.equal(await friend.textContent(".book-review"),"0");
  assert.match(await friend.getAttribute("[data-game]","aria-label"),/清单作者评分 0 分/);
  assert.match(await friend.textContent(".board-legend"),/清单作者评分/);
  assert.equal(await friend.locator('.book-review [href="#i-review"]').count(),0);
  assert.equal(await listShare(friend,true),afterReview);
  await click(friend,"[data-action=copy]");
  await friend.waitForSelector(".switch-board");
  await click(friend,"[data-game]");
  assert.equal(await friend.textContent("#my-rating"),"0 分");
  assert.equal(await friend.inputValue("#review-text"),"");
  await friend.close();
  await click(page,"[data-action=more]");
  await click(page,"[data-export-list]");
  const initial = (await json(page)).boards[0];
  assert.deepEqual(initial.reviews[id],{rating:0,comment});
  const csv = await download(page,"#export-csv");
  const cells = csvRows(decodeCSV(csv.buffer).text)[1];
  assert.equal(cells[1],String(id));
  assert(cells[2] && cells[3]);
  assert.equal(cells[4],"0");
  assert.equal(cells[5],comment);
  assert(!requests.some(url => /\/(xlsx|table-zip)\.js$/.test(url)));
  const xlsx = await download(page,"#export-xlsx");
  assert.equal(xlsx.buffer.toString("ascii",0,2),"PK");
  assert(xlsx.name.endsWith(".xlsx") && csv.name.endsWith(".csv"));
  await page.close();

  for (const file of [csv,xlsx]) {
    const {page:p} = await session(true);
    await click(p,"#mine");
    await backup(p);
    await upload(p,file);
    await p.waitForSelector("#manage[open] #import-lists");
    assert.match(await p.innerText(".table-preview"),/短评/);
    await click(p,"#import-lists");
    await closed(p);
    await hasReview(p,id);
    await backup(p);
    const [board] = (await json(p)).boards;
    assert.deepEqual({...board,id:initial.id},initial);
    await close(p);
    await click(p,"[data-game]");
    if (browser.browserType().name() === "chromium") await swipe(p);
    await p.tap('[data-rating="8.5"]');
    await click(p,"[data-save-review]");
    await closed(p);
    assert.match(await p.textContent(".book-review"),/8\.5/);
    await backup(p);
    await upload(p,file);
    await p.check("#update-lists");
    await click(p,"#import-lists");
    await closed(p);
    await backup(p);
    assert.deepEqual((await json(p)).boards,[board]);
    await p.fill("#import-text","清单,BGG ID,评分\n常玩 🎲,"+id+",5.5");
    await click(p,"#import-paste");
    await p.waitForSelector("#manage .form-error:not([hidden])");
    assert.match(await p.textContent(".form-error"),/第 2 行/);
    assert.deepEqual((await json(p)).boards,[board]);
    await p.fill("#import-text","清单,BGG ID,评分\n常玩 🎲,"+id+",7.5");
    await click(p,"#import-paste");
    await p.check("#update-lists");
    await click(p,"#import-lists");
    await closed(p);
    await backup(p);
    assert.deepEqual((await json(p)).boards[0].reviews[id],{rating:7.5,comment});
    await close(p);
    await click(p,"[data-game]");
    await click(p,"[data-clear-rating]");
    await p.fill("#review-text","");
    await click(p,"[data-save-review]");
    await closed(p);
    assert.equal(await p.locator(".book-review").count(),0);
    await p.close();
  }
  assert.deepEqual(errors,[]);
  console.log(browser.browserType().name(), "· 15 scores, graphemes, JSON, shared ratings, private comments, copy/reshare, CSV and XLSX round trips, update by ID, invalid row, clear passed");
}
async function longList() {
  const {page:p} = await session(false);
  const ids = Array.from({length:321},(_,i) => 9100001+i);
  await click(p,"#mine");
  await backup(p);
  await p.fill("#import-text","清单,BGG ID,评分,短评\n"+ids.map((id,i) =>
    "长清单,"+id+","+(i === 320 ? "9,好玩 🎲" : i === 0 ? "0," : ",")).join("\n"));
  await click(p,"#import-paste");
  await click(p,"#import-lists");
  await closed(p);
  const games = p.locator("#library [data-game]");
  await games.first().waitFor();
  assert.equal(await games.count(),80);
  await p.selectOption(".list-order","high");
  assert.equal(await games.first().getAttribute("data-game"),String(ids.at(-1)));
  await games.first().hover();
  await p.waitForSelector("#review-tip:not([hidden])");
  assert.equal(await p.textContent("#review-tip"),"好玩 🎲");
  await p.keyboard.press("Escape");
  assert(await p.isHidden("#review-tip"));
  const top = await games.first().elementHandle();
  for (const n of [160,240,320,321]) {
    await p.locator(".shelf-body").evaluate(el => el.scrollTop = el.scrollHeight);
    await games.nth(n-1).waitFor();
  }
  assert(await top.evaluate(el => el.isConnected));
  await click(p,"[data-filter-mine]");
  assert(await p.isVisible("#library"));
  assert.equal(await games.count(),321);
  const sorted = [ids.at(-1),...ids.slice(0,-1)];
  const link = await listShare(p,true);
  assert.deepEqual((await readShareURL(link)).groups,[sorted]);
  await backup(p);
  const csv = await download(p,"#export-csv");
  assert.deepEqual(csvRows(decodeCSV(csv.buffer).text).slice(1).map(row => +row[1]),sorted);
  const xlsx = await download(p,"#export-xlsx");
  const {page:phone} = await session(true);
  await click(phone,"#mine");
  await backup(phone);
  await upload(phone,xlsx);
  await click(phone,"#import-lists");
  await closed(phone);
  await backup(phone);
  assert.deepEqual((await json(phone)).boards[0].groups,[sorted]);
  await close(phone);
  await click(phone,"[data-filter-mine]");
  await phone.waitForSelector("#library",{state:"hidden"});
  await phone.close();
  assert.deepEqual((await json(p)).boards[0].groups,[ids]);
  await close(p);
  await p.selectOption(".list-order","forward");
  assert.equal(await games.first().getAttribute("data-game"),String(ids[0]));
  await p.goto(link);
  await p.waitForSelector("#library .read-only");
  assert.equal(await games.first().getAttribute("data-game"),String(ids.at(-1)));
  await p.locator(".shelf-body").evaluate(el => el.scrollTop = el.scrollHeight);
  await games.nth(159).waitFor();
  await p.close();
  assert.deepEqual(errors,[]);
  console.log("321 款清单排序、短评、自动加载、筛选、分享与导出通过");
}
try { await longList(); await run(); }
finally {
  await browser.close();
  server?.closeAllConnections();
  server?.close();
}
