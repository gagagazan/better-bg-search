"""Freeze completed details from independent collection runs without modifying them."""
import argparse
from collections.abc import Mapping
from contextlib import ExitStack, closing
import json
from pathlib import Path
import sqlite3
import tempfile

from pipeline import collect, expansions


class CachedGames(Mapping):
    """Hold IDs and read transactions, never all response bodies at once."""

    def __init__(self):
        self.sources = {}
        self.latest = 0

    def add(self, db, sha, known, included):
        db.execute("BEGIN")
        run = db.execute("SELECT id FROM rounds WHERE input_sha256=? AND detail_version=? "
                         "ORDER BY rowid DESC LIMIT 1", (sha, collect.DETAIL_VERSION)).fetchone()
        if not run:
            raise ValueError("采集库与目录指纹或详情版本不符")
        for game, fetched in db.execute("""
            SELECT c.game_id,c.fetched FROM cached_details c JOIN queue q USING(game_id)
            WHERE q.round_id=? AND q.completed IS NOT NULL AND c.version=?
        """, (run[0], collect.DETAIL_VERSION)):
            if game not in known:
                raise ValueError(f"目录中没有 BGG {game}")
            if game in included:
                continue
            if game not in self.sources or fetched > self.sources[game][1]:
                self.sources[game] = (db, fetched)
                self.latest = max(self.latest, fetched)

    def __iter__(self):
        return iter(self.sources)

    def __len__(self):
        return len(self.sources)

    def __contains__(self, game):
        return game in self.sources

    def __getitem__(self, game):
        db, _ = self.sources[game]
        return db.execute("SELECT xml FROM cached_details WHERE game_id=?", (game,)).fetchone()[0]


def freeze(manifest, states, output):
    manifest = manifest.resolve()
    root = manifest.parents[2] if manifest.name == "manifest.json" else manifest.parent
    info = json.loads(manifest.read_text())
    sha = info["source"]["input_sha256"]
    base = expansions.snapshot_path(root, sha)
    if output.exists() or output.is_symlink():
        raise ValueError("请选择新的快照文件名")
    output.parent.mkdir(parents=True, exist_ok=True)
    with ExitStack() as stack:
        def read(path):
            return stack.enter_context(closing(sqlite3.connect(path.resolve().as_uri()+"?mode=ro", uri=True)))

        def ids(key, table):
            db = read(root / info["artifacts"][key]["sqlite"]["file"])
            return {r[0] for r in db.execute(f"SELECT id FROM {table}")}

        catalog, included = ids("catalog", "games"), ids("details", "details")
        payloads = CachedGames()
        for state in states:
            payloads.add(read(state), sha, catalog, included)
        if not payloads:
            raise ValueError("没有已收齐的补充详情")
        if base.is_file():
            previous = read(base)
            if any(game not in payloads for game, in previous.execute("SELECT id FROM details")):
                raise ValueError("缺少已有的扩展详情，请同时指定原扩展采集库")
        with tempfile.TemporaryDirectory(dir=output.parent) as directory:
            temp = Path(directory) / "details.sqlite"
            with closing(sqlite3.connect(temp)) as db:
                db.execute("PRAGMA foreign_keys=ON")
                expansions.build_index(db, payloads, sha, payloads.latest, cover_links=True)
                db.commit()
                if db.execute("PRAGMA quick_check").fetchone() != ("ok",):
                    raise ValueError("补充索引未通过完整性检查")
            output.hardlink_to(temp)
    return len(payloads)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", required=True, type=Path)
    parser.add_argument("--state", required=True, action="append", type=Path)
    parser.add_argument("--out", required=True, type=Path)
    args = parser.parse_args()
    print(freeze(args.manifest, args.state, args.out), "款补充详情", args.out)
