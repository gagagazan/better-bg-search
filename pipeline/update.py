"""Build and publish a complete local BGG catalog version."""

import argparse
import hashlib
import json
import re
import sqlite3
import subprocess
import sys
import tempfile
import time
import uuid
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path

from pipeline import catalog, details
from pipeline.collect import (
    DETAIL_VERSION, check_run, collect, digest, prepare_round, shared_args, state, token_for,
)
from pipeline.names import export_candidates, import_names, write_json
from pipeline.titles import gstone_titles, resolve_titles, title_counts


CATALOG_SCHEMA_VERSION = 3


def utc(value):
    return datetime.fromtimestamp(value, timezone.utc).isoformat(timespec="seconds") if value is not None else None


def build_catalog(db, rows, names, gstone_links, titles):
    types = {"id": "INTEGER PRIMARY KEY", "name": "TEXT NOT NULL",
             "bayesaverage": "REAL", "average": "REAL"}
    fields = ", ".join(f"{name} {types.get(name, 'INTEGER')}" for name in catalog.COLUMNS)
    db.execute(f"CREATE TABLE games ({fields})")
    db.executemany(f"INSERT INTO games VALUES ({','.join('?' for _ in catalog.COLUMNS)})",
                   (rows[game_id] for game_id in sorted(rows)))
    db.execute(f"PRAGMA user_version = {CATALOG_SCHEMA_VERSION}")
    db.executescript("""
        CREATE INDEX games_rank ON games(rank, id) WHERE rank > 0;
        CREATE TABLE verified_names (
            bgg_id INTEGER REFERENCES games(id), name TEXT, edition TEXT NOT NULL,
            source_url TEXT NOT NULL, is_display INTEGER NOT NULL,
            PRIMARY KEY (bgg_id, name)
        ) WITHOUT ROWID;
        CREATE UNIQUE INDEX display_name ON verified_names(bgg_id) WHERE is_display=1;
        CREATE TABLE gstone_links (
            bgg_id INTEGER PRIMARY KEY REFERENCES games(id),
            gstone_id INTEGER NOT NULL UNIQUE
        );
        CREATE TABLE localized_names (
            bgg_id INTEGER PRIMARY KEY REFERENCES games(id),
            name TEXT NOT NULL,
            source TEXT NOT NULL CHECK(source IN ('gstone','bgg'))
        );
        CREATE VIEW game_names AS
        SELECT g.id, g.name AS original_name, COALESCE(t.name, g.name) AS display_name,
               'https://www.gstonegames.com/game/info-' || l.gstone_id || '.html' AS gstone_url,
               COALESCE(t.source, 'original') AS name_source
        FROM games g
        LEFT JOIN localized_names t ON t.bgg_id=g.id
        LEFT JOIN gstone_links l ON l.bgg_id=g.id;
    """)
    db.executemany("INSERT INTO verified_names VALUES (?, ?, ?, ?, ?)", names)
    db.executemany("INSERT INTO gstone_links VALUES (?, ?)", gstone_links)
    db.executemany("INSERT INTO localized_names VALUES (?, ?, ?)",
                   ((game, *titles[game]) for game in sorted(titles)))


def matched_gstone_links(db, rows):
    return [
        pair for pair in db.execute("""
            WITH pairs AS (
                SELECT bgg_id, gstone_id FROM name_candidates
                UNION SELECT bgg_id, gstone_id FROM gstone_link_matches
            )
            SELECT bgg_id, gstone_id FROM pairs
            WHERE bgg_id IN (SELECT bgg_id FROM pairs GROUP BY bgg_id HAVING count(*)=1)
              AND gstone_id IN (SELECT gstone_id FROM pairs GROUP BY gstone_id HAVING count(*)=1)
            ORDER BY bgg_id
        """) if pair[0] in rows
    ]


def snapshot(directory, label, count, build):
    path = directory / f"{label}.sqlite"
    with closing(sqlite3.connect(path)) as db:
        db.execute("PRAGMA foreign_keys = ON")
        db.execute("PRAGMA user_version = 1")
        result = build(db)
        db.commit()
        db.execute("VACUUM")
        if db.execute("PRAGMA integrity_check").fetchone() != ("ok",) or db.execute(
            "PRAGMA foreign_key_check",
        ).fetchone() is not None:
            raise ValueError(f"{label} 的 SQLite 完整性检查失败")
    compressed = path.with_suffix(".sqlite.br")
    with compressed.open("wb") as output:
        subprocess.run(["brotli", "-q", "11", "-c", str(path)], stdout=output, check=True)
    return {
        "rows": count,
        "sqlite": {"file": path.name, "bytes": path.stat().st_size, "sha256": digest(path)},
        "brotli": {"file": compressed.name, "bytes": compressed.stat().st_size, "sha256": digest(compressed)},
    }, result


def collection_status(db, run):
    started, collected = db.execute("SELECT started, collected FROM rounds WHERE id=?", (run,)).fetchone()
    last_attempt = db.execute("SELECT MAX(started + elapsed) FROM requests WHERE round_id=?", (run,)).fetchone()[0]
    last_response = db.execute("SELECT MAX(received) FROM responses WHERE round_id=?", (run,)).fetchone()[0]
    requests = db.execute("SELECT count(*), COALESCE(sum(elapsed),0) FROM requests WHERE round_id=?",
                          (run,)).fetchone()
    queued = {
        phase: {"planned": count, "completed": complete}
        for phase, count, complete in db.execute(
            "SELECT phase, count(*), count(completed) FROM queue WHERE round_id=? GROUP BY phase", (run,),
        )
    }
    return {
        "started_at": utc(started), "completed_at": utc(collected),
        "elapsed_seconds": round(max(0, (collected or max(last_attempt or started, last_response or started)) - started), 1),
        "response_seconds": round(requests[1], 1), "requests": requests[0], "queue": queued,
    }


def publish(args, db, rows, targets, catalog_sha, naming, pending, *, select_titles=gstone_titles):
    top = set(targets)
    cached = {
        game_id: (fetched, xml)
        for game_id, fetched, xml in db.execute(
            "SELECT game_id, fetched, xml FROM cached_details WHERE version=?", (DETAIL_VERSION,),
        ) if game_id in top
    }
    missing = [game_id for game_id in targets if game_id not in cached]
    collection = collection_status(db, args.run)
    write_json(args.out / "progress.json", {
        "run": args.run, "target_count": len(targets), "available": len(cached),
        "missing_ids": missing, "pending_ids": pending, "collection": collection,
    })
    current_pointer = args.out / "current.json"
    if missing and (current_pointer.exists() or not cached):
        print(f"当前仅有 {len(cached):,}/{len(targets):,} 款有效详情，见 progress.json", flush=True)
        return None
    names = [row for row in db.execute("SELECT * FROM verified_names ORDER BY bgg_id, name")
             if row[0] in rows]
    gstone_links = matched_gstone_links(db, rows)
    localized = select_titles(args.out, dict(gstone_links))
    inferred = re.search(r"\d{4}-\d{2}-\d{2}", args.catalog.name)
    source = {"label": args.source, "url": args.source_url,
              "snapshot_date": args.snapshot_date or (inferred[0] if inferred else None),
              "input_sha256": catalog_sha}
    cache_revisions = [(game_id, cached[game_id][0]) for game_id in targets if game_id in cached]
    fingerprint = hashlib.sha256(json.dumps(
        [CATALOG_SCHEMA_VERSION, details.DETAIL_SCHEMA_VERSION, args.run, source, cache_revisions, names, naming,
         gstone_links, localized, missing, pending, collection],
        ensure_ascii=False, sort_keys=True,
    ).encode()).hexdigest()
    pointer = args.out / "preview.json" if missing else current_pointer
    if pointer.exists():
        current = json.loads(pointer.read_text())
        if current.get("fingerprint") == fingerprint and all(
            (args.out / f["file"]).is_file()
            for artifact in current["artifacts"].values() for f in (artifact["sqlite"], artifact["brotli"])
        ) and (args.out / current["report"]).is_file():
            return current

    final = Path("versions") / f"{args.run}-{uuid.uuid4().hex[:12]}"
    (args.out / final.parent).mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(prefix=".build-", dir=args.out) as staging:
        stage = Path(staging) / "snapshot"
        stage.mkdir()
        payloads = {game_id: xml for game_id, (_, xml) in cached.items()}
        enriched, stats = snapshot(stage, "details", len(payloads), lambda dst: details.build_details(dst, payloads))
        with closing(sqlite3.connect(stage / "details.sqlite")) as detail_db:
            titles = resolve_titles(detail_db, localized)
        base, _ = snapshot(stage, "catalog", len(rows),
                           lambda dst: build_catalog(dst, rows, names, gstone_links, titles))
        for counts in stats["filters"].values():
            counts["unknown"] += len(missing)
        artifacts = {"catalog": base, "details": enriched}
        for artifact in artifacts.values():
            for kind in ("sqlite", "brotli"):
                artifact[kind]["file"] = str(final / artifact[kind]["file"])
        manifest = {
            "schema_version": 1, "run": args.run, "fingerprint": fingerprint,
            "catalog_schema_version": CATALOG_SCHEMA_VERSION, "detail_schema_version": details.DETAIL_SCHEMA_VERSION,
            "built_at": utc(time.time()), "source": source, "detail_version": DETAIL_VERSION,
            "artifacts": artifacts, "collection": collection,
            "detail_filter": {"maximum_rank": catalog.TOP_RANK, "is_expansion": 0},
            "missing_detail_ids": missing,
            "pending_refresh_ids": sorted(set(pending).difference(missing)),
            "names": naming, "gstone_link_count": len(gstone_links), **stats,
            "display_names": {"all": title_counts(titles, rows), "top": title_counts(titles, targets)},
            "report": str(final / "report.md"), "manifest": str(final / "manifest.json"),
        }
        (stage / "report.md").write_text(render_report(manifest), encoding="utf-8")
        write_json(stage / "manifest.json", manifest)
        stage.replace(args.out / final)
        write_json(pointer, manifest)
    return manifest


FIELD_NAMES = {
    "name": "主名称", "min_players": "最少人数", "max_players": "最多人数",
    "playing_minutes": "标称时长", "min_minutes": "最短时长", "max_minutes": "最长时长",
    "recommended_players": "官方推荐人数", "best_players": "官方最佳人数", "is_expansion": "扩展类型",
    "category": "类别", "mechanic": "机制", "weight": "平均重度", "weight_votes": "重度投票数",
    "aliases": "别名",
}


def render_report(manifest):
    source = manifest["source"]
    collection = manifest["collection"]
    artifacts = manifest["artifacts"]
    sizes = [f"| {label} | {row['rows']:,} | {row['sqlite']['bytes']:,} B | {row['brotli']['bytes']:,} B |"
             for label, row in (("全库目录", artifacts["catalog"]), ("详情", artifacts["details"]))]
    filters = []
    for key, label in (("recommended", "推荐双人"), ("best", "最佳双人")):
        result = manifest["filters"][key]
        filters.append(f"| {label} | {result['match']:,} | {result['no_match']:,} | "
                       f"{result['unknown']:,} | {result['decidable']:,} |")
    coverage = [f"| {FIELD_NAMES.get(field, field)} | {count:,} |"
                for field, count in manifest["coverage"].items()]
    all_names = manifest["display_names"]["all"]
    top_names = manifest["display_names"]["top"]
    missing = manifest["missing_detail_ids"]
    lines = [
        "# BGG 数据预览实测" if missing else "# BGG 首版数据实测", "",
        f"目录来源为 {source['label']}，原始导出日期为 {source['snapshot_date'] or '未知'}。"
        + (f" [来源]({source['url']})" if source["url"] else ""),
        f"输入 SHA-256 为 `{source['input_sha256']}`。", "",
        f"本轮共发出 **{collection['requests']:,} 次** BGG Thing 请求，采集墙钟时间 "
        f"**{collection['elapsed_seconds'] / 60:.1f} 分钟**，包含等待、响应和续跑期间的停顿。"
        f"待重试刷新 {len(manifest['pending_refresh_ids']):,} 款。", "",
    ]
    if missing:
        lines.extend([
            f"榜单目标 {artifacts['details']['rows'] + len(missing):,} 款，"
            f"{len(missing):,} 款尚未取得详情，计入资料不足。待补 BGG ID 见构建清单。", "",
        ])
    lines.extend([
        "| 产物 | 条目 | SQLite | Brotli q11 |", "| --- | ---: | ---: | ---: |", *sizes,
        "", "## 双人、60 分钟内、排除扩展", "",
        "| 条件 | 匹配 | 不匹配 | 资料不足 | 能判断 |", "| --- | ---: | ---: | ---: | ---: |",
        *filters, "", "查询结果按 BGG ID 与原始 XML 核对一致。", "",
        "## 详情覆盖率", "", "| 字段 | 有值的条目 |", "| --- | ---: |", *coverage, "",
        "## 展示名来源", "", "| 范围 | 本地映射中文名 | BGG 中文别名 | BGG 原名 |",
        "| --- | ---: | ---: | ---: |",
        f"| 全目录 | {all_names['gstone']:,} | {all_names['bgg']:,} | {all_names['original']:,} |",
        f"| 前一万 | {top_names['gstone']:,} | {top_names['bgg']:,} | {top_names['original']:,} |", "",
        f"全库 {manifest['gstone_link_count']:,} 款可直达集石详情页。", "",
    ])
    return "\n".join(lines)


def main(argv=None, *, load_names=import_names, select_titles=gstone_titles):
    parser = argparse.ArgumentParser(description=__doc__)
    shared_args(parser)
    parser.add_argument("--source", default="BGG 官方排名导出")
    parser.add_argument("--source-url")
    parser.add_argument("--snapshot-date", help="BGG 导出的实际日期，YYYY-MM-DD")
    parser.add_argument("--gstone-links", type=Path, help="已用 BGG ID 核对的集石外链映射 JSON")
    parser.add_argument("--verified-names", type=Path)
    args = parser.parse_args(argv)
    try:
        check_run(args.run)
        catalog_sha = digest(args.catalog)
        rows = catalog.read_catalog(args.catalog)
        if catalog_sha != digest(args.catalog):
            raise ValueError("读取期间目录文件发生变化，请重新执行")
        targets = catalog.top_ids(rows)
        if not targets:
            raise ValueError("目录没有符合条件的前一万名本体")
        with state(args.out) as db:
            prepare_round(db, args.run, catalog_sha, targets)
            load_names(db, args.verified_names, args.gstone_links)
            naming = export_candidates(db, rows, targets, args.out / "name-candidates.json")
            pending = collect(db, args.run, token_for(args))
            manifest = publish(args, db, rows, targets, catalog_sha, naming, pending,
                               select_titles=select_titles)
    except (OSError, sqlite3.Error, ValueError, subprocess.CalledProcessError) as error:
        print(error, file=sys.stderr)
        return 1
    if manifest:
        print(args.out / manifest["report"], flush=True)
    return int(not manifest or bool(pending) or bool(manifest["missing_detail_ids"]))


if __name__ == "__main__":
    raise SystemExit(main())
