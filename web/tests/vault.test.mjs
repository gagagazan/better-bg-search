import assert from "node:assert/strict";
import {setImmediate as tick} from "node:timers/promises";
import test from "node:test";
import {changeBoard, changeTagColor, changeTags, createBoard, deleteSearch, move, saveSearch} from "../collection.js";
import {openVault} from "../vault.js";

// Control the order of transaction snapshots, commits and event delivery
// independently. No browser profile or filesystem storage is involved.
function fixture(t) {
  const events = new EventTarget(), reads = [], writes = [];
  let records = {state:new Map(), boards:new Map(), tags:new Map()};
  function install(name, value) {
    const old = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, {value, configurable:true});
    t.after(() => old ? Object.defineProperty(globalThis, name, old) : delete globalThis[name]);
  }
  function update(version, broadcast = true) {
    records.state.set("revision",version);
    records.tags.set(1,[1,[version]]);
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

test("old tier queues upgrade on read only and persist their new order, labels and cloud marks", async t => {
  const {open,writes,stored} = fixture(t);
  const old = {...createBoard("tier","现有榜"),groups:[[9],[],[],[],[10],[5,6]]};
  stored().boards.set(old.id,old);
  stored().state.set("order",[old.id]);
  const vault = await open();
  const tier = vault.data.boards[0];
  assert.deepEqual(tier.groups,[[9],[],[],[],[10],[],[5,6]]);
  assert.deepEqual(stored().boards.get(old.id).groups,old.groups);
  assert.equal(writes.length,0);
  const ranked = move({...tier,labels:["重刷","","","","","未开"],cloudIds:[5,9]},5,5);
  const list = createBoard("list","周末",[5],{description:"下周一起玩",cloudIds:[5]});
  const next = changeBoard(changeBoard(vault.data,ranked),list);
  const saving = vault.save(next,vault.data);
  const complete = writes.shift()();
  complete();
  await saving;
  assert.deepEqual(stored().boards.get(old.id).groups,[[9],[],[],[],[10],[5],[6]]);
  assert.deepEqual((await open()).data,next);
});

test("tag color changes survive reload and notify views without rebuilding the local index", async t => {
  const {open,writes,stored} = fixture(t);
  const events = [];
  const vault = await open((labels,entries,changed,boards,colors) => events.push({labels,changed,colors}));
  async function commit(next) {
    const saving = vault.save(next,vault.data);
    writes.shift()()();
    await saving;
  }
  await commit(changeTags(vault.data,7,["周末"]));
  await commit(changeTagColor(vault.data,"周末","purple"));
  assert.equal(events.at(-1).changed,false);
  assert.equal(events.at(-1).labels,events.at(-2).labels);
  assert.equal(events.at(-1).colors.get("周末"),"purple");
  assert.deepEqual((await open()).data,vault.data);
  await commit(changeTags(vault.data,7,[]));
  assert.equal(stored().state.has("tagColors"),false);
  assert.deepEqual((await open()).data,vault.data);
});

test("saved searches persist in the same revision, without rebuilding the personal tag index", async t => {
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

  // Existing code that supplies only boards and tags must retain searches.
  await commit({boards:[],tags:new Map([[7,["周末"]]])});
  assert.deepEqual(changes,[false]);
  assert.equal(notifications,2);
  assert.deepEqual((await open()).data,changeTags(saved,7,["周末"]));
  await commit(deleteSearch(vault.data,saved.searches[0].id));
  const restored = await open();
  assert.deepEqual(restored.data.searches,[]);
  assert.deepEqual(restored.data.tags.get(7),["周末"]);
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
  const opening = openVault(labels => seen.push(labels[0]?.title));
  await tick();
  update("first");
  await finishRead();
  await finishRead();
  const vault = await opening;
  assert.equal(vault.data.tags.get(1)[0],"first");
  update("second");
  update("third");
  update("fourth");
  assert.equal(reads.length,1);
  await finishRead();
  assert.equal(vault.refreshing,true);
  assert.equal(reads.length,1);
  await finishRead();
  assert.equal(vault.refreshing,false);
  assert.deepEqual(vault.data.tags.get(1),["fourth"]);
  assert.deepEqual(seen,["first","fourth"]);
});

test("an update after a write commits but before oncomplete is read once saving ends", async t => {
  const {open,update,writes,reads,finishRead} = fixture(t);
  const vault = await open();
  const local = changeTags(vault.data,2,["本页"]);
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
  assert.deepEqual(vault.data.tags.get(1),["另一页"]);
  assert.deepEqual(vault.data.tags.get(2),["本页"]);
});

test("a queued notification survives an interrupted read", async t => {
  const {open,update,reads,finishRead} = fixture(t);
  const vault = await open();
  window.dispatchEvent(Object.assign(new Event("pageshow"),{persisted:true}));
  update("最新");
  reads.shift().onabort();
  await tick();
  await finishRead();
  assert.deepEqual(vault.data.tags.get(1),["最新"]);
  assert.equal(vault.refreshing,false);
});

test("a missed notification cannot let a stale transaction overwrite another tab", async t => {
  const {open,update,writes,finishRead} = fixture(t);
  const vault = await open();
  const old = vault.data;
  update("已玩",false);
  const rejected = assert.rejects(vault.save(changeTags(old,1,["想玩"]),old), /其他页面已更新/);
  assert.equal(writes.shift()(),undefined);
  await tick();
  await finishRead();
  await rejected;
  assert.deepEqual(vault.data.tags.get(1),["已玩"]);
  await assert.rejects(vault.save(old,old), /资料已经更新/);
  assert.equal(writes.length,0);
});
