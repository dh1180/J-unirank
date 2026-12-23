"""Guard per-method outcomes against cross-year joins and lost zeroes."""

import os
import unittest
from collections import Counter
from tempfile import TemporaryDirectory
from unittest.mock import patch

from fastapi.testclient import TestClient

from app import app
from ranking import read


class AdmissionMethodsTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        db = cls.enterClassContext(TemporaryDirectory())
        cls.enterClassContext(patch.dict(os.environ, DB_PATH=db))
        client = cls.enterClassContext(TestClient(app))
        cls.info = client.get("/api/health").json()
        cls.units = read("units.json")
        cls.data = {}
        for api, year, metric in (
            ("methods", 2027, "methods"),
            ("results", 2026, "generalResults"),
            ("special", 2026, "specialResults"),
        ):
            response = client.get("/api/" + api)
            assert response.status_code == 200
            data = response.json()
            records = data["schools"]
            assert data["year"] == year
            if year == 2026:
                assert all(
                    data["faculties"][r[0]]
                    for _, items in records.values()
                    for r in items
                    if r[0]
                )
            assert sum(len(items) for _, items in records.values()) == cls.info[metric]
            assert len(records) == cls.info[metric + "Schools"]
            assert set(records) - cls.units.keys() == set(data.get("archive", {}))
            cls.data[api] = records

    def test_forecasts_are_independent_of_academic_units(self):
        rows = self.data["methods"]
        self.assertEqual(len(rows), 765)
        self.assertEqual(self.info["methods"], 22542)
        self.assertEqual(self.info["units"], 6678)
        self.assertEqual(self.info["scoredUnits"], 6018)
        stats = Counter()
        for uid, (file, items) in rows.items():
            self.assertRegex(file, r"^h_dai_[ks]0[1-7]\.pdf$")
            self.assertEqual(len({tuple(row[:3]) for row in items}), len(items))
            for faculty, _, phase, n, score, _, common, page, idx, _, _ in items:
                self.assertEqual(bool(phase), file.startswith("h_dai_k"))
                self.assertGreaterEqual(page, 1)
                if idx is not None:
                    self.assertEqual(self.units[uid][idx][0], faculty)
                if score == "BF":
                    stats["bf"] += 1
                elif score is not None:
                    self.assertEqual(score % 2.5, 0)
                    stats["scored"] += 1
                if common:
                    points, total, percent = common
                    self.assertTrue(0 < points <= total and 0 < percent <= 100)
                    stats["common"] += 1
                else:
                    self.assertIsNotNone(score)
        self.assertEqual(stats, {"scored": 12396, "bf": 624, "common": 13400})
        physics = [
            (r[2], r[4], r[6][-1]) for r in rows["4dcbb9fbd0"][1] if r[1] == "物理"
        ]
        self.assertEqual(physics, [("前", 60, 78), ("後", None, 86)])

    def test_general_outcomes_and_minimum_scores(self):
        rows = self.data["results"]
        self.assertEqual(
            rows["8302c97c77"][1][0][:8],
            [
                "文科一類",
                "",
                "前期",
                1229,
                985,
                403,
                2.4,
                [325.01, 550, 352.7684, 430.13],
            ],
        )
        self.assertEqual(self.info["generalResults"], 29946)
        count = 0
        for file, items in rows.values():
            self.assertRegex(file, r"^(national|private)/[0-9]{4}$")
            self.assertEqual(len({tuple(row[:3]) for row in items}), len(items))
            for r in items:
                self.assertEqual(len(r), 10)
                self.assertTrue(any(n is not None for n in r[3:7]))
                if r[7]:
                    self.assertTrue(file.startswith("national/"))
                    minimum, full, average, maximum = r[7]
                    present = [
                        v for v in (minimum, average, maximum, full) if v is not None
                    ]
                    self.assertEqual(present, sorted(present))
                    count += int(minimum is not None)
        self.assertEqual(count, 2157)
        self.assertIn("history2469", rows)
        self.assertNotIn("history2469", self.units)

    def test_special_selections_preserve_stages(self):
        schools = self.data["special"]
        self.assertEqual(
            len(schools.keys() | self.data["results"].keys()),
            self.info["pastResultsSchools"],
        )
        self.assertEqual(
            self.info["pastResults"],
            self.info["specialResults"] + self.info["generalResults"],
        )
        self.assertEqual(
            schools["8302c97c77"][1][0][:8],
            ["文", "人文", "suisen", 14, None, 5, None, None],
        )
        phases = Counter()
        for file, items in schools.values():
            for r in items:
                self.assertEqual(len(r), 12)
                self.assertIn(r[2], ["sougou", "suisen"])
                self.assertEqual(r[6:8], [None, None])
                self.assertTrue(
                    any(v is not None for v in [*r[3:6], r[10], *(r[11] or [])])
                )
                if r[2] == "sougou":
                    self.assertEqual(len(r[11]), 4)
                    if file.startswith("national/"):
                        self.assertEqual(r[11][:3], [None] * 3)
                else:
                    self.assertIsNone(r[11])
                phases[r[2]] += 1
        self.assertEqual(phases, {"suisen": 11613, "sougou": 12014})
