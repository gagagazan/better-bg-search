import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {createBoard, empty, ratingSteps} from "../collection.js";
import {csvFile, csvRows, decodeCSV, headers, importLists, readLists, tableRows} from "../list-table.js";
import {exportTable, readTable} from "../sheet-actions.js";
import {xlsxFile} from "../xlsx.js";
import {unzip, zip} from "../table-zip.js";
import {oldCSV,oldXLSX,expectedList} from "./published-tables.mjs";

const names = new Map([[1,{name:"The Game",display:"我的游戏"}],[2,{name:"ゲーム"}]]);
const withoutID = ({id,...rest}) => rest;
const reviews = {1:{rating:0,comment:'中文，逗号, "引号"\n👩🏽‍🚀 e\u0301\t& < > '},2:{rating:6.5},9:{comment:"⭐️"}};
const list = createBoard("list","周末🎲",[2,1,3,9],{description:'简介\n"开始"',cloudIds:[2,9],color:"teal",reviews});
const other = createBoard("list","下一次",[1],{reviews:{1:{rating:9.5}}});
const blank = createBoard("list","空清单");
const tier = createBoard("tier","本月",[1]);
const bytes = async blob => new Uint8Array(await blob.arrayBuffer());

test("published CSV and XLSX preserve zero, blank scores and literal comments", async () => {
  const {boards} = await readTable(new File([oldCSV],"旧清单.csv"));
  assert.deepEqual(boards.map(withoutID),[expectedList]);
  // Node has no DOMParser. Check the old archive here and import it in Chromium.
  const sheet = await unzip(oldXLSX)("xl/worksheets/sheet1.xml");
  assert.match(sheet,/👩🏽‍🚀/);
});

test("the CSV example for assistants matches the downloadable template and imports as one list", () => {
  const guide = readFileSync(new URL("../llms.txt",import.meta.url),"utf8");
  const rows = csvRows(guide.match(/~~~csv\n([\s\S]*?)\n~~~/)[1]);
  assert.deepEqual(rows[0],headers);
  assert.ok(rows.every(row => row.length === headers.length));
  const {boards} = readLists(rows);
  assert.equal(boards.length,1);
  assert.deepEqual(boards[0].groups,[[342942,224517]]);
  assert.deepEqual(boards[0].reviews,{342942:{comment:"下次试试双人局"}});
});

test("both spreadsheet formats use stable IDs, real numeric scores, blank scores, names and an empty list", async () => {
  const rows = tableRows([list,other,tier,blank],names);
  assert.equal(rows.length,7);
  assert.deepEqual(rows[2].slice(0,5),["周末🎲",1,"我的游戏","The Game",0]);
  assert.deepEqual(rows[3].slice(1,6),[3,"","","",""]);
  const file = csvFile(rows);
  assert.deepEqual([...((await bytes(file)).subarray(0,3))],[239,187,191]);
  const parsed = await readTable(new File([file],"测试.csv"));
  assert.deepEqual(parsed.boards.map(withoutID),[list,other,blank].map(withoutID));
  const workbook = await xlsxFile(rows);
  const read = unzip(await bytes(workbook)), sheet = await read("xl/worksheets/sheet1.xml");
  assert.match(sheet,/<c r="E3" s="2"><v>0<\/v>/);
  assert.match(sheet,/A1:I7/);
  assert.match(sheet,/中文，逗号/);
  assert.match(sheet,/&amp; &lt; &gt; /);
  assert.equal(await read("xl/other"),null);
  const catalog = async ids => { assert.deepEqual(ids,[2,1,3,9]); return names; };
  assert.equal((await exportTable([list,other],"csv",catalog)).name,"BBGS-全部清单.csv");
  assert.deepEqual(csvRows(await (await exportTable([],"csv")).blob.text()),[headers]);
});

test("formula-looking text stays literal, including original apostrophes and spreadsheet escapes", async () => {
  const text = ["=a","+3 - 4","-5"," @test","\t=A1","\n=1","＝1","'plain","'=1","_x000D_","<f>1+1</f>"];
  const rows = text.map((v,i) => ["=清单",i+1,"","","",v,"","",""]);
  const file = csvFile([headers,...rows]);
  assert.match(await file.text(),/"'=清单",1,"","","","'=a"/);
  assert.deepEqual(csvRows(await file.text()).slice(1).map(c => c[5]),text);
  const read = unzip(await bytes(await xlsxFile([headers,...rows])));
  const data = await read("xl/worksheets/sheet1.xml");
  assert.doesNotMatch(data,/<f>/);
  assert.match(data,/_x005F_x000D_/);
  assert.match(data,/>=a<\/t>/);
});

test("BOM UTF-16LE/BE, UTF-8, GBK Chinese, TSV, semicolons, quotes and row endings", () => {
  const sample = "BGG ID,短评,评分\n224517,好玩,0";
  const data = Buffer.from("\ufeff"+sample,"utf16le");
  for (const [encoding,buf] of [["UTF-16LE",data],["UTF-16BE",Buffer.from(data).swap16()],
      ["UTF-8",Buffer.from(sample)],["GB18030",Buffer.from("4247472049442cb6ccc6c02cc6c0b7d60a3232343531372cbac3cde62c30","hex")]]) {
    assert.deepEqual(decodeCSV(buf),{encoding,text:sample});
  }
  assert.throws(() => decodeCSV(Uint8Array.of(239,187,191,255)),/编码/);
  assert.deepEqual(csvRows('id\tcomment\r\n20\t"甲\r\n乙"\r\n'),[["id","comment"],["20","甲\n乙"]]);
  assert.deepEqual(csvRows('id;comment\r20;"a;""b"""\r'),[["id","comment"],["20",'a;"b"']]);
  assert.equal(readLists(csvRows("\nID;评分\n2;8,5")).boards[0].reviews[2].rating,8.5);
  assert.throws(() => csvRows("id,短评\n12,好玩,推荐"),/第 2 行.*表头/);
  for (const bad of ['id,f\n1,"foo','id,f\n1,"foo"x','id,f\n1,fo"o']) assert.throws(() => csvRows(bad),/第 2 行/);
});

test("import accepts only permitted rating steps and complete graphemes, never truncates Unicode", () => {
  const family = "👨‍👩‍👧‍👦", items = ratingSteps.map((r,i) => [i+1,String(r),family.repeat(140)]);
  const head = ["bgg_id","score","notes"];
  const {boards:[b]} = readLists([head,...items],"测试");
  assert.deepEqual(Object.values(b.reviews).map(v=>v.rating),ratingSteps);
  assert.equal(b.reviews[4].comment,family.repeat(140));
  for (const score of ["-1","0.5","5.5","7.3","10.5","8.5000000000000000001","abc","=3","8分"])
    assert.throws(() => readLists([head,[1,score]]),/第 2 行/);
  assert.throws(() => readLists([head,[1,0,family.repeat(141)]]),/第 2 行.*140/);
  const [board] = readLists(csvRows('BGG ID,评分\n１２３,９．５\n2,'),"档案").boards;
  assert.deepEqual(board.reviews,{123:{rating:9.5}});
  assert.equal(board.title,"档案");
});

test("a malformed row, duplicate, invalid ID or column rejects the entire sheet", () => {
  for (const t of ["id\n-1","id\n4294967296","id\n0","id\n1.2","id\n12a","id,云评\n1,大概",
    "id,颜色\n1,xxx","id,评分,score\n1,1,2","游戏名称\n桌游","id,comment\n,短评","id\n1\n01","id\n",""]) {
    assert.throws(() => readLists(csvRows(t)),Error,t);
  }
  assert.throws(() => readLists(csvRows("id,清单,清单简介\n1,A,甲\n2,A,乙")),/第 3 行/);
  assert.throws(() => readLists(csvRows("id,清单\n1,A\n2,a")),/第 3 行/);
  assert.throws(() => readLists([["id"],...Array.from({length:10001},(_,i)=>[i+1])]),/10,000/);
});

test("preview defaults to copies, updating an existing list preserves unmentioned games and fields", async () => {
  const local = {...empty(),boards:[tier,list,other]};
  const source = "清单名称,BGG ID,评分\n周末🎲,1,8.5\n周末🎲,2,\n周末🎲,10,0\n新清单,2,7";
  const parsed = await readTable(source);
  const copy = importLists(local,parsed,false);
  assert.equal(copy.boards.length,5);
  assert.notEqual(copy.boards[3].title,list.title);
  assert.equal(copy.boards[1],list);
  const update = importLists(local,parsed,true);
  const [t,b,c,newList] = update.boards;
  assert.equal(b.id,list.id);
  assert.deepEqual(b.groups[0],[1,2,10,3,9]);
  assert.equal(b.description,list.description);
  assert.equal(b.color,list.color);
  assert.deepEqual(b.cloudIds,list.cloudIds);
  assert.deepEqual(b.reviews,{1:{rating:8.5,comment:reviews[1].comment},9:reviews[9],10:{rating:0}});
  assert.equal(c,other);
  assert.equal(t,tier);
  assert.equal(newList.title,"新清单");
  assert.equal(update.searches,local.searches);
  assert.equal(list.reviews[1].rating,0);
  const same = readLists(tableRows([list,other],names));
  assert.deepEqual(importLists(local,same,false),local);
  assert.deepEqual(importLists(local,same,true),local);
  const clear = await readTable("清单,ID,短评,云评\n周末🎲,1,,是");
  assert.deepEqual(importLists(local,clear,true).boards[1].reviews[1],{rating:0});
});

test("ZIP reader rejects truncation and bad CRC or inflated sizes before trusting XML", async () => {
  const raw = await bytes(await zip({"a.xml":"a".repeat(2000)},"application/zip"));
  assert.throws(() => unzip(raw.subarray(1,6)),/XLSX/);
  assert.throws(() => unzip(raw.subarray(0,-1)),/XLSX/);
  const view = new DataView(raw.buffer), directory = view.getUint32(raw.length-6,true);
  view.setUint32(directory+16,0,true);
  await assert.rejects(unzip(raw)("a.xml"),/XLSX/);
  view.setUint32(directory+24,0xffffffff,true);
  await assert.rejects(unzip(raw)("a.xml"),/过大/);
});
