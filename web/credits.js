import {creditAliases, creditField, creditRoles, creditWord, filterTerm, fold, listName} from "./query.js";

// Loaded in the worker on the first scoped query. Display text always retains
// BGG's spelling. A plain keyboard can still find Loïc, Łukasz and Jørgen.
function keyOf(name) {
  if (/^[\x20-\x7e]+$/.test(name)) return name.toLowerCase().trim().replace(/ +/g," ");
  // Only fold Latin accents. For example, が and か are different syllables.
  return fold(name).normalize("NFD").replace(/(\p{Script=Latin})\p{M}+/gu,"$1").normalize("NFC").replace(/[’‘]/g,"'")
    .replace(/ß/g,"ss").replace(/ø/g,"o").replace(/ł/g,"l").trim().replace(/\s+/g," ");
}

const roles = creditRoles.map(([key]) => key);
const invalid = () => { throw new Error("署名索引与目录不符"); };

export class Credits {
  constructor(columns, meta, {front, partial = false} = {}) {
    // A large index puts the top games and their names in a smaller part.
    // Person numbers in both files refer to the concatenated dictionary.
    this.aliases = Object.fromEntries(roles.map(role => [role,new Map()]));
    // Older releases have only the two personal credit columns.
    this.roles = meta.credits?.publisher == null ? roles.slice(0,2) : roles;
    if (this.roles.length < 3 && (columns?.publisher || front?.publisher)) invalid();
    for (const [role,id,,aliases] of creditAliases)
      for (const alias of aliases) this.aliases[role].set(keyOf(alias),{id,alias});
    this.partial = partial;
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
      return {id, name, key:keyOf(name), designer:0, artist:0, publisher:0};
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

  // Detail views can use a small shard without pulling the search dictionary.
  // A homonym needs the BGG person ID to make a click unambiguous.
  detail(index, includeIds = false) {
    return this.roles.map(role => this.columns[role][index]?.map(n => {
      const {id,name,key} = this.entries[n];
      if (this.duplicate[role].has(key)) return [name,id];
      return includeIds ? [name,null,id] : name;
    }) ?? null);
  }

  order(role) {
    return this.ranked[role] ??= this.entries.filter(e => e[role]).sort((a,b) => b[role] - a[role]);
  }

  suggest(role, raw) {
    if (!this.roles.includes(role)) return [];
    const needle = keyOf(raw.replace(/^"|"$/g,"").replaceAll('""','"'));
    const number = /^#\d+$/.test(needle) ? +needle.slice(1) : null;
    const aliases = this.aliases[role];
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
      return {name, count, ...(matches.has(id) ? {alias:matches.get(id)} : {}), id:disambiguate ? id : null, token:creditWord(name, disambiguate ? id : null)};
    });
  }

  // A complete, known multi-word name can also be pasted without quotes.
  // Stop before other fields and never consume arbitrary free text.
  joinNames(tokens) {
    for (let i = 0; i + 1 < tokens.length; i++) {
      const match = tokens[i].match(/^([^:!=<>]+)(?:!=|==|:|=)([^"#].*)$/);
      const role = match && creditField(match[1]);
      if (!role || !/^[\p{L}]/u.test(tokens[i+1])) continue;
      // Explicit aliases followed by a filter have the same boundary in both batches.
      if (this.aliases[role].has(keyOf(match[2])) && filterTerm(tokens[i+1]) !== tokens[i+1]) continue;
      // A longer unquoted name may only appear in the second part. Do not
      // temporarily treat its last word as a game-title condition.
      if (this.partial && !/[:()|!=<>"]/.test(tokens[i+1])) return false;
      this.phrases ??= {};
      const names = this.phrases[role] ??= new Set(this.order(role).map(e => e.key));
      for (const alias of this.aliases[role].keys()) this.phrases[role].add(alias);
      let name = match[2], end = i;
      for (let j = i + 1; j < tokens.length && !/[:()|!=<>"]/.test(tokens[j]); j++) {
        name += " " + tokens[j];
        if (names.has(keyOf(name))) end = j;
      }
      if (end > i) tokens.splice(i,end-i+1,tokens.slice(i,end+1).join(" "));
    }
    return true;
  }

  predicate(role, raw, exclude) {
    if (!this.roles.includes(role)) throw new Error("这份索引暂未收录出版社。");
    const exact = raw.startsWith('"') && raw.endsWith('"');
    const id = exact ? null : /^#\d+$/.test(raw) ? +raw.slice(1) : this.aliases[role].get(keyOf(raw))?.id;
    const needle = keyOf(listName(raw));
    if (!needle) throw new Error("请输入姓名");
    // Fold once per person, not once per game. Zero credits are unknown,
    // including when the user explicitly excludes a name.
    const matches = new Uint8Array(this.entries.length);
    for (let j = 0; j < matches.length; j++) {
      const entry = this.entries[j];
      matches[j] = id != null ? entry.id === id : exact ? entry.key === needle : entry.key.includes(needle);
    }
    return (data,i) => {
      const row = data[role]?.[i];
      if (!row) return null;
      for (const index of row) if (matches[index]) return !exclude;
      return exclude;
    };
  }
}
