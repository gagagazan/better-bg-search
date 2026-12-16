import {execFileSync} from "node:child_process";
import {existsSync} from "node:fs";
import {mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile} from "node:fs/promises";
import {join} from "node:path";
import {parseArgs} from "node:util";
import {hash} from "./serve.mjs";
import {Search} from "./engine.js";
import {pairs, simplified, simplifiedTitle} from "./han.js";
import {cards, number} from "./render.js";
import {restoreIndex} from "./site-index.mjs";

const {values: args} = parseArgs({options: {
  manifest: {type:"string"}, versions: {type:"string", multiple:true},
  sample: {type:"string"}, preview: {type:"boolean"}, "preview-host": {type:"string"},
  "data-url": {type:"string"}, "cover-url": {type:"string"},
  "linked-covers": {type:"boolean"}, "from-site": {type:"string"}, supplement: {type:"string"},
}});
if (args["from-site"] && Object.keys(args).some(key => key !== "from-site"))
  throw new Error("--from-site 只能单独使用");
if (args["linked-covers"] && (args.preview || args.sample || args["cover-url"]))
  throw new Error("--linked-covers 只能用于真实目录，且不能搭配其他封面来源");
function assetBase(value) {
  if (!value) return;
  const base = value.replace(/\/?$/, "/");
  if (args.preview || !/^https:\/\/[a-z0-9.-]+(:\d+)?\/[a-z0-9_./-]*$/i.test(base))
    throw new Error("分离部署请指定不含凭据的 HTTPS 目录，并关闭本地预览模式");
  return base;
}
const external = assetBase(args["data-url"]);
const coverBase = assetBase(args["cover-url"]);
const output = args.sample ? ".benchmark/web-sample" : args.preview ? ".benchmark/web-preview" : "dist";
const cache = ".benchmark/web-cache";
await mkdir(cache, {recursive:true});
const tmp = await mkdtemp(".benchmark/web-build-");
const exported = join(tmp, "export");
const site = join(tmp, "site");
const source = file => readFile(new URL(file, import.meta.url), "utf8");
const read = async key => JSON.parse(await readFile(join(exported, key + ".json")));
async function replace(dir, path) {
  const backup = join(tmp, "old-site");
  if (existsSync(path)) {
    if (!(await readFile(join(path, "index.html"), "utf8")).includes("<!-- better-bg-search -->"))
      throw new Error(path + " 不是已生成的站点目录");
    await rename(path, backup);
  }
  try {
    await rename(dir, path);
  } catch (error) {
    if (existsSync(backup)) await rename(backup, path);
    throw error;
  }
}
try {
  if (args["from-site"]) await restoreIndex(args["from-site"],exported);
  else execFileSync("python3", ["-B", "-m", "web.export", exported,
    ...(args.preview || args["linked-covers"] ? ["--preview-covers"] : []),
    ...(args.supplement ? ["--supplement", args.supplement] : []),
    ...(args.manifest ? ["--manifest", args.manifest] : []),
    ...(args.sample ? ["--sample", args.sample] : []),
    ...(args.versions ?? []).flatMap(path => ["--versions", path]),
  ], {stdio: "inherit"});
  await mkdir(join(site, "assets"), {recursive:true});
  const meta = await read("meta"), top = await read("top"), terms = await read("terms");
  // Keep the SQLite source spellings intact. Only the browser projection
  // needs simplified headings, including the twelve cards in the initial HTML.
  const used = new Set();
  const dataDir = external ? ".data/web-r2" : join(site, "data");
  await mkdir(dataDir, {recursive:true});
  const urls = {}, sizes = {};
  for (const file of (await readdir(exported)).sort()) {
    if (file === "meta.json") continue;
    const key = file.slice(0, -5);
    const input = join(exported, file);
    let bytes = await readFile(input);
    if (key === "top" || key === "rest" || key === "terms") {
      const text = bytes.toString();
      for (const char of text.match(/\p{Script=Han}/gu) ?? []) used.add(char);
      if (key !== "terms") {
        const part = key === "top" ? top : JSON.parse(text);
        let changed = false;
        for (const [i, title] of Object.entries(part.display)) {
          const display = simplifiedTitle(title);
          if (display === title) continue;
          part.display[i] = display;
          changed = true;
          // Character variants share a search key. Keep a separate alias only
          // when shortening the heading actually removes searchable text.
          if (simplified(title) !== display) (part.alias[i] ??= []).push(title);
        }
        if (changed) {
          bytes = Buffer.from(JSON.stringify(part));
          await writeFile(input, bytes);
        }
      }
    }
    const digest = hash(bytes);
    const name = key + "." + digest + ".json";
    const cached = join(cache, digest + ".br");
    if (!existsSync(cached)) {
      execFileSync("brotli", ["-q", /^(thumb|large|print)-/.test(key) ? "5" : "11", "-o", join(tmp, digest), input]);
      await rename(join(tmp, digest), cached);
    }
    const br = await readFile(cached);
    await writeFile(join(dataDir, name), external ? br : bytes);
    urls[key] = (external || "./data/") + name;
    sizes[key] = {raw:bytes.length, compressed:br.length};
  }
  const linkedCovers = (!args.preview && !!urls["thumb-0"]) || undefined;
  if (args["linked-covers"] && !linkedCovers) throw new Error("未找到封面索引");
  const initial = new Search(top, meta, terms).page({});
  // Keep the variants of any character the user can find, in either direction.
  const query = await source("query.js");
  for (const c of query.match(/\p{Script=Han}/gu)) used.add(c);
  for (const c of used) used.add(simplified(c));
  const searchPairs = [], labelPairs = [];
  for (const pair of pairs.match(/../gu)) {
    const [a,b] = pair;
    (used.has(a) || used.has(b) ? searchPairs : labelPairs).push(pair);
  }
  // Inline this one leaf module (including its license) so the main thread and
  // the worker share one cached file without an additional network round trip.
  const han = (await source("han.js")).replace(pairs, () => searchPairs.join(""));
  const declaration = 'import {simplified} from "./han.js";\nexport {addPairs} from "./han.js";';
  if (!query.includes(declaration)) throw new Error("未找到查询脚本中的简繁转换模块");
  const assets = {"query.js":Buffer.from(query.replace(declaration, () => han))};
  const collection = await source("collection.js");
  const marker = 'export const labelPairs = "";';
  if (!collection.includes(marker)) throw new Error("未找到清单的简繁转换表");
  assets["collection.js"] = Buffer.from(collection.replace(marker,
    () => "export const labelPairs = " + JSON.stringify(labelPairs.join("")) + ";"));
  for (const file of ["worker.js","engine.js","masks.js","render.js","filters.js",
    "draw-box.js","draw-controls.js","draw-geometry.js","draw-scene.js","draw-surface.js",
    "library-forms.js","library-controls.js","transfer.js","sheet-actions.js","list-table.js","xlsx.js","table-zip.js",
    "share.js","share-image.js","share-qr.js"]) {
    assets[file] = await readFile(new URL(file, import.meta.url));
  }
  const bridge = await source("library-bridge.js");
  let app = (await source("app.js"))
    .replace('import {attachLibrary} from "./library-bridge.js";', () => bridge);
  if (!args.preview) {
    app = app.replace(/^ *\/\/ Begin local preview\n[\s\S]*?^ *\/\/ End local preview\n/gm, "");
    if (!linkedCovers) app = app.replace(/^ *\/\/ Begin linked covers\n[\s\S]*?^ *\/\/ End linked covers\n/gm, "");
    if (app.includes("local preview\n") || (!linkedCovers && (app.includes("const packs =") || app.includes("cf.geekdo-images.com"))))
      throw new Error("本地封面代码未完整移除");
  }
  assets["app.js"] = Buffer.from(app);
  assets["draw.js"] = Buffer.from("const drawCSS = " + JSON.stringify(await source("draw.css")) + ";\n" +
    await source("draw.js"));
  assets["LICENSE.txt"] = Buffer.from(await source("../LICENSE"));
  assets["powered-by-bgg.png"] = await readFile(new URL("powered-by-bgg.png", import.meta.url));
  assets["saved-searches.js"] = Buffer.from("const savedCSS = " + JSON.stringify(await source("saved-searches.css")) + ";\n" +
    await source("saved-searches.js"));
  assets["vault.js"] = Buffer.from("export const personalCSS = " + JSON.stringify(await source("personal.css")) + ";\n" +
    await source("vault.js"));
  assets["library.js"] = Buffer.from("const libraryCSS = " + JSON.stringify(await source("library.css")) + ";\n" +
    await source("library.js"));
  if (urls["large-0"]) assets["covers.js"] = Buffer.from(await source("covers.js"));
  // One cached module for the picker and its optional layouts. Share the
  // gallery rules across C and E, and leave the critical A rules inline.
  const sheets = {};
  for (const name of ["B", "C", "D", "E", "gallery"])
    sheets[name] = await source("themes/" + name + ".css");
  assets["appearance.js"] = Buffer.from("const sheets = " + JSON.stringify(sheets) + ";\n" + await source("appearance.js"));
  const prefix = hash(Buffer.concat(Object.values(assets))) + "/";
  await mkdir(join(site, "assets", prefix));
  for (const [file, bytes] of Object.entries(assets)) {
    await writeFile(join(site, "assets", prefix, file), bytes);
  }
  const covers = urls["thumb-0"] ? await read("thumb-0") : {};
  // Only the private preview may translate a loopback share link to its
  // known LAN listener. Never include a workstation address in a public build.
  const previewHost = args["preview-host"];
  if (previewHost && (!args.preview || !/^192\.168\.\d+\.\d+$/.test(previewHost)))
    throw new Error("仅本地预览可指定局域网分享地址");
  const config = JSON.stringify({meta, urls, coverBase, linkedCovers, previewHost}).replaceAll("<", "\\u003c");
  const blocks = {
    repository: "https://github.com/gagagazan/better-bg-search",
    style: await source("style.css") + await source("themes/A.css"),
    icons: await source("icons.svg"), config, prefix, initial: cards(initial.rows.slice(0,12), terms, [], covers),
    count: number(initial.count), pages: number(initial.pages),
  };
  const html = (await source("index.html")).replace(/\{\{(\w+)\}\}/g, (_, key) => {
    if (!(key in blocks)) throw new Error("未知模板字段 " + key);
    return blocks[key];
  });
  await writeFile(join(site, "index.html"), html);
  await writeFile(join(site, "llms.txt"), await source("llms.txt"));
  await writeFile(join(site, "_headers"), await source("_headers"));
  await replace(site, output);
  await writeFile(join(".benchmark", "web-" + (args.sample ? "sample" : args.preview ? "preview" : "dist") + ".json"),
    JSON.stringify({meta, sizes, urls}, null, 2));
  console.log(output, meta.total + " 条 · " + meta.details + " 条详情 · " + meta.boxes + " 款有包装尺寸");
  for (const key of ["top", "terms", "rest", "boxes"]) if (sizes[key]) console.log(key, sizes[key].compressed, "B Brotli");
  if (external) console.log("R2 文件位于 " + dataDir + "，上传时设 Content-Encoding 为 br");
} finally {
  await rm(tmp, {force:true, recursive:true});
}
