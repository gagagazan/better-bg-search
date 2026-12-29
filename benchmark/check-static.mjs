// Two loopback origins exercise the real cross-origin preload, Brotli decoding
// and browser worker. Only the temporary test context uses a self-signed cert.
import {unpackDetails} from "../web/engine.js";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {existsSync} from "node:fs";
import {mkdir, mkdtemp, readdir, readFile, rm, symlink} from "node:fs/promises";
import {createServer} from "node:https";
import {join, resolve, basename} from "node:path";
import {brotliDecompressSync} from "node:zlib";
import {chromium} from "playwright";
import {hash, serve} from "../web/serve.mjs";

const manifest = resolve(existsSync(".data/current.json") ? ".data/current.json" : ".data/preview.json");
await mkdir(".benchmark",{recursive:true});
const output = await mkdtemp(".benchmark/static-check-");
let server, browser, storage;
try {
  const files = new Map(), calls = [], errors = [], prints = [];
  let cover;
  const key = join(output,"test.key"), cert = join(output,"test.crt");
  execFileSync("openssl",["req","-x509","-newkey","rsa:2048","-nodes","-days","1","-subj","/CN=127.0.0.1",
    "-keyout",key,"-out",cert],{stdio:"ignore"});
  storage = createServer({key:await readFile(key),cert:await readFile(cert)}, (req,res) => {
    const url = new URL(req.url,base).href;
    const body = files.get(url), headers = req.headers;
    if (url.startsWith(covers) && req.method === "GET") {
      const id = url.slice(covers.length);
      if (!/^\d+\.webp$/.test(id) || headers.cookie || headers.referer || headers.authorization)
        errors.push(url);
      if (headers.origin) {
        if (headers.origin !== origin) errors.push(url);
        prints.push(id);
        if (prints.length === 1) return res.writeHead(503,{"Access-Control-Allow-Origin":origin}).end();
      }
      res.writeHead(200,{"Access-Control-Allow-Origin":origin, "Content-Type":"image/webp",
        "Cache-Control":"no-store","Vary":"Origin"});
      return res.end(cover);
    }
    if (!body || req.method!=="GET") return res.writeHead(404).end();
    calls.push(url);
    if (headers.origin!==origin || headers.cookie || headers.referer || headers.authorization) errors.push(url);
    res.writeHead(200,{"Access-Control-Allow-Origin":origin, "Content-Type":"application/json",
      "Content-Encoding":"br","Content-Length":body.length, "Cache-Control":"public,max-age=31536000,immutable"});
    res.end(body);
  });
  await new Promise((ok,fail)=>storage.once("error",fail).listen(0,"127.0.0.1",ok));
  const base = "https://127.0.0.1:" + storage.address().port + "/bgg/";
  const covers = base + "covers/";
  await mkdir(join(output,".benchmark"));
  await mkdir(".benchmark/web-cache",{recursive:true});
  await symlink(resolve(".benchmark/web-cache"),join(output,".benchmark/web-cache"),"dir");
  execFileSync(process.execPath,[resolve("web/build.mjs"),"--manifest",manifest,"--data-url",base,"--cover-url",covers,"--site-url","https://example.org"],{
    cwd:output,env:{...process.env,PYTHONPATH:resolve(".")},stdio:"inherit"
  });
  const root = join(output,"dist"), bucket = join(output,".data/web-r2");
  const {urls,sizes,meta} = JSON.parse(await readFile(join(output,".benchmark/web-dist.json")));
  const html = await readFile(join(root,"index.html"),"utf8");
  assert.doesNotMatch(html,/previewHost|192\.168\./);
  const help = await readFile(join(root,"llms.txt"),"utf8");
  assert.match(help,/^# BBGS/);
  assert.doesNotMatch(help,/localhost|127\.0\.0\.1|192\.168\.|file:\/\//);
  const headers = await readFile(join(root,"_headers"),"utf8");
  assert.equal(headers.match(/Link: <\.\/llms\.txt>; rel="describedby"/g)?.length,2);
  const [bundle] = await readdir(join(root,"assets"));
  const code = await readFile(join(root,"assets",bundle,"app.js"),"utf8");
  assert.doesNotMatch(html+code,/cf\.geekdo-images\.com|file:\/\/|\.sqlite|\.data\/|\.benchmark\//);
  assert.match(headers,/^\/\n +Cache-Control: no-cache/m);
  assert.ok(headers.includes("/assets/" + bundle + "/*\n  Cache-Control: public, max-age=31536000, immutable"));
  assert.doesNotMatch(headers,/^\/assets\/\*/m);
  assert.doesNotMatch(await readFile(join(root,"404.html"),"utf8"),/<script/i);
  assert.deepEqual((await readdir(root)).sort(),["404.html","_headers","assets","guides","index.html","llms.txt","robots.txt","sitemap.xml"]);
  assert.ok(html.includes('<link rel="canonical" href="https://example.org/">'));
  const parts = ["top","rest","terms",...(urls["top-tail"] ? ["top-tail"] : []),...(urls["rest-extra"] ? ["rest-extra"] : []),...(meta.boxes ? ["boxes"] : []),
    ...(meta.credits ? ["credits"] : []),...(urls["credits-front"] ? ["credits-front"] : [])].sort();
  const packKey = key => /^(?:thumb|large|print|poll|relation)-/.test(key);
  assert.deepEqual(Object.keys(urls).filter(key => !packKey(key) && key !== "url-map").sort(),parts);
  assert.deepEqual(Object.keys(urls).sort(),Object.keys(sizes).sort());
  const {cardFiles,shelfFiles,creditFiles,urlMap:urlMapUrl} = JSON.parse(html.match(/<script id="config" type="application\/json">(.*?)<\/script>/)[1]);
  assert.equal(urls["url-map"],urlMapUrl);
  assert.equal(!!creditFiles,!!meta.credits);
  assert.equal((await readdir(bucket)).length, Object.keys(urls).length + (cardFiles?.count || 0) + shelfFiles.count + (creditFiles?.count || 0));
  const groups = [["shelf",shelfFiles]];
  if (cardFiles) groups.push(["cards",cardFiles]);
  if (creditFiles) groups.push(["people",creditFiles]);
  for (const [name,{count,prefix}] of groups) {
    const raw = [];
    for (let i = 0; i < count; i++) {
      const url = prefix + i + ".json";
      const body = await readFile(join(bucket,basename(url)));
      raw.push(brotliDecompressSync(body));
      files.set(url,body);
    }
    assert.equal(prefix,base + name + "-" + hash(Buffer.concat(raw)) + "-");
  }
  for (const [name,url] of Object.entries(urls)) {
    const body = await readFile(join(bucket,basename(url)));
    const raw = brotliDecompressSync(body);
    assert.equal(url,base + name + "." + hash(raw) + ".json");
    assert.equal(sizes[name].compressed,body.length);
    assert.equal(sizes[name].raw,raw.length);
    files.set(url,body);
  }
  server = await serve(root);
  const origin = "http://127.0.0.1:" + server.address().port;
  const robots = await fetch(origin + "/robots.txt");
  assert.match(robots.headers.get("content-type"), /^text\/plain/);
  assert.equal(await robots.text(),"User-agent: *\nAllow: /\n\nSitemap: https://example.org/sitemap.xml\n");
  const sitemap = await fetch(origin + "/sitemap.xml");
  assert.match(sitemap.headers.get("content-type"), /^application\/xml/);
  const paths = ["","guides/",...(await readdir(join(root,"guides"))).filter(x=>x!=="index.html").map(x=>"guides/"+x+"/")];
  assert.deepEqual((await sitemap.text()).match(/<loc>.*?<\/loc>/g).sort(),
    paths.map(path=>"<loc>https://example.org/"+path+"</loc>").sort());
  browser = await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE || undefined});
  const ctx = await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,ignoreHTTPSErrors:true});
  ctx.setDefaultTimeout(10000);
  const page = await ctx.newPage();
  cover = Buffer.from(await page.evaluate(() => {
    const art = document.createElement("canvas");
    art.width = art.height = 64;
    const ctx = art.getContext("2d");
    ctx.fillStyle = "#23665b";
    ctx.fillRect(0,0,64,64);
    return art.toDataURL("image/webp").split(",")[1];
  }), "base64");
  page.on("pageerror",e=>errors.push(e.message));
  page.on("requestfailed",req=>console.error(req.url(),req.failure()));
  await ctx.route("**/*",async route => {
    const req=route.request(), url=req.url();
    if (req.method()==="GET") {
      if (new URL(url).origin===origin || files.has(url) || url.startsWith(covers)) return route.continue();
    }
    errors.push(req.method() + " " + url);
    return route.abort();
  });
  const doc = await page.goto(origin+"/#q=rp2+60m+%21x");
  await page.waitForSelector('html[data-index=full] #results[aria-busy=false]');
  if (urls.boxes) await page.waitForSelector('html[data-boxes=ready]');
  const common = Object.entries(urls).filter(([key,url]) => !packKey(key) &&
    url !== urls.credits && url !== urls["credits-front"]).map(([,url]) => url).sort();
  assert.deepEqual(calls.sort(),common);
  assert.ok(await page.locator(".record").count() > 0);
  const hint = page.locator('head link[rel~="describedby"]');
  assert.equal(await hint.evaluate(link=>link.href),origin+"/llms.txt");
  assert.equal(await hint.getAttribute("type"),"text/plain");
  assert.equal(doc.headers().link,'<./llms.txt>; rel="describedby"; type="text/plain"');
  assert.equal(await page.evaluate(() => performance.getEntriesByType("resource")
    .filter(entry=>entry.name.endsWith("/llms.txt")).length),0);
  const guide = await fetch(origin+"/llms.txt");
  assert.equal(guide.status,200);
  assert.match(guide.headers.get("Content-Type"),/^text\/plain/);
  assert.equal(guide.headers.get("Cache-Control"),"no-cache");
  assert.equal(await guide.text(),help);
  const repo = "https://github.com/gagagazan/better-bg-search";
  assert.deepEqual(await page.locator(".repo-link").evaluateAll(links => links.map(a=>a.href)),[repo,repo,repo]);
  assert.equal(await page.getAttribute(".site-credit a","href"),"https://a-zan.xyz/");
  assert.equal(await page.locator('script[src^="http"]').count(),0);
  assert.ok(await page.locator(".repo-link,.site-credit a").evaluateAll(links =>
    links.every(a => a.target==="_blank" && a.relList.contains("noreferrer") && a.relList.contains("noopener"))));
  await page.tap("#scope");
  const notice = page.getByRole("link",{name:"MIT 许可证"});
  const licenseURL = origin + "/assets/" + bundle + "/LICENSE.txt";
  assert.equal(await notice.evaluate(link => link.href),licenseURL);
  assert.equal(await page.evaluate(url => performance.getEntriesByName(url).length,licenseURL),0);
  const opened = ctx.waitForEvent("page");
  await notice.tap();
  const license = await opened;
  await license.waitForURL(licenseURL);
  assert.equal(await license.locator("pre").textContent(),await readFile("LICENSE","utf8"));
  await license.close();
  await page.tap("#coverage .close");
  await page.locator(".quick").first().tap();
  await page.tap('[data-create="list"]');
  await page.fill("#board-name","本机私有");
  await page.tap('[data-color=green]');
  await page.tap("#manage [type=submit]");
  await page.waitForSelector(".personal-summary [data-tone=green]");
  await page.fill("#query","@本机私有");
  await page.press("#query","Enter");
  await page.waitForFunction(()=>document.querySelector("#count b")?.textContent==="1");
  assert.equal(await page.locator(".record").count(),1);
  assert.deepEqual(calls.sort(),common);
  assert.deepEqual(errors,[]);
  console.log("分离构建通过，" + calls.length + " 个跨域压缩文件各读取一次，清单检索没有额外请求。");
  // Simulate a licensed cross-origin cover on R2. Failure on the first
  // export must leave a usable PNG, then a retry must replace it in place.
  const file = await page.locator(".record").getAttribute("data-id") + ".webp";
  await page.tap(".record .quick");
  await page.tap('#manage [data-create="list"]');
  await page.fill("#board-name","本地测试");
  await page.tap("#manage [type=submit]");
  await page.tap("#mine");
  await page.tap('#library [data-action="share"]');
  const link = await page.inputValue("#share-link");
  assert.deepEqual(prints,[]);
  await page.tap("#share-image");
  await page.waitForSelector("#picture img");
  const first = await page.getAttribute("#save-image","href");
  assert.match(await page.textContent("#cover-note"),/^1 款/);
  assert.equal(await page.textContent("#share-image"),"重新生成");
  await page.tap("#share-image");
  await page.waitForSelector("#share-image",{state:"hidden"});
  assert.ok(await page.isHidden("#cover-note"));
  assert.notEqual(await page.getAttribute("#save-image","href"),first);
  assert.equal(await page.locator("#picture img").count(),1);
  assert.equal(await page.inputValue("#share-link"),link);
  assert.deepEqual(prints,[file,file]);
  const guest = await ctx.newPage();
  await guest.goto(link,{waitUntil:"domcontentloaded"});
  await guest.waitForSelector('#library [data-game]:not([data-resolving]) .book-pic.loaded img');
  assert.ok(calls.some(url=>url.startsWith((cardFiles ?? shelfFiles).prefix)));
  await guest.close();
  if (creditFiles) {
    const part = key => JSON.parse(brotliDecompressSync(files.get(urls[key])));
    const credits = part(urls["credits-front"] ? "credits-front" : "credits");
    const row = credits.designer.findIndex((people,i) => people || credits.artist[i]);
    let data = part(row < meta.top ? "top" : "rest");
    if (row < meta.top && urls["top-tail"]) data = {...data,id:data.id.concat(part("top-tail").id)};
    if (row >= meta.top && urls["rest-extra"]) data.extra = unpackDetails(part("rest-extra"),data.id.length);
    const id = data.id[row < meta.top ? row : data.extra.rows[row - meta.top]];
    const names = await ctx.newPage();
    names.on("pageerror",e=>errors.push(e.message));
    await names.goto(origin + "/#q=id:" + id);
    await names.waitForSelector("html[data-index=full] #results[aria-busy=false]");
    await names.locator(".record h2 button").tap();
    await names.waitForSelector("#detail [data-credit]");
    assert.match(await names.locator('#detail .packaging a[href$="/sleeves"]').getAttribute("href"),
      new RegExp("^https://boardgamegeek\\.com/boardgame/" + id + "/[^/]+/sleeves$"));
    assert.ok(calls.some(url => url.startsWith(creditFiles.prefix)));
    assert.ok(!calls.includes(urls.credits));
    assert.ok(!calls.includes(urls["credits-front"]));
    await names.locator("#detail [data-credit]").first().tap();
    await names.waitForSelector("html[data-credits=ready] #results[aria-busy=false] .record");
    assert.equal(calls.filter(url => url === urls.credits).length, 1);

    // A bare field can ask for completions before it makes a valid query.
    // A failed download in that state must also be retryable.
    await names.route(urls.credits, route => route.fulfill({status:503,
      headers:{"Access-Control-Allow-Origin":origin},body:"busy"}), {times:1});
    await names.goto(origin + "/?retry");
    await names.waitForSelector("html[data-index=full] #results[aria-busy=false]");
    const prefix = credits.designer[row] ? "d:" : "a:";
    await names.fill("#query", prefix);
    await names.getByRole("button",{name:"重新加载",exact:true}).tap();
    await names.locator("#suggestions button").first().tap();
    await names.waitForSelector("html[data-credits=ready] #results[aria-busy=false] .record");
    assert.ok((await names.inputValue("#query")).startsWith(prefix));
    assert.equal(calls.filter(url => url === urls.credits).length, 2);
    await names.close();
  }
  assert.deepEqual(errors,[]);
  console.log("同一份清单跨域封面首次失败可保存，重试补齐，分享链接不变。");
} finally {
  await browser?.close();
  server?.closeAllConnections();
  server?.close();
  storage?.closeAllConnections();
  storage?.close();
  await rm(output,{recursive:true,force:true});
}
