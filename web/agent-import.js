import {createBoard, reviewOf} from "./collection.js";

export async function prepareImport({title,games},match,previewImport,signal) {
  const comments = games.map(({comment},i) => {
    try { return reviewOf({comment})?.comment; }
    catch (error) { throw new Error("第 " + (i+1) + " 行，" + error.message,{cause:error}); }
  });
  const {ids,items,unresolved} = await match(games,signal);
  signal.throwIfAborted();
  const result = {items,unresolved,unique:ids.length,previewOpened:false,saved:false};
  const reviews = {}, sources = new Map();
  for (const item of items) {
    const comment = comments[item.row-1];
    if (!comment || (item.status !== "matched" && item.status !== "duplicate")) continue;
    const id = item.game?.id ?? item.id;
    // The first occurrence may be blank. Point to the actual conflicting
    // comment, and never echo either text in the tool result.
    if (!sources.has(id)) {
      sources.set(id,item.row);
      reviews[id] = {comment};
    } else if (reviews[id].comment !== comment) {
      item.status = "comment_conflict";
      item.conflictWith = sources.get(id);
      result.unresolved++;
    }
  }
  if (!result.unresolved) {
    const board = createBoard("list",title,ids,{reviews});
    await previewImport(board,signal);
    result.previewOpened = true;
  }
  return result;
}
