import sqlite3
import tempfile
import unittest
from contextlib import closing
from pathlib import Path

from pipeline.details import build_details
from web.export import pack_credits, split_credits


def game(game_id):
    return f"""<item type="boardgame" id="{game_id}">
        <link type="boardgamedesigner" id="19" value="Loïc Smith"/>
        <link type="boardgameartist" id="19" value="Loïc Smith"/>
        <link type="boardgamedesigner" id="6" value="June &amp; Bill"/>
        <link type="boardgamedesigner" id="19" value="Loïc Smith"/>
        <link type="boardgamedesigner" id="3" value="(Uncredited)"/>
        <link type="boardgameartist" id="147669" value="(Public Domain)"/>
        <link type="boardgameartist" id="bad" value="Invalid"/>
        <link type="boardgameartist" id="11" value="  "/>
        <link type="boardgamepublisher" id="90" value="Publisher"/>
        <link type="boardgamepublisher" id="90" value="Publisher"/>
        <link type="boardgamepublisher" id="3320" value="(Unknown)"/>
        <link type="boardgamepublisher" id="4" value="(Self-Published)"/>
        <versions><item type="boardgameversion" id="123">
            <link type="boardgamepublisher" id="222" value="Edition publisher"/>
            <link type="boardgameartist" id="42" value="Edition artist"/>
        </item></versions>
    </item>"""


class CreditTests(unittest.TestCase):
    def test_split_shares_people_across_roles_and_retains_missing_rows(self):
        people = dict(names=[(1, "A"), (2, "B"), (3, "C"), (4, "D"), (5, "E")],
                      designer=[[4, 2], None, [3], [1]], artist=[[2], None, [4, 0], None])
        first, rest = split_credits(people, 2)
        self.assertEqual(first, dict(names=[(3, "C"), (5, "E")],
                                     designer=[[1, 0], None], artist=[[0], None]))
        self.assertEqual(rest, dict(names=[(1, "A"), (2, "B"), (4, "D")],
                                    designer=[[4], [3]], artist=[[1, 2], None]))
        self.assertEqual(split_credits(people, 3), (None, people))
        self.assertEqual(split_credits(people, 0), (None, people))

    def test_publisher_backfill_respects_snapshot_and_preserves_people(self):
        with tempfile.TemporaryDirectory() as temp, closing(sqlite3.connect(":memory:")) as top:
            build_details(top, {11: game(11)})
            top.execute("PRAGMA user_version = 2")
            top.execute("DELETE FROM game_credits WHERE role='publisher'")
            cache = Path(temp) / "state.sqlite"
            with closing(sqlite3.connect(cache)) as db:
                db.execute("CREATE TABLE cached_details(game_id INTEGER PRIMARY KEY,xml TEXT)")
                db.execute("INSERT INTO cached_details VALUES (?,?)", (11, game(11)))
                db.commit()
            for publishers in (None, {13: [(90, "Outside the selected details")]},
                               {11: [(90, "Publisher")], 13: [(90, "Outside the selected details")]}):
                data = pack_credits({"id": [11, 13]}, {"id": []}, [top], [cache], publishers)
                self.assertEqual(data["designer"], [[0, 1], None])
                self.assertEqual(data["artist"], [[0], None])
                self.assertEqual(data["publisher"], [[2], None])
                self.assertEqual(data["names"][2], (90, "Publisher"))

    def test_publisher_aware_snapshot_keeps_unknown_despite_stale_cache(self):
        with tempfile.TemporaryDirectory() as temp, closing(sqlite3.connect(":memory:")) as db:
            build_details(db, {11: game(11).replace('id="90"', 'id="4"'), 12: game(12)})
            cache = Path(temp) / "state.sqlite"
            with closing(sqlite3.connect(cache)) as old:
                old.execute("CREATE TABLE cached_details(game_id INTEGER PRIMARY KEY,xml TEXT)")
                old.execute("INSERT INTO cached_details VALUES (?,?)", (11, game(11)))
                old.commit()
            for source in (None, {11: [(90, "Stale")]}):
                data = pack_credits({"id":[11,12]}, {"id":[]}, [db], [cache], source)
                self.assertEqual(data["publisher"], [None,[2]])
            for stale in ([], [(12, "Wrong publisher")]):
                data = pack_credits({"id":[11,12]}, {"id":[]}, [db], [cache], {12: stale})
                self.assertEqual(data["publisher"], [None,[2]])
                self.assertEqual(data["names"][2], (90, "Publisher"))
            db.execute("DELETE FROM game_credits WHERE role='publisher'")
            self.assertNotIn("publisher", pack_credits({"id":[11,12]}, {"id":[]}, [db], [cache]))

    def test_packed_roles_and_legacy_cache_only_for_selected_games(self):
        core = {"id": [11, 13]}
        tail = {"id": [21, 22, 23], "extra": {"rows": [1, 2]}}
        with tempfile.TemporaryDirectory() as temp, closing(sqlite3.connect(":memory:")) as top, \
                closing(sqlite3.connect(":memory:")) as old:
            stats = build_details(top, {11: game(11)})
            self.assertEqual(stats["coverage"]["designer"], 1)
            self.assertEqual(stats["coverage"]["artist"], 1)
            self.assertEqual(stats["coverage"]["publisher"], 1)
            old.executescript("CREATE TABLE details (id INTEGER); INSERT INTO details VALUES (22), (23)")
            cache = Path(temp) / "state.sqlite"
            with closing(sqlite3.connect(cache)) as db:
                db.execute("CREATE TABLE cached_details(game_id INTEGER PRIMARY KEY,xml TEXT)")
                db.executemany("INSERT INTO cached_details VALUES (?,?)",
                               [(11, "already in snapshot"), (13, "outside scope"), (21, "unselected"), (22, game(22))])
                db.commit()
            data = pack_credits(core, tail, [top, old], [cache])
            self.assertEqual(data, {"names": [(19, "Loïc Smith"), (6, "June & Bill"), (90, "Publisher")],
                                    "designer": [[0, 1], None, [0, 1], None],
                                    "artist": [[0], None, [0], None],
                                    "publisher": [[2], None, [2], None]})
            patched = pack_credits(core, tail, [top, old], [cache],
                                   {11: [(19, "Company")], 22: [(19, "Company Ltd."), (90, "Publisher")]})
            self.assertEqual(patched["publisher"], [[2], None, [3, 2], None])
            self.assertEqual(patched["names"][2:], [(90, "Publisher"), (19, "Company Ltd.")])
            with closing(sqlite3.connect(cache)) as db:
                db.execute("UPDATE cached_details SET xml=? WHERE game_id=22", (game(21),))
                db.commit()
            with self.assertRaisesRegex(ValueError, "BGG 22"):
                pack_credits(core, tail, [top, old], [cache])
