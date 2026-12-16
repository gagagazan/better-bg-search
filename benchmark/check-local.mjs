// Exercise the real IndexedDB transaction, two tabs, touch drag and fallback
// paths using isolated browser profiles. Never read the system clipboard.
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {serve} from "../web/serve.mjs";
import {createBoard,parseBackup,serialize} from "../web/collection.js";

const server = await serve("dist");
const url = "http://127.0.0.1:" + server.address().port + "/";
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE || undefined});
const problems = [];
const ready = page => page.waitForSelector('html[data-index=full] #results[aria-busy=false]',{state:"attached"});
async function session() {
  const ctx = await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:"reduce"});
  ctx.setDefaultTimeout(6000);
  await ctx.route("**/*",route => {
    const req = route.request();
    if (req.url().startsWith(url) && req.method() === "GET") return route.continue();
    // Exercise the linked-cover build without making external requests.
    if (req.method() === "GET" && req.resourceType() === "image" && new URL(req.url()).origin === "https://cf.geekdo-images.com")
      return route.abort();
    problems.push("非本机静态读取 " + req.url());
    return route.abort();
  });
  await ctx.addInitScript(() => {
    window.addEventListener("storage", event => {
      if (window.pauseUpdates) event.stopImmediatePropagation();
    });
    Object.defineProperty(navigator,"clipboard",{value:undefined});
    document.execCommand = () => false;
  });
  return ctx;
}
async function pageIn(ctx, query = "") {
  const page = await ctx.newPage();
  page.on("pageerror",error => problems.push(error.message));
  await page.goto(url + (query ? "#q=" + encodeURIComponent(query) : ""));
  await ready(page);
  return page;
}
const one = (page,sel) => page.locator(sel).first();
const tap = (page,sel) => one(page,sel).tap();
const waitClose = page => page.waitForSelector("#manage",{state:"hidden"});
const choose = (page,action) => tap(page,'#library [data-action="' + action + '"]');
async function name(page,title) {
  await page.fill("#board-name",title);
  await page.press("#board-name","Enter");
  await waitClose(page);
}
async function overview(page) {
  await choose(page,"backup");
  await tap(page,"#export-copy");
  await page.waitForSelector("#export-text");
  const selected = await page.locator("#export-text").evaluate(el => el.value.slice(el.selectionStart,el.selectionEnd));
  assert.match(await page.textContent("#manage .feedback"),/手动复制/);
  const data = parseBackup(selected);
  await tap(page,"#manage .close");
  return data;
}
async function touchDrag(page, source, target, edge) {
  const cdp = await page.context().newCDPSession(page);
  const point = async selector => {
    const {x,y,width,height} = await one(page,selector).boundingBox();
    return {x:x+width/2,y:y+height/2};
  };
  const a = await point(source);
  const dispatch = (type,...touchPoints) => cdp.send("Input.dispatchTouchEvent",{type,touchPoints});
  await dispatch("touchStart",a);
  if (edge) {
    // A stationary finger at the visible scroll boundary must keep moving
    // the contents, even while there are no further pointer events.
    const y = (await one(page,edge === "down" ? ".shelf-foot" : ".shelf-body").boundingBox()).y;
    await dispatch("touchMove",{x:a.x,y:y+(edge === "down" ? -8 : 8)});
    await page.waitForFunction(dir=>{
      const body = document.querySelector(".shelf-body");
      return body.scrollHeight > body.clientHeight + 60 && (dir === "up" ?
        body.scrollTop < 1 : body.scrollTop+body.clientHeight >= body.scrollHeight-1);
    },edge);
    await dispatch("touchMove",await point(target));
  } else {
    const b = await point(target);
    for (let i=1;i<=14;i++) await dispatch("touchMove",{x:a.x+(b.x-a.x)*i/14,y:a.y+(b.y-a.y)*i/14});
  }
  await dispatch("touchEnd");
  await cdp.detach();
}
let current;
try {
  const ctx = await session();
  const a = current = await pageIn(ctx);
  const game = Number(await one(a,".record").getAttribute("data-id"));
  await tap(a,"#mine");
  await tap(a,"[data-tab=tier]");
  await choose(a,"pick");
  await name(a,"朋友聚会");
  const first = one(a,".record");
  assert.equal(await first.locator(".assign").textContent(),"加入待排");
  await tap(a,".quick");
  await a.waitForSelector("#manage[open] [data-create=list]");
  await tap(a,"#manage .close");
  assert.equal(await first.locator(".assign").textContent(),"加入待排");
  await tap(a,".assign");
  await a.waitForSelector("#saved-note");
  assert.equal(await first.locator(".assign").textContent(),"待排");
  // Opening an already-added card reuses the result title synchronously.
  // A worker lookup here could leave the menu bound to a stale board.
  await a.evaluate(() => {
    window.waitingForTitles = 0;
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function(message,...args) {
      if (message.type === "resolve") window.waitingForTitles++;
      return post.call(this,message,...args);
    };
  });
  await tap(a,".assign");
  await a.waitForSelector("#manage [data-remove]");
  assert.equal(await a.evaluate(()=>window.waitingForTitles),0);
  await tap(a,"#manage .close");
  await tap(a,"#picking button");
  await a.waitForSelector('[data-group="6"] .game-tile:not([data-resolving])');
  await touchDrag(a,'.game-tile .book-pic','[data-group="0"] .tiles');
  await a.waitForSelector('[data-group="0"] .game-tile');
  assert.equal(await a.isVisible("#manage"),false);
  assert.equal(await a.locator(".floating-pic").count(),0);
  await a.setViewportSize({width:320,height:568});
  for (const [edge,group] of [["down",6],["up",0]]) {
    await touchDrag(a,".game-tile .book-pic",'[data-group="'+group+'"] .tiles',edge);
    await a.waitForSelector('[data-group="'+group+'"] .game-tile');
  }
  await a.setViewportSize({width:390,height:844});
  const initial = await overview(a);
  assert.deepEqual(initial.boards[0].groups, [[game],[],[],[],[],[],[]]);
  console.log("首次添加、手机拖动及剪贴板不可用时的文本导出通过");

  const b = current = await pageIn(ctx);
  await tap(b,"#mine");
  await b.waitForSelector('[data-group="0"] .game-tile');
  await tap(a,".game-tile");
  await tap(a,'[data-rank="2"]');
  await b.waitForSelector('[data-group="2"] .game-tile');
  await tap(b,".game-tile");
  await tap(b,"[data-organize]");
  await tap(b,"[data-create=list]");
  await tap(b,"[data-color=red]");
  await name(b,"已玩");
  await tap(a,"[data-tab=list]");
  await a.waitForSelector('[data-filter-mine="已玩"]');
  await tap(a,'[data-filter-mine="已玩"]');
  await ready(a);
  assert.equal(await a.textContent("#count b"),"1");
  // Simulate an available database with a cleared or unavailable presence hint.
  await a.evaluate(()=>localStorage.removeItem("bbgs-revision"));
  const total = await a.evaluate(()=>JSON.parse(document.querySelector("#config").textContent).meta.total);
  for (const [query,expected] of [["清单:已玩",1],["！＠已玩",total-1],["我的:已玩",1],["我的標籤:已玩",1],["個人標籤!=已玩",total-1]]) {
    const recovered = current = await pageIn(ctx,query);
    assert.equal(Number((await recovered.textContent("#count b")).replaceAll(",","")),expected,query);
    await recovered.close();
  }

  // Pause only B's storage notifications, so its write must fail the revision
  // check in IndexedDB even though the editor itself has seen no remote event.
  current = b;
  await b.evaluate(()=>{ window.pauseUpdates = true; });
  await tap(b,".game-tile");
  await b.waitForSelector("#manage[open] [data-rank]");
  await tap(a,"#mine");
  await tap(a,"[data-tab=tier]");
  await tap(a,".game-tile");
  await tap(a,'[data-rank="4"]');
  await a.waitForSelector('[data-group="4"] .game-tile');
  await tap(b,'[data-rank="3"]');
  await b.waitForSelector('[data-group="4"] .game-tile');
  const actual = await overview(b);
  assert.deepEqual(actual.boards[0].groups,[[],[],[],[],[game],[],[]]);
  assert.deepEqual(actual.boards[1].groups,[[game]]);
  assert.equal(actual.boards[1].color,"red");
  await ctx.close();
  console.log("跨页变动、清单恢复和冲突保护通过");

  const many = await session();
  const pick = current = await pageIn(many);
  await tap(pick,"#mine");
  await choose(pick,"backup");
  const boards = Array.from({length:1000},(_,i)=>createBoard("list","AA"+i,[500000+i]));
  boards.push(createBoard("list","已眾籌",[game]),createBoard("list","桌墊",[game]));
  await pick.fill("#import-text",serialize({boards,searches:[]}));
  await tap(pick,"#import-paste");
  await tap(pick,"#merge");
  await waitClose(pick);
  await choose(pick,"switch");
  assert.equal(await pick.locator(".picker [data-select]").count(),80);
  await tap(pick,".picker [data-next]");
  assert.equal(await pick.locator(".picker [data-select]").count(),160);
  await pick.fill(".picker input","桌垫");
  assert.equal(await pick.locator(".picker [data-select]").count(),1);
  await tap(pick,"[data-select]");
  await choose(pick,"close");
  const input = pick.locator("#query");
  await input.fill("@");
  await pick.waitForSelector('#suggestions [aria-setsize="1002"]');
  for (const [key,expected] of [["ArrowUp",1001],["ArrowDown",0],["ArrowUp",1001]]) {
    await input.press(key);
    assert.equal(await input.getAttribute("aria-activedescendant"),"hint-"+expected);
    assert.ok(await pick.locator("#suggestions button").count() <= 24);
  }
  for (let i=0;i<14;i++) await input.press("ArrowUp");
  assert.equal(await input.getAttribute("aria-activedescendant"),"hint-987");
  await input.press("Enter");
  assert.match(await input.inputValue(),/^@AA\d+$/);
  await pick.evaluate(()=>localStorage.removeItem("bbgs-revision"));
  const folded = current = await pageIn(many,"@已众筹 @桌垫");
  assert.equal(await folded.textContent("#count b"),"1");
  assert.equal(await one(folded,".record").getAttribute("data-id"),String(game));
  await many.close();
  console.log("千份清单分段渲染、键盘首尾切换和目录外繁简字互搜通过");

  const blocked = await session();
  await blocked.addInitScript(() => Object.defineProperty(window,"indexedDB",{value:undefined}));
  const page = current = await pageIn(blocked);
  await tap(page,".quick");
  assert.match(await page.textContent("#manage .warning"),/暂存在本页/);
  await tap(page,'[data-create="list"]');
  await tap(page,"[data-color=amber]");
  await name(page,"临时清单");
  await tap(page,"#mine");
  const snapshot = await overview(page);
  assert.equal(snapshot.boards[0].color,"amber");
  assert.deepEqual(snapshot.boards[0].groups,[[game]]);
  await page.reload();
  await ready(page);
  assert.equal(await page.locator(".quick.saved").count(),0);
  assert.deepEqual(problems,[]);
  console.log("存储受限时有明确提示、可导出、无伪持久化");
} catch (error) {
  if (current && !current.isClosed()) console.error(await current.evaluate(()=>document.body.innerText.slice(-320)));
  throw error;
} finally {
  await browser.close();
  server.closeAllConnections();
  server.close();
}
