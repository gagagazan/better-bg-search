import assert from "node:assert/strict";
import {setImmediate as tick} from "node:timers/promises";
import test from "node:test";
import {changeBoard, createBoard, deleteSearch, move, saveSearch} from "../collection.js";
import {openVault} from "../vault.js";

// Control the order of transaction snapshots, commits and event delivery
// independently. No browser profile or filesystem storage is involved.
function fixture(t) {
  const events = new EventTarget(), reads = [], writes = [];
  let records = {state:new Map(), boards:new Map()};
  function install(name, value) {
    const old = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, {value, configurable:true});
    t.after(() => old ? Object.defineProperty(globalThis, name, old) : delete globalThis[name]);
  }
  function update(version, broadcast = true) {
    records.state.set("revision",version);
    const board = {...createBoard("list",version,[1]),id:"a".repeat(32)};
    records.boards.set(board.id,board);
    records.state.set("order",[...records.boards.keys()]);
    if (broadcast) events.dispatchEvent(Object.assign(new Event("storage"),
      {key:"bbgs-revision", newValue:version}));
  }
  const db = {
    transaction(_stores, mode) {
      const snapshot = structuredClone(records);
      let check, aborted = false;
      const tx = {
        objectStore(name) {
          const store = snapshot[name];
          return {
            get(key) {
              const request = {result:store.get(key)};
              if (key === "revision") check = request;
              return request;
            },
            getAll:() => ({result:[...store.values()]}),
            put:(value,key) => store.set(key,value),
            delete:key => store.delete(key),
          };
        },
        abort() { aborted = true; tx.onabort(); },
      };
      if (mode === "readwrite") writes.push(() => {
        check.onsuccess();
        if (aborted) return;
        records = snapshot;
        return () => tx.oncomplete();
      });
      else reads.push(tx);
      return tx;
    },
  };
  install("window",events);
  install("localStorage",{setItem() {}});
  install("indexedDB",{open() {
    const request = {result:db};
    queueMicrotask(() => request.onsuccess());
    return request;
  }});
  async function finishRead() {
    reads.shift().oncomplete();
    await tick();
  }
  async function open(notify = () => {}) {
    const opening = openVault(notify);
    await tick();
    await finishRead();
    return opening;
  }
  return {open, update, reads, writes, finishRead, stored:() => records};
}

test("changing the list color updates cards but does not send another index to the worker", async t => {
  const {open,writes,stored} = fixture(t);
  const events = [];
  const vault = await open((index,changed,boards,rename) => events.push({index,changed,rename}));
  async function commit(next) {
    const saving = vault.save(next,vault.data);
    writes.shift()()();
    await saving;
  }
  const list = createBoard("list","周末",[7]);
  await commit(changeBoard(vault.data,list));
  await commit(changeBoard(vault.data,{...list,color:"purple"}));
  assert.equal(events.at(-1).changed,false);
  assert.equal(events.at(-1).index.labels,events.at(-2).index.labels);
  assert.equal(events.at(-1).index.memberships.get(7)[0].color,"purple");
  assert.deepEqual((await open()).data,vault.data);
  await commit(changeBoard(vault.data,{...list,title:"周五 晚"}));
  assert.equal(events.at(-1).rename("!@周末"),'!@"周五 晚"');
  await commit(changeBoard(vault.data,move(vault.data.boards[0],7,-1)));
  assert.equal(events.at(-1).changed,true);
  assert.equal(events.at(-1).index.memberships.has(7),false);
  assert.equal(stored().boards.get(list.id).color,undefined);
  assert.deepEqual((await open()).data,vault.data);
});

test("saved searches persist in the same revision, without rebuilding the list index", async t => {
  const {open,writes,reads} = fixture(t);
  let notifications = 0;
  const vault = await open(() => notifications++);
  const changes = [];
  const stop = vault.listen(external => changes.push(external));
  async function commit(next) {
    const saving = vault.save(next,vault.data);
    const complete = writes.shift()();
    complete();
    await saving;
  }
  assert.deepEqual(vault.data.searches,[]);
  const saved = saveSearch(vault.data,{q:"rp2 60m !扩展",sort:"-average"});
  await commit(saved);
  assert.equal(notifications,1);
  assert.deepEqual(changes,[false]);
  assert.equal(reads.length,0);
  stop();

  const list = createBoard("list","周末",[7]);
  await commit(changeBoard(vault.data,list));
  assert.deepEqual(changes,[false]);
  assert.equal(notifications,2);
  assert.deepEqual((await open()).data,changeBoard(saved,list));
  await commit(deleteSearch(vault.data,saved.searches[0].id));
  const restored = await open();
  assert.deepEqual(restored.data.searches,[]);
  assert.deepEqual(restored.data.boards,[list]);
  assert.equal(notifications,2);
});

test("a stale tab cannot overwrite a saved search with an earlier snapshot", async t => {
  const {open,writes,finishRead} = fixture(t);
  const first = await open(), other = await open();
  const changes = [];
  other.listen(external => changes.push(external));
  const saving = first.save(saveSearch(first.data,{q:"p4",sort:"rank"}),first.data);
  const complete = writes.shift()();
  complete();
  await saving;
  assert.deepEqual(other.data.searches,[]);
  const rejected = assert.rejects(other.save(saveSearch(other.data,{q:"p2",sort:"rank"}),other.data),
    /其他页面已更新/);
  assert.equal(writes.shift()(),undefined);
  await tick();
  await finishRead();
  await rejected;
  assert.deepEqual(changes,[true]);
  assert.deepEqual(other.data,first.data);
  assert.deepEqual((await open()).data,first.data);
});

test("notifications during initial load and subsequent reads coalesce without losing the newest revision", async t => {
  const {reads,update,finishRead} = fixture(t);
  const seen = [];
  const opening = openVault(({labels}) => seen.push(labels[0]?.title));
  await tick();
  update("first");
  await finishRead();
  await finishRead();
  const vault = await opening;
  assert.equal(vault.data.boards[0].title,"first");
  update("second");
  update("third");
  update("fourth");
  assert.equal(reads.length,1);
  await finishRead();
  assert.equal(vault.refreshing,true);
  assert.equal(reads.length,1);
  await finishRead();
  assert.equal(vault.refreshing,false);
  assert.deepEqual(vault.data.boards.filter(b=>b.groups[0].includes(1)).map(b=>b.title),["fourth"]);
  assert.deepEqual(seen,["first","fourth"]);
});

test("an update after a write commits but before oncomplete is read once saving ends", async t => {
  const {open,update,writes,reads,finishRead} = fixture(t);
  const vault = await open();
  const local = changeBoard(vault.data,createBoard("list","本页",[2]));
  const saving = vault.save(local,vault.data);
  const complete = writes.shift()();
  update("另一页");
  assert.equal(vault.saving,true);
  assert.equal(reads.length,0);
  complete();
  await saving;
  assert.equal(vault.saving,false);
  assert.equal(vault.refreshing,true);
  await finishRead();
  assert.deepEqual(vault.data.boards.filter(b=>b.groups[0].includes(1)).map(b=>b.title),["另一页"]);
  assert.deepEqual(vault.data.boards.filter(b=>b.groups[0].includes(2)).map(b=>b.title),["本页"]);
});

test("a queued notification survives an interrupted read", async t => {
  const {open,update,reads,finishRead} = fixture(t);
  const vault = await open();
  window.dispatchEvent(Object.assign(new Event("pageshow"),{persisted:true}));
  update("最新");
  reads.shift().onabort();
  await tick();
  await finishRead();
  assert.deepEqual(vault.data.boards.filter(b=>b.groups[0].includes(1)).map(b=>b.title),["最新"]);
  assert.equal(vault.refreshing,false);
});

test("a missed notification cannot let a stale transaction overwrite another tab", async t => {
  const {open,update,writes,finishRead} = fixture(t);
  const vault = await open();
  const old = vault.data;
  update("已玩",false);
  const rejected = assert.rejects(vault.save(changeBoard(old,createBoard("list","想玩",[1])),old), /其他页面已更新/);
  assert.equal(writes.shift()(),undefined);
  await tick();
  await finishRead();
  await rejected;
  assert.deepEqual(vault.data.boards.filter(b=>b.groups[0].includes(1)).map(b=>b.title),["已玩"]);
  await assert.rejects(vault.save(old,old), /资料已经更新/);
  assert.equal(writes.length,0);
});
