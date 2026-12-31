import test from "node:test";
import assert from "node:assert/strict";
import {registerHooks} from "node:module";
import {crc32} from "node:zlib";
import {ratingSteps} from "../collection.js";
import {fitsQR, makeShareURL, readShareURL, renderShareImage} from "../share.js";

const base = "http://example.test/games/";
const tier = {type:"tier", title:"我的桌游 🎲", groups:[[224517,13],[342942],[],[9],[],[],[]]};
const list = {type:"list", title:"A", groups:[[1,2]]};
// The sixth (pending) group of this v1 link contains ID 115746.
const fixture = "#s=cgAR5oiR55qE5qGM5ri4IPCfjrIAAgABAAAAAQAAAAEFbWsAgOdOEwAgQhx9Hosa";
const emptyQueue = "#s=cgAR5oiR55qE5qGM5ri4IPCfjrIAAgABAAAAAQAAAAAFbWsAgOdOEwAA5p5_sw";
const bytesOf = url => Buffer.from(url.split("#s=")[1],"base64url");

// Encoded by the published site (71f0048). Do not regenerate with the
// current encoder: existing links and printed QR codes must stay readable.
test("published v1 and v2 list and tier links retain their original contents", async () => {
  const samples = [
    ["#s=UgAJ5pen5riF5Y2VAAIFbfPcKdITG1o",
      {type:"list",title:"旧清单",groups:[[224517,342942]]}],
    ["#s=cgAJ5pen5qac5Y2VAAEAAQAAAAAAAAAAnjstaBsJtMdP",
      {type:"tier",title:"旧榜单",groups:[[342942],[224517],[],[],[],[],[]]}],
    ["#s=kmAQaFQrZwAAJE4pWSAAPNiy30ADBW3z3CkkngAcAAIKUHwS",
      {type:"list",title:"周末",groups:[[224517,342942,161936]],description:"两天 🎲",
        reviews:{224517:{rating:8.5},342942:{rating:0}},cloudIds:[342942]}],
    ["#s=smASEWKEdpxpAQA4XqlzBgDmU_SLAAEAAAAAAAAAAAABnjstaBsClI7FdQ",
      {type:"tier",title:"我的榜",groups:[[342942],[],[],[],[],[224517],[]],
        labels:["常玩","","","","","另说"],cloudIds:[224517]}],
  ];
  for (const [hash,expected] of samples) {
    const board = await readShareURL(base + hash);
    assert.deepEqual(board,expected);
    assert.deepEqual(await readShareURL(await makeShareURL(board,base)),expected);
  }
});

test("v1 pending games are hidden and never migrate into 论外 or affect new links", async () => {
  const item = {...tier, groups:[...tier.groups.slice(0,-1),[0xffffffff]], cloudIds:[0xffffffff],
    key:"private", created:123, notes:"private", tags:["private"]};
  const url = await makeShareURL(item, "http://person:secret@example.test/games/?variant=D&key=private#q=private");
  assert.equal(url, base + emptyQueue);
  assert.equal(await makeShareURL({...item,groups:item.groups.filter((_,i) => i !== 5)},base),url);
  assert.deepEqual(await readShareURL(url), tier);
  assert.deepEqual(await readShareURL(fixture), tier);
  assert.equal(await makeShareURL(await readShareURL(fixture),base),url);
  const empty = {...tier,groups:[[],[],[],[],[],[],[]]};
  const waiting = {...empty,groups:[[],[],[],[],[],[],[1,2]],cloudIds:[1]};
  assert.equal(await makeShareURL(waiting,base),await makeShareURL(empty,base));
  assert.equal(await readShareURL(base + "#q=Brass&page=2"), null);
  assert.equal(await readShareURL(base), null);
  assert.equal(await readShareURL(""), null);
  await assert.rejects(makeShareURL(tier, "javascript:alert(1)"), /网页/);
  await assert.rejects(readShareURL("data:text/html,hello" + fixture), /网页/);
});

test("one unranked group, empty boards and Unicode round trip over LAN or HTTPS", async () => {
  for (const board of [list, {...list,title:"🍀".repeat(160),groups:[[]]},
    {...list,title:" A\u0301 👨‍👩‍👧‍👦 旅行 & < > （2026）# · / + "},
    {...tier,groups:[[],[],[],[],[],[],[]]}]) {
    for (const path of ["http://192.168.1.4:4173/", "https://games.example.org/bbgs/"]) {
      const url = await makeShareURL(board, path);
      assert.ok(url.startsWith(path + "#s="));
      assert.match(new URL(url).hash, /^#s=[\w-]+$/);
      assert.deepEqual(await readShareURL(url), board);
    }
  }
});

test("list descriptions normalize newlines and choose the shorter text encoding", async () => {
  const original = await makeShareURL(list,base);
  assert.equal(await makeShareURL({...list,description:" \n ",cloudIds:[]},base),original);
  const description = "周末\n<推荐> & #s= 🍀";
  const url = await makeShareURL({...list,description:" 周末\r\n<推荐> & #s= 🍀\r"},base);
  assert.deepEqual(await readShareURL(url),{...list,description});
  const full = {...list,description:"夯".repeat(280)};
  const link = await makeShareURL(full,base);
  const header = bytesOf(link);
  assert.equal(header.readUInt16BE(1),0x2000 | 2 * (1 + 1 + 280));
  assert.equal(header.length - bytesOf(original).length,563);
  const ascii = await makeShareURL({...list,description:"m".repeat(280)},base);
  assert.equal(bytesOf(ascii).length - bytesOf(original).length,281);
  const mixed = {...list,title:"想玩的重策 🎲",description:"🎲\n今天聊桌游。".repeat(14),cloudIds:[2]};
  const marked = await makeShareURL(mixed,base);
  assert.equal(bytesOf(marked).readUInt16BE(1) >>> 13,3);
  assert.deepEqual(await readShareURL(marked),mixed);
  assert.deepEqual(await readShareURL(link),full);
  assert.ok(fitsQR(link));
  for (const description of [false,null,"a\tb","a\0b","a\u2029b","\ud800","\ud800\n\udc00","🎲".repeat(281)])
    await assert.rejects(makeShareURL({...list,description},base));
  await assert.rejects(makeShareURL({...tier,description},base));
});

test("only custom tier names take space, and the sixth public group survives a reshare", async () => {
  const labels = ["值得二刷","","","","","不予置评"];
  const defaults = ["夯","顶级","人上人","NPC","拉完了","论外"];
  const original = await makeShareURL(tier,base);
  assert.equal(await makeShareURL({...tier,labels:defaults},base),original);
  const renamed = await makeShareURL({...tier,labels:[" 值得二刷 ","顶级","","NPC"," ","不予置评"]},base);
  assert.equal(bytesOf(renamed).length-bytesOf(original).length,
    (tier.title.length+2+8)*2-Buffer.byteLength(tier.title));
  assert.deepEqual(await readShareURL(renamed),{...tier,labels});
  const groups = [...tier.groups.slice(0,5),[115746],[]];
  const url = await makeShareURL({...tier,labels,groups:[...groups.slice(0,6),[198]]},base);
  const received = await readShareURL(url);
  assert.deepEqual(received,{...tier,labels,groups});
  assert.equal(await makeShareURL(received,base),url);
  for (const labels of [null,{},[],Array(6),[...defaults,"泄漏"],...["x\ny","y\r","x\u0004","\udfff","🍀".repeat(11),1]
    .map(first=>[first,...defaults.slice(1)])])
    await assert.rejects(makeShareURL({...tier,labels},base));
  await assert.rejects(makeShareURL({...list,labels},base));
});

test("cloud markers use the smaller of a bitset and marked or unmarked positions", async () => {
  const ids = Array.from({length:100},(_,i) => i+5);
  const groups = [ids.slice(0,7),[],ids.slice(7,78),[],[],ids.slice(78),[]];
  const original = await makeShareURL({...tier,groups},base);
  for (const [cloudIds,size] of [[ids,0],[ids.slice(1),2],[[ids[0],ids[99]],4],[ids.slice(12,62),13]]) {
    const board = {...tier,groups,cloudIds};
    const url = await makeShareURL({...board,groups:[...groups.slice(0,6),[1]],cloudIds:[1,...cloudIds].reverse()},base);
    assert.equal(bytesOf(url).length - bytesOf(original).length,size);
    assert.deepEqual(await readShareURL(url),board);
    assert.equal(await makeShareURL(board,base),url);
  }
  const marked = {...list,cloudIds:[1,2]};
  assert.deepEqual(await readShareURL(await makeShareURL(marked,base)),marked);
  for (const cloudIds of [null,false,1,Array(1),["1"],[3],[1,1],[1,2,3]])
    await assert.rejects(makeShareURL({...list,cloudIds},base));
});

test("ratings have 15 distinct values plus unrated and never carry comments", async () => {
  const ids = [98,2,5,8,1,4,3,9,12,43,14,22,45,99,11,6];
  const board = {...list,groups:[ids],description:"周末四人局",cloudIds:[98,11]};
  const original = await makeShareURL(board,base);
  const reviews = Object.fromEntries(ratingSteps.map((rating,i)=>[ids[i],{rating}]));
  const marked = {...board,reviews};
  const link = await makeShareURL(marked,base);
  assert.equal(bytesOf(link).length-bytesOf(original).length,8);
  assert.deepEqual(await readShareURL(link),marked);
  assert.equal(await makeShareURL({...board,reviews:{...reviews,6:{comment:"秘密"},98:{rating:0,comment:"秘密"}}},base),link);
  assert.equal(await makeShareURL({...board,reviews:{6:{comment:"秘密"}}},base),original);
  for (const rating of [-1,0.5,5.5,7.1,11,"8",null,NaN])
    await assert.rejects(makeShareURL({...board,reviews:{98:{rating}}},base));
  await assert.rejects(makeShareURL({...board,reviews:{7:{rating:7}}},base));
});

test("rating bytes adapt to coverage, independently of cloud marks and list order", async () => {
  const ids = Array.from({length:101},(_,i)=>500-i*3);
  for (const cloudIds of [undefined,[ids[0]],ids.slice(0,42),ids.slice(0,100),ids]) {
    const board = {...list,groups:[ids],...(cloudIds ? {cloudIds} : {})};
    const plain = bytesOf(await makeShareURL(board,base));
    for (const [n,extra] of [[1,5],[2,7],[40,33],[101,51]]) {
      const reviews = Object.fromEntries(ids.slice(-n).map((id,i)=>[id,{rating:ratingSteps[i%15]}]));
      const url = await makeShareURL({...board,reviews},base);
      assert.equal(bytesOf(url).length-plain.length,extra);
      const read = await readShareURL(url);
      assert.deepEqual(read,{...board,reviews});
      assert.equal(await makeShareURL(read,base),url);
    }
  }
});

test("all 32 ID widths and bit alignments round trip without signed truncation", async () => {
  for (let width = 1; width <= 32; width++) {
    const limit = 2 ** width - 1;
    const board = {...list,groups:[Array.from({length:Math.min(31,limit)}, (_,i) => limit-i)]};
    assert.deepEqual(await readShareURL(await makeShareURL(board,base)),board);
  }
  const ids = Array.from({length:10000},(_,i) => 0xffffffff-i);
  const title = "🎲".repeat(160), cloudIds = ids.filter((_,i) => i % 2);
  const board = {...tier,title,groups:[[],[],[],[],[],ids,[]]};
  const max = {...list,title,description:"🍀".repeat(280),groups:[ids],cloudIds};
  for (const b of [board,{...board,labels:Array(6).fill("🎲".repeat(10)),cloudIds},max])
    assert.deepEqual(await readShareURL(await makeShareURL(b,base)),b);
  assert.equal(new URL(await makeShareURL(board,base)).hash.length,54212 + 3);
  const url = await makeShareURL(max,base);
  assert.equal(new URL(url).hash.length,57360 + 3);
  const combined = {...max,description:"👨‍👩‍👧‍👦".repeat(280)};
  assert.deepEqual(await readShareURL(await makeShareURL(combined,base)),combined);
  const boundary = {...max,description:"a" + "\u0301".repeat(3774) + "a",
    reviews:Object.fromEntries(ids.map((id,i)=>[id,{rating:ratingSteps[i%15]}]))};
  const longest = await makeShareURL(boundary,base);
  assert.deepEqual(await readShareURL(longest),boundary);
  await assert.rejects(readShareURL(longest + "x"), /10,000/);
  await assert.rejects(makeShareURL({...boundary,description:boundary.description+"a"},base), /过长/);
});

test("bad titles, invalid or repeated IDs, and malformed group shapes are rejected", async () => {
  for (const title of ["", "  ", "\n", "one\ttwo", "x\u202ey", "\udc00", "🎲".repeat(161), 12])
    await assert.rejects(makeShareURL({...list,title},base), /标题/);
  for (const id of [0,-1,0x1_0000_0000,1.25,"1",null,true,NaN,Infinity])
    await assert.rejects(makeShareURL({...list,groups:[[id]]},base));
  for (const groups of [[],[[1],[1]],[[1,1]],[[1],[2]],["abc"],null])
    await assert.rejects(makeShareURL({...list,groups},base));
  await assert.rejects(makeShareURL({...tier,groups:[[1],[],[],[],[],[1]]},base));
  await assert.rejects(makeShareURL({...tier,groups:[[]]},base));
  await assert.rejects(makeShareURL({...list,groups:[Array(10001)]},base), /10,000/);
});

test("corrupt, truncated or noncanonical fragments fail cleanly", async () => {
  for (const hash of ["#s=", "#s=abc", "#s=" + "x".repeat(54001), fixture.slice(0,-1),
    fixture + "&q=private", fixture + "=", fixture.replace("AR","AT"), fixture + fixture])
    await assert.rejects(readShareURL(hash), /损坏/);
});

test("forged links still validate their structure and counts after passing CRC", async () => {
  const source = await makeShareURL(list,base);
  async function forged(pos, byte) {
    const bytes = Buffer.from(source.split("#s=")[1],"base64url");
    bytes[pos] = byte;
    bytes.writeUInt32BE(crc32(bytes.subarray(0,-4)),bytes.length-4);
    return readShareURL("#s=" + bytes.toString("base64url"));
  }
  await assert.rejects(forged(0,0xc1), /新格式/);
  await assert.rejects(forged(0,0x81), /损坏/); // v2 without v2 fields.
  await assert.rejects(forged(0,0x61), /损坏/); // Tier with missing groups.
  await assert.rejects(forged(2,255), /损坏/);  // Declared title exceeds message.
  await assert.rejects(forged(3,255), /损坏/);  // Broken UTF-8.
  await assert.rejects(forged(4,255), /10,000/);
  await assert.rejects(forged(5,5), /损坏/);    // Not enough bytes for five IDs.
  await assert.rejects(forged(6,5), /损坏/);    // Duplicate IDs.
  await assert.rejects(forged(6,8), /损坏/);    // Zero ID.
  await assert.rejects(forged(6,25), /损坏/);   // Nonzero padding.
});

test("forged v2 labels, metadata and cloud data are rejected even with a recomputed CRC", async () => {
  async function forged(board,mutate) {
    const bytes = bytesOf(await makeShareURL(board,base));
    mutate(bytes);
    bytes.writeUInt32BE(crc32(bytes.subarray(0,-4)),bytes.length-4);
    await assert.rejects(readShareURL("#s=" + bytes.toString("base64url")));
  }
  const wide = {...list,description:"清单简介含中文"};
  await forged(wide,b => b.writeUInt16LE(0xdc00,7)); // Lone surrogate in the note.
  await forged(wide,b => b[2]--); // Truncated UTF-16LE code unit.
  await forged(list,b => b[1] |= 0x20); // v1 never sets the encoding flag.
  const names = {...tier,title:"A",labels:["a","b","","","",""]};
  await forged(names,b => b[6] = 1); // Duplicate override.
  await forged(names,b => b[6] = 7); // Attempted pending name.
  await forged({...list,description:"Hello"},b => b[5] = 0); // Second delimiter.
  await forged({...list,cloudIds:[1]},b => b[b.length-5] |= 0x80); // Unused mask bit.
  const sparse = {...list,groups:[Array.from({length:50},(_,i)=>i+1)],cloudIds:[4,5]};
  await forged(sparse,b => b.writeUInt16BE(3,b.length-6)); // Repeated position.
  await forged(sparse,b => b.writeUInt16BE(50,b.length-6)); // Outside the list.
  await forged(sparse,b => b.writeUInt16BE(7,b.length-8)); // Out of order.
  const single = {...list,groups:[[1]],reviews:{1:{rating:0}}};
  await forged(single,b => b[b.length-5] = 0); // Empty ratings block.
  await forged(single,b => b[b.length-5] |= 0xf0); // Nonzero padding.
  await forged(single,b => b[4] |= 0xc0); // Missing position count.
  const rated = {...list,groups:sparse.groups,reviews:{4:{rating:0},5:{rating:10}}};
  await forged(rated,b => b.writeUInt16BE(3,b.length-7)); // Duplicate position.
  await forged(rated,b => b.writeUInt16BE(50,b.length-7)); // Out of range.
  await forged(rated,b => b.writeUInt16BE(65535,b.length-11)); // Oversized position count.
  const masked = {...list,groups:[sparse.groups[0].slice(0,11)],reviews:{4:{rating:0}}};
  await forged(masked,b => b[b.length-6] |= 0x80); // Score bit outside the list.
  await forged(masked,b => b[b.length-5] = 0); // Marked as rated but code is zero.
});

test("image snapshot is detached and includes only the same public data as the QR", async () => {
  // Intercept the lazy renderer here. Browser tests separately scan the PNG.
  const hook = registerHooks({resolve(specifier,context,next) {
    if (specifier === "./share-image.js")
      return {url:"data:text/javascript,export const render = board => board",shortCircuit:true};
    return next(specifier,context);
  }});
  try {
    const board = {...tier,labels:["赢家","","","","",""],groups:[[1],[],[],[],[],[2],[3]],
      cloudIds:[3,2],tags:["private"],id:"private"};
    const url = await makeShareURL(board,base);
    const image = renderShareImage(board,new Map(),url);
    board.labels[0] = "输家";
    board.groups[0].push(4);
    board.cloudIds.pop();
    assert.deepEqual(await image,{type:"tier",title:tier.title,labels:["赢家","","","","",""],
      groups:[[1],[],[],[],[],[2]],cloudIds:[2]});
    const plain = {...list,description:"春天\n出游",cloudIds:[2]};
    assert.deepEqual(await renderShareImage(plain,new Map(),await makeShareURL(plain,base)),plain);
    const rated = {...plain,reviews:{1:{rating:0,comment:"私密"},2:{comment:"私密"}}};
    const photo = renderShareImage(rated,new Map(),await makeShareURL(rated,base));
    rated.reviews[1].rating = 9;
    assert.deepEqual(await photo,{...plain,reviews:{1:{rating:0}}});
  } finally { hook.deregister(); }
});

test("a stale QR link or oversized board never exports a misleading image", async () => {
  await assert.rejects(renderShareImage(list,new Map(),base + fixture), /已变化/);
  for (const changed of [{...list,description:"新简介"},{...list,cloudIds:[1]},{...list,reviews:{2:{rating:0}}}])
    await assert.rejects(renderShareImage(changed,new Map(),await makeShareURL(list,base)), /已变化/);
  const renamed = {...tier,labels:["五星","","","","",""]};
  await assert.rejects(renderShareImage(renamed,new Map(),await makeShareURL(tier,base)),/已变化/);
  const big = {...list,groups:[Array.from({length:1200},(_,i) => 300000+i)]};
  const url = await makeShareURL(big,base);
  assert.deepEqual(await readShareURL(url),big);
  await assert.rejects(renderShareImage(big,new Map(),url), /60 款/);
});

test("the 60 game limit applies only to images and only counts public games", async () => {
  const ids = Array.from({length:61}, (_,i) => i + 1);
  for (const board of [
    {...list,groups:[ids]},
    {...tier,groups:[ids.slice(0,60),[],[],[],[],[61],[62]]},
  ]) {
    const url = await makeShareURL(board,base);
    assert.deepEqual((await readShareURL(url)).groups.flat(),ids);
    for (const includeQR of [true,false])
      await assert.rejects(renderShareImage(board,new Map(),url,{includeQR}), /60 款/);
  }
});
