// node benchmark/personal.mjs [--cold 20] [--warm 100] [--json]
// Use the current engine with the existing dist snapshot. No rebuild, DOM,
// storage, structured clone or worker startup is included in these timings.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import {parseArgs} from "node:util";
import {Search, pageSize, mergeTop} from "../web/engine.js";

const {values:args} = parseArgs({options:{
  cold:{type:"string",default:"20"}, warm:{type:"string",default:"100"}, json:{type:"boolean"},
}});
const cold = Number(args.cold), warm = Number(args.warm);
if (![cold,warm].every(n => Number.isSafeInteger(n) && n > 0)) throw new Error("轮数须为正整数。");

const {meta,urls,sizes} = JSON.parse(readFileSync(".benchmark/web-dist.json"));
function data(key) {
  if (!urls[key]?.startsWith("./data/")) throw new Error("需要包含本地 top、rest 和 terms 的完整 dist。");
  const buf = readFileSync(join("dist",urls[key]));
  assert.equal(buf.length,sizes[key].raw);
  return JSON.parse(buf);
}
const rawTop = data("top"), top = urls["top-tail"] ? mergeTop(rawTop, data("top-tail")) : rawTop, rest = data("rest"), terms = data("terms");
if (urls["rest-extra"]) rest.extra = data("rest-extra");
const ids = top.id.concat(rest.id);
assert.equal(top.id.length,meta.top);
assert.equal(ids.length,meta.total);
assert.equal(new Set(ids).size,ids.length);

// Deterministic, nested samples. The first 1k and 10k have an even split
// across the two segments, so neither detail intersections nor tail masks
// can be skipped. The full sample includes every ID exactly once.
let seed = 0xbb65;
function shuffle(source) {
  const result = source.slice();
  for (let i = result.length-1; i > 0; i--) {
    seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
    const j = (seed >>> 0) % (i+1);
    [result[i],result[j]] = [result[j],result[i]];
  }
  return result;
}
function sample() {
  const a = shuffle(top.id), b = shuffle(rest.id);
  const labels = [["已玩"],["已玩"],["已玩","周末"],["周末"],["收藏"]];
  const entries = [];
  for (let i = 0; i < Math.max(a.length,b.length); i++) {
    if (i < a.length) entries.push([a[i],labels[entries.length % labels.length]]);
    if (i < b.length) entries.push([b[i],labels[entries.length % labels.length]]);
  }
  return entries;
}
const all = sample();
// The full-catalog case is a worker stress test beyond a single UI list.
const scenarios = [0,1000,10000,ids.length].map(tagged => {
  const entries = all.slice(0,tagged), byList = new Map();
  for (const [id,names] of entries) for (const name of names) {
    if (!byList.has(name)) byList.set(name,[]);
    byList.get(name).push(id);
  }
  return {tagged, entries, lists:[...byList], set:[], first:[], queries:new Map()};
});

function install(engine, scenario) {
  engine.setPersonalIndex(new Map(scenario.lists.map(([name,ids]) => [name,new Set(ids)])));
}

// Independent oracle over raw columns. False takes precedence over missing.
// Do not use compile(), bitsets, or the engine's own ordinary query results.
const detail = new Int8Array(ids.length), catalog = new Int8Array(ids.length);
function verdict(a,b,c) {
  if (a === false || b === false || c === false) return 0;
  return a == null || b == null || c == null ? -1 : 1;
}
for (let i = 0; i < ids.length; i++) {
  const data = i < meta.top ? top : rest, k = i < meta.top ? i : i-meta.top;
  const ranges = data.recommended?.[k], minutes = data.time?.[k];
  const two = ranges?.some((low,j) => j % 2 === 0 && low <= 2 && (ranges[j+1] ?? Infinity) >= 2);
  const base = data.expansion[k] == null ? null : data.expansion[k] === 0;
  detail[i] = verdict(base,two,minutes == null ? null : minutes <= 60);
  const year = data.year[k], rating = data.average[k];
  catalog[i] = verdict(base,year == null ? null : year >= 2018,rating == null ? null : rating >= 7);
}
const simple = "rp2 60m !x", basic = "年份>=2018 评分>=7 !x";
function verify(engine, scenario) {
  const {entries,queries} = scenario;
  const played = new Set(), weekend = new Set();
  for (const [id,labels] of entries) {
    if (labels.includes("已玩")) played.add(id);
    if (labels.includes("周末")) weekend.add(id);
  }
  const has = id => played.has(id);
  const cases = [
    [simple,detail], [basic,catalog], ["@已玩",null,has], ["!@已玩",null,id => !has(id)],
    ["@已玩|@周末",null,id => has(id) || weekend.has(id)],
    ["@已玩 @周末",null,id => has(id) && weekend.has(id)],
    ["@已玩 " + simple,detail,has], ["@已玩 " + basic,catalog,has],
  ];
  for (const [q,filter,allows] of cases) {
    const result = engine.search(q,"rank");
    let count = 0, unknown = 0, topCount = 0, topUnknown = 0;
    for (let i = 0; i < ids.length; i++) {
      if (allows && !allows(ids[i])) continue;
      if (filter?.[i] === 0) continue;
      if (filter?.[i] === -1) {
        unknown++;
        if (i < meta.top) topUnknown++;
        continue;
      }
      assert.equal(ids[result.hits[count]],ids[i],q);
      count++;
      if (i < meta.top) topCount++;
    }
    assert.deepEqual([result.count,result.hits.length,result.unknown,result.topCount,result.topUnknown],
      [count,count,unknown,topCount,topUnknown],q);
    const page = engine.page({q});
    assert.ok(!page.pending);
    assert.deepEqual(page.rows.map(row => row.id),result.hits.slice(0,pageSize).map(i => ids[i]),q);
    queries.set(q,{count,unknown,times:[]});
  }
}

function fresh() {
  // Separate segment objects keep the lazy ID lookup cold between runs.
  const engine = new Search({...top},meta,terms);
  engine.complete({...rest});
  return engine;
}
const check = fresh();
for (const scenario of [...scenarios,scenarios[0]]) {
  // Also verify that changing (and clearing) lists invalidates old masks.
  install(check, scenario);
  verify(check,scenario);
}
for (let n = 0; n < cold; n++) for (const s of scenarios) {
  const engine = fresh();
  const start = performance.now();
  install(engine, s);
  const installed = performance.now();
  const page = engine.page({q:"@已玩"});
  const done = performance.now();
  s.set.push(installed-start);
  s.first.push(done-installed);
  assert.equal(page.count,s.queries.get("@已玩").count);
}
for (const s of scenarios) {
  s.engine = fresh();
  if (s.tagged) install(s.engine, s);
}
// Alternate engines and queries so ordinary searches never time a cached
// result. Per-condition masks may be reused, as in continuous editing.
for (let n = -5; n < warm; n++) for (const s of scenarios) {
  for (const [q,expected] of s.queries) {
    const start = performance.now();
    const page = s.engine.page({q});
    const ms = performance.now()-start;
    if (n >= 0) expected.times.push(ms);
    assert.equal(page.count,expected.count,q);
    assert.equal(page.unknown,expected.unknown,q);
  }
}
function stats(times) {
  times.sort((a,b) => a-b);
  const n = times.length;
  const median = (times[(n-1) >> 1] + times[n >> 1]) / 2;
  return {n, median:+median.toFixed(4), p95:+times[Math.ceil(n*0.95)-1].toFixed(4)};
}
const results = [];
for (const {tagged,set,first,queries} of scenarios) {
  results.push({tagged,query:"setPersonalIndex",...stats(set)});
  results.push({tagged,query:"首次 @已玩",...stats(first)});
  for (const [query,{count,unknown,times}] of queries)
    results.push({tagged,query,...stats(times),count,unknown});
}
const report = {node:process.version,platform:process.platform,arch:process.arch,urls,
  total:ids.length,top:top.id.length,details:meta.details,
  brotliBytes:Object.fromEntries(["top","top-tail","rest","rest-extra","terms","boxes"].filter(k => sizes[k]).map(k => [k,sizes[k].compressed])),results};
if (args.json) console.log(JSON.stringify(report,null,2));
else {
  const {results,...snapshot} = report;
  console.log(snapshot);
  console.log("单位为毫秒。交替查询包含首批",pageSize,"款的投影，已核对全部命中 ID、顺序和资料不足数。");
  console.table(results);
}
