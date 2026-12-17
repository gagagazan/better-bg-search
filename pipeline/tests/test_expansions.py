import csv
from contextlib import closing
import gzip
import json
import sqlite3
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

from pipeline import catalog, collect, expansions, supplement, update
from pipeline.tests.test_update import thing
from pipeline.tests.test_versions import response
from web import export


def extra(ids):
    return (thing(ids).replace(b'type="boardgame"', b'type="boardgameexpansion"')
            .replace(b"<statistics>", """
                <thumbnail>https://cf.geekdo-images.com/example.jpg</thumbnail>
                <name type="alternate" value="夜航增刊"/>
                <versions><item id="1042"><length value="2.5"/><width value="2"/>
                <depth value="1"/></item></versions><statistics>""".encode()))


class ExpansionTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.csv = self.root / "catalog.csv"
        self.token = self.root / "token"
        self.token.write_text("fixture")
        with self.csv.open("w", newline="") as output:
            writer = csv.DictWriter(output, catalog.COLUMNS)
            writer.writeheader()
            for key, year, avg in [(1, 2025, 10), (2, 2019, 8.504), (3, 2025, 8.503),
                                   (5, 2021, 8.504), (4, 2021, 8.504), (6, None, 9),
                                   (7, 2027, None), (8, 2023, 0), (9, None, None)]:
                writer.writerow(dict(id=key, name=f"Original {key}", is_expansion=int(key != 1),
                                     yearpublished=year, average=avg, rank=int(key == 1), usersrated=1))
        self.sha = collect.digest(self.csv)
        self.path = expansions.snapshot_path(self.root, self.sha)
        self.flags = [str(self.csv), "--out", str(self.root), "--run", "test", "--token-file", str(self.token)]

    def test_raw_average_then_year_then_id_no_vote_floor(self):
        rows = catalog.read_catalog(self.csv)
        self.assertEqual(catalog.expansion_ids(rows), [6, 4, 5, 2, 3, 7, 8, 9])
        self.assertEqual(catalog.top_ids(rows), [1])
        with patch("pipeline.catalog.EXPANSION_LIMIT", 3):
            self.assertEqual(catalog.expansion_ids(rows), [6, 4, 5])

    def test_freeze_uses_completed_rows_across_runs_and_leaves_the_source_intact(self):
        with patch("sys.argv", ["update", *self.flags, "--source", "fixture"]), \
             patch("pipeline.collect.request_batch", return_value=thing([1])):
            self.assertEqual(update.main(), 0)
        manifest = self.root / "current.json"
        first, second = self.root / "first", self.root / "second"
        with collect.state(first) as db:
            collect.prepare_round(db, "a", self.sha, [2, 3])
            collect.save_response(db, "a", [2], extra([2]), with_versions=True)
        out = self.root / "frozen.sqlite"
        with collect.state(second) as db:
            collect.prepare_round(db, "b", self.sha, [1, 2, 4, 5])
            updated = extra([1, 2, 4]).replace(b"example.jpg", b"new.jpg")
            collect.save_response(db, "b", [1, 2, 4], updated, with_versions=True)
            before = list(db.iterdump())
            self.assertEqual(supplement.freeze(manifest, [second / "state.sqlite", first / "state.sqlite"], out), 2)
            self.assertEqual(list(db.iterdump()), before)
            self.assertEqual(collect.pending_ids(db, "b"), [5])
        with closing(sqlite3.connect(out)) as frozen:
            self.assertEqual(frozen.execute("SELECT id FROM details ORDER BY id").fetchall(), [(2,), (4,)])
            self.assertEqual(frozen.execute("SELECT thumb FROM covers WHERE game_id=2").fetchone(),
                             ("https://cf.geekdo-images.com/new.jpg",))
            self.assertEqual(frozen.execute("SELECT COUNT(*) FROM boxes").fetchone(), (2,))
            self.assertIsNone(frozen.execute("SELECT name FROM sqlite_master WHERE name='responses'").fetchone())
        with self.assertRaisesRegex(ValueError, "新的快照"):
            supplement.freeze(manifest, [first / "state.sqlite"], out)
        third = self.root / "wrong"
        with collect.state(third) as db:
            collect.prepare_round(db, "wrong", "0" * 64, [3])
        with self.assertRaisesRegex(ValueError, "目录指纹"):
            supplement.freeze(manifest, [third / "state.sqlite"], self.root / "wrong.sqlite")

    def test_archived_things_only_fill_gaps_and_missing_versions_stay_unknown(self):
        with patch("sys.argv", ["update", *self.flags, "--source", "fixture"]), \
             patch("pipeline.collect.request_batch", return_value=thing([1])):
            self.assertEqual(update.main(), 0)
        folder = self.root / "run"
        with collect.state(folder) as db:
            collect.prepare_round(db, "a", self.sha, [2, 3])
            collect.save_response(db, "a", [2], extra([2]), with_versions=True)
        raw, packed = self.root / "sample.xml", self.root / "separate.xml.gz"
        raw.write_bytes(thing([1, 2, 3]).replace(b"statistics>", b"omitted>"))
        packed.write_bytes(gzip.compress(extra([4])))
        out = self.root / "all.sqlite"
        self.assertEqual(supplement.freeze(self.root / "current.json", [folder / "state.sqlite"], out,
                                           fallback_xml=[raw, packed]), 3)
        with closing(sqlite3.connect(out)) as db:
            self.assertEqual(db.execute("SELECT id,weight FROM details ORDER BY id").fetchall(),
                             [(2, 2.75), (3, None), (4, 2.75)])
            self.assertEqual(db.execute("SELECT game_id FROM boxes ORDER BY game_id").fetchall(), [(2,), (4,)])
            self.assertEqual(db.execute("SELECT records FROM source").fetchone(), (3,))
        with collect.state(folder) as db:
            self.assertEqual(collect.pending_ids(db, "a"), [3])
        with closing(sqlite3.connect(":memory:")) as db, self.assertRaisesRegex(ValueError, "缓存与请求"):
            expansions.build_index(db, supplement.read_fallbacks([raw], {1, 2, 3}, {1, 2}), self.sha, 1)

    def test_archive_rejects_conflicts_and_non_detail_files(self):
        path = self.root / "sample.xml"
        for bad in [b"<error/>", b"<items/>", thing([999]), thing([2, 2]),
                    thing([2]).replace(b"minplayers", b"other"),
                    extra([2]).replace(b"</versions>", b'<item id="1042"/></versions>')]:
            path.write_bytes(bad)
            with self.assertRaises(ValueError):
                supplement.read_fallbacks([path], {1, 2, 3}, {1})

    def test_resume_and_attach_to_the_matching_catalog_only(self):
        with patch("sys.argv", ["update", *self.flags, "--source", "fixture"]), \
             patch("pipeline.collect.request_batch", return_value=thing([1])):
            self.assertEqual(update.main(), 0)
        pointer = self.root / "current.json"
        before = pointer.read_bytes()
        with patch("sys.argv", ["expansions", *self.flags]), \
             patch("pipeline.collect.http.client.HTTPSConnection") as create, \
             patch("pipeline.collect.time.sleep"):
            client = create.return_value
            batches = [[6, 4, 5, 2, 3, 7, 8], [9]]
            replies = [response(ids) for ids in batches]
            for ids, reply in zip(batches, replies):
                reply.read.return_value = gzip.compress(extra(ids))
            client.getresponse.side_effect = replies
            self.assertEqual(expansions.main(), 1)
            self.assertFalse(self.path.exists())
            self.assertEqual(expansions.main(), 0)
            self.assertEqual(expansions.main(), 0)
            requests = [parse_qs(urlsplit(call.args[1]).query) for call in client.request.call_args_list]
            self.assertEqual(requests, [
                {"id": ["6,4,5,2,3,7,8,9"], "versions": ["1"], "stats": ["1"]},
                {"id": ["9"], "versions": ["1"], "stats": ["1"]},
            ])
        self.assertEqual(pointer.read_bytes(), before)
        self.assertTrue(self.path.is_file())
        self.assertTrue(self.path.with_suffix(".sqlite.br").is_file())
        site = self.root / "export"

        def build():
            with patch("sys.argv", ["export", str(site), "--manifest", str(pointer), "--preview-covers"]):
                export.main()
            return json.loads((site / "meta.json").read_text())

        meta = build()
        self.assertEqual([meta[k] for k in ("total", "top", "details", "expansionDetails", "restDetails",
                                            "boxes", "restBoxes")], [9, 1, 9, 8, 8, 8, 8])
        tail = json.loads((site / "rest.json").read_text())
        self.assertEqual(tail["id"], list(range(2, 10)))
        self.assertEqual(tail["extra"]["rows"], list(range(8)))
        self.assertEqual(tail["extra"]["recommended"][0], [2, None])
        self.assertEqual(tail["display"]["0"], "夜航增刊")
        self.assertIn("Alias 2", tail["alias"]["0"])
        self.assertEqual(json.loads((site / "terms.json").read_text())["2023"]["count"], 9)
        self.assertEqual(json.loads((site / "thumb-1.json").read_text())["2"],
                         "https://cf.geekdo-images.com/example.jpg")
        self.assertEqual(json.loads((site / "boxes.json").read_text())[2][0], 6350)
        different = json.loads(before)
        different["source"]["input_sha256"] = "0" * 64
        pointer.write_text(json.dumps(different))
        self.assertEqual(build()["details"], 1)
        self.assertNotIn("extra", json.loads((site / "rest.json").read_text()))

    def test_empty_edition_list_is_valid_but_missing_versions_is_not(self):
        with collect.state(self.root / "bgg-expansions") as db:
            collect.prepare_round(db, "test", self.sha, [5])
            with self.assertRaises(ValueError):
                collect.save_response(db, "test", [5], thing([5]), with_versions=True)
            with self.assertRaises(ValueError):
                expansions.publish(self.root, db, "test")
            empty = thing([5]).replace(b"<statistics>", b"<versions/><statistics>")
            self.assertEqual(collect.save_response(db, "test", [5], empty, with_versions=True), 1)
            self.assertEqual(collect.pending_ids(db, "test"), [])
