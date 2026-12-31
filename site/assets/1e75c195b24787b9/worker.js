import {Search} from "./engine.js";
import {addPairs, creditCompletionEnd} from "./query.js";

let engine, queued, personal, pendingCredits, pendingTopTail;
let creditAttempt = 0, creditModule, loadedCredits;
function unpack(bytes, count) {
  const data = JSON.parse(new TextDecoder().decode(bytes));
  if (data.id?.length !== count || data.name?.length !== count) throw new Error("索引条数不符");
  return data;
}

// The same messages can arrive through a local MessagePort when an embedded
// browser forbids Worker creation. Never register a window message handler.
if (typeof document === "undefined") self.onmessage = receive;
export async function receive({data,target}) {
  if (data.type === "startup") {
    target.postMessage({type:"started"});
    return;
  }
  // Keep agent replies off the search channel. They must not replace the
  // user's pending query or alter the visible page, even for concurrent calls.
  if (data.type === "agent") {
    try {
      const {queryCatalog} = await import("./agent-catalog.js");
      data.port.postMessage(queryCatalog(engine,data.job));
    } catch (error) {
      data.port.postMessage({error:error.message});
    } finally {
      data.port.close();
    }
    return;
  }
  try {
    if (data.type === "creditDetail") {
      target.postMessage({type:"creditDetail", id:data.id, credits:engine.creditDetail(data.id)});
      return;
    }
    if (data.type === "resolveCreditEdit") {
      const {credits,terms} = engine.dictionary;
      const {q,role,needle,request} = data;
      try {
        const resolved = credits.resolveEdit(q,terms,role,needle);
        target.postMessage({type:"creditEdit",request,resolved});
      } catch (error) {
        target.postMessage({type:"creditEdit",request,error:error.message});
      }
      return;
    }
    if (data.type === "suggestCredits") {
      const {credits,terms} = engine.dictionary;
      const {q,role,needle,request} = data;
      const choices = credits.suggest(role,needle);
      const to = creditCompletionEnd(q,terms,credits,role,data.to);
      target.postMessage({type:"creditOptions",request,choices,to});
      return;
    }
    if (data.type === "personal") {
      if (data.pairs) addPairs(data.pairs);
      personal = new Map(data.index.map(([label, ids]) => [label,new Set(ids)]));
      engine?.setPersonalIndex(personal);
      return;
    }
    if (data.type === "resolve") {
      const rows = engine?.resolve(data.ids, data.details) ?? [];
      target.postMessage({type:"resolved", request:data.request, rows,
        partial:!engine?.topComplete || (!engine.rest && engine.meta.total > engine.meta.top)});
      return;
    }
    if (data.type === "top") {
      // A retried or duplicate top must not replace an engine that already
      // holds top-tail, rest, boxes, credits or personal data.
      const headCount = data.meta.topHead && data.meta.topHead < data.meta.top ? data.meta.topHead : data.meta.top;
      if (!engine) {
        engine = new Search(unpack(data.bytes, headCount), data.meta, data.terms);
        if (personal) engine.setPersonalIndex(personal);
      }
      target.postMessage({type: "ready", part: "top"});
      if (engine.topComplete) target.postMessage({type: "ready", part: "top-tail"});
      else if (pendingTopTail) {
        const tail = pendingTopTail;
        try {
          engine.extendTop(unpack(tail.bytes, engine.meta.top - engine.topRaw.id.length));
          pendingTopTail = null;
          target.postMessage({type:"ready", part:"top-tail"});
        } catch (error) {
          // Drop the bad tail so a retry downloads fresh bytes, and blame
          // top-tail rather than the top message that triggered the merge.
          pendingTopTail = null;
          target.postMessage({type:"failed", part:"top-tail", error:error.message});
        }
      }
    } else if (data.type === "top-tail") {
      if (!engine) pendingTopTail = data;
      else if (engine.topComplete) target.postMessage({type:"ready", part:"top-tail"});
      else {
        try {
          engine.extendTop(unpack(data.bytes, engine.meta.top - engine.topRaw.id.length));
          target.postMessage({type:"ready", part:"top-tail"});
        } catch (error) {
          target.postMessage({type:"failed", part:"top-tail", attempt:data.attempt, error:error.message});
        }
      }
    } else if (data.type === "rest") {
      const [catalog, extra] = await Promise.all([data.bytes.arrayBuffer(), data.extra?.text()]);
      const rest = unpack(catalog, engine.meta.total - engine.meta.top);
      if (extra != null) rest.extra = JSON.parse(extra);
      engine.complete(rest);
      target.postMessage({type: "ready", part: "rest"});
    } else if (data.type === "boxes") {
      engine.setBoxes(JSON.parse(new TextDecoder().decode(await data.bytes.arrayBuffer())));
      target.postMessage({type: "ready", part: "boxes"});
    } else if (data.type === "credits") {
      // Browsers cache failed module imports. Share a URL within an attempt,
      // but use a fresh one on explicit retry, including in the local fallback.
      if (!creditModule || creditAttempt !== data.attempt) {
        creditAttempt = data.attempt;
        creditModule = loadedCredits ?? (data.attempt > 1
          ? import("./credits.js?retry=" + data.attempt) : import("./credits.js"));
      }
      const [module, text, front] = await Promise.all([
        creditModule, data.bytes.text(), data.front?.text(),
      ]);
      // Blob reads can finish in either order. Never replace a complete index
      // with the optional first batch on a fast connection or a cache hit.
      if (creditAttempt !== data.attempt) return;
      loadedCredits = module;
      if (data.partial && (pendingCredits || engine?.dictionary.credits)) return;
      pendingCredits = new module.Credits(JSON.parse(text), data.meta,
        {front:front && JSON.parse(front), partial:data.partial});
      if (!engine && !data.partial) target.postMessage({type:"creditsParsed",attempt:data.attempt});
    } else queued = data;
    // The smaller dictionary can finish first on a direct link. Announce
    // readiness only when the worker can answer queries and completions.
    if (pendingCredits && engine) {
      engine.setCredits(pendingCredits);
      pendingCredits = null;
      if (!engine.dictionary.credits.partial) target.postMessage({type:"ready", part:"credits"});
    }
  } catch (error) {
    target.postMessage({type: "failed", part: data.type, attempt:data.attempt, error: error.message});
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
