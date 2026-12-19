import test from "node:test";
import assert from "node:assert/strict";
import {orderedList, changeBoard, checkBoard, textLength, convertBoard, createBoard, countGames, deleteSearch, empty, withReview,
        groupOf, key, listIndex, localCopy, maxGames, mergeBackup, move, parseBackup, renameLists, saveSearch, serialize, tierLabels, tiers} from "../collection.js";
import {readShareURL, makeShareURL} from "../share.js";
import {usesPersonal} from "../library-bridge.js";
import {normalizeSyntax} from "../query.js";
import {insertSuggestion, suggestions} from "../filters.js";

test("a list review uses the exact star scale and distinguishes zero from clearing", () => {
  const a = createBoard("list","想玩",[1,2]);
  const b = createBoard("list","已玩",[1]);
  const initial = changeBoard(changeBoard(empty(),a),b);
  for (const rating of [0,1,2,3,4,5,6,6.5,7,7.5,8,8.5,9,9.5,10]) {
    const data = changeBoard(initial,withReview(a,1,{rating}));
    assert.deepEqual(data.boards[0].reviews[1],{rating});
    assert.deepEqual(parseBackup(serialize(data)),data);
    assert.equal(checkBoard(withReview(data.boards[0],1,{})).reviews,undefined);
  }
  for (const rating of [null,"0",NaN,Infinity,-1,.5,4.5,5.5,6.2,9.75,10.5]) {
    assert.throws(()=>withReview(a,1,{rating}),/评分|分/);
    assert.throws(()=>checkBoard({...a,reviews:{1:{rating}}}),/分/);
  }
  assert.throws(()=>checkBoard({...a,reviews:{123:{rating:1}}}),/不在/);
  assert.throws(()=>checkBoard({...a,reviews:{"01":{rating:1}}}),/不在/);
  assert.throws(()=>withReview(convertBoard(a),1,{rating:1}),/清单/);
  assert.throws(()=>withReview(a,5,{}),/清单/);
  const updated = changeBoard(changeBoard(initial,withReview(a,1,{rating:0})),withReview(b,1,{comment:"只写短评"}));
  assert.deepEqual(updated.boards[0].reviews[1],{rating:0});
  assert.deepEqual(updated.boards[1].reviews[1],{comment:"只写短评"});
  assert.equal(move(updated.boards[0],1,-1).reviews,undefined);
  assert.equal(move(updated.boards[0],1,0).reviews[1].rating,0);
  assert.equal(convertBoard(updated.boards[0]).reviews,undefined);
  assert.deepEqual(initial.boards,[a,b]);
});

test("reviews preserve graphemes, only ratings are shared, neither changes the query index", async () => {
  const board = createBoard("list","家里的游戏",[14]);
  const comment = '👨‍👩‍👧‍👦👍🏽e\u0301🇨🇳棋'.repeat(28);
  assert.equal(textLength(comment),140);
  const reviewed = checkBoard(withReview(board,14,{rating:6.5,comment}));
  assert.equal(reviewed.reviews[14].comment,comment);
  assert.equal(withReview(board,14,{comment:" 甲\r\n乙\t "}).reviews[14].comment," 甲\n乙\t ");
  for (const bad of [comment + "🧩","坏\0字","\ud800","😀\udc00","a\uffff"]) {
    assert.throws(()=>withReview(board,14,{comment:bad}),/短评/);
  }
  const base = "https://test.invalid/";
  const link = await makeShareURL(reviewed,base);
  assert.equal(link,await makeShareURL(withReview(board,14,{rating:6.5}),base));
  assert.deepEqual((await readShareURL(link)).reviews,{14:{rating:6.5}});
  assert.equal(await makeShareURL(withReview(board,14,{comment}),base),await makeShareURL(board,base));
  assert.equal(listIndex([reviewed],listIndex([board])).labels[0].ids,board.groups[0]);
  const local = changeBoard(empty(),board);
  const changed = changeBoard(local,reviewed);
  assert.deepEqual(parseBackup(serialize(changed)),changed);
  const merged = mergeBackup(local,changed);
  assert.equal(merged.copies,1);
  assert.equal(merged.data.boards[1].reviews[14].comment,comment);
});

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

test("optional descriptions normalize line endings and count 280 graphemes", () => {
  const list = createBoard("list","小盒",[1],{description:"  一起玩\r\n可多刷\r第三行   "});
  assert.equal(list.description,"一起玩\n可多刷\n第三行");
  const description = "🎲👩🏿‍🚀e\u0301🇨🇳".repeat(70);
  assert.equal(textLength(description),280);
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

// Freeze the public v5 format independently of the current serializer.
test("a published v5 backup keeps local reviews, pending games and saved searches", () => {
  const boards = [
    {id:"a".repeat(32),type:"list",title:"周末",groups:[[224517,342942,161936]],
      reviews:{224517:{rating:8.5,comment:"仅自己可见\n🎲"},342942:{rating:0}},
      color:"teal",description:"两天 🎲",cloudIds:[342942]},
    {id:"b".repeat(32),type:"tier",title:"我的榜",groups:[[342942],[],[],[],[],[224517],[161936]],
      labels:["常玩","","","","","另说"],cloudIds:[224517,161936]},
  ];
  const searches = [{id:"c".repeat(32),title:"周末两人",q:"@周末 rp2 !x",sort:"rank"}];
  const backup = JSON.stringify({format:"BBGS",version:5,boards,searches});
  const restored = parseBackup(backup);
  assert.deepEqual(restored,{boards,searches});
  assert.deepEqual(parseBackup(serialize(restored)),restored);
});

test("current snapshots contain only boards and saved searches, including local colors", () => {
  const tier = createBoard("tier","分享",[15,16],{labels:["常开","","","","","已卖"],cloudIds:[15,16]});
  const list = createBoard("list","想试",[1,2],{description:"开一局\n再一局",cloudIds:[2],color:"amber"});
  const data = changeBoard(changeBoard(empty(),tier),list);
  const backup = JSON.parse(serialize(data));
  assert.deepEqual(backup,{format:"BBGS",version:5,...data});
  assert.deepEqual(parseBackup(JSON.stringify(backup)),data);
  for (const input of [
    {...backup,version:4}, {...backup,boards:[list,{...list,id:key()}]},
    {...backup,boards:[tier,{...list,description:"长".repeat(281)}]},
    {...backup,boards:[list,{...tier,labels:tiers}]}, {...backup,boards:[tier,{...list,cloudIds:[15]}]},
  ]) assert.throws(()=>parseBackup(JSON.stringify(input)));
});

test("merging the same IDs with changed description, labels, or marks makes one copy per edit", () => {
  const list = createBoard("list","想试",[1,2]);
  const tier = convertBoard(list);
  const local = changeBoard(changeBoard(empty(),list),tier);
  for (const edit of [{...list,description:"下次带"}, {...list,color:"red"}, {...tier,labels:["首选","","","","",""]},
    {...list,cloudIds:[2]}, {...tier,cloudIds:[1,2]}]) {
    const incoming = changeBoard(local,edit);
    const {data,copies} = mergeBackup(local,incoming);
    assert.equal(copies,1);
    assert.deepEqual({...data.boards[2],id:edit.id,title:edit.title},edit);
    assert.deepEqual(mergeBackup(data,incoming).data,data);
    assert.equal(local.boards.length,2);
  }
});

test("all lists have an index, without a per-game ceiling or tier-board memberships", () => {
  const list = createBoard("list","已眾籌",[1,2]);
  const boards = [list,createBoard("tier","已眾籌",[3]),createBoard("list","Party",[])];
  for (let i=0;i<15;i++) boards.push(createBoard("list","候选 "+i,[1],{color:"blue"}));
  const index = listIndex(boards);
  assert.equal(index.memberships.size,2);
  assert.equal(index.memberships.get(1).length,16);
  assert.deepEqual(index.memberships.get(2),[list]);
  assert.equal(index.labels.length,17);
  assert.deepEqual(index.labels[0],{title:"已眾籌",words:["已众筹"],count:2,ids:[1,2]});
  assert.equal(index.labels[0].ids,list.groups[0]);
  assert.equal(index.labels.at(-1).count,0);
  assert.equal(listIndex([...boards,createBoard("tier","额外")],index),index);
  const colors = listIndex([{...list,color:"rose"},...boards.slice(1)],index);
  assert.equal(colors.labels,index.labels);
  assert.equal(colors.memberships.get(1)[0].color,"rose");
  const changed = listIndex([move(list,2,-1),...boards.slice(1)],index);
  assert.equal(changed.memberships.has(2),false);
  assert.notEqual(changed.labels,index.labels);
});

test("names stay unique, including shared copies of 160-character lists", () => {
  const list = createBoard("list","已眾籌",[1],{color:"green"});
  const local = changeBoard(empty(),list);
  assert.throws(()=>changeBoard(local,createBoard("list","已众筹")),/同名/);
  assert.doesNotThrow(()=>changeBoard(local,createBoard("tier","已众筹")));
  const original = createBoard("list","🎲".repeat(160),[3]);
  const copy = localCopy([original],createBoard("list",original.title,[3]));
  assert.equal([...copy.title].length,160);
  assert.ok(copy.title.endsWith("（2）"));
  assert.ok(localCopy([original,copy],original).title.endsWith("（3）"));
  assert.equal(move(list,7).color,"green");
  assert.equal(convertBoard(list).color,undefined);
  for (const bad of ["auto","__proto__",false,["red"],"red\" autofocus","",null])
    assert.throws(()=>checkBoard({...list,color:bad}),/颜色/);
  assert.throws(()=>createBoard("tier","周末",[],{color:"blue"}),/颜色/);
});

test("renames affect exact references only, including negative and grouped filters", () => {
  const list = createBoard("list","想玩",[1]);
  const q = '(@想玩|清单:活动) !@"想玩" 名称:"想玩 @想玩" @想玩过 mail@想玩';
  const local = saveSearch(changeBoard(empty(),list),{q,sort:"rank",title:"不变"});
  const next = changeBoard(local,{...list,title:'周五 "双人"'});
  assert.equal(next.searches[0].q,'(@"周五 ""双人"""|清单:活动) !@"周五 ""双人""" 名称:"想玩 @想玩" @想玩过 mail@想玩');
  assert.equal(next.searches[0].title,"不变");
  assert.equal(local.searches[0].q,q);
  assert.equal(renameLists('!@想玩 my!=想玩 清單 : 想玩',new Map([["想玩","周末"]])),'!@周末 my!=周末 清單 : 周末');
  assert.deepEqual(parseBackup(serialize(next)),next);
});

test("imports disambiguate names without merging contents or duplicating repeated imports", () => {
  const local = changeBoard(empty(),createBoard("list","想玩",[1,2]));
  const other = saveSearch(changeBoard(empty(),createBoard("list","想玩",[4],{color:"teal"})),{q:"@想玩 rp2",sort:"rank"});
  const {data,copies} = mergeBackup(local,other);
  assert.equal(copies,1);
  assert.equal(data.boards[1].title,"想玩（2）");
  assert.deepEqual(data.boards.map(b => b.groups[0]),[[1,2],[4]]);
  assert.equal(data.searches[0].q,'@"想玩（2）" rp2');
  assert.deepEqual(mergeBackup(data,other).data,data);
});

test("load local data only for private predicates, outside quoted titles", () => {
  for (const text of ["!@想玩", "！＠想玩", "清單：周末","清单名:已玩","LIST!=周末", '(@"周五 晚"|@家人)', '"mail@host" my!=已玩',
    "我的標籤:已玩", "個人标签!=已玩", "我的 ： 已玩", "personal=Book", "合作|我的:聚会"])
    assert.equal(usesPersonal(normalizeSyntax(text)),true,text);
  for (const text of ["email@example.org", 'n:"mail @host"', '"我的:已玩"', '"unfinished @label',
    "n:abc@def", "r<=100 rp2", "c:抽象", "mygame:house"])
    assert.equal(usesPersonal(normalizeSyntax(text)),false,text);
});

test("saved searches keep only committed conditions and ordering, newest first", () => {
  const data = changeBoard(empty(),createBoard("list","周五 晚",[11]));
  const q = '（合作｜推理） ＲＰ２ ！扩展 @「周五 晚」';
  const saved = saveSearch(data,{q, sort:"-average", page:13, theme:"D"});
  const first = saved.searches[0];
  assert.match(first.id,/^[a-f0-9]{32}$/);
  assert.equal(first.q,'(合作|推理) RP2 !扩展 @"周五 晚"');
  assert.deepEqual(first,{id:first.id, q:first.q, sort:"-average", title:first.q});
  assert.deepEqual(data.searches,[]);
  assert.equal(saved.boards,data.boards);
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
  assert.equal(base.version,5);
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
  assert.equal(mergeBackup(data,empty()).data.searches,data.searches);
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
    assert.equal(last.hint,"清单 · 1 款");
    assert.equal(read,2);
  }
});

test("private backups include saved searches and colors while shares only contain the selected board", async () => {
  const list = createBoard("list","春日🌸 < & > '",[1,11,55],{description:"周五\n五个人",cloudIds:[55],color:"blue"});
  const tier = move(createBoard("tier","玩过的",[11,7],{
    labels:["","","","","","未发售"], cloudIds:[11,7],
  }),7,5);
  const local = changeBoard(changeBoard(changeBoard(empty(),createBoard("list","仅自己可见",[11],{color:"rose"})),list),tier);
  const data = saveSearch(local,{q:"@仅自己可见",title:"我的检索",sort:"rank"});
  const backup = serialize(data);
  assert.deepEqual(parseBackup("\ufeff"+backup),data);
  const {data:restored} = mergeBackup(empty(),parseBackup(backup));
  assert.deepEqual(restored,data);
  const url = await makeShareURL(list,"https://example.com/bg/?variant=C#q=private");
  const {id, color, ...publicBoard} = list;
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

test("corrupted or invalid backups are rejected as a whole", () => {
  const b = createBoard("list","游戏",[10,20]);
  const base = {format:"BBGS", version:5, boards:[b], searches:[]};
  for (const bad of ["{","null","{}",'["1"]']) assert.throws(()=>parseBackup(bad));
  for (const extra of [
    {format:"other"},{version:0},{boards:[null]},{boards:[b,b]},
    {boards:[{...b,type:"bogus"}]},{boards:[{...b,id:"__proto__"}]},
    {boards:[{...b,groups:[["1"]]}]},{boards:[{...b,groups:[[1,1]]}]},
    {boards:[{...b,groups:[Array(maxGames+1).fill(1)]}]},
    {boards:[{...b,groups:[[0]]}]},{boards:[{...b,color:"green\" onclick"}]},
  ]) assert.throws(()=>parseBackup(JSON.stringify({...base,...extra})));
});

import {mergeDraft} from "../drafts.js";
test("drafts preserve remote edits, explicit zero and cleared ratings", () => {
  assert.deepEqual(mergeDraft({},{rating:0},{rating:undefined,comment:"短评"}),
    {changes:{comment:"短评"},conflicts:[]});
  assert.deepEqual(mergeDraft({rating:0},{rating:7},{rating:undefined}),
    {changes:{rating:undefined},conflicts:["rating"]});
  assert.deepEqual(mergeDraft({title:"A"},{title:"B"},{title:"A",description:"新简介"}),
    {changes:{description:"新简介"},conflicts:[]});
});

test("list views preserve manual order, stable ties, zero and unrated games", () => {
  const list = createBoard("list","测试",[1,2,3,4,5,6]);
  list.reviews = {2:{rating:8},3:{comment:"短评"},4:{rating:0},5:{rating:8},6:{rating:6.5}};
  assert.deepEqual(orderedList(list,"high").groups,[[2,5,6,4,1,3]]);
  assert.deepEqual(orderedList(list,"low").groups,[[4,6,2,5,1,3]]);
  assert.deepEqual(orderedList(list,"reverse").groups,[[6,5,4,3,2,1]]);
  assert.deepEqual(orderedList(list,"forward").groups,[[1,2,3,4,5,6]]);
});
