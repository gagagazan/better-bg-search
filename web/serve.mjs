// Local static file host. All queries run in a browser Worker. No data endpoints.
import {createServer} from "node:http";
import {readFile, readdir} from "node:fs/promises";
import {resolve, extname, join} from "node:path";
import {fileURLToPath} from "node:url";
import {brotliCompressSync, constants, gzipSync} from "node:zlib";
import {createHash} from "node:crypto";

export const hash = bytes => createHash("sha256").update(bytes).digest("hex").slice(0, 16);
const rootFiles = new Set(["index.html","llms.txt","robots.txt","sitemap.xml"]);
const types = {".html": "text/html; charset=utf-8", ".json": "application/json",
  ".js": "text/javascript; charset=utf-8", ".webp": "image/webp", ".png": "image/png", ".svg": "image/svg+xml", ".css": "text/css"};

export async function staticHandler(root, index) {
  const files = new Map();
  // BBGS_BROTLI_Q simulates hosts (such as Cloudflare Pages) that compress every
  // response dynamically at a fixed quality instead of serving prebuilt q11 files.
  const qEnv = process.env.BBGS_BROTLI_Q;
  const liveQuality = qEnv === undefined || qEnv === "" ? null : Number(qEnv);
  if (liveQuality !== null && (!Number.isInteger(liveQuality) || liveQuality < 0 || liveQuality > 11))
    throw new Error("BBGS_BROTLI_Q 须为 0 到 11 的整数");
  async function walk(dir) {
    for (const entry of await readdir(join(root, dir), {withFileTypes:true})) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        if ((!dir && ["assets","data","guides"].includes(entry.name)) ||
            (dir === "guides" && /^[a-z0-9-]+$/.test(entry.name)) ||
            (dir === "assets" && /^[a-f0-9]{16}$/.test(entry.name))) await walk(path);
        continue;
      }
      if (dir.startsWith("guides") && entry.name !== "index.html") continue;
      const type = path === "sitemap.xml" ? "application/xml; charset=utf-8"
        : path === "robots.txt" || path === "llms.txt" || /^assets\/[a-f0-9]{16}\/LICENSE\.txt$/.test(path)
        ? "text/plain; charset=utf-8" : types[extname(path)];
      if (!entry.isFile() || !type || (!dir && !rootFiles.has(entry.name))) continue;
      const raw = path === "index.html" && index ? index : await readFile(join(root, path));
      let br;
      if (liveQuality === null && path.endsWith(".json")) {
        br = await readFile(join(".benchmark/web-cache", hash(raw) + ".br")).catch(() => null);
      }
      if (!br && !path.endsWith(".webp"))
        br = brotliCompressSync(raw, {params:{[constants.BROTLI_PARAM_QUALITY]:liveQuality ?? 5}});
      // Browsers on a plain HTTP LAN origin may only advertise gzip.
      const gzip = br && gzipSync(raw, {level: 5});
      files.set("/" + path, {type, raw, br, gzip});
    }
  }
  await walk("");
  return (req, res) => {
    const path = req.url.split("?")[0];
    const file = files.get(path.endsWith("/") ? path+"index.html" : path);
    if (!file || !["GET", "HEAD"].includes(req.method)) return res.writeHead(404).end();
    const accepted = (req.headers["accept-encoding"] || "").toLowerCase().split(/\s*,\s*/);
    const encoding = ["br", "gzip"].find(name => file[name] && accepted.includes(name));
    const body = encoding ? file[encoding] : file.raw;
    res.writeHead(200, {
      "Content-Type": file.type, "Content-Length": body.length,
      "X-Content-Type-Options": "nosniff", "Vary": "Accept-Encoding",
      ...((path === "/" || path === "/index.html") && files.has("/llms.txt") ?
        {Link:'<./llms.txt>; rel="describedby"; type="text/plain"'} : {}),
      "Cache-Control": file.type.startsWith("text/html") || rootFiles.has(path.slice(1)) ? "no-cache" : "public, max-age=31536000, immutable",
      ...(encoding ? {"Content-Encoding": encoding} : {}),
    }).end(req.method === "HEAD" ? undefined : body);
  };
}
export async function serve(root, port = 0, host = "127.0.0.1") {
  const server = createServer(await staticHandler(root));
  await new Promise((ok, fail) => server.once("error", fail).listen(port, host, ok));
  return server;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const server = await serve(process.argv[2] ?? "dist", Number(process.env.PORT || 4173), process.env.PREVIEW_HOST);
  console.log("桌游检索 http://" + server.address().address + ":" + server.address().port + "/");
}
