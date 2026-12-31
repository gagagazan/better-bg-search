import {QrCode} from "./share-qr.js";

const EDGE = 54;
const PAPER = "#faf8f2", INK = "#27231d", SUB = "#695f52", RED = "#a33823", LINE = "#d5cec2", GOLD = "#895c22";
const SONG = '"Songti SC","STSong","Noto Serif CJK SC","SimSun",serif';
const UI = '"Helvetica Neue","PingFang SC","Microsoft YaHei",sans-serif';
const ROMAN = 'Baskerville,"Times New Roman",serif';
const TIERS = ["夯","顶级","人上人","NPC","拉完了","论外"];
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

// Paper behind the outline keeps the symbol legible over light and dark artwork.
const cloudPath = new Path2D("M6 19a5 5 0 0 1-.8-9.94A7 7 0 0 1 18.8 10a4.5 4.5 0 0 1-.3 9Z");
function cloud(ctx, x, y, side) {
  ctx.save();
  ctx.translate(x - side / 2, y - side / 2);
  ctx.scale(side / 24, side / 24);
  ctx.lineJoin = "round";
  ctx.fillStyle = ctx.strokeStyle = PAPER;
  ctx.fill(cloudPath);
  ctx.lineWidth = 4;
  ctx.stroke(cloudPath);
  ctx.strokeStyle = INKS[4];
  ctx.lineWidth = 1.9;
  ctx.stroke(cloudPath);
  ctx.restore();
}

// Prefer wrapping at word boundaries. Very long catalog names keep their ID
// in the last line, so two editions sharing the same prefix remain distinct.
const graphemes = typeof Intl.Segmenter === "function" && new Intl.Segmenter("zh", {granularity:"grapheme"});
function characters(str) {
  return graphemes ? Array.from(graphemes.segment(str), t => t.segment) : [...str];
}
function lines(ctx, title, font, width, limit = Infinity, id) {
  ctx.font = font;
  const fits = str => ctx.measureText(str).width <= width;
  if (fits(title)) return [title];
  const chars = characters(title);
  const rows = [];
  while (chars.length) {
    const row = [];
    while (chars.length && (!row.length || fits(row.join("") + chars[0]))) row.push(chars.shift());
    if (chars.length && rows.length + 1 === limit) {
      const end = fits("… #" + id) ? "… #" + id : "#" + id;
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
    if (space > row.length / 2 && /[a-z0-9]/i.test(chars[0] || "") && /[a-z0-9]/i.test(row[row.length-1]))
      chars.unshift(...row.splice(space + 1));
    rows.push(row.join("").trim());
    while (chars[0] === " ") chars.shift();
  }
  return rows;
}

// Keep the original title intact. Balance two lines at a word boundary
// when possible, without inferring a byline from an existing list name.
function titleLines(ctx, title, font, width) {
  const rows = lines(ctx, title, font, width);
  if (rows.length !== 2) return rows;
  const chars = characters(title);
  let best = Infinity;
  for (let i = 1; i < chars.length; i++) {
    const left = chars.slice(0,i).join("").trim(), right = chars.slice(i).join("").trim();
    if (!left || !right || /[·（(]$/.test(left) || /^[·。，、）)]/.test(right) ||
        /[a-z0-9-]$/i.test(left) && /^[a-z0-9-]/i.test(right)) continue;
    const a = ctx.measureText(left).width, b = ctx.measureText(right).width;
    const cost = Math.abs(a-b) + (/\s/.test(chars[i-1]+chars[i]) ? 0 : width / 5);
    if (Math.max(a,b) <= width && cost < best) {
      best = cost;
      rows[0] = left;
      rows[1] = right;
    }
  }
  return rows;
}

function header(ctx, board, count, credit, measure = false) {
  const right = ctx.canvas.width - EDGE, width = right - EDGE;
  const size = Math.min(82, Math.max(38, Math.floor(2 * width / characters(board.title).length)));
  const font = "900 " + size + "px " + SONG;
  const title = titleLines(ctx, board.title, font, width);
  const leading = Math.round(size * 1.22);
  const byline = credit?.trim();
  const noteFont = "38px " + UI;
  const paragraphs = (board.description || "").split(/\n+/).filter(Boolean);
  ctx.font = noteFont;
  const split = paragraphs.length >= 6 && paragraphs.length <= 12 &&
    paragraphs.every(p => ctx.measureText(p).width <= width / 2 - 20);
  const note = split ? paragraphs : (paragraphs.length > 12 ? [paragraphs.join(" ")] : paragraphs)
    .flatMap(p => lines(ctx, p, noteFont, width));
  const rows = split ? Math.ceil(note.length / 2) : note.length;
  const y = 185 + title.length * leading;
  const noteY = y + (byline ? 62 : 0);
  const metaY = noteY + rows * 56;
  const marks = board.cloudIds || board.reviews;
  const bottom = metaY + (marks ? 65 : 0) + 32;
  if (measure) return bottom;

  text(ctx, "BBGS", EDGE, 75, "bold italic 61px " + ROMAN, RED);
  text(ctx, "更好的桌游检索", 235, 76, "32px " + UI, SUB);
  text(ctx, count + " 款", right, 76, "34px " + UI, SUB, "right");
  rule(ctx, EDGE, 132, width, INK, 4);
  title.forEach((row,i) => text(ctx, row, EDGE, 160 + (i + 0.5) * leading, font));
  if (byline) {
    const style = "500 39px " + UI;
    ctx.font = style;
    const fit = Math.min(39, Math.floor(39 * width / ctx.measureText(byline).width));
    text(ctx, byline, EDGE, y + 10, "500 " + fit + "px " + UI, RED);
  }
  note.forEach((row,i) => text(ctx, row, EDGE + (i >= rows ? width / 2 + 20 : 0),
    noteY + 25 + (i % rows) * 56, noteFont, SUB));
  if (board.cloudIds) {
    cloud(ctx, EDGE + 20, metaY + 30, 39);
    text(ctx, "云评", EDGE + 51, metaY + 30, "34px " + UI, SUB);
  }
  if (board.reviews)
    text(ctx, "★ 作者评分", EDGE + (board.cloudIds ? 165 : 0), metaY + 30, "34px " + UI, GOLD);
  rule(ctx, EDGE, bottom, width, LINE, 2);
  return bottom;
}

function footer(ctx, board, plan, qr, end) {
  const width = ctx.canvas.width;
  const scale = !qr ? 0 : Math.max(4, Math.round(274 / (qr.size + 8)));
  const side = qr ? (qr.size + 8) * scale : 0;
  const inline = qr && plan.grid && plan.columns === 3 && board.groups[0].length % 3 === 1 &&
    side <= Math.min(330, plan.rowHeight - 50);
  const height = !qr ? 105 : inline ? 54 : side + 100;
  function draw() {
    if (!inline) rule(ctx, EDGE, end, width - 2 * EDGE, INK, 2);
    if (!qr) {
      text(ctx, "Better Board Game Search", width / 2, end + 51, "italic 33px " + ROMAN, SUB, "center");
      return;
    }
    const center = Math.round(end + (inline ? -plan.rowHeight / 2 - 17 : height / 2));
    const x = EDGE + (inline ? plan.cell + 35 : 0);
    const label = board.type === "tier" ? "扫码查看夯拉榜" : "扫码查看桌游清单";
    text(ctx, label, x, center - 35, "900 45px " + SONG, RED);
    text(ctx, "Better Board Game Search", x, center + 33, "italic 32px " + ROMAN, SUB);
    drawQR(ctx, qr, width - EDGE - side, Math.round(center - side / 2), scale);
  }
  return {height, inline, draw};
}

function art(ctx, image, {id, title, x, y, side, mark}) {
  const size = 41;
  if (image) {
    const scale = side / Math.max(image.width, image.height);
    const w = Math.round(image.width * scale), h = Math.round(image.height * scale);
    const left = Math.round(x - w / 2);
    const top = y + side - h;
    ctx.drawImage(image, left, top, w, h);
    // Anchor the mark to the actual box, including short landscape covers.
    if (mark) cloud(ctx, left + Math.min(w / 2, size * 0.25), top + Math.min(h / 2, size * 0.28), size);
    return;
  }
  const i = id % INKS.length;
  const w = Math.round(side * 0.82);
  rule(ctx, x - w / 2, y, w, TINTS[i], side);
  const first = title.match(/[\p{L}\p{N}]/u)?.[0].toUpperCase() || "·";
  rule(ctx, x - w / 2 + 7, y, 2, INKS[i], side);
  text(ctx, first, x + 3, y + side * 0.43, "900 " + Math.round(side * 0.44) + "px " + SONG, INKS[i], "center");
  text(ctx, "#" + id, x + 3, y + side * 0.82, "italic 19px " + ROMAN, INKS[i], "center");
  if (mark) cloud(ctx, x - side * 0.4, y + size * 0.28, size);
}

function layout(ctx, board, games, count, width) {
  const tier = board.type === "tier";
  // A long description can require the wide QR layout even for short lists.
  const grid = !tier && width === 1200;
  const columns = grid ? Math.min(3, Math.max(1,count)) : width > 1200 ? 7 : 4;
  const side = tier ? 152 : grid ? 241 : 190;
  const fontSize = tier ? 27 : grid ? 40 : 30;
  const leading = Math.round(fontSize * 1.24);
  // The grid rule occupies 2px. Leave 40px clear above the next cover.
  const coverTop = grid ? 42 : 30;
  const rowHeight = coverTop + side + (board.reviews ? 3 : 2) * leading + 8;
  const start = tier ? EDGE + 163 : EDGE;
  const cell = (width - EDGE - start) / columns;
  const font = (grid ? "600 " : "500 ") + fontSize + "px " + UI;
  const blocks = board.groups.map(group => {
    const rows = Math.ceil(group.length / columns);
    const offsets = [];
    let offset = 0;
    const tiles = group.map(id => {
      const game = games.get(id);
      const title = game?.title || game?.name || "BGG #" + id;
      const label = lines(ctx, title, font, cell - (grid ? 14 : 28), 2, id);
      return {id, title, label, cover:game?.cover};
    });
    for (let row = 0; row < rows; row++) {
      offsets.push(offset);
      offset += rowHeight;
      // The last row already has bottom padding. Reserve it before inner
      // rules too when a second line or a score uses the spare label space.
      if (grid && row + 1 < rows && tiles.slice(row * columns, (row + 1) * columns)
        .some(({id,label}) => board.reviews ? board.reviews[id]?.rating !== undefined : label.length > 1))
        offset += 34;
    }
    return {tiles, offsets, height:rows ? offset + 34 : 86};
  });
  return {grid, columns, side, font, leading, coverTop, rowHeight, start, cell, blocks};
}

function tierHeading(ctx, board, index, y, height, count) {
  const custom = board.labels?.[index], name = custom || TIERS[index];
  const roman = !custom && index === 3;
  const showCount = height > 112;
  const base = custom ? 34 : index === 0 ? 54 : roman ? 36 : 37;
  const style = size => roman ? "bold " + size + "px " + ROMAN : "900 " + size + "px " + SONG;
  ctx.font = style(base);
  const width = s => ctx.measureText(s).width;
  let label = [name];
  // Keep short labels together. For longer names balance two lines, favoring
  // spaces, then fit the widest line even in an empty tier.
  if (width(name) > 150) {
    const chars = characters(name);
    let best = Infinity;
    for (let i = 1; i < chars.length; i++) {
      const left = chars.slice(0, i).join("").trimEnd(), right = chars.slice(i).join("").trimStart();
      const score = Math.max(width(left), width(right)) + (/\s/.test(chars[i - 1]) ? 0 : 24);
      if (score < best) {
        best = score;
        label = [left, right];
      }
    }
  }
  const size = Math.floor(Math.min(base, base * 126 / Math.max(...label.map(width)),
    (height - (showCount ? 54 : 16)) / (1.14 * label.length)));
  const font = style(size), leading = Math.round(size * 1.14);
  const center = y + height / 2 - (showCount ? 17 : 0);
  label.forEach((row, i) => text(ctx, row, EDGE + 73, center + (i - (label.length - 1) / 2) * leading,
    font, INKS[index], "center"));
  if (showCount) text(ctx, count + " 款", EDGE + 73, center + label.length * leading / 2 + 23,
    "22px " + UI, INKS[index], "center");
}

function body(ctx, top, board, plan, withCovers, inlineQR) {
  const {columns, side, font, leading, start, cell, blocks} = plan;
  const tier = board.type === "tier";
  const scoreFont = "600 30px " + UI;
  const slots = [];
  const marked = new Set(board.cloudIds);
  let y = top;
  blocks.forEach(({tiles, offsets, height}, index) => {
    if (tier) {
      rule(ctx, EDGE, y + 2, 146, TINTS[index], height - 3);
      tierHeading(ctx, board, index, y, height, tiles.length);
    }
    if (!tiles.length) text(ctx, tier ? "—" : "暂无桌游", start + 26, y + height / 2, "28px " + UI, SUB);
    const last = tiles.length % columns;
    tiles.forEach(({id, title, label, cover}, i) => {
      const offset = offsets[Math.floor(i / columns)];
      const centerRow = plan.grid && !inlineQR && i >= tiles.length - last;
      const x = start + (i % columns + (centerRow ? (columns - last) / 2 : 0)) * cell;
      if (plan.grid && i >= columns && i % columns === 0)
        rule(ctx, EDGE, y + offset, ctx.canvas.width - 2 * EDGE, LINE, 2);
      const coverY = y + offset + plan.coverTop;
      const mark = marked.has(id);
      const rating = board.reviews?.[id]?.rating;
      const score = rating === undefined ? "" : "★ " + rating;
      const src = withCovers && cover;
      slots.push({id, title, src, x:x + cell / 2, y:coverY, side, mark});
      // Keep scores on one baseline even when a neighboring title wraps.
      const firstLine = coverY + side + 17 + leading * 0.5;
      const labelY = firstLine + (board.reviews && label.length === 1 ? leading / 2 : 0);
      label.forEach((str, line) => text(ctx, str, x + cell / 2, labelY + line * leading,
        font, INK, "center"));
      if (score) text(ctx, score, x + cell / 2, firstLine + 2 * leading, scoreFont, GOLD, "center");
    });
    y += height;
    if (index + 1 < blocks.length) rule(ctx, EDGE, y, ctx.canvas.width - 2 * EDGE, LINE, 2);
  });

  return slots;
}

export async function render(board, games, url, options) {
  options.signal?.throwIfAborted();
  const qr = options.includeQR === false ? null : makeQR(url);
  const ids = board.groups.flat();
  const canvas = document.createElement("canvas");
  canvas.width = qr?.size > 145 ? 1800 : 1200;
  const ctx = canvas.getContext("2d", {alpha:false});
  if (!ctx) throw new Error(IMAGE_ERROR);
  const plan = layout(ctx, board, games, ids.length, canvas.width);
  // Vision misses dense codes at the bottom of very tall posters.
  const dense = qr && canvas.width > 1200;
  const band = dense ? (qr.size + 8) * 8 + 120 : 0;
  const top = header(ctx, board, ids.length, options.credit, true) + band;
  const end = top + plan.blocks.reduce((sum, block) => sum + block.height, 0);
  const bottom = footer(ctx, board, plan, dense ? null : qr, end);
  const height = end + bottom.height;
  if (canvas.width * height > 16_000_000) throw new Error(IMAGE_ERROR);
  try {
    canvas.height = height;
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, canvas.width, height);
    header(ctx, board, ids.length, options.credit);
    if (dense) {
      const side = band - 120;
      // Align to four modules: fractional downsampling in Vision otherwise
      // loses the finder patterns on the 900+ game QR fixtures.
      const qrY = Math.ceil((top - band) / 32) * 32;
      drawQR(ctx, qr, (canvas.width - side) / 2, qrY, 8);
      const label = board.type === "tier" ? "扫码查看夯拉榜" : "扫码查看桌游清单";
      text(ctx, label, canvas.width / 2, top - 53, "36px " + UI, RED, "center");
    }
    bottom.draw();
    const withCovers = options.covers !== false && ids.some(id => games.get(id)?.cover);
    const slots = body(ctx, top, board, plan, withCovers, bottom.inline);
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
