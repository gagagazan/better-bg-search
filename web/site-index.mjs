// Rebuild the UI from an already published, single-origin catalog. Only the
// hashed JSON referenced by the page is imported; never copy scripts or HTML.
import {lstat, mkdir, readFile, writeFile} from "node:fs/promises";
import {join} from "node:path";
import {hash} from "./serve.mjs";
import {Search, mergeTop, unpackDetails} from "./engine.js";
import {Credits} from "./credits.js";

const part = /^(?:top|top-tail|terms|url-map|rest(?:-extra)?|boxes|credits(?:-front)?|(?:thumb|large|poll|relation)-\d+|print-(?:\d+|rest))$/;
const packKey = /^(?:thumb|large|poll|relation)-\d+$|^print-(?:\d+|rest)$/;
const nonnegative = n => Number.isSafeInteger(n) && n >= 0;

export async function restoreIndex(site, output) {
  if (!(await lstat(site)).isDirectory() || !(await lstat(join(site,"index.html"))).isFile() ||
      !(await lstat(join(site,"data"))).isDirectory()) throw new Error("站点缺少静态数据目录");
  const html = await readFile(join(site,"index.html"),"utf8");
  const config = html.match(/<script id="config" type="application\/json">([\s\S]*?)<\/script>/);
  if (!config || html.includes("data-bbgs-demo")) throw new Error("需要正式版 BBGS 站点");
  const {meta,urls,previewHost,coverBase,linkedCovers,thumbCovers,largeCovers,urlMap:urlMapUrl} = JSON.parse(config[1]);
  const hasThumb = thumbCovers ?? !!urls?.["thumb-0"];
  const hasLarge = largeCovers ?? !!urls?.["large-0"];
  if (!meta || !urls || previewHost || coverBase || !!hasThumb !== !!linkedCovers ||
      ![meta.total,meta.top,meta.details,meta.boxes].every(nonnegative) ||
      !meta.top || meta.top > meta.total || meta.details > meta.total || meta.boxes > meta.total ||
      !!meta.boxes !== !!meta.separateBoxes || !!meta.boxes !== !!urls.boxes ||
      !!meta.credits !== !!urls.credits ||
      (urls["credits-front"] && !urls.credits) ||
      (meta.total > meta.top) !== !!urls.rest ||
      !!urls["top-tail"] !== !!meta.topHead ||
      (meta.topHead !== undefined && (!meta.topHead || meta.topHead >= meta.top)))
    throw new Error("只支持完整的同源正式索引");
  // Newer sites keep pack URLs in a hashed sidecar; merge them for verification.
  let sidecarUrls = {};
  if (urlMapUrl !== undefined) {
    if (typeof urlMapUrl !== "string" || !/^\.\/data\/url-map\.[0-9a-f]{16}\.json$/.test(urlMapUrl) ||
        !(await lstat(join(site,urlMapUrl))).isFile()) throw new Error("索引路径不合法");
    const bytes = await readFile(join(site,urlMapUrl));
    if (urlMapUrl !== "./data/url-map." + hash(bytes) + ".json") throw new Error("索引校验失败 url-map");
    sidecarUrls = JSON.parse(bytes);
    if (!sidecarUrls || typeof sidecarUrls !== "object" || Array.isArray(sidecarUrls) ||
        Object.keys(sidecarUrls).some(key => !packKey.test(key)))
      throw new Error("索引分片映射不合法");
  }
  const allUrls = Object.assign({}, sidecarUrls, urls);
  // Pack URLs may live in url-map. A declared cover flag without the matching
  // pack key would otherwise restore a site whose covers silently never load.
  if (!!allUrls["thumb-0"] !== !!hasThumb) throw new Error("缩略图分块映射不完整");
  if (!!allUrls["large-0"] !== !!hasLarge) throw new Error("大图分块映射不完整");
  const relationCount = meta.relationPacks ?? 0;
  if (![0,64].includes(relationCount) ||
      Object.keys(allUrls).filter(key => key.startsWith("relation-")).length !== relationCount ||
      Array.from({length:relationCount}, (_,i) => !allUrls["relation-"+i]).some(Boolean))
    throw new Error("关联分块不完整");
  const pollCount = meta.pollPacks ?? 0;
  if (![0,64].includes(pollCount) || Object.keys(allUrls).filter(k => k.startsWith("poll-")).length !== pollCount ||
      Array.from({length:pollCount}, (_,i) => !allUrls["poll-"+i]).some(Boolean))
    throw new Error("投票分块不完整");
  const required = new Set(["top","terms"]);
  if (meta.total > meta.top) required.add("rest");
  if (Object.hasOwn(allUrls,"rest-extra")) {
    if (!allUrls.rest || !meta.restDetails) throw new Error("补充详情缺少后段目录");
    required.add("rest-extra");
  }
  if (meta.boxes) required.add("boxes");
  if (meta.credits) required.add("credits");
  if (allUrls["top-tail"]) required.add("top-tail");
  if (allUrls["credits-front"]) required.add("credits-front");
  await mkdir(output);
  const parts = {};
  for (const [key,url] of Object.entries(allUrls)) {
    if (key === "url-map" || !part.test(key) || typeof url !== "string" ||
        !/^\.\/data\/[a-z0-9-]+\.[0-9a-f]{16}\.json$/.test(url)) throw new Error("索引路径不合法");
    const path = join(site,url);
    if (!(await lstat(path)).isFile()) throw new Error("索引必须是普通文件");
    const bytes = await readFile(path);
    if (url !== "./data/" + key + "." + hash(bytes) + ".json") throw new Error("索引校验失败 " + key);
    const value = JSON.parse(bytes);
    if (required.delete(key)) parts[key] = value;
    if (key !== "rest-extra" && !(key === "rest" && allUrls["rest-extra"]) &&
        key !== "top-tail" && !(key === "top" && allUrls["top-tail"]))
      await writeFile(join(output,key+".json"),bytes);
  }
  // Restore one logical top prefix (and one logical tail with extras inline).
  if (allUrls["top-tail"]) {
    if (!parts.top || !parts["top-tail"]) throw new Error("缺少前段或后段索引");
    parts.top = mergeTop(parts.top, parts["top-tail"]);
    await writeFile(join(output,"top.json"),JSON.stringify(parts.top));
  }
  // The exporter and the rest of the build use one logical tail, including
  // when an older release stored extra inline.
  if (allUrls["rest-extra"]) {
    if (!parts.rest || !parts["rest-extra"]) throw new Error("缺少后段索引");
    if (Object.hasOwn(parts.rest,"extra")) throw new Error("后段详情重复");
    parts.rest.extra = unpackDetails(parts["rest-extra"],parts.rest.id.length);
    await writeFile(join(output,"rest.json"),JSON.stringify(parts.rest));
  }
  if (required.size || parts.top.id.length !== meta.top ||
      meta.top + (parts.rest?.id.length ?? 0) !== meta.total)
    throw new Error("索引分段与目录条数不符");
  for (const detail of [parts.top,parts.rest?.extra]) {
    if (detail && !!detail.age !== !!pollCount) throw new Error("投票分块与汇总列不符");
  }
  const index = new Search(parts.top,meta,parts.terms);
  if (parts.rest) index.complete(parts.rest);
  if (parts.boxes) index.setBoxes(parts.boxes);
  if (parts.credits) index.setCredits(new Credits(parts.credits,meta,{front:parts["credits-front"]}));
  if (index.page({q:"有详情"}).count !== meta.details) throw new Error("玩法详情数不符");
  if (index.page({q:"扩展 有详情"}).count !== meta.expansionDetails) throw new Error("扩展详情数不符");
  const {topHead, ...cleanMeta} = meta;
  await writeFile(join(output,"meta.json"),JSON.stringify(cleanMeta));
}
