// A temporary, read-only static origin for a physical browser. No remote
// debugger, private profile, global cache clearing, or results endpoint.
import assert from "node:assert/strict";
import {createServer} from "node:http";
import {readFileSync} from "node:fs";
import {join, resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {hash, staticHandler} from "../web/serve.mjs";
import {install, reference, stats} from "./ui-probe.mjs";
import {mergeTop} from "../web/engine.js";

export async function phoneServer(host = "127.0.0.1", port = 0) {
  const index = readFileSync("dist/index.html","utf8");
  const {meta,urls,coverBase,thumbCovers,largeCovers} = JSON.parse(index.match(/<script[^>]*id="config"[^>]*>([^<]+)<\/script>/)[1]);
  const hasThumb = thumbCovers ?? !!urls["thumb-0"], hasLarge = largeCovers ?? !!urls["large-0"];
  assert.ok(!coverBase && !hasThumb && !hasLarge && urls.boxes && urls.rest, "请先运行 npm run build 生成不含远程封面的同源静态站");
  const data = part => {
    assert.match(urls[part], /^\.\/data\/[a-z-]+\.[a-f0-9]+\.json$/);
    return JSON.parse(readFileSync(join("dist",urls[part])));
  };
  const rawTop = data("top"), top = urls["top-tail"] ? mergeTop(rawTop, data("top-tail")) : rawTop, rest = data("rest");
  if (urls["rest-extra"]) rest.extra = data("rest-extra");
  const config = {
    files:(urls["top-tail"] ? 5 : 4) + (urls["rest-extra"] ? 1 : 0), build:hash(index), total:meta.total, queries:reference(top,rest),
    home:{q:"", count:meta.total, unknown:0, ids:top.id.slice(0,20)},
  };
  const tag = '<meta charset="utf-8">';
  assert.ok(index.includes(tag));
  const instrumented = index.replace(tag, () => tag + "<script>(" + install + ")()</script>");
  const send = await staticHandler("dist",Buffer.from(instrumented));
  const page = readFileSync(new URL("phone.html",import.meta.url),"utf8")
    .replace("/* stats */", () => stats.toString())
    .replace("/* config */", () => JSON.stringify(config));
  const server = createServer((req,res) => {
    if (req.url === "/" && req.method === "GET") {
      return res.writeHead(200,{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store",
        "Referrer-Policy":"no-referrer","X-Frame-Options":"DENY"}).end(page);
    }
    // A new prefix per pair isolates every script, worker and JSON file.
    // Map only the already built paths, never arbitrary files on the host.
    const path = req.url.match(/^\/r[0-9a-f]{16}\/(index\.html|assets\/[^?]+|data\/[^?]+)$/);
    if (!path) return res.writeHead(404).end();
    send({url:"/"+path[1],method:req.method,headers:req.headers},res);
  });
  await new Promise((ok,fail) => server.once("error",fail).listen(port,host,ok));
  return server;
}

if (resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const server = await phoneServer(process.env.PREVIEW_HOST,Number(process.env.PORT || 0));
  console.log("BBGS 真机测速 http://" + server.address().address + ":" + server.address().port + "/");
}
