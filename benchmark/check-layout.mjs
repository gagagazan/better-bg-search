import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {serve} from "../web/serve.mjs";
import {uiBrowser} from "./ui-browser.mjs";

const browser = await uiBrowser({scrollbars:true});
const server = await serve("dist");
const base = "http://127.0.0.1:" + server.address().port + "/";
const issues = [];
const settle = () => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));

// Test a scrollbar that takes up space even on Macs with overlay scrollbars.
// Measuring clientWidth alone misses a background that moves inside the gutter.
async function geometry(page) {
  await page.evaluate(settle);
  return page.evaluate(() => {
    const rects = {scroll:[scrollX,scrollY]};
    for (const selector of ["#home","#help","#search","#count","#results",".record",".record .titles",".record .quick","#reader"]) {
      const node = document.querySelector(selector);
      if (!node) continue;
      const r = node.getBoundingClientRect();
      rects[selector] = [r.x,r.y,r.width];
    }
    return rects;
  });
}

async function dialogs(page, name) {
  for (const [trigger,dialog] of [["#help","#guide"],["#random","#draw"],["#count","#coverage"]]) {
    const before = await geometry(page);
    const compare = async stage => {
      const after = await geometry(page);
      for (const [key,rect] of Object.entries(before)) {
        if (rect.some((v,i) => Math.abs(after[key][i] - v) > .5)) {
          issues.push([name,trigger,stage,key,rect,after[key]]);
          break;
        }
      }
    };
    await page.click(trigger);
    await page.waitForSelector(dialog + "[open]");
    await compare("open");
    if (dialog === "#draw") {
      const another = page.locator("#draw .draw-another");
      const old = await another.boundingBox();
      await page.click("#draw .draw-details");
      await page.waitForSelector("#detail[open] #reroll");
      await compare("open detail");
      const first = await page.getAttribute("#reroll", "data-previous");
      await page.click("#reroll");
      await page.waitForSelector("#draw[open][data-phase=result]");
      const next = await another.boundingBox();
      assert.ok(Math.abs(old.x-next.x)<=1 && Math.abs(old.y-next.y)<=1, name+" 重新抽取不应移动按钮");
      await compare("redraw");
      await page.click("#draw .draw-details");
      assert.notEqual(await page.getAttribute("#reroll","data-previous"),first);
      await page.keyboard.press("Escape");
      await page.waitForSelector("#detail[open]",{state:"detached"});
      await compare("close detail");
      continue;
    }
    if (dialog === "#coverage") {
      await page.evaluate(settle);
      const close = page.locator("#coverage .close"), before = await close.boundingBox();
      await page.click("#privacy-tab");
      assert.deepEqual(await close.boundingBox(),before,"切换隐私页时关闭按钮应留在原位");
      await compare("privacy");
    }
    await page.keyboard.press("Escape");
    await page.waitForSelector(dialog + "[open]", {state:"detached"});
    await compare("close");
  }
}

async function controls(page, name) {
  await page.evaluate(settle);
  const problems = await page.evaluate(() => {
    const errors = new Set();
    const top = Math.max(document.getElementById("site").getBoundingClientRect().bottom,
      document.getElementById("picking")?.getBoundingClientRect().bottom || 0);
    for (const button of document.querySelectorAll(".record .quick,.record .assign")) {
      const card = button.closest(".record").getBoundingClientRect();
      if (card.top >= innerHeight || card.bottom <= top) continue;
      const r = button.getBoundingClientRect();
      if (r.width < 32 || r.height < 32) errors.add("small");
      for (const side of ["top","left","bottom","right"]) {
        const clipped = (r[side] - card[side]) * (side === "top" || side === "left" ? -1 : 1);
        if (clipped > .5) errors.add(side + " " + clipped.toFixed(1));
      }
      // The DOM can report the full size while paint containment clips the hit box.
      for (const x of [r.left + 2,r.right - 2]) for (const y of [r.top + 2,r.bottom - 2]) {
        if (y < top || y >= innerHeight) continue;
        const hit = document.elementFromPoint(x,y);
        if (hit?.closest("button") !== button) errors.add("hit " + (hit?.id || hit?.className || hit?.tagName));
      }
    }
    return [...errors];
  });
  if (problems.length) issues.push([name,...problems]);
}

// Jump straight to the footer after a search. Estimated heights on invisible
// cards must not move the button between scrolling it into view and tapping.
async function footer(page, name) {
  for (const q of ["rp2 60m !x", ""]) {
    await page.fill("#query",q);
    await page.waitForSelector("#results[aria-busy=false]");
    await page.tap("#scope");
    await page.waitForSelector('#coverage[open] #privacy:not([hidden]) a[href$="LICENSE.txt"]',
      {timeout:1500}).catch(() => issues.push([name,"footer",q]));
    await page.keyboard.press("Escape");
    await page.evaluate(() => window.scrollTo(0,0));
  }
}

async function layout(width,classic) {
  const page = await browser.newPage({viewport:{width,height:900},reducedMotion:"reduce",
    isMobile:width < 800,hasTouch:width < 800});
  page.setDefaultTimeout(6000);
  await page.route("**/*",route => new URL(route.request().url()).origin === new URL(base).origin ? route.continue() : route.abort());
  if (classic) {
    // On WebKit, styling a scrollbar after it has been created takes effect
    // only the next time the scrollbar appears. Install the fixture at parse time.
    const html = await readFile("dist/index.html","utf8");
    const body = html.replace("</head>","<style>:root::-webkit-scrollbar{width:17px;height:17px}</style></head>");
    await page.route(base,route => route.fulfill({contentType:"text/html; charset=utf-8",body}));
  }
  page.on("pageerror",err => console.error(err.message));
  await page.addInitScript(() => localStorage.setItem("bg-shelf-motion","off"));
  await page.goto(base);
  await page.waitForSelector("html[data-index=full] #results[aria-busy=false]", {state:"attached"});
  // Close immediately after asking for another game, before the worker replies.
  await page.click("#random");
  await page.click("#draw .draw-details");
  await page.waitForSelector("#detail[open] #reroll");
  await page.evaluate(() => {
    document.querySelector("#reroll").click();
    document.querySelector("#detail").close();
  });
  await page.waitForSelector("#results[aria-busy=false]",{state:"attached"});
  assert.equal(await page.isVisible("#detail"),false,"关闭后不应因随机结果返回再次打开详情");
  assert.equal(await page.isVisible("#draw"),false,"关闭后不应因随机结果返回再次打开书架");
  const initial = await page.getAttribute("#results","data-sequence");
  for (const mark of ["?","？"]) {
    await page.fill("#query",mark);
    await page.waitForSelector("#guide[open] #examples");
    await page.click("#guide .close");
    assert.equal(await page.inputValue("#query"),"");
    assert.equal(await page.getAttribute("#results","data-sequence"),initial);
    assert.ok(await page.evaluate(()=>document.activeElement.id==="query"));
  }
  await page.locator(".record .quick").first().click();
  await page.click('[data-create="tier"]');
  await page.fill("#board-name","周末");
  await page.click("#manage [type=submit]");
  await page.waitForSelector(".record .quick.saved");
  // Exercise restored bookmarks without a transient undo toast over the last row.
  await page.reload();
  await page.waitForSelector("html[data-index=full] .record .quick.saved");
  const gutter = await page.evaluate(() => innerWidth-document.documentElement.clientWidth);
  if (classic) assert.ok(gutter > 0,"测试滚动条未占宽");
  for (const theme of "ABCDE") {
    await page.click("#picker");
    await page.click('[data-pick="'+theme+'"]');
    const key = theme+" "+width;
    assert.equal(await page.isVisible(".utilities .repo-link"),width>960,key);
    assert.equal(await page.isVisible("footer .repo-link"),width<=960,key);
    assert.ok(await page.isVisible(".site-credit a"),key);
    await controls(page,key);
    await page.evaluate(() => window.scrollTo(0,215));
    await dialogs(page,key);
    await page.evaluate(() => window.scrollTo(0,0));
    await page.click("#mine");
    await page.waitForSelector("#library .shelf-nav");
    if (width <= 960) await page.click('#library [data-action="pick"]');
    await controls(page,key+" edit");
    if (width <= 960) await page.click("#picking button");
    await page.click('#library [data-action="close"]');
    await page.waitForSelector("#library", {state:"hidden"});
    if (width < 800) await footer(page,key);
  }
  console.log(width,"px · gutter",gutter,"px",JSON.stringify(issues.filter(row => row[0].includes(String(width)))));
  await page.close();
}

try {
  await layout(1440,true);
  await layout(390,false);
  assert.deepEqual(issues,[]);
  console.log("五套主题的弹窗、滚动位置、页脚、书签和编辑按钮点击检查通过");
} finally {
  await browser.close();
  server.close();
}
