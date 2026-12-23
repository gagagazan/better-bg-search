// Exercise the shipped assets, including the single cached theme module.
import assert from "node:assert/strict";
import {writeFile} from "node:fs/promises";
import {chromium} from "playwright";
import {serve} from "../web/serve.mjs";

const browser = await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE || undefined});
const server = await serve("dist");
const base = "http://127.0.0.1:" + server.address().port + "/";
const desktop = {width:1366,height:768}, mobile = {width:390,height:844};
const issues = [];

async function open(options = {}) {
  const page = await browser.newPage({viewport:desktop, colorScheme:"light", ...options});
  page.setDefaultTimeout(7000);
  const files = [];
  // Keep external artwork out of offline fixture assertions. Gallery layouts
  // can request additional size variants independently of the search engine.
  if (!process.argv.includes("--timing")) {
    await page.route("**/data/{thumb,large,print}-*.json", route => route.fulfill({json:{}}));
    await page.route("https://**/*", route => route.fulfill({contentType:"image/svg+xml",body:'<svg xmlns="http://www.w3.org/2000/svg"/>'}));
  }
  page.on("request", req => files.push(new URL(req.url()).pathname));
  page.on("pageerror", e => issues.push(e.message));
  page.on("console", e => {
    if (["error","warning"].includes(e.type())) issues.push(e.text());
  });
  const themes = () => files.filter(path => path.endsWith("/appearance.js")).length;
  const ready = () => page.waitForSelector("html[data-index=full]:not([data-initial]) #results[aria-busy=false]");
  const check = async (key, mode) => {
    await page.waitForSelector("html[data-variant=" + key + "][data-theme=" + mode + "]:not([data-initial]) #picker");
    assert.equal(await page.locator('#variants [aria-pressed="true"]').getAttribute("data-pick"), key);
    assert.equal(await page.locator("#columns").count(), +(key === "B"));
    assert.equal(await page.locator("#reader").count(), +(key === "D"));
    assert.equal(await page.locator(".rail").count(), +(key === "E"));
    assert.ok(await page.isVisible("#home .han"));
    assert.ok(await page.isVisible("#home .symbol"));
    assert.equal(await page.isVisible("#home .full-name"), page.viewportSize().width > 610);
    assert.ok(await page.isVisible("#search #help"));
    assert.deepEqual(await page.locator("#filters [data-filter]:visible").evaluateAll(nodes => nodes.map(n => n.dataset.filter)),
      ["players","time","weight","mechanic","category","more"]);
    assert.equal(await page.locator("#theme-css").evaluate(el => el.sheet.cssRules.length > 0), key !== "A");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  };
  const pick = async key => {
    await page.click("#picker");
    await page.click('[data-pick="' + key + '"]');
  };
  return {page, files, themes, ready, check, pick};
}

const state = page => page.evaluate(() => ({
  input:document.querySelector("#query").value, hash:location.hash,
  page:document.querySelector("#jump input").value, order:document.querySelector("#order span").textContent,
  ids:[...document.querySelectorAll("#results article")].map(el => el.dataset.id),
  count:document.querySelector("#count").textContent,
  sequence:document.querySelector("#results").dataset.sequence,
}));

async function switching() {
  const {page, ready, files, themes, pick, check} = await open();
  await page.goto(base + "#q=rp2+60m+%21x&sort=-average&page=2");
  await ready();
  await check("A","light");
  assert.equal(themes(), 1);
  assert.equal(files.filter(f => f.includes("covers.js")).length, 0);
  const original = await state(page);
  assert.equal(original.input, "rp2 60m !x");
  assert.equal(original.page, "2");
  assert.equal(original.order, "评分从高到低");
  // Browsing shortcuts must not restart the query or lose the current page.
  await page.focus("#exclude");
  await page.keyboard.press("Shift+Slash");
  assert.ok(await page.isVisible("#guide"));
  await page.keyboard.press("Escape");
  assert.ok(await page.locator("#exclude:focus").count());
  await page.dispatchEvent("#exclude", "keydown", {key:"？"});
  assert.ok(await page.isVisible("#guide"));
  await page.keyboard.press("Escape");
  assert.deepEqual(await state(page), original);
  const worker = page.workers()[0];
  const card = await page.locator("#results article").first().elementHandle();
  const downloads = [...files];
  await page.context().setOffline(true);

  await page.click("#theme");
  for (const key of "BCDEACDBE") {
    await pick(key);
    await check(key, "dark");
    assert.deepEqual(await page.locator("#filters [data-active]").evaluateAll(
      buttons => buttons.map(button => button.dataset.filter)), ["players", "time"]);
    if (key === "C" || key === "E") {
      const game = page.locator("#results article").first();
      await game.hover();
      const bgg = game.locator(".links a").first();
      assert.ok(await bgg.isVisible());
      assert.equal(await bgg.evaluate(el => getComputedStyle(el).pointerEvents), "auto");
    }
    assert.deepEqual(await state(page), original);
    assert.deepEqual(files, downloads, "switching layouts must not make a network request");
    assert.equal(page.workers().length, 1);
    assert.equal(page.workers()[0], worker);
    assert.ok(await card.evaluate(el => el === document.querySelector("#results article")));
  }
  assert.equal(themes(), 1);
  assert.deepEqual(await page.evaluate(() => [localStorage["bg-variant"],localStorage["bg-theme"]]), ["E","dark"]);

  await page.context().setOffline(false);
  files.length = 0;
  await page.reload();
  await ready();
  await check("E","dark");
  assert.equal(themes(), 1);
  assert.deepEqual(await state(page), original);
  await page.click("#theme");
  await page.click('#filters [data-filter="players"]');
  const rect = await page.locator("#popup").boundingBox();
  assert.ok(rect.x >= (await page.locator(".rail").boundingBox()).width);
  await page.keyboard.press("Escape");
  await page.click("#picker");
  await page.keyboard.press("Escape");
  assert.equal(await page.evaluate(() => document.activeElement.id), "picker");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Home");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await check("B","light");
  await page.click("#columns [data-col=average]");
  await page.waitForFunction(seq => document.querySelector("#results").dataset.sequence !== seq, original.sequence);
  assert.equal((await state(page)).order, "评分从低到高");
  assert.equal((await state(page)).page, "1");
  await pick("D");
  await check("D","light");
  await page.locator("#results h2 button").nth(1).click();
  await page.keyboard.press("ArrowDown");
  const third = await page.locator("#results article").nth(2).getAttribute("data-id");
  assert.equal(await page.locator("#reader .leaf").getAttribute("data-id"), third);
  assert.equal(await page.isVisible("#detail"), false);
  await page.setViewportSize(mobile);
  await page.locator("#results h2 button").first().click();
  assert.ok(await page.isVisible("#detail"));
  await page.click("#detail .close");
  await page.setViewportSize(desktop);
  await page.waitForSelector("#reader .leaf");
  await pick("A");
  await check("A","light");
  assert.equal(await page.locator("#results article[aria-current]").count(), 0);
  await page.locator("#results h2 button").first().click();
  assert.ok(await page.isVisible("#detail .imprint"));
  await page.keyboard.press("Shift+Slash");
  assert.ok(!await page.isVisible("#guide"));
  assert.ok(await page.isVisible("#detail"));
  await page.close();
}

async function menuLabels() {
  const {page,ready} = await open();
  await page.goto(base + "?variant=D");
  await ready();
  const menu = page.locator("#variants");
  for (const width of [320,390,720,820,1024,1366]) {
    await page.setViewportSize({width,height:768});
    await page.click("#picker");
    const box = await menu.boundingBox();
    assert.ok(box && box.x >= 0 && box.x + box.width <= width);
    const rows = await menu.locator("button").allInnerTexts();
    assert.deepEqual(rows.map(row => row.replace(/\s/g,"")),["A书目","B索引","C影厅","D对照","E展柜"]);
    await page.keyboard.press("Escape");
  }
  await page.close();
}

async function preferences() {
  const {page, themes, files, ready, check, pick} = await open({viewport:mobile, isMobile:true, hasTouch:true, colorScheme:"dark"});
  await page.goto(base);
  await ready();
  await check("A","dark");
  await page.tap("#picker");
  await page.tap("[data-pick=C]");
  await check("C","dark");
  await page.tap("#theme");
  await check("C","light");
  for (const key of "CDBEA") {
    await pick(key);
    await check(key,"light");
    files.length = 0;
    await page.reload();
    await ready();
    await check(key,"light");
    assert.equal(themes(), 1);
  }
  await page.goto(base + "?variant=d&theme=dark&extra=1#q=伯明翰");
  await ready();
  await check("D","dark");
  assert.deepEqual(await page.evaluate(() => [localStorage["bg-variant"],localStorage["bg-theme"]]), ["A","light"]);
  await pick("B");
  await page.click("#theme");
  assert.equal(new URL(page.url()).search, "?extra=1");
  assert.equal((await state(page)).input, "伯明翰");
  await page.evaluate(() => {
    localStorage.setItem("bg-variant","../D");
    localStorage.setItem("bg-theme","corrupt");
  });
  files.length = 0;
  await page.goto(base + "?variant=M&theme=bad");
  await ready();
  await check("A","dark");
  assert.equal(themes(), 1);
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {get() { throw new Error("disabled"); }});
  });
  await page.goto(base);
  await ready();
  await check("A","dark");
  await pick("E");
  await page.click("#theme");
  await check("E","light");
  await page.close();
}

// Include old installations with only the previous brightness setting.
// A first visit after clearing preferences must not inherit the last selected view.
async function legacy() {
  const {page, ready, pick, check} = await open();
  await page.goto(base);
  await ready();
  await page.evaluate(() => {
    localStorage.setItem("bg-theme","dark");
    localStorage.setItem("bg-view","list");
  });
  await page.reload();
  await ready();
  await check("A","dark");
  await pick("D");
  await check("D","dark");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await ready();
  await check("A","light");
  await page.close();
}

async function measure() {
  const {page, ready, files} = await open({viewport:mobile, isMobile:true, hasTouch:true});
  const dev = await page.context().newCDPSession(page);
  await dev.send("Emulation.setCPUThrottlingRate", {rate:4});
  await dev.send("Network.emulateNetworkConditions", {offline:false, latency:80,
    downloadThroughput:1250000, uploadThroughput:1250000});
  async function visit() {
    await page.goto(base);
    await ready();
    return page.evaluate(() => {
      const [file] = performance.getEntriesByType("resource").filter(e => e.name.endsWith("/appearance.js"));
      return {body:file.encodedBodySize, transfer:file.transferSize};
    });
  }
  const cold = await visit();
  await page.goto("about:blank");
  const warm = await visit();
  assert.ok(cold.body > 0 && cold.transfer > 0);
  assert.equal(warm.transfer, 0);
  files.length = 0;
  await page.route("**/*", route => route.abort());
  const samples = await page.evaluate(async () => {
    const frame = () => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    const rows = [];
    let start;
    document.addEventListener("click", event => {
      if (event.target.closest("[data-pick]")) start = performance.now();
    }, true);
    for (const key of "BCDEA".repeat(20)) {
      document.getElementById("picker").click();
      await frame();
      document.querySelector("[data-pick=" + key + "]").click();
      await frame();
      if (document.documentElement.dataset.variant !== key) throw new Error("主题切换失败 " + key);
      rows.push({key, ms:performance.now() - start});
    }
    return rows;
  });
  assert.deepEqual(files, []);
  const times = samples.map(row => row.ms).sort((a,b) => a - b);
  const n = times.length;
  const summary = {cold, warm, requests:files.length, n,
    median:+((times[n/2 - 1] + times[n/2])/2).toFixed(1), p95:+times[Math.ceil(n*.95)-1].toFixed(1)};
  await writeFile(".benchmark/theme-switch.json", JSON.stringify({browser:browser.version(), summary, samples}, null, 2) + "\n");
  console.log("主题切换（毫秒）", summary);
  await page.close();
}

try {
  await switching();
  await menuLabels();
  await preferences();
  await legacy();
  if (process.argv.includes("--timing")) await measure();
  assert.deepEqual(issues, []);
  console.log("五套主题一次下载、离线切换、亮暗记忆、保留检索、专属交互及存储降级通过");
} finally {
  await browser.close();
  server.close();
}
