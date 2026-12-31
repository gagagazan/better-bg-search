// Offline Chromium smoke test. Pass --output <directory> to inspect the PNGs,
// or --scan to check the actual pixels with macOS Vision (zbarimg on Linux).
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {mkdir, mkdtemp, readFile, rm, writeFile} from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {parseArgs} from "node:util";
import {uiBrowser} from "./ui-browser.mjs";

const {values:{scan, output, gate}} = parseArgs({options:{gate:{type:"boolean"},scan:{type:"boolean"},output:{type:"string"}}});
if (gate && scan) throw new Error("--scan requires the full QR suite");
const browser = await uiBrowser();
const base = "http://preview.bbgs.test";
const images = [], fetched = [], unexpected = [];
const titles = ["夜航书局：风暴来临特别版","獭獭茶馆","北窗来信（第二版）","雾港船坞","彗星邮局","山雀驿站",
  "落雪果园","Lighthouse Ledger","流云工场","绿岛夜巡","四季棋室：终极收藏版","纸飞机密函"];
const ids = titles.map((_,i) => 340000 + i);
const pending = 987654;
const directory = output || (scan && await mkdtemp(join(tmpdir(), "bbgs-share-")));
try {
  await run();
} finally {
  await browser.close();
  if (directory && !output) await rm(directory,{recursive:true,force:true});
}

async function run() {
  const page = await browser.newPage({viewport:{width:390,height:844}, isMobile:true, hasTouch:true});
  await page.context().addCookies([{url:base,name:"secret",value:"local"}]);
  await page.route("**/*", async route => {
    const req = route.request(), url = new URL(req.url());
    if (url.origin === base && url.pathname === "/")
      return route.fulfill({contentType:"text/html", body:'<html lang="zh-CN"><meta charset="utf-8"></html>'});
    // The app loads its local collection before the optional sharing UI.
    if (url.origin === base && /^\/(?:collection|filters|render|query|han)\.js$/.test(url.pathname))
      return route.fulfill({contentType:"text/javascript", body:await readFile("web" + url.pathname)});
    if (url.origin === base && /^\/share(?:-image|-qr)?\.js$/.test(url.pathname)) {
      fetched.push(url.pathname);
      return route.fulfill({contentType:"text/javascript", body:await readFile("web" + url.pathname)});
    }
    if (url.origin === base && url.pathname === "/art.png") {
      const headers = await req.allHeaders();
      if (headers.cookie || headers.referer) unexpected.push("凭据或来源泄漏");
      return route.fulfill({contentType:"image/png", body:Buffer.from(await page.evaluate(() => window.wideBox), "base64")});
    }
    if (url.href === "https://covers.invalid/blocked.png") return route.fulfill({status:403});
    unexpected.push(url.href);
    await route.abort();
  });
  await page.goto(base + "/?variant=C#q=private");
  const secure = await page.evaluate(async () => {
    await import("./collection.js");
    window.sharing = await import("./share.js");
    const c = document.createElement("canvas"), ctx = c.getContext("2d");
    c.width = 120; c.height = 155;
    ctx.fillStyle = "#23665b"; ctx.fillRect(0,0,120,155);
    ctx.fillStyle = "#dfb36a"; ctx.beginPath(); ctx.arc(60,60,35,0,Math.PI*2); ctx.fill();
    window.art = c.toDataURL().split(",")[1];
    // A landscape game box only fills the bottom of its square image slot.
    c.width = 200; c.height = 94;
    ctx.fillStyle = "#23665b"; ctx.fillRect(0,0,c.width,c.height);
    window.wideBox = c.toDataURL().split(",")[1];
    return isSecureContext;
  });
  assert.equal(secure, false);
  if (!gate) {
    const maxShare = await page.evaluate(async () => {
      const board = {type:"list", title:"🎲".repeat(160), groups:[Array.from({length:10000},(_,i)=>0xffffffff-i)]};
      const url = await window.sharing.makeShareURL(board);
      const decoded = await window.sharing.readShareURL(url);
      return JSON.stringify(board) === JSON.stringify(decoded);
    });
    assert.equal(maxShare, true);
  }
  for (const type of ["list","tier"]) {
    for (const includeQR of [true,false]) {
      await assert.rejects(page.evaluate(async ({type,includeQR}) => {
        const ids = Array.from({length:61},(_,i)=>300000+i);
        const groups = type === "list" ? [ids] : [ids.slice(0,30),[],[],[],[],ids.slice(30),[]];
        const board = {type,title:"超过图片上限",groups};
        const url = await window.sharing.makeShareURL(board);
        await window.sharing.renderShareImage(board,new Map(),url,{includeQR});
      },{type,includeQR}), /60 款/);
    }
  }
  assert.deepEqual(fetched, ["/share.js"]);
  console.log("61 款清单和夯拉榜仅分享链接，不加载出图模块");
  const games = ids.map((id, i) => [id,{title:titles[i],id,cover:i === 1 ? "/art.png" :
    i === 0 ? "https://covers.invalid/blocked.png" : undefined}]);
  games.push([pending,{title:"待排保密游戏",cover:"https://covers.invalid/private.png"}]);
  async function check(key, board, covers = false, includeQR = true) {
    const visible = board.type === "tier" ? board.groups.slice(0,-1) : board.groups;
    const expected = {...board, groups:board.type === "tier" ? [...visible,[]] : visible};
    const shown = visible.flat();
    if (board.cloudIds) {
      expected.cloudIds = shown.filter(id => board.cloudIds.includes(id));
      if (!expected.cloudIds.length) delete expected.cloudIds;
    }
    const ratings = shown.filter(id => board.reviews?.[id]?.rating !== undefined)
      .map(id => [id,{rating:board.reviews[id].rating}]);
    if (ratings.length) expected.reviews = Object.fromEntries(ratings);
    else delete expected.reviews;
    const result = await page.evaluate(async ({board, games, covers, includeQR, downscale}) => {
      const {makeShareURL, readShareURL, renderShareImage} = window.sharing;
      const url = await makeShareURL(board);
      const catalog = new Map(games);
      const decoded = await readShareURL(url);
      // Check drawing operations as well as the link. A correct QR alone
      // cannot tell us if the human-readable text or cloud symbols are missing.
      const canvas = CanvasRenderingContext2D.prototype;
      const {fillText, stroke, fillRect} = canvas, drawn = [], marks = [], overflow = [];
      // Even the smallest QR has hundreds of square modules. Decorations may add a few.
      let squares = 0, firstCover, labelBottom = 0;
      canvas.fillRect = function(x,y,w,h) {
        if (board.type === "list" && w === this.canvas.width - 108 && h === 2 &&
            labelBottom && y - labelBottom < 24) overflow.push("文字与分隔线间距不足 " + (y - labelBottom));
        if (w === h && w > 0) squares++;
        return fillRect.call(this,x,y,w,h);
      };
      const drawImage = canvas.drawImage;
      canvas.drawImage = function(image,x,y,w,h) {
        firstCover ??= [x + w/2,y + h/2];
        return drawImage.call(this,image,x,y,w,h);
      };
      canvas.fillText = function(value, x, y, ...rest) {
        drawn.push(value);
        if (this.textAlign === "center" && this.canvas.width === 1200 && value !== "Better Board Game Search")
          labelBottom = Math.max(labelBottom, y + this.measureText(value).actualBoundingBoxDescent);
        if (board.type === "tier" && x === 127 && this.textAlign === "center" &&
            this.measureText(value).width > 130) overflow.push(value);
        return fillText.call(this,value,x,y,...rest);
      };
      canvas.stroke = function(...args) {
        if (this.strokeStyle === "#415c73" && args[0] instanceof Path2D) {
          const {a,e,f} = this.getTransform();
          marks.push([Math.round(e),Math.round(f),Math.ceil(24*a)]);
        }
        return stroke.apply(this,args);
      };
      let blob, report, progress;
      try {
        blob = await renderShareImage(board, catalog, url, {
          covers, includeQR, credit:"  桌游人 · 2026  ", onCovers:info => report = info, onProgress:(n,total) => progress = [n,total],
        });
      } finally {
        Object.assign(canvas,{fillText,stroke,fillRect,drawImage});
      }
      const image = await createImageBitmap(blob);
      const {width, height} = image;
      const pixels = document.createElement("canvas").getContext("2d",{willReadFrequently:true});
      const icons = marks.filter(([x,y,s]) => {
        pixels.drawImage(image,x,y,s,s,0,0,s,s);
        const data = pixels.getImageData(0,0,s,s).data;
        return data.some((v,i) => i % 4 === 0 && v === 65 && data[i+1] === 92 && data[i+2] === 115);
      }).length;
      let resized, sample;
      if (downscale) {
        const canvas = document.createElement("canvas");
        canvas.width = 900;
        canvas.height = Math.round(height * 900 / width);
        const ctx = canvas.getContext("2d");
        ctx.drawImage(image,0,0,canvas.width,canvas.height);
        resized = canvas.toDataURL("image/jpeg",0.82).split(",")[1];
        // On the marked landscape cover, the lower right of the cloud's
        // bounding square must overlap the artwork, never the empty space above.
        if (covers && board.cloudIds) {
          const [x,y,s] = marks[1];
          pixels.drawImage(image,x+s-2,y+s-2,1,1,0,0,1,1);
          sample = [...pixels.getImageData(0,0,1,1).data];
        } else if (covers) {
          const [x,y] = firstCover;
          sample = [...ctx.getImageData(Math.round(x * 900 / width),Math.round(y * 900 / width),1,1).data];
        }
      }
      image.close();
      const data = await new Promise(resolve => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result.split(",")[1]);
        reader.readAsDataURL(blob);
      });
      return {url, squares, board:decoded, type:blob.type, data, width, height, resized, sample, report, progress,
        quantity:drawn.find(value => /^\d+ 款$/.test(value)), ink:drawn.join("").replace(/\s/g,""), scores:drawn.filter(value => /^★ \d/.test(value)), overflow, icons};
    }, {board,games,covers,includeQR,downscale:["tier","list","tier-named","list-note","list-rated"].includes(key)});
    assert.equal(result.ink.includes("扫码查看"), includeQR, key + " 扫码提示");
    assert.equal(result.squares > 100, includeQR, key + " 二维码绘制");
    assert.ok(result.url.startsWith(base + "/#s="));
    assert.deepEqual(result.board, expected);
    assert.deepEqual(result.overflow, []);
    assert.ok(result.ink.includes("桌游人·2026"));
    assert.ok(!result.ink.includes("待排"));
    assert.equal(result.quantity, shown.length + " 款");
    assert.equal(result.ink.includes("云评"), !!expected.cloudIds);
    assert.equal(result.icons, expected.cloudIds ? expected.cloudIds.length + 1 : 0);
    assert.equal(result.ink.includes("作者评分"), !!ratings.length);
    assert.deepEqual(result.scores, ratings.map(([,r]) => "★ " + r.rating));
    assert.ok(!result.ink.includes("私人短评"));
    if (board.description) assert.ok(result.ink.includes(board.description.replace(/\s/g,"")));
    if (board.type === "tier") {
      for (const [i,name] of ["夯","顶级","人上人","NPC","拉完了","论外"].entries()) {
        const label = board.labels?.[i] || name;
        assert.ok(result.ink.includes(label.replace(/\s/g,"")),key + " 缺少档名 " + label);
      }
    }
    assert.equal(result.type, "image/png");
    assert.ok([1200,1800].includes(result.width));
    assert.ok(result.height > 400 && result.width * result.height <= 16_000_000);
    if (covers) {
      assert.deepEqual(result.sample,[35,102,91,255]);
      const total = shown.length;
      assert.deepEqual(result.report, {loaded:1, total, failed:1});
      assert.deepEqual(result.progress, [2,2]);
    }
    console.log(key, result.width + "x" + result.height, "URL", result.url.length);
    if (directory) {
      await mkdir(directory, {recursive:true});
      const filename = join(directory, key + ".png");
      await writeFile(filename, Buffer.from(result.data, "base64"));
      images.push({filename, url:result.url});
      if (result.resized) {
        const scaled = join(directory, key + "-900px.jpg");
        await writeFile(scaled, Buffer.from(result.resized, "base64"));
        images.push({filename:scaled, url:result.url});
      }
    }
  }
  const tier = {type:"tier",title:"周末聚会游戏",groups:[ids.slice(0,4),ids.slice(4,7),ids.slice(7,9),[ids[9]],[],ids.slice(10),[pending]]};
  const list = {type:"list",title:"最近想玩的桌游",groups:[ids.slice(0,7)]};
  const labels = ["愿意再开十局","Top Picks","","随缘玩","这辈子不想再开一盘了","还得再试🎲"];
  const rated = {...list,description:"周末想再开一局",cloudIds:[ids[1]],
    reviews:{[ids[0]]:{rating:0,comment:"私人短评"},[ids[1]]:{rating:8.5},
      [ids[2]]:{comment:"私人短评"},[ids[6]]:{rating:10}}};
  if (!scan) {
    await check("list-rated-no-qr",rated,false,false);
    await check("tier-no-qr",tier,false,false);
  }
  if (gate) {
    await check("list-rated",rated,true);
    assert.deepEqual(unexpected, []);
    return;
  }
  await check("tier",tier,true);
  await check("list",list);
  await check("list-ten",{...list,title:"年度最喜爱 Solo 桌游",groups:[ids.slice(0,10)]});
  await check("list-nine",{...list,title:"周末 Party Game 推荐",groups:[ids.slice(0,9)]});
  await check("list-rated",rated,true);
  await check("tier-named",{...tier,labels,cloudIds:[pending,ids[10],ids[1]]},true);
  await check("list-note",{...list,description:"先挑两盒热身，再慢慢研究长局。\n想玩的带过来，咱们轮流教。",cloudIds:[ids[0],ids[3]]});
  await check("list-max-note",{...list,description:"🎲周末一起玩桌游吧！".repeat(28)});
  await check("list-lines",{...list,description:"A\n".repeat(139)+"尾声"});
  await check("list-wide",{...list,title:"🎲".repeat(160),description:"📖".repeat(280),cloudIds:[ids[0]]});
  await check("single",{...list,title:"只有一款游戏的清单",groups:[[999999]]});
  await check("empty",{...tier,groups:[[],[],[],[],[],[],[pending]],cloudIds:[pending]});
  await check("long-title",{...list,title:"🌙春日聚会".repeat(32)});
  const many = n => ({...list,groups:[Array.from({length:n}, (_,i) => 300000+i)]});
  await check("list-60",{...many(60),reviews:{300000:{rating:0},300059:{rating:9.5}}});
  const sixty = many(60).groups[0];
  await check("tier-60",{...tier,labels:["每一次聚会都能再来玩","WWWWWWWWWW","🎲".repeat(10),"","",""],
    groups:[[sixty[0]],[],[],[],[],sixty.slice(1),[pending]],cloudIds:[300000,300059,pending]});
  const cancelled = await page.evaluate(async board => {
    const ctrl = new AbortController();
    const catalog = new Map(board.groups[0].map(id => [id, {title:"桌游",cover:"data:image/png;base64,"+window.art}]));
    const url = await window.sharing.makeShareURL(board);
    let pending = 0;
    try {
      await window.sharing.renderShareImage(board,catalog,url,{
        signal:ctrl.signal,
        onProgress:() => { pending++; ctrl.abort(); },
      });
      return false;
    } catch (err) { return err.name === "AbortError" && pending > 0 && pending <= 4; }
  },many(60));
  assert.equal(cancelled,true);
  assert.deepEqual(fetched, ["/share.js","/share-image.js","/share-qr.js"]);
  assert.deepEqual(unexpected, []);
  if (scan) {
    const paths = images.map(x => x.filename);
    const decoded = process.platform === "darwin" ? execFileSync("swift", ["-", ...paths], {encoding:"utf8", input:
      'import Foundation\nimport Vision\n' +
      'for path in CommandLine.arguments.dropFirst() {\n' +
      '  let request = VNDetectBarcodesRequest()\n' +
      '  request.symbologies = [.qr]\n' +
      '  try VNImageRequestHandler(url: URL(fileURLWithPath:path), options:[:]).perform([request])\n' +
      '  print(request.results?.first?.payloadStringValue ?? "FAIL")\n' +
      '}\n'}) : execFileSync("zbarimg", ["--quiet","--raw",...paths], {encoding:"utf8"});
    const rows = decoded.trim().split("\n");
    images.forEach(({url,filename},i) => assert.ok(rows[i] === url, filename + " 未还原原链接"));
    console.log(images.length + " 张图片均解码为原分享链接");
  }
}
