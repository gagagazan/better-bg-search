// Exercise the same selection before/after a dictionary response, in a real
// browser. The fixture is the complete local catalog, not the small demo.
import assert from "node:assert/strict";
import {createServer} from "node:http";
import {staticHandler} from "../web/serve.mjs";
import {uiBrowser} from "./ui-browser.mjs";

const serve = await staticHandler("dist");
let hold, tail;
const server = createServer((req,res) => {
  if (hold && /\/credits\..*json$/.test(req.url)) tail = res;
  else serve(req,res);
});
await new Promise(resolve => server.listen(0,"127.0.0.1",resolve));
const base = "http://127.0.0.1:"+server.address().port+"/";
const browser = await uiBrowser();
const failures = [];
const ready = "html[data-index=full] #results[aria-busy=false]";
const count = (page,n) => page.waitForFunction(n => document.querySelector("#count b")?.textContent === n,n);
const open = page => page.click('.record[data-id="224517"] h2 [data-open]');
async function publisher(page,name,button) {
  const item = page.locator('#detail [data-credit^="pub:"]').filter({hasText:name}).first();
  await item.waitFor({state:"attached"});
  if (!await item.isVisible()) await item.locator("xpath=ancestor::details/summary").click();
  await item.click({button});
}
function release() {
  hold = false;
  assert.ok(tail);
  serve(tail.req,tail);
  tail = null;
}
async function check(title,run) {
  const page = await browser.newPage({viewport:{width:390,height:844},hasTouch:true});
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on("pageerror",e => errors.push(e.message));
  await page.route(url => /^https?:$/.test(url.protocol) && !url.href.startsWith(base),r => r.abort());
  try {
    await page.goto(base);
    await page.waitForSelector(ready+" .record");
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
      release();
      await page.waitForSelector('html[data-credits=ready] #results[aria-busy=false] .record');
      assert.equal(await page.evaluate(() => history.state?.bbgsDetail),224517);
      assert.equal(await page.inputValue("#query"),"pub:Roxley");
    }
    await publisher(page,/^Arclight Games$/,"left");
    if (!early) release();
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
    release();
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
