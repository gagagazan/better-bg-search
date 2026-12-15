import {addPairs, fold, normalizeSyntax} from "./query.js";
import {orders} from "./filters.js";

// Local labels are independent of the current titles and tag vocabulary.
// Source modules have the full table. The static build splits it across the
// search and library modules so a fresh ordinary search only pays for its subset.
export const labelPairs = "";
if (labelPairs) addPairs(labelPairs);

export const tiers = ["夯","顶级","人上人","NPC","拉完了","论外","待排"];
export const tierLabels = board => board?.labels ? tiers.map((name,i) => board.labels[i] || name) : tiers;
export const names = {tier:"夯拉榜", list:"清单"};
export const maxGames = 10_000;
export const maxTags = 10;
// Persist a palette key, never a CSS value. The theme supplies its actual ink.
export const tagPalette = {auto:"默认",red:"朱红",amber:"琥珀",green:"苔绿",teal:"青瓷",blue:"靛蓝",purple:"藤紫",rose:"豆沙"};
export const tagColor = (data, name) => data.tagColors?.get(fold(name)) ?? "auto";
export const empty = () => ({boards:[], tags:new Map(), searches:[]});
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
export function tagName(value) {
  const name = line(value, 40, "标签");
  if (/["“”「」『』＂]/u.test(name)) throw new Error("标签里请勿使用双引号或直角引号。");
  return name;
}

function gameID(id) {
  if (!Number.isInteger(id) || id < 1 || id > 0xffffffff) throw new Error("备份中有无效的 BGG ID。");
  return id;
}

// Old IndexedDB records and v1/v2 backups put 待排 immediately after 拉完了.
// Insert the new 论外 slot without relabelling the existing queue.
export function upgradeBoard(board) {
  if (board.type !== "tier" || !Array.isArray(board.groups) || board.groups.length !== 6) return board;
  const groups = board.groups.slice();
  groups.splice(5,0,[]);
  return {...board,groups};
}

function optionalText(value, multiline) {
  if (typeof value === "string") {
    if (multiline) value = value.replace(/\r\n?/g,"\n");
    const text = value.trim(), limit = multiline ? 140 : 10;
    if (text.length <= 2 * limit && [...text].length <= limit &&
        !control.test(multiline ? value.replaceAll("\n"," ") : value)) return text;
  }
  throw new Error(multiline ? "简介最多 140 个字符，请勿使用控制字符。" : "档名最多 10 个字符，请使用单行文字。");
}

export function checkBoard({id, type, title, groups, description, labels, cloudIds}) {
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

export function createBoard(type, title, ids = [], {description, labels, cloudIds} = {}) {
  const groups = Array.from({length:type === "tier" ? tiers.length : 1}, () => []);
  groups[groups.length - 1] = ids.slice();
  return checkBoard({id:key(), type, title, groups, description, labels, cloudIds});
}

// Use the full stored order (including 待排), even for collapsed groups.
export function convertBoard(board) {
  const tier = board.type === "tier";
  return createBoard(tier ? "list" : "tier",board.title,tier ? board.groups.flat() : board.groups[0],
    {cloudIds:board.cloudIds});
}

export function changeBoard(data, board) {
  const next = checkBoard(board);
  const boards = data.boards.slice();
  const i = boards.findIndex(b => b.id === next.id);
  if (i < 0) boards.push(next);
  else boards[i] = next;
  return {...data, boards};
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
  return checkBoard({...board, groups, cloudIds});
}

export function checkedTags(values, legacy = false) {
  if (!Array.isArray(values) || values.length > maxTags) throw new Error("每款游戏最多 " + maxTags + " 个个人标签。");
  const labels = values.map(tagName);
  // A prior catalog could store both 桌墊 and 桌垫. Keep those spellings on
  // import, but don't let a change in the conversion table invalidate a backup.
  const keys = legacy ? labels.map(name => name.toLowerCase()) : labels.map(fold);
  if (new Set(keys).size !== labels.length) throw new Error("同一款游戏的标签不能重复。");
  return labels;
}

// The vault indexes each immutable tag map once. Reuse its term counts for
// color edits and lookups in the editor, without another scan on each key.
const termIndex = new WeakMap();
export function hasTag(tags, word) {
  return (termIndex.get(tags) ?? tagKeys(tags)).has(word);
}

// Fold distinct spellings just once, even in a backup with many shared tags.
function tagKeys(tags) {
  const names = new Set();
  for (const labels of tags.values()) for (const label of labels) names.add(label);
  return new Set(Array.from(names,fold));
}

function withColors(data, colors) {
  const next = {...data};
  if (colors.size) next.tagColors = colors;
  else delete next.tagColors;
  return next;
}

export function changeTagColor(data, name, color) {
  if (typeof color !== "string" || !Object.hasOwn(tagPalette,color)) throw new Error("请选择有效的标签颜色。");
  const word = fold(tagName(name));
  if (!hasTag(data.tags,word)) throw new Error("找不到这个标签。");
  const colors = new Map(data.tagColors);
  if (color === "auto") colors.delete(word);
  else colors.set(word,color);
  return withColors(data,colors);
}

export function changeTags(data, id, values) {
  const tags = new Map(data.tags);
  const labels = checkedTags(values);
  if (labels.length) tags.set(gameID(id), labels);
  else tags.delete(gameID(id));
  const next = {...data, tags};
  if (!data.tagColors) return next;
  const kept = new Set(labels.map(fold));
  const removed = (data.tags.get(id) || []).map(fold).filter(word => data.tagColors.has(word) && !kept.has(word));
  if (!removed.length) return next;
  const index = termIndex.get(data.tags);
  const used = index ? null : tagKeys(tags);
  const unused = removed.filter(word => index ? index.get(word).count === 1 : !used.has(word));
  if (!unused.length) return next;
  const colors = new Map(data.tagColors);
  for (const word of unused) colors.delete(word);
  return withColors(next,colors);
}

export function tagIndex(tags) {
  const index = new Map(), raw = new Map();
  for (const [id, labels] of tags) for (const title of labels) {
    let entry = raw.get(title);
    if (!entry) {
      const word = fold(title);
      entry = index.get(word) ?? {title, words:[word], count:0, ids:[]};
      index.set(word, entry);
      raw.set(title, entry);
    }
    if (entry.ids.at(-1) === id) continue;
    entry.ids.push(id);
    entry.count++;
  }
  termIndex.set(tags,index);
  return [...index.values()].sort((a,b) => b.count - a.count || a.title.localeCompare(b.title,"zh-CN"));
}

// Only user-authored data. Do not embed game metadata, query history, covers
// or the current origin. IDs survive a new catalog and a change of hostname.
export function serialize({boards, tags, searches = [], tagColors}) {
  const colors = tagColors?.size ? [...tagColors] : undefined;
  return JSON.stringify({format:"BBGS", version:colors ? 4 : 3, boards, tags:[...tags], searches, tagColors:colors});
}

const searchKey = item => item.sort + "\0" + item.q;

export function parseBackup(text) {
  let input;
  try { input = JSON.parse(text.trim()); }
  catch { throw new Error("无法读取 JSON，请选择 BBGS 备份文件，或粘贴完整的备份文本。"); }
  if (input?.format !== "BBGS" || ![1,2,3,4].includes(input.version) ||
      (input.version === 4 ? !Array.isArray(input.tagColors) : input.tagColors !== undefined) ||
      !Array.isArray(input.boards) || !Array.isArray(input.tags))
    throw new Error("这不是支持的 BBGS 备份格式。");
  const ids = new Set();
  const boards = input.boards.map(board => {
    if (!board || ids.has(board.id)) throw new Error("备份中有空白或重复的榜单编号。");
    ids.add(board.id);
    if (input.version < 3) {
      if ((board.type === "tier" && (!Array.isArray(board.groups) || board.groups.length !== 6)) ||
          board.description !== undefined || board.labels !== undefined || board.cloudIds !== undefined)
        throw new Error("备份版本与清单或夯拉榜的内容不符。");
      return checkBoard(upgradeBoard(board));
    }
    return checkBoard(board);
  });
  const tags = new Map();
  for (const row of input.tags) {
    if (!Array.isArray(row) || row.length !== 2 || tags.has(row[0])) throw new Error("个人标签记录格式不正确或重复。");
    const labels = checkedTags(row[1],true);
    if (!labels.length) throw new Error("个人标签记录不能为空。");
    tags.set(gameID(row[0]), labels);
  }
  // v1 only knew boards and tags. Restoring it must leave saved searches alone.
  if (input.version === 1) return {boards, tags};
  if (!Array.isArray(input.searches)) throw new Error("常用检索格式不正确。");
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
  const data = {boards, tags, searches};
  if (!input.tagColors) return data;
  const used = tagKeys(tags), colors = new Map();
  for (const row of input.tagColors) {
    if (!Array.isArray(row) || row.length !== 2 || typeof row[0] !== "string" ||
        typeof row[1] !== "string" || row[1] === "auto" || !Object.hasOwn(tagPalette,row[1]))
      throw new Error("备份中的标签颜色无效。");
    const word = fold(row[0]);
    if (!used.has(word) || colors.has(word)) throw new Error("备份中的标签颜色重复或找不到对应标签。");
    colors.set(word,row[1]);
  }
  return withColors(data,colors);
}

export function mergeBackup(local, incoming) {
  const boards = local.boards.slice(), tags = new Map(local.tags);
  const byId = new Map(boards.map(b => [b.id,b]));
  const signature = b => JSON.stringify([b.type,b.title,b.groups,b.description,b.labels,b.cloudIds]);
  let skipped = 0, added = 0, copies = 0, signatures;
  for (let b of incoming.boards) {
    if (byId.has(b.id)) {
      signatures ??= new Set(boards.map(signature));
      if (signatures.has(signature(b))) continue;
      b = {...b, id:key()};
      copies++;
    }
    boards.push(b);
    byId.set(b.id,b);
    signatures?.add(signature(b));
  }
  for (const [id, labels] of incoming.tags) {
    const present = tags.get(id);
    if (!present) {
      tags.set(id, labels.slice());
      added += labels.length;
      continue;
    }
    const union = present.slice();
    const presentKeys = new Set(present.map(fold));
    for (const label of labels) {
      const word = fold(label);
      if (presentKeys.has(word)) continue;
      if (union.length >= maxTags) { skipped++; continue; }
      presentKeys.add(word);
      union.push(label);
      added++;
    }
    if (union.length !== present.length) tags.set(id, union);
  }
  const saved = local.searches ?? [];
  const keys = new Set(saved.map(searchKey));
  const ids = new Set(saved.map(row => row.id));
  const additions = [];
  let searchCopies = 0, skippedSearches = 0;
  for (let row of incoming.searches ?? []) {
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
  const colors = new Map(local.tagColors);
  if (incoming.tagColors) {
    const used = skipped ? tagKeys(tags) : null;
    for (const [word,color] of incoming.tagColors)
      if (!colors.has(word) && (!used || used.has(word))) colors.set(word,color);
  }
  return {data:withColors({boards,tags,searches},colors), skipped, added, copies, newBoards:boards.length-local.boards.length,
    newSearches:additions.length, searchCopies, skippedSearches};
}
