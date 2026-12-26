import {escape, icon, number, tagButton} from "./render.js";
import {editionLabel, languageLevels, compactSpacing, creditAliases, creditHints, creditKey, creditReference, creditRoles, creditField, filterTerm, fold, creditPart, creditToken, parseCreditQuery, joinTagPhrases, listName, normalizeSyntax, personalField, personalWord, tagField} from "./query.js";

export const orders = new Map([
  ["rank", "BGG 排名"], ["-rank", "排名倒序"], ["-average", "评分从高到低"],
  ["average", "评分从低到高"], ["-votes", "评分数最多"],
  ["-year", "最新出版"], ["year", "最早出版"], ["time", "时长最短"],
  ["-time", "时长最长"], ["weight", "重度最低"], ["-weight", "重度最高"], ["-geek", "贝叶斯评分"],
]);
const groups = {
  players: [["支持人数","人数:",[1,2,3,4,5,6,7,8],"游戏规则"],
    ["推荐人数","推荐人数:",[1,2,3,4,5,6,7,8],"BGG 玩家投票"],
    ["最佳人数","最佳人数:",[1,2,3,4,5,6,7,8],"BGG 玩家投票"]],
  time: [["最长时长 · 分钟","时长<=",[15,30,45,60,90,120,150,180]]],
  weight: [["重度不超过","重度<=",[1.5,2,2.5,3,3.5,4]], ["重度至少","重度>=",[1.5,2,2.5,3,3.5,4]]],
};
const labels = {more:"更多", players:"人数", time:"时长", weight:"重度", mechanic:"机制", category:"类别"};
const shortcuts = [
  ["rp:", "推荐人数 · rp2"], ["bp:", "最佳人数 · bp2"], ["p:", "支持人数 · p2"],
  ["t<=", "最长时长 · 60m"], ["s>=", "评分"], ["w<=", "重度"], ["y>=", "出版年份"],
  ["r<=", "BGG 排名"], ["v>=", "评分人数"], ["g>=", "贝叶斯评分"],
  ["mt>=", "最短时长"], ["o:", "BGG 原名"], ["n:", "名称"], ["id:", "BGG ID"],
];
const inputs = ["人数:", "推荐人数:", "最佳人数:", "最少人数>=", "最多人数<=", "时长<=", "最短时长>=",
  "排名<=", "评分>=", "评分数>=", "重度<=", "年份>=", "年份<=", "长<=", "宽<=", "高<=", "排除扩展", "有集石", "有详情"];

function equivalent(raw) {
  if (/^!(x|exp)$/i.test(raw)) return "!扩展";
  let negative = raw.startsWith("!");
  let word = filterTerm(negative ? raw.slice(1) : raw);
  word = word.replace(/^(语言依赖|厂商年龄|玩家年龄)(:|<=)(\d+)(?:\.0+)?$/,
    (_, field, op, digits) => field + op + Number(digits));
  const edition = word.match(/^(版本语言|单语|多语)(:|!=)(.+)$/);
  if (edition) return (negative !== (edition[2] === "!=") ? "!" : "") + edition[1]+":"+edition[3];
  const mine = word.match(/^(?:@|清单(:|!=))(.+)$/);
  if (mine) return (negative !== (mine[1] === "!=") ? "!@" : "@") + fold(listName(mine[2]));
  const named = word.match(fieldPattern);
  const role = named && creditField(named[1]);
  if (role) {
    const {id,exact,needle} = creditReference(role,named[3]);
    const value = id != null ? "#"+id : exact ? JSON.stringify(needle) : needle;
    return (negative !== (named[2] === "!=") ? "!" : "") + role + ":" + value;
  }
  // The same exclusion can be typed as m!=Name or !m:Name. Keep the scope
  // and switch polarity only for the field's operator, never inside a title.
  const field = word.includes("!=") && word.match(fieldPattern);
  if (field && field[2] === "!=" && (field[1] === "扩展" || tagField(field[1]))) {
    negative = !negative;
    word = field[1] + ":" + field[3];
  }
  if (word === "扩展:1" || word === "扩展:0")
    return negative === (word === "扩展:1") ? "!扩展" : "扩展";
  return (negative ? "!" : "") + word;
}

// Preserve the spelling of unrelated filters, quoted titles and grouped expressions.
function standalone(q, terms) {
  const parts = compactSpacing(normalizeSyntax(q)).match(/(?:[^\s"]+|"[^"]*")+/g) ?? [];
  if (terms) joinTagPhrases(parts, terms);
  let depth = 0;
  return parts.map((raw, i) => {
    const bare = raw.replace(/"[^"]*"/g, "");
    const grouped = depth || /[()|]/.test(bare) || parts[i-1]?.endsWith("|") || parts[i+1]?.startsWith("|");
    for (const c of bare) depth += c === "(" ? 1 : c === ")" ? -1 : 0;
    return {raw, key:grouped ? "" : equivalent(raw)};
  });
}

export function selectedFilters(q, terms) {
  return new Set(standalone(q, terms).map(part => part.key));
}

// Only change the standalone levels represented by the current mode.
// Quoted titles, exclusions and grouped expressions keep their meaning.
export function changeLanguageMode(q, mode, terms) {
  const from = mode === ":" ? "语言依赖<=" : "语言依赖:";
  return standalone(q, terms).map(({key,raw}) =>
    key.startsWith(from) && /^[1-5]$/.test(key.slice(from.length))
      ? "语言依赖"+mode+key.slice(from.length) : raw).join(" ");
}

export function toggleToken(q, word, group = "", force, terms) {
  return toggle(standalone(q, terms), word, group, force);
}

// Only reuse dictionary identities for the expression that produced them.
// Incomplete queries have no worker response, but use the same grammar.
function editableCredits(q,terms,resolved) {
  const source = compactSpacing(normalizeSyntax(q));
  if (resolved?.source === source) return resolved;
  try {
    return parseCreditQuery(q,terms).resolvedCredits ?? {source,fields:[]};
  } catch {
    return {source,fields:[]};
  }
}

function trailingDraft({source,fields}) {
  const last = fields.at(-1);
  return last && !last.raw && !source.slice(last.to).trim() ? last : null;
}

export function unfinishedCredit(q,terms) {
  if (!/[:：=＝]\s*$/.test(q)) return null;
  return trailingDraft(editableCredits(q,terms))?.role ?? null;
}

// A partial parse is enough for a known alias or an isolated ID. A
// possible phrase boundary or unresolved spelling needs the full index.
function sameCredit(field,target,complete) {
  if (field.role !== target.role) return false;
  if (target.exact && field.exact && field.needle === target.needle) return true;
  if (!target.id) return false;
  if (!complete && (field.openEnd || (field.id == null && field.needle === target.needle))) return null;
  return field.id === target.id;
}

// Details toggle a condition. A completion already occupies its chosen
// position, so keep it there and drop only other standalone occurrences.
export function editCredit(q,{word,id,negative,caret,name},terms,resolved) {
  const parsed = editableCredits(q,terms,resolved);
  const {source,fields} = parsed;
  const completing = caret != null;
  const end = completing ? compactSpacing(normalizeSyntax(q.slice(0,caret))).length : 0;
  const chosen = completing && fields.find(field => field.to === end);
  if (completing && (!chosen || chosen.grouped)) return {text:q,caret};
  const draft = !completing && trailingDraft(parsed);
  const signed = (negative ? "!" : "") + word;
  if (draft?.grouped) return {text:source.slice(0,draft.from)+signed+source.slice(draft.to)};

  const {role,raw} = creditToken(word);
  const ref = creditReference(role,raw);
  const needle = name ? creditKey(name) : ref.needle;
  // Older detail packs omit IDs for unique names.
  const identity = id || ref.id || creditAliases.find(([r,,name]) =>
    r === role && ref.exact && ref.needle === creditKey(name))?.[1];
  const target = {role,id:identity,needle,exact:ref.exact};
  const remove = [];
  let selected = false;
  for (const field of fields) {
    if (field === chosen || field.grouped) continue;
    if (field !== draft) {
      const same = sameCredit(field,target,parsed.complete);
      if (same == null) return {resolve:{role,needle}};
      if (!same) continue;
      if (field.negative === negative) selected = true;
    }
    remove.push(field);
  }
  if (completing && !remove.length) return {text:q,caret};
  let text = source, position = end;
  for (const {from,to} of remove.reverse()) {
    const left = text.slice(0,from).trimEnd(), right = text.slice(to).trimStart();
    const next = left + (left && right ? " " : "") + right;
    if (to <= end) position -= text.length-next.length;
    text = next;
  }
  if (completing) return {text,caret:position};
  return {text:[text.trim(),(draft || !selected) && signed].filter(Boolean).join(" ")};
}

function toggle(parts, word, group, force) {
  const key = equivalent(word);
  const opposite = key.startsWith("!") ? key.slice(1) : "!" + key;
  const kept = parts.filter(part => part.key !== key && part.key !== opposite &&
    !(group === "语言依赖" && /^语言依赖(:|<=)[1-5]$/.test(part.key)) &&
    !(group && part.key.startsWith(group) && /^\d+(\.\d+)?$/.test(part.key.slice(group.length))));
  const words = kept.map(part => part.raw);
  if (force ?? !parts.some(part => part.key === key)) words.push(word);
  return words.join(" ");
}

// One immutable dictionary per snapshot. Share its ordering and folded names
// between the search box and both tag menus, not a fresh sort per keystroke.
const dictionaries = new WeakMap();
function tagIndex(terms) {
  if (dictionaries.has(terms)) return dictionaries.get(terms);
  const names = new Set(), shared = new Set();
  for (const {title} of Object.values(terms)) {
    if (names.has(title)) shared.add(title);
    names.add(title);
  }
  const all = Object.entries(terms).map(([id, {title, english, aliases, kind, count}]) => {
    const literal = /[\s:()|!]/.test(title) ? '"' + title + '"' : title;
    // Bare 扩展 is a full-catalog flag. The BGG category needs its own qualifier.
    const qualify = shared.has(title) || literal !== title || title === "扩展";
    const word = qualify ? labels[kind] + ":" + literal : literal;
    const words = [title, english, ...aliases].map(fold);
    return {id, title, english, kind, count, words, literal, word, shared:shared.has(title)};
  }).sort((a,b) => b.count - a.count);
  const index = {all, mechanic:all.filter(t => t.kind === "mechanic"), category:all.filter(t => t.kind === "category"),
    byId:new Map(all.map(t => [t.id, t])), longest:Math.max(0, ...all.map(t => t.english.length))};
  dictionaries.set(terms, index);
  return index;
}

function selectedTag(tag, parts) {
  // Reuse the spelling in a saved filter so clicking the new label can undo it.
  // An unqualified shared name (e.g. 推理) represents both kinds, not just one.
  for (const {key} of parts) {
    if (!key) continue;
    const token = key.replace(/^!/, "");
    const field = token.match(fieldPattern);
    const scope = field && tagField(field[1]);
    if (scope && scope !== "tag" && scope !== tag.kind) continue;
    if ((tag.shared && scope !== tag.kind) || token === "扩展") continue;
    const name = scope ? field[3].replace(/^"(.*)"$/, "$1") : token;
    if (name && tag.words.includes(fold(name))) return token;
  }
  return tag.word;
}

export function tagWord(id, terms, query = "") {
  return selectedTag(tagIndex(terms).byId.get(String(id)), standalone(query, terms));
}

export function toggleTag(query, id, terms, negative = false) {
  const parts = standalone(query, terms);
  const word = selectedTag(tagIndex(terms).byId.get(String(id)), parts);
  return toggle(parts, (negative ? "!" : "") + word);
}

function choices(group, words) {
  return groups[group].map(([label, prefix, values, source]) =>
    `<h3>${label}${source ? ` <small class="players-hint">${source}</small>` : ""}</h3>` +
    '<div class="choices">' + values.map(value => {
      const word = prefix + value;
      return `<button data-word="${escape(word)}" data-group="${escape(prefix)}" aria-pressed="${words.has(word)}">${value}</button>`;
    }).join("") + '</div>').join("");
}

export function tagList(kind, terms, active, needle = "") {
  const options = tagIndex(terms)[kind];
  const html = ranked(options, fold(needle.trim()))
    .map(t => tagButton(Number(t.id), terms, active)).join("");
  return html || (options.length ? "没有匹配的标签" : "正在读取标签…");
}

export function summaries(q, terms, active = []) {
  const parts = standalone(q,terms), result = {};
  function add(kind, raw, label, full = label, bound) {
    (result[kind] ??= []).push({raw,label,full,bound});
  }
  for (const {raw,key} of parts) {
    const edition = key.match(/^(!?)(版本语言|单语|多语):(.+)$/);
    if (edition) {
      add("more",raw,(edition[1] ? "排除" : "") + edition[3] + (edition[2]==="版本语言" ? "版" : " · "+edition[2]));
      continue;
    }
    const extra = key.match(/^(!?)(厂商年龄|玩家年龄|语言依赖)(:|<=|>=|<|>|!=)([0-9]+)$/);
    if (extra && (extra[2] !== "语言依赖" || languageLevels[extra[4]-1])) {
      const [,not,name,op,value] = extra;
      const sign = ({":":"","<=":"≤",">=":"≥","!=":"≠"}[op] ?? op);
      const text = name === "语言依赖"
        ? sign + languageLevels[value-1].split("，")[0]
        : name.slice(0,2) + sign + value + " 岁";
      add("more",raw,(not ? "排除" : "") + text);
      continue;
    }
    const match = key.match(/^(!?)(推荐人数|最佳人数|人数|最短时长|时长|重度)(:|<=|>=|<|>|!=)([\d.]+)$/);
    if (!match) continue;
    const [,not,name,op,value] = match;
    const cmp = not + ({":":"","<=":"≤",">=":"≥","!=":"≠"}[op] ?? op);
    if (name.endsWith("人数")) {
      const short = {人数:"",推荐人数:"荐",最佳人数:"佳"}[name];
      const title = {人数:"支持",推荐人数:"推荐",最佳人数:"最佳"}[name];
      add("players",raw,short+cmp+value+(short?"":"人"),title+" "+cmp+value+(short?"":" 人"));
    } else if (name === "重度") add("weight",raw,"重度"+cmp+value);
    else {
      const min = name === "最短时长";
      const prefix = min ? "最短" : "";
      const bound = !not && op === (min ? ">=" : "<=") ? {min,value} : undefined;
      add("time",raw,prefix+cmp+value+"分",prefix+cmp+value+" 分钟",bound);
    }
  }
  for (const id of active) {
    const tag = tagIndex(terms).byId.get(String(id));
    if (!tag) continue;
    for (const part of parts) {
      const key = part.key.replace(/^!/,"");
      if (!key || selectedTag(tag,[part]) !== key) continue;
      add(tag.kind,part.raw,(part.key.startsWith("!")?"排除":"")+tag.title);
    }
  }
  return result;
}

// Keep lower and upper bounds separate for removal, even when displayed together.
export function filterLabel(kind, items, compact) {
  if (kind === "time" && items.length === 2) {
    const low = items.find(item => item.bound?.min)?.bound;
    const high = items.find(item => item.bound?.min === false)?.bound;
    if (low && high && +low.value <= +high.value)
      return low.value+"–"+high.value+(compact ? "分" : " 分钟");
  }
  if (items.length > 1 && kind !== "players" && kind !== "time") return labels[kind]+" "+items.length;
  return items.map(item => compact ? item.label : item.full).join(compact ? "·" : " · ");
}

export function rangeSuggestions(text) {
  const options = [];
  for (const match of text.matchAll(/"[^"]*(?:"|$)|(?:^|\s)(\d+)[-－–—~～到至](\d+)(人|分钟)(?=\s|$)/g)) {
    const [,lo,hi,unit] = match;
    if (!unit || +lo < 1 || +hi <= +lo) continue;
    const from = match.index + match[0].length - match[0].trim().length;
    const player = unit === "人";
    options.push({range:true,from,to:match.index+match[0].length,value:player ? "p"+lo+" p"+hi : "mt>="+lo+" t<="+hi,
      hint:player ? "支持 "+lo+" 至 "+hi+" 人" : "最短 "+lo+" 分，最长 "+hi+" 分"});
  }
  if (options.length > 1) {
    let value = text;
    for (const option of [...options].reverse()) value = insertSuggestion(value,option).text;
    options.push({range:true,from:0,to:text.length,value,hint:"应用全部区间"});
  }
  return options;
}

// Edit one visible condition. Preserve additional languages, negations and grouped searches.
export function changeEdition(q, previous, mode, value, terms) {
  const parts = standalone(q,terms);
  const old = parts.find(part=>part.key === previous && previous);
  const word = value ? mode + ":" + value : "";
  if (old) old.raw = word;
  else if (word) parts.push({raw:word});
  return parts.map(p=>p.raw).filter(Boolean).join(" ");
}

function editionMenu(selected, names) {
  if (!names?.length) return "";
  const current = [...selected].find(key=>/^(版本语言|单语|多语):/.test(key)) || "";
  const [mode,value] = current.split(":");
  const options = names.map(label=>`<option${label === value ? " selected" : ""}>${escape(label)}</option>`);
  return `<div class="age-pair edition-pair" data-current="${escape(current)}">
    <label>版本语言<select data-edition><option value="">不限</option>${options.join("")}</select></label>
    <label>版本类型<select data-edition-mode${current ? "" : " disabled"}>
      <option value="版本语言">单语或多语</option>
      <option value="单语"${mode==="单语"?" selected":""}>仅单语版</option>
      <option value="多语"${mode==="多语"?" selected":""}>仅多语版</option>
    </select></label></div>`;
}

export function menu(kind, state, terms, active, languages, polls = true) {
  if (kind === "sort") return [...orders].map(([key, label]) =>
    '<button class="option" data-sort="' + key + '" aria-pressed="' + (key === state.sort) + '">' +
    label + (key === state.sort ? icon("check") : "") + '</button>').join("");
  const remove = (summaries(state.q,terms,active)[kind] || []).map(({raw,full}) =>
    '<button class="option" data-remove-condition="'+escape(raw)+'">移除 '+escape(full)+' ×</button>').join("");
  if (kind === "more") {
    const selected = selectedFilters(state.q, terms);
    const editions = editionMenu(selected,languages);
    if (!polls) return '<div class="level-head"><h3>出版版本</h3><button class="close-filter" aria-label="关闭筛选" data-close-filter>'+icon("close")+'</button></div>'+editions;
    const exact = [...selected].some(key => /^语言依赖:[1-5]$/.test(key));
    const modes = [["<=","至多"],[":","仅此档"]].map(([op,label]) =>
      `<button data-mode="${escape(op)}" aria-pressed="${exact === (op === ":")}">${label}</button>`);
    const rows = languageLevels.map((label,i) => {
      const word = "语言依赖" + (exact ? ":" : "<=") + (i+1);
      return `<button data-level="${i+1}" data-word="${escape(word)}" data-group="语言依赖" aria-pressed="${selected.has(word)}">
        <small>${i+1}</small>${label}${icon("check")}</button>`;
    });
    const ages = ["厂商","玩家"].map(source => {
      const prefix = source+"年龄<=";
      const value = [...selected].find(key => key.startsWith(prefix) && /^\d+$/.test(key.slice(prefix.length)))?.slice(prefix.length);
      const values = Array.from({length:21},(_,i) => i+1);
      if (+value > 21) values.push(+value);
      return `<label>${source}建议年龄<select data-age="${escape(prefix)}"><option value="">不限</option>${values.map(n =>
        `<option value="${n}"${n === +value ? " selected" : ""}>≤ ${n} 岁</option>`).join("")}</select></label>`;
    });
    return `<div class="level-head"><h3>语言依赖度</h3>
      <div role="group" aria-label="语言匹配方式">${modes.join("")}</div>
      <button class="close-filter" aria-label="关闭筛选" data-close-filter>${icon("close")}</button></div>
      <div class="level-choice">${rows.join("")}</div><div class="age-pair">${ages.join("")}</div>${editions}`;
  }
  if (kind in groups) return remove + choices(kind, selectedFilters(state.q, terms));
  return remove + '<input id="find-tag" type="search" autocomplete="off" aria-label="查找标签" placeholder="查找' +
    labels[kind] + '"><div class="all-tags" id="tag-options">' + tagList(kind, terms, active) + '</div>';
}

function ranked(entries, needle) {
  if (!needle) return entries;
  const exact = [], prefix = [], includes = [];
  for (const entry of entries) {
    let bucket;
    for (const name of entry.words) {
      if (name === needle) { bucket = exact; break; }
      if (name.startsWith(needle)) bucket = prefix;
      else if (!bucket && name.includes(needle)) bucket = includes;
    }
    if (bucket) bucket.push(entry);
  }
  return exact.concat(prefix, includes);
}

const fieldPattern = /^([^\s:!=<>"]+)(!=|==|:|=)(.*)$/;

// Replace just the token at the caret, preserving negation, groups and the
// rest of the expression. Whitespace inside a quoted title is not a boundary.
function fragment(text, caret, terms) {
  let from = 0, to = text.length, quoted = false;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '"') quoted = !quoted;
    if (quoted || !/[\s()|]/.test(text[i])) continue;
    if (i >= caret) { to = i; break; }
    from = i + 1;
  }
  while (from < caret && text[from] === "!") from++;
  let word = text.slice(from, caret);
  // Also accept "机制 ： 工" (the query parser permits spaces around a colon).
  if (from && /\s/.test(text[from - 1])) {
    const before = text.slice(0, from).match(/([^\s():!|=<>"]+)\s*:\s+$/);
    if (before && (/^(lang|mono|multi|版本语言|出版语言|单语版?|多语版?)$/i.test(fold(before[1])) || tagField(before[1]) || personalField(before[1]) || creditField(before[1]))) {
      from -= before[0].length;
      word = before[1] + ":" + word;
    }
    // Accept English prefixes including punctuation, e.g. "c:Children's G".
    // Walk back only as far as the longest English tag in this snapshot.
    if (/^[a-z/&]/i.test(word)) {
      const {all, longest} = tagIndex(terms);
      let start = from;
      while (start && caret - start <= longest) {
        const previous = text.slice(Math.max(0, start - longest - 1), start).match(/(?:[^\s()|!"]|!(?==))+\s+$/);
        if (!previous) break;
        start -= previous[0].length;
        const candidate = text.slice(start, caret).replace(/\s+/g, " ");
        const field = candidate.match(fieldPattern);
        const english = (field && tagField(field[1]) ? field[3] : candidate).toLowerCase();
        if (all.some(tag => tag.words[1].startsWith(english))) {
          word = candidate;
          from = start;
        }
      }
    }
  }
  return {from, to, word};
}

// A bare @ can match thousands of lists. Only format the handful of rows the
// user actually sees. Keep completion offsets specific to this edit.
class PersonalChoice {
  constructor(entry, prefix, from, to) {
    this.entry = entry;
    this.prefix = prefix;
    this.from = from;
    this.to = to;
  }
  get value() {
    const token = personalWord(this.entry.title);
    return this.prefix ? this.prefix + token.slice(1) : token;
  }
  get hint() { return "清单 · " + number(this.entry.count) + " 款"; }
}

export function suggestions(text, terms, caret = text.length, browse = false, personal = [], withCredits = false, extendName = true, languages = []) {
  let {from, to, word} = fragment(text, caret, terms);
  const normalized = fold(word);
  const edition = normalized.match(/^(lang|mono|multi|版本语言|出版语言|单语版?|多语版?)[:：](.*)$/);
  if (edition) {
    const field = filterTerm(edition[1]+":").slice(0,-1);
    const needle = editionLabel(edition[2]);
    return languages.filter(name=>editionLabel(name).startsWith(needle) || name.toLowerCase().startsWith(edition[2]))
      .map(name=>({from,to,value:field+":"+editionLabel(name),display:editionLabel(name),hint:field+" · "+name}));
  }
  const age = normalized.match(/^([1-9][0-9]?)岁$/);
  if (age || normalized === "年龄") return ["厂商","玩家"].map((label,i) => ({
    from,to,value:label+"年龄<="+(age?.[1] || ""),hint:label+"建议年龄 ≤ "+(age ? age[1]+" 岁" : "…"),
    display:label+"建议年龄"+(age ? " ≤ "+age[1]+" 岁" : ""), shortcut:(i?"rage":"age")+"<="+(age?.[1] || "")
  }));
  const language = normalized.match(/^(语|语言|语言依赖度?|ld)(<=|>=|=|<|>|!=|:)?$/i);
  if (language) return languageLevels.map((hint,i) => ({
    from,to,value:"ld"+(language[2] || "")+(i+1),hint,display:hint,shortcut:"ld"+(language[2] || "")+(i+1)
  }));
  let continuation = false;
  if (withCredits && extendName && from && creditPart(word) && filterTerm(word) === word) {
    const previous = text.slice(0,from).match(/([^\s():!|=<>"]+)(:|!=|==|=)([^():!|=<>"]+)\s+$/u);
    if (previous && creditField(previous[1]) &&
        previous[3].trim().split(/\s+/).slice(1).every(part => creditPart(part) && filterTerm(part) === part)) {
      continuation = true;
      from -= previous[0].length;
      word = text.slice(from,caret);
    }
  }
  const credit = withCredits && creditToken(word);
  if (credit) return [{from,to,role:credit.role,prefix:credit.prefix,needle:credit.raw,continuation}];
  const field = word.match(fieldPattern);
  const scope = field && tagField(field[1]);
  const mine = word.startsWith("@") || (field && personalField(field[1]));
  const choices = [];
  function appendPersonal(needle) {
    const prefix = field && !word.startsWith("@") ? field[1] + field[2] : "";
    for (const entry of ranked(personal, needle)) choices.push(new PersonalChoice(entry,prefix,from,to));
  }
  if (mine) {
    const term = word.startsWith("@") ? word.slice(1) : field[3];
    appendPersonal(fold(term.replace(/^"|"$/g, "").replaceAll('""','"')));
    return choices.length === 1 && choices[0].value === word ? [] : choices;
  }
  // A colon followed by a space is part of some labels, e.g. Auction: Dutch.
  if (field && !scope && !word.includes(": ")) return [];
  if (!scope && ((!word && (!browse || from !== to)) || /["<>=]/.test(word) ||
    /^(扩展|排除扩展|(?:rp|bp|p|rec|best|tj|zj)\d+|\d+m(?:in)?)$/i.test(word) ||
    (text[from-1] === "!" && /^(x|exp)$/i.test(word)))) return [];
  const needle = fold(scope ? field[3].replace(/^"|"$/g, "") : word);
  const index = tagIndex(terms);
  if (!scope) {
    for (const [kind, short, description] of [["mechanic","m","怎么玩"], ["category","c","题材或类型"]]) {
      const name = labels[kind];
      if (!name.startsWith(needle) && needle !== short) continue;
      const size = index[kind].length;
      choices.push({from, to, value:(needle === short ? short : name) + ":", browse:true,
        hint:description + (size ? " · " + size + " 个" : "")});
    }
    if (withCredits) {
      for (const [kind,short,name] of creditRoles) {
        if (!name.startsWith(needle) && !kind.startsWith(needle) && creditField(needle) !== kind) continue;
        const value = (needle === short || needle === kind ? needle : name) + ":";
        choices.push({from,to,value,browse:true,hint:value === name + ":" ? "按" + name + "筛选 · " + short + ":" : name});
      }
    }
    if (!needle) {
      if (personal.length) choices.push({from, to, value:"@", browse:true, hint:"我的清单 · " + number(personal.length) + " 份"});
      return choices;
    }
    if (withCredits) for (const [role,id,name,aliases] of creditAliases) {
      const alias = aliases.find(a => fold(a) === needle) || aliases.find(a => fold(a).startsWith(needle));
      if (!alias) continue;
      const [,short,hint] = creditRoles.find(([key]) => key === role);
      choices.push({from,to,value:short+":#"+id,alias:{name,alias,role,id},hint});
    }
    if (withCredits) for (const [,id,name,[phrase]] of creditHints) {
      if (needle === fold(phrase)) choices.push({from,to,value:"a:#"+id,hint:"艺术家",
        alias:{role:"artist",id,name,alias:phrase}});
    }
    if (personal.length) appendPersonal(needle);
    for (const key of inputs) {
      if (key.startsWith(needle) && key !== needle) choices.push({from, to, value:key, hint:"条件"});
    }
    for (const [value, hint] of shortcuts) {
      if (value.startsWith(needle)) choices.push({from, to, value, hint});
    }
  }
  const matches = ranked(index[scope] ?? index.all, needle);
  if (matches.length === 1 && matches[0].title === needle) return choices;
  for (const tag of matches) {
    const prefix = scope ? field[1] + field[2] : "";
    const value = !scope ? tag.word : scope === "tag" && tag.word !== tag.literal ?
      labels[tag.kind] + field[2] + tag.literal : prefix + tag.literal;
    choices.push({from, to, value, tag, needle, scope});
  }
  return choices;
}

export function insertSuggestion(text, {from, to, value}) {
  const word = value === "排除扩展" ? "!扩展" : value;
  return {text:text.slice(0,from) + word + text.slice(to), caret:from + word.length};
}
