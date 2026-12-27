// Read-only probe of what a visitor actually downloads from the static host.
// Counts raw response bytes before decompression (Cloudflare Pages compresses
// dynamically, unlike the q11 files cached by local benchmark builds).
import {get as httpsGet} from "node:https";
import {get as httpGet} from "node:http";
import {brotliDecompressSync, gunzipSync, brotliCompressSync, constants} from "node:zlib";
import {existsSync, readFileSync, writeFileSync} from "node:fs";
import {parseArgs} from "node:util";

const {values: args} = parseArgs({
  options: {"site-url": {type:"string", default:"https://bbgs.a-zan.xyz/"}, out: {type:"string"}},
});

function fetchRaw(url, redirects = 0) {
  return new Promise((resolve, reject) => {
    const target = new URL(url);
    const client = target.protocol === "http:" ? httpGet : httpsGet;
    const req = client(target, {headers:{"Accept-Encoding":"br, gzip", "User-Agent":"bbgs-live-sizes/1.0 (read-only benchmark)"}}, res => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirects < 5) {
        res.resume();
        resolve(fetchRaw(new URL(res.headers.location, target).href, redirects + 1));
        return;
      }
      if (res.statusCode !== 200) {
        res.resume();
        reject(new Error(url + " HTTP " + res.statusCode));
        return;
      }
      const chunks = [];
      res.on("data", chunk => chunks.push(chunk));
      res.on("end", () => {
        const wire = Buffer.concat(chunks);
        const encoding = (res.headers["content-encoding"] || "identity").toLowerCase();
        const raw = encoding === "br" ? brotliDecompressSync(wire)
          : encoding === "gzip" ? gunzipSync(wire) : wire;
        resolve({url:target.href, wire:wire.length, encoding, raw,
          cacheStatus:res.headers["cf-cache-status"] ?? "", cacheControl:res.headers["cache-control"] ?? ""});
      });
    });
    req.on("error", reject);
    req.setTimeout(60000, () => req.destroy(new Error("timeout " + url)));
  });
}

const brSize = (raw, quality) =>
  brotliCompressSync(raw, {params:{[constants.BROTLI_PARAM_QUALITY]:quality}}).length;

const localMetaPath = ".benchmark/web-dist.json";
const local = existsSync(localMetaPath) ? JSON.parse(readFileSync(localMetaPath, "utf8")) : null;
const site = args["site-url"].replace(/\/?$/, "/");
const page = await fetchRaw(site);

// Cloudflare's edge may also inject scripts into HTML; locate the asset folder
// and config block the same way the page does.
const html = page.raw.toString("utf8");
const configMatch = html.match(/<script id="config" type="application\/json">([\s\S]*?)<\/script>/);
if (!configMatch) throw new Error("正式站首页缺少 config 脚本块");
const config = JSON.parse(configMatch[1]);
const assetPrefix = (html.match(/src="\.\/(assets\/[a-f0-9]{16}\/app\.js)"/) || [])[1];
if (!assetPrefix) throw new Error("未找到资源目录前缀");

const targets = [{label:"index.html", path:"", part:null}, ...["app.js","worker.js","engine.js","masks.js","query.js"]
  .map(file => ({label:file, path:assetPrefix.slice(0, -"app.js".length) + file, part:null}))];
for (const key of ["top","top-tail","terms","rest","rest-extra","boxes","url-map","credits-front","credits"]) {
  const path = key === "url-map" ? config.urlMap || config.urls[key] : config.urls[key];
  if (path) targets.push({label:key, path:path.replace(/^\.\//, ""), part:key});
}

const rows = [];
for (const item of targets) {
  const got = item.path === "" ? page : await fetchRaw(new URL(item.path, page.url).href);
  const localSize = item.part && local?.sizes?.[item.part] ? local.sizes[item.part] : null;
  rows.push({
    label:item.label, encoding:got.encoding, wire:got.wire, raw:got.raw.length,
    localBrotli:localSize?.compressed ?? null, localRaw:localSize?.raw ?? got.raw.length,
    q11:brSize(got.raw, 11), q4:brSize(got.raw, 4), q3:brSize(got.raw, 3),
    cacheControl:got.cacheControl, cfCache:got.cacheStatus,
  });
}

const report = {
  checkedAt:new Date().toISOString(), site, total:config.meta?.total, top:config.meta?.top,
  browserIndependent:true, rows,
};
if (args.out) writeFileSync(args.out, JSON.stringify(report, null, 2) + "\n");

const fmt = n => n == null ? "—" : n.toLocaleString("en-US");
console.log(`正式站 ${site} · 索引 ${report.total} 款（top ${report.top}）· ${report.checkedAt}`);
console.log("文件              编码  线上传输 B     本地 q11      本地 q4       本地 q3       线上/本地q11");
for (const r of rows) {
  const ratio = r.localBrotli ? (r.wire / r.localBrotli * 100).toFixed(1) + "%" : "—";
  console.log(r.label.padEnd(16), r.encoding.padEnd(5), fmt(r.wire).padStart(12),
    fmt(r.localBrotli).padStart(12), fmt(r.q4).padStart(13), fmt(r.q3).padStart(13), ratio.padStart(12));
}
