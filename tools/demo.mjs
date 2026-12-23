// Build in a temporary directory, even when an existing catalog is present.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {copyFile, mkdir, mkdtemp, readFile, readdir, rm, writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {parseArgs} from "node:util";
import {Search} from "../web/engine.js";
import {Credits} from "../web/credits.js";
import {serve} from "../web/serve.mjs";

const {values: {check, build}} = parseArgs({options: {check: {type:"boolean"}, build: {type:"boolean"}}});
const project = fileURLToPath(new URL("../", import.meta.url));
const work = await mkdtemp(join(tmpdir(), "bbgs-demo-"));
const data = join(work, "sample"), site = join(work, "dist");
const env = {...process.env, BGG_TOKEN:"", PYTHONPATH:project};
const run = (cmd, args) => execFileSync(cmd, args, {env, cwd:work, stdio:["ignore", "pipe", "inherit"]});
const json = async file => JSON.parse(await readFile(file, "utf8"));

// Remove synthetic destinations before the ordinary builder generates either
// the initial HTML or its content-addressed assets. Never edit the real app.
async function prepareDemo() {
  const folder = join(work, "source");
  await mkdir(join(folder, "themes"), {recursive:true});
  await copyFile(join(project, "LICENSE"), join(work, "LICENSE"));
  await writeFile(join(folder, "package.json"), '{"type":"module"}');
  for (const section of ["", "themes"]) {
    const source = join(project, "web", section);
    for (const entry of await readdir(source, {withFileTypes:true})) {
      if (entry.isFile() && /(?:\.(?:m?js|svg|css|html|png)|^_headers|^llms\.txt)$/.test(entry.name))
        await copyFile(join(source, entry.name), join(folder, section, entry.name));
    }
  }
  const render = (await readFile(join(folder, "render.js"), "utf8"))
    .replace(/^const bgg = .+$/m, "")
    .replace(/function links\(row\) \{[\s\S]*?\n\}/, 'function links() { return ""; }')
    .replace(/<dd class="sleeves">.*?<\/dd>/, "")
    .replace(/<a [^>]+boardgameversion\/[^>]+>[^<]+<\/a>/, '${box}');
  const library = (await readFile(join(folder, "library.js"), "utf8"))
    .replace(/ \+\s*'<div class="actions"><a href="https:\/\/boardgamegeek\.com\/boardgame\/'[\s\S]*?'<\/a><\/div>'/, "");
  const index = (await readFile(join(folder, "index.html"), "utf8"))
    .replace("</head>", '<meta name="robots" content="noindex"></head>')
    .replace("<body>", '<body><div role="note" data-bbgs-demo ' +
      'style="text-align:center;padding:.55rem .75rem;font-size:.875rem;background:var(--accent);color:var(--paper)">' +
      '<strong>演示版</strong> · 游戏、排名、尺寸和评分均为虚构数据</div>');
  assert.match(index, /data-bbgs-demo/);
  assert.doesNotMatch(render, /\bbgg\(|\/sleeves|BGG 卡套/);
  for (const text of [index, render, library])
    assert.doesNotMatch(text, /boardgamegeek\.com\/boardgame|gstonegames\.com/);
  await writeFile(join(folder, "render.js"), render);
  await writeFile(join(folder, "library.js"), library);
  await writeFile(join(folder, "index.html"), index);
  return join(folder, "build.mjs");
}

try {
  run("python3", ["-B", "-m", "tools.demo", data]);
  run("python3", ["-B", "-m", "pipeline.update", join(data, "ranking.csv"), "--run", "demo",
    "--out", data, "--source", "虚构的离线演示数据"]);
  run("python3", ["-B", "-m", "pipeline.versions", join(data, "ranking.csv"),
    "--out", join(data, "bgg-versions-demo")]);
  run("python3", ["-B", "-m", "pipeline.expansions", join(data, "ranking.csv"), "--run", "demo", "--out", data]);
  const polls = join(data, "polls.sqlite");
  run("python3", ["-B", "-m", "pipeline.polls", "--manifest", join(data,"current.json"),
    "--state", join(data,"state.sqlite"), "--state", join(data,"bgg-expansions","state.sqlite"), "--out",polls]);
  run(process.execPath, [await prepareDemo(), "--manifest", join(data, "current.json"), "--polls",polls]);

  assert.match(await readFile(join(site,"llms.txt"),"utf8"), /#q=rp2\+60m\+%21x/);
  const {meta, urls} = await json(join(work, ".benchmark/web-dist.json"));
  const part = key => json(join(site, urls[key]));
  const search = new Search(await part("top"), meta, await part("terms"));
  search.complete(await part("rest"));
  search.setBoxes(await part("boxes"));
  search.setCredits(new Credits(await part("credits"),meta));
  assert.equal(search.page({q:"设计师:Wallace"}).count, 15);
  assert.equal(search.page({q:"a:Loic"}).count, 10);
  assert.equal(search.page({}).count, 34);
  assert.equal(search.page({q:"扩展"}).count, 2);
  const result = search.page({q:"rp2 60m !x"});
  assert.equal(result.count, 12);
  assert.equal(result.unknown, 2);
  assert.equal(search.page({q:"合作 rp2 60m !x"}).rows[0].display, "夜航书局");
  assert.equal(search.page({q:"类别:动物 机制:手牌管理"}).count, 2);
  assert.ok(search.page({q:"长<=30 宽<=25 高<=8"}).count > 0);
  assert.equal(search.page({q:"有集石"}).count, 0);
  assert.equal(meta.details, 32);
  assert.equal(search.page({q:"rage<=8 age<=8 ld1"}).count, 4);
  assert.equal(search.page({q:"!ld1"}).unknown, 4);
  assert.equal(meta.boxes, 24);
  assert.equal(search.page({q:"扩展 有详情"}).randomCount, 2);
  assert.equal(search.page({q:"扩展 rp2"}).unknown, 1);
  assert.equal(search.page({q:"扩展 rp2 长<=20"}).rows[0].display, "潮汐磨坊：东风");
  for (const q of ["天灯", "天燈", '"Sky Lanterns: Moon"']) {
    const row = search.page({q}).rows[0];
    assert.equal(row.name, "天燈：月華");
    assert.equal(row.display, "天灯：月华");
  }
  console.log("虚构样本 · " + meta.total + " 款桌游 · " + meta.details + " 款有详情 · " + meta.boxes + " 款有包装尺寸");
  console.log("推荐双人、最长 60 分钟、排除扩展 · " + result.count + " 款符合 · " + result.unknown + " 款资料不足");
  if (build) {
    run("python3", ["-B", "-m", "tools.demo", "--publish"]);
    console.log("纯静态演示已生成于 .benchmark/pages-demo/");
  } else if (!check) {
    const port = Number(process.env.PORT || 4175);
    const server = await serve(site, port);
    console.log("BBGS 离线演示 http://127.0.0.1:" + server.address().port + "/");
  }
} finally {
  // serve() has already read the entire small static site into memory.
  await rm(work, {recursive:true, force:true});
}
