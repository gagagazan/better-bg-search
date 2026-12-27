import test from "node:test";
import assert from "node:assert/strict";
import {Search, mergeTop} from "../engine.js";
import {sliceTop} from "../build.mjs";

const terms = {
  2023:{title:"合作", english:"Cooperative Game", aliases:["协作"], kind:"mechanic", count:2},
  1039:{title:"策略", english:"Strategy", aliases:[], kind:"category", count:1},
};

const languages = ["Chinese","English"];

function makeCatalog({topCount = 120, head = 40, restCount = 90} = {}) {
  const total = topCount + restCount;
  const editionGroups = [[], [[0]], [[0,1]], [[1]]];
  const makePart = (start, count, shift) => {
    const id = Array.from({length:count}, (_, j) => 500 + (start + j) * 7);
    const column = fn => Array.from({length:count}, (_, j) => fn(start + j));
    return {
      id,
      name: column(i => (i % 3 === 0 ? "卡坦岛 " + i : i % 3 === 1 ? "Catan Variant " + i : "Game " + i)),
      rank: column(i => i % 11 === 0 ? null : i + 1),
      average: column(i => i % 13 === 0 ? null : +(8 - (i % 50) * 0.07).toFixed(2)),
      geek: column(i => 7 + (i % 17) * 0.1),
      votes: column(i => (i * 137) % 5000),
      year: column(i => i % 9 === 0 ? null : 1980 + (i % 45)),
      expansion: column(i => i % 17 === 0 ? null : i % 3 === 0 ? 1 : 0),
      minPlayers: column(i => 1 + (i % 4)),
      maxPlayers: column(i => 2 + (i % 5)),
      minTime: column(i => 20 + (i % 6) * 10),
      time: column(i => i % 12 === 0 ? null : 30 + (i % 8) * 15),
      weight: column(i => i % 7 === 0 ? null : +(1.5 + (i % 25) * 0.1).toFixed(2)),
      weightVotes: column(i => 50 + i),
      recommended: column(i => i % 5 === 0 ? null : [[1,3],[2,4]][i % 2]),
      best: column(i => i % 6 === 0 ? null : [[2,3],[3,4]][i % 2]),
      category: column(i => i % 3 === 0 ? [1039] : []),
      mechanic: column(i => i % 4 === 0 ? [2023] : []),
      age: column(i => 8 + (i % 8)),
      rage: column(i => 6 + (i % 5)),
      ld: column(i => 1 + (i % 4)),
      fewVotes: column(i => i % 8),
      editionRows: column(i => i % 4),
      display: Object.fromEntries(Array.from({length:count}, (_, j) => start + j)
        .filter(i => i % 7 === 2 || i === head - 2 || i === head + 3 || i === topCount - 2)
        .map(i => [i - start, "显示名 卡坦 " + i])),
      alias: Object.fromEntries(Array.from({length:count}, (_, j) => start + j)
        .filter(i => i % 9 === 4 || i === head + 5 || i === head - 1)
        .map(i => [i - start, ["Alias卡坦" + i, "Catan Alias " + i]])),
      stone: Object.fromEntries(Array.from({length:count}, (_, j) => start + j)
        .filter(i => i % 10 === 0).map(i => [i - start, 9000 + i])),
      ...(start === 0 ? {editionGroups} : {}),
      ...(shift ? {} : {}),
    };
  };
  const topFull = makePart(0, topCount, 0);
  topFull.editionGroups = editionGroups;
  const restRaw = makePart(topCount, restCount, 1);
  // Rest rows without separate extra detail (every row has gameplay columns inline).
  restRaw.editionGroups = editionGroups;
  // Compute restTypes: tail expansion (0,1,null) counts.
  const restTypes = [0, 1, 2].map(kind => restRaw.expansion.filter(e => kind === 2 ? e == null : e === kind).length);
  const meta = {total, top:topCount, details:total - 5, boxes:4, restBoxes:1, separateBoxes:true,
    restTypes, missingDetails:[2, head - 1, head + 2], pollPacks:64, editionLanguages:languages};
  const boxesIds = [], counts = [], lengths = [], widths = [], heights = [];
  const boxRows = [1, head - 3, head + 10, topCount + 5];
  for (let i = 0; i < total; i++) {
    if (boxRows.includes(i)) {
      counts.push(1);
      boxesIds.push(500 + i * 7);
      lengths.push(30000 + i); widths.push(20000 + i); heights.push(5000 + i);
    } else counts.push(0);
  }
  const boxes = [counts, boxesIds, lengths, widths, heights];
  const creditRows = Array.from({length:topCount + 50}, (_, i) => ["Person " + (i % 13)]);
  const credits = {
    partial:false, roles:["designer"], columns:{designer:creditRows}, top:topCount,
    attach(target, tail) {
      if (target) target.designer = this.columns.designer.slice(0, this.top);
      if (tail) tail.designer = this.columns.designer.slice(this.top);
    },
    detail(i) { return [this.columns.designer[i] ?? null]; },
  };
  return {topFull, restRaw, meta, head, boxes, credits};
}

const queries = ["", "rp2 60m !x", "卡坦", "卡坦岛", "cuntan", "Catan", "\"卡坦岛\"", "original:Catan",
  "Alias卡坦", "显示名 卡坦", "合作 !x", "策略 rp2", "lang:中文", "长:30.0", "有中文"];
const sorts = ["rank", "-average", "-votes", "time", "year", "-geek"];

function summarize(page) {
  return {count:page.count, unknown:page.unknown, pending:!!page.pending,
    ids:page.rows.map(r => r.id), boxes:page.rows.map(r => r.box),
    editions:page.rows.map(r => r.editionLanguages)};
}

function permutations(list) {
  if (list.length <= 1) return [list];
  return list.flatMap((item, i) => permutations(list.slice(0, i).concat(list.slice(i + 1)))
    .map(rest => [item, ...rest]));
}

test("sliceTop and mergeTop round-trip rows, sparse maps and shared edition dictionary", () => {
  const {topFull} = makeCatalog();
  const head = sliceTop(topFull, 0, 40), tail = sliceTop(topFull, 40, topFull.id.length);
  assert.equal(head.id.length, 40);
  assert.equal(tail.id.length, 80);
  assert.equal("editionGroups" in tail, false);
  assert.deepEqual(mergeTop(head, tail), topFull);
  // Mutating the merged result must not touch input slices' shared arrays.
  assert.notEqual(mergeTop(head, tail).id, head.id);
});

test("extendTop is a no-op on an unsplit or already complete top", () => {
  const {topFull, meta} = makeCatalog();
  const cleanMeta = {...meta, topHead:undefined};
  const full = new Search(structuredClone(topFull), cleanMeta, terms);
  const before = full.top;
  full.extendTop(sliceTop(topFull, 40, 120));
  assert.equal(full.top, before);
  assert.equal(full.top.id.length, meta.top);
});

for (const order of permutations(["top", "top-tail", "rest"])) {
  test("split top equals one-piece index for arrival order " + order.join(" -> ") + " with credits/boxes before or after", () => {
    const {topFull, restRaw, meta, head, boxes, credits} = makeCatalog();
    const cleanMeta = {...meta, topHead:undefined};
    // Reference engine with unsplit top and boxes+credits loaded after complete().
    const ref = new Search(structuredClone(topFull), cleanMeta, terms);
    ref.complete(structuredClone(restRaw));
    ref.setBoxes(structuredClone(boxes));
    ref.setCredits(credits);

    for (const sidecarsEarly of [false, true]) {
      const index = new Search(sliceTop(structuredClone(topFull), 0, head), {...meta, topHead:head}, terms);
      assert.equal(index.topComplete, false);
      let topDone = false, tailDone = false, restDone = false;
      if (sidecarsEarly) { index.setCredits(credits); index.setBoxes(structuredClone(boxes)); }
      for (const step of order) {
        if (step === "top") { topDone = true; } // head already in constructor
        if (step === "top-tail") { index.extendTop(structuredClone(sliceTop(topFull, head, meta.top))); tailDone = true; }
        if (step === "rest") { index.complete(structuredClone(restRaw)); restDone = true; }
        if (sidecarsEarly || step === order[order.length - 1]) {
          index.setCredits(credits);
          index.setBoxes(structuredClone(boxes));
        }
        // Stage-matched unsplit reference: once the full top prefix is loaded,
        // behaviour must equal an unsplit index with the same loaded sidecars.
        const refStage = index.topComplete ? new Search(structuredClone(topFull), cleanMeta, terms) : null;
        if (refStage && index.rest) refStage.complete(structuredClone(restRaw));
        if (refStage && index.dictionary.credits) refStage.setCredits(credits);
        if (refStage && index.loadedBoxes) refStage.setBoxes(structuredClone(boxes));
        // Exercise caches at every intermediate state (orders, result cache, position WeakMap).
        for (const q of queries) for (const sort of ["rank", "-average"]) {
          const page = index.page({q, sort});
          if (!index.topComplete) assert.equal(page.pending, true, "head-only state stays pending: " + q + " " + sort);
          else {
            const expected = refStage.page({q, sort});
            assert.equal(page.pending, expected.pending, "top-complete pending " + q + " " + sort);
            if (!expected.pending && !expected.waitingForBoxes && !expected.waitingForCredits)
              assert.deepEqual(summarize(page), summarize(expected), "top-complete stage " + q + " " + sort);
          }
          // Populate position() WeakMap cache on the current top object.
          index.resolve([topFull.id[1]], true);
          if (index.dictionary.credits) index.creditDetail(topFull.id[1]);
        }
      }
      assert.ok(topDone && tailDone && restDone && index.topComplete && index.rest);
      assert.deepEqual(index.top.id, ref.top.id);
      assert.deepEqual(index.top.lower, ref.top.lower);
      assert.deepEqual(index.top.search, ref.top.search);
      assert.deepEqual(index.top.display, ref.top.display);
      assert.deepEqual(index.top.designer, ref.top.designer);

      // Compare non-partial queries across pages and sorts.
      for (const q of queries) for (const sort of sorts) {
        for (const pageNo of [1, 2, 5]) {
          const a = index.page({q, sort, page:pageNo});
          const b = ref.page({q, sort, page:pageNo});
          if (a.waitingForBoxes || b.waitingForBoxes || a.waitingForCredits || b.waitingForCredits) continue;
          assert.deepEqual(summarize(a), summarize(b), q + " " + sort + " p" + pageNo + " (" + order + ")");
          assert.equal(a.pending, false);
        }
      }
      // Random sampling pool matches reference (seeded Math.random).
      const origRandom = Math.random;
      try {
        Math.random = () => 0.4242;
        for (const q of ["rp2 60m !x", "卡坦", "合作"]) {
          const a = index.page({q, random:true});
          const b = ref.page({q, random:true});
          assert.deepEqual(summarize(a), summarize(b), "random " + q);
        }
      } finally { Math.random = origRandom; }

      // Resolve and creditDetail across head, top-tail and rest, including WeakMap cache reuse.
      const allIds = [...topFull.id, ...restRaw.id];
      const sample = [topFull.id[0], topFull.id[5], topFull.id[head], topFull.id[head + 3],
        topFull.id[meta.top - 1], restRaw.id[0], restRaw.id[restRaw.id.length - 1], 999999];
      assert.deepEqual(index.resolve(sample, true), ref.resolve(sample, true));
      assert.deepEqual(index.resolve(allIds, false), ref.resolve(allIds, false));
      for (const id of sample) assert.deepEqual(index.creditDetail(id), ref.creditDetail(id), "creditDetail " + id);
    }
  });
}

test("extendTop keeps setBoxes data and waitingForBoxes state correct when boxes never arrive", () => {
  const {topFull, restRaw, meta, head, boxes} = makeCatalog();
  const cleanMeta = {...meta, topHead:undefined};
  const ref = new Search(structuredClone(topFull), cleanMeta, terms);
  ref.complete(structuredClone(restRaw));

  // Without setBoxes: top.box starts null (meta.boxes > meta.restBoxes) and must stay null after extendTop.
  const idx = new Search(sliceTop(structuredClone(topFull), 0, head), {...meta, topHead:head}, terms);
  assert.equal(idx.top.box, null);
  idx.extendTop(structuredClone(sliceTop(topFull, head, meta.top)));
  assert.equal(idx.top.box, null);
  const boxQuery = "长>=30 宽>=20";
  idx.complete(structuredClone(restRaw));
  const a = idx.page({q:boxQuery});
  assert.equal(a.waitingForBoxes, true);
  assert.equal(a.pending, true);

  // With setBoxes arriving after extendTop: matches reference with setBoxes.
  const refB = new Search(structuredClone(topFull), cleanMeta, terms);
  refB.complete(structuredClone(restRaw));
  refB.setBoxes(structuredClone(boxes));
  idx.setBoxes(structuredClone(boxes));
  assert.deepEqual(summarize(idx.page({q:boxQuery, sort:"-average"})), summarize(refB.page({q:boxQuery, sort:"-average"})));
  assert.deepEqual(summarize(idx.page({q:"", sort:"-average"})), summarize(refB.page({q:"", sort:"-average"})));
});

test("full-permutation order cache built during head-only stage is rebuilt after extendTop (>=30000 hits)", () => {
  const topCount = 32000, head = 2000, restCount = 31000;
  const makeBig = (start, n) => ({
    id:Array.from({length:n}, (_, j) => start + j + 1),
    name:Array.from({length:n}, (_, j) => "Game " + (start + j)),
    average:Array.from({length:n}, (_, j) => ((start + j) * 37 % 900) / 100 + (j % 5 === 0 ? 1 : 0)),
    year:Array.from({length:n}, (_, j) => 1980 + ((start + j) % 40)),
    rank:Array.from({length:n}, (_, j) => start + j + 1),
    expansion:Array.from({length:n}, () => 0),
    alias:{}, stone:{}, box:{},
  });
  const fullTop = mergeTop(makeBig(0, head), makeBig(head, topCount - head));
  const restBig = makeBig(topCount, restCount);
  const meta = {top:topCount, total:topCount + restCount, topHead:head, restTypes:[1,0,0], missingDetails:[]};
  const cleanMeta = {...meta, topHead:undefined};
  const ref = new Search(structuredClone(fullTop), cleanMeta, terms);
  ref.complete(structuredClone(restBig));

  const idx = new Search(makeBig(0, head), meta, terms);
  idx.complete(structuredClone(restBig)); // rest arrives before top-tail
  for (const sort of ["-average", "year", "rank"]) {
    const partial = idx.page({q:"Game", sort});
    assert.equal(partial.pending, true);
  }
  // Extend tail and confirm cached permutations are rebuilt and match reference.
  const tailBig = makeBig(head, topCount - head);
  idx.extendTop(tailBig);
  assert.equal(idx.topComplete, true);
  for (const sort of ["-average", "-average", "year", "year", "rank"]) {
    const want = ref.page({q:"Game", sort});
    const got = idx.page({q:"Game", sort});
    assert.equal(got.count, want.count);
    assert.deepEqual(got.rows.map(r => r.id), want.rows.map(r => r.id), sort);
  }
  // Also compare full permutation order arrays directly via an internal page with large page size.
  for (const sort of ["-average", "year"]) {
    const hitsA = idx.search("Game", sort).hits, hitsB = ref.search("Game", sort).hits;
    assert.deepEqual(Array.from(hitsA), Array.from(hitsB), "hits order " + sort);
  }
});

test("needRest matches complete-top needRest so head-only never forces rest early", () => {
  const {topFull, meta, head, restRaw} = makeCatalog();
  const cleanMeta = {...meta};
  const headData = sliceTop(topFull, 0, head), tailData = sliceTop(topFull, head, topFull.id.length);
  // Without rest loaded, a head-only index must ask for rest only when the
  // complete-top index would ask for rest (never merely because top-tail is missing).
  const idx = new Search(structuredClone(headData), {...meta, topHead:head}, terms);
  const ref = new Search(structuredClone(topFull), cleanMeta, terms);
  assert.equal(idx.topComplete, false);
  assert.equal(ref.topComplete, true);
  for (const stage of ["head", "top"]) {
    if (stage === "top") {
      idx.extendTop(structuredClone(tailData));
      assert.equal(idx.topComplete, true);
    }
    for (const q of ["", ...queries.filter(Boolean)]) {
      for (const sort of ["rank", "-average"]) {
        const base = ref.page({q, sort});
        const got = idx.page({q, sort});
        if (got.waitingForBoxes || got.waitingForCredits) {
          assert.equal(got.waitingForBoxes, base.waitingForBoxes);
          assert.equal(got.waitingForCredits, base.waitingForCredits);
          continue;
        }
        assert.equal(got.needRest, base.needRest, stage + " needRest " + q + " " + sort);
        assert.equal(got.pending, stage === "head" ? true : base.pending, stage + " pending " + q + " " + sort);
      }
    }
  }
  // Fresh head-only home neither forces rest nor reports itself complete.
  const home = new Search(structuredClone(headData), {...meta, topHead:head}, terms).page({q:"", sort:"rank"});
  assert.equal(home.needRest, false);
  assert.equal(home.pending, true);
  // When parallel rest overtakes top-tail, needRest still equals complete-top needRest.
  const racing = new Search(structuredClone(headData), {...meta, topHead:head}, terms);
  racing.complete(structuredClone(restRaw));
  const refWithRest = new Search(structuredClone(topFull), cleanMeta, terms);
  refWithRest.complete(structuredClone(restRaw));
  assert.equal(racing.topComplete, false);
  for (const page of [1, 2, 5, 10]) {
    for (const q of ["", ...queries.filter(Boolean)]) {
      for (const sort of ["rank", "-average"]) {
        const got = racing.page({q, sort, page}), base = refWithRest.page({q, sort, page});
        if (got.waitingForBoxes || got.waitingForCredits || base.waitingForBoxes || base.waitingForCredits) continue;
        assert.equal(got.needRest, base.needRest, "rest-first needRest " + page + " " + q + " " + sort);
      }
    }
  }
});
