from contextlib import closing
import json
from pathlib import Path
import sqlite3
import tempfile
import unittest
import xml.etree.ElementTree as ET

from pipeline.polls import extract, freeze, median


class PollTests(unittest.TestCase):
    def test_freeze_from_version_and_root_manifests(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            version = root / "versions" / "v1"
            version.mkdir(parents=True)
            with closing(sqlite3.connect(version / "catalog.sqlite")) as db:
                db.execute("CREATE TABLE games (id INTEGER)")
            for manifest in (version / "manifest.json", root / "preview.json"):
                manifest.write_text(json.dumps({"source": {"input_sha256": "abc"},
                    "artifacts": {"catalog": {"sqlite": {"file": "versions/v1/catalog.sqlite"}}}}))
                output = root / "out" / (manifest.stem + ".sqlite")
                freeze(manifest, [], [], output)
                with closing(sqlite3.connect(output)) as db:
                    self.assertEqual(db.execute("SELECT sha FROM source").fetchone(), ("abc",))
                with self.assertRaises(ValueError):
                    freeze(manifest, [], [], output)

    def test_missing_and_empty(self):
        self.assertEqual(extract(ET.fromstring('<item><minage value="0"/></item>')), (None, None, None, 0, None))
        self.assertIsNone(median([]))

    def test_separate_sources_and_upper_median(self):
        item = ET.fromstring("""
        <item><minage value="10"/>
          <poll name="suggested_playerage"><results>
            <result value="21 and up" numvotes="1"/>
            <result value="8" numvotes="1"/>
          </results></poll>
          <poll name="language_dependence"><results>
            <result level="1" value="No text" numvotes="0"/>
            <result level="2" numvotes="1"/>
          </results></poll>
        </item>""")
        self.assertEqual(extract(item), (10, 21, 2, 3, None))
        self.assertEqual(median([(1, 20), (2, 1)]), 1)

    def test_player_counts_keep_plus_and_skip_empty_rows(self):
        item = ET.fromstring("""
        <item><poll name="suggested_numplayers">
          <results numplayers="1"><result value="Best" numvotes="0"/></results>
          <results numplayers="2">
            <result value="Recommended" numvotes="5"/>
            <result value="Not Recommended" numvotes="1"/>
            <result value="Best" numvotes="241"/>
          </results>
          <results numplayers="2+"><result value="Not Recommended" numvotes="195"/></results>
        </poll></item>""")
        self.assertEqual(extract(item), (None, None, None, 0, '[["2",241,5,1],["2+",0,0,195]]'))
