// Exercise the same selection before/after a dictionary response, in a real
// browser. The fixture is the complete local catalog, not the small demo.
import assert from "node:assert/strict";
import {once} from "node:events";
import {createServer} from "node:http";
import {staticHandler} from "../web/serve.mjs";
import {uiBrowser} from "./ui-browser.mjs";

const serve = await staticHandler("dist");
let hold, tail;
const server = createServer((req,res) => {
  if (hold && /\/credits\..*json$/.test(req.url)) {
    tail = res;
    server.emit("held");
  } else serve(req,res);
});
await new Promise(resolve => server.listen(0,"127.0.0.1",resolve));
const base = "http://127.0.0.1:"+server.address().port+"/";
const browser = await uiBrowser();
const failures = [];
const ready = "html[data-index=full] #results[aria-busy=false]";
const count = (page,n) => page.waitForFunction(n => document.querySelector("#count b")?.textContent === n,n);
const open = page => page.click('.record[data-id="224517"] h2 [data-open]');
async function publisher(page,name,button,root = "#detail") {
  const item = page.locator(root+' [data-credit^="pub:"]').filter({hasText:name}).first();
  await item.waitFor({state:"attached"});
  if (!await item.isVisible()) await item.locator("xpath=ancestor::details/summary").click();
  await item.click({button});
}
async function release() {
  // The loading hint can paint before the request reaches this server.
  if (!tail) await once(server,"held",{signal:AbortSignal.timeout(5000)});
  hold = false;
  serve(tail.req,tail);
  tail = null;
}
async function limitHistory(page) {
  await page.evaluate(() => {
    for (const method of ["replaceState","pushState"]) {
      const original = history[method].bind(history);
      history[method] = (...args) => {
        if (!window.restoreHistory) throw new DOMException("限流","SecurityError");
        return original(...args);
      };
    }
  });
}
async function check(title,run,{width=390,path="",cold=false} = {}) {
  const page = await browser.newPage({viewport:{width,height:844},hasTouch:width < 500});
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on("pageerror",e => errors.push(e.message));
  await page.route(url => /^https?:$/.test(url.protocol) && !url.href.startsWith(base),r => r.abort());
  try {
    if (cold) hold = true;
    await page.goto(base+path);
    if (!cold && !path.startsWith("#s=")) await page.waitForSelector(ready+" .record");
    await run(page);
    assert.deepEqual(errors,[]);
    console.log(title,"通过");
  } catch (error) {
    failures.push(title);
    console.error(title,error.message.slice(0,400),errors);
  } finally {
    hold = false;
    tail?.destroy();
    tail = null;
    await page.close();
  }
}
try {
  for (const width of [390,1366]) await check("限流时进入分享仍保留未写入检索，"+width+"px",async page => {
    await page.fill("#query","rp2");
    await page.waitForFunction(() => location.hash === "#q=rp2");
    await limitHistory(page);
    await page.fill("#query","rp2 60m !x");
    await count(page,"20,336");
    const hash = "#s=kmAQaFQrZwAAJE4pWSAAPNiy30ADBW3z3CkkngAcAAIKUHwS";
    await page.evaluate(hash => location.hash = hash,hash);
    const card = '#library [data-game="224517"]:not([data-resolving])';
    await page.waitForSelector(card);
    assert.equal(await page.inputValue("#query"),"rp2 60m !x");
    await page.click(card);
    await publisher(page,/^Roxley$/,"left");
    await count(page,"83");
    await page.goBack();
    await count(page,"20,336");
    assert.equal(await page.inputValue("#query"),"rp2 60m !x");
    await page.evaluate(() => window.restoreHistory = true);
    await page.waitForFunction(() => new URLSearchParams(location.hash.slice(1)).get("q") === "rp2 60m !x");
  },{width});
  await check("无编号来源在限流时进入分享仍保留检索",async page => {
    await limitHistory(page);
    await page.fill("#query","rp2 60m !x");
    await count(page,"20,336");
    assert.equal(await page.evaluate(() => location.hash),"#q=Brass");
    await page.evaluate(() => location.hash = "#s=kmAQaFQrZwAAJE4pWSAAPNiy30ADBW3z3CkkngAcAAIKUHwS");
    await page.waitForSelector('#library [data-game="224517"]:not([data-resolving])');
    assert.equal(await page.inputValue("#query"),"rp2 60m !x");
    await page.evaluate(() => window.restoreHistory = true);
    await page.click("#library [data-action=close]");
    await page.waitForFunction(() => new URLSearchParams(location.hash.slice(1)).get("q") === "rp2 60m !x");
    await count(page,"20,336");
    await page.goBack();
    await count(page,"25");
  },{path:"#q=Brass"});
  await check("分享首次选择可撤销到底检索",async page => {
    await page.fill("#query","rp2");
    await page.waitForFunction(() => location.hash === "#q=rp2");
    await limitHistory(page);
    await page.fill("#query","rp2 60m !x");
    await count(page,"20,336");
    await page.evaluate(() => location.hash = "#s=kmAQaFQrZwAAJE4pWSAAPNiy30ADBW3z3CkkngAcAAIKUHwS");
    const card = '#library [data-game="224517"]:not([data-resolving])';
    await page.waitForSelector(card);
    await page.click(card);
    await publisher(page,/^Roxley$/,"left");
    await count(page,"83");
    await page.locator("#query").focus();
    await page.keyboard.press("Control+z");
    await count(page,"20,336");
    assert.equal(await page.inputValue("#query"),"rp2 60m !x");
    await page.evaluate(() => window.restoreHistory = true);
  });
  await check("普通后退目标不继承其他条目的未写入检索",async page => {
    await page.evaluate(() => location.hash = "#q=rp");
    await page.waitForFunction(() => document.querySelector("#query").value === "rp");
    await page.fill("#query","rp2");
    await page.waitForFunction(() => location.hash === "#q=rp2");
    await limitHistory(page);
    await page.fill("#query","rp2 60m !x");
    await count(page,"20,336");
    await page.goBack();
    await count(page,"25");
    assert.equal(await page.inputValue("#query"),"Brass");
    await page.evaluate(() => window.restoreHistory = true);
    await page.waitForTimeout(1500);
    assert.equal(await page.evaluate(() => location.hash),"#q=Brass");
    assert.equal(await page.inputValue("#query"),"Brass");
  },{path:"#q=Brass"});
  await check("离开检索后，新分享不继承旧 deferred",async page => {
    await page.evaluate(() => location.hash = "#q=rp");
    await page.waitForFunction(() => document.querySelector("#query").value === "rp");
    await page.fill("#query","rp2");
    await page.waitForFunction(() => location.hash === "#q=rp2");
    await page.evaluate(() => {
      const input = document.querySelector("#query");
      const inputs = [...Array.from({length:12},(_,i) => "rp2"+" ".repeat(i)),"rp2 60m !x"];
      for (const q of inputs) {
        input.value = q;
        input.dispatchEvent(new InputEvent("input",{bubbles:true}));
      }
    });
    await count(page,"20,336");
    await page.goBack();
    await count(page,"25");
    await page.waitForTimeout(1250);
    await page.evaluate(() => location.hash = "#s=kmAQaFQrZwAAJE4pWSAAPNiy30ADBW3z3CkkngAcAAIKUHwS");
    await page.waitForSelector('#library [data-game="224517"]:not([data-resolving])');
    await page.click("#library [data-action=close]");
    await page.waitForSelector("#library[hidden]",{state:"attached"});
    await count(page,"184,281");
    assert.equal(await page.inputValue("#query"),"");
  },{path:"#q=Brass"});
  for (const [version,hash] of [
    ["v1","#s=UgAJ5pen5riF5Y2VAAIFbfPcKdITG1o"],
    ["v2","#s=kmAQaFQrZwAAJE4pWSAAPNiy30ADBW3z3CkkngAcAAIKUHwS"]
  ]) await check("持续限流时，"+version+" 分享连续选择保留全部条件",async page => {
    const card = '#library [data-game="224517"]:not([data-resolving])';
    await page.waitForSelector(card);
    await page.click(card);
    await limitHistory(page);
    await publisher(page,/^Roxley$/,"left");
    await count(page,"83");
    await open(page);
    await publisher(page,/^Arclight Games$/,"left");
    await page.waitForSelector(ready+" .record");
    assert.equal(await page.inputValue("#query"),'pub:"Roxley" pub:"Arclight Games"');
    assert.equal(await page.innerText("#count b"),"3");
    await page.evaluate(() => window.restoreHistory = true);
    await page.waitForFunction(() => {
      const q = new URLSearchParams(location.hash.slice(1)).get("q");
      return q === 'pub:"Roxley" pub:"Arclight Games"';
    });
    await page.goBack();
    await page.waitForSelector(card);
  },{path:hash});
  for (const [version,hash] of [
    ["v1","#s=UgAJ5pen5riF5Y2VAAIFbfPcKdITG1o"],
    ["v2","#s=kmAQaFQrZwAAJE4pWSAAPNiy30ADBW3z3CkkngAcAAIKUHwS"]
  ]) await check("历史写入失败仍可关闭 "+version+" 分享",async page => {
    await page.waitForSelector('#library [data-game="224517"]:not([data-resolving])');
    await limitHistory(page);
    await page.click("#library [data-action=close]");
    await page.waitForSelector("#library[hidden]",{state:"attached"});
    assert.equal(await page.evaluate(() => document.querySelector("#site").inert),false);
    await page.evaluate(() => window.restoreHistory = true);
    await page.waitForFunction(() => location.hash === "");
    await open(page);
    await page.waitForSelector("#detail[open]");
  },{path:hash});
  await check("超过退避窗口后地址栏仍自动恢复",async page => {
    const card = '#library [data-game="224517"]:not([data-resolving])';
    await page.waitForSelector(card);
    await page.click(card);
    await limitHistory(page);
    await publisher(page,/^Roxley$/,"left");
    await count(page,"83");
    await page.waitForTimeout(16300);
    await page.evaluate(() => window.restoreHistory = true);
    await page.waitForFunction(() => new URLSearchParams(location.hash.slice(1)).get("q") === 'pub:"Roxley"',null,{timeout:4000});
  },{path:"#s=UgAJ5pen5riF5Y2VAAIFbfPcKdITG1o"});
  await check("详情署名初次加载和重试都有反馈",async page => {
    let requests = 0, allowFirst, allowSecond;
    const first = new Promise(resolve => allowFirst = resolve);
    const second = new Promise(resolve => allowSecond = resolve);
    await page.route(url => url.origin === new URL(base).origin && /\/people-/.test(url.pathname),async route => {
      const attempt = ++requests;
      if (attempt === 1) {
        await first;
        return route.fulfill({status:503});
      }
      if (attempt === 2) await second;
      return route.continue();
    });
    await page.fill("#query","id:266192");
    await count(page,"1");
    await page.click('.record[data-id="266192"] h2 [data-open]');
    await page.waitForFunction(() => document.querySelector("#detail .bylines")?.innerText.includes("正在读取署名"),null,{timeout:2500});
    allowFirst();
    const retryButton = page.locator("#detail .bylines button");
    await retryButton.waitFor();
    assert.match(await retryButton.textContent(),/加载失败/);
    await retryButton.click();
    await page.waitForFunction(() => {
      const text = document.querySelector("#detail .bylines")?.innerText || "";
      return text.includes("正在重新加载") && !document.querySelector("#detail .bylines button");
    });
    allowSecond();
    await page.waitForSelector('#detail [data-credit]');
    assert.equal(requests,2);
  },{path:"#q=id%3A266192"});
  for (const blockedOpen of [false,true]) await check("分享详情历史限流后仍能返回原清单"+(blockedOpen?"，未写入详情":""),async page => {
    const hash = "#s=UgAJ5pen5riF5Y2VAAIFbfPcKdITG1o";
    await page.evaluate(hash => location.hash = hash,hash);
    const card = '#library [data-game="224517"]:not([data-resolving])';
    await page.waitForSelector(card);
    if (blockedOpen) await page.evaluate(() => {
      const original = history.replaceState;
      history.replaceState = () => {
        history.replaceState = original;
        throw new DOMException("限流","SecurityError");
      };
    });
    await page.click(card);
    await page.waitForSelector("#detail[open]");
    assert.equal(await page.evaluate(() => !!history.state?.bbgsDetail),!blockedOpen);
    await page.evaluate(() => {
      const method = history.state?.bbgsDetail ? "replaceState" : "pushState";
      const original = history[method];
      history[method] = () => {
        history[method] = original;
        throw new DOMException("限流","SecurityError");
      };
    });
    await publisher(page,/^Roxley$/,"left");
    await count(page,"83");
    await page.waitForFunction(() => new URLSearchParams(location.hash.slice(1)).get("q") === 'pub:"Roxley"');
    await page.goBack();
    await page.waitForFunction(hash => location.hash === hash,hash,{timeout:3000});
    await page.waitForSelector(card);
  });
  for (const slow of [false,true]) await check("详情选中时历史写入被限流"+(slow?"，等待后段":"一次"),async page => {
    hold = slow;
    await page.fill("#query","pub:Roxley");
    await page.press("#query","Enter");
    await count(page,slow ? "31" : "83");
    await open(page);
    await page.evaluate(slow => {
      document.querySelector("#detail").addEventListener("close",() => window.didClose = true,{once:true});
      const original = history.replaceState;
      window.restoreHistory = () => history.replaceState = original;
      history.replaceState = () => {
        if (!slow) window.restoreHistory();
        throw new DOMException("限流","SecurityError");
      };
    },slow);
    await publisher(page,/^Roxley$/,"right");
    // Wait for the asynchronous close handler before allowing the dictionary through.
    await page.waitForFunction(() => window.didClose);
    if (slow) {
      await page.waitForSelector("#notice:not([hidden])");
      await release();
    }
    await page.waitForFunction(() => document.querySelector("#count b")?.textContent === "162,826",null,{timeout:4000});
    await page.evaluate(() => window.restoreHistory());
    await page.waitForFunction(() => !history.state?.bbgsDetail &&
      new URLSearchParams(location.hash.slice(1)).get("q") === '!pub:"Roxley"',null,{timeout:4000});
    assert.equal(await page.inputValue("#query"),'!pub:"Roxley"');
    assert.equal(await page.innerText("#count b"),"162,826");
  });
  for (const keyboard of [false,true]) await check("宽屏 D 确认期间改选"+(keyboard?"键盘":"鼠标"),async page => {
    hold = true;
    await page.fill("#query","pub:Roxley");
    await page.press("#query","Enter");
    await count(page,"31");
    await open(page);
    const seq = await page.getAttribute("#results","data-sequence");
    await publisher(page,/^Roxley$/,"right","#reader");
    await page.waitForSelector("#notice:not([hidden])");
    if (keyboard) await page.keyboard.press("ArrowDown");
    else await page.click('.record[data-id="28720"] h2 [data-open]');
    await page.waitForFunction(seq => document.querySelector("#results").dataset.sequence !== seq,seq);
    const selected = () => page.getAttribute("#reader .leaf","data-id");
    assert.equal(await selected(),"28720");
    await release();
    await count(page,"83");
    assert.equal(await selected(),"28720");
    assert.equal(await page.inputValue("#query"),"pub:Roxley");
  },{width:1320,path:"?variant=D"});
  await check("空署名不沿用旧筛选标签",async page => {
    await page.fill("#query","rp2 60m !x");
    await count(page,"20,336");
    await page.waitForSelector("#applied button");
    hold = true;
    await page.fill("#query","pub:");
    await page.waitForSelector("#notice:not([hidden])");
    assert.equal(await page.locator("#applied button,#filters [data-active]").count(),0);
    await release();
    await page.waitForSelector("html[data-credits=ready]",{state:"attached"});
    assert.ok(await page.isHidden("#applied"));
    assert.ok(await page.isVisible("#results:not([inert]) .record:first-child"));
  });
  await check("带空出版社字段的直达链接不展示首页卡片",async page => {
    await page.waitForSelector("#notice:not([hidden])");
    assert.equal(await page.locator("#results .record").count(),0);
    await release();
    await page.waitForSelector("html[data-credits=ready]",{state:"attached"});
    assert.equal(await page.locator("#results .record").count(),0);
    await page.fill("#query","id:266192 pub:Stonemaier Games");
    await count(page,"1");
  },{path:"#q=id%3A266192+pub%3A",cold:true});
  await check("同一设计师的不同署名按编号补全、计数和排除",async page => {
    await page.fill("#query","id:486216");
    await count(page,"1");
    await page.click(".record h2 [data-open]");
    const person = '#detail [data-credit-id="61698"]';
    await page.waitForSelector(person);
    assert.equal(await page.getAttribute(person,"data-credit"),"d:#61698");
    await page.click("#detail .close");
    await page.waitForFunction(() => !history.state?.bbgsDetail);
    await page.fill("#query","d:Wolfgang Beyer");
    const choices = page.locator("#suggestions button").filter({hasText:"Wolfgang Beyer"});
    await choices.first().waitFor();
    assert.equal(await choices.count(),2);
    const choice = choices.filter({hasText:"#61698"});
    assert.match(await choice.textContent(),/2 款/);
    await choice.click();
    await count(page,"2");
    assert.equal(await page.inputValue("#query"),"d:#61698");
    await page.click('.record[data-id="486216"] h2 [data-open]');
    await page.click(person,{button:"right"});
    await count(page,"127,389");
    assert.equal(await page.inputValue("#query"),"!d:#61698");
  });
  for (const early of [true,false]) await check("重开详情，后段在改选"+(early?"前":"后")+"返回",async page => {
    hold = true;
    await page.fill("#query","pub:Roxley");
    await page.press("#query","Enter");
    await count(page,"31");
    await open(page);
    await publisher(page,/^Roxley$/,"right");
    await page.waitForSelector("#notice:not([hidden])");
    await open(page);
    await page.waitForSelector("#detail[open]");
    if (early) {
      await release();
      await page.waitForSelector('html[data-credits=ready] #results[aria-busy=false] .record');
      assert.equal(await page.evaluate(() => history.state?.bbgsDetail),224517);
      assert.equal(await page.inputValue("#query"),"pub:Roxley");
    }
    await publisher(page,/^Arclight Games$/,"left");
    if (!early) await release();
    await page.waitForSelector('html[data-credits=ready] #results[aria-busy=false] .record');
    assert.equal(await page.inputValue("#query"),'pub:Roxley pub:"Arclight Games"');
    assert.equal(await page.innerText("#count b"),"3");
  });
  await check("慢网下空字段保留上次结果并提示加载",async page => {
    hold = true;
    await page.fill("#query","pub:Roxley");
    await count(page,"31");
    await page.fill("#query","pub:Roxley pub:");
    await page.waitForFunction(() => !document.querySelector("#count b"));
    assert.ok(await page.isVisible("#notice"));
    assert.match(await page.innerText("#notice"),/署名/);
    assert.ok(await page.isDisabled("#random"));
    assert.ok(await page.isHidden(".pager"));
    assert.ok(await page.isVisible('#results:not([inert]) .record[data-id="224517"]'));
    await open(page);
    await publisher(page,/^Roxley$/,"right");
    await release();
    await count(page,"162,826");
  });
  await check("历史限流期间打开详情，关闭后恢复最后检索",async page => {
    await page.fill("#query","rp2");
    await page.waitForFunction(() => location.hash === "#q=rp2");
    await page.evaluate(() => {
      const original = history.replaceState.bind(history);
      history.replaceState = () => { throw new DOMException("限流","SecurityError"); };
      window.restoreHistory = () => { history.replaceState = original; };
    });
    await page.fill("#query","rp2 60m !x");
    await count(page,"20,336");
    await page.locator(".record h2 [data-open]").first().click();
    await page.waitForSelector("#detail[open]");
    await page.evaluate(() => window.restoreHistory());
    await page.click("#detail .close");
    await page.waitForFunction(() => new URLSearchParams(location.hash.slice(1)).get("q") === "rp2 60m !x",null,{timeout:4000});
  });
  for (const [q,fragment,name,expected,n] of [
    ['pub:"Fantasy Flight Games" !FFG',null,"Fantasy Flight Games","!pub:#17","160,902"],
    ['d:"Uwe Rosenberg" !乌老师',null,"Uwe Rosenberg","!d:#10","127,121"],
    ['a:"Ian O\'Toole" !颜欧图',null,"Ian O'Toole","!a:#64844","76,065"],
    ["pub:Fantasy Flight Games rp2","pub:Fan","Fantasy Flight Games",'pub:"Fantasy Flight Games" rp2',"795"],
    ["d:Uwe Rosenberg rp2","d:Uw","Uwe Rosenberg",'d:"Uwe Rosenberg" rp2',"120"],
    ["pub:#14 Productions","pub:#14","#14 Productions",'pub:"#14 Productions"',"2"],
    ["pub:#14 Productions !pub:#14",null,"Ludodélire",'pub:#14 Productions !pub:"Ludodélire"',"2"],
    ["pub:#14 Productions | pub:FFG !pub:#014",null,"Ludodélire",'pub:#14 Productions | pub:FFG !pub:"Ludodélire"',"2,009"]
  ]) await check(q, async page => {
    await page.fill("#query","pub:FFG");
    await page.waitForSelector("html[data-credits=ready]",{state:"attached"});
    await page.fill("#query",q);
    if (fragment) for (let i=q.length;i>fragment.length;i--) await page.press("#query","ArrowLeft");
    await page.locator("#suggestions button").filter({hasText:name}).first().click();
    await page.waitForSelector("#results[aria-busy=false]",{state:"attached"});
    assert.equal(await page.inputValue("#query"),expected);
    assert.equal(await page.innerText("#count b"),n);
  });
} finally {
  await browser.close();
  server.closeAllConnections();
  server.close();
}
assert.deepEqual(failures,[]);
