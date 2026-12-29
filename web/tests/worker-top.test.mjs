import test from "node:test";
import assert from "node:assert/strict";
import {packDetails, sliceTop} from "../build.mjs";

// Each real browser Worker has its own module scope; give every test a fresh
// module instance so module-level engine state never leaks between cases.
let workerSeq = 0;
async function freshReceive() {
  const prevSelf = globalThis.self;
  globalThis.self = globalThis;
  try {
    const {receive} = await import("../worker.js?worker-top-test=" + ++workerSeq);
    return receive;
  } finally {
    if (prevSelf === undefined) delete globalThis.self;
    else globalThis.self = prevSelf;
  }
}

const terms = {
  2023:{title:"合作", english:"Cooperative Game", aliases:[], kind:"mechanic", count:2},
};

function makeCatalog({topCount = 40, head = 16, restCount = 30} = {}) {
  const total = topCount + restCount;
  const editionGroups = [[], [[0]], [[0,1]], [[1]]];
  const makePart = (start, count) => {
    const column = fn => Array.from({length:count}, (_, j) => fn(start + j));
    return {
      id: column(i => 500 + i * 7),
      name: column(i => (i % 3 === 0 ? "卡坦岛 " + i : "Game " + i)),
      rank: column(i => i % 11 === 0 ? null : i + 1),
      average: column(i => +(8 - (i % 50) * 0.07).toFixed(2)),
      geek: column(i => 7 + (i % 17) * 0.1),
      votes: column(i => (i * 137) % 5000),
      year: column(i => 1980 + (i % 45)),
      expansion: column(i => i % 17 === 0 ? null : i % 3 === 0 ? 1 : 0),
      minPlayers: column(i => 1 + (i % 4)),
      maxPlayers: column(i => 2 + (i % 5)),
      minTime: column(i => 20 + (i % 6) * 10),
      time: column(i => 30 + (i % 8) * 15),
      weight: column(i => +(1.5 + (i % 25) * 0.1).toFixed(2)),
      weightVotes: column(i => 50 + i),
      recommended: column(i => [[1,3],[2,4]][i % 2]),
      best: column(i => [[2,3],[3,4]][i % 2]),
      category: column(i => i % 3 === 0 ? [] : []),
      mechanic: column(i => i % 4 === 0 ? [2023] : []),
      age: column(i => 8 + (i % 8)),
      rage: column(i => 6 + (i % 5)),
      ld: column(i => 1 + (i % 4)),
      fewVotes: column(i => i % 8),
      editionRows: column(i => i % 4),
      display: {},
      alias: {},
      stone: {},
      editionGroups,
    };
  };
  const topFull = makePart(0, topCount);
  const restRaw = makePart(topCount, restCount);
  const restTypes = [0, 1, 2].map(kind => restRaw.expansion.filter(e => kind === 2 ? e == null : e === kind).length);
  const meta = {total, top:topCount, topHead:head, details:total - 5, boxes:4, restBoxes:1, separateBoxes:true,
    restTypes, missingDetails:[], pollPacks:64, editionLanguages:["Chinese","English"]};
  return {topFull, restRaw, meta, head};
}

const ab = value => new TextEncoder().encode(JSON.stringify(value)).buffer;
const blob = value => new Blob([JSON.stringify(value)]);
const harness = async () => {
  const receive = await freshReceive();
  const messages = [];
  return {messages, send: data => receive({data, target:{postMessage: m => messages.push(m)}})};
};
const partsFor = ({topFull, restRaw, meta, head}) => ({
  top: {type:"top", bytes:ab(sliceTop(topFull, 0, head)), meta, terms},
  tail: {type:"top-tail", bytes:ab(sliceTop(topFull, head, meta.top)), meta},
  rest: {type:"rest", bytes:blob(restRaw), meta},
});

test("查不到 ID 时，只有排名段的目录也要等排名段齐全才能确认缺失", async () => {
  const {messages,send} = await harness();
  const {top,tail} = partsFor(makeCatalog({restCount:0}));
  for (const part of [top,tail]) {
    await send(part);
    await send({type:"resolve",request:1,ids:[99999]});
    assert.deepEqual(messages.at(-1),{type:"resolved",request:1,rows:[],partial:part === top});
  }
});

test("worker buffers a top-tail that arrives before top and merges once on top", async () => {
  const cat = makeCatalog();
  const {messages, send} = await harness();
  const p = partsFor(cat);
  await send(p.tail);
  assert.deepEqual(messages, []);
  await send(p.top);
  assert.deepEqual(messages.map(m => [m.type, m.part]), [["ready","top"], ["ready","top-tail"]]);

  await send(p.rest);
  const tailId = cat.topFull.id[cat.meta.top - 1];
  await send({type:"query", sequence:1, q:"id:" + tailId});
  const result = messages.find(m => m.type === "result");
  assert.ok(result);
  assert.equal(result.pending, false);
  assert.equal(result.count, 1);
  assert.deepEqual(result.rows.map(r => r.id), [tailId]);
});

test("worker treats duplicate top and top-tail as idempotent and keeps loaded rest/boxes", async () => {
  const cat = makeCatalog();
  const {messages, send} = await harness();
  const p = partsFor(cat);
  await send(p.top);
  await send(p.tail);
  await send(p.rest);
  await send({type:"boxes", bytes:blob([[1], [cat.topFull.id[3]], [10], [10], [10]])});
  messages.length = 0;

  const restId = cat.restRaw.id[5];
  await send({type:"query", sequence:1, q:"id:" + restId});
  const before = messages.find(m => m.type === "result");
  assert.equal(before.count, 1);
  assert.equal(before.pending, false);

  // A late duplicate top (e.g. explicit retry racing completion) must not
  // replace the engine with a head-only instance or double-append top-tail.
  messages.length = 0;
  await send(p.top);
  await send(p.tail);
  assert.deepEqual(messages.map(m => [m.type, m.part]), [
    ["ready","top"], ["ready","top-tail"], ["ready","top-tail"],
  ]);
  await send({type:"query", sequence:2, q:"id:" + restId});
  const after = messages.find(m => m.type === "result" && m.sequence === 2);
  assert.equal(after.count, 1);
  assert.equal(after.pending, false);
});

test("worker reports a corrupt direct top-tail as failed top-tail and recovers on retry", async () => {
  const cat = makeCatalog();
  const {messages, send} = await harness();
  const p = partsFor(cat);
  await send(p.top);
  messages.length = 0;

  await send({type:"top-tail", bytes:new TextEncoder().encode("{broken json").buffer, meta:cat.meta});
  assert.equal(messages.length, 1);
  assert.equal(messages[0].type, "failed");
  assert.equal(messages[0].part, "top-tail");
  assert.ok(messages[0].error);

  messages.length = 0;
  await send(p.tail);
  assert.deepEqual(messages.map(m => [m.type, m.part]), [["ready","top-tail"]]);
});

test("worker drops a corrupt buffered top-tail, blames top-tail not top, and accepts a fresh tail", async () => {
  const cat = makeCatalog();
  const {messages, send} = await harness();
  const p = partsFor(cat);
  const badTail = structuredClone(sliceTop(cat.topFull, cat.head, cat.meta.top));
  badTail.id = badTail.id.slice(0, 3);
  await send({type:"top-tail", bytes:ab(badTail), meta:cat.meta});
  assert.deepEqual(messages, []);

  await send(p.top);
  const kinds = messages.map(m => [m.type, m.part]);
  assert.deepEqual(kinds.slice(0, 2), [["ready","top"], ["failed","top-tail"]]);
  assert.ok(!messages.some(m => m.type === "failed" && m.part === "top"));

  messages.length = 0;
  await send(p.tail);
  assert.deepEqual(messages.map(m => [m.type, m.part]), [["ready","top-tail"]]);
  await send(p.rest);
  const tailId = cat.topFull.id[cat.meta.top - 1];
  await send({type:"query", sequence:9, q:"id:" + tailId});
  const result = messages.find(m => m.type === "result");
  assert.equal(result.count, 1);
  assert.equal(result.pending, false);
});

test("a corrupt detail dictionary fails rest, then a fresh split tail answers the queued query", async () => {
  const cat = makeCatalog({restCount:120});
  const {restRaw,meta} = cat;
  const extra = {rows:restRaw.id.map((_,i) => i)};
  for (const key of ["minPlayers","maxPlayers","minTime","time","weight","weightVotes",
                     "recommended","best","category","mechanic","age","rage","ld","fewVotes"]) {
    extra[key] = restRaw[key];
    delete restRaw[key];
  }
  meta.restDetails = extra.rows.length;
  meta.restDetailTypes = meta.restTypes;
  meta.details = meta.total;
  const packed = packDetails(extra,restRaw.id.length);
  const p = partsFor(cat);
  const {messages,send} = await harness();
  await send(p.top);
  await send(p.tail);
  await send({type:"query",sequence:1,q:"id:" + restRaw.id[0]});
  assert.ok(messages.at(-1).pending);
  const broken = structuredClone(packed);
  broken.recommended.items[0] = -1;
  await send({...p.rest,extra:blob(broken)});
  assert.equal(messages.at(-1).type,"failed");
  assert.equal(messages.at(-1).part,"rest");
  messages.length = 0;
  await send({...p.rest,extra:blob(packed)});
  assert.deepEqual(messages.map(m => m.type),["ready","result"]);
  assert.equal(messages[1].pending,false);
  assert.equal(messages[1].rows[0].id,restRaw.id[0]);
  assert.deepEqual(messages[1].rows[0].recommended,extra.recommended[0]);
});
