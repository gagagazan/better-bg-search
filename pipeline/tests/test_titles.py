import json
import sqlite3
import tempfile
import unittest
from contextlib import closing
from pathlib import Path

from pipeline.names import export_candidates, import_names
from pipeline.titles import chinese, gstone_titles, resolve_titles


class TitleTests(unittest.TestCase):
    def test_middle_dot_is_not_kana(self):
        title = "动物叠叠乐：小沙场・大战役"
        self.assertEqual(chinese(title), title)
        self.assertIsNone(chinese("動物・ゲーム"))
        self.assertIsNone(chinese("動物・あそび"))

    def test_bgg_fallback_and_edition_suffix(self):
        with closing(sqlite3.connect(":memory:")) as db:
            db.execute("CREATE TABLE aliases(game_id, name)")
            db.executemany("INSERT INTO aliases VALUES (?, ?)", [
                (1, "BGG 别名"), (2, " 工业革命：伯明翰(Chinese edition) (2018) "),
                (3, "星空覓跡：來自星海彼端的回聲"), (3, "SETI：地球外知的生命体探査"),
                (3, "星空觅迹：探寻地外文明计划"), (4, "魔戒聖戰"), (5, "Original"),
                (6, "白と黒でトリテ"), (7, "漢字 게임"), (8, "Yami 日本語版"),
                (9, "X 战机（第二版）"), (10, "  "),
            ])
            self.assertEqual(resolve_titles(db, {1: "集石中文名"}), {
                1: ("集石中文名", "gstone"), 2: ("工业革命：伯明翰", "bgg"),
                3: ("星空觅迹：探寻地外文明计划", "bgg"), 4: ("魔戒聖戰", "bgg"),
                9: ("X 战机（第二版）", "bgg"),
            })

    def test_candidate_requires_matching_ids(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            matches = root / "matches.json"
            matches.write_text(json.dumps({"11": {"bgg_id": 1, "name": "匹配名"},
                                          "12": {"bgg_id": 2, "name": "第二款"},
                                          "13": {"bgg_id": 3, "name": "English"}}))
            with closing(sqlite3.connect(":memory:")) as db:
                import_names(db, gstone_links=matches)
                export_candidates(db, {}, [], root / "name-candidates.json")
            self.assertEqual(gstone_titles(root, {1: 11, 2: 9, 3: 13}), {1: "匹配名"})
