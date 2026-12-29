import assert from "node:assert/strict";
import {uiBrowser} from "./ui-browser.mjs";
import {serve} from "../web/serve.mjs";

const server = await serve("dist");
const base = "http://127.0.0.1:" + server.address().port + "/";
const browser = await uiBrowser();
try {
  for (const [variant,width] of [["A",1280],["B",320],["C",390],["D",1280],["D",390],["E",1024]]) {
    const page = await browser.newPage({viewport:{width,height:800}});
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    let requests = 0;
    await page.route(url => /^https?:$/.test(url.protocol) && (!url.href.startsWith(base) || /\/relation-\d+\./.test(url.pathname)), route => {
      const url = route.request().url();
      if (!url.startsWith(base)) return route.abort();
      if (/\/relation-\d+\./.test(url) && ++requests === 1) return route.fulfill({status:503});
      return route.continue();
    });
    const pane = variant === "D" && width > 1000;
    const open = async id => {
      await page.goto(base + "?variant=" + variant + "#q=id:" + id);
      await page.waitForSelector('#results[aria-busy="false"][data-sequence]',{state:"attached"});
      const button = page.locator('#results .record[data-id="'+id+'"] h2 [data-open]');
      await button.waitFor();
      if (id === 266192) assert.equal(requests,0);
      if (variant === "A" && id === 266192) await failPush();
      await button.click();
    };
    const failPush = () => page.evaluate(() => {
      history.pushState = () => {
        delete history.pushState;
        throw new DOMException("rate limit","SecurityError");
      };
    });
    await open(266192);
    await page.getByText("关联游戏加载失败，点击重试").click();
    const root = page.locator(pane ? ".leaf" : "#detail");
    const related = (id,container = page.locator("#detail")) => container.locator('[data-related="'+id+'"]');
    if (variant === "D" && !pane) {
      assert.equal(await root.locator(".imprint .original").evaluate(el => getComputedStyle(el).fontStyle),"normal");
    }
    await root.locator(".bylines [data-credit]").first().waitFor();
    assert.match(await root.locator(".bylines").innerText(),/设计师.*Elizabeth Hargrave/s);
    assert.ok(!await root.locator(".packaging").isVisible());
    const fold = root.locator(".relations summary");
    await fold.waitFor();
    const accent = await fold.evaluate(el => getComputedStyle(el).color);
    const headings = await root.locator(".detail-tags h3").evaluateAll(nodes => nodes.map(el => getComputedStyle(el).color));
    assert.deepEqual(headings,[accent,accent]);
    assert.equal(await root.locator(".detail-tags .tag").first().evaluate(el => getComputedStyle(el).color),
      await root.locator("h2").evaluate(el => getComputedStyle(el).color));
    assert.match(await fold.innerText(),/14 款扩展/);
    assert.ok(!await related(300580,root).isVisible());
    await fold.click();
    await related(300580,root).waitFor();
    assert.equal(requests,2);
    const more = root.locator("[data-more]").first();
    await more.click();
    if (variant === "A") {
      assert.ok(!await page.evaluate(() => history.state?.bbgsDetail));
      await failPush();
      await related(290448,root).click();
      await root.getByText(/暂时无法记录返回位置/).waitFor();
      assert.ok(await more.isVisible());
    }
    await related(290448,root).click();
    await related(266192).waitFor();
    assert.match(await page.locator("#detail .relations").innerText(),/需搭配.*亚洲篇/);
    assert.ok(await page.locator("#detail .relations").evaluate(el => el.scrollWidth <= el.clientWidth));
    await page.locator("#detail .relations summary").click();
    await related(471469).click();
    await page.getByText("关联的前置扩展",{exact:false}).waitFor();
    assert.doesNotMatch(await page.locator("#detail .relations").innerText(),
      /通常需搭配本体游玩|关联条目不一定都需要|能否独立游玩请查阅规则书/);
    await page.locator(".relation-back").click();
    await related(266192).waitFor();
    await page.goBack();
    await related(366161,root).waitFor();
    assert.equal(await more.getAttribute("aria-expanded"),"true");
    await related(366161,root).click();
    await page.getByText(/亚洲篇可供 1–2 人独立游玩/).waitFor();
    await page.locator("#detail .relations summary").click();
    await related(266192).click();
    await page.locator("#detail .relations summary").waitFor();
    await page.locator("#detail .close").click();
    await page.waitForFunction(() => !history.state?.bbgsDetail);
    assert.equal(decodeURIComponent(new URL(page.url()).hash),"#q=id:266192");
    if (variant === "A") {
      await open(243);
      await fold.click();
      const expansions = root.locator(".relation-group").first();
      await expansions.locator("[data-more]").waitFor();
      assert.equal(await expansions.locator("[data-related]:visible").count(),5);
      await expansions.locator("[data-more]").click();
      assert.ok(await expansions.locator("[data-related]:visible").count() > 500);
      await expansions.locator("[data-more]").click();
      assert.equal(await expansions.locator("[data-related]:visible").count(),5);
      await page.locator("#detail .close").click();
      await page.waitForFunction(() => !history.state?.bbgsDetail);
      await open(224517);
      await root.locator(".relations").waitFor({state:"detached"});
    }
    assert.deepEqual(errors,[]);
    console.log(variant,width,"关联跳转、返回、重试通过");
    await page.close();
  }
} finally {
  await browser.close();
  server.close();
}
