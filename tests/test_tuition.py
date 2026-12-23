"""Check the published FY2025 daytime tuition table without network access."""

import json
import unittest

from scripts.build_tuition import DATA, build, extract


class TuitionTest(unittest.TestCase):
    def test_public_daytime_coverage(self):
        schools = json.loads((DATA / "schools.json").read_bytes())
        records = json.loads((DATA / "tuition.json").read_bytes())
        self.assertEqual(len(records), 98)
        self.assertTrue(
            records.keys() <= {s["ja"] for s in schools if s["type"] == "公立"}
        )
        self.assertEqual(round(sum(r["low"] for r in records.values()) / 98), 536520)
        self.assertEqual(records["横浜市立大学"], {"low": 557400, "high": 573000})
        self.assertEqual(records["国際教養大学"], {"low": 696000, "high": 696000})
        for name, row in records.items():
            if name != "横浜市立大学":
                self.assertEqual(row["low"], row["high"])
        # Both also appear in the separate evening table at half this rate.
        for name in ["神戸市外国語大学", "高知県立大学"]:
            self.assertEqual(records[name]["low"], 535800)

    def test_reject_unreviewed_or_ambiguous_input(self):
        with self.assertRaisesRegex(ValueError, "Review MEXT PDF"):
            build(b"changed")
        header = "【2025年度：大学昼間部】\n"
        row = " 1 札幌医科大学 17,000 282,000 282,000 535,800\n"
        with self.assertRaisesRegex(ValueError, "Unmatched"):
            extract(header + row + "98大学平均値", {"札幌大学"})
        with self.assertRaisesRegex(ValueError, "duplicate"):
            extract(header + row * 2 + "98大学平均値", {"札幌医科大学"})
        with self.assertRaisesRegex(ValueError, "Expected"):
            extract(header + row, {"札幌医科大学"})
