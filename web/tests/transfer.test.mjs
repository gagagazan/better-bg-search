import assert from "node:assert/strict";
import test from "node:test";
import {changeBoard, changeTags, createBoard, empty, move, parseBackup, saveSearch, serialize} from "../collection.js";
import {backup} from "../transfer.js";

function panel(t, db) {
  const nodes = new Map(), copies = [], files = [];
  function field(selector) {
    if (!nodes.has(selector)) nodes.set(selector,{});
    return nodes.get(selector);
  }
  function install(name, value) {
    const old = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, {value, configurable:true});
    t.after(() => old ? Object.defineProperty(globalThis, name, old) : delete globalThis[name]);
  }
  install("navigator",{clipboard:{async writeText(text) { copies.push(text); }}});
  install("document",{body:{append() {}}, createElement:() => ({click() {}, remove() {}})});
  t.mock.method(URL,"createObjectURL",blob => { files.push(blob); return "blob:fixture"; });
  t.mock.method(globalThis,"setTimeout",() => 0);
  const views = [];
  backup({db, sheet:(_,html) => {
    views.push(html);
    return {querySelector:field};
  }, guard:fn => fn, done() {}});
  return {copies, files, views, field, click:selector => field(selector).onclick()};
}

test("an open backup dialog exports the latest committed board and labels in the click handler", async t => {
  const list = createBoard("list","周末",[1,2]);
  const db = {data:changeBoard(empty(),list)};
  const {copies,files,field,click} = panel(t,db);
  await click("#export-copy");
  assert.deepEqual(parseBackup(copies[0]),db.data);
  db.saving = true;
  assert.throws(() => click("#export-copy"),/正在保存/);
  assert.throws(() => click("#export-file"),/正在保存/);
  assert.equal(copies.length,1);
  assert.equal(files.length,0);
  db.data = changeTags(changeBoard(db.data,move(list,3)),1,["想玩"]);
  db.saving = false;
  const copying = click("#export-copy");
  // Do not defer the Clipboard API call beyond the initiating user gesture.
  assert.deepEqual(parseBackup(copies[1]),db.data);
  await copying;
  assert.match(field("#backup-summary").textContent,/1 款有个人标签/);
  db.data = changeTags(db.data,3,["在玩"]);
  click("#export-file");
  assert.deepEqual(parseBackup(await files[0].text()),db.data);
});

test("saved searches are included in clipboard, file and import preview, with duplicate handling", async t => {
  const initial = saveSearch(empty(),{q:"rp2",sort:"rank",title:"二人局"});
  const db = {data:initial, async save(next,before) {
    assert.equal(before,this.data);
    this.data = next;
  }};
  const {copies,files,views,field,click} = panel(t,db);
  assert.match(views.at(-1),/1 条常用检索/);
  db.data = saveSearch(initial,{q:"bp2",sort:"rank"});
  await click("#export-copy");
  click("#export-file");
  assert.equal(await files[0].text(), copies[0]);
  assert.deepEqual(parseBackup(copies[0]), db.data);
  assert.match(field("#backup-summary").textContent,/2 条常用检索/);

  const edited = saveSearch(initial,{...initial.searches[0],q:"p4"});
  const incoming = saveSearch(edited,{q:"bp2",sort:"rank",title:"其他名称"});
  field("#import-text").value = serialize(incoming);
  click("#import-paste");
  assert.match(views.at(-1),/新增 1 条常用检索/);
  assert.match(views.at(-1),/1 条检索与本机版本不同/);
  assert.match(views.at(-1),/1 条检索的条件和排序相同/);
  assert.equal(db.data.searches.length,2);
  await click("#merge");
  assert.deepEqual(db.data.searches.map(x => x.title),["bp2","二人局","二人局"]);
});

test("a backup without searches leaves them intact and only an explicit search restore can clear them", async t => {
  const local = saveSearch(changeTags(empty(),9,["待玩"]),{q:"@待玩",sort:"-year"});
  const db = {data:local, async save(next,before) {
    assert.equal(before,this.data);
    this.data = next;
  }};
  const {views,field,click} = panel(t,db);
  for (const legacy of [true,false]) {
    field("#import-text").value = legacy ?
      JSON.stringify({format:"BBGS",version:1,boards:[],tags:[]}) : serialize(empty());
    click("#import-paste");
    assert.equal(views.at(-1).includes("保留本机常用检索"),legacy);
    assert.match(views.at(-1),/id="replace"[^>]*disabled/);
    field("input").onchange({target:{checked:true}});
    assert.equal(field("#replace").disabled,false);
    await click("#replace");
    assert.equal(db.data.tags.size,0);
    assert.deepEqual(db.data.searches,legacy ? local.searches : []);
  }
});

test("a pending external refresh blocks stale exports and import previews", async t => {
  const db = {data:empty(),refreshing:true};
  const {copies,files,field,click} = panel(t,db);
  field("#import-text").value = serialize(empty());
  for (const selector of ["#export-copy","#export-file","#import-paste"])
    assert.throws(() => click(selector),/其他页面已更新/);
  assert.equal(copies.length + files.length,0);
  db.data = changeTags(db.data,12,["朋友聚会"]);
  db.refreshing = false;
  await click("#export-copy");
  assert.deepEqual(parseBackup(copies[0]),db.data);
});
