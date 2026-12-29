// Hold real HTTP requests, including worker imports that page routing may miss.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {brotliCompressSync,constants} from "node:zlib";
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
  await check("高频输入后详情仍可打开和返回，历史记录被限流时也能查看",async page => {
    await page.goto(base);
    await page.waitForSelector(ready);
    const text = "rp2"+" ".repeat(105);
    await page.evaluate(text => {
      const input = document.querySelector("#query");
      for (let i=3;i<=text.length;i++) {
        input.value = text.slice(0,i);
        input.dispatchEvent(new InputEvent("input",{bubbles:true}));
      }
    },text);
    await page.waitForSelector(ready+" .record");
    const open = page.locator(".record h2 [data-open]").first();
    await open.tap();
    await page.waitForSelector("#detail[open]");
    assert.ok(await page.evaluate(() => history.state?.bbgsDetail));
    assert.equal(new URLSearchParams(new URL(page.url()).hash.slice(1)).get("q"),text);
    await page.goBack();
    await page.waitForSelector("#detail",{state:"hidden"});
    assert.equal(await page.inputValue("#query"),text);
    await page.evaluate(() => {
      history.replaceState = () => { throw new DOMException("rate limit","SecurityError"); };
    });
    await open.tap();
    await page.tap("#detail .close");
    assert.equal(await page.inputValue("#query"),text);
  });
  for (const hash of ["#s=UgAJ5pen5riF5Y2VAAIFbfPcKdITG1o","#s=kmAQaFQrZwAAJE4pWSAAPNiy30ADBW3z3CkkngAcAAIKUHwS"]) {
    await check("连续输入后立即进入分享并返回最后一次检索 "+hash.slice(3,6),async page => {
      await page.goto(base);
      await page.waitForSelector(ready);
      await page.evaluate(hash => {
        const input = document.querySelector("#query");
        for (const q of [...Array.from({length:12},(_,i) => "rp2"+" ".repeat(i)),"rp2 60m !x"]) {
          input.value = q;
          input.dispatchEvent(new InputEvent("input",{bubbles:true}));
        }
        location.hash = hash;
      },hash);
      await page.waitForSelector('#library [data-game="224517"]:not([data-resolving])');
      await page.goBack();
      await page.waitForFunction(() => document.querySelector("#count b")?.textContent === "20,336");
      assert.equal(await page.inputValue("#query"),"rp2 60m !x");
      assert.equal(new URLSearchParams(new URL(page.url()).hash.slice(1)).get("q"),"rp2 60m !x");
    });
  }
  for (const mode of ["delay","retry","draft","cancel"]) await check("前段裸名称切换排除 "+mode,async page => {
    let tail;
    intercept = (url,res) => {
      if (!/\/credits\..*json$/.test(url)) return false;
      if (mode === "retry" || mode === "draft") res.writeHead(503).end();
      else tail = res;
      return true;
    };
    await page.goto(base);
    await page.waitForSelector(ready);
    await query(page,"pub:Roxley");
    await page.waitForFunction(() => document.querySelector("#count b")?.textContent === "31");
    if (!tail) await page.waitForSelector(retry);
    if (mode === "draft") await page.fill("#query","pub:Roxley pub:");
    await page.tap('.record[data-id="224517"] h2 [data-open]');
    const company = page.locator('#detail [data-credit^="pub:"][data-credit-id="21765"]');
    await company.waitFor({state:"attached"});
    if (!await company.isVisible()) await page.click("#detail .credit-row:has(.publisher-list) summary");
    await company.click({button:"right"});
    assert.doesNotMatch(await page.inputValue("#query"),/!pub:/);
    intercept = null;
    if (mode === "cancel") await query(page,"rp2 60m !x");
    if (tail) await serve(tail.req,tail);
    else await page.click(retry);
    const expected = mode === "cancel" ? "rp2 60m !x" : '!pub:"Roxley"';
    await page.waitForFunction(q => document.querySelector("#query").value === q,expected);
    await page.waitForSelector("html[data-credits=ready] #results[aria-busy=false] .record");
    assert.equal(await page.innerText("#count b"),mode === "cancel" ? "20,336" : "162,826");
    assert.equal(await page.inputValue("#query"),expected);
  });
  await check("条件链接首段失败隐藏全库分页，重试后显示匹配页数",async page => {
    intercept = (url,res) => {
      if (!url.includes("/top.")) return false;
      res.writeHead(503).end();
      return true;
    };
    await page.goto(base+"#q=pub:FFG");
    await page.waitForSelector(retry);
    assert.ok(await page.isHidden(".pager"));
    intercept = null;
    await page.click(retry);
    await page.waitForSelector(ready+" .record");
    assert.equal(await page.innerText("#pages"),"84");
    assert.ok(await page.isVisible(".pager"));
  });
  for (const action of ["retry","left","right","or-left","or-right"]) await check("空署名字段从详情返回或改选 "+action,async page => {
    intercept = (url,res) => {
      if (!/\/credits\..*json$/.test(url)) return false;
      res.writeHead(503).end();
      return true;
    };
    await page.goto(base);
    await page.waitForSelector(ready);
    await page.fill("#query","pub:FFG");
    await page.waitForSelector(retry);
    await page.waitForFunction(() => document.querySelector("#count b")?.textContent === "203");
    for (let i=0;i<3;i++) await page.press("#query","Backspace");
    await page.waitForFunction(() => !document.querySelector("#count b") &&
      document.querySelector("#results").ariaBusy === "false");
    assert.ok(await page.isVisible(retry));
    assert.equal(await page.innerText(retry),"重新加载");
    assert.ok(await page.isVisible("#results:not([inert]) .record:first-child"));
    const card = page.locator(".record h2 [data-open]").first();
    await card.tap();
    await page.tap("#detail .close");
    await page.waitForFunction(() => !history.state?.bbgsDetail);
    await page.waitForSelector('#results:not([inert])[aria-busy=false] .record');
    assert.equal(await page.innerText(retry),"重新加载");
    if (action !== "retry") {
      // Start with Roxley in the last successful result set.
      await query(page,"pub:#21765");
      await page.waitForFunction(() => document.querySelector("#count b")?.textContent === "31");
      const prefix = action.startsWith("or-") ? "pub:FFG | " : "";
      const exclude = action.endsWith("right");
      await page.fill("#query",prefix+"pub:");
      await page.waitForSelector('#results:not([inert])[aria-busy=false] .record[data-id="224517"]');
      if (prefix) {
        await page.tap('.record[data-id="224517"] h2 [data-open]');
        await page.tap("#detail .close");
        await page.waitForFunction(() => !history.state?.bbgsDetail);
        assert.equal(await page.innerText(retry),"重新加载");
      }
      await page.tap('.record[data-id="224517"] h2 [data-open]');
      const publisher = page.locator('#detail [data-credit^="pub:"]').filter({hasText:/^Roxley$/});
      await publisher.waitFor({state:"attached"});
      if (!await publisher.isVisible()) await page.click("#detail .credit-row:has(.publisher-list) summary");
      await publisher.click({button:exclude ? "right" : "left"});
      assert.equal(await page.inputValue("#query"),prefix+(exclude ? "!" : "")+'pub:"Roxley"');
      intercept = null;
      await page.click(retry);
      await page.waitForSelector('html[data-credits=ready] #results[aria-busy=false] .record');
      assert.equal(await page.innerText("#count b"),exclude ? "162,826" : prefix ? "2,090" : "83");
      return;
    }
    intercept = null;
    await page.click(retry);
    await page.locator("#suggestions button").first().tap();
    await page.waitForSelector(ready+" .record");
  });
  await check("目录失败时不能用随机抽取覆盖未完成的检索",async page => {
    let rest, tail;
    intercept = (url,res) => {
      if (/\/rest\./.test(url)) rest = res;
      else if (/\/credits\..*json$/.test(url)) tail = res;
      else return false;
      return true;
    };
    await page.goto(base+"#q=pub:FFG",{waitUntil:"domcontentloaded"});
    await page.waitForSelector("#count b");
    rest.writeHead(503).end();
    await page.waitForSelector(retry);
    assert.ok(await page.isDisabled("#random"));
    intercept = null;
    serve(tail.req,tail);
    await page.waitForSelector("html[data-credits=ready]");
    assert.ok(await page.isDisabled("#random"));
    await page.click(retry);
    await page.waitForSelector(ready+" .record");
    assert.equal(await page.innerText("#count b"),"2,007");
    assert.ok(await page.isVisible(".pager"));
    await page.tap("#random");
    await page.tap("#draw[open] .draw-close");
    assert.equal(await page.innerText("#count b"),"2,007");
    assert.ok(await page.isEnabled("#random"));
  });
  await check("按下重试到松开之间重绘失败提示仍保留按钮",async page => {
    intercept = (url,res) => {
      if (!url.includes("/rest.")) return false;
      res.writeHead(503).end();
      return true;
    };
    await page.goto(base+"#q=Wingspan");
    await page.waitForSelector(retry);
    await page.waitForSelector("#results[data-sequence] .record");
    assert.ok(await page.isHidden("#applied"));
    const before = await page.getAttribute("#results","data-sequence");
    const button = await page.locator(retry).elementHandle();
    const rect = await button.boundingBox();
    await page.mouse.move(rect.x+rect.width/2,rect.y+rect.height/2);
    await page.mouse.down();
    // Force a second render of the same failure during a press.
    await page.evaluate(() => {
      const input = document.querySelector("#query");
      input.value = "rp2 90m !x";
      input.dispatchEvent(new InputEvent("input",{bubbles:true}));
    });
    await page.waitForFunction(seq => document.querySelector("#results").dataset.sequence !== seq,before);
    await page.waitForSelector("#applied");
    assert.ok(await button.evaluate(el => el.isConnected));
    assert.deepEqual(await button.boundingBox(),rect);
    intercept = null;
    await page.mouse.up();
    await page.waitForSelector(ready+" .record");
    assert.equal(await page.innerText("#count b"),"23,008");
  });
  await check("普通检索恢复后同步更新总数和分页",async page => {
    let rest;
    intercept = (url,res) => {
      if (!url.includes("/rest.")) return false;
      rest = res;
      return true;
    };
    await page.goto(base+"#q=rp2+60m+%21x",{waitUntil:"domcontentloaded"});
    await page.waitForSelector("#count b");
    intercept = null;
    rest.writeHead(503).end();
    await page.waitForSelector(retry);
    assert.ok(await page.isDisabled("#random"));
    await page.click(retry);
    await page.waitForSelector(ready+" .record");
    assert.equal(await page.innerText("#count b"),"20,336");
    assert.ok(await page.isVisible(".pager"));
    assert.ok(await page.isEnabled("#random"));
  });
  for (const module of ["worker","masks"]) await check(module+" 模块慢于 20 秒时保留下载并在到齐后自动恢复",async page => {
    await page.clock.install();
    await page.addInitScript(() => {
      window.__startupParts = [];
      const post = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function(data,...args) {
        window.__startupParts.push(data?.type);
        return post.call(this,data,...args);
      };
    });
    let heldModule, moduleCalls = 0;
    const cancelled = [];
    intercept = (url,res) => {
      if (/\/(?:top|top-tail|rest|rest-extra)\.[^/]+\.json$/.test(url))
        res.on("close",() => { if (!res.writableEnded) cancelled.push(url); });
      if (!url.endsWith("/"+module+".js")) return false;
      moduleCalls++;
      heldModule = res;
      return true;
    };
    const script = page.waitForRequest(new RegExp("/"+module+"\\.js$"));
    await page.goto(base+"#q=pub:FFG",{waitUntil:"domcontentloaded"});
    await script;
    await page.waitForFunction(() => !!document.querySelector("#next").onclick);
    await page.waitForFunction(() => ["top","top-tail","rest","boxes","credits"]
      .every(part => window.__startupParts.includes(part)));
    await page.clock.fastForward(21000);
    assert.doesNotMatch(await page.innerText("#notice"),/检索程序启动失败/);
    assert.match(await page.innerText("#notice"),/加载较慢/);
    assert.equal(await page.innerText(retry),"刷新页面");
    assert.deepEqual(cancelled,[],"慢启动不应取消正在下载的索引");
    intercept = null;
    serve(heldModule.req,heldModule);
    heldModule = null;
    await page.waitForSelector(ready+" .record");
    assert.equal(await page.innerText("#count b"),"2,007");
    assert.equal(await page.locator(retry).count(),0,"启动成功后应撤掉慢提示");
    assert.equal(moduleCalls,1,"慢启动恢复不应重复创建 Worker 或重下模块");
  });
  await check("Worker 慢启动提示可手动刷新并保留当前条件",async page => {
    await page.clock.install();
    await page.addInitScript(() => {
      window.__startupParts = [];
      const post = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function(data,...args) {
        window.__startupParts.push(data?.type);
        return post.call(this,data,...args);
      };
    });
    let documentCalls = 0;
    page.on("request",request => {
      if (request.resourceType() === "document") documentCalls++;
    });
    intercept = (url,res) => {
      if (!url.endsWith("/worker.js") || documentCalls > 1) return false;
      return true;
    };
    const script = page.waitForRequest(/\/worker\.js$/);
    await page.goto(base+"#q=pub:FFG",{waitUntil:"domcontentloaded"});
    await script;
    await page.waitForFunction(() => !!document.querySelector("#next").onclick);
    await page.waitForFunction(() => ["top","top-tail","rest","boxes","credits"]
      .every(part => window.__startupParts.includes(part)));
    await page.clock.fastForward(21000);
    assert.match(await page.innerText("#notice"),/加载较慢/);
    assert.equal(await page.innerText(retry),"刷新页面");
    await page.click(retry);
    await page.waitForSelector('html[data-credits=ready][data-index=full] #results[aria-busy=false] .record');
    assert.equal(await page.innerText("#count b"),"2,007");
    assert.equal(documentCalls,2);
  });
  await check("Worker 真实加载失败可刷新并保留当前条件",async page => {
    let documentCalls = 0, workerCalls = 0;
    page.on("request",request => {
      if (request.resourceType() === "document") documentCalls++;
    });
    intercept = (url,res) => {
      if (!url.endsWith("/worker.js") || documentCalls > 1) return false;
      workerCalls++;
      res.writeHead(503,{"Content-Type":"text/plain"});
      res.end("模拟 Worker 加载失败");
      return true;
    };
    await page.goto(base+"#q=pub:FFG",{waitUntil:"domcontentloaded"});
    await page.waitForSelector(retry);
    assert.match(await page.innerText("#notice"),/检索程序启动失败/);
    assert.equal(await page.innerText(retry),"刷新页面");
    await page.click(retry);
    await page.waitForSelector('html[data-credits=ready][data-index=full] #results[aria-busy=false] .record');
    assert.equal(await page.innerText("#count b"),"2,007");
    assert.equal(workerCalls,1);
    assert.equal(documentCalls,2);
  });
  await check("慢启动不覆盖已有索引错误，Worker 到齐后仍可重试",async page => {
    await page.clock.install();
    await page.addInitScript(() => {
      window.workerStarted = false;
      const NativeWorker = window.Worker;
      window.Worker = class extends NativeWorker {
        constructor(...args) {
          super(...args);
          this.addEventListener("message",({data}) => {
            if (data.type === "started") window.workerStarted = true;
          });
        }
      };
    });
    let heldWorker;
    intercept = (url,res) => {
      if (url.includes("/top.")) {
        res.writeHead(503,{"Content-Type":"text/plain"});
        res.end("模拟首段失败");
        return true;
      }
      if (!url.endsWith("/worker.js")) return false;
      heldWorker = res;
      return true;
    };
    await page.goto(base+"#q=pub:FFG",{waitUntil:"domcontentloaded"});
    await page.waitForSelector(retry);
    assert.match(await page.innerText("#notice"),/索引加载失败/);
    await page.clock.fastForward(21000);
    assert.match(await page.innerText("#notice"),/索引加载失败/);
    assert.doesNotMatch(await page.innerText("#notice"),/加载较慢|检索程序启动失败/);
    intercept = null;
    serve(heldWorker.req,heldWorker);
    await page.waitForFunction(() => window.workerStarted);
    assert.match(await page.innerText("#notice"),/索引加载失败/);
    await page.click(retry);
    await page.waitForSelector('html[data-credits=ready][data-index=full] #results[aria-busy=false] .record');
    assert.equal(await page.innerText("#count b"),"2,007");
  });
  await check("署名后段先失败时前段仍可用",async page => {
    let front;
    intercept = (url,res) => {
      if (url.includes("/credits-front.")) front = res;
      else if (/\/credits\..*json$/.test(url)) res.writeHead(503).end();
      else return false;
      return true;
    };
    await page.goto(base+"#q=id:266192");
    await page.waitForSelector(ready+" .record");
    const request = page.waitForResponse(r => r.status() === 503);
    await query(page,"pub:FFG rp2 !x");
    await request;
    assert.ok(await page.isVisible('.record[data-id="266192"]'));
    intercept = null;
    serve(front.req,front);
    await page.waitForFunction(() => document.querySelector("#count b")?.textContent === "160");
    await page.click(retry);
    await page.waitForSelector('html[data-credits=ready] #results[aria-busy=false]');
    assert.equal(await page.innerText("#count b"),"193");
  });
  await check("署名前段失败保留上次结果",async page => {
    intercept = (url,res) => {
      if (!url.includes("/credits-front.")) return false;
      res.writeHead(503).end();
      return true;
    };
    await page.goto(base+"#q=id:266192");
    await page.waitForSelector(ready+" .record");
    await page.tap(".record h2 [data-open]");
    await page.locator('#detail [data-credit^="pub:"]').first().tap();
    await page.waitForSelector(retry);
    assert.equal(await page.innerText("#count"),"上次结果");
    assert.ok(await page.isVisible('.record[data-id="266192"]'));
    intercept = null;
    await page.click(retry);
    await page.waitForSelector('html[data-credits=ready] #results[aria-busy=false] .record');
  });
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
    await query(page,"pub:FFG rp2 !x");
    await page.waitForFunction(() => document.querySelector("#count b")?.textContent === "160");
    await query(page,"pub:艾赐魔袋");
    await page.waitForFunction(n => {
      const value = document.querySelector("#count b")?.textContent;
      return value && value !== "160" && value !== n;
    },initial);
    await query(page,"pub:FFG 时长<=15");
    await page.waitForFunction(() => document.querySelector("#count b")?.textContent === "1");
    await page.click(retry);
    await page.waitForSelector('html[data-credits=ready] #results[aria-busy=false]');
    assert.equal(await page.innerText("#count b"),"5");
  });
  await check("未输完出版社时加载失败可重试补全",async page => {
    intercept = (url,res) => {
      if (!/\/credits\..*json$/.test(url)) return false;
      res.writeHead(503).end();
      return true;
    };
    await page.goto(base);
    await page.waitForSelector(ready);
    await page.fill("#query","pub:");
    const button = page.getByRole("button",{name:"重新加载",exact:true});
    await button.waitFor();
    intercept = null;
    await button.tap();
    await page.locator("#suggestions button").first().tap();
    await page.waitForSelector('html[data-credits=ready] #results[aria-busy=false] .record');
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
  await check("逐字输入署名时仍能打开旧卡片",async page => {
    intercept = url => url.includes("/credits.") || url.includes("/credits-front.");
    await page.goto(base+"#q=id:266192");
    await page.waitForSelector(ready);
    await page.fill("#query","pub:");
    await page.waitForFunction(() => document.querySelector("#count").innerText === "上次结果");
    assert.match(await page.innerText("#notice"),/署名/);
    assert.ok(await page.isVisible('#results:not([inert]) .record[data-id="266192"]'));
    await page.locator("#query").pressSequentially("FFG");
    await page.waitForFunction(() => document.querySelector("#count").innerText === "检索中…");
    await page.tap('.record[data-id="266192"] h2 [data-open]');
    await page.waitForSelector("#detail[open]");
    assert.equal(await page.locator("#count b").count(),0);
  });
  await check("详情署名分片超时后重新读取",async page => {
    await page.clock.install();
    intercept = url => url.includes("/people-");
    await page.goto(base+"#q=id:266192");
    await page.waitForSelector(ready);
    const request = page.waitForRequest(/\/people-/);
    await page.tap(".record h2 [data-open]");
    await request;
    await page.clock.fastForward(21000);
    intercept = null;
    await page.tap("#detail [data-credits-for] button");
    await page.waitForSelector('#detail [data-credit^="pub:"]');
  });
  await check("首页失败后点卡片再换条件",async page => {
    intercept = (url,res) => {
      if (!url.includes("/top.")) return false;
      res.writeHead(503).end();
      return true;
    };
    await page.goto(base);
    await page.waitForSelector(retry);
    await page.locator(".record h2 [data-open]").first().tap();
    await page.waitForSelector(retry);
    intercept = null;
    await query(page,"60m");
    await page.waitForSelector(ready+" .record");
    assert.equal(await page.isVisible("#detail"),false);
  });
  for (const mode of ["等待上限","切换条件","前段失败"]) await check("ID 直达释放后段请求 · " + mode,async page => {
    const config = JSON.parse(readFileSync("dist/index.html","utf8")
      .match(/<script id="config" type="application\/json">([\s\S]*?)<\/script>/)[1]);
    const id = JSON.parse(readFileSync("dist/" + config.urls["top-tail"])).id[0];
    const start = new Date("2026-01-01T00:00:00Z");
    await page.clock.install({time:start});
    await page.clock.pauseAt(new Date(+start + 1000));
    const tail = Promise.withResolvers();
    const requests = [];
    page.on("request",req => {
      const part = new URL(req.url()).pathname.match(/\/(rest|rest-extra)\./);
      if (part) requests.push(part[1]);
    });
    intercept = (url,res) => {
      if (!url.includes("/top-tail.")) return false;
      tail.resolve(res);
      return true;
    };
    const started = Promise.all(["rest","rest-extra"].map(name =>
      page.waitForRequest(req => req.url().includes("/"+name+"."))));
    await page.goto(base+"#q=id:"+id,{waitUntil:"domcontentloaded"});
    const res = await tail.promise;
    await page.clock.fastForward(650);
    assert.deepEqual(requests,[]);
    if (mode === "等待上限") await page.clock.fastForward(50);
    else if (mode === "前段失败") res.writeHead(503).end();
    else await page.evaluate(() => {
      const input = document.querySelector("#query");
      input.value = "60m";
      input.dispatchEvent(new Event("input",{bubbles:true}));
    });
    await started;
    intercept = null;
    await page.clock.resume();
    if (mode === "前段失败") await page.click(retry);
    else serve(res.req,res);
    await page.waitForSelector(ready + " .record");
    if (mode !== "切换条件") assert.equal(await page.getAttribute(".record","data-id"),String(id));
    assert.deepEqual(requests.sort(),["rest","rest-extra"]);
  });
  for (const name of ["top","top-tail","terms","rest","rest-extra"]) await check(name+" 挂起与恢复",async page => {
    await page.clock.install();
    // Isolate a stalled data request. Advancing the clock during the
    // worker import would simulate a second, unrelated startup failure.
    await page.addInitScript(() => {
      window.Worker = class extends Worker {
        constructor(...args) {
          super(...args);
          this.addEventListener("message",({data}) => {
            if (data.type === "started") window.workerStarted = true;
          });
        }
      };
    });
    let response;
    intercept = (url,res) => {
      if (!url.includes("/"+name+".")) return false;
      response = res;
      return true;
    };
    const requested = page.waitForRequest(req => req.url().includes("/"+name+"."));
    await page.goto(base + (name === "rest" ? "#q=pub:FFG" : ""),{waitUntil:"domcontentloaded"});
    await requested;
    await page.waitForFunction(() => window.workerStarted);
    const tail = name.startsWith("rest");
    if (name === "rest") {
      await page.waitForSelector("html[data-credits=ready] .record");
    } else if (name === "top-tail") {
      // Head of top arrives while top-tail is stalled: partial count and
      // top-head state stay up until the 20s tail guard fires.
      await page.waitForSelector("html[data-index=top-head] .record");
      await page.waitForFunction(() => document.querySelector("#count").textContent.includes("已找到"));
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
    if (tail || name === "top-tail") assert.ok(await page.locator(".record").count());
    if (name === "top-tail") assert.match(await page.innerText("#notice"),/其余目录加载失败/);
    intercept = null;
    response.destroy();
    if (name === "top") {
      await page.locator(".record h2 [data-open]").first().tap();
      await page.waitForSelector("#detail[open]");
    } else await page.click(retry);
    await page.waitForSelector(ready,{state:"attached"});
    if (name === "rest") assert.equal(await page.innerText("#count b"),"2,007");
    if (name === "rest-extra") assert.equal(await page.innerText("#count b"),"0");
    if (name === "top-tail") {
      await page.waitForFunction(() => document.querySelector("#count").textContent.trim().startsWith("共 "));
    }
  });
  await check("top-tail 先于 top 到达时不误报超时，top 到后无需重下直接合并",async page => {
    page.setDefaultTimeout(15000);
    await page.clock.install();
    await page.addInitScript(() => {
      window.__posted = [];
      window.__tools = {};
      const post = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function(data,...rest) {
        window.__posted.push(data?.type);
        return post.call(this,data,...rest);
      };
      const context = {registerTool(tool) { window.__tools[tool.name] = tool; }};
      Object.defineProperty(navigator,"modelContext",{value:context,configurable:true});
      Object.defineProperty(document,"modelContext",{value:context,configurable:true});
    });
    let topRes, topStartedResolve, topBytes, sent = 0;
    const slices = 40;
    const topStarted = new Promise(r => { topStartedResolve = r; });
    let topRequests = 0, tailRequests = 0;
    intercept = (url,res) => {
      if (url.includes("/top-tail.")) { tailRequests++; return false; }
      if (!url.includes("/top.")) return false;
      topRequests++;
      if (!topBytes) topBytes = brotliCompressSync(readFileSync("dist"+url),{params:{[constants.BROTLI_PARAM_QUALITY]:4}});
      res.writeHead(200,{"Content-Type":"application/json","Content-Encoding":"br"});
      topRes = res;
      topStartedResolve();
      return true;
    };
    try {
      await page.goto(base,{waitUntil:"domcontentloaded"});
      await topStarted;
      await page.waitForFunction(() => !!window.__tools.bbgs_search);
      // WebMCP ready() loads top (already in flight) and top-tail in parallel,
      // so top-tail reaches the worker and waits in pendingTopTail.
      await page.evaluate(() => {
        window.__searchState = "running";
        window.__tools.bbgs_search.execute({query:"Catan"}).then(
          result => {
            // Tool errors resolve as {error}, not as a rejection.
            window.__searchState = result && !result.error && Number.isInteger(result.count)
              ? "ok" : "err:" + (result?.error ?? "missing count");
          },
          error => { window.__searchState = "err:" + error.message; },
        );
      });
      await page.waitForFunction(() => window.__posted.includes("top-tail") && !window.__posted.includes("top"));
      // Advance past top-tail's 20s window while top is still streaming (so
      // its own 20s inactivity clock resets and top never times out).
      for (let i = 0; i < 22; i++) {
        topRes.write(topBytes.subarray(Math.floor(sent*topBytes.length/slices),Math.floor((sent+1)*topBytes.length/slices)));
        sent++;
        await new Promise(r => setTimeout(r,60));
        await page.clock.fastForward(1000);
      }
      assert.equal(await page.locator(retry).count(),0);
      assert.equal(await page.getAttribute("html","data-index"),null);
      assert.equal(await page.evaluate(() => window.__searchState),"running");
      intercept = null;
      topRes.write(topBytes.subarray(Math.floor(sent*topBytes.length/slices)));
      topRes.end();
      topRes = null;
      await page.waitForSelector(ready+" .record",{state:"attached"});
      assert.equal(topRequests,1);
      assert.equal(tailRequests,1);
      for (let i = 0; i < 100 && await page.evaluate(() => window.__searchState) === "running"; i++)
        await new Promise(r => setTimeout(r,50));
      assert.equal(await page.evaluate(() => window.__searchState),"ok");
      assert.match((await page.innerText("#count")).trim(),/^共\s/);
    } finally {
      intercept = null;
      if (topRes && !topRes.writableEnded) topRes.destroy();
    }
  });
  await check("top-tail 失败且 rest 就绪后新 ID 解析不挂起，重试尾段可恢复",async page => {
    await page.addInitScript(() => {
      window.__resolveOut = [];
      window.__resolveIn = [];
      window.__readyParts = [];
      const NativeWorker = window.Worker;
      window.Worker = class extends NativeWorker {
        constructor(...args) {
          super(...args);
          this.addEventListener("message", e => {
            if (e.data?.type === "resolved") window.__resolveIn.push(e.data.request);
            if (e.data?.type === "ready") window.__readyParts.push(e.data.part);
          });
        }
        postMessage(data,...rest) {
          if (data?.type === "resolve") window.__resolveOut.push({request:data.request, ids:data.ids});
          return super.postMessage(data,...rest);
        }
      };
    });
    const cfg = JSON.parse(readFileSync("dist/index.html","utf8")
      .match(/<script id="config" type="application\/json">([\s\S]*?)<\/script>/)[1]);
    const idsOf = url => JSON.parse(readFileSync("dist" + url.slice(1),"utf8")).id;
    const headIds = new Set(idsOf(cfg.urls.top)), restIds = new Set(idsOf(cfg.urls.rest));
    const tailId = idsOf(cfg.urls["top-tail"]).find(id => !headIds.has(id) && !restIds.has(id));
    assert.ok(tailId);

    let tailRequests = 0;
    intercept = (url,res) => {
      if (!url.includes("/top-tail.")) return false;
      tailRequests++;
      if (tailRequests === 1) {
        res.writeHead(503,{"Content-Type":"text/plain"});
        res.end("simulated tail failure");
        return true;
      }
      return false;
    };
    await page.goto(base,{waitUntil:"domcontentloaded"});
    await page.waitForSelector(retry);
    await page.waitForFunction(() => window.__readyParts.includes("rest") &&
      document.documentElement.dataset.index === "top-head" && !!document.querySelector("#notice button"));

    const reqId = await page.evaluate(id => {
      document.getElementById("results").inert = false;
      const wrap = document.createElement("div");
      wrap.dataset.id = String(id);
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.open = "";
      wrap.append(button);
      document.body.append(wrap);
      const before = window.__resolveOut.length;
      button.click();
      wrap.remove();
      const calls = window.__resolveOut.slice(before).filter(m => m.ids?.includes(id));
      return calls[calls.length - 1]?.request;
    },tailId);
    assert.ok(reqId != null,"应发出一次 ID 解析请求");
    await page.waitForFunction(request => window.__resolveIn.includes(request),reqId);

    await page.click(retry);
    await page.waitForSelector(ready,{state:"attached"});
    await page.waitForFunction(() => document.querySelector("#count").textContent.trim().startsWith("共 "));
    // dataset.index="full" is set in the same synchronous onmessage turn as
    // library.ready(), so a still-queued job would already have re-dispatched here.
    assert.equal(await page.evaluate(request =>
      window.__resolveOut.filter(m => m.request === request).length,reqId),1,
      "已结束的解析任务不应在 ready('top-tail') 时被重发（失败窗口内不得滞留 jobs）");
    assert.equal(tailRequests,2);
    await query(page,"id:" + tailId);
    await page.waitForSelector(ready + " .record");
    await page.locator(".record h2 [data-open]").first().click();
    await page.waitForSelector("#detail[open]");
  });
  await check("saveData 下头段解析 top-tail 的 ID 只拉尾段、不抢下 rest",async page => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator,"connection",{value:{saveData:true},configurable:true});
      window.__resolveOut = [];
      window.__resolveIn = [];
      window.__resolvedCounts = [];
      window.__readyParts = [];
      const NativeWorker = window.Worker;
      window.Worker = class extends NativeWorker {
        constructor(...args) {
          super(...args);
          this.addEventListener("message", e => {
            if (e.data?.type === "resolved") {
              window.__resolveIn.push(e.data.request);
              window.__resolvedCounts.push({request:e.data.request, count:e.data.rows.length});
            }
            if (e.data?.type === "ready") window.__readyParts.push(e.data.part);
          });
        }
        postMessage(data,...rest) {
          if (data?.type === "resolve") window.__resolveOut.push({request:data.request, ids:data.ids});
          return super.postMessage(data,...rest);
        }
      };
    });
    const cfg = JSON.parse(readFileSync("dist/index.html","utf8")
      .match(/<script id="config" type="application\/json">([\s\S]*?)<\/script>/)[1]);
    const idsOf = url => JSON.parse(readFileSync("dist" + url.slice(1),"utf8")).id;
    const headIds = new Set(idsOf(cfg.urls.top)), restIds = new Set(idsOf(cfg.urls.rest));
    const tailId = idsOf(cfg.urls["top-tail"]).find(id => !headIds.has(id) && !restIds.has(id));
    assert.ok(tailId);

    let restRequests = 0, tailRequests = 0;
    page.on("request",req => {
      if (req.url().includes("/data/rest.")) restRequests++;
      if (req.url().includes("/data/top-tail.")) tailRequests++;
    });
    let holdTail = true, heldTail = null, tailStartedResolve;
    const tailStarted = new Promise(r => { tailStartedResolve = r; });
    intercept = (url,res) => {
      if (!url.includes("/top-tail.") || !holdTail) return false;
      heldTail = {req:res.req, res};
      tailStartedResolve();
      return true;
    };
    await page.goto(base,{waitUntil:"domcontentloaded"});
    await tailStarted;
    await page.waitForFunction(() => window.__readyParts.includes("top") &&
      document.documentElement.dataset.index === "top-head");
    assert.equal(restRequests,0,"saveData 下 top 就绪后不应预取 rest");

    const reqId = await page.evaluate(id => {
      document.getElementById("results").inert = false;
      const wrap = document.createElement("div");
      wrap.dataset.id = String(id);
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.open = "";
      wrap.append(button);
      document.body.append(wrap);
      const before = window.__resolveOut.length;
      button.click();
      wrap.remove();
      const calls = window.__resolveOut.slice(before).filter(m => m.ids?.includes(id));
      return calls[calls.length - 1]?.request;
    },tailId);
    assert.ok(reqId != null,"应发出一次 ID 解析请求");
    await page.waitForFunction(request => window.__resolveIn.includes(request),reqId);
    // Allow any (unwanted) rest XHR started by more() to reach page.on("request").
    await page.evaluate(() => new Promise(r => setTimeout(r,300)));
    assert.equal(restRequests,0,"头段解析 tail ID 不应提前下载 rest");

    holdTail = false;
    const held = heldTail;
    heldTail = null;
    if (held && !held.res.writableEnded && !held.res.destroyed) serve(held.req,held.res);
    await page.waitForSelector('html[data-index=top] #results[aria-busy=false]',{state:"attached"});
    await page.waitForFunction(request => {
      const found = [...window.__resolvedCounts].reverse().find(r => r.request === request);
      return found && found.count === 1;
    },reqId);
    assert.equal(restRequests,0,"tail 到齐后 ID 已解析完成，整个过程都不需要 rest");
    assert.equal(tailRequests,1,"top-tail 不应被重复下载");
    assert.match((await page.innerText("#count")).trim(),/^共\s/);
  });
  await check("持续传输超过 20 秒仍获得全库结果",async page => {
    page.setDefaultTimeout(40000);
    const completed = [];
    intercept = (url,res) => {
      if (!/\/(credits|rest)\..*\.json$/.test(url)) return false;
      const bytes = brotliCompressSync(readFileSync("dist"+url),{params:{[constants.BROTLI_PARAM_QUALITY]:4}});
      res.writeHead(200,{"Content-Type":"application/json","Content-Encoding":"br"});
      let n = 0;
      const timer = setInterval(() => {
        res.write(bytes.subarray(Math.floor(n*bytes.length/23),Math.floor((n+1)*bytes.length/23)));
        if (++n === 23) {
          completed.push(url);
          clearInterval(timer);
          res.end();
        }
      },1000);
      res.on("close",()=>clearInterval(timer));
      return true;
    };
    await page.goto(base+"#q=pub:FFG",{waitUntil:"domcontentloaded"});
    await page.waitForSelector('html[data-index=full][data-credits=ready] #results[aria-busy=false] .record');
    assert.equal(completed.length,2);
    assert.equal(await page.innerText("#count b"),"2,007");
  });
} finally {
  await browser.close();
  server.closeAllConnections();
  server.close();
}
