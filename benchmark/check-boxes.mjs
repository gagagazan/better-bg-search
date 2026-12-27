// End-to-end check of the deferred edition index using only the static build.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import {uiBrowser} from "./ui-browser.mjs";
import {serve} from "../web/serve.mjs";

const {meta, urls} = JSON.parse(readFileSync(".benchmark/web-dist.json"));
const source = k => JSON.parse(readFileSync(join("dist", urls[k])));
const [counts, ids, lengths, widths, heights] = source("boxes");
const games = source("top").id.concat(urls["top-tail"] ? source("top-tail").id : [], source("rest").id);
const targets = [], short = [];
let start = 0;
for (const [i,n] of counts.entries()) {
  if (!n) continue;
  targets.push(games[i]);
  const sizes = new Set();
  let small = false;
  for (let j = start; j < start + n; j++) {
    const triple = [lengths[j], widths[j], heights[j]];
    assert.ok(Math.min(...triple) > 0 && Math.max(...triple) <= 200000 && Math.max(...triple) >= 1000);
    assert.ok(!sizes.has(String(triple)), "重复尺寸 " + games[i]);
    sizes.add(String(triple));
    if (lengths[j] <= 30000 && widths[j] <= 25000 && heights[j] <= 8000) small = true;
  }
  if (small) short.push(games[i]);
  start += n;
}
assert.equal(targets.length, meta.boxes);
assert.equal(start, ids.length);
const target = targets[0];
const exact = "id:" + target + " 长:" + lengths[0]/1000 + " 宽:" + widths[0]/1000 + " 高:" + heights[0]/1000;
const compact = "长<=30 宽<=25 高<=8";
const server = await serve("dist");
const browser = await uiBrowser();
const url = "http://127.0.0.1:" + server.address().port + "/";
const errors = [];
async function open(saveData=false) {
  const page = await browser.newPage();
  page.setDefaultTimeout(6000);
  page.on("pageerror", error => errors.push(error.message));
  if (saveData) await page.addInitScript(() =>
    Object.defineProperty(navigator,"connection",{value:{saveData:true}}));
  return page;
}
async function query(page, text) {
  await page.fill("#query",text);
  await page.press("#query","Enter");
}
const ready = page => page.waitForSelector('#results[aria-busy=false][data-sequence]',{state:"attached"});
async function expectCompact(page) {
  await ready(page);
  assert.equal(await page.textContent("#count"),"共 " + short.length.toLocaleString("en-US") + " 款");
  assert.equal(await page.getAttribute("#count","title"),"查看数据范围");
  await page.click("#count");
  assert.equal(await page.textContent("#counts .totals div:last-child dt"),"资料不足");
  assert.equal(await page.textContent("#counts .totals div:last-child dd"),(meta.total-meta.boxes).toLocaleString("en-US"));
  await page.click("#coverage .close");
  assert.deepEqual(await page.locator(".record").evaluateAll(nodes=>nodes.map(r=>+r.dataset.id)),short.slice(0,24));
}
try {
  // Only the two essential resources may be required for the first search.
  const lazy = await open(true);
  const resources = [];
  lazy.on("request", r=>resources.push(new URL(r.url()).pathname));
  await lazy.goto(url);
  await ready(lazy);
  assert.ok(!resources.some(path => /\/(rest|boxes)\./.test(path)));
  await query(lazy,exact);
  await ready(lazy);
  await lazy.click("#results .record [data-open]");
  assert.equal(await lazy.getAttribute('#detail a[href*="boardgameversion/"]',"href"),
    "https://boardgamegeek.com/boardgameversion/" + ids[0]);
  await lazy.click("#detail .close");
  await lazy.context().setOffline(true);
  await query(lazy,compact);
  await expectCompact(lazy);
  await lazy.close();

  // The worker resumes a size query exactly once after an isolated failure.
  const failure = await open();
  // Make the explicit request fail before the tail finishes. Finishing that
  // background fetch must not trigger a second attempt behind the retry UI.
  let releaseTail;
  const tail = new Promise(resolve => { releaseTail = resolve; });
  await failure.route("**/rest.*.json",async route => { await tail; await route.continue(); });
  let tries = 0;
  await failure.route("**/boxes.*.json",route=>++tries === 1 ? route.fulfill({status:503}) : route.continue());
  await failure.goto(url + "#q=" + encodeURIComponent(compact));
  await failure.waitForSelector("#notice button");
  assert.equal(await failure.locator("#count b").count(),0);
  assert.ok(await failure.isDisabled("#random"));
  releaseTail();
  await query(failure,"rp2 60m !x");
  await ready(failure);
  assert.ok(await failure.locator(".record").count() > 0);
  assert.equal(tries,1);
  await query(failure,compact);
  await failure.click("#notice button");
  await expectCompact(failure);
  assert.equal(tries,2);
  await failure.close();

  // Do not let a delayed sidecar overwrite a newer query, or force reopening
  // a dialog that was already visible while the file was in flight.
  const slow = await open();
  let release;
  const delay = new Promise(r => { release = r; });
  await slow.route("**/boxes.*.json", async route => { await delay; await route.continue(); });
  await slow.goto(url, {waitUntil:"domcontentloaded"});
  await ready(slow);
  await query(slow,compact);
  await slow.waitForSelector('#results:not([inert])[aria-busy="true"] .record');
  assert.equal(await slow.isVisible("#progress"),false);
  await query(slow,"id:" + target);
  await ready(slow);
  await slow.click("#results .record [data-open]");
  await slow.click("#detail .info-fold > summary");
  await slow.waitForSelector("#detail [data-box-for]");
  release();
  await slow.waitForSelector('#detail a[href*="boardgameversion/"]');
  assert.equal(await slow.inputValue("#query"),"id:" + target);
  assert.equal(await slow.textContent("#count b"),"1");
  assert.equal(await slow.locator("#results .record").count(),1);
  await slow.close();

  const game = counts.findIndex(n=>n>1);
  if (game >= 0) {
    const pane = await open();
    await pane.goto(url + "?variant=D");
    const offset = counts.slice(0,game).reduce((sum,n)=>sum+n,0);
    for (const i of [offset,offset+1,offset]) {
      await query(pane,"id:" + games[game] + " 长:" + lengths[i]/1000 + " 宽:" + widths[i]/1000 + " 高:" + heights[i]/1000);
      await ready(pane);
      assert.equal(await pane.textContent("#count b"),"1");
      assert.equal(await pane.getAttribute('#reader a[href*="boardgameversion/"]',"href"),
        "https://boardgamegeek.com/boardgameversion/" + ids[i]);
    }
    await pane.close();
  }
  assert.deepEqual(errors,[]);
  console.log(targets.length + " 款，" + ids.length + " 组尺寸，" + compact + " 命中 " + short.length +
    " 款。按需读取、故障恢复、详情补全、换条件与离线检索均通过。");
} finally {
  await browser.close();
  server.close();
}
