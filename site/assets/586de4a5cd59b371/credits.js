import {creditAliasIndex, creditKey, creditRoles, creditWord, parseCreditQuery, publisherGroupById, publisherGroups} from "./query.js";

const roles = creditRoles.map(([key]) => key);
const invalid = () => { throw new Error("署名索引与目录不符"); };

export class Credits {
  constructor(columns, meta, {front, partial = false} = {}) {
    // Old catalogs omit first-publisher estimates, and sometimes all publishers.
    const count = meta.credits?.publisher == null ? 2 : meta.credits.first == null ? 3 : 4;
    this.roles = roles.slice(0,count);
    for (const role of roles.slice(count))
      if (columns?.[role] || front?.[role] || meta.credits?.[role] != null) invalid();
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
      return {id, name, key:creditKey(name), designer:0, artist:0, publisher:0, first:0};
    });
    // Store just the one-based position on disk and in detail packs. Reuse
    // single-publisher rows for the ordinary credit matching path.
    if (this.roles.includes("first")) {
      this.first = columns.first;
      if (!Array.isArray(this.first) || !Array.isArray(columns.publisher)) invalid();
      const first = this.first.map((n,i) => {
        if (n === 0) return null;
        const row = columns.publisher[i];
        if (!Number.isInteger(n) || n < 1 || !Array.isArray(row) || n > row.length) invalid();
        return row.length === 1 ? row : [row[n-1]];
      });
      columns = {...columns,first};
    }
    this.ranked = {};
    this.duplicate = {};
    this.multipleNames = {};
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
      const ids = new Set(), multiple = this.multipleNames[role] = new Set();
      for (const entry of entries) if (entry[role]) {
        if (seen.has(entry.key)) duplicate.add(entry.key);
        if (ids.has(entry.id)) multiple.add(entry.id);
        seen.add(entry.key);
        ids.add(entry.id);
      }
      // A game may credit the same ID under two spellings. Keep both names
      // searchable, but rank and count their shared candidate once per game.
      if (multiple.size) {
        const totals = new Map();
        for (const row of column) if (row) {
          for (const n of row) {
            const {id} = entries[n];
            if (!multiple.has(id)) continue;
            const total = totals.get(id) ?? {count:0};
            if (total.last !== row) total.count++;
            total.last = row;
            totals.set(id,total);
          }
        }
        for (const entry of entries) if (entry[role] && multiple.has(entry.id))
          entry[role] = totals.get(entry.id).count;
      }
    }
  }

  attach(top, tail) {
    for (const role of this.roles) {
      if (top) top[role] = this.columns[role].slice(0,this.top);
      if (tail && !this.partial) tail[role] = this.columns[role].slice(this.top);
    }
  }

  // Both generated packs and worker messages use a name only if the mapping
  // between the name and ID is one-to-one within this role.
  needsId(role,{key,id}) {
    return this.duplicate[role].has(key) || this.multipleNames[role].has(id);
  }

  detail(index) {
    const rows = this.roles.slice(0,3).map(role => this.columns[role][index]?.map(n => {
      const {id,name} = this.entries[n];
      if (this.needsId(role,this.entries[n])) return [name,id];
      return [name,null,id];
    }) ?? null);
    if (this.first?.[index]) rows.push(this.first[index]);
    return rows;
  }

  // Build the grouped suggestion list lazily. Count once per game, even if
  // several of the group's publisher IDs occur on the same row.
  order(role, literal = false) {
    const grouped = !literal && (role === "publisher" || role === "first");
    const key = grouped ? role+"Groups" : role;
    if (this.ranked[key]) return this.ranked[key];
    let entries = this.entries.filter(e => e[role]);
    if (grouped) {
      const groups = new Map();
      entries = entries.filter(entry => {
        const group = publisherGroupById.get(entry.id);
        if (!group) return true;
        if (!groups.has(group.id)) groups.set(group.id,
          {id:group.id,name:group.name,key:creditKey(group.id),[role]:0});
        return false;
      });
      if (groups.size) {
        const byIndex = this.entries.map(e => groups.get(publisherGroupById.get(e.id)?.id));
        for (const [i,row] of this.columns[role].entries()) if (row) {
          for (const n of row) {
            const group = byIndex[n];
            if (group && group.last !== i) { group[role]++; group.last = i; }
          }
        }
        entries.push(...groups.values());
      }
    }
    return this.ranked[key] = entries.sort((a,b) => b[role] - a[role]);
  }

  suggest(role, raw) {
    if (!this.roles.includes(role)) return [];
    const needle = creditKey(raw.replace(/^"|"$/g,"").replaceAll('""','"'));
    const number = /^#\d+$/.test(needle) ? +needle.slice(1) : null;
    const literal = number != null || raw.startsWith('"');
    const aliases = creditAliasIndex[role];
    const matches = new Map();
    if (needle) for (const [key,{id,alias}] of aliases) {
      if (key.startsWith(needle) && (!matches.has(id) || key === needle)) matches.set(id,alias);
    }
    const exact = [], starts = [], rest = [];
    // Bound messages and rendered rows even for a bare d: with 10k+ names.
    const limit = 48;
    for (const entry of this.order(role,literal)) {
      const {key,id} = entry;
      if (key === needle || id === number || matches.has(id)) exact.push(entry);
      else if (starts.length < limit && (key.startsWith(needle) || key.includes(" " + needle))) starts.push(entry);
      else if (rest.length < limit && key.includes(needle)) rest.push(entry);
      if (!needle && starts.length === limit) break;
    }
    const choices = new Map();
    for (const entry of exact.concat(starts,rest)) {
      const other = choices.get(entry.id);
      // Prefer a distinguishing name over a shared one, e.g. Morgan (I).
      if (!other || (this.duplicate[role].has(other.key) && !this.duplicate[role].has(entry.key)))
        choices.set(entry.id,entry);
    }
    return [...choices.values()].slice(0,limit).map(entry => {
      const {id,name,[role]:count} = entry;
      if (publisherGroups.has(id)) return {name, count, identity:id, alias:id, token:id};
      const disambiguate = this.needsId(role,entry) ||
        (number === id && (role === "publisher" || role === "first") && publisherGroupById.has(id));
      return {name, count, identity:id, ...(matches.has(id) ? {alias:matches.get(id)} : {}), id:disambiguate ? id : null, token:creditWord(name, disambiguate ? id : null)};
    });
  }

  phrasesFor(role) {
    this.phrases ??= {};
    return this.phrases[role] ??= new Set(this.order(role,true).map(e => e.key));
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
    if (!this.roles.includes(role))
      throw new Error(role === "first" ? "这份索引暂未收录首发推测。" : "这份索引暂未收录出版社。");
    if (!needle) throw new Error("请输入姓名");
    const checkName = !this.partial && id == null;
    const group = publisherGroups.get(id);
    let unique;
    for (let j = 0; j < this.entries.length; j++) {
      const entry = this.entries[j];
      const hit = group ? group.ids.has(entry.id) : id != null ? entry.id === id
        : exact ? entry.key === needle : entry.key.includes(needle);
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
