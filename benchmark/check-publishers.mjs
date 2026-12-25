// Run against a complete local export. Counts come from the source columns,
// independently of the search engine and of the small detail packs.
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
assert.equal(rows.filter(Boolean).length,meta.credits.publisher);
const count = id => rows.filter(row => row?.some(n => names[n][0] === id)).length;
const wingspan = rows[part("top").id.indexOf(266192)];
const server = await serve("dist");
const base = "http://127.0.0.1:" + server.address().port + "/";
const browser = await uiBrowser();
try {
  for (const token of ["FFG","#17",'"Fantasy Flight Games"']) {
    const page = await browser.newPage({viewport:{width:390,height:844}});
    await page.route(url => /^https?:$/.test(url.protocol) && !url.href.startsWith(base),r => r.abort());
    await page.goto(base+"#q="+encodeURIComponent("pub:"+token));
    await page.waitForSelector('html[data-index=full][data-credits=ready] #results[aria-busy=false] .record');
    await page.locator(".record h2 [data-open]").first().click();
    const company = page.locator('#detail [data-credit^="pub:"]').filter({hasText:"Fantasy Flight Games"}).first();
    await company.waitFor({state:"attached"});
    if (!await company.isVisible()) await page.click("#detail .credit-row:has(.publisher-list) summary");
    await company.click({button:"right"});
    assert.equal(await page.inputValue("#query"),'!pub:"Fantasy Flight Games"');
    await page.waitForFunction(n => document.querySelector("#count b")?.textContent === n,
      (meta.credits.publisher-count(17)).toLocaleString("en-US"));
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
