"""Collect the best-rated expansions independently of the overall BGG ranking."""
import argparse
import json
import re
import tempfile
import xml.etree.ElementTree as ET
from pathlib import Path

from pipeline import catalog, collect, details
from pipeline.titles import resolve_titles
from pipeline.update import snapshot, utc
from pipeline.versions import measurements


def snapshot_path(root, sha):
    if not re.fullmatch(r"[a-f0-9]{64}", sha):
        raise ValueError("目录指纹无效")
    return root / "bgg-expansions" / f"{sha}.sqlite"


def build_index(db, payloads, sha, collected, *, cover_links=False, optional_versions=()):
    stats = details.build_details(db, payloads)
    db.executescript("""
        CREATE TABLE source (input_sha256 TEXT, collected_at TEXT, records INTEGER);
        CREATE TABLE localized_names (bgg_id INTEGER PRIMARY KEY REFERENCES details(id), name TEXT);
        CREATE TABLE boxes (
            game_id INTEGER REFERENCES details(id), version_id INTEGER,
            length INTEGER, width INTEGER, depth INTEGER,
            PRIMARY KEY (game_id, version_id)
        ) WITHOUT ROWID;
    """)
    db.execute("INSERT INTO source VALUES (?,?,?)", (sha, utc(collected), len(payloads)))
    db.executemany("INSERT INTO localized_names VALUES (?,?)",
                   ((game, name) for game, (name, _) in resolve_titles(db, {}).items()))
    if cover_links:
        db.execute("CREATE TABLE covers (game_id INTEGER PRIMARY KEY REFERENCES details(id), thumb TEXT, large TEXT)")
    for game, xml in payloads.items():
        item = ET.fromstring(xml)
        if item.get("id") != str(game) or (item.find("versions") is None and game not in optional_versions):
            raise ValueError(f"游戏 {game} 的缓存与请求不符")
        if cover_links:
            db.execute("INSERT INTO covers VALUES (?,?,?)",
                       (game, item.findtext("thumbnail"), item.findtext("image")))
        for version in item.findall("versions/item"):
            dims = measurements(version)
            if dims:
                db.execute("INSERT INTO boxes VALUES (?,?,?,?,?)", (game, int(version.get("id")), *dims))
    return stats


def publish(root, db, run):
    """Only a fully collected round may replace the snapshot for this CSV."""
    sha, encoded, version, completed = db.execute(
        "SELECT input_sha256, targets, detail_version, collected FROM rounds WHERE id=?", (run,)
    ).fetchone()
    if completed is None or version != collect.DETAIL_VERSION or collect.pending_ids(db, run):
        raise ValueError("扩展采集尚未完成")
    targets = set(json.loads(encoded))
    payloads = {game: xml for game, xml in db.execute(
        "SELECT game_id, xml FROM cached_details WHERE version=? ORDER BY game_id", (version,)
    ) if game in targets}
    if payloads.keys() != targets:
        raise ValueError("扩展详情缓存不完整")
    path = snapshot_path(root, sha)
    with tempfile.TemporaryDirectory(dir=path.parent) as directory:
        stage = Path(directory)
        snapshot(stage, "expansions", len(payloads), lambda dst: build_index(dst, payloads, sha, completed))
        (stage / "expansions.sqlite.br").replace(path.with_suffix(".sqlite.br"))
        (stage / "expansions.sqlite").replace(path)
    return path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    collect.shared_args(parser)
    args = parser.parse_args()
    collect.check_run(args.run)
    targets = catalog.expansion_ids(catalog.read_catalog(args.catalog))
    # A separate queue keeps catalog refreshes and expansion retries independent.
    # Run the BGG jobs sequentially, with one request for stats and editions.
    with collect.state(args.out / "bgg-expansions") as db:
        collect.prepare_round(db, args.run, collect.digest(args.catalog), targets)
        pending = collect.collect(db, args.run, collect.token_for(args), with_versions=True)
        if not pending:
            print(publish(args.out, db, args.run))
    return int(bool(pending))


if __name__ == "__main__":
    raise SystemExit(main())
