import test from "node:test";
import assert from "node:assert/strict";
import {register} from "../webmcp.js";

function harness({split = true, replies} = {}) {
  const savedDoc = globalThis.document, savedLoc = globalThis.location;
  const dataset = {};
  globalThis.document = {documentElement:{dataset}};
  globalThis.location = {origin:"https://example.org", pathname:"/"};
  const failures = new Set(), loads = [], tools = {};
  const urls = {top:"./top.json",rest:"./rest.json",boxes:"./boxes.json"};
  if (split) urls["top-tail"] = "./top-tail.json";
  let call = 0;
  const worker = {postMessage(msg) {
    const reply = replies ? replies[Math.min(call++, replies.length - 1)] : {count:7,unknown:0,page:1,pages:1,rows:[]};
    queueMicrotask(() => msg.port.postMessage(reply));
  }};
  const report = register({registerTool(tool) { tools[tool.name] = tool; }},
    {worker, load:(part,prio) => loads.push([part,prio]), failures, urls, library:{previewImport:async()=>{}}});
  const within = ms => new Promise((_, reject) => setTimeout(() => reject(new Error("ready hung")), ms));
  return {
    dataset, failures, loads,
    tick:() => new Promise(r => setTimeout(r, 0)),
    search:async () => { await Promise.resolve(); await Promise.resolve(); return Promise.race([tools.bbgs_search.execute({query:"Ark"}), within(1500)]); },
    emit(part, ok) { report(part, ok); },
    cleanup() { globalThis.document = savedDoc; globalThis.location = savedLoc; },
  };
}

test("WebMCP register waits for full top and rest under split-top arrival orders", async () => {
  // Normal order: head -> top-tail -> rest, with redundant rest-ready reports.
  {
    const h = harness();
    try {
      const pending = h.search();
      await h.tick();
      assert.ok(h.loads.some(([p]) => p === "top"));
      assert.ok(h.loads.some(([p]) => p === "top-tail"), "top ready request also pulls top-tail");
      await new Promise(r => setTimeout(r, 20));
      // Simulate app.js: update dataset.index first, then report.
      h.dataset.index = "top-head";
      h.emit("top", true);
      await new Promise(r => setTimeout(r, 10));
      h.dataset.index = "top";
      h.emit("top-tail", true);
      await new Promise(r => setTimeout(r, 10));
      let done = false;
      pending.then(() => { done = true; });
      await new Promise(r => setTimeout(r, 10));
      assert.equal(done, false, "must not answer on top alone");
      h.dataset.index = "full";
      h.emit("rest", true);
      const result = await pending;
      assert.equal(result.count, 7);
    } finally { h.cleanup(); }
  }
  // Reverse order: rest arrives before head, then head, then top-tail completes index=full.
  {
    const h = harness();
    try {
      const pending = h.search();
      await h.tick();
      // Rest arrives first: app.js updateIndexState leaves dataset.index unset.
      h.emit("rest", true);
      await new Promise(r => setTimeout(r, 10));
      h.dataset.index = "top-head";
      h.emit("top", true);
      await new Promise(r => setTimeout(r, 10));
      h.dataset.index = "full";
      h.emit("top-tail", true);
      const result = await pending;
      assert.equal(result.count, 7);
    } finally { h.cleanup(); }
  }
  // top-tail failure rejects a pending full-catalog wait instead of hanging.
  {
    const h = harness();
    try {
      const pending = h.search();
      await h.tick();
      h.dataset.index = "top-head";
      h.emit("top", true);
      h.failures.add("top-tail");
      h.emit("top-tail", false);
      const result = await pending;
      assert.equal(result.error, "目录加载失败，请在页面重试。");
    } finally { h.cleanup(); }
  }
  // Unsplit top keeps working with index=top.
  {
    const h = harness({split:false});
    try {
      const pending = h.search();
      await h.tick();
      h.dataset.index = "top";
      h.emit("top", true);
      h.dataset.index = "full";
      h.emit("rest", true);
      const result = await pending;
      assert.equal(result.count, 7);
    } finally { h.cleanup(); }
  }
  // run's need loop (sidecar parts such as boxes) resolves when dataset boxes flips to ready.
  {
    const h = harness({replies:[{need:"boxes"}, {count:3,unknown:0,page:1,pages:1,rows:[]}]});
    try {
      const pending = h.search();
      await h.tick();
      h.dataset.index = "full";
      h.emit("rest", true);
      await new Promise(r => setTimeout(r, 20));
      h.dataset.boxes = "ready";
      h.emit("boxes", true);
      const result = await pending;
      assert.equal(result.count, 3);
    } finally { h.cleanup(); }
  }
});
