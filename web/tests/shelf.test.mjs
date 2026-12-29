import assert from "node:assert/strict";
import test from "node:test";
import {packShelf, sharedShelfCount} from "../build.mjs";
import {locateShelf, unpackShelf} from "../shelf.js";
import {previewCards} from "../share.js";

test("shelves preserve missing fields, explicit nulls and nested values over JSON", () => {
  const rows = [
    {id:1,name:"甲",time:null,pack:0,thumb:undefined,box:[1,2,3,4]},
    {id:2,name:"乙",time:60,pack:0,thumb:"image",box:null,fewVotes:1},
    {id:3,name:"丙",time:0,pack:1,editionLanguages:[],hasPlayerVotes:false},
  ];
  const wire = data => JSON.parse(JSON.stringify(data));
  assert.deepEqual(unpackShelf(wire(packShelf(rows))),wire(rows));
  assert.equal(unpackShelf(null),undefined);
  assert.equal(unpackShelf({}),undefined);
});

test("only complete, evenly distributed catalogs share shelves with previews", () => {
  const id = Array.from({length:360},(_,i) => i + 1);
  const meta = {total:id.length,details:id.length};
  assert.equal(sharedShelfCount(meta,{id:id.slice(0,100)},{id:id.slice(100)},1),4);
  assert.equal(sharedShelfCount({...meta,details:359},{id},null,1),0);
  assert.equal(sharedShelfCount(meta,{id:id.map(x => 4*x)},null,1),0);
});

test("every global draw slot addresses one game, with no bias on uneven shelves", () => {
  const sizes = [2,1,4];
  const slots = sizes.flatMap((n,group) => Array.from({length:n},(_,index) => ({group,index})));
  slots.forEach((position,slot) => assert.deepEqual(locateShelf(sizes,slot),position));
  assert.throws(() => locateShelf(sizes,slots.length),RangeError);
});

test("previews batch requests, select only requested rows and keep detail pointers", async t => {
  const shelf = packShelf([{id:5,name:"A",pack:0},{id:9,name:"B",pack:1},
    {id:1,name:"C",display:"丙",pack:2,thumb:"image"}]);
  const requests = [];
  t.mock.method(globalThis,"fetch",async url => {
    requests.push(url);
    return Response.json(url.startsWith("shelf") ? shelf : {5:["A",null,0,null,7]});
  });
  const cards = [];
  await previewCards([1,5,13],{count:4,prefix:"shelf-"},rows => cards.push(...rows));
  assert.deepEqual(requests,["shelf-1.json"]);
  assert.deepEqual(cards,[
    {id:1,name:"C",display:"丙",pack:2,thumb:"image",shelf:1},
    {id:5,name:"A",display:undefined,pack:0,thumb:undefined,shelf:1},
  ]);
  await previewCards([5],{count:1,prefix:"cards-"},rows => cards.push(...rows));
  assert.deepEqual(cards[2],{id:5,name:"A",display:null,pack:0,thumb:null,shelf:7});
});
