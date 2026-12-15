import csv
import gzip
import json
import sqlite3
import tempfile
import unittest
from contextlib import closing
from pathlib import Path
from unittest.mock import patch

from pipeline.catalog import COLUMNS
from pipeline.collect import DETAIL_VERSION, pending_ids, prepare_round, save_response, state
from pipeline.update import main


def thing(ids):
    return ("<items>" + "".join(f"""
    <item id="{game_id}" type="boardgame">
        <name type="primary" value="Original {game_id}"/>
        <name type="alternate" value="Alias {game_id}"/>
        <minplayers value="1"/><maxplayers value="6"/><minplaytime value="30"/>
        <maxplaytime value="60"/><playingtime value="60"/>
        <link type="boardgamemechanic" id="2023" value="Cooperative Game"/>
        <link type="boardgamecategory" id="1010" value="Fantasy"/>
        <poll-summary name="suggested_numplayers">
            <result name="bestwith" value="Best with 1, 3–5 players"/>
            <result name="recommmendedwith" value="Recommended with 2+ players"/>
        </poll-summary>
        <statistics><ratings><averageweight value="2.75"/><numweights value="30"/></ratings></statistics>
    </item>
    """ for game_id in ids) + "</items>").encode()


def write_catalog(path, rank_by_id):
    with path.open("w", newline="") as output:
        writer = csv.DictWriter(output, COLUMNS)
        writer.writeheader()
        for game_id, rank in rank_by_id.items():
            writer.writerow(dict(id=game_id, name=f"Original {game_id}", rank=rank, is_expansion=0,
                                 yearpublished=-100, average=8, bayesaverage=7.5, usersrated=20,
                                 familygames_rank=50))
        writer.writerow(dict(id=200, name="Expansion", rank=3, is_expansion=1))


class UpdateTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.directory = Path(temp.name)
        self.out = self.directory / "out"
        self.token = self.directory / "token"
        self.token.write_text("fixture-token")

    def run_update(self, csv_path, run, upstream, *flags):
        argv = ["update", str(csv_path), "--run", run, "--out", str(self.out),
                "--token-file", str(self.token), *map(str, flags)]
        with patch("sys.argv", argv), patch("pipeline.collect.request_batch", side_effect=upstream):
            return main()

    def current(self):
        return json.loads((self.out / "current.json").read_text())

    def test_rank_change_partial_batch_preserves_old_version_and_resumes_only_pending(self):
        first = self.directory / "first.csv"
        second = self.directory / "second.csv"
        write_catalog(first, {1: 1, 2: 2, 3: 10001})
        write_catalog(second, {3: 1, 1: 2, 2: 10001})
        candidates = self.directory / "links.json"
        candidates.write_text(json.dumps({
            "10": {"bgg_id": 1, "name": "游戏一"},
            "11": {"bgg_id": "1", "name": "游戏一新版"},
            "13": {"bgg_id": 2, "name": "候选二"},
            "14": {"bgg_id": 3, "name": "Original 3"},
        }))
        verified = self.directory / "verified.json"
        verified.write_text(json.dumps([{
            "bgg_id": 1, "name": "正式名", "edition": "中文版",
            "source_url": "https://publisher.example/title", "display": True,
        }]))
        calls = []

        def uptodate(db, run, ids, token):
            calls.append(ids)
            return thing(ids)

        self.assertEqual(self.run_update(first, "first", uptodate, "--gstone-links", candidates,
                                         "--verified-names", verified), 0)
        self.assertEqual(calls, [[1, 2]])
        original = self.current()
        self.assertEqual(original["gstone_link_count"], 2)
        self.assertEqual(original["filters"]["recommended"]["match"], 2)
        self.assertEqual(original["filters"]["best"]["match"], 0)
        self.assertEqual(original["artifacts"]["catalog"]["rows"], 4)
        with closing(sqlite3.connect(self.out / original["artifacts"]["catalog"]["sqlite"]["file"])) as db:
            self.assertEqual(len(db.execute("PRAGMA table_info(games)").fetchall()), 16)
            self.assertEqual(db.execute("SELECT yearpublished,bayesaverage,familygames_rank FROM games WHERE id=1")
                             .fetchone(), (-100, 7.5, 50))
            self.assertEqual(db.execute(
                "SELECT display_name,name_source FROM game_names WHERE id<=3 ORDER BY id"
            ).fetchall(), [("Original 1", "original"), ("候选二", "gstone"), ("Original 3", "original")])
            self.assertEqual(db.execute("SELECT name FROM verified_names WHERE bgg_id=1").fetchone(), ("正式名",))
            self.assertEqual(db.execute("SELECT id,gstone_url FROM game_names WHERE id<=3 ORDER BY id").fetchall(), [
                (1, None), (2, "https://www.gstonegames.com/game/info-13.html"),
                (3, "https://www.gstonegames.com/game/info-14.html"),
            ])
        with closing(sqlite3.connect(self.out / original["artifacts"]["details"]["sqlite"]["file"])) as db:
            self.assertEqual(db.execute(
                "SELECT min_players,max_players FROM player_ranges WHERE game_id=1 AND kind='best' ORDER BY position",
            ).fetchall(), [(1, 1), (3, 5)])
            self.assertEqual(db.execute(
                "SELECT min_players,max_players FROM player_ranges WHERE game_id=1 AND kind='recommended'",
            ).fetchall(), [(2, None)])
            self.assertEqual(db.execute("SELECT weight,weight_votes FROM details WHERE id=1").fetchone(), (2.75, 30))

        def partial(db, run, ids, token):
            calls.append(ids)
            return thing([1])

        self.assertEqual(self.run_update(second, "second", partial), 1)
        self.assertEqual(calls[-1], [3, 1])
        self.assertEqual(self.current(), original)
        progress = json.loads((self.out / "progress.json").read_text())
        self.assertEqual(progress["missing_ids"], [3])
        self.assertEqual(progress["pending_ids"], [3])

        self.assertEqual(self.run_update(second, "second", uptodate, "--gstone-links", candidates), 0)
        self.assertEqual(calls[-1], [3])
        refreshed = self.current()
        with closing(sqlite3.connect(self.out / refreshed["artifacts"]["details"]["sqlite"]["file"])) as db:
            self.assertEqual(db.execute("SELECT id FROM details ORDER BY id").fetchall(), [(1,), (3,)])
        with closing(sqlite3.connect(self.out / "state.sqlite")) as db:
            self.assertEqual(db.execute("SELECT count(*) FROM cached_details").fetchone(), (3,))
            self.assertEqual(gzip.decompress(db.execute("SELECT xml_gzip FROM responses").fetchone()[0]), thing([1, 2]))
        self.assertEqual(self.run_update(second, "second", lambda *_: self.fail("Fetched again")), 0)
        self.assertEqual(self.current(), refreshed)
        report = json.loads((self.out / "name-candidates.json").read_text())
        self.assertEqual(report["summary"]["candidate_rows"], 3)
        self.assertEqual(report["top_without_candidate"], [3])
        self.assertEqual(report["conflicts"][0]["bgg_id"], 1)

    def test_cached_title_change_refreshes_index_without_refetching(self):
        path = self.directory / "catalog.csv"
        write_catalog(path, {1: 1, 2: 2, 3: 3})
        candidates = self.directory / "names.json"
        candidates.write_text(json.dumps({"40": {"bgg_id": 1, "name": "First"}}))

        def upstream(*_):
            return thing([1, 2, 3]).decode().replace("Alias 1", "中文一").replace("Alias 2", "中文二").encode()

        self.assertEqual(self.run_update(path, "initial", upstream, "--gstone-links", candidates), 0)
        old = self.current()
        self.assertEqual(old["display_names"]["top"], {"gstone": 0, "bgg": 2, "original": 1})
        candidates.write_text(json.dumps({"40": {"bgg_id": 1, "name": "集石名"}}))
        self.assertEqual(self.run_update(path, "initial", lambda *_: self.fail("unexpected BGG request"),
                                         "--gstone-links", candidates), 0)
        current = self.current()
        self.assertNotEqual(current["fingerprint"], old["fingerprint"])
        self.assertEqual(current["display_names"]["top"], {"gstone": 1, "bgg": 1, "original": 1})
        with closing(sqlite3.connect(self.out / current["artifacts"]["catalog"]["sqlite"]["file"])) as db:
            self.assertEqual(db.execute(
                "SELECT original_name,display_name,name_source FROM game_names WHERE id<=3 ORDER BY id"
            ).fetchall(), [("Original 1", "集石名", "gstone"), ("Original 2", "中文二", "bgg"),
                           ("Original 3", "Original 3", "original")])

    def test_refresh_picks_the_oldest_and_leaves_cache_on_failure(self):
        with state(self.out) as db:
            prepare_round(db, "initial", "sha", [1, 2, 3, 4])
            for number in range(1, 5):
                with patch("pipeline.collect.time.time", return_value=number):
                    save_response(db, "initial", [number], thing([number]))
            db.execute("UPDATE cached_details SET version=? WHERE game_id=4", (DETAIL_VERSION - 1,))
            db.commit()
            with patch("pipeline.collect.ROTATE_COUNT", 2):
                prepare_round(db, "next", "new-sha", [3, 2, 1, 4, 5])
            self.assertEqual(pending_ids(db, "next"), [4, 5, 1, 2])
            with self.assertRaises(ValueError):
                prepare_round(db, "initial", "sha", [1, 2, 3, 4])
            self.assertEqual(db.execute("SELECT fetched FROM cached_details WHERE game_id=1").fetchone(), (1.0,))

    def test_failed_rotation_keeps_old_xml_and_can_publish(self):
        path = self.directory / "catalog.csv"
        write_catalog(path, {1: 1})
        self.assertEqual(self.run_update(path, "initial", lambda db, run, ids, token: thing(ids)), 0)

        def unavailable(*_):
            raise RuntimeError("fixture outage")

        self.assertEqual(self.run_update(path, "refresh", unavailable), 1)
        manifest = self.current()
        self.assertEqual(manifest["pending_refresh_ids"], [1])
        self.assertEqual(manifest["artifacts"]["details"]["rows"], 1)
        self.assertEqual(manifest["filters"]["recommended"]["match"], 1)

    def test_first_round_with_missing_detail_can_build_preview(self):
        path = self.directory / "catalog.csv"
        write_catalog(path, {1: 1, 2: 2})
        self.assertEqual(self.run_update(path, "initial", lambda db, run, ids, token: thing([1])), 1)
        self.assertFalse((self.out / "current.json").exists())
        preview = json.loads((self.out / "preview.json").read_text())
        self.assertEqual(preview["missing_detail_ids"], [2])
        self.assertEqual(preview["pending_refresh_ids"], [])
        self.assertEqual(preview["filters"]["recommended"]["unknown"], 1)
        self.assertEqual(preview["artifacts"]["catalog"]["rows"], 3)
        self.assertEqual(preview["artifacts"]["details"]["rows"], 1)
        self.assertEqual(self.run_update(path, "initial", lambda db, run, ids, token: thing(ids)), 0)
        self.assertEqual(self.current()["missing_detail_ids"], [])


if __name__ == "__main__":
    unittest.main()
