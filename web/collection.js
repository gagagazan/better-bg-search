import {addPairs, fold, listName, normalizeSyntax, personalField, personalWord} from "./query.js";
import {orders} from "./filters.js";

// List names can contain characters absent from the current game catalog.
// Source modules have the full table. The static build splits it across the
// search and library modules so a fresh ordinary search only pays for its subset.
export const labelPairs = "";
if (labelPairs) addPairs(labelPairs);

export const tiers = ["夯","顶级","人上人","NPC","拉完了","论外","待排"];
export const tierLabels = board => board?.labels ? tiers.map((name,i) => board.labels[i] || name) : tiers;
export const names = {tier:"夯拉榜", list:"清单"};
export const maxGames = 10_000;
export const ratingSteps = [0,1,2,3,4,5,6,6.5,7,7.5,8,8.5,9,9.5,10];
export const descriptionLimit = 280;
export const commentLimit = 140;
let characters;
export function textLength(text) {
  if (/^[\x00-\x7f]*$/.test(text)) return text.length;
  if (typeof Intl.Segmenter !== "function") return [...text].length;
  characters ??= new Intl.Segmenter("zh",{granularity:"grapheme"});
  let n = 0;
  for (const _ of characters.segment(text)) n++;
  return n;
}

// No rating and a deliberate zero have different meanings. Keep only
// non-empty fields so unrated games have no extra persistence cost.
export function reviewOf(value) {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("评分或短评格式不正确。");
  const result = {};
  if (value.rating !== undefined) {
    if (!ratingSteps.includes(value.rating)) throw new Error("请填 0 至 10 分，6 分起可加半分。");
    result.rating = value.rating;
  }
  if (value.comment !== undefined) {
    if (typeof value.comment !== "string") throw new Error("短评必须是文字。");
    const text = value.comment.replace(/\r\n?/g,"\n");
    if (control.test(text.replace(/[\t\n]/g," ")) || /[\ufffe\uffff]/.test(text))
      throw new Error("短评含有无效字符。");
    if (text.length > 32767 || (text.length > commentLimit && textLength(text) > commentLimit))
      throw new Error("短评最多 " + commentLimit + " 字。");
    if (text.trim()) result.comment = text;
  }
  return result.rating !== undefined || result.comment ? result : undefined;
}

export function withReview(board,id,value) {
  if (board.type !== "list" || !board.groups[0].includes(id))
    throw new Error("只能评价清单中的游戏。");
  const reviews = {...board.reviews}, next = reviewOf(value);
  if (next) reviews[id] = next;
  else delete reviews[id];
  return {...board,reviews};
}
// Only lists with a palette key appear on cards. All lists are searchable.
export const listPalette = {red:"朱红",amber:"琥珀",green:"苔绿",teal:"青瓷",blue:"靛蓝",purple:"藤紫",rose:"豆沙"};
export const empty = () => ({boards:[], searches:[]});
const control = /[\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069\ud800-\udfff]/u;
const validKey = id => typeof id === "string" && /^[a-f0-9]{32}$/.test(id);

export function key() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2,"0")).join("");
}

function line(value, max, field) {
  if (typeof value !== "string" || value.length > max * 2 || !value.trim() || [...value].length > max || control.test(value))
    throw new Error(field + "须为 1 至 " + max + " 个字符的单行文字。");
  return value.trim();
}
export const boardTitle = value => line(value, 160, "名称");

function gameID(id) {
  if (!Number.isInteger(id) || id < 1 || id > 0xffffffff) throw new Error("备份中有无效的 BGG ID。");
  return id;
}

// Shared by the local store, table import and public link codec.
export function optionalText(value, multiline) {
  if (typeof value === "string") {
    if (multiline) value = value.replace(/\r\n?/g,"\n");
    const text = value.trim();
    const fits = multiline ? text.length <= 32767 && textLength(text) <= descriptionLimit :
      text.length <= 20 && [...text].length <= 10;
    if (fits && !control.test(multiline ? value.replaceAll("\n"," ") : value)) return text;
  }
  throw new Error(multiline ? "清单简介最多 " + descriptionLimit + " 字，请勿使用控制字符。" : "档名最多 10 个字符，请使用单行文字。");
}

export function checkBoard({id, type, title, groups, description, labels, cloudIds, color, reviews}) {
  const size = type === "tier" ? tiers.length : type === "list" ? 1 : 0;
  if (!validKey(id) || !size ||
      !Array.isArray(groups) || groups.length !== size) throw new Error("榜单或清单格式不正确。");
  const seen = new Set();
  for (const group of groups) {
    if (!Array.isArray(group)) throw new Error("分组格式不正确。");
    if (seen.size + group.length > maxGames) throw new Error("单份榜单或清单最多保存 10,000 款。");
    for (const game of group) {
      if (seen.has(gameID(game))) throw new Error("一款游戏在同一份榜单或清单中只能出现一次。");
      seen.add(game);
    }
  }
  const board = {id, type, title:boardTitle(title), groups};
  if (reviews !== undefined) {
    if (type !== "list" || !reviews || typeof reviews !== "object" || Array.isArray(reviews))
      throw new Error("清单评价格式不正确。");
    for (const [game,value] of Object.entries(reviews)) {
      if (!seen.has(+game) || String(+game) !== game) throw new Error("评价的游戏不在这份清单中。");
      const entry = reviewOf(value);
      if (entry) (board.reviews ??= {})[game] = entry;
    }
  }
  if (color !== undefined) {
    if (type !== "list" || typeof color !== "string" || !Object.prototype.hasOwnProperty.call(listPalette,color))
      throw new Error("清单颜色无效。");
    board.color = color;
  }
  if (description !== undefined) {
    if (type !== "list") throw new Error("只有清单可以设置简介。");
    const text = optionalText(description,true);
    if (text) board.description = text;
  }
  if (labels !== undefined) {
    if (type !== "tier" || !Array.isArray(labels) || labels.length !== tiers.length - 1)
      throw new Error("自定义档名格式不正确。");
    const values = Array.from(labels,(label,i) => {
      const text = optionalText(label,false);
      return text === tiers[i] ? "" : text;
    });
    if (values.some(Boolean)) board.labels = values;
  }
  if (cloudIds !== undefined) {
    if (!Array.isArray(cloudIds) || cloudIds.length > seen.size)
      throw new Error("云评记录格式不正确。");
    const marked = new Set(cloudIds);
    const ordered = marked.size ? [...seen].filter(id => marked.has(id)) : [];
    if (ordered.length !== cloudIds.length)
      throw new Error("云评记录重复或游戏不在这份清单或榜单中。");
    if (ordered.length) board.cloudIds = ordered;
  }
  return board;
}

export function createBoard(type, title, ids = [], {description, labels, cloudIds, color, reviews} = {}) {
  const groups = Array.from({length:type === "tier" ? tiers.length : 1}, () => []);
  groups[groups.length - 1] = ids.slice();
  return checkBoard({id:key(), type, title, groups, description, labels, cloudIds, color, reviews});
}

// Use the full stored order (including 待排), even for collapsed groups.
export function convertBoard(board) {
  const tier = board.type === "tier";
  return createBoard(tier ? "list" : "tier",board.title,tier ? board.groups.flat() : board.groups[0],
    {cloudIds:board.cloudIds});
}

// Reuse the query's exact spelling rules for names. Never rewrite "@…" in
// quoted game titles, e-mail addresses or a different field's value.
export function renameLists(q, replacements) {
  if (!replacements?.size) return q;
  const token = /"[^"]*"|(^|[\s(!|])(@|([\p{Letter}]+)(?:\s*:\s*|!=|==?))("(?:[^"]|"")*"|[^\s()|"]+)(?=$|[\s()|])/gu;
  const next = q.replace(token,(raw,boundary,prefix,field,value) => {
    if (!prefix || (field && !personalField(field))) return raw;
    const title = replacements.get(fold(listName(value)));
    return title ? boundary + prefix + personalWord(title).slice(1) : raw;
  });
  return next.length <= 1024 ? next : q;
}

function renameSearch(row, replacements) {
  const q = renameLists(row.q,replacements);
  if (q === row.q) return row;
  const defaultTitle = text => [...text].slice(0,32).join("");
  return {...row,q,title:row.title === defaultTitle(row.q) ? defaultTitle(q) : row.title};
}

export function changeBoard(data, board) {
  const next = checkBoard(board);
  const boards = data.boards.slice();
  const i = boards.findIndex(b => b.id === next.id);
  const previous = boards[i];
  let searches = data.searches;
  if (next.type === "list" && next.title !== previous?.title) {
    const word = fold(next.title);
    if (boards.some(b => b !== previous && b.type === "list" && fold(b.title) === word))
      throw new Error("已有同名清单，请换个名称。");
    if (previous && searches.length) {
      const names = new Map([[fold(previous.title),next.title]]);
      const keys = new Set(searches.map(searchKey));
      searches = searches.map(row => {
        const renamed = renameSearch(row,names);
        if (keys.has(searchKey(renamed))) return row;
        keys.add(searchKey(renamed));
        return renamed;
      });
    }
  }
  if (i < 0) boards.push(next);
  else boards[i] = next;
  return {...data, boards, searches};
}

// Saving a shared copy or converting a tier board must leave the original
// list intact. Count code points so even a 160-character title still fits.
function numbered(title, n) {
  const suffix = "（" + n + "）";
  return [...title].slice(0,160 - suffix.length).join("") + suffix;
}

export function localCopy(boards, board) {
  if (board.type !== "list") return board;
  const used = new Set(boards.filter(b => b.type === "list").map(b => fold(b.title)));
  let title = board.title;
  for (let i = 2; used.has(fold(title)); i++) title = numbered(board.title,i);
  return title === board.title ? board : {...board,title};
}

// Use the same punctuation and length limits as the search box. Backups
// can come from a different catalog, so resolve tag names only on use.
function checkSearch({id, title, q, sort}, autoTitle = false) {
  if (!validKey(id)) throw new Error("检索编号无效。");
  if (!orders.has(sort)) throw new Error("检索的排序方式无效。");
  q = normalizeSyntax(line(q,1024,"检索条件")).trim();
  if (!q || q.length > 1024) throw new Error("检索条件不能为空或超过 1,024 个字符。");
  if (autoTitle && title === undefined) title = [...q].slice(0,32).join("");
  return {id, title:line(title,160,"检索名称"), q, sort};
}

function withoutSearch(searches, id) {
  const others = searches.filter(item => item.id !== id);
  if (!validKey(id) || others.length === searches.length)
    throw new Error("找不到这条检索，请重新打开后再试。");
  return others;
}

export function saveSearch(data, {id, title, q, sort}) {
  const searches = data.searches ?? [];
  const others = id === undefined ? searches : withoutSearch(searches,id);
  const next = checkSearch({id:id ?? key(), title, q, sort},true);
  if (others.some(item => item.q === next.q && item.sort === next.sort))
    throw new Error("相同的检索条件和排序已保存。");
  return {...data, searches:[next,...others]};
}

export function deleteSearch(data, id) {
  return {...data, searches:withoutSearch(data.searches ?? [],id)};
}

export const groupOf = (board, id) => board.groups.findIndex(ids => ids.includes(id));
export const countGames = board => board.groups.reduce((sum, ids) => sum + ids.length, 0);

// One move also covers adding, removing (-1), and inserting before another
// game. IDs instead of array positions keep the target stable on removal.
export function move(board, id, group = board.groups.length - 1, before) {
  gameID(id);
  if (group !== -1 && !board.groups[group]) throw new Error("请选择有效的档位。");
  if (before === id) return board;
  const groups = board.groups.map(ids => ids.filter(item => item !== id));
  if (group >= 0) {
    const target = groups[group], at = target.indexOf(before);
    target.splice(at < 0 ? target.length : at, 0, id);
  }
  const cloudIds = group < 0 ? board.cloudIds?.filter(game => game !== id) : board.cloudIds;
  let reviews = board.reviews;
  if (group < 0 && reviews?.[id]) {
    reviews = {...reviews};
    delete reviews[id];
  }
  return checkBoard({...board, groups, cloudIds, reviews});
}

// Boards are the sole persisted source. Suggestions and the worker reuse
// each list's original ID array. Only visible cards read the reverse lookup.
export function listIndex(boards, previous) {
  const lists = boards.filter(b => b.type === "list");
  const same = lists.length === previous?.lists.length && lists.every((b,i) => {
    const old = previous.lists[i];
    return old.id === b.id && old.title === b.title && old.groups[0] === b.groups[0];
  });
  if (same && lists.every((b,i) => b.color === previous.lists[i].color)) return previous;
  const labels = same ? previous.labels : lists.map(({title,groups}) =>
    ({title,words:[fold(title)],count:groups[0].length,ids:groups[0]}))
    .sort((a,b) => b.count - a.count || a.title.localeCompare(b.title,"zh-CN"));
  const memberships = new Map();
  for (const board of lists) for (const id of board.groups[0]) {
    const entries = memberships.get(id);
    if (entries) entries.push(board);
    else memberships.set(id,[board]);
  }
  return {lists, labels, memberships};
}

const version = 5;
const searchKey = item => item.sort + "\0" + item.q;

export function serialize({boards, searches}) {
  return JSON.stringify({format:"BBGS", version, boards, searches});
}

export function parseBackup(text) {
  let input;
  try { input = JSON.parse(text.trim()); }
  catch { throw new Error("无法读取 JSON，请选择 BBGS 备份文件，或粘贴完整的备份文本。"); }
  if (input?.format !== "BBGS" || input.version !== version ||
      !Array.isArray(input.boards) || !Array.isArray(input.searches))
    throw new Error("这不是当前版本的 BBGS 备份。");
  const ids = new Set(), names = new Set();
  const boards = input.boards.map(board => {
    if (!board || ids.has(board.id)) throw new Error("备份中有空白或重复的榜单编号。");
    ids.add(board.id);
    const next = checkBoard(board);
    if (next.type === "list") {
      const word = fold(next.title);
      if (names.has(word)) throw new Error("备份中有同名清单。");
      names.add(word);
    }
    return next;
  });
  const seen = new Set();
  ids.clear();
  const searches = input.searches.map(item => {
    if (!item || ids.has(item.id)) throw new Error("备份中有空白或重复的检索编号。");
    const next = checkSearch(item);
    if (seen.has(searchKey(next))) throw new Error("备份中有重复的检索条件和排序。");
    seen.add(searchKey(next));
    ids.add(next.id);
    return next;
  });
  return {boards, searches};
}

export function mergeBackup(local, incoming) {
  const boards = local.boards.slice();
  const byId = new Map(boards.map(b => [b.id,b]));
  const lists = new Map(boards.filter(b => b.type === "list").map(b => [fold(b.title),b]));
  const renamed = new Map();
  const signature = b => JSON.stringify([b.type,b.title,b.groups,b.description,b.labels,b.cloudIds,b.color,b.reviews]);
  let copies = 0, signatures;
  for (let b of incoming.boards) {
    const conflict = byId.has(b.id), original = b.title;
    if (conflict) {
      signatures ??= new Set(boards.map(signature));
      if (signatures.has(signature(b))) continue;
    }
    if (b.type === "list") {
      const source = b.title;
      let existing;
      for (let n = 2; (existing = lists.get(fold(b.title))); n++) {
        if (signature(existing) === signature(b)) break;
        b = {...b,title:numbered(source,n)};
      }
      if (source !== b.title) renamed.set(fold(source),b.title);
      if (existing) continue;
    }
    if (conflict) b = {...b, id:key()};
    if (conflict || b.title !== original) copies++;
    boards.push(b);
    byId.set(b.id,b);
    if (b.type === "list") lists.set(fold(b.title),b);
    signatures?.add(signature(b));
  }
  const saved = local.searches;
  const keys = new Set(saved.map(searchKey));
  const ids = new Set(saved.map(row => row.id));
  const additions = [];
  let searchCopies = 0, skippedSearches = 0;
  for (let row of incoming.searches) {
    row = renameSearch(row,renamed);
    if (keys.has(searchKey(row))) {
      skippedSearches++;
      continue;
    }
    if (ids.has(row.id)) {
      row = {...row, id:key()};
      searchCopies++;
    }
    additions.push(row);
    keys.add(searchKey(row));
    ids.add(row.id);
  }
  const searches = additions.length ? saved.concat(additions) : saved;
  return {data:{boards,searches}, copies, newBoards:boards.length-local.boards.length,
    newSearches:additions.length, searchCopies, skippedSearches};
}

// Keep manual order intact for dragging and backups. Stable ties follow it too.
export function orderedList(board, mode) {
  if (board?.type !== "list" || !["reverse","high","low"].includes(mode)) return board;
  const ids = board.groups[0].slice();
  if (mode === "reverse") ids.reverse();
  else ids.sort((a,b) => {
    const x = board.reviews?.[a]?.rating, y = board.reviews?.[b]?.rating;
    if (x === undefined || y === undefined) return Number(x === undefined) - Number(y === undefined);
    return mode === "high" ? y-x : x-y;
  });
  return {...board,groups:[ids]};
}
