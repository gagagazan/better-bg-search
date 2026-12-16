import assert from "node:assert/strict";
import test from "node:test";
import {uiBrowser} from "./ui-browser.mjs";
import {serve} from "../web/serve.mjs";

// Use a fresh browser profile and only local assets.
async function openSite(t,options={}) {
  const server=await serve("dist");
  t.after(()=>server.close());
  const host="http://127.0.0.1:"+server.address().port+"/";
  const browser=await uiBrowser();
  t.after(()=>browser.close());
  const page=await browser.newPage(options);
  const issues=[];
  page.on("pageerror",e=>issues.push(e.message));
  t.after(()=>assert.deepEqual(issues,[]));
  page.setDefaultTimeout(5000);
  await page.route("**/*",r=>{
    const url=r.request().url();
    if(url.startsWith(host) || /^(blob|data):/.test(url))return r.continue();
    return r.fulfill({contentType:"image/webp",body:""});
  });
  return {page,host};
}

test("only the shelf switch controls automatic motion, across reloads and OS changes",async t=>{
  const {page,host}=await openSite(t,{reducedMotion:"reduce"});
  const phase=name=>page.waitForSelector('#draw[open][data-phase="'+name+'"]');
  const click=name=>page.getByRole("button",{name,exact:true}).click();
  const title=()=>page.locator("#draw-title").textContent();
  const caption=()=>page.locator(".draw-actions").evaluate(el=>getComputedStyle(el).animationName);
  const draw=async()=>{await page.click("#random")};
  await page.goto(host+"#q=r%3C%3D2");
  await draw();
  await phase("playing");
  await page.getByRole("button",{name:"关闭动画"}).waitFor();
  await phase("result");
  assert.equal(await caption(),"box-intro");
  const first=await title();
  await click("放回书架");
  await phase("returning");
  await phase("browse");
  await page.locator('.draw-spine[data-slot="1"]').click();
  await phase("taking");
  await phase("result");
  assert.notEqual(await title(),first);
  assert(await page.evaluate(()=>matchMedia("(prefers-reduced-motion: reduce)").matches));

  await click("关闭动画");
  await page.emulateMedia({reducedMotion:"no-preference"});
  await page.reload();
  await draw();
  await page.waitForSelector("#draw[open][data-still][data-phase=result]");
  assert.equal(await caption(),"none");
  const still=await title();
  await click("重播");
  await phase("playing");
  await click("跳过动画");
  await phase("result");
  assert.equal(await title(),still);
  await click("开启动画");
  await phase("playing");
  await page.emulateMedia({reducedMotion:"reduce"});
  await phase("result");
  assert.equal(await title(),still);
  assert.equal(await caption(),"box-intro");
  await page.reload();
  await draw();
  await phase("playing");
  await click("关闭动画");
  await page.waitForSelector("#draw[open][data-still][data-phase=result]");
});

test("the first filtered draw hint uses eligible counts without loading the shelf",async t=>{
  const {page,host}=await openSite(t,{viewport:{width:990,height:850}});
  const resources=[];
  page.on("request",r=>{if(/\/draw[.-].*js$/.test(r.url())) resources.push(r.url())});
  const random=page.locator("#random");
  const hint=page.locator("#random[data-draw-hint]");
  const query=page.locator("#query");
  await page.goto(host);
  await page.waitForSelector("html[data-index=full] #random:enabled");
  assert.match(await random.getAttribute("aria-description"),/先筛选/);
  const bounds=await random.boundingBox();
  await query.fill("r<=13");
  await query.press("Enter");
  await hint.waitFor();
  assert.equal(await random.getAttribute("aria-description"),"从这 13 款里抽一盒");
  assert.deepEqual(await random.boundingBox(),bounds);
  assert.equal(await page.locator(".minutes").nth(2).innerText(),"60 分钟");
  await query.fill("r<=2");
  await hint.waitFor({state:"detached"});
  await page.waitForSelector('#random[aria-description="从这 2 款里抽一盒"]');
  await page.reload();
  await page.waitForSelector("#random:enabled");
  await page.waitForTimeout(1300);
  assert.equal(await hint.count(),0);
  await query.fill("r<=2|r=10001");
  await page.waitForSelector('#random[aria-description="从有详情的 2 款里抽一盒"]');
  assert.deepEqual(resources,[]);
  await page.click("#random");
  await page.waitForSelector("#draw[open]");
  assert.ok(resources.some(url=>url.endsWith("/draw.js")));
  assert.equal(await page.textContent(".draw-count"),"从 2 款里抽一盒");
  await page.click(".draw-skip");
  await page.waitForSelector("#draw[data-phase=result]");
  assert.ok(await page.isVisible(".draw-box"));
  await page.evaluate(()=>{
    document.querySelector(".draw-another").click();
    document.querySelector(".draw-close").click();
  });
  await page.waitForSelector("#results[aria-busy=false]");
  assert.equal(await page.locator("dialog[open]").count(),0);
});

test("a missing animation module still shows the selected game",async t=>{
  const {page,host}=await openSite(t);
  await page.route("**/draw.js",route=>route.abort());
  await page.goto(host+"#q=r%3D1");
  await page.click("#random");
  await page.waitForSelector("#detail[open]");
  assert.equal(await page.locator("#reroll").count(),0);
  assert.match(await page.textContent("#item"),new RegExp("#"+await page.getAttribute(".record","data-id")));
});
