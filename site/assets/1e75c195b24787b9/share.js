import {optionalText, ratingSteps} from "./collection.js";

// Only the public board fields go in the fragment. In particular, pending
// games must not affect its bytes, even through ID width or cloud markers.
const MAX_GAMES = 10_000, MAX_TITLE = 160;
const TIERS = ["夯","顶级","人上人","NPC","拉完了","论外"];
// A grapheme can use more than four bytes. The other three bits of the
// text-size field are reserved for the encoding and the cloud marker mode.
const MAX_TEXT = 0x1fff;
const MAX_BYTES = 3 + MAX_TEXT + 2 + MAX_GAMES * 4 + Math.ceil(MAX_GAMES / 8) + Math.ceil(MAX_GAMES / 2) + 4;
const INVALID = "分享内容不完整或已损坏，请重新复制完整链接。";
const TOO_MANY = "每份分享最多包含 10,000 款桌游。";

const controls = /[\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069\ud800-\udfff]/u;
function checkTitle(title) {
  if (typeof title !== "string" || title.length > 2 * MAX_TITLE || [...title].length > MAX_TITLE ||
      !title.trim() || controls.test(title))
    throw new Error("分享标题须为 1 至 160 个字符的单行文字。");
}

function inspect(groups, visible = groups.length) {
  const seen = new Set();
  let largest = 1, count = 0;
  for (let i = 0; i < groups.length; i++) {
    const group = groups[i];
    if (!Array.isArray(group)) throw new Error(INVALID);
    if (seen.size + group.length > MAX_GAMES) throw new Error(TOO_MANY);
    if (i < visible) count += group.length;
    for (const id of group) {
      if (!Number.isInteger(id) || id <= 0 || id > 0xffffffff || seen.has(id)) throw new Error(INVALID);
      seen.add(id);
      if (i < visible) largest = Math.max(largest, id);
    }
  }
  return {seen, count, width:32 - Math.clz32(largest)};
}

// A local tier board always ends in 待排, including old six-group records.
// The detached image and URL share exactly the same six public tiers.
function snapshot({type, title, groups, description, labels, cloudIds, reviews} = {}) {
  checkTitle(title);
  const tier = type === "tier";
  if (!Array.isArray(groups) || !(tier ? [6,7].includes(groups.length) : type === "list" && groups.length === 1))
    throw new Error(INVALID);
  if (tier ? description !== undefined : labels !== undefined) throw new Error(INVALID);
  const visible = tier ? groups.length - 1 : 1;
  const {seen, count, width} = inspect(groups, visible);
  const board = {type, title, groups:groups.slice(0,visible).map(ids => ids.slice())};
  if (tier) {
    if (visible === 5) board.groups.push([]);
    if (labels !== undefined) {
      if (!Array.isArray(labels) || labels.length !== TIERS.length) throw new Error(INVALID);
      const overrides = TIERS.map((name,i) => {
        const label = optionalText(labels[i], false);
        return label === name ? "" : label;
      });
      if (overrides.some(Boolean)) board.labels = overrides;
    }
  } else if (description !== undefined) {
    const text = optionalText(description, true);
    if (text) board.description = text;
  }
  // Select only the score. Even a comment-only entry must leave no trace
  // in the URL, read-only list or image passed to the renderer.
  if (!tier && reviews !== undefined) {
    if (!reviews || typeof reviews !== "object" || Array.isArray(reviews)) throw new Error(INVALID);
    for (const [id, review] of Object.entries(reviews)) {
      const rating = review?.rating;
      if (rating === undefined) continue;
      if (!seen.has(+id) || String(+id) !== id || !ratingSteps.includes(rating)) throw new Error(INVALID);
      (board.reviews ??= {})[id] = {rating};
    }
  }
  if (cloudIds !== undefined) {
    if (!Array.isArray(cloudIds) || cloudIds.length > seen.size) throw new Error(INVALID);
    const marks = new Set(cloudIds);
    if (marks.size !== cloudIds.length) throw new Error(INVALID);
    for (const id of marks) if (!seen.has(id)) throw new Error(INVALID);
    const ids = board.groups.flat().filter(id => marks.has(id));
    if (ids.length) board.cloudIds = ids;
  }
  return {board, count, width};
}

// CRC-32 catches copy/paste damage. Links are editable, so readers still
// validate every field, including counts, before using the data.
function checksum(bytes) {
  let crc = -1;
  for (const byte of bytes.subarray(0, -4)) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return ~crc >>> 0;
}

function base64url(bytes) {
  let raw = "";
  for (let offset = 0; offset < bytes.length; offset += 8192)
    raw += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  return btoa(raw).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

// The two high bits of the text length select a cloud marker format.
// Positions follow the public game order. All or none takes zero bytes.
const NONE = 0, BITS = 1, MARKED = 2, UNMARKED = 3;
function cloudMode(count, n) {
  if (!n) return NONE;
  if (Math.ceil(count / 8) <= 2 * Math.min(n, count - n)) return BITS;
  return n < count - n ? MARKED : UNMARKED;
}

function writeCloud(board, count) {
  const n = board.cloudIds?.length ?? 0, mode = cloudMode(count,n);
  const size = mode === BITS ? Math.ceil(count / 8) : 2 * (mode === UNMARKED ? count - n : n);
  const bytes = new Uint8Array(size);
  if (size) {
    const marks = new Set(board.cloudIds), view = new DataView(bytes.buffer);
    let i = 0, pos = 0;
    for (const group of board.groups) for (const id of group) {
      const marked = marks.has(id);
      if (mode === BITS) {
        if (marked) bytes[i >> 3] |= 1 << (i & 7);
      } else if (marked === (mode === MARKED)) {
        view.setUint16(pos, i);
        pos += 2;
      }
      i++;
    }
  }
  return {mode, bytes};
}

function readMarks(mode, bytes, ids) {
  if (mode === BITS) {
    if (bytes.length !== Math.ceil(ids.length / 8)) throw new Error(INVALID);
    return ids.filter((_,i) => bytes[i >> 3] & (1 << (i & 7)));
  }
  if (bytes.length % 2 || bytes.length >= Math.ceil(ids.length / 8)) throw new Error(INVALID);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length), positions = new Set();
  for (let pos = 0; pos < bytes.length; pos += 2) positions.add(view.getUint16(pos));
  return ids.filter((_,i) => positions.has(i) === (mode === MARKED));
}

// A v2 list needs only 14 bits for its length (10,000 max). Its two high
// bits select a rating layout. Code 0 is unrated, 1..15 index ratingSteps.
// Store either a nibble per game, or mark the rated positions first and
// pack just their scores. No scores means no additional bytes or flags.
const PACKED = 1, MASK = 2, POSITIONS = 3;
function writeRatings({groups, reviews}, count) {
  if (!reviews) return {mode:NONE, bytes:new Uint8Array(0)};
  const n = Object.keys(reviews).length;
  const mask = Math.ceil(count / 8), positions = 2 + n * 2;
  const mode = Math.ceil(count / 2) <= Math.min(mask,positions) + Math.ceil(n / 2) ? PACKED :
    mask <= positions ? MASK : POSITIONS;
  const prefix = mode === PACKED ? 0 : mode === MASK ? mask : positions;
  const bytes = new Uint8Array(prefix + Math.ceil((mode === PACKED ? count : n) / 2));
  const view = new DataView(bytes.buffer);
  if (mode === POSITIONS) view.setUint16(0,n);
  let j = 0;
  for (const [i,id] of groups[0].entries()) {
    const rating = reviews[id]?.rating;
    if (mode !== PACKED && rating === undefined) continue;
    if (mode === MASK) bytes[i >> 3] |= 1 << (i & 7);
    if (mode === POSITIONS) view.setUint16(2 + 2*j,i);
    bytes[prefix + (j >> 1)] |= (ratingSteps.indexOf(rating) + 1) << (4 * (j & 1));
    j++;
  }
  return {mode, bytes};
}

function readRatings(mode, bytes, ids) {
  let prefix = 0, rated = ids;
  if (mode === MASK) {
    prefix = Math.ceil(ids.length / 8);
    rated = readMarks(BITS,bytes.subarray(0,prefix),ids);
  } else if (mode === POSITIONS) {
    if (bytes.length < 2) throw new Error(INVALID);
    prefix = 2 + 2 * (bytes[0] * 256 + bytes[1]);
    if (prefix > bytes.length) throw new Error(INVALID);
    rated = readMarks(MARKED,bytes.subarray(2,prefix),ids);
  }
  const size = prefix + Math.ceil(rated.length / 2);
  if (size > bytes.length) throw new Error(INVALID);
  const reviews = {};
  for (const [j,id] of rated.entries()) {
    const code = bytes[prefix + (j >> 1)] >> (4 * (j & 1)) & 15;
    if (code) reviews[id] = {rating:ratingSteps[code-1]};
  }
  return {reviews, size};
}

// The third high bit selects UTF-16LE for CJK-heavy notes and labels.
// Keep original links byte-identical when no optional text was entered.
const WIDE_TEXT = 0x2000;

// Both formats use 2 version bits, 1 type bit, 5 bits for ID width minus 1,
// then a big-endian text size, text, uint16 group lengths, packed IDs and CRC.
// V2 repurposes the sixth count for 论外, extends text using reserved control
// characters (0 = description, 1..6 = tier override) and appends optional
// ratings followed by cloud marks before the CRC.
function encode({board, count, width}) {
  const cloud = writeCloud(board, count);
  const ratings = writeRatings(board, count);
  let text = board.title;
  if (board.description) text += "\0" + board.description;
  board.labels?.forEach((label,i) => { if (label) text += String.fromCharCode(i + 1) + label; });
  const version = text !== board.title || board.groups[5]?.length || cloud.mode || ratings.mode ? 2 : 1;
  const header = new TextEncoder().encode(text);
  const wide = text !== board.title && 2 * text.length < header.length;
  const textSize = wide ? 2 * text.length : header.length;
  if (textSize > MAX_TEXT) throw new Error("简介编码后过长，请减少组合字符再分享。");
  const bytes = new Uint8Array(3 + textSize + 2 * board.groups.length +
    Math.ceil(count * width / 8) + ratings.bytes.length + cloud.bytes.length + 4);
  const view = new DataView(bytes.buffer);
  bytes[0] = (version << 6) | (board.type === "tier" ? 0x20 : 0) | (width - 1);
  view.setUint16(1, cloud.mode << 14 | (wide ? WIDE_TEXT : 0) | textSize);
  if (wide) {
    for (let i = 0; i < text.length; i++) view.setUint16(3 + i * 2, text.charCodeAt(i), true);
  } else bytes.set(header, 3);
  let pos = 3 + textSize;
  for (const group of board.groups) {
    view.setUint16(pos, (ratings.mode << 14) | group.length);
    pos += 2;
  }
  // An unfinished byte plus a uint32 needs up to 39 bits. Avoid bitwise
  // operators here so a future large BGG ID cannot lose high bits.
  let value = 0, bits = 0;
  for (const group of board.groups) for (const id of group) {
    value += id * 2 ** bits;
    bits += width;
    while (bits >= 8) {
      bytes[pos++] = value % 256;
      value = Math.floor(value / 256);
      bits -= 8;
    }
  }
  if (bits) bytes[pos++] = value;
  bytes.set(ratings.bytes, pos);
  bytes.set(cloud.bytes, pos + ratings.bytes.length);
  view.setUint32(bytes.length - 4, checksum(bytes));
  return base64url(bytes);
}

function decode(payload) {
  if (payload.length > Math.ceil(MAX_BYTES * 4 / 3)) throw new Error(TOO_MANY);
  if (payload.length < 14 || payload.length % 4 === 1 || !/^[\w-]+$/.test(payload)) throw new Error(INVALID);
  const raw = atob(payload.replaceAll("-", "+").replaceAll("_", "/"));
  const bytes = Uint8Array.from(raw, c => c.charCodeAt(0));
  const view = new DataView(bytes.buffer);
  if (view.getUint32(bytes.length - 4) !== checksum(bytes)) throw new Error(INVALID);
  const version = bytes[0] >>> 6;
  if (version !== 1 && version !== 2) throw new Error("此分享使用了新格式，请刷新页面后重试。");
  const tier = Boolean(bytes[0] & 0x20), width = (bytes[0] & 31) + 1;
  const size = view.getUint16(1), mode = size >>> 14, wide = size & WIDE_TEXT, textSize = size & MAX_TEXT;
  const lengths = [];
  let pos = 3 + textSize, count = 0, ratingMode = NONE;
  if ((version === 1 && (mode || wide)) || pos + (tier ? 12 : 2) + 4 > bytes.length)
    throw new Error(INVALID);
  let text;
  try { text = new TextDecoder(wide ? "utf-16le" : "utf-8", {fatal:true, ignoreBOM:true}).decode(bytes.subarray(3, pos)); }
  catch { throw new Error(INVALID); }
  for (let i = 0; i < (tier ? 6 : 1); i++) {
    let size = view.getUint16(pos);
    if (!tier && version === 2) {
      ratingMode = size >>> 14;
      size &= 0x3fff;
    }
    pos += 2;
    lengths.push(size);
    count += size;
  }
  if (count > MAX_GAMES) throw new Error(TOO_MANY);
  const end = pos + Math.ceil(count * width / 8);
  if (end + 4 > bytes.length) throw new Error(INVALID);
  let value = 0, bits = 0;
  const groups = lengths.map(size => Array.from({length:size}, () => {
    while (bits < width) {
      value += bytes[pos++] * 2 ** bits;
      bits += 8;
    }
    const id = value % 2 ** width;
    value = Math.floor(value / 2 ** width);
    bits -= width;
    return id;
  }));
  if (value) throw new Error(INVALID);
  const board = {type:tier ? "tier" : "list", title:text, groups};
  if (version === 1) {
    checkTitle(text);
    if (inspect(groups).width !== width || base64url(bytes) !== payload) throw new Error(INVALID);
    // Validate legacy IDs before discarding the old pending group.
    if (tier) groups[5] = [];
  } else if (tier) {
    const parts = text.split(/([\x01-\x06])/);
    board.title = parts[0];
    if (parts.length > 1) {
      board.labels = Array(6).fill("");
      for (let i = 1; i < parts.length; i += 2) board.labels[parts[i].charCodeAt(0)-1] = parts[i+1];
    }
  } else if (text.includes("\0")) {
    const cut = text.indexOf("\0");
    board.title = text.slice(0,cut);
    board.description = text.slice(cut+1);
  }
  let extra = bytes.subarray(end,-4);
  if (ratingMode) {
    const {reviews, size} = readRatings(ratingMode,extra,groups[0]);
    board.reviews = reviews;
    extra = extra.subarray(size);
  }
  if (mode) board.cloudIds = readMarks(mode,extra,groups.flat());
  else if (extra.length) throw new Error(INVALID);
  if (tier) groups.push([]);
  // Reject noncanonical labels, marker positions, widths and unused bits even
  // if an edited link has a valid checksum. The snapshot also validates IDs.
  if (version === 2 && encode(snapshot(board)) !== payload) throw new Error(INVALID);
  return board;
}

function httpURL(value) {
  let url;
  try { url = new URL(value); } catch { throw new Error("分享链接地址无效。"); }
  if (!["http:", "https:"].includes(url.protocol)) throw new Error("请从网页生成分享链接。");
  return url;
}

function shareURL(copy, base) {
  const url = httpURL(base);
  url.username = url.password = url.search = "";
  url.hash = "s=" + encode(copy);
  return url.href;
}

export async function makeShareURL(board, base = location.href) {
  return shareURL(snapshot(board),base);
}

export async function readShareURL(url = location.href) {
  if (!url) return null;
  const hash = String(url).startsWith("#") ? String(url) : httpURL(url).hash;
  return hash.startsWith("#s=") ? decode(hash.slice(3)) : null;
}

// Cap requests on large boards. Each group can paint its tiles immediately.
const previewLimit = 24;
export function previewCards(ids, files, show) {
  const batches = new Map();
  for (const id of ids) {
    const group = id % files.count;
    if (!batches.has(group)) {
      if (batches.size >= previewLimit) continue;
      batches.set(group,[]);
    }
    batches.get(group).push(id);
  }
  const more = ids.length > previewLimit;
  const requests = Array.from(batches,async ([group,requested]) => {
    const data = await fetch(files.prefix + group + ".json",{priority:"high"})
      .then(res => res.ok ? res.json() : null).catch(() => null);
    if (!data) return;
    const cards = [];
    for (const id of requested) {
      // Shared shelves are columnar. Read just the requested tiles.
      const i = Array.isArray(data.id) ? data.id.indexOf(id) : -1;
      const card = i >= 0 ? [data.name?.[i],data.display?.[i],data.pack?.[i],data.thumb?.[i],group] : data[id];
      if (!Array.isArray(card)) continue;
      const [name,display,pack,thumb,shelf] = card;
      if (typeof name !== "string" || display && typeof display !== "string") continue;
      cards.push({id,name,display,pack,thumb,shelf});
    }
    if (cards.length) show(cards);
  });
  return more ? null : Promise.all(requests);
}

// The generated URL is ASCII. A single version 40-L code holds at most
// 2,953 bytes in byte mode. Check before resolving thousands of game names.
export const fitsQR = url => String(url).length <= 2953;

export const imageGameLimit = 60;

export async function renderShareImage(board, games, url, options = {}) {
  const target = String(url);
  // Freeze the contents at the click, even if a user changes the open board
  // while the separate image and QR modules load.
  const copy = snapshot(board);
  if (copy.count > imageGameLimit) throw new Error("分享图片最多包含 " + imageGameLimit + " 款桌游，请复制链接分享。");
  if (options.includeQR !== false && !fitsQR(target)) throw new Error("链接太长，无法放进一个二维码。请改用链接分享，或减少桌游数量。");
  if (shareURL(copy,target) !== target) throw new Error("分享内容已变化，请重新生成图片。");
  const {render} = await import("./share-image.js");
  return render(copy.board, games, target, options);
}
