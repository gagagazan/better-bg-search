"""Collect and cache BGG Thing responses for a fixed catalog update."""

import argparse
import fcntl
import gzip
import hashlib
import http.client
import json
import os
import re
import sqlite3
import time
import xml.etree.ElementTree as ET
from contextlib import closing, contextmanager
from email.utils import parsedate_to_datetime
from pathlib import Path

from benchmark.data import API_HOST, BATCH_SIZE, positive
from pipeline.catalog import read_catalog, top_ids


DETAIL_VERSION = 1
ROTATE_COUNT = 2000
REQUEST_INTERVAL = 5
SCHEMA = """
CREATE TABLE IF NOT EXISTS rounds (
    id TEXT PRIMARY KEY,
    input_sha256 TEXT NOT NULL,
    targets TEXT NOT NULL,
    detail_version INTEGER NOT NULL,
    started REAL NOT NULL,
    collected REAL
);
CREATE TABLE IF NOT EXISTS queue (
    round_id TEXT NOT NULL,
    game_id INTEGER NOT NULL,
    position INTEGER NOT NULL,
    phase TEXT NOT NULL,
    completed REAL,
    PRIMARY KEY (round_id, game_id)
);
CREATE TABLE IF NOT EXISTS responses (
    id INTEGER PRIMARY KEY,
    round_id TEXT NOT NULL,
    received REAL NOT NULL,
    xml_gzip BLOB NOT NULL
);
CREATE TABLE IF NOT EXISTS cached_details (
    game_id INTEGER PRIMARY KEY,
    version INTEGER NOT NULL,
    fetched REAL NOT NULL,
    response_id INTEGER NOT NULL REFERENCES responses(id),
    xml BLOB NOT NULL
);
CREATE TABLE IF NOT EXISTS requests (
    id INTEGER PRIMARY KEY,
    round_id TEXT NOT NULL,
    started REAL NOT NULL,
    elapsed REAL,
    status INTEGER,
    wait_until REAL NOT NULL
);
"""


def digest(path):
    with path.open("rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest()


@contextmanager
def state(out):
    out.mkdir(mode=0o700, parents=True, exist_ok=True)
    with (out / "update.lock").open("a") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError as exc:
            raise ValueError("同一输出目录已有更新在运行") from exc
        with closing(sqlite3.connect(out / "state.sqlite")) as db:
            db.execute("PRAGMA foreign_keys = ON")
            db.execute("PRAGMA journal_mode = WAL")
            db.executescript(SCHEMA)
            yield db


def prepare_round(db, run, input_sha, targets):
    existing = db.execute(
        "SELECT input_sha256, targets, detail_version FROM rounds WHERE id=?", (run,),
    ).fetchone()
    encoded = json.dumps(targets)
    if existing is not None:
        if existing != (input_sha, encoded, DETAIL_VERSION):
            raise ValueError("该轮次绑定了其他目录文件或详情版本，请指定新轮次")
        if db.execute("SELECT id FROM rounds ORDER BY rowid DESC LIMIT 1").fetchone() != (run,):
            raise ValueError("已有更新的轮次，请续跑最新轮次")
        return
    cached = {
        game_id: (version, fetched)
        for game_id, version, fetched in db.execute("SELECT game_id, version, fetched FROM cached_details")
    }
    previous = db.execute("SELECT targets FROM rounds ORDER BY rowid DESC LIMIT 1").fetchone()
    previous_targets = set(json.loads(previous[0])) if previous else set()
    valid = [game_id for game_id in targets
             if game_id in previous_targets and cached.get(game_id, (None,))[0] == DETAIL_VERSION]
    eligible = set(valid)
    pending = [(game_id, "补齐") for game_id in targets if game_id not in eligible]
    old = sorted(valid, key=lambda game_id: (cached[game_id][1], game_id))[:ROTATE_COUNT]
    pending.extend((game_id, "刷新") for game_id in old)
    with db:
        db.execute("INSERT INTO rounds VALUES (?, ?, ?, ?, ?, NULL)",
                   (run, input_sha, encoded, DETAIL_VERSION, time.time()))
        db.executemany("INSERT INTO queue VALUES (?, ?, ?, ?, NULL)",
                       ((run, game_id, position, phase)
                        for position, (game_id, phase) in enumerate(pending)))


def pending_ids(db, run):
    return [row[0] for row in db.execute(
        "SELECT game_id FROM queue WHERE round_id=? AND completed IS NULL ORDER BY position", (run,),
    )]


def retry_delay(header):
    if not header:
        return 0
    try:
        return max(0, int(header))
    except ValueError:
        try:
            return max(0, parsedate_to_datetime(header).timestamp() - time.time())
        except (TypeError, ValueError, OverflowError):
            return 0


def request_batch(db, run, ids, token, *, versions=False, stats=None):
    # Existing versions-only and stats-only jobs share the same rate limiter.
    if stats is None:
        stats = not versions
    option = "&".join(key for key, enabled in (("stats=1", stats), ("versions=1", versions)) if enabled)
    route = f"/xmlapi2/thing?{option}&id=" + ",".join(map(str, ids))
    for attempt in range(4):
        wait_until = db.execute("SELECT MAX(wait_until) FROM requests").fetchone()[0]
        if wait_until:
            time.sleep(max(0, wait_until - time.time()))
        started = time.time()
        with db:
            request_id = db.execute(
                "INSERT INTO requests(round_id, started, wait_until) VALUES (?, ?, ?)",
                (run, started, started + REQUEST_INTERVAL),
            ).lastrowid
        response_status = None
        delay = 0
        success = False
        try:
            with closing(http.client.HTTPSConnection(API_HOST, timeout=35)) as connection:
                connection.request("GET", route, headers={
                    "Authorization": f"Bearer {token}", "Accept-Encoding": "gzip",
                    "User-Agent": "better-bg-search/1",
                })
                response = connection.getresponse()
                response_status = response.status
                delay = max(delay, retry_delay(response.getheader("Retry-After")))
                if response_status == 429:
                    delay = max(delay, 120)
                body = response.read()
                if response_status == 200:
                    result = gzip.decompress(body) if response.getheader("Content-Encoding") == "gzip" else body
                    success = True
                    return result
                if response_status not in (202, 429, 500, 502, 503, 504):
                    raise RuntimeError(f"BGG Thing 返回 HTTP {response_status}")
        except (OSError, http.client.HTTPException):
            if attempt == 3:
                raise
        finally:
            ended = time.time()
            if not success:
                delay = max(delay, REQUEST_INTERVAL * 2 ** attempt)
            # Include network time in the normal start-to-start interval.
            wait_until = max(started + REQUEST_INTERVAL, ended + delay)
            with db:
                db.execute("UPDATE requests SET elapsed=?, status=?, wait_until=? WHERE id=?",
                           (ended - started, response_status, wait_until, request_id))
    raise RuntimeError(f"BGG Thing 重试后仍返回 HTTP {response_status}")


def save_response(db, run, ids, body, *, with_versions=False):
    if with_versions:
        # A missing <versions> is different from an explicitly empty list.
        from pipeline.versions import version_ids
        version_ids(body, set(ids))
    root = ET.fromstring(body)
    if root.tag != "items":
        raise ValueError("BGG Thing 返回了意外的 XML")
    expected = set(ids)
    items = {}
    for item in root.findall("item"):
        game_id = positive(item.get("id"))
        if game_id not in expected or game_id in items or item.get("type") not in (
            "boardgame", "boardgameexpansion",
        ) or item.find("statistics/ratings") is None:
            raise ValueError("BGG Thing 返回了意外、重复或缺少统计结构的条目")
        items[game_id] = ET.tostring(item, encoding="utf-8")
    if not items:
        return 0
    received = time.time()
    with db:
        response_id = db.execute(
            "INSERT INTO responses(round_id, received, xml_gzip) VALUES (?, ?, ?)",
            (run, received, gzip.compress(body, compresslevel=3, mtime=0)),
        ).lastrowid
        db.executemany(
            "INSERT OR REPLACE INTO cached_details VALUES (?, ?, ?, ?, ?)",
            ((game_id, DETAIL_VERSION, received, response_id, item) for game_id, item in items.items()),
        )
        db.executemany("UPDATE queue SET completed=? WHERE round_id=? AND game_id=?",
                       ((received, run, game_id) for game_id in items))
    return len(items)


def collect(db, run, token, *, with_versions=False):
    pending = pending_ids(db, run)
    if pending and not token:
        print(f"本轮待采集 {len(pending):,} 款，需要 BGG 应用令牌", flush=True)
        return pending
    total = len(pending)
    if total:
        print(f"{run} 待采集 {total:,} 款，共 {(total + BATCH_SIZE - 1) // BATCH_SIZE:,} 批", flush=True)
    received = 0
    for offset in range(0, total, BATCH_SIZE):
        batch = pending[offset:offset + BATCH_SIZE]
        try:
            options = {"stats": True, "versions": True} if with_versions else {}
            body = request_batch(db, run, batch, token, **options)
            count = save_response(db, run, batch, body, with_versions=with_versions)
        except (OSError, http.client.HTTPException, RuntimeError, ValueError, ET.ParseError) as exc:
            print(f"采集中断。{exc}", flush=True)
            break
        received += count
        if count != len(batch):
            print(f"本批返回 {count}/{len(batch)} 款，缺失条目保留在队列中", flush=True)
        if offset == 0 or (offset // BATCH_SIZE + 1) % 10 == 0 or offset + BATCH_SIZE >= total:
            print(f"本次已收到 {received:,}/{total:,} 款", flush=True)
    pending = pending_ids(db, run)
    if not pending:
        with db:
            db.execute("UPDATE rounds SET collected=COALESCE(collected, ?) WHERE id=?", (time.time(), run))
    return pending


def shared_args(parser):
    parser.add_argument("catalog", type=Path)
    parser.add_argument("--run", required=True, help="新一轮使用新的唯一标识，重试沿用原标识")
    parser.add_argument("--out", type=Path, default=Path(".data"))
    parser.add_argument("--token-file", type=Path)


def token_for(args):
    return args.token_file.read_text().strip() if args.token_file else os.environ.get("BGG_TOKEN")


def check_run(run):
    if re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,79}", run) is None:
        raise ValueError("轮次标识只能包含 ASCII 字母、数字、点、下划线和连字符")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    shared_args(parser)
    args = parser.parse_args()
    check_run(args.run)
    rows = read_catalog(args.catalog)
    with state(args.out) as db:
        prepare_round(db, args.run, digest(args.catalog), top_ids(rows))
        return int(bool(collect(db, args.run, token_for(args))))


if __name__ == "__main__":
    raise SystemExit(main())
