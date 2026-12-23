"""Freeze age and language summaries and player-count votes separately from immutable gameplay snapshots."""
import argparse
from contextlib import closing, ExitStack
import json
from pathlib import Path
import re
import sqlite3
import tempfile
import xml.etree.ElementTree as ET

from pipeline.supplement import CachedGames, read_fallbacks


def distribution(item, name):
    votes = {}
    for result in item.findall(f"poll[@name='{name}']/results/result"):
        raw = result.get("level") or result.get("value", "")
        level = 21 if raw == "21 and up" else int(raw)
        count = int(result.get("numvotes"))
        if count < 0 or level < 1 or (name == "language_dependence" and level > 5):
            raise ValueError(f"无效投票 {name} {raw}")
        if count:
            votes[level] = votes.get(level, 0) + count
    return sorted(votes.items())


def median(votes):
    remaining = sum(count for _, count in votes) // 2
    for level, count in votes:
        remaining -= count
        if remaining < 0:
            return level
    return None


def player_votes(item):
    rows = []
    labels = ("Best", "Recommended", "Not Recommended")
    for group in item.findall("poll[@name='suggested_numplayers']/results"):
        players = group.get("numplayers", "")
        if not re.fullmatch(r"[0-9]+[+]?", players):
            raise ValueError(f"无效人数 {players}")
        counts = {r.get("value"): int(r.get("numvotes")) for r in group.findall("result")}
        if counts.keys() - set(labels) or any(n < 0 for n in counts.values()):
            raise ValueError(f"无效人数投票 {counts}")
        if sum(counts.values()):
            rows.append([players, *(counts.get(label, 0) for label in labels)])
    return rows


def extract(item):
    age = int(item.find("minage").get("value")) if item.find("minage") is not None else 0
    ages = distribution(item, "suggested_playerage")
    language = distribution(item, "language_dependence")
    players = player_votes(item)
    few = sum(1 << bit for bit, group in enumerate((ages, language))
              if 0 < sum(n for _, n in group) < 5)
    return (age if age > 0 else None, median(ages), median(language),
            few, json.dumps(players, separators=(",", ":")) if players else None)


def freeze(manifest, states, fallback, output):
    manifest = manifest.resolve()
    root = manifest.parents[2] if manifest.name == "manifest.json" else manifest.parent
    info = json.loads(manifest.read_text())
    if output.exists() or output.is_symlink():
        raise ValueError("请选择新的快照文件名")
    output.parent.mkdir(parents=True, exist_ok=True)
    sha = info["source"]["input_sha256"]
    sources = CachedGames()
    with ExitStack() as stack:
        def read(path):
            return stack.enter_context(closing(sqlite3.connect(path.resolve().as_uri()+"?mode=ro", uri=True)))
        catalog = read(root / info["artifacts"]["catalog"]["sqlite"]["file"])
        known = {row[0] for row in catalog.execute("SELECT id FROM games")}
        for path in states:
            sources.add(read(path), sha, known, set())
        archive = read_fallbacks(fallback, known, sources)
        with tempfile.TemporaryDirectory(dir=output.parent) as folder:
            path = Path(folder) / "polls.sqlite"
            with closing(sqlite3.connect(path)) as db, db:
                db.execute("CREATE TABLE source (sha TEXT)")
                db.execute("INSERT INTO source VALUES (?)", (sha,))
                db.execute("CREATE TABLE polls (id INTEGER PRIMARY KEY, age INTEGER, rage INTEGER, ld INTEGER, few INTEGER, players TEXT)")
                for source in (sources, archive):
                    for game, raw in source.items():
                        item = ET.fromstring(raw)
                        if int(item.get("id")) != game:
                            raise ValueError(f"BGG ID 不匹配 {game}")
                        db.execute("INSERT INTO polls VALUES (?,?,?,?,?,?)", (game, *extract(item)))
                print(db.execute("SELECT count(*),count(age),count(rage),count(ld),count(players) FROM polls").fetchone())
            output.hardlink_to(path)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--manifest", type=Path, required=True)
    parser.add_argument("--state", type=Path, action="append", required=True)
    parser.add_argument("--fallback-xml", type=Path, nargs="*", default=[])
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    freeze(args.manifest, args.state, args.fallback_xml, args.out)
