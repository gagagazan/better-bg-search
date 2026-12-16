// XLSX uses a ZIP package. Read only the requested XML parts in memory,
// never extract paths to disk. Support stored and raw DEFLATE entries.
import {maxBytes} from "./list-table.js";

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8",{fatal:true});
const large = "表格解压后过大，请按清单拆分文件。";
const invalid = "无法读取 XLSX，请确认文件完整，且未加密。";
const crcTable = Uint32Array.from({length:256},(_,x) => {
  for (let bit = 0; bit < 8; bit++) x = (x >>> 1) ^ (x & 1 ? 0xedb88320 : 0);
  return x;
});
function crc32(bytes) {
  let crc = -1;
  for (let i = 0; i < bytes.length; i++) crc = (crc >>> 8) ^ crcTable[(crc ^ bytes[i]) & 255];
  return ~crc >>> 0;
}

async function deflate(raw) {
  let compressor;
  try { compressor = new CompressionStream("deflate-raw"); }
  catch { return raw; }
  const stream = new Blob([raw]).stream().pipeThrough(compressor);
  const smaller = new Uint8Array(await new Response(stream).arrayBuffer());
  return smaller.length < raw.length ? smaller : raw;
}

export async function zip(parts, type) {
  const files = [], directory = [];
  let size = 0, offset = 0, length = 0;
  for (const [path,content] of Object.entries(parts)) {
    const name = encoder.encode(path), raw = encoder.encode(content);
    size += raw.length;
    if (size > maxBytes) throw new Error(large);
    const packed = await deflate(raw);
    const local = new Uint8Array(30 + name.length), header = new DataView(local.buffer);
    header.setUint32(0,0x04034b50,true);
    header.setUint16(4,20,true);
    header.setUint16(6,0x0800,true); // UTF-8
    header.setUint16(8,packed === raw ? 0 : 8,true);
    header.setUint16(12,33,true); // 1980-01-01
    header.setUint32(14,crc32(raw),true);
    header.setUint32(18,packed.length,true);
    header.setUint32(22,raw.length,true);
    header.setUint16(26,name.length,true);
    local.set(name,30);
    files.push(local,packed);
    const entry = new Uint8Array(46 + name.length), central = new DataView(entry.buffer);
    central.setUint32(0,0x02014b50,true);
    central.setUint16(4,20,true);
    entry.set(local.subarray(4,30),6);
    central.setUint32(42,offset,true);
    entry.set(name,46);
    directory.push(entry);
    offset += local.length + packed.length;
    length += entry.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0,0x06054b50,true);
  end.setUint16(8,directory.length,true);
  end.setUint16(10,directory.length,true);
  end.setUint32(12,length,true);
  end.setUint32(16,offset,true);
  if (offset + length + 22 > maxBytes) throw new Error(large);
  return new Blob([...files,...directory,end],{type});
}

async function inflate(packed, size) {
  let decompressor;
  try { decompressor = new DecompressionStream("deflate-raw"); }
  catch { throw new Error("当前浏览器无法解压 XLSX，请更新浏览器或改用 CSV。"); }
  const reader = new Blob([packed]).stream().pipeThrough(decompressor).getReader();
  const raw = new Uint8Array(size);
  let offset = 0;
  try {
    for (;;) {
      const {value,done} = await reader.read();
      if (done) break;
      if (offset + value.length > size) { await reader.cancel(); throw new Error(invalid); }
      raw.set(value,offset);
      offset += value.length;
    }
  } catch { throw new Error(invalid); }
  if (offset !== size) throw new Error(invalid);
  return raw;
}

export function unzip(bytes) {
  if (bytes.length > maxBytes) throw new Error(large);
  const view = new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const u16 = i => view.getUint16(i,true), u32 = i => view.getUint32(i,true);
  let end = bytes.length-22;
  const min = Math.max(0,end-65535);
  while (end >= min && (u32(end) !== 0x06054b50 || end+22+u16(end+20) !== bytes.length)) end--;
  if (end < min || u32(end+4) || u16(end+8) !== u16(end+10)) throw new Error(invalid);
  const count = u16(end+10), start = u32(end+16);
  if (count > 4096 || start+u32(end+12) !== end) throw new Error(invalid);
  const entries = new Map();
  let pos = start, budget = maxBytes;
  for (let i = 0; i < count; i++) {
    if (pos+46 > end || u32(pos) !== 0x02014b50 || u16(pos+8) & 1) throw new Error(invalid);
    const nameEnd = pos+46+u16(pos+28);
    if (nameEnd > end) throw new Error(invalid);
    const name = decoder.decode(bytes.subarray(pos+46,nameEnd));
    if (entries.has(name)) throw new Error(invalid);
    entries.set(name,pos);
    pos = nameEnd+u16(pos+30)+u16(pos+32);
  }
  if (pos !== end) throw new Error(invalid);
  return async name => {
    const p = entries.get(name);
    if (p === undefined) return null;
    const local = u32(p+42), method = u16(p+10), size = u32(p+24);
    if (local+30 > start || u32(local) !== 0x04034b50 || u16(local+8) !== method ||
        (method !== 8 && method !== 0)) throw new Error(invalid);
    const from = local+30+u16(local+26)+u16(local+28), to = from+u32(p+20);
    if (to > start) throw new Error(invalid);
    budget -= size;
    if (budget < 0) throw new Error(large);
    const packed = bytes.subarray(from,to);
    const raw = method === 0 ? packed : await inflate(packed,size);
    if (raw.length !== size || crc32(raw) !== u32(p+16)) throw new Error(invalid);
    return decoder.decode(raw);
  };
}
