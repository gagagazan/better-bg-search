import {QrCode} from "./share-qr.js";

const EDGE = 54;
const PAPER = "#faf8f2", INK = "#27231d", SUB = "#695f52", RED = "#a33823", LINE = "#d5cec2";
const SONG = '"Songti SC","STSong","Noto Serif CJK SC","SimSun",serif';
const UI = '"Helvetica Neue","PingFang SC","Microsoft YaHei",sans-serif';
const ROMAN = 'Baskerville,"Times New Roman",serif';
const TIERS = ["夯","顶级","人上人","NPC","拉完了","待排"];
const INKS = [RED, "#9e5427", "#765d28", "#3e6658", "#415c73", "#675f59"];
const TINTS = ["#f4e3dc","#f6e9d9","#f0ebd8","#e2eae2","#e1e9ee","#ebe7e1"];
const IMAGE_ERROR = "当前浏览器无法生成这张长图，请减少桌游数量或使用链接分享。";

function makeQR(url) {
  // URLs are ASCII. Prefer M, falling back to L only when needed to fit
  // one symbol. Never replace the original link with a shortener or a subset.
  try { return QrCode.encodeText(url, QrCode.Ecc.MEDIUM); }
  catch (error) { if (!(error instanceof RangeError)) throw error; }
  return QrCode.encodeText(url, QrCode.Ecc.LOW);
}

function drawQR(ctx, qr, x, y, scale) {
  // Opaque white quiet zone, integer modules, no resampling or overlaid logo.
  ctx.fillStyle = "#fff";
  ctx.fillRect(x, y, (qr.size + 8) * scale, (qr.size + 8) * scale);
  ctx.fillStyle = "#151411";
  for (let row = 0; row < qr.size; row++) {
    for (let col = 0; col < qr.size; col++) {
      if (qr.getModule(col, row)) ctx.fillRect(x + (col + 4) * scale, y + (row + 4) * scale, scale, scale);
    }
  }
}

// Only catalog URLs are passed in. A failed or blocked cover must never
// taint the canvas or prevent another game on the page from being drawn.
async function thumbnail(src, signal) {
  const url = new URL(src, location.href);
  const local = url.origin === location.origin && ["http:", "blob:"].includes(url.protocol);
  if (url.protocol !== "https:" && !local && !/^data:image\/(png|jpeg|webp|gif|avif);base64,/i.test(src)) return;
  const response = await fetch(url, {mode:"cors", credentials:"omit", referrerPolicy:"no-referrer", signal});
  if (!response.ok) return;
  const blob = await response.blob();
  if (blob.size <= 2_000_000) return createImageBitmap(blob);
}

async function thumbnails(ctx, slots, {signal, onProgress}) {
  const pending = slots.filter(slot => slot.src);
  if (!pending.length) return 0;
  const queue = pending.values();
  const controller = new AbortController();
  const stop = () => controller.abort();
  signal?.addEventListener("abort", stop, {once:true});
  let loaded = 0, done = 0;
  // Limit stalls, not total drawing time. A long list keeps going for as
  // long as covers are arriving. Closing the sheet cancels all requests.
  let stall = setTimeout(stop, 10000);
  async function worker() {
    while (!controller.signal.aborted) {
      const slot = queue.next().value;
      if (!slot) return;
      let bitmap;
      try {
        bitmap = await thumbnail(slot.src, controller.signal);
        if (bitmap && !controller.signal.aborted) {
          art(ctx, bitmap, slot);
          slot.drawn = true;
          loaded++;
          clearTimeout(stall);
          stall = setTimeout(stop, 10000);
        }
      } catch { /* Unavailable slots are filled together after the queue drains. */ }
      finally { bitmap?.close(); }
      onProgress?.(++done, pending.length);
    }
  }
  try {
    await Promise.all(Array.from({length:Math.min(4, pending.length)}, worker));
    return loaded;
  } finally {
    clearTimeout(stall);
    signal?.removeEventListener("abort", stop);
  }
}

function text(ctx, str, x, y, font, color = INK, align = "left") {
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.fillText(str, x, y);
}

function rule(ctx, x, y, width, color = LINE, height = 1) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, width, height);
}

// Prefer wrapping at word boundaries. Very long catalog names keep their ID
// in the last line, so two editions sharing the same prefix remain distinct.
const graphemes = typeof Intl.Segmenter === "function" && new Intl.Segmenter("zh", {granularity:"grapheme"});
function lines(ctx, title, font, width, limit = Infinity, id) {
  ctx.font = font;
  const fits = str => ctx.measureText(str).width <= width;
  if (fits(title)) return [title];
  const chars = graphemes ? Array.from(graphemes.segment(title), t => t.segment) : [...title];
  const rows = [];
  while (chars.length) {
    const row = [];
    while (chars.length && (!row.length || fits(row.join("") + chars[0]))) row.push(chars.shift());
    if (chars.length && rows.length + 1 === limit) {
      const end = "… #" + id;
      while (row.length && !fits(row.join("") + end)) row.pop();
      rows.push(row.join("").trimEnd() + end);
      break;
    }
    // Keep an edition's parenthesis with its contents, or a subtitle after
    // the colon. Don't leave one Chinese character alone on the second line.
    if (chars.length && chars.length < row.length && row.some(c => /\p{Script=Han}/u.test(c))) {
      const cut = Math.max(row.lastIndexOf("：") + 1, row.lastIndexOf("（"), row.lastIndexOf("("));
      const split = cut > 1 ? cut : Math.ceil((row.length + chars.length) / 2);
      if (fits(row.slice(split).join("") + chars.join(""))) chars.unshift(...row.splice(split));
    }
    const space = row.lastIndexOf(" ");
    if (space > row.length / 2 && /[a-z0-9]/i.test(chars[0] || "") && /[a-z0-9]/i.test(row.at(-1)))
      chars.unshift(...row.splice(space + 1));
    rows.push(row.join("").trim());
    while (chars[0] === " ") chars.shift();
  }
  return rows;
}

function header(ctx, board, count, qr, measure = false) {
  // Very dense codes need their own row for reliable scans of long posters.
  const right = ctx.canvas.width - EDGE;
  const stacked = ctx.canvas.width > 1200;
  const scale = stacked ? 8 : Math.max(qr.size > 100 ? 4 : 3, Math.round(242 / (qr.size + 8)));
  const side = (qr.size + 8) * scale, width = right - EDGE - (stacked ? 0 : side + 40);
  const size = Math.min(74, Math.max(38, Math.floor(2 * width / [...board.title].length)));
  const font = "900 " + size + "px " + SONG;
  const title = lines(ctx, board.title, font, width);
  const leading = Math.round(size * 1.25), titleHeight = title.length * leading;
  const height = Math.max(136 + titleHeight, stacked ? 0 : side + 39);
  const bottom = EDGE + height + 38 + (stacked ? side + 76 : 0);
  if (measure) return bottom;
  const y = EDGE + Math.round((height - 136 - titleHeight) / 2);
  text(ctx, "BBGS", EDGE, y + 18, "italic 46px " + ROMAN, RED);
  text(ctx, "更好的桌游检索", EDGE + 137, y + 16, "26px " + UI, SUB);
  title.forEach((row, i) => text(ctx, row, EDGE, y + 66 + (i + 0.5) * leading, font));
  const kind = board.type === "tier" ? "夯拉榜" : "桌游清单";
  const metaY = y + titleHeight + 117;
  text(ctx, kind, EDGE, metaY, "600 30px " + UI, RED);
  const offset = EDGE + ctx.measureText(kind).width;
  text(ctx, "·   " + count + " 款", offset + 20, metaY, "30px " + UI, SUB);
  const codeX = stacked ? Math.round((ctx.canvas.width - side) / 2) : right - side;
  const codeY = EDGE + (stacked ? height + 37 : Math.round((height - side - 39) / 2));
  drawQR(ctx, qr, codeX, codeY, scale);
  text(ctx, "扫码查看" + kind, codeX + side / 2, codeY + side + 25, "23px " + UI, SUB, "center");
  rule(ctx, EDGE, bottom, right - EDGE, INK, 3);
  return bottom;
}

function art(ctx, image, {id, title, x, y, side, small}) {
  if (image) {
    const scale = side / Math.max(image.width, image.height);
    const w = Math.round(image.width * scale), h = Math.round(image.height * scale);
    ctx.drawImage(image, Math.round(x - w / 2), y + (small ? Math.round((side - h) / 2) : side - h), w, h);
    return;
  }
  const i = id % INKS.length;
  const w = Math.round(side * 0.82);
  rule(ctx, x - w / 2, y, w, TINTS[i], side);
  const first = title.match(/[\p{L}\p{N}]/u)?.[0].toUpperCase() || "·";
  if (small) {
    text(ctx, first, x, y + side / 2, "900 " + Math.round(side / 2) + "px " + SONG, INKS[i], "center");
    return;
  }
  rule(ctx, x - w / 2 + 7, y, 2, INKS[i], side);
  text(ctx, first, x + 3, y + side * 0.43, "900 " + Math.round(side * 0.44) + "px " + SONG, INKS[i], "center");
  text(ctx, "#" + id, x + 3, y + side * 0.82, "italic 19px " + ROMAN, INKS[i], "center");
}

function layout(board, count, width) {
  const tier = board.type === "tier";
  const columns = width > 1200 ? (count > 1000 ? 9 : 7) : count > 440 ? 4 : count > 150 ? 3 : count > 60 ? 2 :
    tier ? 4 : Math.min(4, Math.max(1, count));
  const side = count > 60 ? 0 : tier ? 152 : columns === 4 ? 190 : 246;
  const fontSize = side ? (tier ? 27 : 30) : columns === 2 ? 29 : columns === 3 ? 25 : 21;
  const leading = Math.round(fontSize * 1.24);
  const rowHeight = side ? side + 2 * leading + 38 : columns >= 7 ? 33 : 2 * leading + 12;
  const start = tier ? EDGE + 163 : EDGE;
  const cell = (width - EDGE - start) / columns;
  const blocks = board.groups.map(group => {
    const rows = Math.ceil(group.length / columns);
    return {group, height:rows ? rows * rowHeight + 34 : 86};
  });
  return {columns, side, fontSize, leading, rowHeight, start, cell, blocks};
}

function body(ctx, top, board, games, plan, withCovers) {
  const {columns, side, fontSize, leading, rowHeight, start, cell, blocks} = plan;
  const tier = board.type === "tier";
  const font = "500 " + fontSize + "px " + UI;
  const slots = [];
  const mini = !side && withCovers ? Math.min(rowHeight - 8, 64) : 0;
  const inset = mini ? mini + 8 : 0;
  let y = top;
  blocks.forEach(({group, height}, index) => {
    if (tier) {
      rule(ctx, EDGE, y + 2, 146, TINTS[index], height - 3);
      const center = y + height / 2, showCount = height > 112;
      const style = index === 0 ? "900 54px " + SONG : index === 3 ? "bold 36px " + ROMAN : "900 37px " + SONG;
      text(ctx, TIERS[index], EDGE + 73, center - (showCount ? 17 : 0), style, INKS[index], "center");
      if (showCount) text(ctx, group.length + " 款", EDGE + 73, center + 32, "22px " + UI, INKS[index], "center");
    }
    if (!group.length) text(ctx, tier ? "—" : "暂无桌游", start + 26, y + height / 2, "28px " + UI, SUB);
    group.forEach((id, i) => {
      const game = games.get(id);
      const title = game?.title || game?.name || "BGG #" + id;
      const x = start + i % columns * cell;
      const row = y + 17 + Math.floor(i / columns) * rowHeight;
      const label = lines(ctx, title, font, cell - 28 - inset, columns >= 7 ? 1 : 2, id);
      const src = withCovers && game?.cover;
      if (side) {
        slots.push({id, title, src, x:x + cell / 2, y:row + 13, side});
        label.forEach((str, line) => text(ctx, str, x + cell / 2, row + side + 30 + (line + 0.5) * leading,
          font, INK, "center"));
      } else {
        if (i >= columns) rule(ctx, x + 12, row, cell - 28);
        if (mini) slots.push({id, title, src, x:x + 12 + mini / 2, y:row + (rowHeight - mini) / 2,
          side:mini, small:true});
        label.forEach((str, line) => text(ctx, str, x + 12 + inset, row + rowHeight / 2 +
          (line - (label.length - 1) / 2) * leading, font));
      }
    });
    y += height;
    rule(ctx, EDGE, y, ctx.canvas.width - 2 * EDGE, index + 1 === blocks.length ? INK : LINE, 2);
  });
  text(ctx, "Better Board Game Search", ctx.canvas.width / 2, y + 51, "italic 33px " + ROMAN, SUB, "center");
  return slots;
}

export async function render(board, games, url, options) {
  options.signal?.throwIfAborted();
  const qr = makeQR(url);
  const ids = board.groups.flat();
  const canvas = document.createElement("canvas");
  canvas.width = qr.size > 145 || ids.length > 450 ? 1800 : 1200;
  const plan = layout(board, ids.length, canvas.width);
  const ctx = canvas.getContext("2d", {alpha:false});
  if (!ctx) throw new Error(IMAGE_ERROR);
  const top = header(ctx, board, ids.length, qr, true);
  const height = top + plan.blocks.reduce((sum, block) => sum + block.height, 0) + 105;
  if (canvas.width * height > 16_000_000) throw new Error(IMAGE_ERROR);
  try {
    canvas.height = height;
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, canvas.width, height);
    header(ctx, board, ids.length, qr);
    const withCovers = options.covers !== false && ids.some(id => games.get(id)?.cover);
    const slots = body(ctx, top, board, games, plan, withCovers);
    const loaded = await thumbnails(ctx, slots, options);
    options.signal?.throwIfAborted();
    for (const slot of slots) if (!slot.drawn) art(ctx, null, slot);
    options.onCovers?.({loaded, total:ids.length, failed:slots.filter(slot => slot.src && !slot.drawn).length});
    const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new Error(IMAGE_ERROR);
    return blob;
  } finally {
    canvas.width = canvas.height = 0;
  }
}
