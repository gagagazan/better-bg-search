"""Import candidate and source-verified Chinese names by BGG ID."""

import json
from collections import defaultdict
from urllib.parse import urlsplit

from benchmark.data import positive, write_atomic
from pipeline.titles import chinese


SCHEMA = """
CREATE TABLE IF NOT EXISTS name_candidates (
    bgg_id INTEGER, gstone_id INTEGER, name TEXT,
    PRIMARY KEY (bgg_id, gstone_id, name)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS gstone_link_matches (
    bgg_id INTEGER, gstone_id INTEGER,
    PRIMARY KEY (bgg_id, gstone_id)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS verified_names (
    bgg_id INTEGER, name TEXT, edition TEXT NOT NULL,
    source_url TEXT NOT NULL, is_display INTEGER NOT NULL,
    PRIMARY KEY (bgg_id, name)
) WITHOUT ROWID;
CREATE UNIQUE INDEX IF NOT EXISTS verified_display_name
ON verified_names(bgg_id) WHERE is_display=1;
"""


def import_names(db, verified_file=None, gstone_links=None):
    db.executescript(SCHEMA)
    with db:
        if verified_file:
            import_verified(db, json.loads(verified_file.read_text()))
        if gstone_links:
            records = json.loads(gstone_links.read_text())
            if not isinstance(records, dict):
                raise ValueError("集石外链文件应为以集石 ID 为键的 JSON 对象")
            for site_id, match in records.items():
                bgg_id = positive(match.get("bgg_id")) if isinstance(match, dict) else None
                gstone_id = positive(site_id)
                if not bgg_id or not gstone_id:
                    raise ValueError("集石外链需要有效的 BGG ID 和集石 ID")
                db.execute("INSERT OR IGNORE INTO gstone_link_matches VALUES (?, ?)", (bgg_id, gstone_id))
                if name := chinese(match.get("name")):
                    db.execute("INSERT OR IGNORE INTO name_candidates VALUES (?, ?, ?)", (bgg_id, gstone_id, name))


def import_verified(db, records):
    if not isinstance(records, list):
        raise ValueError("核实译名文件应为 JSON 数组")
    seen, display_ids = set(), set()
    for row in records:
        if not isinstance(row, dict):
            raise ValueError("每条核实译名应为 JSON 对象")
        bgg_id = positive(row.get("bgg_id"))
        name, edition, url = (row.get(key) for key in ("name", "edition", "source_url"))
        display = row.get("display")
        if not bgg_id or not all(isinstance(v, str) and v.strip() for v in (name, edition, url)):
            raise ValueError("核实译名需要有效的 BGG ID、名称、版本和来源 URL")
        name, edition, url = name.strip(), edition.strip(), url.strip()
        source = urlsplit(url)
        if source.scheme not in ("https", "http") or not source.hostname or type(display) is not bool:
            raise ValueError("核实译名需要公开来源 URL 和布尔型 display")
        if (bgg_id, name) in seen or (display and bgg_id in display_ids):
            raise ValueError(f"BGG {bgg_id} 在导入文件中有重复译名或多个展示名")
        seen.add((bgg_id, name))
        if display:
            display_ids.add(bgg_id)
            db.execute("UPDATE verified_names SET is_display=0 WHERE bgg_id=? AND is_display=1", (bgg_id,))
        db.execute("INSERT OR REPLACE INTO verified_names VALUES (?, ?, ?, ?, ?)",
                   (bgg_id, name, edition, url, int(display)))


def write_json(path, value):
    write_atomic(path, (json.dumps(value, ensure_ascii=False, indent=2) + "\n").encode("utf-8"))


def export_candidates(db, rows, targets, path):
    candidates = [
        {"bgg_id": bgg_id, "gstone_id": gstone_id, "name": name}
        for bgg_id, gstone_id, name in db.execute("SELECT * FROM name_candidates ORDER BY bgg_id, name, gstone_id")
    ]
    names = defaultdict(set)
    for row in candidates:
        names[row["bgg_id"]].add(row["name"])
    verified = {row[0] for row in db.execute("SELECT bgg_id FROM verified_names WHERE is_display=1")}
    target_set = set(targets)
    summary = {
        "candidate_rows": len(candidates),
        "candidate_ids": len(names),
        "top_candidate_ids": len(target_set & names.keys()),
        "top_verified_display_ids": len(target_set & verified),
    }
    write_json(path, {
        "summary": summary,
        "candidates": candidates,
        "conflicts": [
            {"bgg_id": game_id, "names": sorted(values)}
            for game_id, values in names.items() if len(values) > 1
        ],
        "top_without_candidate": [game_id for game_id in targets if game_id not in names and game_id not in verified],
        "top_without_verified_name": [
            {"bgg_id": game_id, "rank": rows[game_id][3], "name": rows[game_id][1]}
            for game_id in targets if game_id not in verified
        ],
    })
    return summary
