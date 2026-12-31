import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,readFile,rm,writeFile} from "node:fs/promises";
import {runInNewContext} from "node:vm";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {Search} from "../engine.js";
import {toolsFor} from "../webmcp.js";
import {queryCatalog} from "../agent-catalog.js";
import {readShareURL} from "../share.js";
import {trialTags} from "../origin-trials.mjs";

function fixture(previewImport) {
  const engine = new Search({
    id:[20,21,22],name:["Ark Nova","同名","1830"],year:[2021,2020,1986],display:{0:"方舟动物园"},
    alias:{0:["方舟動物園","Zoo"]},rank:[1,2,3],average:[8.5,7,6],expansion:[0,0,0],
    minPlayers:[1,2,3],maxPlayers:[4,2,6],recommended:[[1,3],[2,2],null],best:[[2,2],null,null],
    editionRows:[2,1,0],editionGroups:[[],[[0]],[[1]]],
    time:[150,60,240],weight:[3.8,2,4],box:{},
  },{top:3,total:5,editionLanguages:["Chinese","English"],restTypes:[1,1,0]}, {});
  engine.complete({id:[24,25],name:["同名","Extra"],alias:{1:["扩展 A"]},year:[2018,2024],
    expansion:[0,1],rank:[null,null],average:[5,7.8],box:{}});
  const api = toolsFor(job => queryCatalog(engine,job),"https://example.org/app/?private=secret#q=%40mine",previewImport);
  const [search,list,prepare] = api;
  return {engine,api,search:search.execute,list:games=>list.execute({title:"周末 🪴",games}),
    prepare:(games,options)=>prepare.execute({title:"周末 🪴",games},options)};
}

test("the guide waits for late registration and runs one read-only search",async () => {
  const guide = await readFile(new URL("../llms.txt",import.meta.url),"utf8");
  const example = guide.match(/~~~js\n([\s\S]*?)\n~~~/)[1];
  const {api} = fixture();
  let checks = 0, calls = 0;
  const modelContext = {
    getTools:async () => ++checks === 1 ? [] : api,
    async executeTool(tool,args) {
      calls++;
      assert.equal(tool.name,"bbgs_search");
      return JSON.stringify(await tool.execute(args));
    },
  };
  const result = await runInNewContext(example,{document:{modelContext},setTimeout:queueMicrotask});
  assert.equal(calls,1);
  assert.equal(result.url,"https://example.org/app/#q=rp2+60m+%21x");
  assert.equal(result.games[0].id,21);
  modelContext.getTools = async () => [];
  assert.equal(await runInNewContext(example,{document:{modelContext},setTimeout:queueMicrotask}),"尚未发现 bbgs_search");
  assert.equal(calls,1);
});

test("WebMCP searches have identical semantics to the page, with a clean, portable link",async () => {
  const {engine,api,search} = fixture();
  assert.deepEqual(api.map(tool=>tool.name),["bbgs_search","bbgs_preview_list","bbgs_prepare_list_import"]);
  assert.deepEqual(api.map(t=>t.annotations.readOnlyHint),[true,true,false]);
  assert.ok(api.every(t=>t.annotations.untrustedContentHint));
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

test("import keeps the first position and the only non-empty review, without exposing comments",async () => {
  const drafts = [], jobs = [];
  const {engine,list} = fixture();
  const prepare = toolsFor(job => {
    jobs.push(job);
    return queryCatalog(engine,job);
  },"https://example.org/",board => drafts.push(board))[2];
  const comment = "棋".repeat(136) + "👩🏽‍🚀\r\ne\u0301好";
  const normalized = comment.replace("\r\n","\n");
  const result = await prepare.execute({title:"  周末 🪴 ",games:[
    {name:"同名",year:2018},{name:"Zoo",comment},{id:24,comment:"来自原文"},
    {name:"方舟動物園",comment:normalized},{id:20,comment:" "},{id:25},
  ]});
  assert.equal(result.previewOpened,true);
  assert.equal(result.saved,false);
  assert.equal(result.unique,3);
  assert.equal(result.unresolved,0);
  assert.equal(result.previewURL,undefined);
  assert.doesNotMatch(JSON.stringify([jobs,result]),/来自原文|棋|周末|comment/);
  assert.equal(drafts.length,1);
  assert.equal(drafts[0].title,"周末 🪴");
  assert.deepEqual(drafts[0].groups,[[24,20,25]]);
  assert.deepEqual(drafts[0].reviews,{20:{comment:normalized},24:{comment:"来自原文"}});
  assert.ok((await list([{id:20,comment}])).error);
});

test("import reports all unresolved rows and both conflicting review sources without opening a partial draft",async () => {
  const drafts = [], {prepare} = fixture(board=>drafts.push(board));
  const result = await prepare([{name:"同名"},{name:"Ark"},{id:20,name:"同名"},{id:24,year:1995},
    {id:20},{name:"Zoo",comment:"原评甲"},{name:"方舟动物园",comment:"原评乙"},{id:25}]);
  assert.deepEqual(result.items.map(i=>i.status),
    ["ambiguous","not_found","conflict","conflict","matched","duplicate","comment_conflict","matched"]);
  assert.equal(result.items[6].conflictWith,6);
  assert.equal(result.items[6].row,7);
  assert.equal(result.unresolved,5);
  assert.equal(result.previewOpened,false);
  assert.doesNotMatch(JSON.stringify(result),/原评/);
  assert.deepEqual(drafts,[]);
});

test("import enforces the existing review rules, 100-row limit and cancellation even without schema checks",async () => {
  const drafts = [], {prepare,engine} = fixture(board=>drafts.push(board));
  for (const games of [[],[{}],[{id:20,rating:5}],[{id:20,comment:1}],[{id:20,comment:"\0"}],
    [{id:20,comment:"\ud800"}],Array(101).fill({id:20})]) assert.ok((await prepare(games)).error);
  assert.match((await prepare([{id:25},{id:20,comment:"👨‍👩‍👧‍👧".repeat(141)}])).error,/第 2 行.*140/);
  const controller = new AbortController();
  const tool = toolsFor(job => {
    controller.abort();
    return queryCatalog(engine,job);
  },"https://example.org/",board=>drafts.push(board))[2];
  const args = {title:"测试",games:[{id:20}]};
  assert.match((await tool.execute(args,{signal:controller.signal})).error,/取消/);
  assert.match((await prepare(args.games,{signal:controller.signal})).error,/取消/);
  assert.deepEqual(drafts,[]);
  assert.equal((await prepare(Array(100).fill({id:20}))).previewOpened,true);
  assert.deepEqual(drafts[0].groups,[[20]]);
  assert.equal(drafts[0].reviews,undefined);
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

test("WebMCP and the page share edition labels and missing-language semantics",async () => {
  const {engine,search} = fixture();
  for (const query of ["有中文","!有中文","有中文 rp2 60m !x","lang:en"]) {
    const result = await search({query});
    const page = engine.page({q:query});
    assert.equal(result.count,1,query);
    assert.equal(result.unknown,page.unknown);
    assert.deepEqual(result.games.map(g=>g.id),page.rows.map(g=>g.id));
  }
  assert.match((await search({query:"lang:简体中文"})).error,/未收录版本语言/);
});
