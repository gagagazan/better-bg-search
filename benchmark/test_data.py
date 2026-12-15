import tempfile
import unittest
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

from data import choose_sample, parse_detail, read_catalog, summarize


class DetailTests(unittest.TestCase):
    def test_official_summary_fields_can_disagree(self):
        item = ET.fromstring("""
            <item type="boardgame">
              <maxplaytime value="60"/>
              <poll-summary name="suggested_numplayers">
                <result name="bestwith" value="Best with 2–3 players"/>
                <result name="recommmendedwith" value="Recommended with 3–4 players"/>
              </poll-summary>
            </item>
        """)
        self.assertEqual(parse_detail(item), (1, 0, 60, 0))

    def test_missing_summary_does_not_inherit_vote_counts(self):
        item = ET.fromstring("""
            <item type="boardgameexpansion">
              <maxplaytime value="0"/>
              <poll name="suggested_numplayers" totalvotes="1"/>
            </item>
        """)
        self.assertEqual(parse_detail(item), (None, None, None, 1))

    def test_unrecognized_or_noncontiguous_summary(self):
        item = ET.fromstring("""
            <item type="boardgame">
              <poll-summary name="suggested_numplayers">
                <result name="bestwith" value="Best with 1, 3 and 5 players"/>
                <result name="recommendedwith" value="N/A"/>
              </poll-summary>
            </item>
        """)
        self.assertEqual(parse_detail(item), (0, None, None, 0))

    def test_known_false_is_decidable_despite_missing_fields(self):
        details = {
            1: (1, 0, 60, 0),
            2: (0, 1, 60, 0),
            3: (None, None, None, 1),
            4: (None, None, 61, None),
            5: (1, 1, None, 0),
        }
        ids = [1, 2, 3, 4, 5, 6]
        totals = {"match": 1, "no_match": 3, "unknown": 2, "decidable": 4}
        self.assertEqual(summarize(ids, details, "best"), (totals, {1}))
        self.assertEqual(summarize(ids, details, "recommended"), (totals, {2}))


class CatalogTests(unittest.TestCase):
    def test_quoted_name_and_unranked_game_in_zip(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "export.zip"
            with zipfile.ZipFile(path, "w") as data:
                data.writestr("boardgames_ranks.csv",
                              'id,name,yearpublished,rank,average,usersrated\n'
                              '4,"The Game, Too",2020,0,0,0\n'
                              '5,Ancient Game,-100,0,0,0\n')
            self.assertEqual(read_catalog(path), {
                4: (4, "The Game, Too", 2020, None, None, 0),
                5: (5, "Ancient Game", -100, None, None, 0),
            })

    def test_selection_is_stable_under_reordering(self):
        forward = choose_sample(range(1, 1001))
        backward = choose_sample(range(1000, 0, -1))
        self.assertEqual(len(set(forward)), 625)
        self.assertEqual(forward, backward)
