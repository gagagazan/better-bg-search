import {fold} from "./query.js";
import {Masks} from "./masks.js";

function identify(row) {
  return {id:row.id, title:row.display || row.name, original:row.name, year:row.year,
    expansion:row.expansion == null ? null : Boolean(row.expansion)};
}

function summarize(row) {
  return {...identify(row), rank:row.rank, rating:row.average, votes:row.votes,
    minPlayers:row.minPlayers ?? null, maxPlayers:row.maxPlayers ?? null, minMinutes:row.minTime ?? null,
    maxMinutes:row.time ?? null, weight:row.weight ?? null};
}

// A single pass for the whole list. Only collect positions of requested names.
// A bare number can be a title (e.g. 1830), so IDs must be supplied explicitly.
function matchList(engine, games) {
  const names = new Map(), matches = new Map();
  for (const {name} of games) if (name) names.set(fold(name), new Set());
  for (const data of [engine.top,engine.rest]) {
    if (!data || !names.size) continue;
    for (let i = 0; i < data.id.length; i++) {
      const text = data.search[i];
      if (!text.includes("\n")) names.get(text)?.add(data.id[i]);
      else for (const name of text.split("\n")) names.get(name)?.add(data.id[i]);
    }
  }
  const items = games.map(({id,name,year}, i) => {
    const row = i + 1;
    const ids = name ? names.get(fold(name)) : null;
    const choices = engine.resolve(id ? [id] : [...ids],true).map(identify);
    const exact = choices.filter(game => (year == null || year === game.year) && (!ids || ids.has(game.id)));
    if (!choices.length) return {row,status:"not_found"};
    if (exact.length !== 1) {
      const pool = exact.length ? exact : choices;
      return {row,status:exact.length ? "ambiguous" : "conflict", total:pool.length,candidates:pool.slice(0,5)};
    }
    const game = exact[0];
    if (matches.has(game.id)) return {row,status:"duplicate",id:game.id,duplicateOf:matches.get(game.id)};
    matches.set(game.id,row);
    return {row,status:"matched",game};
  });
  return {items,ids:[...matches.keys()],unresolved:items.filter(x => !["matched","duplicate"].includes(x.status)).length};
}

export function queryCatalog(engine, job) {
  if (job.games) return matchList(engine, job.games);
  // Reuse the catalog and its immutable sort orders. Neither a cached personal
  // query nor a membership mask from the search box may answer an agent call.
  const view = Object.create(engine);
  const {terms,lookup,credits,editions} = engine.dictionary;
  view.dictionary = {terms,lookup,editions,credits:credits?.partial ? undefined : credits,personal:null};
  view.cache = null;
  if (engine.rest) view.masks = new Masks(engine.rest);
  const result = view.page(job);
  if (result.waitingForCredits) return {need:"credits"};
  if (result.waitingForBoxes) return {need:"boxes"};
  if (result.pending) throw new Error("目录还没加载完，请稍后重试。");
  const {count,unknown,page,pages,rows} = result;
  return {count,unknown,page,pages,games:rows.map(summarize)};
}
