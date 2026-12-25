import {creditAliasIndex, creditKey, creditRoles, creditWord, parseCreditQuery} from "./query.js";

const roles = creditRoles.map(([key]) => key);
const invalid = () => { throw new Error("署名索引与目录不符"); };

export class Credits {
  constructor(columns, meta, {front, partial = false} = {}) {
    // Older releases have only the two personal credit columns.
    this.roles = meta.credits?.publisher == null ? roles.slice(0,2) : roles;
    if (this.roles.length < 3 && (columns?.publisher || front?.publisher)) invalid();
    this.partial = partial;
    // Both batches reference the concatenated dictionary.
    if (front) {
      if (partial || !meta.restDetails || !front.names?.length) invalid();
      const combined = {};
      for (const key of ["names", ...this.roles]) {
        if (!Array.isArray(front[key]) || !Array.isArray(columns?.[key]) ||
            (key !== "names" && front[key].length !== meta.top)) invalid();
        combined[key] = front[key].concat(columns[key]);
      }
      columns = combined;
    }
    const size = meta.top + (partial ? 0 : meta.restDetails || 0);
    if (!meta.credits || !Array.isArray(columns?.names) || !columns.names.length) invalid();
    const entries = this.entries = columns.names.map(pair => {
      if (!Array.isArray(pair) || pair.length !== 2 || !Number.isSafeInteger(pair[0]) || pair[0] < 1
          || typeof pair[1] !== "string" || !pair[1].trim()) invalid();
      const [id, name] = pair;
      return {id, name, key:creditKey(name), designer:0, artist:0, publisher:0};
    });
    this.ranked = {};
    this.duplicate = {};
    this.columns = columns;
    this.top = meta.top;
    const missing = new Set(meta.missingDetails);
    for (const role of this.roles) {
      const column = columns[role];
      if (!Array.isArray(column) || column.length !== size) invalid();
      let count = 0;
      for (let i = 0; i < column.length; i++) {
        const row = column[i];
        if (row === null) continue;
        if (!Array.isArray(row) || !row.length || missing.has(i) ||
            row.length > 1 && new Set(row).size !== row.length) invalid();
        count++;
        for (const index of row) {
          if (!Number.isInteger(index) || !entries[index] ||
              (front && i < meta.top && index >= front.names.length)) invalid();
          entries[index][role]++;
        }
      }
      if (partial ? count > meta.credits[role] : count !== meta.credits[role]) invalid();
      const seen = new Set(), duplicate = this.duplicate[role] = new Set();
      for (const entry of entries) if (entry[role]) {
        if (seen.has(entry.key)) duplicate.add(entry.key);
        seen.add(entry.key);
      }
    }
  }

  attach(top, tail) {
    for (const role of this.roles) {
      if (top) top[role] = this.columns[role].slice(0,this.top);
      if (tail && !this.partial) tail[role] = this.columns[role].slice(this.top);
    }
  }

  // Both generated packs and worker messages carry the identity. The second
  // slot selects a #ID token only for homonyms, keeping unique names readable.
  detail(index) {
    return this.roles.map(role => this.columns[role][index]?.map(n => {
      const {id,name,key} = this.entries[n];
      if (this.duplicate[role].has(key)) return [name,id];
      return [name,null,id];
    }) ?? null);
  }

  order(role) {
    return this.ranked[role] ??= this.entries.filter(e => e[role]).sort((a,b) => b[role] - a[role]);
  }

  suggest(role, raw) {
    if (!this.roles.includes(role)) return [];
    const needle = creditKey(raw.replace(/^"|"$/g,"").replaceAll('""','"'));
    const number = /^#\d+$/.test(needle) ? +needle.slice(1) : null;
    const aliases = creditAliasIndex[role];
    const matches = new Map();
    if (needle) for (const [key,{id,alias}] of aliases) {
      if (key.startsWith(needle) && (!matches.has(id) || key === needle)) matches.set(id,alias);
    }
    const exact = [], starts = [], rest = [];
    // Bound messages and rendered rows even for a bare d: with 10k+ names.
    const limit = 48;
    for (const entry of this.order(role)) {
      const {key,id} = entry;
      if (key === needle || id === number || matches.has(id)) exact.push(entry);
      else if (starts.length < limit && (key.startsWith(needle) || key.includes(" " + needle))) starts.push(entry);
      else if (rest.length < limit && key.includes(needle)) rest.push(entry);
      if (!needle && starts.length === limit) break;
    }
    return exact.concat(starts,rest).slice(0,limit).map(({id,name,key,[role]:count}) => {
      const disambiguate = this.duplicate[role].has(key);
      return {name, count, identity:id, ...(matches.has(id) ? {alias:matches.get(id)} : {}), id:disambiguate ? id : null, token:creditWord(name, disambiguate ? id : null)};
    });
  }

  phrasesFor(role) {
    this.phrases ??= {};
    return this.phrases[role] ??= new Set(this.order(role).map(e => e.key));
  }

  // An unfinished field may prevent compilation. Resolve just the competing
  // spelling against the full dictionary without running a catalog search.
  resolveEdit(query,terms,role,needle) {
    const {resolvedCredits} = parseCreditQuery(query,terms,this);
    // Substring and quoted lookups may resolve differently for the same
    // spelling. Do not collapse homonyms or a broader fuzzy condition.
    const identities = new Map();
    for (const field of resolvedCredits?.fields ?? []) {
      if (field.role !== role || field.id != null || field.needle !== needle) continue;
      if (!identities.has(field.exact)) identities.set(field.exact,this.matchEntries(field));
      field.id = identities.get(field.exact) ?? null;
    }
    return resolvedCredits;
  }

  // Return an identity only for an unambiguous full name. A search also
  // requests the match mask, a detail edit only needs the identity.
  matchEntries({role,id,exact,needle},matches) {
    if (!this.roles.includes(role)) throw new Error("这份索引暂未收录出版社。");
    if (!needle) throw new Error("请输入姓名");
    const checkName = !this.partial && id == null;
    let unique;
    for (let j = 0; j < this.entries.length; j++) {
      const entry = this.entries[j];
      const hit = id != null ? entry.id === id : exact ? entry.key === needle : entry.key.includes(needle);
      if (matches) matches[j] = hit;
      if (checkName && hit && entry[role])
        unique = unique === undefined && entry.key === needle ? entry.id : null;
    }
    return unique;
  }

  predicate(field) {
    const {role,exclude} = field;
    const matches = new Uint8Array(this.entries.length);
    const unique = this.matchEntries(field,matches);
    if (unique) field.id = unique;
    // Zero credits are unknown even when explicitly excluding a name.
    return (data,i) => {
      const row = data[role]?.[i];
      if (!row) return null;
      for (const index of row) if (matches[index]) return !exclude;
      return exclude;
    };
  }
}
