// Run the shipped static site in a disposable profile. Do not use real
// clipboard content, install an app, or send any user records off the device.
import assert from "node:assert/strict";
import {uiBrowser} from "./ui-browser.mjs";
import {serve} from "../web/serve.mjs";
import {maxTags, parseBackup} from "../web/collection.js";
import {readShareURL} from "../web/share.js";

const browser = await uiBrowser();
const server = process.env.BBGS_SITE ? null : await serve("dist");
const base = process.env.BBGS_SITE || "http://127.0.0.1:" + server.address().port + "/";
const errors = [];
const trace = [];
let last;
async function open(url = base, small = false, options = {}) {
  const page = last = await browser.newPage({
    viewport:small ? {width:390,height:844} : {width:1440,height:900},
    isMobile:small, hasTouch:small, reducedMotion:"reduce", ...options,
  });
  page.setDefaultTimeout(5000);
  page.on("pageerror",err => errors.push(err.message));
  await page.route("**/*", route => {
    const request = route.request(), target = new URL(request.url());
    if (target.origin !== new URL(base).origin) return route.abort();
    trace.push(target.href);
    if (request.method() !== "GET") errors.push(request.method());
    return route.continue();
  });
  await page.addInitScript(() => {
    Object.defineProperty(navigator,"clipboard",{configurable:true,value:{
      writeText:async value => { window.testCopy = value; },
    }});
  });
  await page.goto(url);
  await ready(page);
  return page;
}
const ready = page => page.waitForSelector('html[data-index=full] #results[aria-busy=false]',{state:"attached"});
const ids = (page, selector) => page.locator(selector).evaluateAll(nodes=>nodes.map(n=>Number(n.dataset.id)));
const click = (page,selector) => page.locator(selector).first().click();
const action = (page,name) => click(page,'#library [data-action="' + name + '"]');
const sheetClose = page => click(page,"#manage .close");
const dialogClosed = page => page.waitForSelector("#manage",{state:"hidden"});
const tab = (page,name) => click(page,'#library [data-tab="' + name + '"]');
const waitTiles = (page,n) => page.waitForFunction(n=>document.querySelectorAll("#library [data-game]").length === n,n);
async function query(page, q) {
  await page.fill("#query",q);
  await page.press("#query","Enter");
  await ready(page);
}
async function saveName(page,title) {
  await page.fill("#board-name",title);
  await page.click("#manage [type=submit]");
  await dialogClosed(page);
}
async function download(page, selector) {
  const [file] = await Promise.all([page.waitForEvent("download"),page.click(selector)]);
  const chunks = [];
  for await (const chunk of await file.createReadStream()) chunks.push(chunk);
  return Buffer.concat(chunks);
}
async function clipboard(page,selector) {
  await page.evaluate(()=>window.testCopy=null);
  await click(page,selector);
  await page.waitForFunction(()=>!!window.testCopy);
  return page.evaluate(()=>window.testCopy);
}
async function share(page, expected) {
  await action(page,"share");
  const link = await clipboard(page,"#share-copy");
  assert.equal(link,await page.inputValue("#share-link"));
  assert.deepEqual(await readShareURL(link),expected);
  assert.ok(!link.includes("q="));
  await page.click("#share-image");
  await page.waitForSelector("#picture img",{timeout:12000});
  const png = await download(page,"#save-image");
  assert.equal(png.toString("hex",0,8),"89504e470d0a1a0a");
  await sheetClose(page);
  return link;
}
async function addTag(page,value) {
  const n = await page.locator("[data-remove-tag]").count();
  await page.fill("#label-name",value);
  await page.press("#label-name","Enter");
  await page.waitForFunction(n=>document.querySelectorAll("[data-remove-tag]").length===n+1,n);
}

async function checkSplitView() {
  // A visible card can lose its absolutely positioned button during a grid
  // reflow, even when its markup, visibility and computed width are correct.
  const page = await open();
  for (const theme of "ABCDE") {
    if (theme !== "A") {
      await page.click("#picker");
      await page.click('[data-pick="' + theme + '"]');
    }
    await page.waitForSelector('html[data-variant="' + theme + '"]:not([data-initial]) #picker');
    for (const step of ["start","edit","close"]) {
      if (step === "edit") {
        await page.click("#mine");
        await page.waitForSelector("#library .shelf-nav");
        assert.equal(await page.locator(".assign").first().textContent(),"新建榜单");
        assert.equal(await page.locator(".quick use").first().getAttribute("href"),"#i-more");
        if (theme === "B" || theme === "D") {
          await page.setViewportSize({width:961,height:700});
          const geometry = await page.evaluate(async () => {
            await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            const rect = q => document.querySelector(q)?.getBoundingClientRect();
            return {
              summary:rect(".summary").bottom, first:rect(".record").top,
              time:rect("#columns [data-col=time]")?.right, score:rect("#columns [data-col=average]")?.left,
            };
          });
          assert.ok(geometry.summary <= geometry.first+1,"排序栏遮挡了首条结果");
          if (theme === "B") assert.ok(geometry.time+4 <= geometry.score,"时长和评分表头未分开");
          await page.setViewportSize({width:1440,height:900});
        }
      }
      if (step === "close") {
        await action(page,"close");
        assert.equal(await page.locator(".assign").count(),0);
        assert.equal(await page.locator(".quick use").first().getAttribute("href"),"#i-plus");
      }
      const sizes = await page.evaluate(async () => {
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        return [...document.querySelectorAll(".record")].filter(card => {
          const r = card.getBoundingClientRect();
          return r.top < innerHeight - 10 && r.bottom > 0;
        }).map(card => {
          const r = card.querySelector(".quick").getBoundingClientRect();
          return Math.min(r.width, r.height);
        });
      });
      assert.ok(sizes.length && sizes.every(n => n >= 24), theme + " " + step + " " + sizes.join(","));
    }
  }
  await page.close();
  console.log("五套主题开合编辑器，结果快捷按钮均可用");
}

try {
  const page = await open();
  assert.ok(!trace.some(url=>/\/(library|collection|vault|transfer|share)[^/]*\.js/.test(url)));
  const games = await ids(page,".record");
  const [a,b,c] = games;
  await query(page,"排名>10000");
  assert.ok(await page.isDisabled("#random"));
  await query(page,"排名:6168");
  const meta = await page.evaluate(()=>JSON.parse(document.querySelector("#config").textContent).meta);
  if (meta.missingDetails.includes(6167)) assert.ok(await page.isDisabled("#random"));
  await query(page,"排名:1|排名>10000");
  await click(page,"#order");
  await click(page,'[data-sort="-average"]');
  await ready(page);
  await page.click("#random");
  await page.waitForSelector("#detail[open]");
  assert.ok((await page.textContent("#item")).includes("#" + a));
  assert.equal(await page.locator("#reroll").count(),0,"一款可选时不应显示换一款");
  await page.click("#detail .close");
  await page.click("#home");
  await ready(page);
  console.log("仅含详情的随机与首屏按需加载通过");

  await click(page,".quick");
  await page.click("[data-new-color]");
  await page.click('[data-color="teal"]');
  await addTag(page,"想玩");
  await page.waitForSelector('.personal-summary [data-personal-filter="想玩"][data-tone=teal]',{state:"attached"});
  await page.click('[data-recolor="0"]');
  await page.click('[data-color="green"]');
  await page.waitForSelector('.my-tag[data-tone=green]');
  await page.click("[data-new-color]");
  await page.click('[data-color="blue"]');
  await addTag(page,"周五 晚");
  await addTag(page,"A|B");
  assert.equal(await page.isVisible("#label-name"),true);
  assert.equal(await page.textContent(".personal-summary [data-open]"),"+1");
  for (let i=3; i<maxTags; i++) await addTag(page,"额外"+i);
  assert.equal(await page.isVisible("#label-name"),false);
  for (let i=maxTags-1; i>=3; i--) {
    const selector = '[data-remove-tag="'+i+'"]';
    await click(page,selector);
    await page.waitForSelector(selector,{state:"detached"});
  }
  await click(page,"[data-remove-tag='2']");
  await page.waitForSelector("[data-remove-tag='2']",{state:"detached"});
  await addTag(page,"<b>自己</b>");
  assert.equal(await page.locator(".my-tags b").count(),0);
  await page.click('[data-create="list"]');
  const title = '周末开桌 <&> " 🍵';
  const description = "想玩清单 <b>🎲</b>\n早点到的朋友先选。";
  await page.fill("#board-description","玩".repeat(141));
  await page.fill("#board-name",title);
  await page.click("#manage [type=submit]");
  await page.waitForSelector("#manage .form-error:not([hidden])");
  assert.match(await page.textContent("#manage .form-error"),/140/);
  await page.fill("#board-description",description);
  assert.equal(await page.textContent("#intro-length"),[...description].length + " / 140");
  await saveName(page,title);
  await page.click("#mine");
  await waitTiles(page,1);
  assert.equal(await page.textContent(".switch-board span"),title);
  assert.equal(await page.textContent(".board-description"),description);
  assert.equal(await page.locator(".board-description b").count(),0);
  await page.locator(".record").nth(1).dragTo(page.locator(".band"));
  await waitTiles(page,2);
  const card = id => page.locator('.record[data-id="'+id+'"]');
  const actionText = id => card(id).locator(".assign").textContent();
  assert.equal(await actionText(a),"已加入");
  assert.equal(await actionText(b),"已加入");
  assert.equal(await actionText(c),"加入清单");
  // Opening the general menu must not add this game to the current list.
  await card(c).locator(".quick").click();
  await page.waitForSelector("#manage[open] #label-name");
  await addTag(page,"临时标签");
  await sheetClose(page);
  assert.equal(await actionText(c),"加入清单");
  await waitTiles(page,2);
  await tab(page,"tags");
  assert.equal(await actionText(c),"标签 1");
  await card(c).locator(".assign").click();
  assert.equal(await page.locator("#manage [data-board]").count(),0);
  await click(page,"[data-remove-tag]");
  await page.waitForSelector("[data-remove-tag]",{state:"detached"});
  await sheetClose(page);
  assert.equal(await actionText(c),"打标签");
  await tab(page,"list");
  await card(c).locator(".assign").click();
  await waitTiles(page,3);
  assert.equal(await actionText(c),"已加入");
  assert.deepEqual((await ids(page,".game-tile")).sort(),[a,b,c].sort());
  await page.click('[data-game="'+c+'"]');
  for(const active of [true,false,true]){
    await page.click("[data-cloud]");
    await page.waitForSelector('[data-cloud][aria-checked="'+active+'"]');
  }
  await sheetClose(page);
  assert.equal(await page.locator(".cloud-badge").count(),1);
  await page.reload();
  await ready(page);
  await page.click("#mine");
  await waitTiles(page,3);
  const order = await ids(page,".game-tile");
  await action(page,"more");
  await page.click("[data-rename]");
  assert.equal(await page.inputValue("#board-description"),description);
  await sheetClose(page);
  const listLink = await share(page,{type:"list",title,description,groups:[order],cloudIds:[c]});
  await action(page,"convert");
  await page.waitForSelector('[data-group="6"] [data-game]');
  assert.deepEqual(await ids(page,'[data-group="6"] [data-game]'),order);
  assert.equal(await page.locator('[data-group="6"] .cloud-badge').count(),1);
  assert.equal(await page.textContent('[data-group="5"] h3'),"论外");
  await page.locator('[data-game="'+a+'"]').dragTo(page.locator('[data-group="0"]'));
  await page.waitForSelector('[data-group="0"] [data-game]');
  await page.click('[data-game="'+b+'"]');
  await page.click('[data-rank="1"]');
  await dialogClosed(page);
  assert.deepEqual(await ids(page,'[data-group="1"] [data-game]'),[b]);
  await action(page,"more");
  await page.click("[data-rename]");
  await saveName(page,"玩过的游戏");
  await action(page,"new");
  await saveName(page,"聚会游戏");
  await waitTiles(page,0);
  assert.equal(await page.locator('#library [data-action="convert"]').count(),0);
  const pending = page.locator('[data-group="6"]');
  assert.equal(await pending.locator("h3").textContent(),"待排");
  assert.equal(await pending.locator(".tiles").textContent(),"");
  assert.ok(await pending.locator(".tiles").isVisible());
  // A saved list, another tier board and private tags must not color the
  // active board's affordance, even when all three exist for the same ID.
  for (const id of [a,b,c]) assert.equal(await actionText(id),"加入待排");
  await card(a).locator(".quick").click();
  await page.waitForSelector("#manage[open] [data-board]");
  await sheetClose(page);
  await waitTiles(page,0);
  await action(page,"switch");
  await click(page,"[data-select]");
  await waitTiles(page,3);
  assert.equal(await actionText(a),"夯");
  assert.equal(await actionText(b),"顶级");
  assert.equal(await actionText(c),"待排");
  await query(page,"id:" + b);
  assert.equal(await actionText(b),"顶级");
  await query(page,"");
  assert.equal(await actionText(a),"夯");
  await card(a).locator(".assign").click();
  await page.waitForSelector('[data-rank="0"][aria-pressed=true]');
  await sheetClose(page);
  const labels = ["必玩 <b>","","","","","不在同一个次元里🎲🎲"];
  await page.click('[data-group="5"] h3 button');
  await page.waitForSelector('[data-tier-name="5"]:focus');
  assert.equal(await page.locator('[data-tier-name]').count(),6);
  await page.fill('[data-tier-name="5"]',"云".repeat(11));
  await page.click("#manage [type=submit]");
  await page.waitForSelector("#manage .form-error:not([hidden])");
  assert.match(await page.textContent("#manage .form-error"),/10/);
  await page.fill('[data-tier-name="0"]',labels[0]);
  await page.fill('[data-tier-name="5"]',labels[5]);
  await page.click("#manage [type=submit]");
  await dialogClosed(page);
  assert.equal(await actionText(a),labels[0]);
  assert.equal(await page.locator("#library h3 b").count(),0);
  await page.click('[data-game="'+b+'"]');
  await page.click("[data-cloud]");
  await page.waitForSelector('[data-cloud][aria-checked=true]');
  assert.equal(await page.textContent('[data-rank="5"]'),labels[5]);
  await page.click('[data-rank="5"]');
  await dialogClosed(page);
  await page.waitForSelector('[data-group="5"] .cloud-badge');
  assert.equal(await actionText(b),labels[5]);
  const tier = {type:"tier", title:"玩过的游戏", groups:[[a],[],[],[],[],[b],[]],labels,cloudIds:[b]};
  const tierLink = await share(page,tier);
  assert.equal(await page.textContent('#library [data-action="convert"]'),"转为清单");
  await action(page,"convert");
  await page.waitForSelector('#library .bands.list');
  assert.equal(await page.textContent(".switch-board span"),tier.title);
  assert.deepEqual(await ids(page,".game-tile"),[a,b,c]);
  assert.equal(await actionText(c),"已加入");
  await click(page,"#saved-note button");
  await page.waitForSelector('#library .bands.tier');
  assert.equal(await page.textContent(".switch-board span"),tier.title);
  assert.equal(await actionText(a),labels[0]);
  assert.equal(await actionText(c),"待排");
  await tab(page,"list");
  await waitTiles(page,3);
  assert.equal(await page.textContent(".switch-board span"),title);
  assert.deepEqual(await ids(page,".game-tile"), order);
  await tab(page,"tags");
  await page.click('[data-tag-color="想玩"]');
  assert.equal(await page.getAttribute('[data-color=green]',"aria-pressed"),"true");
  await page.click('[data-color="rose"]');
  await dialogClosed(page);
  await page.locator('[data-filter-mine="想玩"]').click();
  await ready(page);
  assert.equal(await page.inputValue("#query"),"@想玩");
  assert.deepEqual(await ids(page,".record"),[a]);
  await query(page,"rp2 120m !x");
  await page.click("#mine");
  await tab(page,"tags");
  await click(page,'[data-filter-mine="想玩"]');
  await ready(page);
  assert.equal(await page.inputValue("#query"),"rp2 120m !x @想玩");
  assert.deepEqual(await ids(page,".record"),[a]);
  await query(page,"rp2 120m !x 我的:想玩");
  await click(page,".record [data-open]");
  await click(page,'#detail [data-personal-filter="想玩"]');
  await ready(page);
  assert.equal(await page.inputValue("#query"),"rp2 120m !x");
  await page.fill("#query","@周");
  await click(page,"#suggestions [data-hint]");
  assert.equal(await page.inputValue("#query"),'@"周五 晚"');
  await query(page,"@想玩 !x");
  assert.deepEqual(await ids(page,".record"),[a]);
  await page.reload();
  await ready(page);
  await page.waitForSelector(".record .quick.saved");
  assert.deepEqual(await ids(page,".record"),[a]);
  await page.waitForSelector('.record [data-personal-filter="想玩"][data-tone=rose]');
  await page.click(".personal-summary [data-open]");
  assert.equal(await page.locator("#detail [data-personal-filter]").count(),3);
  assert.equal(await page.getAttribute('#detail [data-personal-filter="想玩"]',"data-tone"),"rose");
  await page.click("#detail [data-labels]");
  await page.click('[data-remove-tag="0"]');
  await page.waitForSelector("#label-name");
  await sheetClose(page);
  await page.click("#detail .close");
  await ready(page);
  assert.deepEqual(await ids(page,".record"),[]);
  await page.click("#mine");
  await action(page,"backup");
  const text = await clipboard(page,"#export-copy");
  const json = (await download(page,"#export-file")).toString("utf8");
  assert.equal(text,json);
  const original = parseBackup(text);
  assert.equal(original.boards.length,3);
  assert.deepEqual([...original.tagColors],[["周五 晚","blue"]]);
  assert.deepEqual(original.tags.get(a),["周五 晚","<b>自己</b>"]);
  await page.fill("#import-text",'{ "incomplete": ');
  await page.click("#import-paste");
  await page.waitForSelector("#manage .form-error:not([hidden])");
  assert.equal(text,await clipboard(page,"#export-copy"));
  await sheetClose(page);
  console.log("多份清单和夯拉榜、拖放、点选、改名、双向转换和撤销、个人标签配色与持久化通过");

  const recipient = await open(tierLink,true);
  await waitTiles(recipient,2);
  assert.equal(await recipient.locator('[data-group="6"],[data-game="'+c+'"],[data-action="labels"]').count(),0);
  assert.equal(await recipient.textContent('[data-group="5"] h3'),labels[5]);
  assert.equal(await recipient.locator('[data-group="5"] .cloud-badge').count(),1);
  assert.equal(await recipient.locator("#library h3 b").count(),0);
  assert.equal(await recipient.locator("#library .band").count(),6);
  assert.equal(await share(recipient,tier),tierLink);
  assert.equal(new URL(recipient.url()).hash,new URL(tierLink).hash);
  assert.equal(await recipient.locator('#library [data-action="convert"]').count(),0);
  assert.equal(await recipient.locator('[data-game][draggable="true"]').count(),0);
  assert.equal(await recipient.evaluate(()=>localStorage.getItem("bbgs-revision")),null);
  await click(recipient,".game-tile");
  await recipient.waitForSelector("#detail[open]");
  assert.equal(await recipient.locator("#detail [data-personal-filter]").count(),0);
  await recipient.click("#detail .close");
  await action(recipient,"copy");
  await recipient.waitForSelector(".switch-board");
  assert.equal(new URL(recipient.url()).hash,"");
  await action(recipient,"convert");
  await recipient.waitForSelector("#library .bands.list");
  await recipient.reload();
  await ready(recipient);
  await recipient.click("#mine");
  await recipient.waitForSelector("#library .bands.list");
  assert.deepEqual(await ids(recipient,".game-tile"),[a,b]);
  await tab(recipient,"tier");
  await recipient.click('[data-game="'+b+'"]');
  await recipient.click('[data-rank="4"]');
  await recipient.waitForSelector('[data-group="4"] .game-tile');
  await recipient.goto(listLink);
  await recipient.waitForSelector(".read-only");
  assert.equal(await recipient.textContent(".board-description"),description);
  assert.equal(await recipient.locator(".board-description b").count(),0);
  assert.equal(await recipient.locator('[data-game="'+c+'"] .cloud-badge').count(),1);
  await action(recipient,"copy");
  await recipient.waitForSelector(".switch-board");
  await action(recipient,"backup");
  const own = parseBackup(await clipboard(recipient,"#export-copy"));
  assert.equal(own.tags.size,0);
  assert.equal(own.tagColors,undefined);
  assert.deepEqual(own.boards.map(b=>b.type),["tier","list","list"]);
  assert.deepEqual(own.boards[0].groups[4],[b]);
  assert.deepEqual(own.boards[0].labels,labels);
  assert.deepEqual(own.boards[1].groups,[[a,b]]);
  assert.deepEqual(own.boards[1].cloudIds,[b]);
  assert.equal(own.boards[2].description,description);
  assert.equal(own.boards[1].title,tier.title);
  assert.notEqual(own.boards[1].id,own.boards[2].id);
  await recipient.setInputFiles('#manage [type=file]',{name:"test.json",mimeType:"application/json",buffer:Buffer.from(text)});
  await recipient.waitForSelector("#replace",{state:"attached"});
  assert.equal(await recipient.isDisabled("#replace"),true);
  await click(recipient,"#manage details summary");
  await recipient.check("#manage input[type=checkbox]");
  await recipient.click("#replace");
  await dialogClosed(recipient);
  await action(recipient,"backup");
  assert.deepEqual(parseBackup(await clipboard(recipient,"#export-copy")),original);
  await recipient.fill("#import-text",text);
  await recipient.click("#import-paste");
  await recipient.click("#merge");
  await dialogClosed(recipient);
  await action(recipient,"backup");
  assert.deepEqual(parseBackup(await clipboard(recipient,"#export-copy")),original);
  await sheetClose(recipient);
  await action(recipient,"pick");
  await click(recipient,"#picking button");
  await action(recipient,"more");
  await recipient.click("[data-delete]");
  await recipient.click("[data-confirm]");
  await dialogClosed(recipient);
  await click(recipient,"#saved-note button");
  await waitTiles(recipient,3);
  await action(recipient,"close");
  await recipient.goto(base+"#s=bad");
  await recipient.waitForSelector("#manage[open]");
  assert.match(await recipient.textContent("#manage-title"),/无法打开/);
  await checkSplitView();
  assert.ok(!trace.some(req=>req.includes("#") || req.includes("想玩") || req.includes("周五")));
  assert.deepEqual(errors,[]);
  console.log("链接与 PNG、手机只读分享、另存副本、导入导出、删除撤销及错误恢复通过");
} catch (error) {
  if (last && !last.isClosed()) {
    console.error(await last.evaluate(()=>[location.hash,document.body.innerText.slice(-470)]));
    if (process.env.DEBUG_SHOT) await last.screenshot({path:process.env.DEBUG_SHOT});
  }
  throw error;
} finally {
  await browser.close();
  server?.closeAllConnections();
  server?.close();
}
