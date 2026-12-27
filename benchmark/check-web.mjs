// Validate the browser's projections against independent, native SQLite queries.
// Run this after building the ordinary (single-origin) static site.
import assert from "node:assert/strict";
import {existsSync, readdirSync, readFileSync} from "node:fs";
import {join} from "node:path";
import {pathToFileURL} from "node:url";
import {DatabaseSync} from "node:sqlite";
import {simplifiedTitle} from "../web/han.js";

const json = file => JSON.parse(readFileSync(file));
const manifest = json(process.env.BBGS_MANIFEST || (existsSync(".data/current.json") ? ".data/current.json" : ".data/preview.json"));
const {meta, urls} = json(".benchmark/web-dist.json");
const data = key => json(join("dist", urls[key]));
// Load exactly the code a visitor receives, including the reduced Han table.
const bundle = readdirSync("dist/assets").find(dir => /^[a-f0-9]{16}$/.test(dir));
const built = name => import(pathToFileURL(join("dist", "assets", bundle, name)));
const {Search, mergeTop} = await built("engine.js");
const {suggestions, toggleTag} = await built("filters.js");
const {fold} = await built("query.js");
const terms = data("terms");
const rawTop = data("top"), top = urls["top-tail"] ? mergeTop(rawTop, data("top-tail")) : rawTop;
const index = new Search(top,meta,terms);
if (urls.rest) {
  const rest = data("rest");
  if (urls["rest-extra"]) rest.extra = data("rest-extra");
  index.complete(rest);
}
if (urls.boxes) index.setBoxes(data("boxes"));
const db = new DatabaseSync(join(".data", manifest.artifacts.catalog.sqlite.file), {readOnly:true});
db.prepare("ATTACH DATABASE ? AS detaildb").run(join(".data",manifest.artifacts.details.sqlite.file));
if (meta.expansionDetails || process.env.BBGS_SUPPLEMENT) {
  const file = process.env.BBGS_SUPPLEMENT || join(".data", "bgg-expansions", manifest.source.input_sha256 + ".sqlite");
  db.prepare("ATTACH DATABASE ? AS supplement").run(file);
  // Independently join the offline snapshots by BGG ID. Do not reuse the
  // browser's sparse slot table, row ordering, or term counts as an oracle.
  for (const table of ["details", "aliases", "game_terms", "player_ranges"]) {
    db.exec(`CREATE TEMP VIEW ${table} AS SELECT * FROM detaildb.${table} UNION ALL SELECT * FROM supplement.${table}`);
  }
  db.exec(`CREATE TEMP VIEW terms AS SELECT * FROM detaildb.terms UNION ALL
    SELECT * FROM supplement.terms WHERE id NOT IN (SELECT id FROM detaildb.terms);
    CREATE TEMP VIEW localized_names AS SELECT bgg_id, name FROM main.localized_names UNION ALL
    SELECT bgg_id, name FROM supplement.localized_names WHERE bgg_id NOT IN (SELECT bgg_id FROM main.localized_names)`);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM details").get().n, meta.details);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM details JOIN games USING(id) WHERE games.is_expansion=1").get().n, meta.expansionDetails);
  const ids = db.prepare(`SELECT id FROM games WHERE is_expansion=1
    ORDER BY NULLIF(average,0) DESC, NULLIF(yearpublished,0) DESC, id LIMIT 10000`).all().map(row => row.id);
  const actual = db.prepare("SELECT id FROM supplement.details ORDER BY id").all().map(row => row.id);
  if (!process.env.BBGS_SUPPLEMENT) assert.deepEqual(actual, ids.sort((a,b) => a-b));
  else {
    const expected = new Set(actual);
    assert.equal(expected.size, actual.length);
    if (existsSync(join(".data", "bgg-expansions", manifest.source.input_sha256 + ".sqlite")))
      assert(ids.every(id => expected.has(id)), "补充快照遗漏了已收录的扩展");
    const tail = db.prepare(`SELECT COALESCE(g.is_expansion, 2) AS kind, COUNT(*) AS n
      FROM supplement.details d JOIN games g USING(id)
      WHERE g.rank IS NULL OR g.rank = 0 OR g.rank > ?
      GROUP BY kind`).all(meta.maximum);
    assert.deepEqual(meta.restDetailTypes,[0,1,2].map(i => tail.find(row=>row.kind===i)?.n ?? 0));
  }
}
const polls = process.env.BBGS_POLLS;
if (polls) db.prepare("ATTACH DATABASE ? AS community").run(polls);
const from = " FROM games g LEFT JOIN details d USING(id)" + (polls ? " LEFT JOIN community.polls v USING(id)" : "");
const pair = kind => `(CASE WHEN d.min_players>2 OR d.max_players<2 THEN 0 WHEN EXISTS (
    SELECT 1 FROM player_ranges p WHERE p.game_id=g.id AND kind='${kind}'
      AND min_players<=2 AND (max_players IS NULL OR max_players>=2)) THEN 1
    WHEN EXISTS (SELECT 1 FROM player_ranges p WHERE p.game_id=g.id AND kind='${kind}') THEN 0 END)`;
const coop = `CASE WHEN EXISTS (SELECT 1 FROM game_terms WHERE game_id=g.id AND kind='mechanic')
              THEN EXISTS (SELECT 1 FROM game_terms WHERE game_id=g.id AND kind='mechanic' AND term_id=2023) END`;
const cases = [
  ["", "1"], ["!扩展", "g.is_expansion=0"], ["扩展", "g.is_expansion=1"],
  ["rp2 60m !x", pair("recommended") + " AND d.max_minutes<=60 AND g.is_expansion=0"],
  ["ｒｐ：２，时长≤６０，！扩展", pair("recommended") + " AND d.max_minutes<=60 AND g.is_expansion=0"],
  ["bp2 60m !x", pair("best") + " AND d.max_minutes<=60 AND g.is_expansion=0"],
  ["原名:the 评分>=7", "instr(lower(g.name),'the') AND NULLIF(g.average,0)>=7"],
  ["原名:dragon 评分>=8", "instr(lower(g.name),'dragon') AND NULLIF(g.average,0)>=8"],
  ["年份>=2020 !扩展 评分>=7", "NULLIF(g.yearpublished,0)>=2020 AND g.is_expansion=0 AND NULLIF(g.average,0)>=7"],
  ["有集石", "EXISTS (SELECT 1 FROM gstone_links WHERE bgg_id=g.id)"],
  ["合作 !扩展 推荐人数:2 时长<=60 bgg评分>=7",
    `(${coop}) AND g.is_expansion=0 AND ${pair("recommended")} AND d.max_minutes<=60 AND NULLIF(g.average,0)>=7`],
  ["!合作|扩展", `NOT (${coop}) OR g.is_expansion=1`],
  ["重度>=3.5 !扩展", "d.weight>=3.5 AND g.is_expansion=0"],
  ["有详情", "d.id IS NOT NULL"], ["!有详情", "d.id IS NULL"],
  ["扩展 有详情", "g.is_expansion=1 AND d.id IS NOT NULL"],
  ["扩展 p2", "g.is_expansion=1 AND d.min_players<=2 AND d.max_players>=2"],
  ["扩展 !p2", "g.is_expansion=1 AND NOT (d.min_players<=2 AND d.max_players>=2)"],
  ["扩展 rp2 60m", "g.is_expansion=1 AND " + pair("recommended") + " AND d.max_minutes<=60"],
  ["扩展 w>=2", "g.is_expansion=1 AND d.weight>=2", "-weight", "d.weight DESC,"],
  ["扩展 t<=120", "g.is_expansion=1 AND d.max_minutes<=120", "time", "d.max_minutes,"],
  ["评分>=7", "NULLIF(g.average,0)>=7","-votes","g.usersrated DESC,"],
];
if (polls) {
  cases.push(["ld2", "v.ld=2"], ["!ld2", "v.ld!=2"], ["语言依赖<=2", "v.ld<=2"]);
  for (const field of ["age","rage"]) cases.push([
    "rp2 30m " + field + "<=8 ld<=2 !x",
    pair("recommended") + " AND d.max_minutes<=30 AND v." + field + "<=8 AND v.ld<=2 AND g.is_expansion=0"
  ]);
}
if (manifest.catalog_schema_version >= 3) {
  for (const spellings of [["伯明翰"],["奥丁的盛宴","奧丁的盛宴"],["星空觅迹","星空覓跡"],
    ["生命循环","生命循環"],["魔戒圣战","魔戒聖戰"],["星蚀","星蝕"],["复仇女神号","復仇女神號"]]) {
    const where = spellings.map(word => `instr(g.name,'${word}') OR instr(COALESCE(d.name,''),'${word}')
      OR EXISTS (SELECT 1 FROM localized_names WHERE bgg_id=g.id AND instr(name,'${word}'))
      OR EXISTS (SELECT 1 FROM aliases WHERE game_id=g.id AND instr(name,'${word}'))
      OR EXISTS (SELECT 1 FROM verified_names WHERE bgg_id=g.id AND instr(name,'${word}'))`).join(" OR ");
    for (const word of spellings) cases.push(["名称:" + word, where]);
  }
}
for (const [key, label] of [["best","最佳"],["recommended","推荐"]]) {
  for (const [limit, exclude] of [[60,true],[90,true],[90,false],[60,false]]) {
    cases.push([label + "人数:2 时长<=" + limit + (exclude ? " !扩展" : ""),
      pair(key) + " AND d.max_minutes<=" + limit + (exclude ? " AND g.is_expansion=0" : "")]);
  }
}
try {
  const tagRows = db.prepare(`SELECT t.id, t.kind, t.name, COUNT(DISTINCT gt.game_id) AS n
    FROM terms t LEFT JOIN game_terms gt ON gt.term_id=t.id AND gt.kind=t.kind
    GROUP BY t.id,t.kind,t.name`).all();
  const remaining = new Map(tagRows.map(row => [String(row.id), row]));
  let aliasCount = 0;
  for (const field of ["m:", "c:"]) {
    for (const {tag, value} of suggestions(field, terms)) {
      const source = remaining.get(tag.id);
      assert.equal(source.kind, field === "m:" ? "mechanic" : "category");
      assert.equal(tag.english, source.name);
      const result = index.page({q:value});
      assert.deepEqual(result.active,[source.id],value);
      assert.equal(result.count,source.n,value);
      assert.equal(tag.count,source.n,value);
      aliasCount += terms[tag.id].aliases.length;
      for (const name of [tag.english, ...terms[tag.id].aliases]) {
        const q = field + name;
        const byName = index.page({q});
        assert.deepEqual(byName.active,[source.id],q);
        assert.equal(byName.count,source.n,q);
        assert.equal(byName.unknown,result.unknown,q);
        assert.equal(suggestions(q,terms)[0]?.value,value,q);
        assert.equal(toggleTag(q,tag.id,terms), "", q);
        assert.equal(toggleTag("!" + q,tag.id,terms,true), "", q);
      }
      remaining.delete(tag.id);
    }
  }
  assert.equal(remaining.size,0,"all tags reachable through autocomplete");
  console.log(tagRows.length, "个标签已核对英文名、类型、ID 和命中数，", aliasCount, "个别名均可检索和补全");
  if (manifest.catalog_schema_version >= 3) {
    const expected = new Map(db.prepare(
      "SELECT id,g.name AS original_name,n.name AS display_name FROM games g JOIN localized_names n ON n.bgg_id=g.id"
    ).all().filter(r=>simplifiedTitle(r.display_name)!==r.original_name).map(r=>[r.id,r]));
    const links = new Map(db.prepare("SELECT bgg_id,gstone_id FROM gstone_links")
      .all().map(r=>[r.bgg_id,r.gstone_id]));
    for (const key of ["top", "rest"]) {
      if (!urls[key]) continue;
      const {id, name, display, search, stone} = index[key];
      for (const [i, title] of Object.entries(display)) {
        const row = expected.get(id[i]);
        assert.equal(name[i], row.original_name, id[i] + " BGG original");
        assert.equal(title, simplifiedTitle(row.display_name), id[i] + " display");
        for (const spelling of [row.original_name, row.display_name, title])
          assert.ok(search[i].includes(fold(spelling)), id[i] + " searchable " + spelling);
        expected.delete(id[i]);
      }
      for (const [i, site] of Object.entries(stone)) {
        assert.equal(site, links.get(id[i]), id[i] + " Gstone destination");
        links.delete(id[i]);
      }
    }
    assert.equal(expected.size, 0, "all localized titles present");
    assert.equal(links.size, 0, "all Gstone links present");
  }
  for (const [q, where, sort="rank", order=""] of cases) {
    const sql = `SELECT g.id, g.rank, d.id AS detail, (${where}) AS matches ${from}
      ORDER BY ${order} NULLIF(g.rank,0) IS NULL,NULLIF(g.rank,0),g.id`;
    let unknown=0, topUnknown=0, topCount=0, eligible=0;
    const expected=[];
    for (const row of db.prepare(sql).iterate()) {
      if (row.matches) {
        expected.push(row.id);
        if (row.detail != null) eligible++;
        if (row.rank > 0 && row.rank <= meta.maximum) topCount++;
      }
      if (row.matches == null) {
        unknown++;
        if (row.rank > 0 && row.rank <= meta.maximum) topUnknown++;
      }
    }
    const result = index.page({q,sort});
    assert.equal(result.pending,false);
    assert.equal(result.count,expected.length,q);
    assert.equal(result.randomCount,eligible,q);
    assert.equal(result.unknown,unknown,q);
    assert.equal(result.topCount,topCount,q);
    assert.equal(result.topUnknown,topUnknown,q);
    for (let page=1, offset=0;page<=result.pages;page++) {
      const {rows} = index.page({q,sort,page});
      assert.ok(rows.length);
      for (const row of rows) assert.equal(row.id,expected[offset++],q+" page "+page);
      if (page===result.pages) assert.equal(offset,expected.length,q);
    }
    console.log(q || "全部", result.count, "匹配", unknown, "未知，前段未知", topUnknown);
  }
} finally { db.close(); }
