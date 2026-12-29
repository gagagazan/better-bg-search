import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {existsSync, realpathSync} from "node:fs";
import {mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile} from "node:fs/promises";
import {join} from "node:path";
import {fileURLToPath, pathToFileURL} from "node:url";
import {parseArgs} from "node:util";
import {brotliCompressSync, constants} from "node:zlib";
import {structured, writeGuides} from "./guides.mjs";
import {hash} from "./serve.mjs";
import {Search, dictionaryColumns, pollColumns} from "./engine.js";
import {creditAliases, creditHints} from "./query.js";
import {Credits} from "./credits.js";
import {pairs, simplified, simplifiedTitle} from "./han.js";
import {cards, number} from "./render.js";
import {restoreIndex} from "./site-index.mjs";
import {trialTags} from "./origin-trials.mjs";

// Dense arrays keep explicit nulls. Sparse columns omit absent properties
// just as JSON.stringify would for the original rows.
export function packShelf(rows) {
  const columns = {};
  for (const key of new Set(rows.flatMap(Object.keys))) {
    const values = rows.map(row => row[key]);
    if (!values.includes(undefined)) columns[key] = values;
    else {
      const sparse = {};
      values.forEach((value,i) => { if (value !== undefined) sparse[i] = value; });
      if (Object.keys(sparse).length) columns[key] = sparse;
    }
  }
  return columns;
}

// Subdivide each old preview bucket into four so games that travelled
// together still use at most four requests. Keep separate previews when
// coverage is partial or a skewed ID distribution would hurt the picker.
export function sharedShelfCount(meta, top, rest, buckets) {
  if (meta.details !== meta.total) return 0;
  const sizes = new Uint32Array(buckets * 4);
  for (const ids of [top.id,rest?.id || []]) {
    for (const id of ids) sizes[id % sizes.length]++;
  }
  return sizes.every(n => n >= 56 && n <= 140) ? sizes.length : 0;
}

// Preserve the logical columns for building shelves. Frequent values get
// short indices, and only an identity row map can be replaced with a count.
export function packDetails(extra, count) {
  const packed = {...extra};
  if (extra.rows.length === count && extra.rows.every((row,i) => row === i))
    packed.rows = count;
  for (const key of dictionaryColumns) {
    const values = extra[key];
    const keys = values.map(value => JSON.stringify(value));
    const freq = new Map();
    for (const k of keys) freq.set(k,(freq.get(k) || 0) + 1);
    const sorted = [...freq.keys()].sort((a,b) => freq.get(b) - freq.get(a));
    const indices = new Map(sorted.map((k,i) => [k,i]));
    const column = {dict:sorted.map(k => JSON.parse(k)),items:keys.map(k => indices.get(k))};
    if (JSON.stringify(column).length < JSON.stringify(values).length) packed[key] = column;
  }
  return packed;
}

// Keep the tail below the static host’s 25 MiB file limit. Reserve 255 for null.
export function packPollColumns(extra) {
  if (!Array.isArray(extra?.age)) return false;
  for (const key of pollColumns) {
    const bytes = extra[key].map(value => {
      if (value === null) return 255;
      if (!Number.isInteger(value) || value < 0 || value >= 255) throw new Error("投票数值超出编码范围 " + key);
      return value;
    });
    extra[key] = Buffer.from(bytes).toString("base64");
  }
  return true;
}

// Exercise the lazy import from the files we are about to publish. Source
// imports alone cannot detect a module omitted from the asset list.
async function verifyListImport(directory, top, meta, terms) {
  const load = name => import(pathToFileURL(join(directory,name)));
  const [{toolsFor},{queryCatalog},{Search}] = await Promise.all(
    ["webmcp.js","agent-catalog.js","engine.js"].map(load));
  const index = new Search(top,meta,terms);
  const drafts = [], id = top.id[0], comment = "开局\n🎲";
  assert.ok(id > 0,"首段目录没有可用于验证导入的游戏");
  const tools = toolsFor(job=>queryCatalog(index,job),"https://example.org/",draft=>drafts.push(draft));
  const prepare = tools.find(tool=>tool.name === "bbgs_prepare_list_import");
  assert.ok(prepare,"缺少 bbgs_prepare_list_import");
  const result = await prepare.execute({title:"周末",games:[{id,comment}]});
  assert.equal(result.previewOpened,true,"bbgs_prepare_list_import " + (result.error || "未打开预览"));
  assert.equal(result.saved,false);
  assert.equal(drafts.length,1);
  assert.deepEqual(drafts[0].groups,[[id]]);
  assert.equal(drafts[0].reviews[id].comment,comment);
}

// Local builds can supply an alternate offline exporter. The CLI always uses
// the bundled one and never executes code named by a catalog or site.
export function sliceTop(data, start, end) {
  const out = {};
  for (const [key, value] of Object.entries(data)) {
    if (key === "editionGroups" || key === "editionLabels" || key === "editionOrder") {
      if (start === 0) out[key] = value;
    } else if (Array.isArray(value)) out[key] = value.slice(start, end);
    else if (value && typeof value === "object") {
      const slice = {};
      for (const [k, v] of Object.entries(value)) {
        const i = +k;
        if (i >= start && i < end) slice[i - start] = v;
      }
      out[key] = slice;
    } else out[key] = value;
  }
  return out;
}

export async function build(argv, {exportModule = "web.export", previewAssets} = {}) {
  const {values: args} = parseArgs({args:argv, options: {
    polls: {type:"string"}, manifest: {type:"string"}, versions: {type:"string", multiple:true},
    sample: {type:"string"}, preview: {type:"boolean"}, "preview-host": {type:"string"},
    "data-url": {type:"string"}, "cover-url": {type:"string"},
    "linked-covers": {type:"boolean"}, "from-site": {type:"string"}, supplement: {type:"string"},
    "relation-state": {type:"string", multiple:true}, "relation-xml": {type:"string", multiple:true},
    "credit-state": {type:"string", multiple:true},
    "webmcp-tokens": {type:"string"}, "site-url": {type:"string"},
  }});
  if (args["from-site"] && Object.keys(args).some(key => !["from-site","webmcp-tokens","site-url"].includes(key)))
    throw new Error("--from-site 只能搭配 --webmcp-tokens 和 --site-url 使用");
  if (args["linked-covers"] && (args.preview || args.sample || args["cover-url"]))
    throw new Error("--linked-covers 只能用于真实目录，且不能搭配其他封面来源");
  function assetBase(value) {
    if (!value) return;
    const base = value.replace(/\/?$/, "/");
    if (args.preview || !/^https:\/\/[a-z0-9.-]+(:\d+)?\/[a-z0-9_./-]*$/i.test(base))
      throw new Error("分离部署请指定不含凭据的 HTTPS 目录，并关闭本地预览模式");
    return base;
  }
  const home = assetBase(args["site-url"]);
  if (home && new URL(home).origin + "/" !== home)
    throw new Error("--site-url 请指定 HTTPS 站点根地址");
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

  // Share URLs only contain IDs. Resolve the visible tiles directly, without
  // downloading the search columns, and without one request per identifiable ID.
  // Regenerate from the verified site inputs even on a UI-only rebuild.
  async function entryFiles(dir, index, urls, credits, emit) {
    const {meta,top,rest} = index;
    const buckets = Array.from({length:Math.ceil(meta.total / 360)},() => ({}));
    const shared = sharedShelfCount(meta,top,rest,buckets.length);
    const shelves = Array.from({length:shared || Math.max(1,Math.floor(meta.details/80))},() => []);
    const eligible = [];
    const related = new Map();
    const byPack = credits && Array.from({length:Math.ceil(meta.top/500) + Math.ceil((meta.restDetails || 0)/500)}, () => ({}));
    function add(data, i) {
      const id = data.id[i];
      const pack = index.pack(data,i);
      const card = [data.name[i]];
      if (data.display[i] || pack != null) card.push(data.display[i] || null);
      if (pack != null) card.push(pack);
      buckets[id % buckets.length][id] = card;
      if (data === top ? !index.missing.has(i) : data.slot?.[i]) {
        if (credits) {
          const names = credits.detail(data === top ? i : meta.top + data.slot[i] - 1);
          if (names.some(Boolean)) byPack[pack][id] = names;
        }
        card[4] = (shared ? id : eligible.length) % shelves.length;
        eligible.push(id);
      }
      if (meta.relationPacks)
        related.set(id,[id,card[0],card[1],data.year[i],data.expansion[i],card[4]]);
    }
    top.id.forEach((_,i) => add(top,i));
    rest?.id.forEach((_,i) => add(rest,i));
    // Refresh names and shelf offsets even when rebuilding from published packs.
    for (let i = 0; i < meta.relationPacks; i++) {
      const key = "relation-" + i;
      const pack = await read(key);
      for (const [id,groups] of Object.entries(pack)) {
        if (!related.has(+id) || +id % meta.relationPacks !== i || !Array.isArray(groups) ||
            !(groups.length === 3 || (groups.length === 4 && ["requires","standalone"].includes(groups[3]))))
          throw new Error("无效的关联条目 " + id);
        pack[id] = groups.slice(0,3).map(group => group.map(value => {
          const target = Array.isArray(value) ? value[0] : value;
          if (!related.has(target) || target === +id) throw new Error("无效的关联目标 " + target);
          return related.get(target);
        }));
        if (groups[3]) pack[id].push(groups[3]);
      }
      await emit(key,Buffer.from(JSON.stringify(pack)));
    }
    if (eligible.length !== meta.details) throw new Error("抽取范围与玩法详情数不符");
    for (const key of Object.keys(urls)) if (key.startsWith("thumb-")) {
      for (const [id,url] of Object.entries(await read(key))) {
        const card = buckets[id % buckets.length][id];
        if (card && card[2] === +key.slice(6)) card[3] = url;
      }
    }
    const cardFiles = shared ? undefined : await writeParts(dir,"cards",buckets);
    if (!eligible.length) return {cardFiles};
    for (const row of index.resolve(eligible,true)) {
      const card = buckets[row.id % buckets.length][row.id];
      row.thumb = card[3];
      shelves[card[4]].push(row);
    }
    const shelfFiles = await writeParts(dir,"shelf",shelves.map(packShelf));
    shelfFiles.sizes = shelves.map(rows => rows.length);
    return {cardFiles, shelfFiles,
      creditFiles:byPack && await writeParts(dir,"people",byPack)};
  }

  async function writeParts(dir, name, parts) {
    const files = parts.map(part => Buffer.from(JSON.stringify(part)));
    const prefix = name + "-" + hash(Buffer.concat(files)) + "-";
    for (const [i,bytes] of files.entries()) {
      const data = external ? brotliCompressSync(bytes,{params:{[constants.BROTLI_PARAM_QUALITY]:5}}) : bytes;
      await writeFile(join(dir,prefix + i + ".json"),data);
    }
    return {prefix:(external || "./data/") + prefix, count:files.length};
  }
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
    else execFileSync("python3", ["-B", "-m", exportModule, exported,
      ...(args.preview || args["linked-covers"] ? ["--preview-covers"] : []),
      ...(args.polls ? ["--polls", args.polls] : []),
      ...(args.supplement ? ["--supplement", args.supplement] : []),
      ...(args["relation-state"] ?? []).flatMap(path => ["--relation-state", path]),
      ...(args["relation-xml"] ?? []).flatMap(path => ["--relation-xml", path]),
      ...(args["credit-state"] ?? []).flatMap(path => ["--credit-state", path]),
      ...(args.manifest ? ["--manifest", args.manifest] : []),
      ...(args.sample ? ["--sample", args.sample] : []),
      ...(args.versions ?? []).flatMap(path => ["--versions", path]),
    ], {stdio: "inherit"});
    await mkdir(join(site, "assets"), {recursive:true});
    const meta = await read("meta"), top = await read("top"), terms = await read("terms");
    // Split a large top table so ranked pages can paint after a smaller head.
    const topHead = meta.top >= 4000 ? 2000 : 0;
    if (topHead) meta.topHead = topHead;
    // Keep the SQLite source spellings intact. Only the browser projection
    // needs simplified headings, including the twelve cards in the initial HTML.
    const used = new Set();
    const dataDir = external ? ".data/web-r2" : join(site, "data");
    await mkdir(dataDir, {recursive:true});
    const urls = {}, sizes = {};
    async function emit(key, bytes, input) {
      if (!external && bytes.length > 25 * 1024 * 1024)
        throw new Error(key + " 超过 25 MiB，请继续拆分索引");
      const digest = hash(bytes);
      const name = key + "." + digest + ".json";
      const cached = join(cache, digest + ".br");
      if (!existsSync(cached)) {
        if (!input) {
          input = join(tmp, key + ".json");
          await writeFile(input, bytes);
        }
        execFileSync("brotli", ["-q", /^(thumb|large|print|relation)-/.test(key) ? "5" : "11", "-o", join(tmp, digest), input]);
        await rename(join(tmp, digest), cached);
      }
      const br = await readFile(cached);
      await writeFile(join(dataDir, name), external ? br : bytes);
      urls[key] = (external || "./data/") + name;
      sizes[key] = {raw:bytes.length, compressed:br.length};
      return urls[key];
    }
    let tail;
    for (const file of (await readdir(exported)).sort()) {
      if (file === "meta.json" || file.startsWith("relation-")) continue;
      const key = file.slice(0, -5);
      const input = join(exported, file);
      let bytes = await readFile(input);
      if (key === "top" || key === "rest" || key === "terms") {
        const text = bytes.toString();
        for (const char of text.match(/\p{Script=Han}/gu) ?? []) used.add(char);
        if (key !== "terms") {
          const part = key === "top" ? top : JSON.parse(text);
          if (key === "rest") tail = part;
          let changed = key === "rest" && packPollColumns(part.extra);
          for (const [i, title] of Object.entries(part.display)) {
            const display = simplifiedTitle(title);
            if (display === part.name[i]) delete part.display[i];
            else if (display !== title) part.display[i] = display;
            else continue;
            changed = true;
            // Character variants share a search key. Keep a separate alias only
            // when shortening the heading actually removes searchable text.
            if (title !== part.name[i] && simplified(title) !== display) (part.alias[i] ??= []).push(title);
          }
          if (changed) {
            bytes = Buffer.from(JSON.stringify(part));
            await writeFile(input, bytes);
          }
        }
      }
      // Keep small catalogs in one request. Split only after title conversion
      // and packing, leaving the in-memory index intact for card generation.
      if (key === "rest" && tail.extra && bytes.length > 16 * 1024 * 1024) {
        const {extra, ...catalog} = tail;
        await emit("rest", Buffer.from(JSON.stringify(catalog)));
        await emit("rest-extra", Buffer.from(JSON.stringify(packDetails(extra,tail.id.length))));
      } else if (key === "top" && topHead) {
        await emit("top", Buffer.from(JSON.stringify(sliceTop(top, 0, topHead))));
        await emit("top-tail", Buffer.from(JSON.stringify(sliceTop(top, topHead, meta.top))));
      } else {
        await emit(key, bytes, input);
      }
    }
    const linkedCovers = (!args.preview && !!urls["thumb-0"]) || undefined;
    if (args["linked-covers"] && !linkedCovers) throw new Error("未找到封面索引");
    const index = new Search(top, meta, terms);
    const initial = index.page({});
    if (tail) index.complete(tail);
    if (urls.boxes) index.setBoxes(await read("boxes"));
    const credits = urls.credits && new Credits(await read("credits"),meta,
      {front:urls["credits-front"] && await read("credits-front")});
    if (credits) for (const {name} of credits.entries)
      for (const char of name.match(/\p{Script=Han}/gu) ?? []) used.add(char);
    const {cardFiles,shelfFiles,creditFiles} = await entryFiles(dataDir,index,urls,credits,emit);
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
    for (const file of ["worker.js","engine.js","masks.js","render.js","filters.js","credits.js","webmcp.js","agent-catalog.js","agent-import.js",
      "draw-box.js","draw-controls.js","draw-geometry.js","draw-scene.js","draw-surface.js",
      "drafts.js","library-forms.js","library-controls.js","transfer.js","sheet-actions.js","list-table.js","xlsx.js","table-zip.js",
      "share.js","share-image.js","share-qr.js"]) {
      assets[file] = await readFile(new URL(file, import.meta.url));
    }
    assets["relations.js"] = Buffer.from("const css = " + JSON.stringify(await source("relations.css")) + ";\n" +
      await source("relations.js"));
    const bridge = await source("library-bridge.js");
    // Keep session state testable without adding a startup request.
    const session = await source("search-session.js");
    const shelf = await source("shelf.js");
    let app = (await source("app.js"))
      .replace('import {locateShelf, unpackShelf} from "./shelf.js";', () => shelf)
      .replace('import {CreditRequests, searchNavigation} from "./search-session.js";', () => session)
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
    if (args.preview && previewAssets) await previewAssets(assets);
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
    // A header change must also reach clients that cached an earlier response
    // as immutable. Limit that policy to this deployment's asset directory.
    const headers = await source("_headers");
    const prefix = hash(Buffer.concat([Buffer.from(headers), ...Object.values(assets)])) + "/";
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
    const aliasCounts = {};
    if (credits) for (const [role,id] of [...creditAliases,...creditHints]) {
      const entries = typeof id === "string" ? credits.order(role) : credits.entries;
      const count = entries.find(entry => entry.id === id && entry[role])?.[role];
      if (count) aliasCounts[role + id] = count;
    }
    // Cover, vote and relation pack URLs are only needed on demand. Keep them in
    // a hashed sidecar so the inline HTML config stays small.
    const thumbCovers = !!urls["thumb-0"], largeCovers = !!urls["large-0"];
    const urlMap = {};
    for (const key of Object.keys(urls)) {
      if (/^(?:thumb|large|print|poll|relation)-/.test(key)) {
        urlMap[key] = urls[key];
        delete urls[key];
      }
    }
    let urlMapUrl;
    if (Object.keys(urlMap).length) {
      urlMapUrl = await emit("url-map", Buffer.from(JSON.stringify(urlMap)));
      delete urls["url-map"];
    }
    const config = JSON.stringify({meta, urls, topTailBytes:sizes["top-tail"]?.raw, urlMap:urlMapUrl, thumbCovers, largeCovers, aliasCounts, cardFiles, shelfFiles, creditFiles, coverBase, linkedCovers, previewHost}).replaceAll("<", "\\u003c");
    const blocks = {
      chinese: meta.editionLanguages?.includes("Chinese") ?
        '<label class="exclude" title="有中文版本记录"><input type="checkbox" id="chinese">有中文</label>' : "",
      website: home ? structured({"@type":"WebSite",name:"BBGS · 更好的桌游检索",url:home,inLanguage:"zh-CN"}) : "",
      guides: home ? '<a href="/guides/">选游指南</a>' : "",
      verification: home === "https://bbgs.a-zan.xyz/" ? `
  <meta name="google-site-verification" content="oY99oZ8-4vEJnV_2-0JSacYPNOqtXjZ-5wM2GypgbEU">
  <meta name="msvalidate.01" content="B1D24F712E01F01A0B8E891540CCE68F">` : "",
      canonical: home ? `<link rel="canonical" href="${home}">` : "",
      trials: await trialTags(args["webmcp-tokens"],args["from-site"]),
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
    // All client routes use fragments. Without a root 404, Pages can return
    // the previous index.html with status 200 for a not-yet-available script.
    await writeFile(join(site, "404.html"), '<!doctype html><html lang="zh-CN"><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width, initial-scale=1"><title>页面不存在 · BBGS</title>' +
      '<p>页面不存在。<a href="/">返回更好的桌游检索</a></p></html>\n');
    if (home) {
      await writeFile(join(site, "robots.txt"), `User-agent: *\nAllow: /\n\nSitemap: ${home}sitemap.xml\n`);
      await writeGuides(site,home,index,meta,await source("guides.css"));
    }
    await writeFile(join(site, "llms.txt"), await source("llms.txt"));
    await writeFile(join(site, "_headers"), headers.replace("{{prefix}}",prefix));
    await verifyListImport(join(site,"assets",prefix),top,meta,terms);
    await replace(site, output);
    const distUrls = Object.assign({}, urlMap, urls);
    if (urlMapUrl) distUrls["url-map"] = urlMapUrl;
    await writeFile(join(".benchmark", "web-" + (args.sample ? "sample" : args.preview ? "preview" : "dist") + ".json"),
      JSON.stringify({meta, sizes, urls:distUrls}, null, 2));
    console.log(output, meta.total + " 条 · " + meta.details + " 条详情 · " + meta.boxes + " 款有包装尺寸");
    for (const key of ["top", "top-tail", "terms", "rest", "rest-extra", "boxes", "url-map", "credits-front", "credits"])
      if (sizes[key]) console.log(key, sizes[key].compressed, "B Brotli");
    if (external) console.log("R2 文件位于 " + dataDir + "，上传时设 Content-Encoding 为 br");
  } finally {
    await rm(tmp, {force:true, recursive:true});
  }
}

if (process.argv[1] && existsSync(process.argv[1]) && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url))
  await build(process.argv.slice(2));
