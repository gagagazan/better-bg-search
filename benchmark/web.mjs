// Compare the real static UI with benchmark/run.mjs under identical CDP profiles.
// Inject paint probes only in Playwright, never in the shipped page.
import {chromium} from "playwright";
import assert from "node:assert/strict";
import {existsSync, mkdirSync, readFileSync} from "node:fs";
import {install, reference, stats} from "./ui-probe.mjs";
import {readFile, writeFile} from "node:fs/promises";
import {cpus} from "node:os";
import {DatabaseSync} from "node:sqlite";
import {execFileSync} from "node:child_process";
import {dirname, join} from "node:path";
import {parseArgs} from "node:util";
import {serve} from "../web/serve.mjs";

const {values: opts, positionals:[archive = ".benchmark/archive"]} = parseArgs({
  allowPositionals:true, options:{smoke:{type:"boolean"}, manifest:{type:"string"},
    "no-build":{type:"boolean"}, dist:{type:"string"}, "sample-dir":{type:"string"},
    datasets:{type:"string"}, out:{type:"string"}},
});
const {smoke, manifest} = opts;
const noBuild = !!opts["no-build"];
const distDir = opts.dist || "dist";
const sampleDir = opts["sample-dir"] || ".benchmark/web-sample";
const datasetNames = opts.datasets ? opts.datasets.split(",") : ["catalog", "sample", "live"];
const outFile = opts.out || (".benchmark/web" + (smoke ? "-smoke" : "") + ".json");
const runs = smoke ? 2 : 20, changes = smoke ? 6 : 100;
const profiles = {desktop:{width:1366,height:768}, mobile:{width:390,height:844}};
const pair = "推荐人数:2 时长<=60 !扩展";
const queries = {
  catalog: ["", "原名:the", "原名:the 评分>=7", "原名:dragon 评分>=7", "原名:dragon 评分>=8", "评分>=8", ""],
  sample: [pair, "最佳人数:2 时长<=60 !扩展", "最佳人数:2 时长<=90 !扩展",
    "最佳人数:2 时长<=90", "推荐人数:2 时长<=90", "推荐人数:2 时长<=60", pair],
};
queries.live = queries.sample;

function readConfig(dir) {
  const html = readFileSync(join(dir, "index.html"), "utf8");
  return JSON.parse(html.match(/<script id="config" type="application\/json">([\s\S]*?)<\/script>/)[1]);
}

// Concatenate physical top + top-tail columns for the oracle (independent of engine.js).
function mergeParts(a, b) {
  const out = {...a}, offset = a.id.length;
  const shared = new Set(["editionGroups", "editionLabels", "editionOrder"]);
  for (const key of Object.keys(b)) {
    if (shared.has(key)) continue;
    const x = a[key], y = b[key];
    if (Array.isArray(x) || Array.isArray(y)) out[key] = (x || []).concat(y || []);
    else if ((x && typeof x === "object") || (y && typeof y === "object")) {
      const merged = Object.assign({}, x || {});
      for (const [k, v] of Object.entries(y || {})) merged[Number(k) + offset] = v;
      out[key] = merged;
    }
  }
  return out;
}

function expected(dataset) {
  const rows = [];
  if (dataset === "live") {
    const {meta, urls} = readConfig(distDir);
    const data = name => JSON.parse(readFileSync(join(distDir, urls[name].replace(/^\.\//, ""))));
    const top = urls["top-tail"] ? mergeParts(data("top"), data("top-tail")) : data("top");
    const rest = data("rest");
    if (urls["rest-extra"]) rest.extra = data("rest-extra");
    assert.equal(top.id.length, meta.top);
    const live = reference(top, rest);
    live.push(live[0]);
    assert.deepEqual(live.map(row => row.q), queries.live);
    return live;
  }
  const db = new DatabaseSync(join(archive, dataset + ".sqlite"), {readOnly:true});
  try {
    for (const q of queries[dataset]) {
      let result;
      if (dataset === "sample") {
        const field = q.startsWith("最佳") ? "best_two" : "recommended_two";
        const filter = field + "=1 AND max_minutes BETWEEN 1 AND " + (q.includes("90") ? 90 : 60) +
          (q.includes("!扩展") ? " AND is_expansion=0" : "");
        result = db.prepare("SELECT id FROM games JOIN details USING(id) WHERE " + filter +
          " ORDER BY rank IS NULL,rank,id").all();
      } else {
        const term = q.match(/原名:(\w+)/)?.[1] ?? "";
        const score = Number(q.match(/>=(\d+)/)?.[1] ?? 0);
        result = db.prepare("SELECT id FROM games WHERE instr(lower(name),?) AND (?=0 OR average>=?)" +
          " ORDER BY rank IS NULL,rank,id").all(term, score, score);
      }
      rows.push({count:result.length, ids:result.slice(0,20).map(r => r.id)});
    }
  } finally { db.close(); }
  return rows;
}

async function measure(browser, url, dataset, profile) {
  const oracle = expected(dataset);
  const mobile = profile === "mobile", viewport = profiles[profile];
  const cold = [], warm = [], ready = [], cachedReady = [], full = [], cachedFull = [], input = [];
  const boxes = [], cachedBoxes = [], coldBytes = [], warmBytes = [];
  const settings = queries[dataset];
  const target = url + (settings[0] ? "#q=" + encodeURIComponent(settings[0]) : "");
  for (let run = 0; run < runs; run++) {
    const ctx = await browser.newContext({viewport, isMobile:mobile, hasTouch:mobile});
    const page = await ctx.newPage();
    const issues = [];
    page.on("pageerror", e => issues.push(e.message));
    page.on("console", e => { if (["error","warning"].includes(e.type())) issues.push(e.text()); });
    await page.addInitScript(install);
    try {
      if (mobile) {
        const dev = await ctx.newCDPSession(page);
        await dev.send("Emulation.setCPUThrottlingRate", {rate:4});
        await dev.send("Network.emulateNetworkConditions", {offline:false, latency:80,
          downloadThroughput:1250000, uploadThroughput:1250000});
      }
      async function result(seq, idx) {
        const handle = await page.waitForFunction(seq => window.probe?.result?.seq === seq ? window.probe.result : null, seq);
        const data = await handle.jsonValue();
        await handle.dispose();
        assert.equal(data.count, oracle[idx].count, settings[idx]);
        assert.deepEqual(data.ids, oracle[idx].ids.slice(0,20), settings[idx]);
        if (dataset === "live") assert.equal(data.unknown, oracle[idx].unknown, settings[idx]);
        return data.elapsed;
      }
      for (const cached of [false,true]) {
        if (cached) await page.goto("about:blank");
        await page.goto(target, {waitUntil:"commit"});
        const firstResult = await result(1,0);
        await page.waitForFunction(() => window.probe?.first && window.probe?.full &&
          (!JSON.parse(document.getElementById("config").textContent).urls.boxes || document.documentElement.dataset.boxes === "ready"));
        const data = await page.evaluate(() => ({
          ...window.probe,
          sizes:performance.getEntriesByType("resource").filter(e=>/\/(top(?:-tail)?|rest(?:-extra)?|terms|boxes)\./.test(e.name)).map(e=>e.transferSize),
          files:Object.keys(JSON.parse(document.getElementById("config").textContent).urls)
            .filter(key=>["top","top-tail","terms","rest","rest-extra","boxes"].includes(key)).length
        }));
        assert.equal(data.sizes.length, data.files);
        assert.ok(data.sizes.every(n => cached ? n === 0 : n > 0), JSON.stringify(data.sizes));
        (cached ? warm : cold).push(data.first);
        (cached ? cachedReady : ready).push(firstResult);
        (cached ? cachedFull : full).push(data.full);
        (cached ? warmBytes : coldBytes).push(data.sizes.reduce((a, b) => a + b, 0));
        if (data.boxes) (cached ? cachedBoxes : boxes).push(data.boxes);
      }
      if (run === runs-1) {
        // No service can answer the next 100 searches.
        await ctx.setOffline(true);
        for (let i = 0; i < changes; ++i) {
          const index = i % (settings.length - 1) + 1;
          await page.locator("#query").fill(settings[index]);
          input.push(await result(i+2, index));
        }
      }
      assert.deepEqual(issues, []);
    } finally { await ctx.close(); }
  }
  return {dataset, profile, cold:stats(cold), warm:stats(warm), ready:stats(ready), cachedReady:stats(cachedReady),
    full:stats(full), cachedFull:stats(cachedFull), input:stats(input), coldBytes:stats(coldBytes), warmBytes:stats(warmBytes),
    ...(boxes.length ? {boxes:stats(boxes), cachedBoxes:stats(cachedBoxes)} : {})};
}

if (!noBuild) {
  execFileSync(process.execPath, ["web/build.mjs", ...(manifest ? ["--manifest", manifest] : [])], {stdio:"inherit"});
  execFileSync(process.execPath, ["web/build.mjs", "--sample", join(archive,"sample.sqlite")], {stdio:"inherit"});
}
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE || undefined});
const results = {browser:browser.version(), host:cpus()[0].model, runs:[]};
try {
  for (const dataset of ["catalog", "sample", "live"].filter(name => datasetNames.includes(name))) {
    const server = await serve(dataset === "sample" ? sampleDir : distDir);
    const url = "http://127.0.0.1:" + server.address().port + "/";
    try {
      for (const profile of Object.keys(profiles)) {
        const row = await measure(browser, url, dataset, profile);
        results.runs.push(row);
        console.log(JSON.stringify(row));
      }
    } finally { server.close(); }
  }
  const webDistPath = join(dirname(distDir), ".benchmark/web-dist.json");
  if (existsSync(webDistPath)) results.sizes = JSON.parse(await readFile(webDistPath, "utf8")).sizes;
  mkdirSync(dirname(outFile), {recursive:true});
  await writeFile(outFile, JSON.stringify(results, null, 2) + "\n");
} finally { await browser.close(); }
