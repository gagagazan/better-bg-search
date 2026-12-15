// Only the title and ordered BGG IDs go in the fragment. No private record
// keys, search state, storage metadata, game names or cover URLs travel with it.
const MAX_GAMES = 10_000, MAX_TITLE = 160;
const INVALID = "分享内容不完整或已损坏，请重新复制完整链接。";
const TOO_MANY = "每份分享最多包含 10,000 款桌游。";

function checkTitle(title) {
  if (typeof title !== "string" || title.length > 2 * MAX_TITLE || [...title].length > MAX_TITLE ||
      !title.trim() || /[\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069\ud800-\udfff]/u.test(title))
    throw new Error("分享标题须为 1 至 160 个字符的单行文字。");
}

function inspect({type, title, groups} = {}) {
  checkTitle(title);
  if (!Array.isArray(groups) || groups.length !== (type === "list" ? 1 : type === "tier" ? 6 : -1))
    throw new Error(INVALID);
  const seen = new Set();
  let largest = 1;
  for (const group of groups) {
    if (!Array.isArray(group)) throw new Error(INVALID);
    if (seen.size + group.length > MAX_GAMES) throw new Error(TOO_MANY);
    for (const id of group) {
      if (!Number.isInteger(id) || id <= 0 || id > 0xffffffff || seen.has(id)) throw new Error(INVALID);
      seen.add(id);
      largest = Math.max(largest, id);
    }
  }
  return {count:seen.size, width:32 - Math.clz32(largest)};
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

// Version 1: 2 version bits, 1 type bit, 5 bits for (ID width - 1).
// Big-endian uint16 title length + UTF-8, one uint16 count per group,
// then all IDs in order packed low bit first (normally 19 bits), then CRC.
function encode(board) {
  const {count, width} = inspect(board);
  const title = new TextEncoder().encode(board.title);
  const bytes = new Uint8Array(3 + title.length + 2 * board.groups.length + Math.ceil(count * width / 8) + 4);
  const view = new DataView(bytes.buffer);
  bytes[0] = 0x40 | (board.type === "tier" ? 0x20 : 0) | (width - 1);
  view.setUint16(1, title.length);
  bytes.set(title, 3);
  let pos = 3 + title.length;
  for (const group of board.groups) {
    view.setUint16(pos, group.length);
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
  if (bits) bytes[pos] = value;
  view.setUint32(bytes.length - 4, checksum(bytes));
  return base64url(bytes);
}

function decode(payload) {
  // Longest possible payload is 40,659 bytes before unpadded Base64.
  if (payload.length > 54_212) throw new Error(TOO_MANY);
  if (payload.length < 14 || payload.length % 4 === 1 || !/^[\w-]+$/.test(payload)) throw new Error(INVALID);
  const raw = atob(payload.replaceAll("-", "+").replaceAll("_", "/"));
  const bytes = Uint8Array.from(raw, c => c.charCodeAt(0));
  const view = new DataView(bytes.buffer);
  if (base64url(bytes) !== payload || view.getUint32(bytes.length - 4) !== checksum(bytes)) throw new Error(INVALID);
  if (bytes[0] >>> 6 !== 1) throw new Error("此分享使用了新格式，请刷新页面后重试。");
  const tier = Boolean(bytes[0] & 0x20), width = (bytes[0] & 31) + 1;
  const titleSize = view.getUint16(1), lengths = [];
  let pos = 3 + titleSize, count = 0;
  if (titleSize > 4 * MAX_TITLE || pos + (tier ? 12 : 2) + 4 > bytes.length) throw new Error(INVALID);
  let title;
  try { title = new TextDecoder("utf-8", {fatal:true, ignoreBOM:true}).decode(bytes.subarray(3, pos)); }
  catch { throw new Error(INVALID); }
  for (let i = 0; i < (tier ? 6 : 1); i++) {
    const size = view.getUint16(pos);
    pos += 2;
    lengths.push(size);
    count += size;
  }
  if (count > MAX_GAMES) throw new Error(TOO_MANY);
  if (pos + Math.ceil(count * width / 8) + 4 !== bytes.length) throw new Error(INVALID);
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
  const board = {type:tier ? "tier" : "list", title, groups};
  if (value || inspect(board).width !== width) throw new Error(INVALID);
  return board;
}

function httpURL(value) {
  let url;
  try { url = new URL(value); } catch { throw new Error("分享链接地址无效。"); }
  if (!["http:", "https:"].includes(url.protocol)) throw new Error("请从网页生成分享链接。");
  return url;
}

export async function makeShareURL(board, base = location.href) {
  const url = httpURL(base);
  url.username = url.password = url.search = "";
  url.hash = "s=" + encode(board);
  return url.href;
}

export async function readShareURL(url = location.href) {
  if (!url) return null;
  const hash = String(url).startsWith("#") ? String(url) : httpURL(url).hash;
  return hash.startsWith("#s=") ? decode(hash.slice(3)) : null;
}

// The generated URL is ASCII. A single version 40-L code holds at most
// 2,953 bytes in byte mode. Check before resolving thousands of game names.
export const fitsQR = url => String(url).length <= 2953;

export async function renderShareImage(board, games, url, options = {}) {
  const target = String(url);
  if (!fitsQR(target)) throw new Error("链接太长，无法放进一个二维码。请改用链接分享，或减少桌游数量。");
  // Freeze the contents at the click, even if a user changes the open board
  // while the separate image and QR modules load.
  const {type, title, groups} = board;
  inspect(board);
  const copy = {type, title, groups:groups.map(ids => ids.slice())};
  if (await makeShareURL(copy, target) !== target) throw new Error("分享内容已变化，请重新生成图片。");
  const {render} = await import("./share-image.js");
  return render(copy, games, target, options);
}
