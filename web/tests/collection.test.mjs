import test from "node:test";
import assert from "node:assert/strict";
import {changeBoard, changeTags, checkBoard, convertBoard, createBoard, countGames, deleteSearch, empty,
        groupOf, maxGames, mergeBackup, move, parseBackup, saveSearch, serialize, tagIndex} from "../collection.js";
import {readShareURL, makeShareURL} from "../share.js";
import {usesPersonal} from "../library-bridge.js";
import {normalizeSyntax} from "../query.js";
import {insertSuggestion, suggestions} from "../filters.js";

test("lists stay independent when copied into the unranked queue", () => {
  const list = createBoard("list","周末",[12,45,23]);
  const tier = convertBoard(list);
  assert.notEqual(list.id,tier.id);
  assert.notEqual(tier.groups[5],list.groups[0]);
  assert.deepEqual(tier.groups,[[],[],[],[],[],[12,45,23]]);
  const first = move(tier,45,0);
  const next = move(first,23,0,45);
  assert.deepEqual(next.groups,[[23,45],[],[],[],[],[12]]);
  assert.deepEqual(move(next,45,0,23).groups[0],[45,23]);
  assert.equal(groupOf(next,12),5);
  assert.equal(countGames(move(next,45,-1)),2);
  assert.equal(countGames(move(next,45,4)),3);
  assert.equal(move(next,23,0,23),next);
  assert.deepEqual(list.groups,[[12,45,23]]);
  assert.equal(countGames(move(list,12)),3);
  assert.throws(()=>move(list,2,3));
  assert.throws(()=>createBoard("tier","  "));
  assert.throws(()=>checkBoard({...tier,groups:[[12],[],[],[],[],[12]]}));
});

test("tier to list keeps all ranks in order, pending last, with a new independent ID", () => {
  const groups = [[89,34],[10],[],[8,5],[140],[22,3]];
  const board = checkBoard({...createBoard("tier","聚会游戏"), groups});
  const list = convertBoard(board);
  assert.equal(list.type,"list");
  assert.equal(list.title,board.title);
  assert.notEqual(list.id,board.id);
  assert.deepEqual(list.groups,[[89,34,10,8,5,140,22,3]]);
  assert.deepEqual(convertBoard(list).groups,[[],[],[],[],[],list.groups[0]]);
  const saved = changeBoard(changeBoard(empty(),board),move(list,89,-1));
  assert.deepEqual(parseBackup(serialize(saved)).boards[0].groups,groups);
  assert.deepEqual(saved.boards[1].groups,[[34,10,8,5,140,22,3]]);
  const all = Array.from({length:maxGames},(_,i) => maxGames-i);
  assert.deepEqual(convertBoard(createBoard("tier","全部",all)).groups,[all]);
});

test("three distinct, searchable personal tags per game and a folded index", () => {
  let data = changeTags(empty(),1,["想玩","大盒","周五 晚"]);
  assert.throws(()=>changeTags(data,1,["1","2","3","4"]));
  assert.throws(()=>changeTags(data,1,["A","a"]));
  for (const bad of [""," a\nb ",'a"b',"a".repeat(41)]) assert.throws(()=>changeTags(data,1,[bad]));
  data = changeTags(data,2,["想玩","Party"]);
  data = changeTags(data,3,["party"]);
  assert.deepEqual(tagIndex(data.tags).map(x=>x.ids).sort(), [[1],[1],[1,2],[2,3]]);
  assert.equal(changeTags(data,2,[]).tags.has(2),false);
  assert.equal(data.tags.size,3);
});

test("load local data only for private predicates, outside quoted titles", () => {
  for (const text of ["!@想玩", "！＠想玩", '(@"周五 晚"|@家人)', '"mail@host" my!=已玩',
    "我的標籤:已玩", "個人标签!=已玩", "我的 ： 已玩", "personal=Book", "合作|我的:聚会"])
    assert.equal(usesPersonal(normalizeSyntax(text)),true,text);
  for (const text of ["email@example.org", 'n:"mail @host"', '"我的:已玩"', '"unfinished @label',
    "n:abc@def", "r<=100 rp2", "c:抽象", "mygame:house"])
    assert.equal(usesPersonal(normalizeSyntax(text)),false,text);
});

test("backups from narrower character tables preserve spelling without double-counting", () => {
  const legacy = {boards:[],tags:new Map([[5,["已眾籌","已众筹"]],[7,["已众筹"]]])};
  const restored = parseBackup(serialize(legacy));
  assert.deepEqual(restored,legacy);
  assert.deepEqual(mergeBackup(empty(),restored).data,{...legacy,searches:[]});
  assert.deepEqual(tagIndex(restored.tags),[{title:"已眾籌",words:["已众筹"],count:2,ids:[5,7]}]);
  assert.throws(()=>changeTags(empty(),1,["桌墊","桌垫"]));
  assert.throws(()=>parseBackup(serialize({boards:[],tags:new Map([[5,["桌垫","桌垫"]]])})));
});

test("saved searches keep only committed conditions and ordering, newest first", () => {
  const data = changeBoard(changeTags(empty(),11,["周五 晚"]),createBoard("list","周末",[11]));
  const q = '（合作｜推理） ＲＰ２ ！扩展 @「周五 晚」';
  const saved = saveSearch(data,{q, sort:"-average", page:13, theme:"D"});
  const first = saved.searches[0];
  assert.match(first.id,/^[a-f0-9]{32}$/);
  assert.equal(first.q,'(合作|推理) RP2 !扩展 @"周五 晚"');
  assert.deepEqual(first,{id:first.id, q:first.q, sort:"-average", title:first.q});
  assert.deepEqual(data.searches,[]);
  assert.equal(saved.boards,data.boards);
  assert.equal(saved.tags,data.tags);
  assert.throws(() => saveSearch(saved,{q:" "+first.q+" ",sort:first.sort,title:"另存"}), /已保存/);
  const pair = saveSearch(saved,{q,sort:"rank",title:" 周末聚会 "});
  const second = pair.searches[0];
  assert.equal(second.title,"周末聚会");
  assert.deepEqual(pair.searches,[second,first]);
  assert.throws(() => saveSearch(pair,{...first,sort:second.sort}), /已保存/);
  const edited = saveSearch(pair,{...first,title:"聚会高分"});
  assert.deepEqual(edited.searches,[{...first,title:"聚会高分"},second]);
  assert.notEqual(first.title,"聚会高分");
  const removed = deleteSearch(edited,first.id);
  assert.deepEqual(removed.searches,[second]);
  assert.equal(edited.searches.length,2);
  assert.throws(() => saveSearch(removed,first), /找不到/);
  assert.throws(() => deleteSearch(removed,first.id), /找不到/);
  assert.deepEqual(parseBackup(serialize(edited)),edited);
});

test("saved search validation rejects malformed rows and normalizes punctuation outside quotes", () => {
  const initial = empty();
  const saved = saveSearch(initial,{q:'原名：「Brass：Birmingham」',sort:"rank"});
  const first = saved.searches[0];
  assert.equal(first.q,'原名:"Brass：Birmingham"');
  const long = saveSearch(initial,{q:"🌸".repeat(512),sort:"time"});
  assert.equal(long.searches[0].title,"🌸".repeat(32));
  for (const extra of [
    {id:null}, {id:""}, {id:"__proto__"}, {sort:"__proto__"}, {sort:1}, {sort:null},
    {q:"  "}, {q:"，"}, {q:2}, {q:"1\n2"}, {q:"\ud800"}, {q:"x".repeat(1025)},
    {q:"🌸".repeat(513)}, {q:"≤".repeat(513)}, {title:""}, {title:"x".repeat(161)},
    {title:"\u202e"}, {title:["a"]},
  ]) assert.throws(() => saveSearch(saved,{...first,...extra}));
  const base = JSON.parse(serialize(saved));
  assert.equal(base.version,2);
  assert.equal(parseBackup(JSON.stringify({...base,version:1,searches:[]})).searches,undefined);
  for (const searches of [
    undefined, {}, [null], [first,first], [first,{...first,id:"0".repeat(32)}],
    [{...first,sort:"bad"}], [{...first,id:undefined}], [{...first,title:undefined}],
    [{...first,q:"\n"}], [{...first,q:"x".repeat(1025)}],
  ]) assert.throws(() => parseBackup(JSON.stringify({...base,searches})));
  assert.throws(() => parseBackup(JSON.stringify({...base,version:3})));
});

test("merging searches preserves local titles, keeps both edits, and survives different catalog versions", () => {
  const src = saveSearch(empty(),{q:"c:今后新增的类别",sort:"rank",title:"原件"});
  const original = src.searches[0];
  const local = saveSearch(src,{...original,q:"rp2"});
  const incoming = saveSearch(src,{q:"rp2",sort:"rank",title:"不同名称"});
  const restored = parseBackup(serialize(incoming));
  const {data,newSearches,searchCopies,skippedSearches} = mergeBackup(local,restored);
  assert.equal(newSearches,1);
  assert.equal(searchCopies,1);
  assert.equal(skippedSearches,1);
  assert.equal(data.searches[0],local.searches[0]);
  assert.notEqual(data.searches[1].id,original.id);
  assert.deepEqual({...data.searches[1],id:original.id},original);
  assert.deepEqual(mergeBackup(data,restored).data,data);
  assert.deepEqual(mergeBackup(empty(),restored).data,incoming);
  assert.equal(mergeBackup(data,{boards:[],tags:new Map()}).data.searches,data.searches);
  assert.equal(local.searches.length,1);
  assert.equal(incoming.searches[1],original);
});

test("long personal completion lists format only visible rows", () => {
  let read = 0;
  const labels = Array.from({length:10000},(_,i) => ({
    words:["局 "+i],
    get title() { read++; return "局 "+i; },
    get count() { read++; return 1; },
  }));
  for (const text of ["@", "局", "my!=局"]) {
    read = 0;
    const choices = suggestions(text,{},text.length,false,labels);
    assert.equal(choices.length,10000);
    assert.equal(read,0);
    const last = choices.at(-1);
    assert.equal(insertSuggestion(text,last).text,(text.startsWith("my") ? "my!=" : "@") + '"局 9999"');
    assert.equal(last.hint,"个人标签 · 1 款");
    assert.equal(read,2);
  }
});

test("private backups include saved searches and tags while shares only contain the selected board", async () => {
  const list = createBoard("list","春日🌸 < & > '",[1,11,55]);
  const tier = move(createBoard("tier","玩过的",[11,7]),7,3);
  const local = changeBoard(changeBoard(changeTags(empty(),11,["仅自己可见"]),list),tier);
  const data = saveSearch(local,{q:"@仅自己可见",title:"我的检索",sort:"rank"});
  const backup = serialize(data);
  assert.deepEqual(parseBackup("\ufeff"+backup),data);
  const {data:restored} = mergeBackup(empty(),parseBackup(backup));
  assert.deepEqual(restored,data);
  const url = await makeShareURL(list,"https://example.com/bg/?variant=C#q=private");
  const {id, ...publicBoard} = list;
  assert.ok(!url.includes(id) && !url.includes("variant"));
  assert.deepEqual(await readShareURL(url), publicBoard);
});

test("merging is idempotent, retains conflicts as copies, respects the tag limit and doesn't mutate inputs", () => {
  const a = createBoard("tier","聚会游戏",[10,20]);
  const local = changeBoard(changeTags(empty(),10,["A","b"]),a);
  const incoming = changeBoard(changeTags(empty(),10,["a","C","D"]),move(a,10,0));
  const {data,skipped,added,copies,newBoards} = mergeBackup(local,incoming);
  assert.equal(newBoards,1);
  assert.equal(skipped,1);
  assert.equal(added,1);
  assert.equal(copies,1);
  assert.notEqual(data.boards[0].id,data.boards[1].id);
  assert.deepEqual(data.boards[0],a);
  assert.deepEqual(data.boards[1].groups[0],[10]);
  assert.deepEqual(data.tags.get(10),["A","b","C"]);
  assert.deepEqual(mergeBackup(data,incoming).data,data);
  assert.equal(local.boards.length,1);
  assert.deepEqual(local.tags.get(10),["A","b"]);
});

test("corrupted or invalid backups are rejected as a whole", () => {
  const b = createBoard("list","游戏",[10,20]);
  const base = {format:"BBGS", version:1, boards:[b], tags:[]};
  for (const bad of ["{","null","{}",'["1"]']) assert.throws(()=>parseBackup(bad));
  for (const extra of [
    {format:"other"},{version:0},{boards:[null]},{boards:[b,b]},
    {boards:[{...b,type:"bogus"}]},{boards:[{...b,id:"__proto__"}]},
    {boards:[{...b,groups:[["1"]]}]},{boards:[{...b,groups:[[1,1]]}]},
    {boards:[{...b,groups:[Array(maxGames+1).fill(1)]}]},
    {tags:[[1,["1","2","3","4"]]]},{tags:[[0,["1"]]]},{tags:[[1,[]]]},
    {tags:[[1,["ok"]],[2,{}]]},{tags:[[1,["ok"]],[1,["oops"]]]},
  ]) assert.throws(()=>parseBackup(JSON.stringify({...base,...extra})));
});
