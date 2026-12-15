import {readFile, writeFile} from "node:fs/promises";
import {createServer} from "node:http";
import {availableParallelism, cpus, platform, release, arch} from "node:os";
import {join, resolve} from "node:path";
import {DatabaseSync} from "node:sqlite";
import {chromium} from "playwright";

const directory = resolve(process.argv[2] ?? ".benchmark");
const smoke = process.argv[3] === "--smoke";
const openRuns = smoke ? 2 : 20;
const interactionRuns = smoke ? 6 : 100;
const manifest = JSON.parse(await readFile(join(directory, "data.json"), "utf8"));
const wasmDir = new URL("../node_modules/sql.js/dist/", import.meta.url);

const resources = new Map();
async function resource(path, file, type, encoding) {
  const body = await readFile(file);
  const headers = {
    "Content-Type": type,
    "Content-Length": body.length,
    "Cache-Control": path === "/" ? "no-cache" : "public, max-age=86400, immutable",
  };
  if (encoding) headers["Content-Encoding"] = encoding;
  resources.set(path, {headers, body});
}

await Promise.all([
  resource("/", new URL("index.html", import.meta.url), "text/html; charset=utf-8"),
  ...["page.mjs", "search.js"].map((file) =>
    resource("/" + file, new URL(file, import.meta.url), "text/javascript; charset=utf-8")),
  resource("/sql-wasm-browser.js", new URL("sql-wasm-browser.js", wasmDir), "text/javascript"),
  resource("/sql-wasm-browser.wasm", new URL("sql-wasm-browser.wasm", wasmDir), "application/wasm"),
  ...["catalog", "sample"].map((name) =>
    resource("/" + name + ".sqlite", join(directory, name + ".sqlite.br"), "application/vnd.sqlite3", "br")),
]);

const server = createServer((request, response) => {
  const path = request.url.split("?")[0];
  if (path === "/favicon.ico") {
    response.writeHead(204).end();
    return;
  }
  const resource = resources.get(path);
  if (!resource || request.method !== "GET") {
    response.writeHead(404).end();
    return;
  }
  response.writeHead(200, resource.headers).end(resource.body);
});

const profiles = {
  desktop: {width: 1366, height: 768, cpu: 1, latency: 0, mbps: null},
  mobile: {width: 390, height: 844, cpu: 4, latency: 80, mbps: 10},
};
const settings = {
  catalog: [
    {name: "", rating: 0},
    {name: "the", rating: 0},
    {name: "the", rating: 7},
    {name: "dragon", rating: 7},
    {name: "dragon", rating: 8},
    {name: "", rating: 8},
    {name: "", rating: 0},
  ],
  sample: [
    {players: "recommended", minutes: 60, exclude: true},
    {players: "best", minutes: 60, exclude: true},
    {players: "best", minutes: 90, exclude: true},
    {players: "best", minutes: 90, exclude: false},
    {players: "recommended", minutes: 90, exclude: false},
    {players: "recommended", minutes: 60, exclude: false},
    {players: "recommended", minutes: 60, exclude: true},
  ],
};

function oracle(dataset) {
  const db = new DatabaseSync(join(directory, dataset + ".sqlite"), {readOnly: true});
  try {
    if (dataset === "sample") {
      const rows = db.prepare("SELECT * FROM games LEFT JOIN details USING (id) ORDER BY rank IS NULL, rank, id").all();
      return settings.sample.map(({players, minutes, exclude}) => {
        const matches = rows.filter((row) =>
          row[players + "_two"] === 1 && row.max_minutes > 0 && row.max_minutes <= minutes
          && (!exclude || row.is_expansion === 0));
        return {count: matches.length, ids: matches.slice(0, 20).map(({id}) => id)};
      });
    }
    const rows = db.prepare("SELECT * FROM games ORDER BY rank IS NULL, rank, id").all();
    return settings.catalog.map(({name, rating}) => {
      const matches = rows.filter((row) =>
        row.name.toLowerCase().includes(name) && (!rating || row.average >= rating));
      return {count: matches.length, ids: matches.slice(0, 20).map(({id}) => id)};
    });
  } finally {
    db.close();
  }
}

async function measurement(page, sequence, expected) {
  const handle = await page.waitForFunction((sequence) => {
    const state = document.body.dataset;
    if (state.error) throw new Error(document.querySelector("#status").textContent);
    const measurement = JSON.parse(state.measurement ?? "null");
    return measurement?.sequence === sequence ? measurement : null;
  }, sequence);
  const value = await handle.jsonValue();
  await handle.dispose();
  if (value.count !== expected.count || JSON.stringify(value.ids) !== JSON.stringify(expected.ids)) {
    throw new Error("Browser results differ from independent filter at sequence " + sequence);
  }
  if (await page.locator("#results li").count() !== expected.ids.length
      || await page.locator("#status").innerText() !== expected.count + " 款匹配") {
    throw new Error("Browser results differ from rendered list at sequence " + sequence);
  }
  return value;
}

async function change(page, before, after) {
  const [field] = Object.keys(after).filter((key) => after[key] !== before[key]);
  const input = page.locator('[name="' + field + '"]');
  if (field === "players") {
    await input.selectOption(after[field]);
  } else if (field === "exclude") {
    await input.setChecked(after[field]);
  } else {
    await input.fill(String(after[field]));
  }
}

function stats(values) {
  values.sort((left, right) => left - right);
  const middle = Math.floor(values.length / 2);
  const median = values.length % 2 ? values[middle] : (values[middle - 1] + values[middle]) / 2;
  return {n: values.length, median, p95: values[Math.ceil(values.length * 0.95) - 1]};
}

async function measure(browser, url, dataset, profile) {
  const expected = oracle(dataset);
  const cold = [], warm = [], inputs = [], sql = [];
  for (let run = 0; run < openRuns; run++) {
    const context = await browser.newContext({
      viewport: {width: profile.width, height: profile.height},
      isMobile: Boolean(profile.mbps),
      hasTouch: Boolean(profile.mbps),
    });
    try {
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("console", (message) => {
        if (message.type() === "error") errors.push(message.text());
      });
      const cdp = await context.newCDPSession(page);
      if (profile.mbps) {
        await cdp.send("Emulation.setCPUThrottlingRate", {rate: profile.cpu});
        const bytesPerSecond = profile.mbps * 1_000_000 / 8;
        await cdp.send("Network.emulateNetworkConditions", {
          offline: false,
          latency: profile.latency,
          downloadThroughput: bytesPerSecond,
          uploadThroughput: bytesPerSecond,
        });
      }
      await page.goto(url + "?dataset=" + dataset, {waitUntil: "commit"});
      const first = await measurement(page, 1, expected[0]);
      if (!(first.indexTransfer > 0)) throw new Error("Cold navigation did not transfer the index");
      cold.push(first.elapsed);

      await page.goto("about:blank");
      await page.goto(url + "?dataset=" + dataset, {waitUntil: "commit"});
      const second = await measurement(page, 1, expected[0]);
      if (second.indexTransfer !== 0) throw new Error("Warm navigation did not reuse the index cache");
      warm.push(second.elapsed);

      if (run === openRuns - 1) {
        const queries = settings[dataset];
        let previous = queries[0];
        for (let index = 0; index < interactionRuns; index++) {
          const queryIndex = index % (queries.length - 1) + 1;
          const next = queries[queryIndex];
          await change(page, previous, next);
          const updated = await measurement(page, index + 2, expected[queryIndex]);
          previous = next;
          inputs.push(updated.elapsed);
          sql.push(updated.sql);
        }
        if (process.env.BENCHMARK_SCREENSHOTS) {
          await page.screenshot({path: join(directory, dataset + "-" + (profile.mbps ? "mobile" : "desktop") + ".png")});
        }
      }
      if (errors.length) throw new Error(errors.join("\n"));
    } finally {
      await context.close();
    }
  }
  return {cold: stats(cold), warm: stats(warm), input: stats(inputs), sql: stats(sql)};
}

function report(result) {
  const {source, snapshot_date, catalog_sha256, snapshots, details} = manifest;
  const number = (value) => value.toLocaleString("en-US");
  const bytes = (value) => number(value) + " B";
  const cell = ({median, p95}) => median.toFixed(1) + " / " + p95.toFixed(1);
  const lines = [
    "# BGG 搜索基线", "",
    "数据来源为 **" + source + "**。快照日期为 " + (snapshot_date ?? "未知") + "。",
    "输入 SHA-256 为 \`" + catalog_sha256 + "\`。", "",
    "## 索引大小", "",
    "| 索引 | 条目 | SQLite | Brotli q11 | 平均压缩字节/条 |",
    "| --- | ---: | ---: | ---: | ---: | ---: |",
  ];
  for (const [key, label] of [["catalog", "目录"], ["sample_base", "样本基础字段"], ["sample", "样本含详情"]]) {
    const row = snapshots[key];
    lines.push("| " + [label, number(row.rows), bytes(row.raw_bytes), bytes(row.brotli_bytes), row.brotli_bytes_per_row].join(" | ") + " |");
  }
  const delta = snapshots.sample.brotli_bytes - snapshots.sample_base.brotli_bytes;
  lines.push("", "样本加入详情后的压缩体积变化为 " + bytes(delta) + "。"
    + " 页面、脚本和 WASM 合计 " + bytes(result.appBytes) + "（此基准按原始大小发送）。", "",
    "## 双人、60 分钟内、排除扩展", "",
    "收到详情 " + details.received + " / " + details.requested + " 款。"
      + " 最佳人数可判定 " + details.coverage.best_two + " 款，推荐人数可判定 " + details.coverage.recommended_two
      + " 款，最长时长已知 " + details.coverage.max_minutes + " 款，条目类型已知 " + details.coverage.is_expansion + " 款。",
    "", "| 条件 | 匹配 | 不匹配 | 资料不足 | 能判断 |",
    "| --- | ---: | ---: | ---: | ---: |");
  for (const [key, label] of [["recommended", "推荐双人"], ["best", "最佳双人"]]) {
    const row = details.filters[key];
    lines.push("| " + [label, row.match, row.no_match, row.unknown, row.decidable].join(" | ") + " |");
  }
  for (const failure of details.failures) lines.push("", "详情读取中断：" + failure + "。");
  lines.push("", "## 浏览器延迟", "",
    "单位为毫秒，每格为中位数 / P95。每组测 " + openRuns + " 次冷启动、" + openRuns
      + " 次缓存启动和 " + interactionRuns + " 次交互。启动从导航计时，交互从输入事件计时，两者均等到结果更新后的绘制机会。",
    "", result.host + "，Chromium " + result.browser
      + "，本地 HTTP。同一机器模拟手机视口 390×844、页面主线程 CPU 4 倍降速、10 Mbps 下载、80 ms 延迟。SQL 在 Worker 执行，移动模拟仍使用本机 Worker。",
    "", "| 数据 | 环境 | 冷启动 | 缓存启动 | 输入到结果 | SQL |",
    "| --- | --- | ---: | ---: | ---: | ---: |");
  for (const {dataset, profile, cold, warm, input, sql} of result.runs) {
    lines.push("| " + [dataset === "catalog" ? "目录" : "样本", profile === "desktop" ? "桌面" : "移动模拟",
      cell(cold), cell(warm), cell(input), cell(sql)].join(" | ") + " |");
  }
  return lines.join("\n") + "\n";
}

let browser;
try {
  await new Promise((ready, reject) => server.once("error", reject).listen(0, "127.0.0.1", ready));
  browser = await chromium.launch({executablePath: process.env.CHROMIUM_EXECUTABLE || undefined});
  const result = {
    host: [platform(), release(), arch(), cpus()[0]?.model, availableParallelism() + " 逻辑核心"].join(" "),
    browser: browser.version(),
    appBytes: Array.from(resources.entries())
      .filter(([path]) => !path.endsWith(".sqlite"))
      .reduce((size, [, {body}]) => size + body.length, 0),
    runs: [],
  };
  for (const dataset of ["catalog", "sample"]) {
    for (const [profile, config] of Object.entries(profiles)) {
      const url = "http://127.0.0.1:" + server.address().port + "/";
      result.runs.push({dataset, profile, ...await measure(browser, url, dataset, config)});
      console.log(dataset + " / " + profile + " complete");
    }
  }
  await writeFile(join(directory, "browser.json"), JSON.stringify(result, null, 2) + "\n");
  await writeFile(join(directory, "report.md"), report(result));
} finally {
  await browser?.close();
  server.close();
}
