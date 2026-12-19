from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from tools.check import check_file, test_counts


class CheckTests(unittest.TestCase):
    def test_empty_or_skipped_suite_cannot_pass(self):
        report = """Ran 2 tests in 0.01s
OK
Ran 3 tests in 0.01s
OK
ok 1 - a published v5 backup keeps reviews
ok 2 - published v1 and v2 links
ok 3 - published CSV and XLSX samples
# tests 3
# pass 3
"""
        self.assertEqual(test_counts(report), (5, 3))
        for before, after in (("Ran 2", "Ran 0"), ("OK", "OK (skipped=1)"),
                              ("# pass 3", "# pass 2"), ("# tests 3", "# tests 0"),
                              ("ok 2 - published v1 and v2 links", "ok 2 - web/tests/share.test.mjs")):
            with self.subTest(before=before), self.assertRaises(ValueError):
                test_counts(report.replace(before, after))

    def test_credentials_never_appear_in_the_error(self):
        with TemporaryDirectory() as temp:
            root = Path(temp)
            value = "example" * 5
            for name in ("README.md", "cover.webp"):
                (root / name).write_text("Authorization: Bearer " + value)
                with self.subTest(name=name), self.assertRaises(SystemExit) as caught:
                    check_file(root, name)
                self.assertIn(name, str(caught.exception))
                self.assertNotIn(value, str(caught.exception))
