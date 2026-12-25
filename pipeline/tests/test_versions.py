import gzip
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch
from urllib.parse import parse_qs, urlsplit

from pipeline.collect import request_batch, state
from pipeline.tests.test_update import write_catalog
from pipeline.versions import main, version_ids, version_sources


def editions(ids):
    return ("<items>" + "".join(
        f'<item type="boardgame" id="{game}"><versions/></item>' for game in ids
    ) + "</items>").encode()


def response(ids, status=200, retry_after=None):
    headers = {"Retry-After": retry_after, "Content-Encoding": "gzip"}
    reply = Mock(status=status)
    reply.getheader.side_effect = headers.get
    reply.read.return_value = gzip.compress(editions(ids))
    return reply


class VersionTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.out = self.root / "bgg-versions-test"
        self.csv = self.root / "ranking.csv"
        self.token = self.root / "token"
        self.token.write_text("fixture")
        self.cmd = ["versions", str(self.csv), "--out", str(self.out), "--token-file", str(self.token)]
        connection = patch("pipeline.collect.http.client.HTTPSConnection")
        self.client = connection.start().return_value
        self.addCleanup(connection.stop)
        timer = patch("pipeline.collect.time.sleep")
        self.sleep = timer.start()
        self.addCleanup(timer.stop)

    def queries(self):
        return [parse_qs(urlsplit(call.args[1]).query) for call in self.client.request.call_args_list]

    def test_skips_reused_empty_versions_and_retries_only_omissions(self):
        write_catalog(self.csv, {**{i: i for i in range(1, 25)}, 99: 10001})
        sample = self.root / "samples" / "bgg-versions-sample"
        sample.mkdir(parents=True)
        (sample / "0.xml").write_bytes(editions([1]))
        previous = self.root / "bgg-versions-previous"
        previous.mkdir()
        (previous / "old.xml").write_bytes(editions([2]))
        (previous / "report.json").write_text('{"remaining":0,"missing_ids":[22]}')
        self.client.getresponse.side_effect = [response(range(3, 22)), response([23, 24]), response([22])]
        with patch("sys.argv", self.cmd):
            self.assertEqual(main(), 1)
            report = json.loads((self.out / "report.json").read_text())
            self.assertEqual(report["missing_ids"], [22])
            self.assertEqual(report["received"], 23)
            self.assertEqual(report["remaining"], 0)
            self.assertEqual(main(), 0)
            self.assertEqual(main(), 0)
        self.assertEqual(self.queries(), [
            {"versions": ["1"], "id": [",".join(map(str, range(3, 23)))]},
            {"versions": ["1"], "id": ["23,24"]},
            {"versions": ["1"], "id": ["22"]},
        ])
        self.assertEqual(len(list(self.out.glob("*.xml"))), 3)
        self.assertFalse((self.root / "state.sqlite").exists())
        self.assertFalse((self.out / "preview.json").exists())
        self.assertFalse((self.out / "current.json").exists())

    def test_only_own_checkpoint_can_be_reused_before_completion(self):
        write_catalog(self.csv, {i: i for i in range(1, 6)})
        old = self.root / "samples" / "bgg-versions-sample"
        old.mkdir(parents=True)
        (old / "0.xml").write_bytes(editions([1]))
        done = self.root / "bgg-versions-done"
        done.mkdir()
        (done / "1.xml").write_bytes(editions([2]))
        (done / "report.json").write_text('{"remaining":0,"missing_ids":[4]}')
        self.out.mkdir()
        (self.out / "2.xml").write_bytes(editions([3]))
        (self.out / "report.json").write_text('{"remaining":2}')
        for i, report in enumerate((None, '{"remaining":1}', '{}', '{"remaining":false}', '{')):
            sibling = self.root / f"bgg-versions-partial-{i}"
            sibling.mkdir()
            (sibling / "3.xml").write_bytes(editions([4, 5]))
            if report is not None:
                (sibling / "report.json").write_text(report)
        self.assertEqual(version_sources(self.root), [old, done])
        self.client.getresponse.return_value = response([4, 5])
        with patch("sys.argv", self.cmd):
            self.assertEqual(main(), 0)
        self.assertEqual(self.queries(), [{"versions": ["1"], "id": ["4,5"]}])
        self.assertEqual(version_sources(self.root), [old, done, self.out])

    def test_invalid_or_unrequested_items_are_not_a_checkpoint(self):
        write_catalog(self.csv, {1: 1})
        self.client.getresponse.side_effect = [response([2]), response([1])]
        with patch("sys.argv", self.cmd):
            with self.assertRaises(ValueError):
                main()
            self.assertEqual(list(self.out.glob("*.xml")), [])
            self.assertEqual(main(), 0)
        with self.assertRaises(ValueError):
            version_ids(b'<items><item type="boardgame" id="1" /></items>')
        with self.assertRaises(ValueError):
            version_ids(editions([1, 1]))
        with self.assertRaises(ValueError):
            version_ids(b'<items><error message="upstream failure" /></items>')
        with self.assertRaises(ValueError):
            version_ids(b'<items><item type="boardgame" id="1"><versions>'
                        b'<item id="2"/><item id="2"/></versions></item></items>')

    def test_no_overwrite_if_the_request_log_is_lost(self):
        write_catalog(self.csv, {1: 1, 2: 2})
        self.out.mkdir()
        original = self.out / "batch-000001.xml"
        original.write_bytes(editions([1]))
        self.client.getresponse.return_value = response([2])
        with patch("sys.argv", self.cmd):
            self.assertEqual(main(), 0)
        self.assertEqual(original.read_bytes(), editions([1]))
        self.assertEqual(len(list(self.out.glob("*.xml"))), 2)

    def test_failed_recheck_does_not_hide_previous_completed_batch(self):
        write_catalog(self.csv, {1: 1, 2: 2})
        self.client.getresponse.side_effect = [response([1]), response([], 403)]
        with patch("sys.argv", self.cmd):
            self.assertEqual(main(), 1)
            previous = (self.out / "report.json").read_bytes()
            with self.assertRaises(RuntimeError):
                main()
            self.token.write_text("")
            with self.assertRaises(ValueError):
                main()
            self.assertEqual((self.out / "report.json").read_bytes(), previous)
            self.assertEqual(version_sources(self.root), [self.out])

    def test_network_time_counts_toward_interval_but_not_server_cooldown(self):
        self.client.getresponse.side_effect = [
            response([1]), response([2], retry_after="12"), response([3]),
        ]
        with state(self.out) as db, patch("pipeline.collect.time.time", return_value=1000) as now:
            def advance(seconds):
                now.return_value += seconds
            self.sleep.side_effect = advance
            self.client.request.side_effect = lambda *args, **kwargs: advance(2)
            for game in (1, 2, 3):
                request_batch(db, "round", [game], "fixture")
            starts = [r[0] for r in db.execute("SELECT started FROM requests ORDER BY id")]
        self.assertEqual(starts, [1000, 1005, 1019])

    def test_cooldown_and_separate_original_stats_query(self):
        self.client.getresponse.side_effect = [
            response([], 429, "150"), response([1]), response([2]),
        ]
        with state(self.out) as db, patch("pipeline.collect.time.time", return_value=1_000) as now:
            self.sleep.side_effect = lambda delay: setattr(now, "return_value", now.return_value + delay)
            request_batch(db, "versions", [1], "fixture", versions=True)
            request_batch(db, "gameplay", [2], "fixture")
        self.assertEqual(self.queries()[-1], {"stats": ["1"], "id": ["2"]})
        first, second = self.sleep.call_args_list
        self.assertEqual(first.args[0], 150)
        self.assertEqual(second.args[0], 5)


if __name__ == "__main__":
    unittest.main()
