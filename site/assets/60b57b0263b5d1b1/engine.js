import {compile, dictionary, fold} from "./query.js";
import {Masks, position} from "./masks.js";

export const pageSize = 24;
const fields = ["minPlayers", "maxPlayers", "minTime", "time", "weight", "weightVotes",
  "recommended", "best", "category", "mechanic"];

export const pollColumns = ["age","rage","ld","fewVotes"];

export const dictionaryColumns = ["minTime","time","recommended","best","category","mechanic"];

// Only split tails use the compact wire format. Older snapshots already
// contain ordinary columns and may map details to a sparse set of games.
export function unpackDetails(extra, count) {
  const invalid = () => { throw new Error("补充详情编码与目录不符"); };
  const out = {...extra};
  if (typeof extra.rows === "number") {
    if (extra.rows !== count) invalid();
    out.rows = new Array(count);
    for (let i = 0; i < count; i++) out.rows[i] = i;
  }
  if (!Array.isArray(out.rows) || out.rows.length > count) invalid();
  for (const key of dictionaryColumns) {
    const column = extra[key];
    if (Array.isArray(column)) continue;
    const {dict,items} = column ?? {};
    if (!Array.isArray(dict) || !Array.isArray(items) || items.length !== out.rows.length ||
        dict.length > items.length) invalid();
    const time = key === "time" || key === "minTime";
    const range = key === "recommended" || key === "best";
    for (const value of dict) {
      if (value === null) continue;
      if (time ? !Number.isFinite(value) : !Array.isArray(value) ||
          (range && value.length % 2) ||
          value.some((n,i) => !Number.isInteger(n) && !(range && i % 2 && n === null))) invalid();
    }
    // Matching treats lists as read-only, so identical combinations can share one array.
    out[key] = items.map(i => {
      if (!Number.isInteger(i) || i < 0 || i >= dict.length) invalid();
      return dict[i];
    });
  }
  return out;
}

// Keep the catalog columnar. Only a page or a single shelf travels to the UI.
export function prepare(data, languages) {
  if (data.extra) data.extra = unpackDetails(data.extra,data.id.length);
  const detail = data.extra || data;
  const editions = data.editionRows ? data : detail;
  if (languages && (data.time || data.extra || data.editionRows)) {
    const {editionRows:rows, editionGroups:patterns} = editions;
    const packed = editions === data.extra;
    const invalid = () => { throw new Error("版本语言索引与详情不符"); };
    if (!Array.isArray(rows) || rows.length !== (packed ? editions.rows : data.id).length ||
        !Array.isArray(patterns) || patterns[0]?.length !== 0 ||
        rows.some(i=>!Number.isInteger(i) || i < 0 || i >= patterns.length)) invalid();
    // Keep the original numeric groups for matching. Translate just the visible page.
    data.editionLabels = languages;
    data.editionGroups = patterns;
    // Older sparse snapshots stored languages in gameplay order. Full snapshots
    // already use catalog order, so reuse their column without copying.
    if (packed && rows.length !== data.id.length) {
      data.editionRows = new Uint32Array(data.id.length);
      editions.rows.forEach((i,j) => { data.editionRows[i] = rows[j]; });
    } else data.editionRows = rows;
    // Other languages retain the catalog coverage order encoded by the exporter.
    const first = ["中文","英语","日语","韩语"];
    data.editionOrder = languages.map((label,i) => {
      const at = first.indexOf(label);
      return at < 0 ? first.length + i : at;
    });
    for (const pattern of patterns) for (const group of pattern) {
      if (!Array.isArray(group) || !group.length || new Set(group).size !== group.length) invalid();
      for (const i of group) if (!Number.isInteger(i) || !languages[i]) invalid();
    }
  }
  if (pollColumns.some(key => detail[key] != null)) {
    for (const key of pollColumns) {
      if (typeof detail[key] === "string") {
        const bytes = atob(detail[key]);
        detail[key] = Array.from(bytes, c => c.charCodeAt(0) === 255 ? null : c.charCodeAt(0));
      }
      if (!Array.isArray(detail[key]) || detail[key].length !== (data.extra?.rows || data.id).length)
        throw new Error("年龄或语言列长度不符");
    }
  }
  if (data.extra) {
    const {rows} = data.extra;
    if (fields.some(key => data.extra[key]?.length !== rows.length))
      throw new Error("补充详情列长度不符");
    const slot = rows.length > 65535 ? new Uint32Array(data.id.length) : new Uint16Array(data.id.length);
    const counts = [0, 0, 0];
    for (let j = 0; j < rows.length; j++) {
      const i = rows[j];
      if (!Number.isInteger(i) || i < 0 || i >= data.id.length || (j && rows[j-1] >= i))
        throw new Error("补充详情与目录不符");
      counts[data.expansion[i] ?? 2]++;
      slot[i] = j + 1;
    }
    data.slot = slot;
    data.detailTypes = counts;
  }
  const lower = data.name.map(name => /[^\x00-\x7f]/.test(name) ? fold(name) : name.toLowerCase());
  const search = lower.slice();
  for (const [i, title] of Object.entries(data.display ?? {})) {
    search[i] += "\n" + fold(title);
  }
  for (const [i, aliases] of Object.entries(data.alias)) {
    search[i] += "\n" + fold(aliases.join("\n"));
  }
  return Object.assign(data, {lower, search});
}

// Combine two consecutive row slices of one top table. Shared dictionaries
// come from the first slice; sparse row maps shift by the first slice's length.
export function mergeTop(head, tail) {
  const out = {}, offset = head.id.length;
  for (const key of new Set([...Object.keys(head), ...Object.keys(tail)])) {
    if (key === "missing") continue;
    const a = head[key], b = tail[key];
    if (key === "editionGroups" || key === "editionLabels" || key === "editionOrder") {
      if (key === "editionGroups" && a && b && a !== b &&
          JSON.stringify(a) !== JSON.stringify(b)) throw new Error("版本语言字典不一致");
      out[key] = a ?? b;
    } else if (Array.isArray(a) || Array.isArray(b)) {
      out[key] = (a ?? []).concat(b ?? []);
    } else if ((a && typeof a === "object") || (b && typeof b === "object")) {
      const merged = {};
      if (a) for (const k of Object.keys(a)) merged[k] = a[k];
      if (b) for (const k of Object.keys(b)) merged[+k + offset] = b[k];
      out[key] = merged;
    } else out[key] = a !== undefined ? a : b;
  }
  return out;
}

export function project(data, i, query = {}) {
  const row = {};
  for (const key of ["id", "name", "display", "year", "rank", "average", "geek", "votes", "stone", "expansion"]) {
    row[key] = data[key]?.[i];
  }
  const detail = data.extra || data, j = data.extra ? data.slot[i] - 1 : i;
  for (const key of fields) row[key] = detail[key]?.[j];
  if (data.editionLabels) {
    const codes = new Set();
    for (const group of data.editionGroups[data.editionRows[i]] ?? [])
      for (const code of group) codes.add(code);
    row.editionLanguages = [...codes].sort((a,b)=>data.editionOrder[a]-data.editionOrder[b])
      .map(code=>data.editionLabels[code]);
  }
  if (detail.age) {
    row.age = detail.age[j];
    row.rage = detail.rage[j];
    row.ld = detail.ld[j];
    const flags = detail.fewVotes[j];
    if (flags & 3) row.fewVotes = flags & 3;
    if (flags & 4) row.hasPlayerVotes = true;
  }
  if (data.box === null) row.waitingForBoxes = true;
  else row.box = query.matchBox?.(data, i) ?? data.box[i]?.[0];
  return row;
}

function scan(data, offset, test, matches) {
  let unknown = 0;
  for (let i = 0; i < data.id.length; i++) {
    const result = test(data, i);
    if (result) matches.push(offset + i);
    else if (result == null) unknown++;
  }
  return unknown;
}

const types = {expansion: [0, 1, null], box: {}};
export class Search {
  constructor(top, meta, terms) {
    this.missing = new Set(meta.missingDetails);
    this.dictionary = dictionary(terms, meta.editionLanguages);
    this.top = prepare({...top, missing:this.missing},this.dictionary.editions);
    this.meta = meta;
    this.topComplete = top.id.length >= meta.top || !meta.topHead || meta.topHead >= meta.top;
    if (!this.topComplete) this.topRaw = top;
    this.restDetailTypes = meta.restDetailTypes ?? [0, meta.restDetails ?? 0, 0];
    this.waitingForBoxes = !!meta.separateBoxes;
    this.loadedBoxes = false;
    if (this.waitingForBoxes && meta.boxes > meta.restBoxes) this.top.box = null;
    this.orders = new Map();
  }

  // Merge the remaining rows of a split top prefix (top-tail) into one top
  // object. Must build a new object so WeakMap position caches cannot go stale.
  extendTop(tail) {
    if (this.topComplete) return;
    const headRaw = this.topRaw;
    if (!tail || !headRaw || tail.id.length !== this.meta.top - headRaw.id.length)
      throw new Error("前段后段索引与目录不符");
    const next = prepare({...mergeTop(headRaw, tail), missing:this.missing}, this.dictionary.editions);
    if (this.loadedBoxes) next.box = this.top.box;
    else if (this.top.box === null) next.box = null;
    this.top = next;
    this.topRaw = null;
    this.topComplete = true;
    this.dictionary.credits?.attach(this.top, this.rest?.extra);
    this.orders.clear();
    this.cache = null;
  }

  complete(rest) {
    const data = prepare(rest,this.dictionary.editions);
    if ((rest.extra?.rows.length ?? 0) !== (this.meta.restDetails ?? 0) ||
        this.restDetailTypes.some((count,i) => count !== (data.detailTypes?.[i] ?? 0)))
      throw new Error("补充详情条数不符");
    this.rest = data;
    this.dictionary.credits?.attach(null, data.extra);
    if (this.meta.separateBoxes && this.meta.restBoxes) this.rest.box = this.restBoxes ?? null;
    this.masks = new Masks(this.rest);
    this.orders.clear();
    this.cache = null;
  }

  setCredits(credits) {
    this.dictionary.credits = credits;
    credits.attach(this.top, this.rest?.extra);
    this.cache = null;
  }

  creditDetail(id) {
    const credits = this.dictionary.credits;
    const i = position(this.top,id);
    if (i >= 0) return credits.detail(i);
    const slot = this.rest?.slot?.[position(this.rest,id)];
    return slot ? credits.detail(this.meta.top + slot - 1) : null;
  }

  setBoxes(columns) {
    // Decode a single sidecar in the worker, never on the input thread. All
    // three axes in a tuple originate from the same edition, even after dedup.
    const invalid = () => { throw new Error("包装尺寸索引与目录不符"); };
    if (!Array.isArray(columns) || columns.length !== 5 || !columns.every(Array.isArray)) invalid();
    const [counts, ids, lengths, widths, heights] = columns;
    if (counts.length > this.meta.total || columns.slice(2).some(col => col.length !== ids.length)) invalid();
    const top = {}, tail = {};
    let at = 0, games = 0, rest = 0;
    for (let i = 0; i < counts.length; i++) {
      const size = counts[i];
      if (!Number.isSafeInteger(size) || size < 0 || at + size > ids.length) invalid();
      if (!size) continue;
      games++;
      const versions = [];
      for (const end = at + size; at < end; at++) {
        const id = ids[at], l = lengths[at], w = widths[at], h = heights[at];
        if (!Number.isSafeInteger(id) || id < 1 ||
            !Number.isInteger(l) || !Number.isInteger(w) || !Number.isInteger(h) ||
            Math.min(l,w,h) <= 0 || Math.max(l,w,h) > 200000) invalid();
        versions.push([id, l/1000, w/1000, h/1000]);
      }
      if (i < this.meta.top) top[i] = versions;
      else { tail[i - this.meta.top] = versions; rest++; }
    }
    if (at !== ids.length || games !== this.meta.boxes || rest !== this.meta.restBoxes) invalid();
    this.top.box = top;
    this.restBoxes = tail;
    if (this.rest) this.rest.box = tail;
    this.waitingForBoxes = false;
    this.loadedBoxes = true;
    this.cache = null;
  }

  setPersonalIndex(personal) {
    this.dictionary.personal = personal;
    this.masks?.clearPersonal();
    this.cache = null;
  }

  pack(data, i) {
    if (data === this.top) return Math.floor(i / 500);
    if (data.slot?.[i]) return Math.ceil(this.meta.top / 500) + Math.floor((data.slot[i] - 1) / 500);
  }

  // Resolve saved IDs without materializing another copy of the catalog.
  // Editor thumbnails need only titles and pack numbers. Fetch details on tap.
  resolve(ids, details = false) {
    const rows = [];
    for (const id of ids) {
      let i = position(this.top, id);
      const data = i >= 0 ? this.top : this.rest;
      if (!data || (i < 0 && (i = position(data, id)) < 0)) continue;
      const row = details ? project(data, i) : {id, name:data.name[i], display:data.display?.[i]};
      row.pack = this.pack(data, i);
      rows.push(row);
    }
    return rows;
  }

  search(text, sort) {
    if (this.cache?.text === text && this.cache.sort === sort) return this.cache;
    const query = compile(text, this.dictionary);
    if (query.usesPolls && !this.top.age)
      throw new Error("这份索引暂未收录建议年龄和语言依赖度。");
    if (query.usesCredits && (!this.dictionary.credits || query.pendingName)) {
      if (!this.meta.credits) throw new Error("这份索引暂未收录署名资料。");
      return {waitingForCredits:true};
    }
    if (query.matchBox && this.waitingForBoxes) return {waitingForBoxes:true};
    const hits = [];
    const topUnknown = scan(this.top, 0, query.test, hits);
    const topCount = hits.length;
    let randomCount = topCount;
    for (const i of this.missing) if (i < this.top.id.length && query.test(this.top, i)) randomCount--;
    let unknown = topUnknown, extra = 0, partial = false;
    let scanRest = query.needsCatalog || (this.meta.restBoxes && query.matchBox);
    let tailUnknown = 0, eligible = 0;
    // A definite verdict with all detail fields unknown cannot change when
    // filling in those fields. Only wait for types with relevant detail rows.
    if (!scanRest) {
      this.meta.restTypes.forEach((count, i) => {
        if (!count) return;
        const result = query.test(types, i);
        if (result) extra += count;
        else if (result == null) tailUnknown += count;
        if (this.restDetailTypes[i]) {
          if (result == null) scanRest = true;
          else if (result) eligible += this.restDetailTypes[i];
        }
      });
    }
    // Never cache a negative or a missing match from an incomplete name index.
    const partialCredits = query.usesCredits && this.dictionary.credits.partial;
    if (partialCredits) {
      partial = true;
      extra = eligible = 0;
    } else if (this.rest && (scanRest || (extra && (sort !== "rank" || extra !== this.rest.id.length)))) {
      const result = this.masks.scan(query.test, this.meta.top, hits);
      unknown += result.unknown;
      eligible = result.detailed;
      extra = 0;
    } else if (scanRest) {
      partial = this.meta.total > this.meta.top;
      extra = 0;
    } else unknown += tailUnknown;
    // A head-only top slice has not scanned rows between the head and meta.top.
    // Report only matches actually found so far and keep the query pending.
    // restPartial keeps the formula for a complete top so the UI only asks for
    // rest when this query genuinely needs rows beyond top.
    const restPartial = sort !== "rank" && extra ? true : partial;
    if (!this.topComplete) {
      partial = true;
      extra = 0;
    }
    randomCount += eligible;
    if (sort !== "rank") {
      if (extra) partial = true;
      this.order(hits, sort);
    }
    this.cache = {text, sort, hits, count: hits.length + extra, unknown, topCount, topUnknown,
      randomCount, eligible, query, partial, partialCredits, restPartial};
    return this.cache;
  }

  order(hits, sort) {
    const descending = sort.startsWith("-");
    const key = descending ? sort.slice(1) : sort;
    const top = this.top[key], rest = this.rest?.[key], cut = this.meta.top;
    if (!["rank","average","votes","year","time","weight","geek"].includes(key)) throw new Error("排序字段无效");
    const packed = this.rest?.extra?.[key];
    const read = i => {
      if (i < cut) return top[i];
      if (!packed) return rest?.[i - cut];
      const slot = this.rest.slot[i - cut];
      return slot ? packed[slot - 1] : null;
    };
    const compare = (a, b) => {
      const left = read(a), right = read(b);
      if (left == null) return right == null ? a - b : 1;
      if (right == null) return -1;
      return (descending ? right - left : left - right) || a - b;
    };
    if (hits.length < 30000) {
      hits.sort(compare);
      return;
    }
    // Reuse a permutation for popular sorts, including when the filter changes.
    let order = this.orders.get(sort);
    if (!order) {
      // Read each key once so the comparator only indexes a flat Float64Array
      // instead of chasing packed detail slots on every comparison.
      // Values come from allow_nan=False JSON, so NaN unambiguously means null.
      const total = this.meta.total, keys = new Float64Array(total);
      for (let i = 0; i < cut; i++) { const v = top[i]; keys[i] = v == null ? NaN : v; }
      if (packed) {
        const slots = this.rest.slot;
        for (let i = cut; i < total; i++) { const s = slots[i - cut]; const v = s ? packed[s - 1] : null; keys[i] = v == null ? NaN : v; }
      } else {
        for (let i = cut; i < total; i++) { const v = rest?.[i - cut]; keys[i] = v == null ? NaN : v; }
      }
      const compareKeys = (a, b) => {
        const left = keys[a], right = keys[b];
        if (left !== left) return right !== right ? a - b : 1;
        if (right !== right) return -1;
        return (descending ? right - left : left - right) || a - b;
      };
      // Keep unknown values in catalog order at the end. A duration or
      // complexity sort then compares only the small set of measured games.
      order = new Uint32Array(total);
      let known = 0, end = order.length;
      for (let i = order.length - 1; i >= 0; i--) {
        if (keys[i] !== keys[i]) order[--end] = i;
        else order[known++] = i;
      }
      order.subarray(0, known).sort(compareKeys);
      if (this.orders.size >= 3) this.orders.delete(this.orders.keys().next().value);
      this.orders.set(sort, order);
    }
    const present = new Uint8Array(this.meta.total);
    for (const i of hits) present[i] = 1;
    let j = 0;
    for (const i of order) if (present[i]) hits[j++] = i;
  }

  page({q = "", sort = "rank", page = 1, random = false, previousId}) {
    const result = this.search(q,sort);
    if (result.waitingForCredits || (result.partialCredits &&
        (random || page !== 1 || sort !== "rank" || !result.topCount)))
      return {pending:true, waitingForCredits:true, rows:[]};
    if (result.waitingForBoxes) return {pending:true, waitingForBoxes:true, rows:[]};
    const {hits, count, unknown, topCount, topUnknown, randomCount, query, partial} = result;
    const pages = Math.ceil(count / pageSize);
    const current = Math.max(1, Math.min(pages, page));
    const start = (current - 1) * pageSize;
    const end = Math.min(count, start + pageSize);
    const rows = [];
    const needRest = random ? !this.rest && (result.eligible > 0 || result.restPartial)
      : result.restPartial || (!this.rest && end > hits.length);
    const pending = !this.topComplete || needRest;
    if (random && !pending && randomCount) {
      // Sample uniformly among matching rows with details. The previous game
      // is omitted only if it remains eligible after a change of conditions.
      let omit = -1;
      if (previousId && randomCount > 1) {
        const last = position(this.top, previousId);
        if (last >= 0 && !this.missing.has(last) && query.test(this.top, last)) omit = last;
        else if (this.rest?.extra) {
          const other = position(this.rest, previousId);
          if (this.rest.slot[other] && query.test(this.rest, other)) omit = this.meta.top + other;
        }
      }
      let skip = Math.floor(Math.random() * (randomCount - (omit >= 0 ? 1 : 0)));
      // An unfiltered tail in rank order is implicit, not materialized in hits.
      const implicit = count > hits.length ? this.rest?.extra?.rows : null;
      // The shelf cap applies only to the neighbouring boxes. Even a game
      // beyond the first 55 can win, and the previous draw can stay on display.
      const neighbours = Math.min(55, randomCount - 1);
      let winner;
      for (let n = 0; n < hits.length + (implicit?.length ?? 0); n++) {
        const i = hits[n] ?? this.meta.top + implicit[n - hits.length];
        const inTop = i < this.meta.top, j = inTop ? i : i - this.meta.top;
        if (inTop ? this.missing.has(j) : !this.rest.slot?.[j]) continue;
        const data = inTop ? this.top : this.rest;
        if (!winner && i !== omit && skip-- === 0) {
          winner = {...project(data, j, query), pack:this.pack(data, j)};
        } else if (rows.length < neighbours) {
          const {id, name, display, year, box, waitingForBoxes} = project(data, j, query);
          rows.push({id, name, display, year, box, waitingForBoxes});
        }
        if (winner && rows.length === neighbours) break;
      }
      rows.unshift(winner);
    }
    for (let n = start; !random && n < end; n++) {
      // With rank order and an unfiltered tail its row number is the offset.
      const i = hits[n] ?? n - hits.length + this.meta.top;
      const inTop = i < this.meta.top;
      const data = inTop ? this.top : this.rest;
      if (!data) break;
      const j = inTop ? i : i - this.meta.top;
      const row = project(data, j, query);
      row.pack = this.pack(data, j);
      rows.push(row);
    }
    return {count, unknown, topCount, topUnknown, randomCount, pages, page: current, rows, pending, needRest,
      partialCredits:result.partialCredits, resolvedCredits:query.resolvedCredits, active:[...query.active], filterGroups:[...query.filterGroups]};
  }
}
