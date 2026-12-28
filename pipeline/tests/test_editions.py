import unittest
from xml.etree import ElementTree as ET

from web.editions import Edition, pack_editions, read_editions


class EditionTests(unittest.TestCase):
    def test_separate_versions_and_missing_rows(self):
        records = {}
        read_editions(ET.fromstring("""<item id="12"><versions>
          <item id="1"><link type="language" value="Chinese"/><link type="language" value="Chinese"/></item>
          <item id="2"><link type="language" value="English"/></item>
          <item id="3"><link type="language" value="(neutral)"/></item>
          <item id="4"><link type="boardgamepublisher" value="Chinese"/></item>
        </versions></item>"""), records)
        read_editions(ET.fromstring("""<item id="17"><versions>
          <item id="5"><link type="language" value="English"/><link type="language" value="Chinese"/></item>
        </versions></item>"""), records)
        top = {"id": [12, 13]}
        tail = {"id": [16, 17], "extra": {"rows": [1]}}
        self.assertEqual(pack_editions(top, tail, records), {"editionLanguages": ["Chinese", "English"]})
        self.assertEqual(top["editionRows"], [1, 0])
        self.assertEqual(top["editionGroups"], [(), ((0,), (1,))])
        self.assertEqual(tail["editionRows"], [0, 1])
        self.assertEqual(tail["editionGroups"], [(), ((0, 1),)])

    def test_no_language_column_for_legacy_data(self):
        top = {"id": [12]}
        self.assertEqual(pack_editions(top, {"id": []}, {12: {3: Edition((), None, frozenset())}}), {})
        self.assertNotIn("editionRows", top)

    def test_language_without_gameplay(self):
        for rows in (None, [1], [0, 1]):
            with self.subTest(rows=rows):
                tail = {"id": [17, 18]}
                if rows is not None:
                    tail["extra"] = {"rows": rows}
                pack_editions({"id": []}, tail, {17: {5: Edition(("Chinese",), None, frozenset())}})
                target = tail["extra"] if rows == [0, 1] else tail
                self.assertEqual(target["editionRows"], [1, 0])
                self.assertEqual(target["editionGroups"], [(), ((0,),)])
