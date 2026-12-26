// Real IndexedDB in disposable browser profiles. No external requests or real clipboard.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {uiBrowser} from "./ui-browser.mjs";
import {serve} from "../web/serve.mjs";
import {parseBackup} from "../web/collection.js";

const server = await serve(process.env.BBGS_BUILD || "dist");
const base = "http://127.0.0.1:" + server.address().port + "/";
const browser = await uiBrowser();
const errors = [], paths = new Set();
const ready = page => page.waitForSelector('html[data-index=full] #results[aria-busy=false]', {state:"attached"});
const params = page => new URLSearchParams(new URL(page.url()).hash.slice(1));
async function open(context, variant = "A") {
  const page = await context.newPage();
  page.setDefaultTimeout(7500);
  page.on("pageerror", e => errors.push(e.message));
  await page.route("**/*", route => {
    const request = route.request();
    // WebKit reads the worker's local Blob through a same-origin blob: URL.
    if (request.url().startsWith("blob:" + base)) return route.continue();
    if (!request.url().startsWith(base)) return route.abort();
    assert.equal(request.method(),"GET");
    paths.add(new URL(request.url()).pathname);
    return route.continue();
  });
  await page.addInitScript(() => Object.defineProperty(navigator, "clipboard", {
    configurable:true, value:{writeText:async text => { window.copied = text; }},
  }));
  await page.goto(base + "?variant=" + variant);
  await ready(page);
  return page;
}

async function show(page) {
  await page.click("#saved");
  await page.waitForSelector("#saved-dialog[open] .search-feedback", {state:"attached"});
}
const close = page => page.click("#saved-dialog .close");
async function query(page,text) {
  await page.fill("#query",text);
  await page.press("#query","Enter");
  await ready(page);
}
async function backup(page) {
  if (await page.getAttribute("#mine","aria-expanded") !== "true") await page.click("#mine");
  await page.click('#library [data-action="backup"]');
  await page.waitForSelector("#export-copy");
}
const getName = page => page.locator(".search-use strong").first().textContent();

try {
  const context = await browser.newContext({viewport:{width:1366,height:768}, reducedMotion:"reduce"});
  const page = await open(context);
  assert.equal(await page.title(),"BBGS · 更好的桌游检索｜BGG 中文查询与桌游筛选");
  assert.ok(![...paths].some(p => /\/(saved-searches|vault|collection|library)\.js$/.test(p)));
  await page.click("#scope");
  assert.equal(await page.getAttribute("#privacy-tab","aria-selected"),"true");
  assert.ok(!await page.isVisible("#counts"));
  assert.match(await page.textContent("#privacy"),/当前浏览器/);
  assert.match(await page.textContent("#privacy"),/关闭无痕窗口/);
  assert.match(await page.textContent("#privacy"),/纯前端应用.*不会收集你的数据/);
  assert.ok(await page.isVisible("#privacy .repo-link"));
  assert.equal(await page.locator("#privacy").evaluate(panel=>panel.scrollTop),0);
  await page.keyboard.press("Home");
  assert.equal(await page.getAttribute("#counts-tab","aria-selected"),"true");
  assert.equal(await page.locator("#counts .inventory dt").count(),3);
  assert.equal(await page.locator("#counts .totals").count(),0);
  await page.keyboard.press("ArrowRight");
  assert.equal(await page.getAttribute("#coverage","aria-labelledby"),"privacy-tab");
  assert.ok(![...paths].some(p => /\/(transfer|vault|collection|library)\.js$/.test(p)));
  await page.click("#privacy-backup");
  await page.waitForSelector("#manage[open] #export-copy");
  assert.ok(!await page.isVisible("#coverage"));
  assert.ok(!await page.isVisible("#library"));
  await page.click("#manage .close");
  await page.click("#help");
  assert.match(await page.textContent("#guide"),/（“沙丘”）/);
  await page.click("#guide .close");
  for (const field of ["m:","c:","机制："]) {
    await page.fill("#query",field);
    const choices = page.locator("#suggestions [role=option]");
    const n = Number(await choices.first().getAttribute("aria-setsize"));
    assert.equal(await choices.count(),n);
    await page.press("#query","ArrowUp");
    assert.equal(await page.getAttribute("#query","aria-activedescendant"),"hint-" + (n-1));
    await page.press("#query","ArrowDown");
    assert.equal(await page.getAttribute("#query","aria-activedescendant"),"hint-0");
  }
  await query(page,"（“沙丘”）");
  assert.equal(await page.inputValue("#query"),'("沙丘")');
  await page.click("#clear");
  await show(page);
  assert.equal(await page.locator(".search-list li").count(),0);
  await page.click(".search-start");
  assert.equal(await page.evaluate(()=>document.activeElement.id),"query");

  await query(page,"rp:");
  await show(page);
  assert.equal(await page.locator(".search-name").count(),0);
  assert.match(await page.textContent("#saved-dialog"),/请修改/);
  await close(page);
  await query(page,"rp2 60m !x");
  await page.click("#order");
  await page.click('#popup [data-sort="-average"]');
  await ready(page);
  const expected = await page.locator(".record").first().getAttribute("data-id");
  const title = '周末 <b>两人</b> & "轻松局"';
  await show(page);
  assert.equal(await page.textContent(".search-current .search-summary"),"rp2 60m !x");
  await page.fill(".search-name input",title);
  await page.press(".search-name input","Enter");
  await page.waitForSelector(".search-use");
  assert.equal(await getName(page),title);
  assert.equal(await page.locator(".search-use strong b").count(),0);
  assert.equal(await page.locator(".search-name").count(),0);
  await close(page);
  paths.clear();
  await page.reload();
  await ready(page);
  assert.ok(![...paths].some(p => /\/(saved-searches|vault|collection|library)\.js$/.test(p)),
    "saved searches alone do not require the library on page load");
  await show(page);
  assert.equal(await getName(page),title);
  const peer = await open(context,"D");
  await show(peer);
  assert.equal(await getName(peer),title);
  await page.click('.search-list [data-action="rename"]');
  await page.fill(".search-name input","双人一小时");
  await page.click(".search-save");
  await peer.getByText("双人一小时",{exact:true}).waitFor();
  await peer.close();
  await close(page);
  await page.click("#home");
  await ready(page);
  if (await page.isEnabled("#next")) {
    await page.click("#next");
    await ready(page);
    assert.equal(params(page).get("page"),"2");
  }
  await show(page);
  await page.click(".search-use");
  await ready(page);
  assert.equal(await page.inputValue("#query"),"rp2 60m !x");
  assert.equal(params(page).get("sort"),"-average");
  assert.equal(params(page).get("q"),"rp2 60m !x");
  assert.equal(params(page).has("page"),false);
  assert.ok(await page.isChecked("#exclude"));
  assert.equal(await page.locator(".record").first().getAttribute("data-id"),expected);
  await page.click("#order");
  await page.click('#popup [data-sort="rank"]');
  await ready(page);
  await show(page);
  await page.click(".search-save");
  await page.waitForSelector(".search-list li:nth-child(2)");
  assert.equal(await getName(page),"rp2 60m !x");
  assert.deepEqual(await page.locator(".search-use").allTextContents(),["rp2 60m !x","双人一小时rp2 60m !x"]);
  assert.doesNotMatch(await page.textContent("#saved-dialog"),/BGG 排名|评分从高到低/);
  await close(page);
  console.log("无自动历史，条件、排序、分页、改名、跨页通知和重载通过");

  await page.click("#scope");
  await page.click("#privacy-backup");
  await page.waitForSelector("#export-copy");
  await page.click("#export-copy");
  await page.waitForFunction(() => !!window.copied);
  const text = await page.evaluate(()=>window.copied);
  const entries = parseBackup(text).searches;
  assert.deepEqual(entries.map(s=>s.title),["rp2 60m !x","双人一小时"]);
  const download = page.waitForEvent("download");
  await page.click("#export-file");
  const file = await readFile(await (await download).path());
  assert.equal(file.toString(),text);

  const mobile = await browser.newContext({viewport:{width:360,height:740},isMobile:true,hasTouch:true});
  const phone = await open(mobile,"E");
  await backup(phone);
  await phone.setInputFiles('#manage [type=file]',{name:"BBGS.json",mimeType:"application/json",buffer:file});
  await phone.click("#merge");
  await phone.waitForSelector("#manage",{state:"hidden"});
  await phone.click('#library [data-action="close"]');
  await show(phone);
  assert.equal(await phone.locator(".search-list li").count(),2);
  assert.ok(await phone.locator("#saved-dialog .sheet-body").evaluate(el=>el.scrollWidth<=el.clientWidth));
  await phone.locator('.search-list [data-action="delete"]').first().click();
  await phone.click('.search-list [data-action="cancel"]');
  assert.equal(await phone.locator(".search-list li").count(),2);
  await phone.locator('.search-list [data-action="delete"]').first().click();
  await phone.click('.search-list [data-action="confirm"]');
  await phone.waitForSelector(".search-list li:only-child");
  assert.equal(await getName(phone),"双人一小时");
  await close(phone);
  await backup(phone);
  await phone.fill("#import-text",text);
  await phone.click("#import-paste");
  await phone.click("#merge");
  await phone.waitForSelector("#manage",{state:"hidden"});
  await phone.reload();
  await ready(phone);
  await show(phone);
  assert.equal(await phone.locator(".search-list li").count(),2);
  await close(phone);
  // A row can overlap its neighbours without widening the dialog itself.
  async function checkTextBounds(selector) {
    const overflow = await phone.locator(selector).evaluateAll(cells => cells.flatMap(cell => {
      if (!cell.offsetWidth) return [];
      const {left,right} = cell.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(cell);
      return [...range.getClientRects()].some(r => r.width && (r.left < left-1 || r.right > right+1))
        ? [cell.textContent] : [];
    }));
    assert.deepEqual(overflow,[]);
  }
  await query(phone,"工放 y>=2015 w<3.5 rp2 30m rage<=8 ld<=2 !x 薄荷工厂 薄荷工");
  await show(phone);
  await phone.click(".search-save");
  await phone.waitForSelector(".search-list [aria-current=true] .search-use");
  const widths = [320,360,390,470,510,768];
  for (const width of widths) {
    await phone.setViewportSize({width,height:740});
    await checkTextBounds(".search-use");
  }
  await close(phone);
  await phone.click("#help");
  await phone.click("#codes-tab");
  await phone.click("#codes summary");
  for (const width of widths) {
    await phone.setViewportSize({width,height:740});
    await checkTextBounds("#codes button > *");
  }
  await mobile.close();
  await context.close();

  const temporary = await browser.newContext();
  await temporary.addInitScript(()=>Object.defineProperty(window,"indexedDB",{
    configurable:true, get() { throw new Error("Unavailable"); },
  }));
  const session = await open(temporary,"B");
  await query(session,"@想玩");
  await show(session);
  assert.match(await session.textContent("#saved-dialog"),/关闭此页/);
  await session.click(".search-save");
  await session.waitForSelector(".search-use");
  assert.equal(await getName(session),"@想玩");
  await temporary.close();
  // A fetch started by the document can reject before app.js runs. A retry
  // must consume a new response, even when opening a local list query.
  const retry = await browser.newPage();
  retry.setDefaultTimeout(7500);
  retry.on("pageerror", e => errors.push(e.message));
  let attempts = 0;
  await retry.route("**/data/top.*.json", route => ++attempts === 1 ? route.abort() : route.continue());
  await retry.goto(base + "#q=" + encodeURIComponent("!@已玩 rp2 60m !x"));
  await retry.click("#notice button");
  await ready(retry);
  assert.equal(attempts,2);
  assert.equal(await retry.inputValue("#query"),"!@已玩 rp2 60m !x");
  assert.equal(await retry.isVisible("#notice"),false);
  await retry.close();
  assert.deepEqual(errors,[]);
  console.log("文件、文本和剪贴板备份，手机删除与恢复，清单检索和临时存储提示通过");
} finally {
  await browser.close();
  server.close();
}
