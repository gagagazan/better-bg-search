// Cold visitors must be able to read shares and get feedback from the picker
// even while the larger catalog is in flight. Hold requests instead of timing
// an arbitrary sleep or depending on a particular machine's download speed.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {join} from "node:path";
import {serve} from "../web/serve.mjs";
import {locateShelf, unpackShelf} from "../web/shelf.js";
import {mergeTop, unpackDetails} from "../web/engine.js";
import {csvRows} from "../web/list-table.js";
import {unzip} from "../web/table-zip.js";
import {makeShareURL} from "../web/share.js";
import {uiBrowser} from "./ui-browser.mjs";

const root = process.argv[2] || "dist";
const html = await readFile(join(root,"index.html"),"utf8");
const {urls,meta,cardFiles,shelfFiles} = JSON.parse(html.match(/<script id="config" type="application\/json">(.*?)<\/script>/)[1]);
const previewKind = cardFiles ? "cards" : "shelf";
const previewPattern = new RegExp("/" + previewKind + "-");
const read = async name => JSON.parse(await readFile(join(root,urls[name])));
const topRaw = await read("top"), top = urls["top-tail"] ? mergeTop(topRaw, await read("top-tail")) : topRaw, rest = await read("rest");
if (urls["rest-extra"]) rest.extra = unpackDetails(await read("rest-extra"),rest.id.length);
const rows = [[top,Math.min(72,top.id.length-1)], [rest,rest.extra?.rows[0] ?? 0], [top,0]];
const ids = rows.map(([data,i]) => data.id[i]);
const titles = rows.map(([data,i]) => data.display?.[i] || data.name[i]);

// The default picker rolls a number in [0, details). Verify each possible
// result exactly once, including the last (possibly shorter) set of files.
async function checkFiles() {
  const missing = new Set(meta.missingDetails);
  const pool = top.id.filter((_,i) => !missing.has(i)).concat((rest.extra?.rows || []).map(i=>rest.id[i]));
  assert.equal(pool.length,meta.details);
  assert.equal(new Set(pool).size,meta.details);
  const records = new Map();
  const shelves = new Map(pool.map((id,i) => [id,(cardFiles ? i : id) % shelfFiles.count]));
  for (const data of [top,rest]) data.id.forEach((id,i) => records.set(id,data.display?.[i] || data.name[i]));
  for (let i = 0; i < (cardFiles?.count || 0); i++) {
    const cards = JSON.parse(await readFile(join(root,cardFiles.prefix + i + ".json")));
    for (const [key,[name,display,,,shelf]] of Object.entries(cards)) {
      const id = Number(key);
      assert.equal(id % cardFiles.count,i);
      assert.equal(display || name,records.get(id));
      assert.equal(shelf,shelves.get(id));
      records.delete(id);
    }
  }
  assert.equal(shelfFiles.sizes.length,shelfFiles.count);
  let slot = 0;
  for (let i = 0; i < shelfFiles.count; i++) {
    const games = unpackShelf(JSON.parse(await readFile(join(root,shelfFiles.prefix + i + ".json"))));
    assert.equal(games.length,shelfFiles.sizes[i]);
    games.forEach((game,j) => {
      assert.equal(shelves.get(game.id),i);
      shelves.delete(game.id);
      assert.deepEqual(locateShelf(shelfFiles.sizes,slot++),{group:i,index:j});
      if (!cardFiles) {
        assert.equal(game.display || game.name,records.get(game.id));
        records.delete(game.id);
      }
    });
  }
  assert.equal(records.size,0);
  assert.equal(shelves.size,0);
  console.log("分享标题与目录逐条一致，" + pool.length + " 款带详情的桌游各占一个抽取位置。");
}
await checkFiles();

const server = await serve(root);
const base = "http://127.0.0.1:" + server.address().port + "/";
const browser = await uiBrowser();
const errors = [];

async function visit(url, held, action, setup, waitUntil = "domcontentloaded") {
  const page = await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:"zh-CN"});
  page.setDefaultTimeout(4000);
  const requests = [];
  const {promise,resolve} = Promise.withResolvers();
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/*", async route => {
    const request = route.request(), href = request.url();
    // WebKit also routes local blobs when the worker reads the catalog.
    if (href.startsWith("blob:" + base)) return route.continue();
    if (!href.startsWith(base)) return route.abort();
    assert.equal(request.method(),"GET");
    const file = href.slice(base.length);
    requests.push(file);
    if (held.test(file)) await promise;
    return route.continue();
  });
  try {
    if (setup) await setup(page);
    await page.goto(url,{waitUntil});
    await action(page,resolve,requests);
  } finally {
    resolve();
    await page.close();
  }
}
const full = page => page.waitForSelector("html[data-index=full] #results[aria-busy=false]",{state:"attached"});
async function shared(type) {
  const board = type === "list" ? {type,title:"周末备选",description:"带上这几盒",groups:[ids],
    reviews:{[ids[0]]:{rating:8.5,comment:"私有短评"}}} :
    {type,title:"我的榜",groups:[[ids[0]],[ids[1]],[],[],[],[ids[2]],[]]};
  const url = await makeShareURL({...board,cloudIds:[ids[1]]},base);
  await visit(url,/\/(?:top\.|terms\.|rest(?:-extra)?\.|boxes\.|vault\.js)/,async (page,release,requests) => {
    await page.waitForSelector('#library [data-game]:not([data-resolving])',{timeout:2000});
    await page.waitForFunction(() => !document.querySelector("#library [data-resolving]"));
    assert.deepEqual(await page.locator("#library [data-game]").evaluateAll(nodes=>nodes.map(n=>n.title)),titles);
    assert.equal(await page.textContent("#library .library-title"),board.title);
    assert.doesNotMatch(await page.innerText("#library"),/私有短评/);
    assert.equal(await page.locator("#library .cloud-badge").count(),1);
    if (type === "list") assert.match(await page.innerText("#library .book-review"),/8\.5/);
    assert.equal(requests.some(path=>path.includes("#") || path.includes("?")),false);
    assert.ok(!requests.some(path=>path.endsWith("/vault.js")),"只读分享无须打开本地库");
    assert.ok(!requests.some(path=>/\/(?:(top|terms|rest(?:-extra)?|boxes|credits(?:-front)?)\.|people-)/.test(path)),"手机只读分享无须下载检索目录或署名");
    release();
    await page.tap("#library [data-game]");
    await page.waitForSelector("#detail[open]");
    assert.equal(await page.textContent("#detail-title"),titles[0]);
    assert.ok(!requests.some(path=>/\/credits(?:-front)?\./.test(path)),"只读详情无须下载完整署名索引");
    await page.tap("#detail .close");
    await page.tap('#library [data-action="copy"]');
    await page.waitForSelector("html[data-library=local] .switch-board");
    assert.deepEqual(await page.locator("#library [data-game]").evaluateAll(nodes=>nodes.map(n=>n.title)),titles);
    assert.equal(new URL(page.url()).hash,"");
    await full(page);
  });
  if (type !== "list") return;
  // A slow but healthy small file must not start a competing catalog download.
  const one = await makeShareURL({type,title:"一款",groups:[[ids[2]]]},base);
  for (const kind of ["cards","shelf"]) {
    // With shared files the first shelf request paints the tile. Routing
    // disables the HTTP cache, so the detail re-reads that same URL.
    const pattern = kind === "cards" ? previewPattern : /\/shelf-/;
    const occurrence = kind === "shelf" && !cardFiles ? 2 : 1;
    let routed = 0, seen = 0;
    const held = {test:file => pattern.test(file) && ++routed === occurrence};
    let started;
    await visit(one,held,async (page,release,requests) => {
      if (kind === "shelf") await page.tap('#library [data-game]:not([data-resolving])');
      await started;
      await page.clock.fastForward(2200);
      release();
      if (kind === "shelf") {
        await page.waitForSelector("#detail[open]");
        assert.equal(await page.textContent("#detail-title"),titles[2]);
      } else {
        await page.waitForSelector('#library [data-game]:not([data-resolving])');
      }
      assert.ok(!requests.some(path => /\/(top|rest(?:-extra)?|boxes)\./.test(path)),"小文件还在正常传输");
    },async page => {
      await page.clock.install();
      started = page.waitForRequest(req => pattern.test(req.url()) && ++seen === occurrence);
    });
  }
  // When the card fails, the front of the catalog suffices for a top game.
  await visit(one,/^never$/,async (page,release,requests) => {
    await page.waitForSelector('#library [data-game]:not([data-resolving])');
    assert.equal(await page.getAttribute("#library [data-game]","title"),titles[2]);
    assert.ok(requests.some(path => path.includes("/top.")));
    assert.ok(!requests.some(path => /\/(rest(?:-extra)?|boxes)\./.test(path)));
    await page.tap('#library [data-action="close"]');
    await full(page);
    if (urls.boxes) await page.waitForSelector("html[data-boxes=ready]");
  },page => page.route(previewPattern,route => route.abort()));
  // A failed lookup must not permanently mark an existing game as absent.
  const retryURL = await makeShareURL({type,title:"恢复清单",groups:[[ids[1],4294967295]]},base);
  await visit(retryURL,/^never$/,async page => {
    const game = page.locator('#library [data-game="' + ids[1] + '"]');
    await page.waitForSelector("#notice button",{state:"attached"});
    await page.click('#library [data-action="copy"]');
    await page.waitForSelector("html[data-library=local] .switch-board");
    assert.equal(await game.getAttribute("title"),"BGG #" + ids[1]);
    await page.click("#notice button");
    await full(page);
    await page.waitForFunction(([id,title]) =>
      document.querySelector('#library [data-game="' + id + '"]')?.title === title,[ids[1],titles[1]]);
    await page.waitForSelector('#library [data-game="4294967295"]:not([data-resolving])');
    await page.click('#library [data-action="backup"]');
    for (const format of ["csv","xlsx"]) {
      const [file] = await Promise.all([page.waitForEvent("download"),page.click("#export-" + format)]);
      const bytes = await readFile(await file.path());
      const names = format === "csv" ? csvRows(bytes.toString())[1].slice(2,4) : await page.evaluate(xml => {
        const sheet = new DOMParser().parseFromString(xml,"application/xml");
        return [...sheet.querySelectorAll('c[r="C2"],c[r="D2"]')].map(cell => cell.textContent);
      },await unzip(bytes)("xl/worksheets/sheet1.xml"));
      assert.deepEqual(names,[titles[1],rest.name[rows[1][1]]]);
    }
  },async page => {
    await page.setViewportSize({width:1280,height:800});
    await page.route(previewPattern,route => route.abort());
    await page.route(/\/rest\./,route => route.abort(),{times:1});
  });
  // When a visitor opens details immediately the tail of the catalog may
  // still be seconds away. Check a game outside the initial ranking.
  await visit(url,/\/(?:top|rest(?:-extra)?)\./,async (page,release,requests) => {
    const id = ids[1];
    const tile = '#library [data-game="' + id + '"]:not([data-resolving])';
    await page.waitForSelector(tile);
    if (rest.extra?.rows.length) {
      await page.tap(tile);
      await page.waitForSelector("#detail[open]");
      assert.equal(await page.textContent("#detail-title"),titles[1]);
      await page.tap("#detail .close");
      assert.ok(!requests.some(path=>/\/(top|rest(?:-extra)?|boxes)\./.test(path)));
    }
    release();
    await page.tap('#library [data-action="close"]');
    await full(page);
  });
  await visit(url,previewPattern,async (page,release) => {
    await full(page);
    await page.waitForFunction(() => !document.querySelector("#library [data-resolving]"));
    assert.deepEqual(await page.locator("#library [data-game]").evaluateAll(nodes=>nodes.map(n=>n.title)),titles);
    release();
  });
  await visit(url,/^never$/,async page => {
    await page.waitForSelector('#library [data-game]:not([data-resolving])');
    await page.setViewportSize({width:1280,height:800});
    await full(page);
    await page.waitForSelector("#query");
    assert.equal(await page.textContent("#library .library-title"),board.title);
    await page.tap('#library [data-action="close"]');
    await page.waitForSelector("#results .record");
  });
  // A large board should not fan out into hundreds of requests.
  const many = top.id.slice(0,60);
  const big = await makeShareURL({type,title:"多款",groups:[many]},base);
  await visit(big,/^never$/,async (page,release,requests) => {
    await page.waitForFunction(n => document.querySelectorAll("#library [data-game]:not([data-resolving])").length === n,many.length);
    assert.ok(requests.filter(path=>previewPattern.test(path)).length<=24);
    assert.ok(!requests.some(path => /\/(rest(?:-extra)?|boxes)\./.test(path)));
    await page.tap('#library [data-action="close"]');
    await full(page);
  });
}

async function earlyTaps() {
  for (const target of ["h2 [data-open]",".grade"]) await visit(base,/\/app\.js$/,async (page,release) => {
    const q = "id:"+top.id[1];
    await page.fill("#query",q);
    await page.tap('.record[data-id="'+top.id[0]+'"] '+target);
    release();
    await page.waitForSelector("#detail[open]");
    await full(page);
    assert.equal(await page.evaluate(() => history.state.bbgsDetail),top.id[0]);
    await page.tap("#detail .close");
    await page.waitForSelector('.record[data-id="'+top.id[1]+'"]');
    assert.equal(await page.inputValue("#query"),q);
  },null,"commit");
  await visit(base,/\/app\.js$/,async (page,release) => {
    await page.locator(".record h2 [data-open]").first().tap();
    await page.tap("#draw-wait button");
    release();
    await full(page);
    assert.ok(await page.isHidden("#detail"));
  },null,"commit");
  for (const action of ["page","draw","exclude"]) await visit(base,/\/app\.js$/,async (page,release) => {
    if (action === "exclude") await page.check("#exclude");
    else await page.fill("#query","60m");
    await page.tap(action === "page" ? "#next" : "#random");
    release();
    if (action === "page") {
      await full(page);
      if (meta.total > 72) assert.equal(await page.inputValue("#jump input"),"2");
    } else {
      await page.waitForSelector("#draw[open]");
      await page.tap("#draw .draw-close");
    }
    assert.equal(await page.inputValue("#query"),action === "exclude" ? "!扩展" : "60m");
  },null,"commit");
  await visit(base,/\/app\.js$/,async (page,release) => {
    await page.fill("#query","60m");
    await page.fill("#jump input","3");
    await page.press("#jump input","Enter");
    release();
    await full(page);
    assert.equal(await page.inputValue("#query"),"60m");
    if (meta.total > 72) {
      assert.equal(await page.inputValue("#jump input"),"3");
      assert.equal(new URL(page.url()).hash,"#q=60m&page=3");
    }
  },null,"commit");
  await visit(base,/\/app\.js$/,async (page,release) => {
    const input = page.locator("#query");
    await input.focus();
    await input.evaluate(el => {
      el.dispatchEvent(new CompositionEvent("compositionstart",{bubbles:true}));
      el.value = "出版社：ai";
      el.dispatchEvent(new InputEvent("input",{bubbles:true,isComposing:true}));
    });
    release();
    await full(page);
    assert.equal(await input.inputValue(),"出版社：ai");
    assert.equal(new URL(page.url()).hash,"");
    await input.evaluate(el => {
      el.value = "出版社：艾赐魔袋";
      el.dispatchEvent(new CompositionEvent("compositionend",{bubbles:true}));
    });
    assert.equal(await input.inputValue(),"出版社:艾赐魔袋");
    assert.equal(new URLSearchParams(new URL(page.url()).hash.slice(1)).get("q"),"出版社:艾赐魔袋");
  },null,"commit");
  await visit(base,/\/app\.js$/,async (page,release) => {
    await page.tap("#help");
    await page.waitForSelector("#draw-wait:not([hidden])");
    await page.tap("#draw-wait button");
    await page.fill("#query","60m");
    await page.press("#query","Enter");
    await page.check("#exclude");
    await page.tap('[data-filter="players"]');
    release();
    await page.waitForSelector('#popup[data-kind="players"]:visible');
    assert.equal(await page.isVisible("#guide"),false);
    assert.equal(await page.inputValue("#query"),"60m !扩展");
  },null,"commit");
  await visit(base,/\/top\./,async (page,release) => {
    await page.tap("#next");
    assert.equal(new URL(page.url()).hash,"#page=2");
    release();
    await full(page);
    assert.equal(await page.inputValue("#jump input"),"2");
  });
}

async function tapDraw() {
  // The pre-rendered homepage can receive a real tap before app.js arrives.
  await visit(base,/\/app\.js$/,async (page,release) => {
    await page.tap("#random",{timeout:1500});
    await page.tap("#draw-wait button");
    assert.equal(await page.getAttribute("#random","aria-busy"),null);
    await page.tap("#random");
    await page.waitForSelector("#draw-wait:not([hidden])");
    release();
    await page.waitForSelector("#draw[open]");
    await page.tap("#draw .draw-close");
    await full(page);
  },null,"commit");
  await visit(base,/\/(?:top|rest(?:-extra)?)\./,async (page,release) => {
    await page.tap("#random");
    await page.waitForSelector("#draw[open]",{timeout:2000});
    const first = await page.textContent("#draw-title");
    assert.ok(first && !first.startsWith("BGG #"));
    assert.notEqual(await page.getAttribute("html","data-index"),"full");
    await page.tap(".draw-skip");
    await page.tap(".draw-another");
    await page.waitForSelector('#draw[data-phase="playing"]');
    await page.tap(".draw-skip");
    await page.tap(".draw-details");
    await page.waitForSelector("#detail[open]");
    release();
    await full(page);
  });
  await visit(base,/(?:\/top\.|\/rest(?:-extra)?\.|\/draw\.js)/,async (page,release,requests) => {
    await page.waitForSelector("#random:enabled");
    assert.ok(!requests.some(s=>s.endsWith("/draw.js") || s.endsWith("/share.js") || /\/(cards|shelf)-/.test(s)));
    await page.tap("#random");
    await page.waitForSelector('#random[aria-busy="true"]',{timeout:750});
    await page.waitForSelector("#draw-wait:not([hidden])",{timeout:750});
    assert.ok(requests.some(s=>s.endsWith("/draw.js")),"数据等待期间并行加载书架");
    release();
    await page.waitForSelector("#draw[open]");
    assert.equal(await page.locator("#random[aria-busy=true]").count(),0);
    await page.tap("#draw .draw-close");
    await full(page);
  });
  await visit(base,/\/draw\.js/,async (page,release) => {
    await full(page);
    await page.tap("#random");
    await page.tap("#draw-wait button");
    release();
    await full(page);
    await page.waitForSelector("#random:enabled");
    await page.tap("#help");
    await page.tap("#guide .close");
    assert.equal(await page.locator("dialog[open]").count(),0);
    await page.tap("#random");
    await page.waitForSelector("#draw[open]");
  });
  await visit(base,/\/shelf-/,async (page,release) => {
    await page.tap("#random");
    await full(page);
    await page.waitForSelector("#draw[open]",{timeout:1500});
    release();
  });
  // A draw module can hang without raising an import error.
  await visit(base,/\/draw\.js$/,async (page,release) => {
    await full(page);
    await page.tap("#random");
    await page.waitForSelector("#detail[open] #detail-title");
    assert.equal(await page.locator("#draw[open]").count(),0);
    release();
    await page.tap("#detail .close");
    await page.tap("#random");
    await page.waitForSelector("#draw[open]");
  });
  // Simulate missing capabilities, not just a user-agent string.
  for (const limitation of ["modal","canvas","worker"]) {
    await visit(base,/^never$/,async page => {
      await full(page);
      await page.tap("#random");
      if (limitation !== "canvas") {
        await page.waitForSelector("#draw[open] canvas");
        await page.tap("#draw .draw-skip");
        await page.tap("#draw .draw-details");
      }
      await page.waitForSelector("#detail[open] #detail-title");
      await page.tap("#detail .close");
      assert.equal(await page.locator("dialog[open]").count(),0);
    },page => page.addInitScript(mode => {
      if (mode === "modal") {
        delete HTMLDialogElement.prototype.showModal;
        delete HTMLDialogElement.prototype.close;
        delete Array.prototype.at;
      } else if (mode === "worker") {
        window.Worker = class { constructor() { throw new DOMException("Blocked","SecurityError"); } };
      } else {
        delete window.ResizeObserver;
        HTMLCanvasElement.prototype.getContext = () => null;
      }
    },limitation));
  }
}

try {
  // The static header should advertise the tools even before app.js registers them.
  await visit(base,/\/app\.js$/,async (page,release,requests) => {
    const guide = page.locator('#site a[href="./llms.txt"]');
    await guide.waitFor({state:"attached"});
    const snapshot = await page.locator("#site").ariaSnapshot();
    assert.match(snapshot,/link "WebMCP .*bbgs_search.*BGG ID.*匹配数.*资料不足数.*筛选链接.*llms\.txt.*bbgs_preview_list.*bbgs_prepare_list_import/);
    assert.ok(snapshot.indexOf("bbgs_search") < snapshot.indexOf("combobox"));
    assert.match(snapshot,/\/url: \.\/llms\.txt/);
    assert.ok(await guide.evaluate(link => {
      const style = getComputedStyle(link);
      return link.tabIndex === -1 && style.position === "absolute" &&
        style.clipPath === "inset(50%)" && style.pointerEvents === "none";
    }));
    release();
    await full(page);
    assert.equal(requests.includes("llms.txt"),false);
  },null,"commit");
  if (urls["rest-extra"]) {
    // A missing shard must never promote a partial catalog to full.
    await visit(base + "#q=rp2+60m+%21x", /rest-extra\./, async (page,release,requests) => {
      await page.waitForSelector("html[data-index=top] #results h2");
      await page.waitForFunction(() => performance.getEntriesByType("resource")
        .some(r => r.name.includes("/rest.")));
      assert.ok(requests.some(path => path.includes("/rest-extra.")));
      assert.ok(requests.some(path => path.includes("/rest.")));
      release();
      await full(page);
    });
    await visit(base, /a^/, async page => {
      const retry = page.getByRole("button",{name:"重新加载",exact:true});
      await retry.waitFor();
      assert.notEqual(await page.locator("html").getAttribute("data-index"),"full");
      await retry.click();
      await full(page);
    },page => page.route("**/rest-extra.*.json",route => route.abort(),{times:1}));
  }
  if (urls.credits && meta.credits.designer) {
    // Search first so the worker has names but the reader has no cached pack.
    const credits = await read(urls["credits-front"] ? "credits-front" : "credits");
    const [id] = credits.names[credits.designer.find(Boolean)[0]];
    await visit(base+"#q=d:%23"+id,/^never$/,async (page,release,requests) => {
      await full(page);
      await page.waitForSelector("html[data-credits=ready] .record");
      await page.context().setOffline(true);
      await page.waitForFunction(() => !navigator.onLine);
      await page.click("#picker");
      await page.click('[data-pick="D"]');
      await page.waitForSelector('#reader [data-credit-id="' + id + '"]');
      assert.ok(!requests.some(file => file.includes("/people-")));
    },page => page.setViewportSize({width:1280,height:800}));
  }
  const select = process.argv[3];
  if (select !== "draw") {
    await shared("list");
    await shared("tier");
    console.log("清单、夯拉榜在检索索引和本地库未就绪时可读，详情和存副本通过。");
  }
  if (select !== "share") {
    await earlyTaps();
    await tapDraw();
    console.log("手机点随机后立即反馈，目录和书架可并行加载。");
  }
  assert.deepEqual(errors,[]);
} finally {
  await browser.close();
  server.closeAllConnections();
  server.close();
}
