import tempfile
import unittest
from pathlib import Path
from xml.etree import ElementTree as ET

from web.export import measurements, pack_boxes, read_boxes, update_dates, version_sources


def edition(length, width=10, depth=1, key=1):
    return (f'<item id="{key}"><length value="{length}"/><width value="{width}"/>'
            f'<depth value="{depth}"/></item>')


class SnapshotDateTests(unittest.TestCase):
    def test_dates_are_distinct_and_never_expose_manifest_fields(self):
        manifest = {"built_at": "2026-12-14T23:30:07Z",
                    "source": {"label": "归档（GitHub 提交 2026-12-06）", "url": "local-file"}}
        self.assertEqual(update_dates(manifest),
                         {"indexDate": "2026-12-15", "archiveDate": "2026-12-06"})
        manifest["source"]["snapshot_date"] = "2026-12-05"
        self.assertEqual(update_dates(manifest),
                         {"indexDate": "2026-12-15", "rankDate": "2026-12-05"})
        self.assertEqual(update_dates({}), {})
        self.assertEqual(update_dates({"source": {"label": "抓取时间未知"}}), {})


class BoxTests(unittest.TestCase):
    def test_display_precision_and_unit_outliers(self):
        def dims(*args):
            return measurements(ET.fromstring(edition(*args)))
        self.assertEqual(dims(11.811, 11.811, 1.9685), (30000, 30000, 5000))
        self.assertEqual(dims(78.7402, 15.748, 2.16535), (200000, 40000, 5500))
        self.assertEqual(dims(8.5, 11, .01), (21590, 27940, 25))
        for values in [(0,), ("",), ("nan",), ("inf",), (-1,), (500,), (12.4, 10.7, 2020),
                       (1, 'abc', 2), (.01, .02, .03), (10, 11, .00001)]:
            self.assertIsNone(dims(*values), values)
        self.assertIsNone(measurements(ET.fromstring("<item/>")))

    def test_combines_only_complete_runs_and_deduplicates_within_games(self):
        with tempfile.TemporaryDirectory() as root:
            path = Path(root)
            sample = path / "samples" / "bgg-versions-01"
            finished = path / "bgg-versions-2026-12-14"
            pending = path / "bgg-versions-incomplete"
            for folder in (sample, finished, pending):
                folder.mkdir(parents=True)
            (pending / "report.json").write_text('{"remaining":50}')
            (finished / "report.json").write_text('{"remaining":0,"missing_ids":[3]}')
            (sample / "old.xml").write_text(
                '<items><item id="11"><versions>' + edition(11.811, key=2) + '</versions></item></items>')
            (finished / "new.xml").write_text(
                '<items><item id="11"><versions>' + edition(11.81102) + edition(5, key=3)
                + '</versions></item><item id="22"><versions>' + edition(5, key=4)
                + '</versions></item></items>')
            self.assertEqual(version_sources(path), [sample, finished])
            games = read_boxes(version_sources(path))
            self.assertEqual(games[11], [(1, 30000, 25400, 2540), (3, 12700, 25400, 2540)])
            self.assertEqual(games[22], [(4, 12700, 25400, 2540)])
            top = {"id": [12, 11, 13], "box": {1: games[11]}}
            tail = {"id": [30, 22, 33], "box": {1: games[22]}}
            self.assertEqual(pack_boxes(top, tail), [
                [0, 2, 0, 0, 1], [1, 3, 4], [30000, 12700, 12700], [25400] * 3, [2540] * 3,
            ])
            self.assertEqual([top["box"], tail["box"]], [{}, {}])
