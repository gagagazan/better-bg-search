import test from "node:test";
import assert from "node:assert/strict";
import {crc32} from "node:zlib";
import {makeShareURL, readShareURL, renderShareImage} from "../share.js";

const base = "http://example.test/games/";
const tier = {type:"tier", title:"我的桌游 🎲", groups:[[224517,13],[342942],[],[9],[],[115746]]};
const list = {type:"list", title:"A", groups:[[1,2]]};
const fixture = "#s=cgAR5oiR55qE5qGM5ri4IPCfjrIAAgABAAAAAQAAAAEFbWsAgOdOEwAgQhx9Hosa";

test("version 1 keeps ordered groups including pending games and nothing private", async () => {
  const item = {...tier, key:"private", created:123, notes:"private", tags:["private"]};
  const url = await makeShareURL(item, "http://person:secret@example.test/games/?variant=D&key=private#q=private");
  assert.equal(url, base + fixture);
  assert.deepEqual(await readShareURL(url), tier);
  assert.deepEqual(await readShareURL(fixture), tier);
  assert.equal(await readShareURL(base + "#q=Brass&page=2"), null);
  assert.equal(await readShareURL(base), null);
  assert.equal(await readShareURL(""), null);
  await assert.rejects(makeShareURL(tier, "javascript:alert(1)"), /网页/);
  await assert.rejects(readShareURL("data:text/html,hello" + fixture), /网页/);
});

test("one unranked group, empty boards and Unicode round trip over LAN or HTTPS", async () => {
  for (const board of [list, {...list,title:"🍀".repeat(160),groups:[[]]},
    {...list,title:" A\u0301 👨‍👩‍👧‍👦 旅行 & < > （2026）# · / + "},
    {...tier,groups:[[],[],[],[],[],[]]}]) {
    for (const path of ["http://192.168.1.4:4173/", "https://games.example.org/bbgs/"]) {
      const url = await makeShareURL(board, path);
      assert.ok(url.startsWith(path + "#s="));
      assert.match(new URL(url).hash, /^#s=[\w-]+$/);
      assert.deepEqual(await readShareURL(url), board);
    }
  }
});

test("all 32 ID widths and bit alignments round trip without signed truncation", async () => {
  for (let width = 1; width <= 32; width++) {
    const limit = 2 ** width - 1;
    const board = {...list,groups:[Array.from({length:Math.min(31,limit)}, (_,i) => limit-i)]};
    assert.deepEqual(await readShareURL(await makeShareURL(board,base)),board);
  }
  const max = {...tier,title:"🎲".repeat(160),groups:[[],[],[],[],[],Array.from({length:10000},(_,i) => 0xffffffff-i)]};
  const url = await makeShareURL(max,base);
  assert.equal(new URL(url).hash.length, 54212 + 3);
  assert.deepEqual(await readShareURL(url),max);
  await assert.rejects(readShareURL(url + "x"), /10,000/);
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
  await assert.rejects(forged(0,0x81), /新格式/);
  await assert.rejects(forged(0,0x61), /损坏/); // Tier with missing groups.
  await assert.rejects(forged(2,255), /损坏/);  // Declared title exceeds message.
  await assert.rejects(forged(3,255), /损坏/);  // Broken UTF-8.
  await assert.rejects(forged(4,255), /10,000/);
  await assert.rejects(forged(5,5), /损坏/);    // Not enough bytes for five IDs.
  await assert.rejects(forged(6,5), /损坏/);    // Duplicate IDs.
  await assert.rejects(forged(6,8), /损坏/);    // Zero ID.
  await assert.rejects(forged(6,25), /损坏/);   // Nonzero padding.
});

test("a stale QR link or oversized board never exports a misleading image", async () => {
  await assert.rejects(renderShareImage(list,new Map(),base + fixture), /已变化/);
  const big = {...list,groups:[Array.from({length:1200},(_,i) => 300000+i)]};
  const url = await makeShareURL(big,base);
  assert.deepEqual(await readShareURL(url),big);
  await assert.rejects(renderShareImage(big,new Map(),url), /二维码/);
});
