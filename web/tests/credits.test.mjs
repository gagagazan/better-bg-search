import test from "node:test";
import assert from "node:assert/strict";
import {CreditRequests} from "../search-session.js";
import {Search} from "../engine.js";
import {Credits} from "../credits.js";
import {creditCompletionEnd, creditWord, needsCredits, normalizeSyntax, parseCreditQuery} from "../query.js";
import {cards, creditInfo, details, reader} from "../render.js";
import {insertSuggestion, suggestions, editCredit, toggleToken, unfinishedCredit} from "../filters.js";

function toggleCredit(q,word,negative,terms,id,resolved) {
  return editCredit(q,{word,negative,id},terms,resolved).text;
}

const meta = {total:7, top:4, details:5, missingDetails:[3], expansionDetails:1,
  restTypes:[2,1,0], restDetails:2, restDetailTypes:[1,1,0], credits:{designer:4,artist:3}};
const parts = {
  names:[[6,"Martin Wallace"],[19,"Loïc Billiau"],[25,'Sam "Star" Lee'],[2,"林詠"],
    [33,"Morgan"],[34,"Morgan"],[35,"Wallace & Co."]],
  designer:[[0,1],[3],null,null,[4,6],[5]], artist:[[1],null,[2],null,[0],null],
};
const top = {id:[1,2,3,4], name:["Box","Two","Three","Unknown"], expansion:[0,0,0,0], alias:{},
  box:{0:[[1,25,28,8]]}, rank:[1,2,3,4], time:[50,90,75,null]};
const rest = {id:[5,6,7], name:["X","Six","Bonus"], expansion:[1,0,0], alias:{}, box:{}, extra:{rows:[0,2],
  ...Object.fromEntries(["minPlayers","maxPlayers","minTime","weight","weightVotes","recommended","best",
    "category","mechanic"].map(key => [key,[null,null]])), time:[30,60]}};

function ready(late = false) {
  const index = new Search(top,meta,{});
  if (late) index.complete(structuredClone(rest));
  index.setCredits(new Credits(parts,meta));
  if (!late) index.complete(structuredClone(rest));
  return index;
}
function find(index,q) {
  const result = index.page({q});
  return [result.rows.map(row => row.id),result.unknown];
}

test("names are optional, lazy and isolated from the title and edition indexes", () => {
  const index = new Search(top,meta,{});
  assert.equal(index.page({q:"d:Martin"}).waitingForCredits,true);
  assert.equal(index.page({q:"a:Loic 长<=25"}).waitingForCredits,true);
  assert.equal(index.page({q:"Wallace"}).waitingForCredits,undefined);
  assert.throws(() => new Search(top,{...meta,credits:undefined},{}).page({q:"d:Martin"}),/暂未收录/);
  for (const late of [false,true]) {
    const full = ready(late);
    assert.deepEqual(find(full,"d:wallace"),[[1,5],3]);
    assert.deepEqual(find(full,"设计师：Martin Wallace"),[[1],3]);
    assert.deepEqual(find(full,'作者:“Martin Wallace” !x 60m 长<=25'),[[1],2]);
    assert.deepEqual(find(full,"设计师:林咏"),[[2],3]);
    assert.deepEqual(find(full,'artist:"loic billiau"'),[[1],4]);
    assert.deepEqual(find(full,"艺术家:Wallace"),[[5],4]);
    assert.deepEqual(find(full,"藝術家：Wallace"),[[5],4]);
    assert.deepEqual(find(full,"美术师:Wallace"),[[5],4]);
    assert.deepEqual(find(full,"画师:Loïc"),[[1],4]);
    assert.deepEqual(find(full,"d:#6"),[[1],3]);
    assert.deepEqual(find(full,"a:"+creditWord('Sam "Star" Lee')),[[3],4]);
    assert.deepEqual(find(full,'d:"Wallace"'),[[],3]);
    assert.deepEqual(find(full,"!d:Wallace"),[[2,7],3]);
    assert.deepEqual(find(full,"designer!=Wallace"),[[2,7],3]);
    assert.deepEqual(find(full,"a:Martin|d:林咏"),[[2,5],4]);
    assert.deepEqual(find(full,"d:Morgan 扩展"),[[5],0]);
    assert.deepEqual(find(full,"n:wallace"),[[],0]);
    full.setPersonalIndex(new Map([["owned",new Set([1,6])]]));
    assert.deepEqual(find(full,"@owned d:martin"),[[1],1]);
    assert.equal(full.page({q:"d:#34",random:true}).rows[0].id,7);
    assert.deepEqual(full.creditDetail(1),[[["Martin Wallace",null,6],["Loïc Billiau",null,19]],[["Loïc Billiau",null,19]]]);
    assert.equal(full.creditDetail(6),null);
    assert.deepEqual(full.creditDetail(7),[[["Morgan",34]],null]);
    assert.throws(() => full.page({q:"d>9"}),/姓名/);
    assert.throws(() => full.page({q:"a:"}),/姓名/);
  }
});

test("a split name index previews only safe ranked results and never guesses a tail match", () => {
  const front = {names:parts.names.slice(0,4), designer:parts.designer.slice(0,4), artist:parts.artist.slice(0,4)};
  const tail = {names:parts.names.slice(4), designer:parts.designer.slice(4), artist:parts.artist.slice(4)};
  const first = new Credits(front,meta,{partial:true});
  const full = new Credits(tail,meta,{front});
  assert.deepEqual(full.columns,parts);
  for (const late of [false,true]) {
    const index = new Search(top,meta,{});
    if (late) index.complete(structuredClone(rest));
    index.setCredits(first);
    const q = "d:wallace";
    const early = index.page({q});
    assert.ok(early.pending && early.partialCredits);
    assert.deepEqual(early.rows.map(r => r.id),[1]);
    for (const request of [{q,random:true},{q,page:2},{q,sort:"-average"},
                           {q:"d:Morgan"},{q:"d:Martin Wallace"},{q:"!d:Martin"}])
      assert.ok(index.page(request).pending);
    assert.equal(index.page({q:"d:Martin Wallace"}).waitingForCredits,true);
    assert.deepEqual(index.page({q:"!d:Martin"}).rows.map(r => r.id),[2]);
    const plain = index.page({q:"有详情"});
    assert.equal(plain.count,late ? meta.details : 3);
    assert.equal(plain.pending,!late);
    index.setCredits(full);
    if (!late) index.complete(structuredClone(rest));
    assert.deepEqual(find(index,q),[[1,5],3]);
    assert.deepEqual(find(index,"!d:Martin"),[[2,5,7],3]);
    assert.equal(index.page({q}).pending,false);
    assert.deepEqual(index.creditDetail(7),[[["Morgan",34]],null]);
  }
  assert.throws(() => new Credits(tail,meta),/署名索引/);
  assert.throws(() => new Credits(tail,meta,{front:{...front,names:front.names.slice(0,2)}}),/署名索引/);
  assert.throws(() => new Credits(tail,meta,{front:{...front,artist:[]}}),/署名索引/);
});

test("name completion preserves the field, caret, negation, quoted punctuation and same-name IDs", () => {
  const index = new Credits(parts,meta);
  assert.deepEqual(index.suggest("designer","Morgan").map(row => row.token),["#33","#34"]);
  assert.deepEqual(index.suggest("artist","loic").map(row => row.name),["Loïc Billiau"]);
  assert.deepEqual(index.suggest("artist","Morgan"),[]);
  for (const [raw,typed,expected] of [
    ["rp2 !d：martin w !x","w",'rp2 !d:"Martin Wallace" !x'],
    ["（a：Lo｜d：林）","Lo",'(a:"Loïc Billiau"|d:林)'],
    ['美术师 : "Sam" 年份>=2000',"Sam",'美术师:"Sam ""Star"" Lee" 年份>=2000'],
    ["!作者 : 林","林",'!作者:"林詠"'],
    ["d!=Morg","Morg","d!=#33"],
  ]) {
    const text = normalizeSyntax(raw);
    const caret = text.indexOf(typed) + typed.length;
    const [first] = suggestions(text,{},caret,false,[],true);
    const [option] = index.suggest(first.role,first.needle);
    assert.equal(insertSuggestion(text,{...first,value:first.prefix + option.token}).text,expected);
  }
  assert.equal(toggleToken('rp2 设计师:"Martin Wallace"','d:"Martin Wallace"'),"rp2");
  assert.equal(toggleToken('rp2 d!="Martin Wallace"','d:"Martin Wallace"'),'rp2 d:"Martin Wallace"');
  assert.ok(suggestions("",{},0,true,[],true).find(x => x.value === "设计师:"));
  assert.ok(suggestions("艺",{},1,false,[],true).some(x => x.value === "艺术家:"));
  assert.ok(!suggestions("",{},0,true,[],true).some(x => x.value === "美术师:"));
  assert.equal(suggestions("",{},0,true).find(x => x.value === "设计师:"),undefined);
});

test("only explicit name conditions trigger a cold preload", () => {
  for (const q of ['d:"Martin Wallace" !x',"!作者：Knizia","(m:推理|a:Loic)","artist!=Tom"])
    assert.ok(needsCredits(q),q);
  for (const q of ["rp2 60m !x","d:",'@"d:Knizia"','"game a:name"','原名:"d:Box"','d:"oops'])
    assert.equal(needsCredits(q),false,q);
});

test("accent folding keeps non-Latin letters distinct", () => {
  const names = parts.names.slice();
  names[4] = [33,"がく"];
  names[5] = [34,"かく"];
  const index = new Credits({...parts,names},meta);
  assert.deepEqual(index.suggest("designer","かく").map(x => x.name),["かく"]);
  assert.deepEqual(index.suggest("designer","か\u3099く").map(x => x.token),['"がく"']);
  assert.deepEqual(index.suggest("artist","Loi\u0308c").map(x => x.name),["Loïc Billiau"]);
});

test("invalid sidecars fail before the search engine sees any rows", () => {
  for (const bad of [null, {names:[]}, {artist:[null]}, {names:[[1,""]]}, {designer:[[0],[1],[99],null,[1],[0]]},
    {designer:[[0,0],[1],null,null,[1],[0]]}, {artist:[[1],null,null,[2],[0],null]}])
    assert.throws(() => new Credits(bad && {...parts,...bad},meta),/署名索引/);
});

test("links exist only in detail views and names cannot inject markup or break query quotes", () => {
  const game = {id:224517,name:"Brass: Birmingham",pack:0};
  const sleeve = /href="https:\/\/boardgamegeek\.com\/boardgame\/224517\/brass-birmingham\/sleeves" target="_blank" rel="noopener noreferrer"/;
  assert.doesNotMatch(cards([game],{},[]),sleeve);
  for (const render of [details,reader]) {
    for (const fields of [{box:[46,30,30,5]},{waitingForBoxes:true},{}]) {
      const html = render({...game,...fields},{},[]);
      const row = html.match(/<div class="packaging">([^]*?)<\/div>/)[1];
      assert.match(row,sleeve);
      assert.ok(row.indexOf("包装尺寸") < row.indexOf("BGG 卡套"));
      assert.equal(html.split("/sleeves").length,2);
      if (fields.box) assert.match(row,/boardgameversion\/46/);
    }
  }
  assert.match(details({...game,name:"方舟",expansion:1},{},[]),/224517\/x\/sleeves/);
  assert.equal(creditInfo(null),"");
  assert.equal(creditInfo([null,null]),"");
  const html = creditInfo([["A",'<img src=x onerror="!">',"B","C","D"],[["Morgan",33]]]);
  assert.doesNotMatch(html,/<img/);
  assert.match(html,/&lt;img/);
  assert.match(html,/data-credit="a:#33"/);
  assert.ok(html.includes('href="#q=a%3A%2333"'));
  assert.ok(creditInfo([null,null,["A & B"]]).includes('href="#q=pub%3A%22A+%26+B%22"'));
  assert.match(html,/<dt>艺术家<\/dt>/);
  assert.match(html,/另 1 位/);
});

test("community aliases are scoped by role and exact ID", () => {
  const columns = {...parts,names:[[12396,"Vital Lacerda"],[64844,"Ian O'Toole"],[12130,"Vincent Dutrait"],
    [2,"Reiner Knizia"],[33,"Mark"],[34,"Morgan"],[35,"Wallace & Co."]]};
  const credits = new Credits(columns,meta);
  const index = new Search({...top},meta,{});
  index.complete({...rest,extra:{...rest.extra}});
  index.setCredits(credits);
  const ids = q => index.page({q}).rows.map(r=>r.id);
  assert.deepEqual(ids("複雜哥 顏歐圖"),[1]);
  assert.deepEqual(ids("文森特"),[3]);
  assert.deepEqual(ids("d:RK"),[2]);
  assert.equal(credits.suggest("designer","rk")[0].alias,"RK");
  assert.deepEqual(ids("a:文森特"),ids("a:#12130"));
  assert.equal(needsCredits("RK"),false);
  assert.equal(needsCredits("!颜欧图"),true);
  assert.equal(needsCredits('名称:文森特 @"颜欧图"'),false);
  assert.equal(suggestions("RK",{},2,false,[],true)[0].value,"d:#2");
  assert.equal(credits.suggest("artist","颜")[0].name,"Ian O'Toole");
});

test("publisher queries cover all editions and keep person IDs, player counts and missing rows separate", () => {
  const m = {...meta, credits:{...meta.credits,publisher:4}};
  const data = {...parts, names:[...parts.names,[157,"asmodee"],[6,"Studio Games"],[99,"Studio Games"]],
    publisher:[[7,8],[9],null,null,[7],[8]]};
  const index = new Search(structuredClone(top),m,{});
  const credits = new Credits(data,m);
  index.setCredits(credits);
  index.complete(structuredClone(rest));
  for (const q of ["pub:艾赐魔袋","出版社：艾賜魔袋","出版商:asmodee","publisher:#157",'出版方:"asmodee"']) {
    assert.ok(needsCredits(q));
    assert.deepEqual(find(index,q),[[1,5],3]);
  }
  assert.deepEqual(find(index,"pub:#6"),[[1,7],3]);
  assert.deepEqual(find(index,"!pub:#6"),[[2,5],3]);
  assert.deepEqual(find(index,"pub:Studio Games !x")[0],[1,2,7]);
  assert.equal(needsCredits("p:2"),false);
  assert.equal(needsCredits("游戏大陆"),false);
  assert.equal(credits.suggest("publisher","艾")[0].name,"asmodee");
  assert.deepEqual(credits.suggest("publisher","Studio").map(x=>x.token),["#6","#99"]);
  assert.match(creditInfo(credits.detail(0)),/data-credit="pub:#6"/);
  assert.throws(()=>ready().page({q:"pub:Test"}),/暂未收录出版社/);
  assert.throws(()=>new Credits(parts,m),/署名索引/);
});

test("publisher shortcuts match exact tokens across case, suffixes and both publication roles", () => {
  const companies = {SM:23202, AR:29412, DW:33706, CTG:22593, MCG:29156, LDG:33626,
    DoW:1027, RGG:3, PHG:10754, GtG:17543, GW:26, HiG:133, GF9:11420, SJG:19,
    WGG:4932, MFG:10, MMP:196};
  function check(alias,id) {
    assert.ok(needsCredits(alias),alias);
    for (const [prefix,role] of [["","publisher"],["pub:","publisher"],["首发:","first"]]) {
      const {fields} = parseCreditQuery(prefix+alias,{}).resolvedCredits;
      assert.deepEqual(fields.map(f=>[f.role,f.id]),[[role,id]],prefix+alias);
    }
    assert.equal(suggestions(alias,{},alias.length,false,[],true)[0].value,"pub:#"+id,alias);
    assert.equal(needsCredits('n:'+alias+' "'+alias+'"'),false);
  }
  for (const [short,id] of Object.entries(companies)) {
    for (const spelling of [short.toLowerCase(),short.toUpperCase(),short[0]+short.slice(1).toLowerCase()]) {
      check(spelling,id);
      check(spelling+"社",id);
    }
  }
  check("筹码社",22593);
  check("遊戲工坊",26);
  assert.equal(needsCredits("DWD dwd DWDesigns"),false);
  assert.equal(parseCreditQuery("pub:dwd",{}).resolvedCredits.fields[0].id,undefined);
});

test("Chinese publisher names, scoped nicknames and traditional spellings resolve by company ID", () => {
  for (const [id,brand,short] of [
    [12540,"遊人碼頭","码头"], [35928,"香蕉桌游","香蕉"], [36763,"米寶海豚","海豚"],
    [30552,"一刻館","一刻"], [59085,"九張牌玩具公司","九张牌"],
    [8147,"游卡桌游","奇思"], [23245,"摩埃創意工作室","摩埃"],
  ]) {
    assert.ok(needsCredits(brand));
    assert.equal(needsCredits(short),false);
    assert.equal(needsCredits('n:'+brand+' "'+brand+'"'),false);
    for (const alias of [brand,short]) {
      assert.equal(suggestions(alias,{},alias.length,false,[],true)[0].value,"pub:#"+id);
      for (const prefix of ["出版方：","首發:","!pub:"]) {
        const [field] = parseCreditQuery(prefix+alias,{}).resolvedCredits.fields;
        assert.equal(field.id,id,prefix+alias);
      }
    }
  }
  const m = {...meta,credits:{...meta.credits,publisher:3,first:2}};
  const data = {...parts,names:[...parts.names,[35928,"Banana Games"],[45462,"Hot Banana Games"]],
    publisher:[[7,8],[8],null,null,[7],null],first:[1,1,0,0,0,0]};
  const index = new Search({...structuredClone(top),name:["Box","香蕉","Three","Unknown"]},m,{});
  const credits = new Credits(data,m);
  index.setCredits(credits);
  index.complete(structuredClone(rest));
  assert.deepEqual(find(index,"香蕉"),[[2],0]);
  assert.deepEqual(find(index,"香蕉桌遊"),[[1,5],4]);
  assert.deepEqual(find(index,"出版方:香蕉"),[[1,5],4]);
  assert.deepEqual(find(index,"首发:香蕉"),[[1],5]);
  assert.deepEqual(find(index,"!首发:香蕉"),[[2],5]);
  assert.equal(credits.suggest("publisher","香蕉")[0].identity,35928);
  assert.equal(toggleCredit("pub:香蕉 rp2",'pub:"Banana Games"',true,{},35928),
    'rp2 !pub:"Banana Games"');
});

test("publisher groups count games once and keep raw names, roles, quoted names and IDs distinct", () => {
  const m = {...meta,credits:{...meta.credits,publisher:5,first:4}};
  const columns = {...parts,names:[...parts.names,[60468,"游隙时光"],[60462,"Gap Times"],
    [57274,"YaoPlay"],[54519,"Yaofish Games"],[57363,"Wonder Backers"]],
    publisher:[[7,8,9],[8],[9,10],null,[11],[10]],first:[2,1,2,0,1,0]};
  const credits = new Credits(columns,m);
  const index = new Search(structuredClone(top),m,{});
  index.complete(structuredClone(rest));
  index.setCredits(credits);
  for (const q of ["游隙时光","遊隙時光","yaoplay","Gap Times","pub:Gap  Times","出版社:YaoPlay"]) {
    assert.ok(needsCredits(q),q);
    assert.deepEqual(find(index,q),[[1,2,3],2],q);
  }
  assert.deepEqual(find(index,"!pub:游隙时光"),[[5,7],2]);
  assert.deepEqual(find(index,"首發：YaoPlay"),[[1,2],3]);
  assert.deepEqual(find(index,"pub:游隙时光 !首发:Gap Times"),[[3],2]);
  assert.deepEqual(find(index,"pub:#60468"),[[1],2]);
  assert.deepEqual(find(index,'pub:"Gap Times"'),[[1,2],2]);
  assert.deepEqual(find(index,"pub:#57274"),[[1,3],2]);
  assert.deepEqual(find(index,"鰩鰩魚"),[[3,7],2]);
  assert.deepEqual(find(index,"桌木鳥"),[[5],2]);
  assert.equal(needsCredits('n:Gap Times "游隙时光"'),false);
  assert.equal(credits.suggest("publisher","游隙")[0].count,3);
  assert.equal(credits.suggest("first","游隙")[0].count,2);
  assert.equal(credits.suggest("publisher","Gap")[0].token,"游隙时光");
  assert.equal(credits.suggest("publisher","#60462")[0].token,"#60462");
  assert.equal(credits.suggest("publisher",'"Gap Times"')[0].count,2);
  const choice = suggestions("!Gap Tim",{},8,false,[],true)[0];
  assert.equal(insertSuggestion("!Gap Tim",choice).text.trim(),"!pub:游隙时光");
  const html = creditInfo(credits.detail(0));
  assert.match(html,/>Gap Times<\/a>/);
  assert.match(html,/>YaoPlay<\/a>/);
  assert.match(html,/data-credit="first:游隙时光"/);
  assert.equal(toggleCredit("pub:YaoPlay rp2","pub:游隙时光",true,{},60462),"rp2 !pub:游隙时光");
  assert.equal(toggleCredit("pub:#60462","pub:游隙时光",false,{},60462),"pub:#60462 pub:游隙时光");
  const front = new Credits({...columns,publisher:[[8],[8],null,null],first:[1,1,0,0],
    designer:parts.designer.slice(0,4),artist:parts.artist.slice(0,4)},m,{partial:true});
  assert.equal(front.suggest("publisher","游隙")[0].count,2);
  assert.equal(front.suggest("publisher","游隙")[0].token,"游隙时光");
});

test("estimated first publisher uses a position in the same row, never treats unknown as negative", () => {
  const m = {...meta,credits:{...meta.credits,publisher:4,first:3}};
  const columns = {...parts,names:[...parts.names,[8147,"YOKA Games"],[31949,"Yoka Boardgames"],
    [23202,"Stonemaier Games"],[29412,"Awaken Realms"],[33706,"Dire Wolf"]],
    publisher:[[7,9],[8],null,null,[10],[11,7]], first:[2,0,0,0,1,1]};
  const index = new Search(structuredClone(top),m,{});
  const credits = new Credits(columns,m);
  index.setCredits(credits);
  index.complete(structuredClone(rest));
  for (const [alias,id] of [["游卡",8147],["奇思工作室",8147],["SM社",23202],["ar社",29412],["DireWolf",33706]]) {
    assert.deepEqual(find(index,"出版社："+alias),find(index,"pub:#"+id));
    assert.equal(credits.suggest("publisher",alias)[0].identity,id);
    assert.equal(suggestions(alias,{},alias.length,false,[],true).find(x=>x.alias)?.alias.id,id);
  }
  assert.equal(needsCredits("游卡"),false);
  for (const [short,id] of [["SM",23202],["AR",29412]]) {
    for (const alias of [short,short.toLowerCase(),short[0]+short[1].toLowerCase(),short+"社"]) {
      assert.ok(needsCredits(alias));
      assert.deepEqual(find(index,alias),find(index,"pub:#"+id));
      assert.deepEqual(find(index,"pub:"+alias),find(index,"pub:#"+id));
      assert.deepEqual(find(index,"首发:"+alias),find(index,"first:#"+id));
      assert.equal(credits.suggest("first",alias)[0].identity,id);
      assert.equal(suggestions(alias,{},alias.length,false,[],true)[0].value,"pub:#"+id);
    }
  }
  assert.equal(needsCredits('Ark Nova Small "ar" n:sm @AR EGG'),false);
  assert.deepEqual(find(index,"sm|ar"),find(index,"pub:#23202|pub:#29412"));
  assert.deepEqual(find(index,"!ar"),find(index,"!pub:#29412"));
  assert.equal(toggleCredit("sm rp2",'pub:"Stonemaier Games"',true,{},23202),
    'rp2 !pub:"Stonemaier Games"');
  assert.ok(needsCredits("首發：SM社"));
  assert.deepEqual(find(index,"首发:SM社"),[[1],4]);
  assert.deepEqual(find(index,"!首发:SM社"),[[5,7],4]);
  assert.deepEqual(find(index,"first:Dire Wolf"),[[7],4]);
  assert.deepEqual(find(index,"pub:游卡 !首发:游卡"),[[1,7],3]);
  assert.equal(credits.suggest("first","SM社")[0].identity,23202);
  assert.equal(credits.suggest("first","SM社")[0].count,1);
  assert.equal(toggleCredit("pub:SM社 首发:SM社",'first:"Stonemaier Games"',true,{},23202),
    'pub:SM社 !first:"Stonemaier Games"');
  assert.match(creditInfo(credits.detail(0)),/data-credit="first:&quot;Stonemaier Games&quot;"/);
  assert.doesNotMatch(creditInfo(credits.detail(1)),/data-credit="first:/);
  assert.throws(()=>new Credits({...columns,first:[3,0,0,0,1,1]},m),/署名索引/);
  assert.throws(()=>ready().page({q:"首发:SM社"}),/暂未收录首发/);
});

test("publisher bylines show two names, retaining all the other clickable entries", () => {
  const names = ["A & B","B",["C",54],"D"];
  const html = creditInfo([null,null,names]);
  assert.match(html,/出版社<\/dt>.*A &amp; B.*另 2 家.*pub:#54/);
  assert.equal((html.match(/data-credit=/g) || []).length,4);
  assert.ok(!creditInfo([null,null,names.slice(0,2)]).includes("<details>"));
  assert.equal(suggestions("出版社:艾",{},5,false,[],true)[0].role,"publisher");
});

test("credit toggles match exact identities without rewriting unrelated expressions", () => {
  const word = 'pub:"Fantasy Flight Games"';
  for (const name of ["pub:FFG","出版社:#17",word]) {
    assert.equal(toggleCredit("rp2 "+name,word,true,{},17),"rp2 !"+word);
    assert.equal(toggleCredit("!"+name,word,false,{},17),word);
    assert.equal(toggleCredit(name,word,false,{}),"");
  }
  assert.equal(toggleCredit('pub!=ffg',word,true,{},17),"");
  const other = 'd:#17 pub:"FFG" pub:Fantasy (pub:#17|pub:FFG)';
  assert.equal(toggleCredit(other,word,true,{},17),other+" !"+word);
  assert.equal(toggleCredit("pub:#98",'pub:"Other"',true,{},98),'!pub:"Other"');
});

test("selection shares the parser's identity rules and completes only standalone credit fields", () => {
  const word = 'pub:"Fantasy Flight Games"';
  for (const q of ['pub:#017','出版社:"Fantasy  Flight Games"', 'pub:', '出版商!=']) {
    assert.equal(toggleCredit("rp2 "+q,word,true,{},17),"rp2 !"+word);
    assert.equal(toggleCredit(q,word,false,{},17),q.endsWith(":") || q.endsWith("=") ? word : "");
  }
  assert.equal(toggleCredit('d:"Loic  Billiau"','d:"Loïc Billiau"',true,{},19),'!d:"Loïc Billiau"');
  assert.equal(unfinishedCredit("rp2 出版社：",{}),"publisher");
  assert.equal(unfinishedCredit("!d:",{}),"designer");
  assert.equal(unfinishedCredit('名称:"pub:"',{}),null);
  assert.equal(unfinishedCredit("pub:#17",{}),null);
  const index = ready();
  const q = "d:Martin Wallace rp2";
  const names = index.page({q}).resolvedCredits;
  assert.equal(toggleCredit(q,'d:"Martin Wallace"',true,{},6,names),'rp2 !d:"Martin Wallace"');
  assert.equal(toggleCredit("!"+q,'d:"Martin Wallace"',false,{},6,index.page({q:"!"+q}).resolvedCredits),'rp2 d:"Martin Wallace"');
  const group = "d:Martin Wallace | d:#19";
  assert.equal(toggleCredit(group,'d:"Martin Wallace"',true,{},6,index.page({q:group}).resolvedCredits),group+' !d:"Martin Wallace"');
  assert.equal(toggleCredit("d:Wallace",'d:"Martin Wallace"',true,{},6,index.page({q:"d:Wallace"}).resolvedCredits),
    'd:Wallace !d:"Martin Wallace"');
});

test("detail edits share resolved alias spans, role and negation with search", () => {
  const word = 'pub:"Fantasy Flight Games"';
  for (const q of ["!!pub:FFG","!pub!=FFG","!!!!出版社:#017"])
    assert.equal(toggleCredit(q,word,true,{},17),"!"+word);
  assert.equal(toggleCredit("!!!pub:FFG",word,true,{},17),"");
  assert.equal(toggleCredit("复杂哥 rp2",'d:"Vital Lacerda"',true,{},12396),'rp2 !d:"Vital Lacerda"');
  assert.equal(toggleCredit("!顏歐圖",'a:"Ian O\'Toole"',true,{},64844),"");
  assert.equal(toggleCredit("a:The Mico !x",'a:"Mihajlo Dimitrievski"',true,{},70533),'!x !a:"Mihajlo Dimitrievski"');
  assert.equal(toggleCredit('名称:"复杂哥" (复杂哥|颜欧图)','d:"Vital Lacerda"',true,{},12396),
    '名称:"复杂哥" (复杂哥|颜欧图) !d:"Vital Lacerda"');
  const q = "!x d:Martin  Wallace rp2";
  const parsed = ready().page({q}).resolvedCredits;
  assert.equal(toggleCredit(q,'d:"Martin Wallace"',true,{},6,parsed),'!x rp2 !d:"Martin Wallace"');
  assert.equal(toggleCredit("d:Martin",'d:"Martin Wallace"',true,{},6,parsed),'d:Martin !d:"Martin Wallace"');
});

test("an unfinished alternative is filled in place, a duplicate standalone choice is retained once", () => {
  for (const prefix of ["pub:FFG | ","pub:FFG|","(pub:FFG | ","rp2 ("]) {
    const q = prefix+"pub:";
    assert.equal(unfinishedCredit(q,{}),"publisher");
    assert.equal(toggleCredit(q,'pub:"Roxley"',true,{},21765),prefix+'!pub:"Roxley"');
  }
  assert.equal(toggleCredit("pub:FFG pub:",'pub:"Fantasy Flight Games"',false,{},17),'pub:"Fantasy Flight Games"');
  assert.equal(unfinishedCredit('名称:"x | pub:"',{}),null);
});

test("known credit phrases include numbers and punctuation without swallowing another condition", () => {
  for (const name of ["Level 99 Games","Salt & Pepper Games","Competo / Marektoy","Thames & Kosmos","Example Card Game","2M Giochi","P24 Solutions","#14 Productions"]) {
    const data = structuredClone(parts);
    data.names[0][1] = name;
    const terms = {42:{kind:"category",english:"Card Game",title:"卡牌游戏",aliases:[],count:1}};
    const index = new Search(structuredClone(top),meta,terms);
    const credits = new Credits(data,meta);
    index.setCredits(credits);
    index.complete(structuredClone(rest));
    const q = "d:"+name+" !x";
    assert.deepEqual(find(index,q),find(index,'d:"'+name+'" !x'));
    const draft = "d:"+name+" d:";
    const choice = {word:'d:"'+name+'"',id:6,negative:true};
    const {resolve} = editCredit(draft,choice,terms);
    assert.equal(editCredit(draft,choice,terms,
      credits.resolveEdit(draft,terms,resolve.role,resolve.needle)).text,"!"+choice.word);
    const text = "!d:"+name;
    const [hint] = suggestions(text,terms,text.length,false,[],true);
    assert.equal(hint.needle,name);
    assert.equal(insertSuggestion(text,{...hint,value:hint.prefix+credits.suggest(hint.role,hint.needle)[0].token}).text,'!d:"'+name+'"');
  }
});


test("a partial or missing dictionary defers only ambiguous edits, including drafts", () => {
  const full = new Credits(parts,meta);
  const partial = new Credits({names:parts.names.slice(0,4),designer:parts.designer.slice(0,4),
    artist:parts.artist.slice(0,4)},meta,{partial:true});
  const index = new Search(structuredClone(top),meta,{});
  index.setCredits(partial);
  for (const q of ["d:林詠","d:林詠 d:","d:Martin Wallace d:"]) {
    const choice = q.includes("Martin") ? {word:'d:"Martin Wallace"',id:6,negative:true}
      : {word:'d:"林詠"',id:2,negative:true};
    const parsed = q.endsWith(":") ? null : index.page({q}).resolvedCredits;
    const {resolve} = editCredit(q,choice,{},parsed);
    const verified = full.resolveEdit(q,{},resolve.role,resolve.needle);
    assert.equal(editCredit(q,choice,{},verified).text,"!"+choice.word);
  }
  const choice = {word:'d:"Morgan"',id:33,negative:true};
  const q = "d:Morgan";
  assert.equal(editCredit(q,choice,{},full.resolveEdit(q,{},"designer","morgan")).text,q+' !d:"Morgan"');
});

test("credit completion preserves caret, negation and alternatives when deduplicating identities", () => {
  const word = 'pub:"Fantasy Flight Games"';
  for (const prefix of ["pub:FFG ","!pub:#17 ","pub:FFG !"]) {
    const q = prefix+word+" rp2";
    const caret = prefix.length+word.length;
    const kept = (prefix.endsWith("!") ? "!" : "")+word;
    assert.deepEqual(editCredit(q,{word,id:17,caret},{}),{text:kept+" rp2",caret:kept.length});
  }
  for (const prefix of ["pub:FFG | ","(pub:#17 | ","d:#17 ","pub:Fantasy "]) {
    const q = prefix+word;
    assert.deepEqual(editCredit(q,{word,id:17,caret:q.length},{}),{text:q,caret:q.length});
  }
});

test("completion replaces the whole known name but preserves filters, groups and free text", () => {
  const credits = new Credits(parts,meta);
  for (const [prefix,tail] of [
    ["d:Martin"," Wallace rp2"],["!设计师 : Martin","   Wallace|d:#19"],
    ["(d:Martin"," Wallace) !x"],["d:Martin"," Wallace another title"]
  ]) {
    const q = prefix+tail;
    const end = creditCompletionEnd(q,{},credits,"designer",prefix.length);
    assert.equal(q.slice(0,end),prefix+tail.match(/^\s+Wallace/)[0]);
  }
  for (const q of ["d:Martin a title","d:Martin rp2","d:Martin | d:Wallace"])
    assert.equal(creditCompletionEnd(q,{},credits,"designer",8),8);
});

test("an ID selection deduplicates only a unique exact name in the same role", () => {
  const credits = new Credits(parts,meta);
  for (const [name,id,drop] of [["Martin Wallace",6,true],["Morgan",33,false],["Wallace",6,false]]) {
    const word = "d:#"+id;
    const q = 'a:#6 d:"'+name+'" !'+word;
    const choice = {name,word,id,caret:q.length};
    const {resolve} = editCredit(q,choice,{});
    const parsed = credits.resolveEdit(q,{},resolve.role,resolve.needle);
    const text = drop ? "a:#6 !"+word : q;
    assert.deepEqual(editCredit(q,choice,{},parsed),{text,caret:text.length});
  }
});

test("a numeric prefix in a dictionary name cannot remove an unrelated ID", () => {
  const data = structuredClone(parts);
  data.names[0][1] = "#19 Productions";
  const credits = new Credits(data,meta);
  for (const condition of ["d:#19 Productions","d:#19 Productions | d:#6"]) {
    const word = 'd:"Loïc Billiau"';
    const q = condition+" !"+word;
    const choice = {word,id:19,caret:q.length};
    const {resolve} = editCredit(q,choice,{});
    const parsed = credits.resolveEdit(q,{},resolve.role,resolve.needle);
    assert.deepEqual(editCredit(q,choice,{},parsed),{text:q,caret:q.length});
  }
});

test("a detail change invalidates the old request even if the same query is repeated", () => {
  const jobs = new CreditRequests();
  jobs.start("edit","pub:Roxley",{});
  const first = jobs.edit.request;
  jobs.blur();
  assert.equal(jobs.edit.request,first);
  assert.ok(jobs.cancel());
  jobs.start("edit","pub:Roxley",{});
  const second = jobs.edit.request;
  assert.equal(jobs.take("edit",first,"pub:Roxley"),null);
  assert.equal(jobs.take("edit",second,"pub:Roxley").request,second);
  assert.equal(jobs.take("edit",second,"pub:Roxley"),null);
  jobs.start("options","pub:",{});
  const ticket = jobs.options.request;
  jobs.blur();
  assert.equal(jobs.take("options",ticket,"pub:"),null);
});

test("multiple spellings of one ID share counts and tokens within their role", () => {
  const data = structuredClone(parts);
  data.names.push([33,"Morgan (I)"],[33,"Old name"]);
  data.designer[0].push(7,8);
  data.artist[0].push(7);
  const credits = new Credits(data,meta);
  assert.deepEqual(credits.detail(0)[0].slice(-2),[["Morgan (I)",33],["Old name",33]]);
  assert.deepEqual(credits.detail(0)[1].at(-1),["Morgan (I)",null,33]);
  assert.deepEqual(credits.detail(4)[0][0],["Morgan",33]);
  for (const needle of ["#33","Morgan (I)","Old name","Morgan",""]) {
    const candidates = credits.suggest("designer",needle).filter(item => item.identity === 33);
    assert.equal(candidates.length,1);
    assert.equal(candidates[0].token,"#33");
    assert.equal(candidates[0].count,2);
  }
  assert.equal(credits.suggest("designer","Morgan").filter(item => item.identity === 34).length,1);
  assert.equal(credits.suggest("artist","Morgan")[0].count,1);
});
