import {escape, icon, number, tagButton} from "./render.js";
import {compactSpacing, filterTerm, fold, joinTagPhrases, listName, normalizeSyntax, personalField, personalWord, tagField} from "./query.js";

export const orders = new Map([
  ["rank", "BGG 排名"], ["-rank", "排名倒序"], ["-average", "评分从高到低"],
  ["average", "评分从低到高"], ["-votes", "评分数最多"],
  ["-year", "最新出版"], ["year", "最早出版"], ["time", "时长最短"],
  ["-time", "时长最长"], ["weight", "重度最低"], ["-weight", "重度最高"], ["-geek", "贝叶斯评分"],
]);
const groups = {
  players: [["支持人数","人数:",[1,2,3,4,5,6,7,8]], ["推荐人数","推荐人数:",[1,2,3,4,5,6,7,8]],
    ["最佳人数","最佳人数:",[1,2,3,4,5,6,7,8]]],
  time: [["最长时长 · 分钟","时长<=",[15,30,45,60,90,120,150,180]]],
  weight: [["重度不超过","重度<=",[1.5,2,2.5,3,3.5,4]], ["重度至少","重度>=",[1.5,2,2.5,3,3.5,4]]],
};
const labels = {players:"人数", time:"时长", weight:"重度", mechanic:"机制", category:"类别"};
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
  const mine = word.match(/^(?:@|清单(:|!=))(.+)$/);
  if (mine) return (negative !== (mine[1] === "!=") ? "!@" : "@") + fold(listName(mine[2]));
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

export function toggleToken(q, word, group = "", force, terms) {
  return toggle(standalone(q, terms), word, group, force);
}

function toggle(parts, word, group, force) {
  const key = equivalent(word);
  const opposite = key.startsWith("!") ? key.slice(1) : "!" + key;
  const kept = parts.filter(part => part.key !== key && part.key !== opposite &&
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
  const hint = group === "players" ? `<dl class="players-hint">
    <dt>支持人数</dt><dd>游戏规则允许的人数范围</dd>
    <dt>推荐 / 最佳人数</dt><dd>由 BGG 玩家投票选出</dd>
  </dl>` : "";
  return hint + groups[group].map(([label, prefix, values]) =>
    '<h3>' + label + '</h3><div class="choices">' + values.map(value => {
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

export function menu(kind, state, terms, active) {
  const words = selectedFilters(state.q, terms);
  if (kind === "sort") return [...orders].map(([key, label]) =>
    '<button class="option" data-sort="' + key + '" aria-pressed="' + (key === state.sort) + '">' +
    label + (key === state.sort ? icon("check") : "") + '</button>').join("");
  if (kind === "mobile") return '<div class="mobile-quick">' +
    '<button data-word="!扩展" aria-pressed="' + words.has("!扩展") + '">排除扩展</button>' +
    '<button data-filter="mechanic">机制' + icon("right") + '</button>' +
    '<button data-filter="category">类别' + icon("right") + '</button></div>' +
    ["players","time","weight"].map(key => choices(key, words)).join("");
  if (kind in groups) return choices(kind, words);
  const explanation = kind === "mechanic" ? "怎么玩？看玩家做什么，比如手牌管理。" :
    "玩什么？看题材或类型，比如动物、经济。";
  return '<p class="tag-hint">' + explanation + '</p><input id="find-tag" type="search" autocomplete="off" aria-label="查找标签" placeholder="查找' +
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
    if (before && (tagField(before[1]) || personalField(before[1]))) { from -= before[0].length; word = before[1] + ":" + word; }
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

export function suggestions(text, terms, caret = text.length, browse = false, personal = []) {
  const {from, to, word} = fragment(text, caret, terms);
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
    if (!needle) {
      if (personal.length) choices.push({from, to, value:"@", browse:true, hint:"我的清单 · " + number(personal.length) + " 份"});
      return choices;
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
