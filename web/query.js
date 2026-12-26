import {simplified} from "./han.js";
export {addPairs} from "./han.js";

// Query grammar: adjacent groups are ANDed. | combines alternatives inside a group.
// A predicate returns true, false or null (unknown). Negation preserves null.
export const languageLevels = ["无需阅读文字", "少量文字，容易记忆", "需要翻译对照表或贴条", "需要大量汉化", "不懂该语言无法游玩"];
// BGG labels identify recorded editions, separately from the language dependence poll.
const editionNames = {
  "Crimean Tatar":"克里米亚鞑靼语", Chinese:"中文", English:"英语", Japanese:"日语", German:"德语", French:"法语", Spanish:"西班牙语",
  Italian:"意大利语", Dutch:"荷兰语", Polish:"波兰语", Portuguese:"葡萄牙语", Russian:"俄语",
  Swedish:"瑞典语", Korean:"韩语", Czech:"捷克语", Hungarian:"匈牙利语", Finnish:"芬兰语",
  Danish:"丹麦语", Norwegian:"挪威语", Greek:"希腊语", Ukrainian:"乌克兰语", Slovak:"斯洛伐克语",
  Romanian:"罗马尼亚语", Estonian:"爱沙尼亚语", Lithuanian:"立陶宛语", Catalan:"加泰罗尼亚语",
  Serbian:"塞尔维亚语", Turkish:"土耳其语", Thai:"泰语", Bulgarian:"保加利亚语", Persian:"波斯语",
  Latvian:"拉脱维亚语", Galician:"加利西亚语", Basque:"巴斯克语", Vietnamese:"越南语",
  Slovenian:"斯洛文尼亚语", Croatian:"克罗地亚语", Hebrew:"希伯来语", Afrikaans:"南非荷兰语",
  Icelandic:"冰岛语", Arabic:"阿拉伯语", Malay:"马来语", Bosnian:"波斯尼亚语", Welsh:"威尔士语",
  Romansh:"罗曼什语", Belarusian:"白俄罗斯语", Indonesian:"印度尼西亚语", Macedonian:"马其顿语",
  Esperanto:"世界语", Filipino:"菲律宾语", Latin:"拉丁语", "Northern Sami":"北萨米语",
  Faroese:"法罗语", Albanian:"阿尔巴尼亚语", Hindi:"印地语", Irish:"爱尔兰语",
  Luxembourgish:"卢森堡语", Maltese:"马耳他语", "Sign Languages":"手语", Breton:"布列塔尼语",
  Azerbaijani:"阿塞拜疆语", "Scottish Gaelic":"苏格兰盖尔语", Burmese:"缅甸语", Dhivehi:"迪维希语",
  Tamil:"泰米尔语", Sardinian:"撒丁语", Georgian:"格鲁吉亚语", Armenian:"亚美尼亚语",
  Mapudungun:"马普切语", "Salishan languages":"萨利希语系", "Western Frisian":"西弗里斯兰语",
  Cherokee:"切罗基语", Bengali:"孟加拉语", "American Sign Language":"美国手语",
  Swahili:"斯瓦希里语", Urdu:"乌尔都语", Maori:"毛利语",
};
const editionLabels = new Map(Object.entries(editionNames).map(([key,label])=>[key.toLowerCase(),label]));
const editionAliases = {zh:"中文",en:"英语",ja:"日语",ko:"韩语",de:"德语",fr:"法语",es:"西班牙语",
  it:"意大利语",ru:"俄语",pt:"葡萄牙语",英文:"英语",日文:"日语",韩文:"韩语",德文:"德语",法文:"法语"};
export function editionLabel(value) {
  const name = fold(value.replace(/^"(.*)"$/, "$1"));
  if (Object.prototype.hasOwnProperty.call(editionAliases,name)) return editionAliases[name];
  return editionLabels.get(name) ?? name;
}
const editionFields = {lang:"版本语言",mono:"单语",multi:"多语"};
const fields = {
  lang:"版本语言|出版语言", mono:"单语|单语版", multi:"多语|多语版",
  age:"厂商年龄|官方年龄|厂商建议年龄", rage:"玩家年龄|玩家建议年龄|推荐年龄", ld:"语言依赖|语言依赖度",
  id: "编号|bggid", rank: "排名|排行|bgg排名|r", year: "年份|年|出版年份|y",
  average: "评分|均分|bgg评分|bgg|score|rating|s", geek: "贝叶斯评分|极客评分|geekrating|bayesaverage|g",
  votes: "评分数|评价数|评分人数|热度|usersrated|v", time: "时长|时间|最长时长|分钟|时长上限|maxplaytime|t",
  minTime: "最短时长|minplaytime|mt", weight: "重度|复杂度|难度|w", weightVotes: "重度票数",
  minPlayers: "最少人数|最小人数|minp", maxPlayers: "最多人数|最大人数|maxp",
  players: "人数|玩家|支持人数|可玩人数|p", recommended: "推荐人数|推荐|建议人数|rec|rp|tj",
  best: "最佳人数|最佳|最优人数|bp|zj", expansion: "扩展|扩展包|exp|x", name: "名称|名字|游戏名|标题|n",
  original: "原名|英文名|o", category: "类别|分类|题材|主题|c", mechanic: "机制|玩法|m", tag: "标签",
  designer: "设计师|设计|作者|游戏设计师|author|d", artist: "艺术家|美术师|美术|插画师|画师|插画|illustrator|a",
  publisher: "出版社|出版商|出版方|pub",
  personal: "清单|清单名|list|个人标签|我的标签|我的|my",
  length: "长|长度|盒长", width: "宽|宽度|盒宽", height: "高|高度|厚度|厚|深|盒高|depth",
  abstracts: "抽象排名", cgs: "集换排名", childrensgames: "儿童排名", familygames: "家庭排名",
  partygames: "派对排名", strategygames: "策略排名", thematic: "主题排名", wargames: "战棋排名",
};
const keys = new Map();
for (const [key, aliases] of Object.entries(fields)) {
  for (const word of [key, ...aliases.split("|")]) keys.set(word.toLowerCase(), key);
}
export function tagField(field) {
  const key = keys.get(fold(field));
  return key === "mechanic" || key === "category" || key === "tag" ? key : null;
}
export const creditRoles = [
  ["designer","d","设计师"], ["artist","a","艺术家"], ["publisher","pub","出版社"],
];
export function creditField(field) {
  const key = keys.get(fold(field));
  return key === "designer" || key === "artist" || key === "publisher" ? key : null;
}
export const creditWord = (name, id) => id ? "#" + id : '"' + name.replace(/["“”「」『』＂]/g,'""') + '"';
const detailKeys = new Set(["age","rage","ld","weight", "weightVotes", "minPlayers", "maxPlayers", "time", "minTime"]);
const dimensions = ["", "length", "width", "height"];
const ops = {
  "=": (a, b) => a === b, "!=": (a, b) => a !== b,
  ">=": (a, b) => a >= b, "<=": (a, b) => a <= b,
  ">": (a, b) => a > b, "<": (a, b) => a < b,
};
const symbols = {"≤":"<=", "≥":">=", "≠":"!=", "丨":"|", "、":" ", "，":" ", "；":" ", "　":" "};
const quotes = /["“”「」『』＂]/;
const marked = /["“”「」『』＂《》≤≥≠丨、，；　：！｜（）＜＞＝＃＠．。０-９Ａ-Ｚａ-ｚ]/gu;
const digit = /[0-9０-９]/;
const halfWidth = c => String.fromCharCode(c.charCodeAt(0) - 0xfee0);
const plain = (c, i, text) => {
  if (c === "。") return digit.test(text[i-1]) && digit.test(text[i+1]) ? "." : c;
  if (quotes.test(c) || c === "《" || c === "》") return '"';
  return symbols[c] ?? halfWidth(c);
};

const timeUnit = /(分|分钟|min|m)$/i;
const dimensionUnit = /(cm|厘米)$/i;
const numeric = /^-?(?:\d+\.?\d*|\.\d+)$/;

function startsFilter(rest) {
  const next = rest.replace(/^[(!|]+/,"").split(/[\s()|]/,1)[0];
  const field = next.match(/^([^:!=<>]+)[:!=<>]/);
  return filterTerm(next) !== next || (!!field && keys.has(fold(field[1])));
}

// After !x, 《 can start a title or stand for < in a legacy query.
// Preserve unfinished numeric titles during editing. A later 评分》7 has
// its own comparison operator, not a closing bracket for the earlier number.
function expansionComparison(tail, editing) {
  const bracket = tail.match(/[《》]/);
  const start = bracket ? tail.slice(0,bracket.index) : tail;
  const normalized = compactSpacing(start.replace(marked,plain)).trim();
  const number = normalized.match(/^(=?)-?(?:\d+\.?\d*|\.\d+)(?=$|[\s)|])/);
  if (!number) return false;
  const rest = normalized.slice(number[0].length).trim();
  if (bracket?.[0] === "》") {
    const field = rest.match(/(?:^|[\s(!|])([^\s()|!:=<>]+)$/);
    const key = field && keys.get(fold(field[1]));
    if (!key) return false;
    // Keep the delimiter captured with the field: !t, (t and |t are expressions.
    const prefix = rest.slice(0,-field[1].length);
    const after = tail.slice(bracket.index+1).replace(marked,plain);
    const operand = compactSpacing(after).trim();
    // 《3 Time》 60m can be a title fragment and a separate shortcut.
    // Attached units, explicit <= and earlier filters still mark comparisons.
    if (!number[1] && !prefix && /^\s/.test(after) && startsFilter(operand)) return false;
    const value = operand.replace(/^=?\s*/,"").split(/[\s)|]/,1)[0];
    if (numeric.test(value)) return !/^\S+\s+(?:分钟|分鐘|人)(?:$|\s)/.test(operand);
    // In 《3 Secrets: Crime Time》 60m, Time is part of the title.
    // A filter chain such as 《1 rp2 t》60m still accepts the unit.
    if (!/^[\s(!|]*$/.test(prefix) && !startsFilter(rest)) return false;
    if (key === "time" || key === "minTime") return numeric.test(value.replace(timeUnit,""));
    return dimensions.includes(key) && numeric.test(value.replace(dimensionUnit,""));
  }
  if (!editing || number[1]) return true;
  // A following filter disambiguates a pasted comparison from 《1984 in progress.
  return startsFilter(rest);
}

// Shared by typed input, pasted text, shared links and the worker. Quoted
// names stay literal. 《 and 》 also occur on Chinese keyboards for < and >.
export function normalizeSyntax(text, {editing = false} = {}) {
  let quoted = false, title = false;
  return text.replace(marked, (c, i) => {
    if (c === "《" && !quoted && (!i || /[\s(（:：!！|｜，、；]/.test(text[i-1]))) {
      const previous = text.slice(0, i).trimEnd().match(/[a-zＡ-Ｚａ-ｚ\p{Script=Han}]+$/iu);
      const field = previous && keys.get(fold(previous[0]));
      if (field) {
        const exclusion = field === "expansion" && /[!！]\s*$/.test(text.slice(0,previous.index));
        if (!exclusion) return "<";
        if (expansionComparison(text.slice(i+1),editing)) return "<";
      }
      quoted = title = true;
      // Leave an unfinished title bracket intact until the IME commits its mate.
      return text.indexOf("》", i + 1) < 0 ? c : '"';
    }
    if (title && c === "》") {
      quoted = title = false;
      return '"';
    }
    if (quotes.test(c) && !title) {
      quoted = !quoted;
      return '"';
    }
    if (quoted) return c;
    return c === "《" ? "<" : c === "》" ? ">" : plain(c, i, text);
  });
}
// Curated community names. Only unique Chinese aliases opt into bare searches.
// IDs, not transliterations, identify the person in the BGG credits index.
export const creditHints = [
  ["artist",11507,"Klemens Franz",["乌老师的御用画师"]],
  ["artist",64844,"Ian O'Toole",["复杂哥御用画师"]],
];
export const creditAliases = [
  ["designer",10,"Uwe Rosenberg",["乌老师","乌玫瑰山"]],
  ["designer",12396,"Vital Lacerda",["复杂哥"]],
  ["designer",1533,"Eric M. Lang",["狼老师"]],
  ["designer",141,"Friedemann Friese",["绿毛哥","绿毛"]],
  ["artist",64844,"Ian O'Toole",["颜欧图"]],
  ["artist",12130,"Vincent Dutrait",["文森特"]],
  ["designer",2,"Reiner Knizia",["RK","倪睿南","RK老师"]],
  ["designer",14,"Richard Garfield",["理查德·加菲尔德","理查德加菲尔德"]],
  ["designer",11825,"Michael Menzel",["迈克尔·门泽尔","迈克尔门泽尔"]],
  ["artist",11825,"Michael Menzel",["迈克尔·门泽尔","迈克尔门泽尔"]],
  ["designer",789,"Vlaada Chvátil",["VC"]],
  ["designer",48762,"KayaK",["K神"]],
  ["artist",48762,"KayaK",["K神"]],
  ["publisher",157,"asmodee",["艾赐魔袋"]],
  ["publisher",17,"Fantasy Flight Games",["FFG"]],
  ["publisher",28415,"GoKids 玩樂小子",["玩乐小子"]],
  ["publisher",38209,"Gameland 游戏大陆",["游戏大陆"]],
  ["artist",70533,"Mihajlo Dimitrievski",["The Mico"]],
];
const bareAliases = new Map();
for (const [role,id,,aliases] of creditAliases) for (const alias of aliases) {
  if (role !== "publisher" && /^[\p{Script=Han}·]+$/u.test(alias))
    bareAliases.set(alias,bareAliases.has(alias) ? null : role + ":#" + id);
}
const bareCredit = word => bareAliases.get(/[\u3400-\u9fff]/.test(word) ? simplified(word) : word);

const cnNumbers = {单: 1, 一: 1, 双: 2, 两: 2, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10};
const invert = value => value == null ? null : !value;
export const fold = text => simplified(text.toLowerCase().replace(marked, plain));
// A list title can contain any operator and even quotes. Two adjacent
// quotes keep the tokenizer in the same state and mean one literal quote.
export const personalWord = title => "@" + (!title.includes("丨") && /^[\p{Letter}\p{Number}_-]+$/u.test(title)
  ? title : '"' + title.replace(/["“”「」『』＂]/g,'""') + '"');
export const listName = value => value.replace(/^"(.*)"$/, "$1").replaceAll('""','"');
// Share name normalization across matching, completion and detail actions.
export function creditKey(name) {
  if (/^[\x20-\x7e]+$/.test(name)) return name.toLowerCase().trim().replace(/ +/g," ");
  // Only fold Latin accents. For example, が and か are different syllables.
  return fold(name).normalize("NFD").replace(/(\p{Script=Latin})\p{M}+/gu,"$1").normalize("NFC").replace(/[’‘]/g,"'")
    .replace(/ß/g,"ss").replace(/ø/g,"o").replace(/ł/g,"l").trim().replace(/\s+/g," ");
}

export const creditAliasIndex = Object.fromEntries(creditRoles.map(([role]) => [role,new Map()]));
for (const [role,id,,aliases] of creditAliases)
  for (const alias of aliases) creditAliasIndex[role].set(creditKey(alias),{id,alias});

export function creditReference(role,raw) {
  const exact = raw.startsWith('"') && raw.endsWith('"');
  const needle = creditKey(listName(raw));
  const id = exact ? null : /^#\d+$/.test(raw) ? +raw.slice(1) : creditAliasIndex[role].get(needle)?.id;
  return {id,exact,needle};
}

export const personalField = field => keys.get(fold(field)) === "personal";

// Both the UI filters and the parser must recognize the same conditions.
const compactKeys = {...editionFields,age:"厂商年龄", rage:"玩家年龄", ld:"语言依赖", players:"人数", recommended:"推荐人数", best:"最佳人数", time:"时长", minTime:"最短时长",
  weight:"重度", mechanic:"机制", category:"类别", expansion:"扩展", personal:"清单"};
export function filterTerm(raw) {
  const word = raw.replace(/^(ld|rp|bp|p|rec|best|tj|zj)(\d+)$/i, "$1:$2");
  // Fold only possible standalone shortcuts. Preserve names, quoted values
  // and field scopes such as c:擴展 when falling through to the dictionary.
  const shortcut = /[擴體礎遊戲薦單雙兩鐘內個時過]/.test(word) && /^[\d\u3400-\u9fff]+$/.test(word) ? simplified(word) : word;
  const short = shortcut.match(/^(推荐|最佳|支持)?(\d+|[单一双两二三四五六七八九十])个?人$/);
  if (short) return (short[1] === "支持" ? "" : short[1] ?? "") + "人数:" + (cnNumbers[short[2]] ?? short[2]);
  if (/^(?:不超过)?半小时(?:以?内)?$/.test(shortcut)) return "时长<=30";
  const duration = shortcut.match(/^(不超过)?(\d+|[一两二三四五六七八九十])(小时|分钟)(以?内)?$/);
  if (duration && (duration[1] || duration[3] === "小时" || duration[4]))
    return "时长<=" + (cnNumbers[duration[2]] ?? Number(duration[2])) * (duration[3] === "小时" ? 60 : 1);
  if (/^(扩展包?|expansion)$/i.test(shortcut)) return "扩展:1";
  if (word === "有中文") return "版本语言:中文";
  if (["排除扩展", "本体", "基础游戏", "非扩展"].includes(shortcut)) return "扩展:0";
  if (/^\d+(?:分(?:钟)?(?:内|以内)|m|min)$/i.test(shortcut)) return "时长<=" + parseInt(word, 10);
  const field = word.match(/^([^:!=<>]+)(!=|>=|<=|==|[:=<>])(.*)$/);
  if (!field || (field[2] === ":" && titleColon(field[1], field[3]))) return word;
  const key = keys.get(fold(field[1]));
  if (!compactKeys[key]) return word;
  const op = field[2] === "=" || field[2] === "==" ? ":" : field[2];
  const value = key === "time" || key === "minTime" ? field[3].replace(timeUnit, "") : field[3];
  return compactKeys[key] + op + (Object.prototype.hasOwnProperty.call(editionFields,key) ? editionLabel(value) : value);
}

// "Age:" and "Rage:" also occur in titles such as Blood Rage: Valhalla.
const titleColon = (key, value) => /^(age|rage|ld)$/i.test(key) &&
  !/^-?\d{1,3}(?:\.\d+)?(?=$|[\s)|])/.test(value);

export function unfinishedField(word) {
  const field = word.match(/(?:^|[|(])!*([^:!=<>()|"]+)(?:!=|>=|<=|==|[:=<>])$/);
  return !!field && keys.has(fold(field[1]));
}

export function compactSpacing(query) {
  return query.split('"').map((part, i) => i % 2 ? part : part
    .replace(/(^|[\s(|])((?:!\s*)+)(?=[^\s!])/g, (_,sep,ops) => sep + ops.replace(/\s/g,""))
    .replace(/(\d)\s+(?=分[钟鐘]?以?[内內]|人(?:\s|$))/g, "$1")
    .replace(/(^|[\s(!|])([^\s():!|]+)\s*:\s*/g, (all, sep, key, offset, text) =>
      keys.has(fold(key)) && !titleColon(key, text.slice(offset + all.length)) ? sep + key + ":" : all)
    .replace(/\s*(!=|>=|<=|==|[<>=])\s*(?=[-\d.])/g, "$1")).join('"');
}

// Only exact dictionary phrases consume spaces. Try the longest one first
// (Worker Placement vs. Worker Placement with Dice Workers).
const phraseIndexes = new WeakMap();
function phraseIndex(terms) {
  if (phraseIndexes.has(terms)) return phraseIndexes.get(terms);
  const index = new Map();
  for (const {english} of Object.values(terms)) {
    if (!english.includes(" ")) continue;
    const [head, ...tail] = english.toLowerCase().split(" ");
    if (!index.has(head)) index.set(head, []);
    index.get(head).push(tail);
  }
  for (const tails of index.values()) tails.sort((a,b) => b.length - a.length);
  phraseIndexes.set(terms, index);
  return index;
}

function mergePhrase(tokens, spans, start, end) {
  tokens.splice(start,end-start+1,tokens.slice(start,end+1).join(" "));
  if (spans) spans.splice(start,end-start+1,{from:spans[start].from,to:spans[end].to});
}

export function joinTagPhrases(tokens, terms, spans) {
  for (let i = 0; i + 1 < tokens.length; i++) {
    if (!/^[a-z/&]/i.test(tokens[i+1])) continue;
    const word = tokens[i].replace(/^!+/, "");
    const field = word.match(/^([^:!=<>]+)(?:!=|==|:|=)(.*)$/);
    const head = field && tagField(field[1]) ? field[2] : word;
    if (!/^[a-z]/i.test(head)) continue;
    const tails = phraseIndex(terms).get(head.toLowerCase());
    const tail = tails?.find(parts => parts.every((part,j) => tokens[i+1+j]?.toLowerCase() === part));
    if (tail) mergePhrase(tokens,spans,i,i+tail.length);
  }
  return tokens;
}

// Quoted names may contain operators. A bare continuation cannot cross one.
// A token can already contain spaces when it matches a tag such as Card Game.
export const creditPart = word => !!word && !/[:()|!=<>"]/.test(word);
export function creditToken(word) {
  const match = word.match(/^([^\s:!=<>"]+)(!=|==|:|=)(.*)$/);
  const role = match && creditField(match[1]);
  if (role) return {role,prefix:match[1]+match[2],exclude:match[2]==="!=",raw:match[3]};
}

// A complete, known multi-word name can also be pasted without quotes.
// Stop before other fields and never consume arbitrary free text.
function joinCreditPhrases(tokens,spans,credits) {
  for (let i = 0; i + 1 < tokens.length; i++) {
    const field = creditToken(tokens[i]);
    if (!field || !field.raw || field.raw.startsWith('"') || !creditPart(tokens[i+1])) continue;
    const {role,raw} = field;
    const aliases = creditAliasIndex[role];
    if ((/^#\d+$/.test(raw) || aliases.has(creditKey(raw))) &&
        filterTerm(tokens[i+1]) !== tokens[i+1]) continue;
    // A longer name may only appear in the remaining dictionary.
    if (credits?.partial) return false;
    const names = credits?.phrasesFor(role);
    let name = raw, end = i;
    for (let j = i+1; j < tokens.length && creditPart(tokens[j]); j++) {
      name += " "+tokens[j];
      const key = creditKey(name);
      if (names?.has(key) || aliases.has(key)) end = j;
    }
    if (end > i) mergePhrase(tokens,spans,i,end);
    if (!credits && creditPart(tokens[i+1])) spans[i].openEnd = true;
  }
  return true;
}

function tokenize(input, terms, spans) {
  if (input.length > 1024) throw new Error("检索条件太长，请减少条件");
  const tokens = [];
  let token = "", quoted = false;
  const flush = end => {
    if (token && spans) spans.push({from:end-token.length,to:end});
    // Only !x is reserved. Keep bare "x" available as a name search.
    if (token) tokens.push(tokens[tokens.length-1] === "!" && /^(x|exp)$/i.test(token) ? "扩展" : token);
    token = "";
  };
  for (let i = 0; i < input.length; i++) {
    const c = input[i];
    if (c === '"') quoted = !quoted;
    if (!quoted && (/\s/.test(c) || "()|".includes(c) || (c === "!" && !token))) {
      flush(i);
      if (!/\s/.test(c)) {
        tokens.push(c);
        spans?.push({from:i,to:i+1});
      }
    } else token += c;
  }
  if (quoted) throw new Error("请补上右引号");
  flush(input.length);
  if (tokens.length > 160) throw new Error("检索条件太长，请减少条件");
  return joinTagPhrases(tokens, terms, spans);
}

// Offsets refer to the normalized source, not the joined dictionary spelling.
// Keep incomplete fields even inside groups so a click can fill them in place.
export function parseCreditQuery(query,terms,credits) {
  const source = compactSpacing(normalizeSyntax(query));
  const spans = [];
  const tokens = tokenize(source,terms,spans);
  const pendingName = tokens.length > 1 && !joinCreditPhrases(tokens,spans,credits);
  const fields = [];
  let depth = 0;
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token === "(") depth++;
    if (token === ")") depth--;
    const field = creditToken(bareCredit(token) || token);
    if (!field) continue;
    let start = i;
    while (tokens[start-1] === "!") start--;
    fields.push({...field,...creditReference(field.role,field.raw),index:i,
      from:spans[start].from,to:spans[i].to,openEnd:!!spans[i].openEnd,
      negative:field.exclude !== ((i-start)%2 === 1),
      grouped:depth !== 0 || tokens[start-1] === "|" || tokens[i+1] === "|"});
  }
  return {tokens,pendingName,resolvedCredits:fields.length ? {source,fields,complete:!!credits && !credits.partial} : null};
}

// The menu uses offsets in the input, while the parser uses normalized
// offsets. Within a joined name all intervening whitespace is preserved.
// Never extend a replacement through free text or the next condition.
export function creditCompletionEnd(query,terms,credits,role,to) {
  if (!credits || credits.partial || to >= query.length) return to;
  try {
    const end = compactSpacing(normalizeSyntax(query.slice(0,to))).length;
    const {resolvedCredits} = parseCreditQuery(query,terms,credits);
    const field = resolvedCredits?.fields.find(f => f.role === role && f.from < end && end < f.to);
    return field ? to + field.to - end : to;
  } catch {
    // Still offer suggestions while the user is entering a quoted value.
    return to;
  }
}

// Cold links can fetch the name index alongside the first results. Use the
// same tokens as the worker so a quoted title or list name never opts in.
export function needsCredits(query) {
  try {
    return tokenize(compactSpacing(normalizeSyntax(query)), {}).some(token =>
      creditToken(bareCredit(token) || token)?.raw);
  } catch {
    return false;
  }
}

function combine(parts, isOr) {
  if (parts.length === 1) return parts[0];
  const predicate = (data, i, box) => {
    let value = !isOr;
    for (let n = 0; n < parts.length; n++) {
      const test = parts[n](data, i, box);
      if (test === isOr) return isOr;
      if (test == null) value = null;
    }
    return value;
  };
  return Object.assign(predicate, {parts, op:isOr ? "or" : "and"});
}

export function dictionary(terms, editionLanguages) {
  const lookup = new Map();
  for (const [id, term] of Object.entries(terms)) {
    for (const word of [term.title, term.english, ...term.aliases]) {
      const key = fold(word);
      if (!lookup.has(key)) lookup.set(key, new Set());
      lookup.get(key).add(Number(id));
    }
  }
  return {terms, lookup, editions:editionLanguages?.map(editionLabel) ?? null};
}

function includesPlayer(ranges, count) {
  if (ranges == null) return null;
  for (let i = 0; i < ranges.length; i += 2) {
    if (count >= ranges[i] && (ranges[i + 1] == null || count <= ranges[i + 1])) return true;
  }
  return false;
}

export function compile(query, {terms, lookup, personal, credits, editions}) {
  if (query.length > 1024) throw new Error("检索条件太长，请减少条件");
  const {tokens,pendingName,resolvedCredits} = parseCreditQuery(query,terms,credits);
  const active = new Set(), filterGroups = new Set();
  let at = 0, usesPolls = false, usesBox = false, usesCredits = false, needsCatalog = false, scope;
  const nameTest = (text, original = false) => {
    scope = "catalog";
    const field = original ? "lower" : "search";
    const needle = fold(text);
    return (data, i) => data[field][i].includes(needle);
  };
  function tagTest(text, type = "tag") {
    const ids = [...(lookup.get(fold(text)) || [])].filter(id =>
      type === "tag" || type === terms[id].kind);
    if (!ids.length) throw new Error("未找到标签「" + text + "」");
    for (const id of ids) {
      active.add(id);
      filterGroups.add(terms[id].kind);
    }
    return combine(ids.map(id => {
      const key = terms[id].kind;
      return (data, i) => data[key]?.[i]?.includes(id) ?? null;
    }), true);
  }

  function atom(word, negated) {
    if (word.startsWith('"') && word.endsWith('"')) return nameTest(word.slice(1, -1));
    if (word[0] === "@") word = "清单:" + word.slice(1);
    word = bareCredit(word) || filterTerm(word)
      .replace(/^前(\d+)名?$/, "排名<=$1").replace(/^#(\d+)$/, "排名:$1");
    if (word === "有排名" || word === "未排名" || word === "有集石" || word === "有详情" || word === "有詳情") {
      scope = "catalog";
      if (word === "有集石") return (data, i) => !!data.stone[i];
      if (word === "有详情" || word === "有詳情")
        return (data, i) => data.missing ? !data.missing.has(i) : !!data.slot?.[i];
      return (data, i) => (data.rank[i] != null) === (word === "有排名");
    }
    const match = word.match(/^([^:!=<>]+)(!=|>=|<=|==|[:=<>])(.*)$/);
    const key = match && keys.get(fold(match[1]));
    if (!key || (match[2] === ":" && titleColon(match[1], match[3]))) {
      if (match && match[2] !== ":") throw new Error("未识别字段「" + match[1] + "」");
      if (lookup.has(fold(word))) return tagTest(word);
      return nameTest(word);
    }
    const op = [":", "=="].includes(match[2]) ? "=" : match[2];
    const value = match[3].replace(/^"(.*)"$/, "$1");
    if (Object.prototype.hasOwnProperty.call(editionFields,key)) {
      if (editions == null) throw new Error("这份索引暂未收录版本语言。");
      if (!["=","!="].includes(op) || !value) throw new Error("请填写版本语言，例如 lang:中文");
      scope = "catalog";
      const code = editions.indexOf(value);
      if (code === -1) throw new Error("未收录版本语言「"+value+"」");
      // Only a positive Chinese condition is already visible as a checkbox.
      if (key !== "lang" || value !== "中文" || negated !== (op === "!=")) filterGroups.add("more");
      return (data,i) => {
        const groups = data.editionGroups?.[data.editionRows?.[i]];
        if (!groups?.length) return null;
        const hit = groups.some(group => (key === "lang" || (key === "mono") === (group.length === 1)) &&
          group.includes(code));
        return op === "=" ? hit : !hit;
      };
    }
    if (key === "personal" && personal === null)
      throw new Error("只能检索公开目录，不能通过工具查询本机清单。");
    if (!value && key === "personal")
      throw new Error(personal?.size ? "请输入清单名，或从下拉菜单中选择。" : "还没有清单，可以在「我的桌游」里新建。");
    if (key === "designer" || key === "artist" || key === "publisher") {
      const label = key === "publisher" ? "出版社名称" : "姓名";
      if (op !== "=" && op !== "!=") throw new Error(label + "请用 : 或 !=");
      if (!value) throw new Error("请输入" + label + "，或从下拉菜单中选择。");
      usesCredits = true;
      return credits ? credits.predicate(resolvedCredits.fields.find(field => field.index === at-1)) : () => null;
    }
    if (!value) throw new Error("请补充「" + match[1] + "」的值");
    if (key === "personal") {
      if (op !== "=" && op !== "!=") throw new Error("清单请用 @、: 或 !=");
      scope = "catalog";
      const ids = personal?.get(fold(listName(match[3]))) ?? new Set();
      const exclude = op === "!=";
      // Membership is known even outside the detail index.
      return Object.assign((data,i) => ids.has(data.id[i]) !== exclude, {ids, exclude});
    }
    if (["name", "original", "tag", "category", "mechanic"].includes(key)) {
      if (op !== "=" && op !== "!=") throw new Error("名称和标签请用 : 或 !=");
      const test = key === "name" || key === "original" ? nameTest(value, key === "original") : tagTest(value, key);
      return op === "=" ? test : (data, i) => invert(test(data, i));
    }
    const axis = dimensions.indexOf(key);
    const unitless = axis > 0 ? value.replace(dimensionUnit, "") :
      key === "time" || key === "minTime" ? value.replace(/(分|分钟|min)$/i, "") : value;
    if (!numeric.test(unitless)) throw new Error("「" + match[1] + "」需要数字");
    const number = Number(unitless);
    const compare = ops[op];
    if (axis > 0) {
      usesBox = true;
      return (_data, _i, box) => box?.[axis] == null ? null : compare(box[axis], number);
    }
    if (["players", "recommended", "best"].includes(key)) {
      filterGroups.add("players");
      if (!Number.isInteger(number) || number < 1 || (op !== "=" && op !== "!="))
        throw new Error("人数请用正整数，例如 rp2 表示推荐双人");
      return (data, i) => {
        let result;
        const low = data.minPlayers?.[i], high = data.maxPlayers?.[i];
        if ((low != null && number < low) || (high != null && number > high)) result = false;
        else if (key === "players") result = low == null || high == null ? null : true;
        else result = includesPlayer(data[key]?.[i], number);
        return op === "=" ? result : invert(result);
      };
    }
    if (key === "minPlayers" || key === "maxPlayers") filterGroups.add("players");
    if (key === "minTime" || key === "time") filterGroups.add("time");
    if (["ld","age","rage"].includes(key)) {
      usesPolls = true;
      if (!Number.isSafeInteger(number) || number < 1 || (key === "ld" && number > 5))
        throw new Error(key === "ld" ? "语言依赖请用 1 到 5 档" : "年龄请用正整数");
      filterGroups.add("more");
    }
    if (key === "weight") filterGroups.add("weight");
    if (key === "expansion") scope = "expansion";
    else if (!detailKeys.has(key)) scope = "catalog";
    return (data, i) => {
      const field = data[key]?.[i];
      return field == null ? null : compare(field, number);
    };
  }

  function primary(negated = false) {
    const token = tokens[at++];
    if (token === "!") {
      const test = primary(!negated);
      return Object.assign((data, i, box) => invert(test(data, i, box)), {op:"not", parts:[test]});
    }
    if (token === "(") {
      const group = sequence();
      if (tokens[at++] !== ")") throw new Error("请补上右括号");
      return group;
    }
    if (!token || token === "|" || token === ")") throw new Error("请补全检索条件");
    scope = "detail";
    const predicate = atom(token, negated);
    needsCatalog ||= scope === "catalog";
    // Tail gameplay columns are packed independently of the catalog. A zero
    // slot reads as missing, even under negation. Box predicates use the same
    // edition reference passed in by testBox, regardless of the row's slot.
    const detail = scope === "detail";
    const test = detail ? (data, i, box) => data.extra
      ? predicate(data.extra, data.slot[i] - 1, box)
      : predicate(data, i, box) : predicate;
    return Object.assign(test, {word:token, detail});
  }
  function sequence() {
    const groups = [];
    do {
      const choices = [primary()];
      while (tokens[at] === "|") { at++; choices.push(primary()); }
      groups.push(combine(choices, true));
    } while (at < tokens.length && tokens[at] !== ")");
    return combine(groups, false);
  }
  const predicate = tokens.length ? sequence() : () => true;
  if (at < tokens.length) throw new Error("括号不匹配");
  // Quantify the whole expression over a single edition at a time.
  function testBox(data, i) {
    const boxes = data.box[i];
    if (!boxes) return predicate(data, i);
    let verdict = false;
    for (const box of boxes) {
      const result = predicate(data, i, box);
      if (result === true) return true;
      if (result == null) verdict = null;
    }
    return verdict;
  }
  if (usesBox) testBox.unboxed = predicate;
  return {test: usesBox ? testBox : predicate, needsCatalog, usesPolls, usesCredits, pendingName, resolvedCredits, active, filterGroups,
    matchBox: usesBox ? (data, i) => data.box[i]?.find(box => predicate(data, i, box)) : null};
}
