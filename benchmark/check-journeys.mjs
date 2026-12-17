import assert from "node:assert/strict";
import {serve} from "../web/serve.mjs";
import {makeShareURL} from "../web/share.js";
import {uiBrowser} from "./ui-browser.mjs";

const browser = await uiBrowser();
const server = await serve(process.argv[2] || "dist");
const base = "http://127.0.0.1:"+server.address().port+"/";
const ctx = await browser.newContext({viewport:{width:1366,height:850}});
ctx.setDefaultTimeout(6000);
const errors = [];
ctx.on("page",page => page.on("pageerror",e => errors.push(e.message)));
await ctx.route("**/*",r => r.request().url().startsWith(base) ? r.continue() : r.abort());
const ready = p => p.waitForSelector("html[data-index=full] #results[aria-busy=false]",{state:"attached"});
const edit = async p => {
  await p.click('#library [data-action="more"]');
  await p.click("#manage [data-rename]");
};
const save = async p => {
  await p.click("#manage [type=submit]");
  await p.waitForSelector("#manage",{state:"hidden"});
};
try {
  const a = await ctx.newPage();
  await a.goto(base);
  await ready(a);
  for (const width of [320,390,1366]) {
    await a.setViewportSize({width,height:800});
    await a.fill("#query","合作");
    await a.click("#query");
    await ready(a);
    await a.waitForSelector("#suggestions");
    const bottom = await a.locator("#suggestions").evaluate(el=>el.getBoundingClientRect().bottom);
    const first = a.locator("#results [data-open]").first();
    assert.ok((await first.boundingBox()).y >= bottom,"补全不得遮住首行 "+width);
    assert.ok(await a.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await first.click();
    await a.waitForSelector("#detail[open]");
    assert.equal(await a.inputValue("#query"),"合作");
    await a.goBack();
    await a.waitForSelector("#detail",{state:"hidden"});
    await a.goForward();
    await a.waitForSelector("#detail[open]");
    await a.click("#detail .close");
    await a.waitForFunction(()=>!history.state?.bbgsDetail);
  }
  console.log("补全与首行、详情历史通过");
  // The close handler has requested history.back(), but popstate hasn't run.
  // Enter a new condition in that exact window without relying on a timer.
  await a.locator("#results [data-open]").first().click();
  await a.waitForSelector("#detail[open]");
  await a.evaluate(() => new Promise(resolve => {
    const detail = document.querySelector("#detail");
    window.addEventListener("popstate", () => resolve(), {once:true});
    detail.addEventListener("close", () => {
      const input = document.querySelector("#query");
      input.value = "r<=3";
      input.dispatchEvent(new Event("input", {bubbles:true}));
    }, {once:true});
    detail.close();
  }));
  await ready(a);
  assert.equal(await a.inputValue("#query"),"r<=3");
  assert.equal(new URLSearchParams(new URL(a.url()).hash.slice(1)).get("q"),"r<=3");
  assert.equal(await a.textContent("#count b"),"3");
  assert.ok(!await a.isVisible("#detail"));
  console.log("关详情后立即输入，新检索和网址保持一致");
  await a.fill("#query","2-4人 30-60分钟");
  await a.locator("#suggestions button").getByText("应用全部区间").click();
  await ready(a);
  assert.equal(await a.inputValue("#query"),"p2 p4 mt>=30 t<=60");
  await a.getByText("恢复原输入",{exact:true}).click();
  assert.equal(await a.inputValue("#query"),"2-4人 30-60分钟");
  await a.fill("#query","2－4人 30～60分钟");
  await a.locator("#suggestions button").getByText("应用全部区间").click();
  await ready(a);
  const time = a.locator('[data-filter="time"]');
  assert.equal(await time.textContent(),"30–60 分钟");
  const bounded = await a.textContent("#count b");
  await time.click();
  await a.click('[data-remove-condition="mt>=30"]');
  await ready(a);
  assert.equal(await a.inputValue("#query"),"p2 p4 t<=60");
  assert.equal(await time.textContent(),"≤60 分钟");
  const upper = await a.textContent("#count b");
  assert.notEqual(bounded,upper);
  console.log("时长上下限与移除下限",bounded,upper);
  await a.fill("#query","p2 p4 mt>=30 t<=60");
  await ready(a);
  await time.click();
  await a.click('[data-remove-condition="t<=60"]');
  await ready(a);
  assert.equal(await time.textContent(),"最短≥30 分钟");
  await a.fill("#query","两个人 半小时");
  await ready(a);
  assert.equal(await a.textContent('[data-filter="players"]'),"支持 2 人");
  await a.fill("#query","rp5 bp4 45m");
  await ready(a);
  assert.equal(await a.textContent('[data-filter="players"]'),"推荐 5 · 最佳 4");
  for (const width of [390,320,1188]) {
    await a.setViewportSize({width,height:844});
    const label = width < 960 ? "荐5·佳4" : "推荐 5 · 最佳 4";
    await a.waitForFunction(text => document.querySelector('[data-filter="players"]').textContent === text,label);
    assert.ok(await a.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
  }
  await a.click('[data-filter="players"]');
  await a.click('[data-remove-condition="rp5"]');
  assert.equal(await a.inputValue("#query"),"bp4 45m");
  await a.fill("#query","合作");
  await ready(a);
  const id = Number(await a.locator(".record").first().getAttribute("data-id"));
  const share = await makeShareURL({type:"list",title:"测试",groups:[[id]]},base);
  await a.goto(share);
  await a.waitForSelector("#library [data-game]");
  await a.click("#library [data-game]");
  await a.locator("#detail [data-tag]").first().click();
  await ready(a);
  assert.ok(!a.url().includes("#s="));
  await a.goBack();
  await a.waitForSelector("#library [data-game]");
  assert.equal(a.url(),share);
  assert.equal(await a.isVisible("#detail"),false);
  await a.fill("#query","Brass");
  await ready(a);
  await a.goBack();
  await a.waitForSelector("#library [data-game]");
  assert.equal(a.url(),share);
  const snapshot = p => p.evaluate(() => ({
    url:location.href, query:document.querySelector("#query").value,
    filters:Array.from(document.querySelectorAll("#filters [data-active]"),el=>el.textContent),
    sort:document.querySelector("#order span").textContent,
    count:document.querySelector("#count").textContent,
    page:document.querySelector("#jump input").value,
    first:document.querySelector("#results [data-id]").dataset.id,
  }));
  const closeShare = async p => {
    await p.click('#library [data-action="close"]');
    await p.waitForURL(base);
    await ready(p);
    const closed = await snapshot(p);
    assert.equal(closed.query,"");
    assert.deepEqual(closed.filters,[]);
    assert.equal(closed.page,"1");
    await p.reload();
    await ready(p);
    assert.deepEqual(await snapshot(p),closed);
  };
  await closeShare(a);
  for (const width of [1188,390]) {
    const p = await ctx.newPage();
    await p.setViewportSize({width,height:844});
    await p.goto(base+"#q=15m&sort=-votes&page=2");
    await ready(p);
    await p.goto(share);
    await p.waitForSelector("#library [data-game]");
    await closeShare(p);
    const homeKey = await p.evaluate(()=>window.navigation?.currentEntry?.key);
    await p.goto(share);
    await p.click("#library [data-game]");
    await p.locator("#detail [data-tag]").first().click();
    await ready(p);
    await p.goBack();
    await p.waitForSelector("#library [data-game]");
    await closeShare(p);
    if (homeKey) assert.equal(await p.evaluate(()=>navigation.currentEntry.key),homeKey,"关闭分享不应重复添加首页");
    await p.close();
  }
  console.log("分享页探索、后退、关分享与刷新一致性通过");
  await a.goto(base);
  await ready(a);
  await a.locator(".quick").first().click();
  await a.click('[data-create="list"]');
  await a.fill("#board-name","测试");
  await save(a);
  await a.click("#mine");
  const b = await ctx.newPage();
  await b.goto(base);
  await ready(b);
  await b.click("#mine");
  await edit(b);
  await b.fill("#board-description","草稿");
  await edit(a);
  await a.fill("#board-name","另一页");
  await save(a);
  await b.waitForFunction(()=>document.querySelector(".switch-board span")?.textContent==="另一页");
  assert.equal(await b.inputValue("#board-description"),"草稿");
  await save(b);
  await a.waitForSelector(".board-description");
  assert.equal(await a.textContent(".board-description"),"草稿");
  await edit(b);
  await b.fill("#board-description","我的版本");
  await edit(a);
  await a.fill("#board-description","新版");
  await save(a);
  await b.waitForFunction(()=>document.querySelector(".board-description")?.textContent==="新版");
  await b.click("#manage [type=submit]");
  await b.waitForSelector(".draft-conflict");
  assert.equal(await b.inputValue("#board-description"),"我的版本");
  await b.getByText("保留我的修改",{exact:true}).click();
  await a.waitForFunction(()=>document.querySelector(".board-description")?.textContent==="我的版本");
  await b.click("#library [data-game]");
  await b.fill("#review-text","未提交短评");
  await edit(a);
  await a.fill("#board-name","改名");
  await save(a);
  await b.waitForFunction(()=>document.querySelector(".switch-board span")?.textContent==="改名");
  assert.equal(await b.inputValue("#review-text"),"未提交短评");
  await save(b);
  await b.reload();
  await b.click("#mine");
  await b.click("#library [data-game]");
  assert.equal(await b.inputValue("#review-text"),"未提交短评");
  await b.click("#manage .close");
  await b.click('#library [data-action="close"]');
  await b.fill("#query","找不到的词语");
  await b.click("#mine");
  await b.click("[data-filter-mine]");
  await b.locator("#notice button").filter({hasText:"只看这份清单"}).click();
  await ready(b);
  assert.equal(await b.inputValue("#query"),"@改名");
  assert.equal(await b.locator(".record").count(),1);
  assert.deepEqual(errors,[]);
  console.log("跨页简介合并、显式解决冲突和短评持久化通过");
} finally {
  await browser.close();
  server.closeAllConnections();
  server.close();
}
