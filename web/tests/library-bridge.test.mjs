import test from "node:test";
import assert from "node:assert/strict";

// Minimal globals for attachLibrary mount; localStorage.getItem returns null so
// no IndexedDB vault import is triggered.
globalThis.document = {
  documentElement: {dataset: {}},
  getElementById: () => ({}),
  addEventListener() {},
  querySelectorAll: () => [],
  head: {append() {}},
  createElement: () => ({}),
};
globalThis.window = {addEventListener() {}};
globalThis.localStorage = {getItem: () => null, setItem() {}, removeItem() {}};

const {attachLibrary} = await import("../library-bridge.js");

function harness(t, {index = "top-head", moreResult = false} = {}) {
  const root = globalThis.document.documentElement;
  root.dataset.index = index;
  const sent = [], app = {
    worker: {postMessage(message) { sent.push(message); }},
    failed: false,
    // Legacy tail getter kept true to prove only more()'s return value governs
    // whether a partial resolve may stay pending.
    get tail() { return true; },
    moreCalls: 0,
    moreResult,
    more() { this.moreCalls++; return this.moreResult; },
    resumeCalls: 0,
    resumeSearch() { this.resumeCalls++; },
  };
  const lib = attachLibrary(app);
  t.after(() => { root.dataset = {}; });
  return {lib, app, root, sent};
}

test("partial resolve settles immediately when more() cannot keep any part in flight", async t => {
  // Scenario: top-tail failed while rest succeeded, so moreIndex() has nothing
  // to load and returns false even though rest keeps legacy tail truthy.
  const {lib, app, sent} = harness(t, {index: "top-head", moreResult: false});
  let done;
  const promise = lib.resolve([201, 999999], true).then(rows => { done = rows; return rows; });
  assert.equal(sent.length, 1);
  const request = sent[0].request;
  lib.resolved({request, rows: [], partial: true});
  const settled = await Promise.race([
    promise,
    new Promise(resolve => setTimeout(() => resolve("TIMEOUT"), 200)),
  ]);
  assert.deepEqual(settled, []);
  assert.deepEqual(done, []);
  assert.equal(app.moreCalls, 1);
  // Job must be removed from jobs so a later ready() does not re-dispatch it.
  lib.ready();
  assert.equal(sent.length, 1);
});

test("partial resolve stays pending only while more() keeps a part in flight, then completes", async t => {
  const {lib, root, sent} = harness(t, {index: "top-head", moreResult: true});
  const partials = [];
  let finished = null;
  const promise = lib.resolve([201, 202], true, rows => partials.push(rows)).then(rows => {
    finished = rows;
    return rows;
  });
  const request = sent[0].request;
  lib.resolved({request, rows: [{id: 201, name: "A"}], partial: true});
  assert.equal(finished, null);
  assert.deepEqual(partials, [[{id: 201, name: "A"}]]);

  // rest arrives first and leaves dataset.index at top-head: ready() must still
  // re-dispatch (force) so newly loaded rest rows can resolve.
  lib.ready();
  assert.equal(sent.length, 2);
  assert.equal(sent[1].request, request);
  lib.resolved({request, rows: [{id: 201, name: "A"}, {id: 202, name: "B"}], partial: true});
  assert.equal(finished, null);

  root.dataset.index = "full";
  lib.resolved({request, rows: [{id: 201, name: "A"}, {id: 202, name: "B"}], partial: false});
  assert.deepEqual(await promise, [{id: 201, name: "A"}, {id: 202, name: "B"}]);
});

test("resolve before any index part is ready resumes search and dispatches once index is ready", async t => {
  const {lib, app, root, sent} = harness(t, {index: "", moreResult: true});
  delete root.dataset.index;
  const promise = lib.resolve([201], true);
  assert.equal(sent.length, 0);
  assert.equal(app.resumeCalls, 1);
  root.dataset.index = "top-head";
  lib.ready();
  assert.equal(sent.length, 1);
  lib.resolved({request: sent[0].request, rows: [{id: 201, name: "A"}], partial: false});
  assert.deepEqual(await promise, [{id: 201, name: "A"}]);
});

test("failed() settles all pending resolve promises and clears them", async t => {
  const {lib, sent} = harness(t, {moreResult: true});
  const a = lib.resolve([1]);
  const b = lib.resolve([2]);
  lib.failed();
  assert.deepEqual(await Promise.all([a, b]), [[], []]);
  lib.ready();
  assert.equal(sent.length, 2);
});
