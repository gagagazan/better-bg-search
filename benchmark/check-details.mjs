// Exercise the real dialog and the wide reader against a static build.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import {uiBrowser} from "./ui-browser.mjs";
import {serve} from "../web/serve.mjs";
import {mergeTop} from "../web/engine.js";

const {urls} = JSON.parse(readFileSync(".benchmark/web-dist.json"));
const source = k => JSON.parse(readFileSync(join("dist",urls[k])));
const topRaw = source("top"), top = urls["top-tail"] ? mergeTop(topRaw, source("top-tail")) : topRaw, terms = source("terms");
const [counts,editions,...axes] = source("boxes");
let at = 0;
const sizes = counts.map(n => {
  const first = n ? {id:editions[at], milliCm:axes.map(axis => axis[at])} : null;
  at += n;
  return first;
});
// Deliberately pick a non-first result so a retry cannot silently reset D.
const game = sizes.findIndex((box,i) => i > 0 && i < 10 && top.display[i] &&
  top.mechanic[i]?.length && top.category[i]?.length && box?.milliCm.some(n => n % 500));
const thinBoxes = sizes.flatMap((box,i) => box?.milliCm.some(n => n < 250) ? [i] : []);
const thin = thinBoxes.find(i => !top.display[i]) ?? thinBoxes[0];
assert.ok(game >= 0 && thin >= 0, "需要双语标题和极薄包装样本");
const filter = "r<=10 !x";
const server = await serve("dist");
const base = "http://127.0.0.1:" + server.address().port + "/";
const browser = await uiBrowser();
const errors = [];

function simulateClipboard() {
  window.copies = [];
  Object.defineProperty(navigator,"clipboard",{value:{async writeText(text) {
    if (window.method !== "clipboard") throw new Error("denied");
    window.copies.push(["clipboard",text]);
  }}});
  Object.defineProperty(document,"execCommand",{value:action => {
    window.copies.push([action,getSelection().toString()]);
    return window.method === "copy";
  }});
  window.mocksInstalled = true;
  Object.defineProperty(navigator,"connection",{value:{saveData:true}});
}

const snapshot = page => page.evaluate(() => ({
  query:document.querySelector("#query").value, hash:location.hash,
  count:document.querySelector("#count").textContent,
  sequence:document.querySelector("#results").dataset.sequence,
  ids:Array.from(document.querySelectorAll(".record"),el => +el.dataset.id),
}));
const ready = page => page.waitForSelector('#results[aria-busy="false"][data-sequence]',{state:"attached"});

async function checkBox(scope, index) {
  const {id, milliCm} = sizes[index];
  const link = scope.locator("dl .box-size a");
  await link.waitFor();
  const sleeve = scope.locator('.packaging .sleeves a[href$="/sleeves"]');
  assert.equal(await sleeve.textContent(),"BGG 卡套");
  assert.equal(await scope.locator('.links a[href$="/sleeves"]').count(),0);
  assert.equal(await link.getAttribute("href"),"https://boardgamegeek.com/boardgameversion/" + id);
  assert.equal(await link.textContent(),milliCm.map(n => n < 250 ? "<0.5" :
    Math.floor((n + 250) / 500) / 2).join(" × ") + " cm");
  assert.ok((await link.getAttribute("title")).includes(milliCm.map(n => n / 1000).join(" × ")));
}

async function run(variant,mobile) {
  const pane = variant === "D" && !mobile;
  const page = await browser.newPage(mobile ?
    {viewport:{width:390,height:844},isMobile:true,hasTouch:true} : {viewport:{width:1440,height:900}});
  page.setDefaultTimeout(5000);
  page.on("pageerror",error => { errors.push(error); console.error(error); });
  const click = locator => mobile ? locator.tap() : locator.click();
  const scope = page.locator(pane ? "#reader" : "#detail[open]");
  const choose = i => click(page.locator('#results .record[data-id="' + top.id[i] + '"] h2 [data-open]'));
  const gate = Promise.withResolvers();
  let requests = 0, pollRequests = 0;
  page.on("request", req => { if (req.url().includes("/data/poll-")) pollRequests++; });
  try {
    await page.addInitScript(simulateClipboard);
    await page.route(url => /^https?:$/.test(url.protocol) && !url.href.startsWith(base),route => route.abort());
    await page.route(new URL(urls.boxes,base).href,route => ++requests === 1 ?
      gate.promise.then(() => route.fulfill({status:503})) : route.continue());
    await page.goto(base + "?variant=" + variant + "#q=" + encodeURIComponent(filter),{waitUntil:"domcontentloaded"});
    assert.ok(await page.evaluate(() => window.mocksInstalled));
    await ready(page);
    assert.equal(await page.getAttribute("html","data-variant"),variant);
    assert.equal(await page.textContent("#count b"),"10");
    if (!pane) assert.equal(requests,0,"省流量模式应按需读取尺寸");
    const initial = await snapshot(page);
    assert.equal(initial.query,filter);
    assert.equal(initial.ids.length,10);
    await choose(game);
    assert.ok(!await scope.locator(".packaging").isVisible());
    await click(scope.locator(".info-fold summary").first());
    await scope.locator('[data-box-for="' + top.id[game] + '"]').waitFor();
    const sleeve = scope.locator('.packaging a[href$="/sleeves"]');
    assert.ok(await sleeve.isVisible());
    const sleeveURL = await sleeve.getAttribute("href");
    const names = [top.display[game],top.name[game]];
    const buttons = scope.locator(".copy-name");
    assert.deepEqual(await buttons.allTextContents(),names);
    for (const method of ["clipboard","copy","manual"]) {
      await page.evaluate(m => { window.method = m; },method);
      for (const [i,name] of names.entries()) {
        await click(buttons.nth(i));
        const manual = method === "manual";
        await scope.locator(".copy-note",{hasText:manual ? "手动复制" : "已复制"}).waitFor();
        assert.deepEqual(await page.evaluate(() => window.copies.at(-1)),[method === "clipboard" ? method : "copy",name]);
        if (manual) {
          assert.equal(await page.evaluate(() => getSelection().toString()),name);
          await page.evaluate(() => getSelection().removeAllRanges());
        }
      }
    }
    assert.ok(!await scope.locator("button.tag [lang]").first().isVisible());
    await click(scope.locator(".tag-language"));
    const pairs = await scope.locator("button.tag").evaluateAll(tags => tags.map(tag => {
      const english = tag.querySelector('[lang="en"]');
      return [tag.firstChild.textContent,english.textContent,english.offsetHeight > 0,
        parseFloat(getComputedStyle(tag).fontSize),parseFloat(getComputedStyle(english).fontSize)];
    }));
    assert.deepEqual(pairs,[...top.category[game],...top.mechanic[game]].map(id =>
      [terms[id].title,terms[id].english,true,13,12]));
    const help = scope.locator(".score-help span"), note = scope.locator(".score-note");
    assert.ok(!await note.isVisible());
    await click(help);
    await note.waitFor();
    assert.match(await note.textContent(),/排名.*评分人数/);
    const rect = await note.boundingBox(), vp = page.viewportSize();
    assert.ok(rect.x >= -1 && rect.y >= -1 && rect.x + rect.width <= vp.width + 1 &&
      rect.y + rect.height <= vp.height + 1, "评分说明溢出 " + JSON.stringify(rect));
    await click(help);
    await note.waitFor({state:"hidden"});
    assert.deepEqual(await snapshot(page),initial);
    gate.resolve();
    const retry = scope.locator(".box-size button");
    await retry.waitFor();
    assert.ok(await sleeve.isVisible());
    assert.equal(await sleeve.getAttribute("href"),sleeveURL);
    await click(retry);
    await page.waitForSelector('html[data-boxes="ready"]');
    await ready(page);
    await checkBox(scope,game);
    assert.equal(await sleeve.getAttribute("href"),sleeveURL);
    assert.equal(requests,2);
    assert.deepEqual(await buttons.allTextContents(),names);
    assert.deepEqual(await snapshot(page),initial);
    if (top.fewVotes?.[game] & 4) {
      assert.equal(pollRequests,0);
      const summary = scope.locator(".player-toggle");
      await summary.scrollIntoViewIfNeeded();
      const icon = summary.locator("svg");
      const before = await icon.boundingBox();
      const x = before.x + before.width/2, y = before.y + before.height/2;
      const samePoint = () => mobile ? page.touchscreen.tap(x,y) : page.mouse.click(x,y);
      await samePoint();
      await scope.locator(".poll-bar").first().waitFor();
      const after = await icon.boundingBox();
      assert.ok(Math.abs(before.x-after.x) < 1 && Math.abs(before.y-after.y) < 1, "人数投票入口发生位移");
      assert.equal(pollRequests,1);
      assert.deepEqual(await buttons.allTextContents(),names);
      await samePoint();
      assert.equal(await summary.getAttribute("aria-expanded"),"false");
      await samePoint();
      await scope.locator(".poll-bar").first().waitFor();
      assert.equal(pollRequests,1);
      await page.keyboard.press("Escape");
      await scope.locator(".poll-details").waitFor({state:"hidden"});
      assert.ok(await summary.isVisible());
      if (!pane) {
        await page.keyboard.press("Escape");
        await scope.waitFor({state:"hidden"});
        await page.waitForFunction(() => !history.state?.bbgsDetail);
      }
    } else if (!pane) await click(scope.locator(".close"));
    await page.fill("#query","id:" + top.id[thin]);
    await page.press("#query","Enter");
    await choose(thin);
    await click(scope.locator(".info-fold summary").first());
    await checkBox(scope,thin);
    assert.deepEqual(await buttons.allTextContents(),[top.display[thin],top.name[thin]].filter(Boolean));
    assert.equal(await page.textContent("#count b"),"1");
  } catch (error) {
    console.error(await page.evaluate(() => ({
      state:{...document.documentElement.dataset},
      input:document.querySelector("#query")?.value,
      count:document.querySelector("#count")?.textContent,
      notice:document.querySelector("#notice")?.textContent,
      selected:document.querySelector("#reader [data-id]")?.dataset.id,
    })));
    throw error;
  } finally {
    gate.resolve();
    await page.close();
  }
}
try {
  for (const variant of ["A","D"]) for (const mobile of [false,true]) {
    const label = variant + (mobile ? " 手机" : " 桌面");
    try {
      await run(variant,mobile);
      console.log(label + " · 标题复制、评分说明、双语标签、尺寸延迟和重试通过");
    } catch (error) {
      errors.push(error);
      console.error(label,error);
    }
  }
  assert.equal(errors.length,0,errors.map(e => e.message).join("\n"));
} finally {
  await browser.close();
  server.closeAllConnections();
  server.close();
}
