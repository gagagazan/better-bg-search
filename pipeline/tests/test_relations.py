import sqlite3
import unittest

from web.relations import collect, graph, links, play_mode


class RelationsTest(unittest.TestCase):
    def test_direction_duplicates_and_conflicts(self):
        xml = b'''<item id="2">
            <link type="boardgameexpansion" id="1" inbound="true"/>
            <link type="boardgameexpansion" id="3"/>
            <link type="boardgameintegration" id="4"/>
            <link type="boardgamecategory" id="5"/>
            <versions><item><link type="boardgameexpansion" id="4"/></item></versions>
        </item>'''
        records = {1: [("child", 2), ("peer", 2), ("parent", 3), ("child", 3)],
                   2: list(links(2, xml)), 3: [("parent", 2), ("peer", 9)],
                   4: [("peer", 2), ("parent", 4)]}
        result, stats = graph(records, {1: 0, 2: 1, 3: 1, 4: 0})
        self.assertEqual(result, {1: [[], [2], []], 2: [[1], [3], [4]],
                                  3: [[2], [], []], 4: [[], [], [2]]})
        self.assertEqual(stats["conflict"], 2)
        self.assertEqual(stats["outside"], 1)
        self.assertEqual(stats["self"], 1)
        self.assertEqual(stats["expansion_parent"], 1)
        with self.assertRaises(ValueError):
            list(links(3, xml))

    def test_fresh_record_without_links_supersedes_older_one(self):
        db = sqlite3.connect(":memory:")
        self.addCleanup(db.close)
        db.execute("CREATE TABLE cached_details(game_id, fetched, xml, version)")
        old = b'<item id="1"><description>This expansion cannot be played alone.</description><link type="boardgameexpansion" id="2"/></item>'
        db.executemany("INSERT INTO cached_details VALUES(?,?,?,?)",
                       [(1, 1, old, 1), (1, 3, old, 2), (1, 2, b'<item id="1"/>', 1)])
        modes = {}
        self.assertEqual(collect([db], {1, 2}, 1, modes), {1: []})
        self.assertEqual(modes, {})

    def test_standalone_requires_explicit_evidence(self):
        self.assertEqual(play_mode("This expansion can be played on its own."), "standalone")
        self.assertEqual(play_mode("This set requires the base game."), "requires")
        self.assertIsNone(play_mode("Combine it with another standalone expansion."))
        self.assertIsNone(play_mode("It can be played independently.\nIt cannot be played alone."))
