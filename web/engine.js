import {compile, dictionary, fold} from "./query.js";
import {Masks, position} from "./masks.js";

export const pageSize = 24;

// Keep the catalog columnar. Only the current page travels to the UI as objects.
export function prepare(data) {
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

export function project(data, i, query = {}) {
  const row = {};
  for (const key of ["id", "name", "display", "year", "rank", "average", "geek", "votes", "stone",
    "expansion", "minPlayers", "maxPlayers", "minTime", "time", "weight", "weightVotes",
    "recommended", "best", "category", "mechanic"]) {
    row[key] = data[key]?.[i];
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
    this.top = prepare(top);
    this.meta = meta;
    this.waitingForBoxes = !!meta.separateBoxes;
    if (this.waitingForBoxes && meta.boxes > meta.restBoxes) this.top.box = null;
    this.missing = new Set(meta.missingDetails);
    this.dictionary = dictionary(terms);
    this.orders = new Map();
  }

  complete(rest) {
    this.rest = prepare(rest);
    if (this.meta.separateBoxes && this.meta.restBoxes) this.rest.box = this.restBoxes ?? null;
    this.masks = new Masks(this.rest);
    this.orders.clear();
    this.cache = null;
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
    this.cache = null;
  }

  setPersonal(entries) {
    const personal = new Map(), raw = new Map();
    for (const [id, labels] of entries) for (const label of labels) {
      let ids = raw.get(label);
      if (!ids) {
        const key = fold(label);
        ids = personal.get(key) ?? new Set();
        personal.set(key, ids);
        raw.set(label, ids);
      }
      ids.add(id);
    }
    this.setPersonalIndex(personal);
  }

  setPersonalIndex(personal) {
    this.dictionary.personal = personal;
    this.masks?.clearPersonal();
    this.cache = null;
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
      if (data === this.top) row.pack = Math.floor(i / 500);
      rows.push(row);
    }
    return rows;
  }

  search(text, sort) {
    if (this.cache?.text === text && this.cache.sort === sort) return this.cache;
    const query = compile(text, this.dictionary);
    if (query.matchBox && this.waitingForBoxes) return {waitingForBoxes:true};
    const hits = [];
    const topUnknown = scan(this.top, 0, query.test, hits);
    const topCount = hits.length;
    let randomCount = topCount;
    for (const i of this.missing) if (query.test(this.top, i)) randomCount--;
    let unknown = topUnknown, extra = 0, partial = false;
    // For detail-only queries the rest of the catalog has exactly three possible
    // outcomes, depending solely on expansion status. No need to scan 170k rows.
    if (!query.needsCatalog && (!this.meta.restBoxes || !query.matchBox)) {
      this.meta.restTypes.forEach((count, i) => {
        if (!count) return;
        const result = query.test(types, i);
        if (result) extra += count;
        else if (result == null) unknown += count;
      });
      if (extra && this.rest && (sort !== "rank" || extra !== this.rest.id.length)) {
        this.masks.scan(query.test, this.meta.top, hits);
        extra = 0;
      }
    } else if (this.rest) {
      unknown += this.masks.scan(query.test, this.meta.top, hits);
    } else partial = this.meta.total > this.meta.top;
    if (sort !== "rank") {
      if (extra) partial = true;
      this.order(hits, sort);
    }
    this.cache = {text, sort, hits, count: hits.length + extra, unknown, topCount, topUnknown, randomCount, query, partial};
    return this.cache;
  }

  order(hits, sort) {
    const descending = sort.startsWith("-");
    const key = descending ? sort.slice(1) : sort;
    const top = this.top[key], rest = this.rest?.[key], cut = this.meta.top;
    if (!["rank","average","votes","year","time","weight","geek"].includes(key)) throw new Error("排序字段无效");
    const read = i => i < cut ? top[i] : rest?.[i - cut];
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
      order = Uint32Array.from({length: this.meta.total}, (_, i) => i).sort(compare);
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
    if (result.waitingForBoxes) return {pending:true, waitingForBoxes:true, rows:[]};
    const {hits, count, unknown, topCount, topUnknown, randomCount, query, partial} = result;
    const pages = Math.ceil(count / pageSize);
    const current = Math.max(1, Math.min(pages, page));
    const start = (current - 1) * pageSize;
    const end = Math.min(count, start + pageSize);
    const rows = [];
    const pending = !random && (partial || (!this.rest && end > hits.length));
    if (random && randomCount) {
      // Other sort orders may interleave the two segments. Sample uniformly
      // among eligible hits, without retrying or allocating a second hit list.
      // On a redraw, only omit the previous game if it is still eligible.
      const last = previousId && randomCount > 1 ? this.top.id.indexOf(previousId) : -1;
      const omit = last >= 0 && !this.missing.has(last) && query.test(this.top, last) ? last : -1;
      let skip = Math.floor(Math.random() * (randomCount - (omit >= 0 ? 1 : 0)));
      for (const i of hits) {
        if (i >= this.meta.top || i === omit || this.missing.has(i) || skip-- > 0) continue;
        rows.push({...project(this.top, i, query), pack:Math.floor(i / 500)});
        break;
      }
    }
    for (let n = start; !random && n < end; n++) {
      // With rank order and an unfiltered tail its row number is the offset.
      const i = hits[n] ?? n - hits.length + this.meta.top;
      const inTop = i < this.meta.top;
      const data = inTop ? this.top : this.rest;
      if (!data) break;
      const row = project(data, inTop ? i : i - this.meta.top, query);
      if (inTop) row.pack = Math.floor(i / 500);
      rows.push(row);
    }
    return {count, unknown, topCount, topUnknown, randomCount, pages, page: current, rows, pending, active: [...query.active]};
  }
}
