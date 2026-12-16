import {Search} from "./engine.js";
import {addPairs} from "./query.js";

let engine, queued, personal;
function unpack(bytes, count) {
  const data = JSON.parse(new TextDecoder().decode(bytes));
  if (data.id?.length !== count || data.name?.length !== count) throw new Error("索引条数不符");
  return data;
}

// The same messages can arrive through a local MessagePort when an embedded
// browser forbids Worker creation. Never register a window message handler.
if (typeof document === "undefined") self.onmessage = receive;
export async function receive({data,target}) {
  try {
    if (data.type === "personal") {
      if (data.pairs) addPairs(data.pairs);
      personal = new Map(data.index.map(([label, ids]) => [label,new Set(ids)]));
      engine?.setPersonalIndex(personal);
      return;
    }
    if (data.type === "resolve") {
      const rows = engine?.resolve(data.ids, data.details) ?? [];
      target.postMessage({type:"resolved", request:data.request, rows, partial:!engine?.rest});
      return;
    }
    if (data.type === "top") {
      engine = new Search(unpack(data.bytes, data.meta.top), data.meta, data.terms);
      if (personal) engine.setPersonalIndex(personal);
      target.postMessage({type: "ready", part: "top"});
    } else if (data.type === "rest") {
      engine.complete(unpack(await data.bytes.arrayBuffer(), engine.meta.total - engine.meta.top));
      target.postMessage({type: "ready", part: "rest"});
    } else if (data.type === "boxes") {
      engine.setBoxes(JSON.parse(new TextDecoder().decode(await data.bytes.arrayBuffer())));
      target.postMessage({type: "ready", part: "boxes"});
    } else queued = data;
  } catch (error) {
    target.postMessage({type: "failed", part: data.type, error: error.message});
    return;
  }
  if (!engine || !queued) return;
  const {sequence, random, previousId} = queued;
  try {
    const result = engine.page(queued);
    if (!result.pending) queued = null;
    target.postMessage({type: "result", sequence, random, previousId, ...result});
  } catch (error) {
    queued = null;
    target.postMessage({type: "invalid", sequence, error: error.message});
  }
}
