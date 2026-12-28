import unittest
from xml.etree import ElementTree as ET

from web.editions import Edition, first_publisher, read_editions, add_first_publishers
from web.export import deduplicate_names, split_credits
from web.title_numbers import number_alias


class SearchExportTests(unittest.TestCase):
    def test_first_year_evidence(self):
        def pick(*rows, year=2020):
            return first_publisher(year, [21, 22, 23], [Edition((), y, frozenset(ids)) for y, *ids in rows])

        self.assertEqual(pick((2020, 22), (2024, 21)), 2)
        self.assertEqual(pick((2020, 21, 22), (2020, 21)), 1)
        self.assertEqual(pick((2020, 21), (2020, 22)), 1)
        for rows in [[], [(2020, 22, 23)], [(2019, 21), (2020, 21)], [(2021, 21)],
                     [(2020, 21, 99)], [(2020, 21), (2020,)], [(None, 21)],
                     [(2020, 21, 22), (2020, 22)]]:
            self.assertEqual(pick(*rows), 0, rows)
        self.assertEqual(pick((2020, 21), year=None), 0)

    def test_position_survives_dictionary_remapping_and_sparse_tail(self):
        records = {}
        read_editions(ET.fromstring("""<item id="2"><versions><item id="3">
          <yearpublished value="2020"/><link type="boardgamepublisher" id="22"/>
          <link type="boardgamepublisher" id="22"/><link type="boardgamepublisher" id="3320"/>
        </item></versions></item>"""), records)
        data = dict(names=[(21, "A"), (22, "B"), (23, "C")], designer=[None, None],
                    artist=[None, None], publisher=[[2], [0, 1]])
        add_first_publishers(data, {"id":[1],"year":[2020]},
                             {"id":[8,2],"year":[1980,2020],"extra":{"rows":[1]}}, records)
        front, tail = split_credits(data, 1)
        self.assertEqual(front["first"], [0])
        self.assertEqual(tail["first"], [2])
        self.assertEqual(tail["publisher"], [[1,2]])

    def test_title_numbers(self):
        for title, expected in [
            ("7连翻", "七连翻"), ("１２生肖", "十二生肖"), ("第10回", "第十回"),
            ("第11回", "第十一回"), ("第110回", "第一百一十回"), ("第1010回", "第一千零一十回"),
            ("1001夜", "一千零一夜"), ("-3000年", "负三千年"), ("－21度", "负二十一度"),
            ("从0到99", "从零到九十九"), ("7000米", "七千米"), ("10000米", "一万米"),
            ("100000年", "十万年"), ("1000000年", "一百万年"), ("星球3000", "星球三千"),
        ]:
            self.assertEqual(number_alias(title), expected)
        for title in ["第七大陆","一千零一夜","7","Flip 7","007行动","2025-2026年","第3.5版",
                      "地图包-1","ゲーム第2版","ABC7号","星球3001","1.0测试","编号12345678901234567890"]:
            self.assertIsNone(number_alias(title), title)

    def test_search_only_aliases_are_deduplicated(self):
        part = {"name":["Flip 7","一千零一夜","7连翻"],"display":{0:"7连翻"},
                "alias":{0:["七连翻","7连翻"],1:["第7夜"]}}
        deduplicate_names(part)
        self.assertEqual(part["alias"], {0:["七连翻"],1:["第7夜","第七夜"],2:["七连翻"]})
        self.assertEqual(part["display"], {0:"7连翻"})
        self.assertEqual(part["name"][1],"一千零一夜")
