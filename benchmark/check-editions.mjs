// Exercise the real catalog and compare the UI against the serialized edition groups.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {uiBrowser} from "./ui-browser.mjs";
import {Search} from "../web/engine.js";
import {serve} from "../web/serve.mjs";

const {meta,urls} = JSON.parse(readFileSync(".benchmark/web-dist.json"));
const part = name => JSON.parse(readFileSync("dist/"+urls[name]));
const zh = meta.editionLanguages.indexOf("Chinese");
assert.ok(zh >= 0);
const totals = {all:0,single:0,multi:0,unknown:0};
const rest = part("rest");
if (urls["rest-extra"]) rest.extra = part("rest-extra");
const tail = rest.editionRows ? rest : rest.extra;
totals.unknown = rest.id.length - (tail?.editionRows.length ?? 0);
for (const {editionRows,editionGroups} of [part("top"),tail].filter(Boolean)) {
  for (const i of editionRows) {
    const groups = editionGroups[i];
    if (!groups.length) totals.unknown++;
    if (groups.flat().includes(zh)) totals.all++;
    if (groups.some(g=>g.length===1 && g[0]===zh)) totals.single++;
    if (groups.some(g=>g.length>1 && g.includes(zh))) totals.multi++;
  }
}
console.log(totals);
const index = new Search(part("top"),meta,part("terms"));
index.complete(rest);
const server = await serve("dist");
const base = "http://127.0.0.1:"+server.address().port+"/";
const browser = await uiBrowser();
try {
  // A tap on the static shell must survive initialization of the search module.
  const cold = await browser.newPage({viewport:{width:320,height:680},hasTouch:true});
  const startupErrors = [];
  cold.on("pageerror",e=>startupErrors.push(e.message));
  await cold.addInitScript(()=>{
    delete Array.prototype.at;
    delete Object.hasOwn;
    window.Worker = class { constructor() { throw new DOMException("Blocked","SecurityError"); } };
  });
  const gate = Promise.withResolvers();
  await cold.route(url=>url.origin!==base.slice(0,-1),route=>route.abort());
  await cold.route(/\/app\.js$/,async route=>{ await gate.promise; await route.continue(); });
  // A snapshot can contain editions without the player poll menu.
  await cold.route(base,route=>route.fulfill({contentType:"text/html",
    body:readFileSync("dist/index.html","utf8").replace(/"pollPacks":\s*\d+/, '"pollPacks":0')}));
  await cold.goto(base,{waitUntil:"commit"});
  await cold.tap('label:has(#chinese)');
  await cold.tap('label:has(#exclude)');
  gate.resolve();
  await cold.waitForFunction(()=>document.querySelector("#query").value==="!扩展 有中文");
  assert.ok(await cold.isChecked("#chinese") && await cold.isChecked("#exclude"));
  async function checkCold(query) {
    assert.equal(await cold.inputValue("#query"),query);
    await cold.waitForFunction(n=>document.documentElement.dataset.index==="full" &&
      document.querySelector("#results").ariaBusy==="false" && document.querySelector("#count b")?.innerText===n,
      index.page({q:query}).count.toLocaleString("en-US"));
  }
  await checkCold("!扩展 有中文");
  await cold.uncheck("#exclude");
  await checkCold("有中文");
  await cold.uncheck("#chinese");
  await cold.fill("#query","rp2");
  await checkCold("rp2");
  await cold.check("#chinese");
  await cold.check("#exclude");
  await checkCold("rp2 有中文 !扩展");
  await cold.fill("#query","lang:zh");
  await checkCold("lang:zh");
  assert.equal(await cold.locator('[data-filter="more"]').count(),0);
  for (const query of ["!有中文","lang!=zh"]) {
    await cold.fill("#query",query);
    await checkCold(query);
    await cold.click('#applied [aria-label="移除 排除中文版"]');
    assert.equal(await cold.inputValue("#query"),"");
  }
  assert.deepEqual(startupErrors,[]);
  await cold.close();
  console.log("缺少 Array.at、Object.hasOwn 且禁用 Worker 时，初始化前后勾选和检索通过");
  for (const [variant,width] of [["A",390],["B",320],["C",1280],["D",1280],["E",390]]) {
    const page = await browser.newPage({viewport:{width,height:760},hasTouch:width<500});
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on("pageerror",e=>errors.push(e.message));
    await page.route(url=>url.origin!==base.slice(0,-1),route=>route.abort());
    if (urls["rest-extra"]) {
      const pending = Promise.withResolvers();
      const delayed = new URL(urls["rest-extra"],base).href;
      await page.route(delayed,async route=>{ await pending.promise; await route.continue(); },{times:1});
      try {
        await page.setViewportSize({width:320,height:760});
        await page.goto(base+"?variant="+variant+"#sort=-average",{waitUntil:"domcontentloaded"});
        await page.waitForSelector("#count .found-label",{state:"attached"});
        for (const w of [320,375,400,401,414,425,426,430]) {
          await page.setViewportSize({width:w,height:760});
          assert.ok(await page.evaluate(async w=>{
            await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
            return document.documentElement.scrollWidth<=w &&
              document.querySelector("#order").getBoundingClientRect().right<=w;
          },w),variant+" "+w+" 加载时排序溢出");
        }
      } finally { pending.resolve(); }
      await page.waitForSelector("html[data-index=full]",{state:"attached"});
      await page.setViewportSize({width,height:760});
    }
    await page.goto(base+"?variant="+variant+"#q=id:266192");
    await page.click('.record[data-id="266192"] h2 [data-open]');
    const root = variant==="D" ? "#reader" : "#detail";
    const edition = page.locator(root+" .edition-row");
    const summary = edition.locator("summary");
    await page.locator(root+" [data-credit]").first().waitFor();
    // Compare settled colors in both modes, without sampling a button mid-transition.
    await page.addStyleTag({content:".credit-row button {transition:none!important}"});
    const checkColors = async () => {
      await page.mouse.move(0,0);
      const matches = await edition.evaluate(el=>{
        const data = document.documentElement.dataset;
        const original = data.theme;
        const bylines = el.closest(".bylines");
        const color = node=>getComputedStyle(node).color;
        try {
          return ["light","dark"].map(theme=>{
            data.theme = theme;
            const text = color(bylines.querySelector("[data-credit]"));
            const accent = color(bylines.querySelector(".credit-row:has(.publisher-list) summary"));
            const visibleColors = selector=>[...new Set([...el.querySelectorAll(selector)]
              .filter(node=>node.offsetWidth).map(color))];
            return {theme,text,accent,words:visibleColors("bdi"),actions:visibleColors("strong")};
          });
        } finally { data.theme = original; }
      });
      for (const {theme,text,accent,words,actions} of matches) {
        assert.deepEqual(words,[text],variant+" "+theme+" 版本语言与署名正文配色一致");
        assert.deepEqual(actions,[accent],variant+" "+theme+" 展开操作配色一致");
      }
    };
    const collapsed = await summary.innerText();
    await checkColors();
    const total = 3 + Number(collapsed.match(/另 (\d+) 种/)[1]);
    await summary.click();
    const expanded = await summary.innerText();
    await checkColors();
    assert.doesNotMatch(expanded,/单语|多语|等 \d+ 种|\+/);
    assert.match(expanded,/收起$/);
    const names = await summary.locator("bdi:visible").evaluateAll(nodes=>nodes.map(el=>el.textContent.replace(/、$/,"")));
    const aligned = async () => edition.evaluate(el=>{
      const label = el.querySelector("dt").getBoundingClientRect();
      const words = [...el.querySelectorAll("bdi")].filter(node=>node.offsetWidth);
      return Math.abs(label.top-words[0].getBoundingClientRect().top)<3 &&
        words.every(word=>word.getBoundingClientRect().height<30);
    });
    assert.ok(await aligned(),variant+" 语言首行对齐且整词换行");
    assert.deepEqual(names.slice(0,4),["中文","英语","日语","韩语"]);
    assert.ok(collapsed.startsWith(names.slice(0,3).join("、")));
    assert.equal(names.length,total);
    assert.equal(new Set(names).size,total);
    assert.ok(await edition.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await summary.click();
    assert.equal(await summary.innerText(),collapsed);
    if (variant!=="D") await page.click("#detail .close");
    await page.click("#clear");
    const checkbox = page.locator("#chinese");
    await checkbox.check();
    assert.equal(await page.inputValue("#query"),"有中文");
    assert.equal(await page.locator("#applied:visible").count(),0);
    async function verify(count) {
      await page.waitForFunction(n=>document.querySelector("#count b")?.innerText===n &&
        document.querySelector("#results").ariaBusy==="false",count.toLocaleString("en-US"));
      assert.equal(+await page.getAttribute("#results","data-unknown"),totals.unknown);
    }
    await verify(totals.all);
    await page.check("#exclude");
    assert.equal(await page.inputValue("#query"),"有中文 !扩展");
    await checkbox.uncheck();
    assert.equal(await page.inputValue("#query"),"!扩展");
    await page.uncheck("#exclude");
    if (variant==="A") {
      for (const draft of ["pub:","m:","!!pub:","!!m:","!",'pub:"Foo Bar']) {
        await page.fill("#query","rp2 "+draft);
        await checkbox.check();
        assert.equal(await page.inputValue("#query"),"rp2 有中文 "+draft);
        await page.check("#exclude");
        assert.equal(await page.inputValue("#query"),"rp2 有中文 !扩展 "+draft);
        await checkbox.uncheck();
        assert.equal(await page.inputValue("#query"),"rp2 !扩展 "+draft);
      }
      for (const [draft,end] of [['rp2 ! "方舟','"'],['rp2 | ! "方舟','"'],["rp2 《方舟","》"],["rp2 评分 >=","7"]]) {
        await page.fill("#query",draft);
        await checkbox.check();
        const edited = await page.inputValue("#query");
        await page.fill("#query",edited+end);
        const expected = index.page({q:"有中文 "+draft+end});
        await page.waitForFunction(n=>document.querySelector("#count b")?.innerText===n &&
          document.querySelector("#results").ariaBusy==="false",expected.count.toLocaleString("en-US"));
        assert.ok(await checkbox.isChecked(),edited);
        assert.equal(+await page.getAttribute("#results","data-unknown"),expected.unknown);
        console.log(edited+end,expected.count);
      }
      await page.fill("#query","rp2 |");
      await checkbox.check();
      assert.equal(await page.inputValue("#query"),"有中文 rp2 |");
      await checkbox.uncheck();
      assert.equal(await page.inputValue("#query"),"rp2 |");
      await page.fill("#query","!!有中文");
      await verify(totals.all);
      assert.ok(await checkbox.isChecked());
      await checkbox.uncheck();
      assert.equal(await page.inputValue("#query"),"");
      await page.fill("#query","!!!有中文");
      await verify(meta.total-totals.all-totals.unknown);
      await checkbox.check();
      await verify(totals.all);
      assert.equal(await page.inputValue("#query"),"有中文");
      for (const query of ["!有中文","lang!=zh","!!!有中文"]) {
        await page.fill("#query",query);
        await verify(meta.total-totals.all-totals.unknown);
        assert.ok(!await checkbox.isChecked());
        await page.click('#applied [aria-label="移除 排除中文版"]');
        assert.equal(await page.inputValue("#query"),"");
      }
      async function verifyQuery(q) {
        assert.equal(await page.inputValue("#query"),q);
        const expected = index.page({q});
        await page.waitForFunction(n=>document.querySelector("#count b")?.innerText===n &&
          document.querySelector("#results").ariaBusy==="false",expected.count.toLocaleString("en-US"));
        assert.equal(+await page.getAttribute("#results","data-unknown"),expected.unknown);
        console.log(q,expected.count);
      }
      for (const [original,canonical] of [
        ["!x 《=0","!x <=0"],["!x 《1","!x <1"],['! x 《方舟》','! x "方舟"'],
        ["! x 《1，rp2","! x <1 rp2"],["!x 《1、rp2","!x <1 rp2"],
        ["! x 《1 评分》7","! x <1 评分>7"],["!x 《1 评分》7","!x <1 评分>7"],
        ["!x 《1 时长》60m","!x <1 时长>60m"],["!x 《1 t》60分钟","!x <1 t>60分钟"],
        ["!x 《1 t》=60m","!x <1 t>=60m"],["!x 《1 最短时长》30分","!x <1 最短时长>30分"],
      ]) {
        await page.goto(base+"?variant="+variant+"#q="+encodeURIComponent(original));
        const expected = index.page({q:canonical});
        await page.waitForFunction(([q,n])=>document.querySelector("#query").value===q &&
          document.querySelector("#count b")?.innerText===n && document.querySelector("#results").ariaBusy==="false",
          [canonical,expected.count.toLocaleString("en-US")]);
        assert.equal(+await page.getAttribute("#results","data-unknown"),expected.unknown);
        console.log(original,expected.count);
      }
      async function verifyLinkAndInput(raw,canonical) {
        await page.goto(base+"?variant="+variant+"#q="+encodeURIComponent(raw));
        await page.waitForFunction(q=>document.querySelector("#query").value===q,canonical);
        await verifyQuery(canonical);
        await page.fill("#query",raw);
        await verifyQuery(canonical);
      }
      for (const suffix of ["!t》 60m","(t》 60m | rp2)","|t》 60m"]) {
        await verifyLinkAndInput("!x 《1 "+suffix,"!x <1 "+suffix.replace("》",">"));
      }
      for (const original of ["!x 《1 rp2","! x 《1，rp2"]) {
        await page.fill("#query",original);
        await checkbox.check();
        await verifyQuery("!x<1 rp2 有中文");
        assert.ok(!await page.isChecked("#exclude"));
        await checkbox.uncheck();
        await verifyQuery("!x<1 rp2");
      }
      for (const title of ["5 Score","3 Secrets: Crime Time","3 Time","1 T"]) {
        await verifyLinkAndInput("!x 《"+title+"》 60m",'!x "'+title+'" 60m');
      }
      await page.fill("#query","!x ");
      for (const c of "《1984》") await page.keyboard.insertText(c);
      await verifyQuery('!x "1984"');
      for (const title of ["7","1984"]) {
        await page.fill("#query","!扩展 《"+title);
        await checkbox.check();
        assert.equal(await page.inputValue("#query"),"!扩展 有中文 《"+title);
        await page.focus("#query");
        await page.keyboard.press("End");
        await page.keyboard.insertText("》");
        await verifyQuery('!扩展 有中文 "'+title+'"');
        assert.ok(await checkbox.isChecked());
      }
      await page.fill("#query","rp2 !!有中文 lang!=zh");
      await page.click('#applied [aria-label="移除 排除中文版"]');
      await verifyQuery("rp2 !!有中文");
      assert.ok(await checkbox.isChecked());
      for (const prefix of ["!!!","! ! ! "]) {
        await page.fill("#query","rp2 "+prefix+"Worker Placement");
        await page.click('#filters [data-filter="mechanic"]');
        await page.click('#tag-options [data-tag="2082"]');
        await verifyQuery("rp2 Worker Placement");
      }
      for (const query of ["lang:简体中文","有中文"]) {
        await page.fill("#query",query);
        await page.click("#saved");
        await page.waitForSelector("#saved-dialog .search-current");
        if (query==="有中文") await page.waitForSelector("#saved-dialog .search-save");
        else {
          assert.match(await page.innerText("#saved-dialog .search-current"),/未收录版本语言/);
          assert.equal(await page.locator("#saved-dialog .search-save").count(),0);
        }
        await page.click("#saved-dialog .close");
      }
    }
    await page.fill("#query","有中");
    await page.locator('#suggestions [role=option]').filter({hasText:"有中文"}).first().click();
    await verify(totals.all);
    assert.ok(await checkbox.isChecked());
    await page.reload();
    await verify(totals.all);
    assert.ok(await checkbox.isChecked());
    await page.goto(base+"?variant="+variant+"#q=lang:zh");
    await verify(totals.all);
    await checkbox.uncheck();
    assert.equal(await page.inputValue("#query"),"");
    await page.waitForFunction(n=>document.querySelector("#count b")?.innerText===n,meta.total.toLocaleString("en-US"));
    for (const w of [320,360,390,401,430,768,901,1024,1200,1280]) {
      await page.setViewportSize({width:w,height:760});
      const sizes = await page.evaluate(async()=>{
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        return [".criteria","#filters",".summary","#count","#order"].map(sel=>{
          const el=document.querySelector(sel);
          return [sel,el.scrollWidth-el.clientWidth,el.scrollHeight-el.clientHeight];
        });
      });
      assert.ok(sizes.every(([,x,y])=>x<=1 && y<=1),variant+" "+w+" "+JSON.stringify(sizes));
    }
    await page.setViewportSize({width,height:760});
    await page.click("#help"); await page.click("#codes-tab");
    await page.click('[data-requires-editions] code:text("有中文")');
    await verify(totals.all);
    assert.deepEqual(errors,[]);
    console.log(variant,width,"详情、筛选、分享链接、删除、补全、帮助通过");
    await page.close();
  }
} finally {
  await browser.close();
  server.closeAllConnections();
  server.close();
}
