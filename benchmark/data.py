"""Build local-only SQLite snapshots from the BGG ranks export and Thing XML."""

import argparse
import csv
import hashlib
import http.client
import io
import json
import math
import os
import re
import sqlite3
import subprocess
import time
import xml.etree.ElementTree as ET
import zipfile
from contextlib import closing, contextmanager
from pathlib import Path


SEED = b"better-bg-search-bgg-v1:"
SAMPLE_SIZE = 625
BATCH_SIZE = 20
API_HOST = "boardgamegeek.com"
CSV_COLUMNS = {"id", "name", "yearpublished", "rank", "average", "usersrated"}
SUMMARY_LABELS = {
    "best": {"bestwith"},
    "recommended": {"recommendedwith", "recommmendedwith"},
}
SCHEMA = """
CREATE TABLE games (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    year INTEGER,
    rank INTEGER,
    average REAL,
    ratings INTEGER NOT NULL
)
"""
DETAIL_SCHEMA = """
CREATE TABLE details (
    id INTEGER PRIMARY KEY REFERENCES games(id),
    best_two INTEGER,
    recommended_two INTEGER,
    max_minutes INTEGER,
    is_expansion INTEGER
)
"""


def integer(value):
    text = str(value).strip()
    return int(text) if re.fullmatch(r"-?[0-9]+", text) else None


def positive(value):
    number = integer(value)
    return number if number is not None and number > 0 else None


@contextmanager
def csv_input(path):
    if zipfile.is_zipfile(path):
        with zipfile.ZipFile(path) as archive:
            names = [name for name in archive.namelist() if name.endswith(".csv")]
            if len(names) != 1:
                raise ValueError("Expected exactly one CSV in the BGG archive")
            with archive.open(names[0]) as raw, io.TextIOWrapper(raw, encoding="utf-8-sig", newline="") as source:
                yield source
    else:
        with path.open(encoding="utf-8-sig", newline="") as source:
            yield source


def read_catalog(path):
    rows = {}
    with csv_input(path) as source:
        reader = csv.DictReader(source)
        if not CSV_COLUMNS.issubset(reader.fieldnames or ()):
            raise ValueError("Missing columns in BGG ranks CSV")
        for row in reader:
            game_id = positive(row["id"])
            name = row["name"]
            if game_id is None or game_id in rows or not name or not name.strip():
                raise ValueError(f"Invalid or duplicate game on CSV line {reader.line_num}")
            average = float(row["average"] or 0)
            if not math.isfinite(average) or not 0 <= average <= 10:
                raise ValueError(f"Invalid average on CSV line {reader.line_num}")
            rows[game_id] = (
                game_id, name, integer(row["yearpublished"]) or None, positive(row["rank"]),
                average or None, positive(row["usersrated"]) or 0,
            )
    if not rows:
        raise ValueError("BGG ranks CSV is empty")
    return rows


def choose_sample(game_ids):
    return sorted(game_ids, key=lambda game_id: (
        hashlib.sha256(SEED + str(game_id).encode("ascii")).digest(), game_id,
    ))[:SAMPLE_SIZE]


def summary_contains_two(item, kind):
    summary = item.find("poll-summary[@name='suggested_numplayers']")
    if summary is None:
        return None
    for result in summary.findall("result"):
        if result.get("name") in SUMMARY_LABELS[kind]:
            value = result.get("value", "")
            break
    else:
        return None
    label = {"best": "Best", "recommended": "Recommended"}[kind]
    match = re.fullmatch(rf"{label} with (.+) players?", value.strip(), re.IGNORECASE)
    if match is None:
        return None
    ranges = re.split(r"\s*(?:,|\band\b|&)\s*", match[1], flags=re.IGNORECASE)
    contains = False
    for part in filter(None, ranges):
        numbers = re.fullmatch(r"([1-9][0-9]*)(?:\s*[-–—]\s*([1-9][0-9]*))?(\+)?", part)
        if numbers is None:
            return None
        start = int(numbers[1])
        end = int(numbers[2] or start)
        if end < start:
            return None
        contains |= start <= 2 and (numbers[3] is not None or 2 <= end)
    return int(contains)


def parse_detail(item):
    expansion = {"boardgame": 0, "boardgameexpansion": 1}.get(item.get("type"))
    max_time = item.find("maxplaytime")
    return (
        summary_contains_two(item, "best"),
        summary_contains_two(item, "recommended"),
        positive(max_time.get("value")) if max_time is not None else None,
        expansion,
    )


def read_batch(data, ids):
    root = ET.fromstring(data)
    if root.tag != "items":
        raise ValueError("Expected a BGG Thing items response")
    details = {}
    for item in root.findall("item"):
        game_id = positive(item.get("id"))
        if game_id not in ids or game_id in details:
            raise ValueError("Unexpected or duplicate item in BGG Thing response")
        details[game_id] = parse_detail(item)
    return details


def write_atomic(path, data):
    pending = path.with_suffix(path.suffix + ".part")
    pending.write_bytes(data)
    pending.replace(path)


def fetch_batch(connection, ids, token):
    route = "/xmlapi2/thing?id=" + ",".join(map(str, ids))
    for attempt in range(4):
        connection.request("GET", route, headers={
            "Authorization": f"Bearer {token}", "User-Agent": "better-bg-search benchmark/1",
        })
        response = connection.getresponse()
        body = response.read()
        if response.status == 200:
            read_batch(body, ids)
            return body
        if response.status not in (202, 429, 500, 502, 503, 504):
            raise RuntimeError(f"BGG Thing returned HTTP {response.status}")
        if attempt < 3:
            time.sleep(max(5 * (2 ** attempt), positive(response.getheader("Retry-After")) or 0))
    raise RuntimeError(f"BGG Thing remained unavailable (HTTP {response.status})")


def load_details(ids, directory, token):
    directory.mkdir(exist_ok=True)
    details = {}
    batches = 0
    failures = []
    with closing(http.client.HTTPSConnection(API_HOST, timeout=30)) as connection:
        for offset in range(0, len(ids), BATCH_SIZE):
            batch = ids[offset:offset + BATCH_SIZE]
            cache_key = hashlib.sha256(",".join(map(str, batch)).encode()).hexdigest()[:24]
            path = directory / f"{cache_key}.xml"
            if not path.is_file() and token:
                if batches:
                    time.sleep(5)
                batches += 1
                try:
                    write_atomic(path, fetch_batch(connection, batch, token))
                except (OSError, http.client.HTTPException, RuntimeError, ValueError, ET.ParseError) as error:
                    failures.append(str(error))
                    print(f"BGG detail batch stopped: {error}", flush=True)
                    token = None
            if path.is_file():
                details.update(read_batch(path.read_bytes(), batch))
    return details, failures


def summarize(ids, details, kind):
    counts = {"match": 0, "no_match": 0, "unknown": 0}
    matches = set()
    for game_id in ids:
        best, recommended, minutes, expansion = details.get(game_id, (None,) * 4)
        two_players = best if kind == "best" else recommended
        if two_players == 0 or expansion == 1 or (minutes is not None and minutes > 60):
            counts["no_match"] += 1
        elif two_players == 1 and expansion == 0 and minutes is not None:
            counts["match"] += 1
            matches.add(game_id)
        else:
            counts["unknown"] += 1
    return {**counts, "decidable": counts["match"] + counts["no_match"]}, matches


def build_snapshot(directory, label, rows, details=None):
    path = directory / f"{label}.sqlite"
    pending = directory / f"{label}.sqlite.part"
    pending.unlink(missing_ok=True)
    with closing(sqlite3.connect(pending)) as db:
        db.execute("PRAGMA page_size = 4096")
        db.execute(SCHEMA)
        db.executemany("INSERT INTO games VALUES (?, ?, ?, ?, ?, ?)", sorted(rows))
        db.execute("CREATE INDEX games_rank ON games(rank IS NULL, rank, id)")
        if details is not None:
            db.execute(DETAIL_SCHEMA)
            db.executemany("INSERT INTO details VALUES (?, ?, ?, ?, ?)", (
                (game_id, *detail) for game_id, detail in sorted(details.items())
            ))
        db.commit()
        db.execute("VACUUM")
        if db.execute("PRAGMA integrity_check").fetchone() != ("ok",):
            raise RuntimeError("SQLite integrity check failed")
        if details is not None:
            for kind in SUMMARY_LABELS:
                _, expected = summarize([row[0] for row in rows], details, kind)
                actual = set(row[0] for row in db.execute(
                    f"SELECT id FROM details WHERE {kind}_two = 1 "
                    "AND max_minutes BETWEEN 1 AND 60 AND is_expansion = 0"
                ))
                if actual != expected:
                    raise RuntimeError(f"SQLite results differ for {kind}")
    packed = path.with_suffix(".sqlite.br")
    pending_packed = packed.with_suffix(".br.part")
    with pending_packed.open("wb") as output:
        subprocess.run(["brotli", "-q", "11", "-c", str(pending)], stdout=output, check=True)
    pending.replace(path)
    pending_packed.replace(packed)
    size = packed.stat().st_size
    return {"rows": len(rows), "raw_bytes": path.stat().st_size, "brotli_bytes": size,
            "brotli_bytes_per_row": round(size / len(rows), 2)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("catalog", type=Path)
    parser.add_argument("--out", type=Path, default=Path(".benchmark"))
    parser.add_argument("--snapshot-date", help="YYYY-MM-DD, or inferred from the archive filename")
    parser.add_argument("--source", default="BGG 官方排名导出", help="Provenance label for the report")
    parser.add_argument("--token-file", type=Path)
    args = parser.parse_args()

    rows = read_catalog(args.catalog)
    ids = choose_sample(rows)
    args.out.mkdir(mode=0o700, parents=True, exist_ok=True)
    write_atomic(args.out / "sample-ids.json", json.dumps(ids, indent=2).encode())
    token = args.token_file.read_text().strip() if args.token_file else os.getenv("BGG_TOKEN")
    date = re.search(r"\d{4}-\d{2}-\d{2}", args.catalog.name)
    manifest = {
        "source": args.source,
        "snapshot_date": args.snapshot_date or (date[0] if date else None),
        "catalog_sha256": hashlib.sha256(args.catalog.read_bytes()).hexdigest(),
        "sample_seed": SEED.decode(),
        "snapshots": {
            "catalog": build_snapshot(args.out, "catalog", list(rows.values())),
        },
    }
    sample_rows = [rows[game_id] for game_id in ids]
    details, failures = load_details(ids, args.out / "xml", token)
    manifest["snapshots"]["sample_base"] = build_snapshot(args.out, "sample_base", sample_rows)
    manifest["snapshots"]["sample"] = build_snapshot(args.out, "sample", sample_rows, details)
    manifest["details"] = {
        "requested": len(ids), "received": len(details), "failures": failures,
        "coverage": dict(zip(("best_two", "recommended_two", "max_minutes", "is_expansion"),
                             (sum(row[i] is not None for row in details.values()) for i in range(4)))),
        "filters": {kind: summarize(ids, details, kind)[0] for kind in SUMMARY_LABELS},
    }
    write_atomic(args.out / "data.json", (json.dumps(manifest, indent=2, ensure_ascii=False) + "\n").encode())
    print(json.dumps(manifest, indent=2, ensure_ascii=False))
    if failures or (token and len(details) != len(ids)):
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
