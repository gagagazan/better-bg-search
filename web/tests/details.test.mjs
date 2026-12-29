import test from "node:test";
import assert from "node:assert/strict";
import {packDetails} from "../build.mjs";
import {dictionaryColumns, unpackDetails} from "../engine.js";

const wire = value => JSON.parse(JSON.stringify(value));
function example() {
  const rows = Array.from({length:120},(_,i) => i);
  return {
    rows,
    minTime:rows.map(i => i % 3 ? 15 : null),
    time:rows.map(i => i % 4 ? 60 : 0),
    recommended:rows.map(i => i % 2 ? [1,2,4,null] : [2,4]),
    best:rows.map(i => i % 5 ? [2,2] : null),
    category:rows.map(i => i % 3 ? [1001,1002] : []),
    mechanic:rows.map(i => i % 4 ? [2001] : null),
    weight:rows.map(() => null),
  };
}

test("compact details round-trip open ranges, missing values and independent columns", () => {
  const original = example(), extra = wire(original);
  const packed = wire(packDetails(extra,120));
  assert.deepEqual(extra,original);
  assert.equal(packed.rows,120);
  for (const key of dictionaryColumns) assert.equal(packed[key].items.length,120);
  assert.equal(packed.time.dict[0],60);
  assert.deepEqual(unpackDetails(packed,120),original);
  assert.deepEqual(packDetails(unpackDetails(packed,120),120),packed);
  assert.deepEqual(unpackDetails(original,120),original);
});

test("sparse details retain the row map even when only the last game is missing", () => {
  const extra = example();
  extra.time = extra.rows.map(i => i);
  for (const gap of [120,42]) {
    extra.rows = example().rows.map(i => i < gap ? i : i+1);
    const packed = wire(packDetails(extra,121));
    assert.deepEqual(packed.rows,extra.rows);
    assert.deepEqual(packed.time,extra.time);
    assert.deepEqual(unpackDetails(packed,121),extra);
  }
});

test("corrupt compact rows, references and value types are rejected before use", () => {
  const data = packDetails(example(),120);
  const reject = change => assert.throws(() => unpackDetails({...data,...change},120),/详情编码/);
  for (const rows of [119,121,1e12,"120",null]) reject({rows});
  for (const i of [-1,1.5,2,"0",null]) {
    const items = [...data.best.items];
    items[0] = i;
    reject({best:{...data.best,items}});
  }
  reject({time:{dict:[1],items:[]}});
  reject({time:{...data.time,dict:["60",0]}});
  reject({recommended:{...data.recommended,dict:[[2],[1,4]]}});
  reject({mechanic:{...data.mechanic,dict:[[null],null]}});
});
