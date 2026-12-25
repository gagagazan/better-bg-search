// Hold real HTTP requests, including worker imports that page routing may miss.
import assert from "node:assert/strict";
import {createServer} from "node:http";
import {staticHandler} from "../web/serve.mjs";
import {uiBrowser} from "./ui-browser.mjs";

const serve = await staticHandler("dist");
let intercept;
const server = createServer((req,res) => {
  if (!intercept?.(req.url,res)) serve(req,res);
});
await new Promise(resolve => server.listen(0,"127.0.0.1",resolve));
const base = "http://127.0.0.1:" + server.address().port + "/";
const browser = await uiBrowser();
const retry = "#notice button";
const ready = 'html[data-index=full] #results[aria-busy=false]';
async function check(title,run) {
  const page = await browser.newPage({viewport:{width:390,height:844},hasTouch:true});
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on("pageerror",error => errors.push(error.message));
  await page.route(url => /^https?:$/.test(url.protocol) && !url.href.startsWith(base),r => r.abort());
  try {
    await run(page);
    assert.deepEqual(errors,[]);
    console.log(title,"通过");
  } finally {
    intercept = null;
    await page.close();
  }
}
async function query(page,q) {
  await page.fill("#query",q);
  await page.press("#query","Enter");
}
try {
  await check("署名后段失败后继续筛选、换出版社与重试",async page => {
    let tail;
    intercept = (url,res) => {
      if (!url.includes("/credits.") || !url.endsWith(".json")) return false;
      tail = res;
      return true;
    };
    await page.goto(base+"#q=pub:FFG",{waitUntil:"domcontentloaded"});
    await page.waitForSelector('html[data-index=full] #count b');
    const initial = await page.innerText("#count b");
    intercept = null;
    tail.writeHead(503).end();
    await page.waitForSelector(retry);
    await query(page,"pub:FFG 时长<=15");
    await page.waitForFunction(() => document.querySelector("#count b")?.textContent === "1");
    assert.equal(await page.locator(".record").count(),1);
    await query(page,"pub:艾赐魔袋");
    await page.waitForFunction(n => {
      const value = document.querySelector("#count b")?.textContent;
      return value && value !== "1" && value !== n;
    },initial);
    await query(page,"pub:FFG 时长<=15");
    await page.waitForFunction(() => document.querySelector("#count b")?.textContent === "1");
    await page.click(retry);
    await page.waitForSelector('html[data-credits=ready] #results[aria-busy=false]');
    assert.equal(await page.innerText("#count b"),"5");
  });
  await check("署名模块首次 503 后重试",async page => {
    const calls = [];
    intercept = (url,res) => {
      if (!url.includes("/credits.js")) return false;
      calls.push(url);
      if (calls.length > 1) return false;
      res.writeHead(503).end();
      return true;
    };
    await page.goto(base+"#q=id:266192");
    await page.waitForSelector(ready);
    await page.locator(".record h2 [data-open]").first().tap();
    await page.locator('#detail [data-credit^="pub:"]').first().tap();
    await page.waitForSelector(retry);
    assert.notEqual(await page.innerText("#count"),"条件待补全");
    await page.click(retry);
    await page.waitForSelector('html[data-credits=ready] #results[aria-busy=false] .record');
    assert.equal(calls.length,2,calls.join(", "));
    assert.equal(await page.innerText("#count b"),"1");
  });
  for (const name of ["top","terms","rest","rest-extra"]) await check(name+" 挂起与恢复",async page => {
    await page.clock.install();
    let response;
    intercept = (url,res) => {
      if (!url.includes("/"+name+".")) return false;
      response = res;
      return true;
    };
    const requested = page.waitForRequest(req => req.url().includes("/"+name+"."));
    await page.goto(base + (name === "rest" ? "#q=pub:FFG" : ""),{waitUntil:"domcontentloaded"});
    await requested;
    const tail = name.startsWith("rest");
    if (name === "rest") {
      await page.waitForSelector("html[data-credits=ready] .record");
    } else if (tail) {
      await page.waitForSelector(".record");
      await page.waitForSelector("html[data-index=top] #results[data-sequence]",{state:"attached"});
      await query(page,"id:9999999");
      await page.waitForFunction(() => document.querySelector("#count").textContent === "检索中…");
    }
    await page.clock.fastForward(21000);
    await page.waitForSelector(retry);
    assert.equal(await page.getAttribute("#results","aria-busy"),"false");
    assert.doesNotMatch(await page.innerText("#count"),/检索中/);
    if (tail) assert.ok(await page.locator(".record").count());
    intercept = null;
    response.destroy();
    await page.click(retry);
    await page.waitForSelector(ready,{state:"attached"});
    if (name === "rest") assert.equal(await page.innerText("#count b"),"2,007");
    if (name === "rest-extra") assert.equal(await page.innerText("#count b"),"0");
  });
} finally {
  await browser.close();
  server.closeAllConnections();
  server.close();
}
