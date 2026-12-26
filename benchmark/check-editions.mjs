// Exercise the real catalog and compare the UI against the serialized edition groups.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {uiBrowser} from "./ui-browser.mjs";
import {serve} from "../web/serve.mjs";

const {meta,urls} = JSON.parse(readFileSync(".benchmark/web-dist.json"));
const part = name => JSON.parse(readFileSync("dist/"+urls[name]));
const zh = meta.editionLanguages.indexOf("Chinese");
assert.ok(zh >= 0);
const totals = {all:0,single:0,multi:0,unknown:0};
for (const {editionRows,editionGroups} of [part("top"),urls["rest-extra"]?part("rest-extra"):part("rest").extra]) {
  for (const i of editionRows) {
    const groups = editionGroups[i];
    if (!groups.length) totals.unknown++;
    if (groups.flat().includes(zh)) totals.all++;
    if (groups.some(g=>g.length===1 && g[0]===zh)) totals.single++;
    if (groups.some(g=>g.length>1 && g.includes(zh))) totals.multi++;
  }
}
console.log(totals);
const server = await serve("dist");
const base = "http://127.0.0.1:"+server.address().port+"/";
const browser = await uiBrowser();
try {
  for (const [variant,width] of [["A",390],["B",320],["C",1280],["D",1280],["E",390]]) {
    const page = await browser.newPage({viewport:{width,height:760},hasTouch:width<500});
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on("pageerror",e=>errors.push(e.message));
    await page.route(url=>url.origin!==base.slice(0,-1),route=>route.abort());
    await page.goto(base+"?variant="+variant+"#q=id:266192");
    await page.click('.record[data-id="266192"] h2 [data-open]');
    const root = variant==="D" ? "#reader" : "#detail";
    const edition = page.locator(root+" .edition-row");
    await edition.locator("summary").click();
    assert.match(await edition.innerText(),/单语版 · 中文/);
    assert.ok(await edition.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    if (variant!=="D") await page.click("#detail .close");
    await page.click("#clear");
    await page.click('[data-filter="more"]');
    const select = page.locator("[data-edition]");
    await select.selectOption({label:"中文"});
    async function verify(count) {
      await page.waitForFunction(n=>document.querySelector("#count b")?.innerText===n &&
        document.querySelector("#results").ariaBusy==="false",count.toLocaleString("en-US"));
      assert.equal(+await page.getAttribute("#results","data-unknown"),totals.unknown);
    }
    await verify(totals.all);
    for (const [mode,count] of [["单语",totals.single],["多语",totals.multi]]) {
      await page.selectOption("[data-edition-mode]",mode);
      await verify(count);
      assert.equal(await page.inputValue("#query"),mode+":中文");
    }
    await page.keyboard.press("Escape");
    await page.reload();
    await verify(totals.multi);
    await page.click('[aria-label="移除 中文 · 多语"]');
    await page.fill("#query","lang:Chin");
    await page.locator('#suggestions [role=option]').filter({hasText:"中文"}).first().click();
    await verify(totals.all);
    await page.click("#help"); await page.click("#codes-tab");
    await page.click('[data-requires-editions] code:text("lang:中文")');
    await verify(totals.all);
    assert.deepEqual(errors,[]);
    console.log(variant,width,"详情、筛选、分享链接、删除、补全、帮助通过");
    await page.close();
  }
} finally {
  await browser.close();
  server.closeAllConnections();
  server.close();
}
