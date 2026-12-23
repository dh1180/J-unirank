"""NIAD 2026 coverage, population boundaries and arithmetic. No downloads."""

import json
from unittest import TestCase

from scripts.build_public_metrics import DATA, outcomes


class PublicMetrics(TestCase):
    def test_school_scope_and_rates(self):
        metrics = json.loads((DATA / "public_metrics.json").read_bytes())
        profiles = json.loads((DATA / "profiles.json").read_bytes())
        schools = json.loads((DATA / "schools.json").read_bytes())
        eligible = {
            profiles[u["ja"]]["code"]
            for u in schools
            if u["type"] in {"国立", "公立"} and u["ja"] in profiles
        }
        self.assertEqual(len(metrics), 180)
        self.assertTrue(metrics.keys() <= eligible)
        self.assertEqual(sum("graduates" in row for row in metrics.values()), 179)
        self.assertNotIn(
            "employmentRate", metrics[profiles["東北農林専門職大学"]["code"]]
        )
        tokyo = metrics[profiles["東京大学"]["code"]]
        self.assertEqual((tokyo["students"], tokyo["faculty"]), (30455, 3977))
        self.assertEqual(
            (tokyo["graduates"], tokyo["employed"], tokyo["gradSchool"]),
            (3100, 1095, 1591),
        )
        for row in metrics.values():
            self.assertEqual(
                row["studentFacultyRatio"], round(row["students"] / row["faculty"], 2)
            )
            if "graduates" not in row:
                continue
            for name, key in (
                ("employed", "employmentRate"),
                ("gradSchool", "gradSchoolRate"),
            ):
                self.assertLessEqual(row[name], row["graduates"])
                self.assertEqual(row[key], round(100 * row[name] / row["graduates"], 2))

    def test_outcome_subsets(self):
        row = [None] * 43
        row[13] = 3  # Graduate school.
        row[18:23] = [
            1,
            4,
            5,
            1,
            2,
        ]  # Self-employed, open-ended, fixed-term, temporary, residents.
        row[28] = row[42] = 16
        row[29:32] = [1, 1, 2]  # Two working while studying, two qualifying fixed-term.
        self.assertEqual(outcomes(row), (16, 9, 3))
        row[31] = 6
        with self.assertRaisesRegex(ValueError, "Employment subset"):
            outcomes(row)
