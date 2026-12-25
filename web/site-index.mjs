// Rebuild the UI from an already published, single-origin catalog. Only the
// hashed JSON referenced by the page is imported; never copy scripts or HTML.
import {lstat, mkdir, readFile, writeFile} from "node:fs/promises";
import {join} from "node:path";
import {hash} from "./serve.mjs";
import {Search} from "./engine.js";
import {Credits} from "./credits.js";

const part = /^(?:top|terms|rest(?:-extra)?|boxes|credits(?:-front)?|(?:thumb|large|poll|relation)-\d+|print-(?:\d+|rest))$/;
const nonnegative = n => Number.isSafeInteger(n) && n >= 0;

export async function restoreIndex(site, output) {
  if (!(await lstat(site)).isDirectory() || !(await lstat(join(site,"index.html"))).isFile() ||
      !(await lstat(join(site,"data"))).isDirectory()) throw new Error("站点缺少静态数据目录");
  const html = await readFile(join(site,"index.html"),"utf8");
  const config = html.match(/<script id="config" type="application\/json">([\s\S]*?)<\/script>/);
  if (!config || html.includes("data-bbgs-demo")) throw new Error("需要正式版 BBGS 站点");
  const {meta,urls,previewHost,coverBase,linkedCovers} = JSON.parse(config[1]);
  if (!meta || !urls || previewHost || coverBase || !!urls["thumb-0"] !== !!linkedCovers ||
      ![meta.total,meta.top,meta.details,meta.boxes].every(nonnegative) ||
      !meta.top || meta.top > meta.total || meta.details > meta.total || meta.boxes > meta.total ||
      !!meta.boxes !== !!meta.separateBoxes || !!meta.boxes !== !!urls.boxes ||
      !!meta.credits !== !!urls.credits ||
      (urls["credits-front"] && !urls.credits) ||
      (meta.total > meta.top) !== !!urls.rest)
    throw new Error("只支持完整的同源正式索引");
  const relationCount = meta.relationPacks ?? 0;
  if (![0,64].includes(relationCount) ||
      Object.keys(urls).filter(key => key.startsWith("relation-")).length !== relationCount ||
      Array.from({length:relationCount}, (_,i) => !urls["relation-"+i]).some(Boolean))
    throw new Error("关联分块不完整");
  const pollCount = meta.pollPacks ?? 0;
  if (![0,64].includes(pollCount) || Object.keys(urls).filter(k => k.startsWith("poll-")).length !== pollCount ||
      Array.from({length:pollCount}, (_,i) => !urls["poll-"+i]).some(Boolean))
    throw new Error("投票分块不完整");
  const required = new Set(["top","terms"]);
  if (meta.total > meta.top) required.add("rest");
  if (Object.hasOwn(urls,"rest-extra")) {
    if (!urls.rest || !meta.restDetails) throw new Error("补充详情缺少后段目录");
    required.add("rest-extra");
  }
  if (meta.boxes) required.add("boxes");
  if (meta.credits) required.add("credits");
  if (urls["credits-front"]) required.add("credits-front");
  await mkdir(output);
  const parts = {};
  for (const [key,url] of Object.entries(urls)) {
    if (!part.test(key) || typeof url !== "string" ||
        !/^\.\/data\/[a-z0-9-]+\.[0-9a-f]{16}\.json$/.test(url)) throw new Error("索引路径不合法");
    const path = join(site,url);
    if (!(await lstat(path)).isFile()) throw new Error("索引必须是普通文件");
    const bytes = await readFile(path);
    if (url !== "./data/" + key + "." + hash(bytes) + ".json") throw new Error("索引校验失败 " + key);
    const value = JSON.parse(bytes);
    if (required.delete(key)) parts[key] = value;
    if (key !== "rest-extra" && !(key === "rest" && urls["rest-extra"]))
      await writeFile(join(output,key+".json"),bytes);
  }
  // The exporter and the rest of the build use one logical tail, including
  // when an older release stored extra inline.
  if (urls["rest-extra"]) {
    if (Object.hasOwn(parts.rest,"extra")) throw new Error("后段详情重复");
    parts.rest.extra = parts["rest-extra"];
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
  await writeFile(join(output,"meta.json"),JSON.stringify(meta));
}
