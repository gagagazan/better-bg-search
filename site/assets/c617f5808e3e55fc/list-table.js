import {boardTitle, checkBoard, createBoard, listPalette, maxGames, mergeBackup, reviewOf} from "./collection.js";
import {fold} from "./query.js";

// CSV and XLSX have the same editable columns. The ID, not a localized
// title or row number, identifies the game. Row order gives the list order.
export const headers = ["清单名称","BGG ID","游戏名称","BGG 原名","我的评分","短评","云评","清单简介","清单颜色"];
export const maxRows = 100_001;
export const maxBytes = 64 * 1024 * 1024;
const tooLarge = "表格过大，请按清单拆分文件。";

export function tableRows(boards, catalog) {
  const rows = [headers];
  for (const b of boards) {
    if (b.type !== "list") continue;
    const ids = b.groups[0], cloud = new Set(b.cloudIds);
    if (rows.length + Math.max(1,ids.length) > maxRows) throw new Error(tooLarge);
    for (let i = 0; i < Math.max(1,ids.length); i++) {
      const id = ids[i], game = catalog.get(id), entry = b.reviews?.[id];
      rows.push([b.title,id ?? "",game?.display || game?.name || "",game?.name ?? "",
        entry?.rating ?? "",entry?.comment ?? "",id ? cloud.has(id) ? "是" : "否" : "",
        i ? "" : b.description ?? "",i ? "" : listPalette[b.color] ?? ""]);
    }
  }
  if (rows.length === 1) throw new Error("还没有可导出的清单。");
  return rows;
}

// Excel opens UTF-8 reliably with the BOM. Prefix formula-like text and
// literal leading apostrophes reversibly. XLSX uses explicit text cells.
const protect = /^(?:['\t\r\n]|\s*[=+@\-＝＋＠－])/u;
function csvField(value) {
  if (typeof value === "number") return String(value);
  return '"' + (protect.test(value) ? "'" : "") + value.replaceAll('"','""') + '"';
}
export function csvFile(rows) {
  const out = new Blob(["\ufeff",rows.map(row => row.map(csvField).join(",")).join("\r\n"),"\r\n"],
    {type:"text/csv;charset=utf-8"});
  if (out.size > maxBytes) throw new Error(tooLarge);
  return out;
}

export function decodeCSV(bytes) {
  if (bytes.byteLength > maxBytes) throw new Error(tooLarge);
  const [a,b,c] = bytes;
  const decode = encoding => ({encoding,text:new TextDecoder(encoding,{fatal:true}).decode(bytes)});
  try {
    if (a === 255 && b === 254) return decode("UTF-16LE");
    if (a === 254 && b === 255) return decode("UTF-16BE");
    if (a === 239 && b === 187 && c === 191) return decode("UTF-8");
    try { return decode("UTF-8"); }
    catch { return decode("GB18030"); }
  } catch { throw new Error("无法识别 CSV 编码，请另存为 UTF-8 后再试。"); }
}

export function csvRows(text) {
  text = text.replace(/^\ufeff/,"").replace(/\r\n?/g,"\n");
  const header = text.trimStart().split("\n",1)[0];
  const sep = header.includes(",") ? "," : header.includes("\t") ? "\t" : ";";
  const rows = [];
  let row = [], start = 0, quoted = false, closed = false;
  function bad() { throw new Error("第 " + (rows.length+1) + " 行的 CSV 引号不完整。"); }
  for (let i = 0; i <= text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i+1] === '"') i++;
      else if (c === '"') { quoted = false; closed = true; }
      continue;
    }
    if (c === sep || c === "\n" || i === text.length) {
      const value = closed ? text.slice(start+1,i-1).replaceAll('""','"') : text.slice(start,i);
      row.push(value);
      if (row.length > 256 || rows.length > maxRows) throw new Error(tooLarge);
      if (c !== sep) {
        if (i < text.length || start < i || row.length > 1) rows.push(row);
        row = [];
      }
      start = i+1;
      closed = false;
    } else if (closed) bad();
    else if (c === '"') {
      if (i !== start) bad();
      quoted = true;
    }
  }
  if (quoted) bad();
  const width = rows.find(row => row.some(cell => cell.trim()))?.length;
  if (width) rows.forEach((cells,i) => {
    if (cells.length > width && cells.slice(width).some(v => v.trim()))
      throw new Error("第 " + (i+1) + " 行比表头多出内容。含逗号的短评请用双引号括起来。");
  });
  if (headers.every(h => rows[0]?.includes(h))) {
    for (const cells of rows) for (let j = 0; j < cells.length; j++) {
      const cell = cells[j];
      if (cell[0] === "'" && protect.test(cell.slice(1))) cells[j] = cell.slice(1);
    }
  }
  return rows;
}

const aliases = {
  title:["清单名称","清单名","清单","list","listname"], id:["bggid","id","游戏id","桌游id"],
  rating:["我的评分","个人评分","评分","分数","rating","score"],
  comment:["短评","我的短评","评论","备注","comment","review","notes"],
  cloud:["云评","cloud"],description:["清单简介","简介","description"],color:["清单颜色","颜色","color"],
};
function columns(cells) {
  const result = {};
  cells.forEach((cell,i) => {
    const name = fold(String(cell).normalize("NFKC").replace(/[_\s-]/g,""));
    for (const [key,names] of Object.entries(aliases)) if (names.includes(name)) {
      if (key in result) throw new Error("表格有重复列「" + cell + "」。");
      result[key] = i;
    }
  });
  if (!("id" in result)) throw new Error("表格首行需要「BGG ID」列。请参考导出的清单。");
  return result;
}
function numeric(text) {
  if (!text) return undefined;
  const value = text.normalize("NFKC").replace(",",".");
  if (!/^\d+(?:\.(?:0+|50*))?$/.test(value)) throw new Error("评分请填整数或半分，未评分请留空。");
  return Number(value);
}
function marked(text) {
  if (/^(是|1|true|yes|云评|✓)$/i.test(text)) return true;
  if (/^(否|0|false|no|)$/i.test(text)) return false;
  throw new Error("云评请填「是」或「否」。");
}
function colorOf(value) {
  if (!value || value === "不显示") return undefined;
  const color = Object.keys(listPalette).find(key => key === value || listPalette[key] === value);
  if (!color) throw new Error("清单颜色请使用导出表格中的颜色名，或留空。");
  return color;
}

export function readLists(rows, defaultName = "导入的清单") {
  if (rows.length > maxRows) throw new Error(tooLarge);
  const nonempty = value => String(value ?? "").trim() !== "";
  const start = rows.findIndex(row => row.some(nonempty));
  if (start < 0) throw new Error("表格是空的。");
  const fields = columns(rows[start]), lists = new Map();
  for (let i = start+1; i < rows.length; i++) {
    const cells = rows[i];
    if (!cells.some(nonempty)) continue;
    const raw = field => String(cells[fields[field]] ?? "");
    const get = field => raw(field).trim();
    try {
      const title = boardTitle(get("title") || defaultName), word = fold(title);
      let b = lists.get(word);
      if (!b) {
        b = {title,ids:new Set(),reviews:{},cloudIds:[]};
        lists.set(word,b);
      }
      if (b.title !== title) throw new Error("清单名「" + title + "」与「" + b.title + "」检索时相同，请统一名称。");
      for (const key of ["description","color"]) {
        const value = key === "color" ? colorOf(get(key)) : get(key);
        if (!value) continue;
        if (b[key] && value !== b[key]) throw new Error("同一清单的简介或颜色不一致。");
        b[key] = value;
      }
      // A metadata-only row represents an explicitly named empty list.
      if (!get("id") && get("title") && cells.every((v,j) =>
        !nonempty(v) || [fields.title,fields.description,fields.color].includes(j))) continue;
      const text = get("id").normalize("NFKC"), id = Number(text);
      if (!/^\d+$/.test(text) || id < 1 || id > 0xffffffff) throw new Error("请填写有效的 BGG ID。");
      if (b.ids.has(id)) throw new Error("清单「" + title + "」中重复出现 BGG ID " + id + "。");
      if (b.ids.size >= maxGames) throw new Error("每份清单最多 10,000 款。");
      b.ids.add(id);
      const review = reviewOf({rating:numeric(get("rating")),comment:raw("comment")});
      if (review) b.reviews[id] = review;
      if (marked(get("cloud"))) b.cloudIds.push(id);
    } catch (error) { throw new Error("第 " + (i+1) + " 行，" + error.message,{cause:error}); }
  }
  if (!lists.size) throw new Error("表格里还没有游戏。");
  const boards = Array.from(lists.values(),b => createBoard("list",b.title,[...b.ids],b));
  return {boards,fields};
}

// Importing a marked-up sheet can update existing games by ID. Missing
// columns and games omitted from the sheet never erase local records.
export function importLists(local, {boards,fields}, update) {
  if (!update) return mergeBackup(local,{boards,searches:[]}).data;
  const target = local.boards.slice();
  const byName = new Map();
  target.forEach((b,i) => { if (b.type === "list") byName.set(fold(b.title),i); });
  for (const incoming of boards) {
    const i = byName.get(fold(incoming.title));
    if (i === undefined) { target.push(incoming); continue; }
    const old = target[i], ids = new Set(incoming.groups[0]), cloud = new Set(old.cloudIds);
    const reviews = {...old.reviews};
    for (const id of ids) {
      const review = {...reviews[id]};
      for (const field of ["rating","comment"]) if (field in fields) review[field] = incoming.reviews?.[id]?.[field];
      const next = reviewOf(review);
      if (next) reviews[id] = next;
      else delete reviews[id];
      if ("cloud" in fields) cloud.delete(id);
    }
    for (const id of incoming.cloudIds ?? []) cloud.add(id);
    for (const id of old.groups[0]) ids.add(id);
    target[i] = checkBoard({...old,groups:[[...ids]],reviews,cloudIds:[...cloud],
      description:"description" in fields ? incoming.description : old.description,
      color:"color" in fields ? incoming.color : old.color});
  }
  return {...local,boards:target};
}
