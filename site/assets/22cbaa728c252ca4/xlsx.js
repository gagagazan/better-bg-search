import {maxBytes, maxRows} from "./list-table.js";
import {zip, unzip} from "./table-zip.js";

// One editable worksheet, shared with the CSV layout. Explicit string
// cells keep comments as text even if they start with a formula symbol.
const mime = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const pkg = "http://schemas.openxmlformats.org/package/2006/";
const prolog = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const types = prolog + '<Types xmlns="' + pkg + 'content-types">' +
  '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
  '<Default Extension="xml" ContentType="application/xml"/>' +
  '<Override PartName="/xl/workbook.xml" ContentType="' + mime + '.main+xml"/>' +
  '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
  '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>';
const workbook = prolog + '<workbook xmlns="' + main + '" xmlns:r="' + rel +
  '"><sheets><sheet name="桌游清单" sheetId="1" r:id="rId1"/></sheets></workbook>';
const styles = prolog + '<styleSheet xmlns="' + main + '">' +
  '<fonts count="3"><font><sz val="11"/><name val="Calibri"/></font>' +
  '<font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font>' +
  '<font><b/><color rgb="FF95412D"/><sz val="12"/><name val="Calibri"/></font></fonts>' +
  '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' +
  '<fill><patternFill patternType="solid"><fgColor rgb="FF38544A"/><bgColor indexed="64"/></patternFill></fill></fills>' +
  '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
  '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
  '<cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="center"/></xf>' +
  '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center"/></xf>' +
  '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' +
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf></cellXfs>' +
  '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

function relationships(entries) {
  return prolog + '<Relationships xmlns="' + pkg + 'relationships">' + entries.map(([type,path],i) =>
    '<Relationship Id="rId' + (i+1) + '" Type="' + rel + '/' + type + '" Target="' + path + '"/>'
  ).join("") + '</Relationships>';
}
function xmlText(text) {
  return text.replace(/_x[\da-f]{4}_/gi,s => "_x005F" + s)
    .replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
}
function worksheet(rows) {
  const widths = [20,14,30,36,14,56,10,36,15];
  const cols = widths.map((w,i) => '<col min="' + (i+1) + '" max="' + (i+1) + '" width="' + w + '" customWidth="1"/>');
  const range = "A1:I" + rows.length;
  const chunks = [prolog + '<worksheet xmlns="' + main + '"><dimension ref="' + range + '"/>' +
    '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
    '<sheetFormatPr defaultRowHeight="21"/><cols>' + cols.join("") + '</cols><sheetData>'];
  let length = 0;
  rows.forEach((row,i) => {
    const fields = row.map((value,j) => {
      if (value === "") return "";
      const style = !i ? 1 : j === 4 ? 2 : j === 5 || j === 7 ? 3 : 0;
      const cell = '<c r="' + String.fromCharCode(65+j) + (i+1) + '" s="' + style + '"';
      return typeof value === "number" ? cell + '><v>' + value + '</v></c>' :
        cell + ' t="inlineStr"><is><t xml:space="preserve">' + xmlText(value) + '</t></is></c>';
    });
    const line = '<row r="' + (i+1) + (i ? '">' : '" ht="28" customHeight="1">') + fields.join("") + '</row>';
    length += line.length;
    if (length > maxBytes) throw new Error("表格过大，请按清单拆分文件。");
    chunks.push(line);
  });
  chunks.push('</sheetData><autoFilter ref="' + range + '"/></worksheet>');
  return chunks.join("");
}
export function xlsxFile(rows) {
  return zip({
    "[Content_Types].xml":types,
    "_rels/.rels":relationships([["officeDocument","xl/workbook.xml"]]),
    "xl/workbook.xml":workbook,
    "xl/_rels/workbook.xml.rels":relationships([["worksheet","worksheets/sheet1.xml"],["styles","styles.xml"]]),
    "xl/styles.xml":styles,
    "xl/worksheets/sheet1.xml":worksheet(rows),
  },mime);
}

function xml(source) {
  if (!source || /<!DOCTYPE|<!ENTITY/i.test(source)) throw new Error("XLSX 缺少工作表或内容无效。");
  const doc = new DOMParser().parseFromString(source,"application/xml");
  if (nodes(doc,"parsererror").length) throw new Error("XLSX 内容损坏，请重新保存后再试。");
  return doc;
}
const nodes = (parent,name) => parent.getElementsByTagNameNS("*",name);
function richText(parent) {
  let text = "";
  for (const t of nodes(parent,"t")) if (t.parentNode.localName !== "rPh") text += t.textContent;
  return text.replace(/_x([\da-f]{4})_/gi,(_,hex) => String.fromCharCode(parseInt(hex,16)));
}
function insideXL(target) {
  const path = target.startsWith("/") ? target.slice(1) : "xl/" + target;
  if (!/^xl\/[^:\\?#]+\.xml$/i.test(path) || path.split("/").includes(".."))
    throw new Error("仅支持工作簿内的表格。");
  return path;
}
function readSheet(doc, strings) {
  const rows = [];
  const data = nodes(doc,"sheetData")[0];
  if (!data) throw new Error("未找到 XLSX 表格内容。");
  for (const row of nodes(data,"row")) {
    const n = Number(row.getAttribute("r") || rows.length+1);
    if (!Number.isInteger(n) || n <= rows.length || n > maxRows) throw new Error("XLSX 行号无效或行数过多。");
    while (rows.length < n-1) rows.push([]);
    const cells = [];
    for (const cell of nodes(row,"c")) {
      const ref = cell.getAttribute("r"), type = cell.getAttribute("t");
      let j = cells.length;
      if (ref) {
        const letters = /^[A-Z]{1,3}(?=\d+$)/i.exec(ref)?.[0];
        if (!letters) throw new Error("XLSX 单元格位置无效。");
        j = 0;
        for (const c of letters.toUpperCase()) j = j*26 + c.charCodeAt(0)-64;
        j--;
      }
      if (j >= 256 || j in cells) throw new Error("第 " + n + " 行列数过多或有重复单元格。");
      if (nodes(cell,"f").length || type === "e")
        throw new Error("第 " + n + " 行有公式或错误，请粘贴为值后再导入。");
      const value = nodes(cell,"v")[0]?.textContent ?? "";
      if (type === "s") {
        if (!/^\d+$/.test(value) || !Object.prototype.hasOwnProperty.call(strings,value)) throw new Error("第 " + n + " 行文字引用无效。");
        cells[j] = strings[value];
      } else cells[j] = type === "inlineStr" ? richText(cell) : value;
    }
    rows.push(cells);
  }
  return rows;
}

export async function xlsxRows(bytes) {
  const read = unzip(bytes);
  const book = xml(await read("xl/workbook.xml"));
  const rels = xml(await read("xl/_rels/workbook.xml.rels"));
  const sheets = nodes(book,"sheet");
  if (sheets.length !== 1) throw new Error("请将要导入的清单保存在同一张工作表中。");
  const id = sheets[0].getAttributeNS(rel,"id") || sheets[0].getAttribute("r:id");
  let sheetPath, stringsPath;
  for (const link of nodes(rels,"Relationship")) {
    if (link.getAttribute("TargetMode") === "External") continue;
    const kind = link.getAttribute("Type")?.split("/").pop();
    if (kind === "worksheet" && link.getAttribute("Id") === id) sheetPath = insideXL(link.getAttribute("Target"));
    if (kind === "sharedStrings") stringsPath = insideXL(link.getAttribute("Target"));
  }
  const strings = [];
  if (stringsPath) {
    const shared = xml(await read(stringsPath));
    for (const si of nodes(shared,"si")) strings.push(richText(si));
  }
  return readSheet(xml(await read(sheetPath)),strings);
}
