import test from "node:test";
import assert from "node:assert/strict";
import {changeBoard, changeTagColor, changeTags, checkBoard, convertBoard, createBoard, countGames, deleteSearch, empty,
        groupOf, key, maxGames, maxTags, mergeBackup, move, parseBackup, saveSearch, serialize, tagColor, tagIndex, tierLabels, tiers} from "../collection.js";
import {readShareURL, makeShareURL} from "../share.js";
import {usesPersonal} from "../library-bridge.js";
import {normalizeSyntax} from "../query.js";
import {insertSuggestion, suggestions} from "../filters.js";

test("lists stay independent when copied into the unranked queue", () => {
  const list = createBoard("list","周末",[12,45,23]);
  const tier = convertBoard(list);
  assert.notEqual(list.id,tier.id);
  assert.notEqual(tier.groups[6],list.groups[0]);
  assert.deepEqual(tier.groups,[[],[],[],[],[],[],[12,45,23]]);
  const first = move(tier,45,0);
  const next = move(first,23,0,45);
  assert.deepEqual(next.groups,[[23,45],[],[],[],[],[],[12]]);
  assert.deepEqual(move(next,45,0,23).groups[0],[45,23]);
  assert.equal(groupOf(next,12),6);
  assert.equal(countGames(move(next,45,-1)),2);
  assert.equal(countGames(move(next,45,4)),3);
  assert.equal(move(next,23,0,23),next);
  assert.deepEqual(list.groups,[[12,45,23]]);
  assert.equal(countGames(move(list,12)),3);
  assert.throws(()=>move(list,2,3));
  assert.throws(()=>createBoard("tier","  "));
  assert.throws(()=>checkBoard({...tier,groups:[[12],[],[],[],[],[],[12]]}));
});

test("tier to list keeps all ranks in order, pending last, with a new independent ID", () => {
  const groups = [[89,34],[10],[],[8,5],[140],[67,29],[22,3]];
  const board = checkBoard({...createBoard("tier","聚会游戏"), groups});
  const list = convertBoard(board);
  assert.equal(list.type,"list");
  assert.equal(list.title,board.title);
  assert.notEqual(list.id,board.id);
  assert.deepEqual(list.groups,[[89,34,10,8,5,140,67,29,22,3]]);
  assert.deepEqual(convertBoard(list).groups,[[],[],[],[],[],[],list.groups[0]]);
  const saved = changeBoard(changeBoard(empty(),board),move(list,89,-1));
  assert.deepEqual(parseBackup(serialize(saved)).boards[0].groups,groups);
  assert.deepEqual(saved.boards[1].groups,[[34,10,8,5,140,67,29,22,3]]);
  const all = Array.from({length:maxGames},(_,i) => maxGames-i);
  assert.deepEqual(convertBoard(createBoard("tier","全部",all)).groups,[all]);
});

test("optional descriptions normalize line endings and count Unicode code points", () => {
  const list = createBoard("list","小盒",[1],{description:"  一起玩\r\n可多刷\r第三行   "});
  assert.equal(list.description,"一起玩\n可多刷\n第三行");
  const description = "🎲".repeat(140);
  assert.equal(checkBoard({...list,description:" "+description+" "}).description,description);
  assert.equal(Object.hasOwn(checkBoard({...list,description:" \r\n "}),"description"),false);
  assert.equal(move(list,2).description,list.description);
  assert.equal(convertBoard(list).description,undefined);
  for (const bad of [description+"!",null,[],17,"\ud800","\ud800\n\udc00","a\tb","\u0000","a\u2028b","\u202e"])
    assert.throws(()=>checkBoard({...list,description:bad}), /简介/);
  assert.throws(()=>createBoard("tier","小盒",[],{description}),/清单/);
});

test("six optional overrides resolve independently, never renaming the pending queue", () => {
  const last = "🎲".repeat(10);
  const labels = [" 很好玩 ","顶级","","　","难评",last];
  const tier = createBoard("tier","朋友们",[4,5],{labels});
  labels[0] = "改动原数组";
  assert.deepEqual(tier.labels,["很好玩","","","","难评",last]);
  assert.deepEqual(tierLabels(),["夯","顶级","人上人","NPC","拉完了","论外","待排"]);
  assert.deepEqual(tierLabels(tier),["很好玩","顶级","人上人","NPC","难评",last,"待排"]);
  assert.equal(checkBoard({...tier,labels:tiers.slice(0,-1)}).labels,undefined);
  assert.deepEqual(move(tier,4,5).labels,tier.labels);
  assert.equal(convertBoard(tier).labels,undefined);
  const badValues = [last+"字","\n","x\ty","\udfff","\u202e",1,null];
  for (const labels of [null,[],Array(6),tiers,"档名",...badValues.map(value=>["","","",value,"",""])])
    assert.throws(()=>checkBoard({...tier,labels}),/档名/);
  assert.throws(()=>createBoard("list","周末",[],{labels}),/档名/);
});

test("cloud marks are per board, follow moves and conversion, and disappear on removal", () => {
  const list = createBoard("list","周末",[11,22,33],{cloudIds:[33,11],description:"未拆封"});
  assert.deepEqual(list.cloudIds,[11,33]);
  const tier = convertBoard(list);
  assert.notEqual(tier.cloudIds,list.cloudIds);
  assert.deepEqual(tier.cloudIds,list.cloudIds);
  const ranked = move(move(tier,33,5),22,0);
  assert.deepEqual(ranked.cloudIds,[33,11]);
  assert.deepEqual(convertBoard(ranked).cloudIds,[33,11]);
  const reduced = move(ranked,33,-1);
  assert.deepEqual(move(reduced,33).cloudIds,[11]);
  assert.equal(move(reduced,11,-1).cloudIds,undefined);
  assert.deepEqual(list.cloudIds,[11,33]);
  assert.equal(checkBoard({...list,cloudIds:[]}).cloudIds,undefined);
  for (const cloudIds of [[33,33],[404],["11"],[null],Array(1),null,{},11])
    assert.throws(()=>checkBoard({...list,cloudIds}),/云评/);
});

test("v1/v2 queues keep their games on upgrade, v3 snapshots include all local fields", () => {
  const old = {...createBoard("tier","今年玩过"),groups:[[10],[11],[],[],[12],[16,15]]};
  const legacy = {format:"BBGS",version:1,boards:[old],tags:[]};
  for (const source of [legacy,{...legacy,version:2,searches:[]}]) {
    const data = parseBackup(JSON.stringify(source));
    assert.deepEqual(data.boards[0],{...old,groups:[[10],[11],[],[],[12],[],[16,15]]});
    assert.deepEqual(data.searches,source.searches);
  }
  const labels = ["常开","","","","","已卖"];
  const tier = move({...parseBackup(JSON.stringify(legacy)).boards[0],labels,cloudIds:[15,16]},16,5);
  const list = createBoard("list","想试",[1,2],{description:"开一局\n再一局",cloudIds:[2]});
  const data = changeBoard(changeBoard(empty(),tier),list);
  const v3 = JSON.parse(serialize(data));
  assert.equal(v3.version,3);
  assert.deepEqual(parseBackup(JSON.stringify(v3)),data);
  for (const input of [
    {...v3,boards:[old]}, {...v3,version:2}, {...legacy,boards:[list]},
    {...v3,boards:[tier,{...list,description:"长".repeat(141)}]},
    {...v3,boards:[list,{...tier,labels:tiers}]}, {...v3,boards:[tier,{...list,cloudIds:[15]}]},
  ]) assert.throws(()=>parseBackup(JSON.stringify(input)));
});

test("merging the same IDs with changed description, labels, or marks makes one copy per edit", () => {
  const list = createBoard("list","想试",[1,2]);
  const tier = convertBoard(list);
  const local = changeBoard(changeBoard(empty(),list),tier);
  for (const edit of [{...list,description:"下次带"}, {...tier,labels:["首选","","","","",""]},
    {...list,cloudIds:[2]}, {...tier,cloudIds:[1,2]}]) {
    const incoming = changeBoard(local,edit);
    const {data,copies} = mergeBackup(local,incoming);
    assert.equal(copies,1);
    assert.deepEqual({...data.boards[2],id:edit.id},edit);
    assert.deepEqual(mergeBackup(data,incoming).data,data);
    assert.equal(local.boards.length,2);
  }
});

test("ten distinct, searchable personal tags per game and a folded index", () => {
  let data = changeTags(empty(),1,["想玩","大盒","周五 晚"]);
  const full = Array.from({length:10},(_,i) => String(i));
  assert.equal(maxTags,10);
  assert.deepEqual(changeTags(data,1,full).tags.get(1),full);
  assert.throws(()=>changeTags(data,1,[...full,"11"]));
  assert.throws(()=>changeTags(data,1,["A","a"]));
  for (const bad of [""," a\nb ",'a"b',"a".repeat(41)]) assert.throws(()=>changeTags(data,1,[bad]));
  data = changeTags(data,2,["想玩","Party"]);
  data = changeTags(data,3,["party"]);
  assert.deepEqual(tagIndex(data.tags).map(x=>x.ids).sort(), [[1],[1],[1,2],[2,3]]);
  assert.equal(changeTags(data,2,[]).tags.has(2),false);
  assert.equal(data.tags.size,3);
});

test("one color follows each search term and is removed along with its final use", () => {
  const source = changeTags(changeTags(empty(),1,["已眾籌","ABC"]),2,["已众筹","abc"]);
  tagIndex(source.tags);
  const first = changeTagColor(source,"已眾籌","green");
  const next = changeTagColor(first,"ABC","purple");
  assert.equal(tagColor(next,"已众筹"),"green");
  assert.equal(tagColor(next,"abc"),"purple");
  assert.equal(tagColor(source,"已眾籌"),"auto");
  assert.equal(next.tags,source.tags);
  const reset = changeTagColor(next,"abc","auto");
  assert.deepEqual(reset,first);
  const fewer = changeTags(next,1,[]);
  assert.equal(tagColor(fewer,"abc"),"purple");
  assert.equal(fewer.tagColors,next.tagColors);
  tagIndex(fewer.tags);
  assert.equal(changeTags(fewer,2,[]).tagColors,undefined);
  assert.throws(()=>changeTagColor(next,"abc","constructor"));
  assert.throws(()=>changeTagColor(next,"abc",["blue"]));
  assert.throws(()=>changeTagColor(next,"missing","blue"));
  assert.deepEqual(parseBackup(serialize(next)),next);
});

test("color merges prefer a local choice and ignore skipped labels", () => {
  const spare = Array.from({length:maxTags - 1},(_,i)=>String(i));
  const local = changeTagColor(changeTags(empty(),3,["OWN",...spare]),"OWN","amber");
  let incoming = changeTags(changeTags(empty(),3,["own","extra"]),5,["保留"]);
  incoming = changeTagColor(changeTagColor(changeTagColor(incoming,"own","blue"),"extra","teal"),"保留","red");
  const {data,skipped} = mergeBackup(local,parseBackup(serialize(incoming)));
  assert.equal(skipped,1);
  assert.deepEqual([...data.tagColors],[["own","amber"],["保留","red"]]);
  assert.equal(tagColor(incoming,"own"),"blue");
  assert.deepEqual(mergeBackup(data,incoming).data,data);
  assert.deepEqual(mergeBackup(empty(),incoming).data,incoming);
  assert.deepEqual(parseBackup(serialize(data)),data);
});

test("invalid backup colors cannot inject styles or attach to nonexistent labels", () => {
  const base = JSON.parse(serialize(changeTagColor(changeTags(empty(),7,["ABC"]),"abc","blue")));
  assert.equal(base.version,4);
  for (const tagColors of [
    "blue", null, undefined, [null], [["missing","blue"]], [["abc","red"],["ABC","green"]],
    [["abc","auto"]], [["abc","__proto__"]], [["abc",'red" autofocus="true']], [["abc",["red"]]]
  ]) assert.throws(()=>parseBackup(JSON.stringify({...base,tagColors})));
  assert.throws(()=>parseBackup(JSON.stringify({...base,version:3})));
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
  const restored = parseBackup(JSON.stringify({format:"BBGS",version:1,boards:[],tags:[...legacy.tags]}));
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
  assert.equal(base.version,3);
  assert.equal(parseBackup(JSON.stringify({...base,version:1,searches:[]})).searches,undefined);
  for (const searches of [
    undefined, {}, [null], [first,first], [first,{...first,id:"0".repeat(32)}],
    [{...first,sort:"bad"}], [{...first,id:undefined}], [{...first,title:undefined}],
    [{...first,q:"\n"}], [{...first,q:"x".repeat(1025)}],
  ]) assert.throws(() => parseBackup(JSON.stringify({...base,searches})));
  assert.throws(() => parseBackup(JSON.stringify({...base,version:4})));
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
  const list = createBoard("list","春日🌸 < & > '",[1,11,55],{description:"周五\n五个人",cloudIds:[55]});
  const tier = move(createBoard("tier","玩过的",[11,7],{
    labels:["","","","","","未发售"], cloudIds:[11,7],
  }),7,5);
  const local = changeTagColor(changeBoard(changeBoard(changeTags(empty(),11,["仅自己可见"]),list),tier),"仅自己可见","rose");
  const data = saveSearch(local,{q:"@仅自己可见",title:"我的检索",sort:"rank"});
  const backup = serialize(data);
  assert.deepEqual(parseBackup("\ufeff"+backup),data);
  const {data:restored} = mergeBackup(empty(),parseBackup(backup));
  assert.deepEqual(restored,data);
  const url = await makeShareURL(list,"https://example.com/bg/?variant=C#q=private");
  const {id, ...publicBoard} = list;
  assert.ok(!url.includes(id) && !url.includes("variant"));
  assert.deepEqual(await readShareURL(url), publicBoard);
  const shared = await readShareURL(await makeShareURL(tier,"https://example.com/"));
  const copy = checkBoard({...shared,id:key()});
  assert.deepEqual(copy.groups,[[],[],[],[],[],[7],[]]);
  assert.deepEqual(copy.labels,tier.labels);
  assert.deepEqual(copy.cloudIds,[7]);
  assert.deepEqual(tier.groups[6],[11]);
  assert.deepEqual(tier.cloudIds,[7,11]);
});

test("merging is idempotent, retains conflicts as copies, respects the tag limit and doesn't mutate inputs", () => {
  const a = createBoard("tier","聚会游戏",[10,20]);
  const existing = ["A","b",...Array.from({length:maxTags-3},(_,i)=>String(i))];
  const local = changeBoard(changeTags(empty(),10,existing),a);
  const incoming = changeBoard(changeTags(empty(),10,["a","C","D"]),move(a,10,0));
  const {data,skipped,added,copies,newBoards} = mergeBackup(local,incoming);
  assert.equal(newBoards,1);
  assert.equal(skipped,1);
  assert.equal(added,1);
  assert.equal(copies,1);
  assert.notEqual(data.boards[0].id,data.boards[1].id);
  assert.deepEqual(data.boards[0],a);
  assert.deepEqual(data.boards[1].groups[0],[10]);
  assert.deepEqual(data.tags.get(10),[...existing,"C"]);
  assert.deepEqual(mergeBackup(data,incoming).data,data);
  assert.equal(local.boards.length,1);
  assert.deepEqual(local.tags.get(10),existing);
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
    {tags:[[1,Array.from({length:maxTags+1},(_,i)=>String(i))]]},{tags:[[0,["1"]]]},{tags:[[1,[]]]},
    {tags:[[1,["ok"]],[2,{}]]},{tags:[[1,["ok"]],[1,["oops"]]]},
  ]) assert.throws(()=>parseBackup(JSON.stringify({...base,...extra})));
});
