import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,rm,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {Search} from "../engine.js";
import {toolsFor} from "../webmcp.js";
import {queryCatalog} from "../agent-catalog.js";
import {readShareURL} from "../share.js";
import {trialTags} from "../origin-trials.mjs";

function fixture() {
  const engine = new Search({
    id:[20,21,22],name:["Ark Nova","同名","1830"],year:[2021,2020,1986],display:{0:"方舟动物园"},
    alias:{0:["方舟動物園","Zoo"]},rank:[1,2,3],average:[8.5,7,6],expansion:[0,0,0],
    minPlayers:[1,2,3],maxPlayers:[4,2,6],recommended:[[1,3],[2,2],null],best:[[2,2],null,null],
    time:[150,60,240],weight:[3.8,2,4],box:{},
  },{top:3,total:5,restTypes:[1,1,0]}, {});
  engine.complete({id:[24,25],name:["同名","Extra"],alias:{1:["扩展 A"]},year:[2018,2024],
    expansion:[0,1],rank:[null,null],average:[5,7.8],box:{}});
  const api = toolsFor(job => queryCatalog(engine,job),"https://example.org/app/?private=secret#q=%40mine");
  const [search,list] = api;
  return {engine,api,search:search.execute,list:games=>list.execute({title:"周末 🪴",games})};
}

test("WebMCP searches have identical semantics to the page, with a clean, portable link",async () => {
  const {engine,api,search} = fixture();
  assert.deepEqual(api.map(tool=>tool.name),["bbgs_search","bbgs_preview_list"]);
  assert.ok(api.every(t=>t.annotations.readOnlyHint && t.annotations.untrustedContentHint));
  const result = await search({players:2,playerMode:"recommended",maxMinutes:60,kind:"base"});
  const expected = engine.page({q:"rp2 60m !x"});
  assert.equal(result.url,"https://example.org/app/#q=rp2+60m+%21x");
  assert.equal(result.count,expected.count);
  assert.equal(result.unknown,expected.unknown);
  assert.deepEqual(result.games.map(g=>g.id),[21]);
  assert.deepEqual((await search({players:2,playerMode:"best"})).games.map(g=>g.id),[20]);
  assert.deepEqual((await search({players:2})).games.map(g=>g.id),[20,21]);
  assert.equal((await search({kind:"expansion"})).games[0].id,25);
  assert.equal((await search({query:"年份＞＝2020",sort:"average",page:4})).url,
    "https://example.org/app/#q=%E5%B9%B4%E4%BB%BD%3E%3D2020&sort=average");
  assert.equal((await search({})).url,"https://example.org/app/");
});

test("WebMCP cannot read a private list, even after the identical page query was cached",async () => {
  const {engine,search} = fixture();
  engine.setPersonalIndex(new Map([["mine",new Set([21,24])]]));
  assert.equal(engine.page({q:"@mine"}).count,2);
  const cache = engine.cache;
  for (const query of ["@mine","！＠mine","personal:mine","MY:mine","清單名：mine","个人标签:mine",
    "我的标签:mine","list!=mine","p2|清单:mine","!(我的:mine)","@","@other"]) {
    const result = await search({query});
    assert.match(result.error,/公开目录/,query);
    assert.deepEqual(Object.keys(result),["error"]);
  }
  assert.equal((await search({query:"id:20"})).count,1);
  assert.equal(engine.cache,cache);
  assert.equal(engine.page({q:"@mine"}).count,2);
});

test("preview resolves a batch of aliases, numeric titles and IDs, in order, without saving",async () => {
  const {list} = fixture();
  const data = await list([{name:"方舟動物園"},{name:"Zoo"},{name:"Ark NOVA"},{name:"同名",year:2018},
    {name:"1830"},{id:25,name:"扩展 A"},{id:24}]);
  assert.equal(data.unique,4);
  assert.equal(data.unresolved,0);
  assert.equal(data.saved,false);
  assert.deepEqual(data.items.map(x=>x.duplicateOf),[undefined,1,1,undefined,undefined,undefined,4]);
  assert.ok(data.previewURL.startsWith("https://example.org/app/#s="));
  const board = await readShareURL(data.previewURL);
  assert.equal(board.title,"周末 🪴");
  assert.equal(board.type,"list");
  assert.deepEqual(board.groups,[[20,24,22,25]]);
});

test("no partial list is generated for ambiguous, missing or contradictory data",async () => {
  const {list} = fixture();
  const result = await list([{name:"同名"},{name:"Ark"},{id:20,name:"同名"},{id:24,year:1995},{id:999},{id:25}]);
  assert.deepEqual(result.items.map(i=>i.status),["ambiguous","not_found","conflict","conflict","not_found","matched"]);
  assert.deepEqual(result.items[0].candidates.map(r=>r.id),[21,24]);
  assert.equal(result.unresolved,5);
  assert.equal(result.previewURL,undefined);
});

test("tool inputs are bounded even if the browser skips schema validation",async () => {
  const {search,list} = fixture();
  for (const args of [null,[],{players:"2"},{playerMode:"best"},{players:1.5},{page:-1},{sort:"constructor"},
    {kind:"toString"},{query:"x".repeat(961)},{query:"a\nb"},{random:true},{personal:true}])
    assert.ok((await search(args)).error);
  for (const games of [[],Array(101).fill({id:20}),[{}],[{name:"  "}],[{id:0}],[{name:"\ud800"}],[{id:1,secret:true}]])
    assert.ok((await list(games)).error);
});

test("the static build includes only configured, current, public WebMCP metadata",async t => {
  const dir = await mkdtemp(join(tmpdir(),"bbgs-trial-"));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const file = join(dir,"trials.txt");
  const token = (version,fields={}) => {
    const data = Buffer.from(JSON.stringify({feature:"WebMCP",origin:"https://example.org:443",
      isSubdomain:true,expiry:Math.floor(Date.now()/1000)+3600,...fields}));
    const header = Buffer.alloc(69);
    header[0]=version;
    header.writeUInt32BE(data.length,65);
    return Buffer.concat([header,data]).toString("base64");
  };
  const a=token(2), b=token(3);
  assert.equal(await trialTags(),"");
  await writeFile(file,[a,b,a,token(3,{expiry:1})].join("\r\n"));
  const tags = await trialTags(file);
  assert.equal(tags.split("\n").length,2);
  assert.ok(tags.includes(a) && tags.includes(b));
  await writeFile(join(dir,"index.html"),"<head>"+tags+"<script>bad()</script></head>");
  assert.equal(await trialTags(undefined,dir),tags);
  for (const invalid of ["private-key",b+'" onload="bad()',token(1),token(2,{feature:"Other"}),token(3,{isThirdParty:true})]) {
    await writeFile(file,invalid);
    await assert.rejects(trialTags(file),/WebMCP/);
  }
  await writeFile(file,"");
  assert.equal(await trialTags(file,dir),"");
});
