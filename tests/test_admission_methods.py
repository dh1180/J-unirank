"""Guard per-method outcomes against cross-year joins and lost zeroes."""

import os
import unittest
from collections import Counter
from tempfile import TemporaryDirectory
from unittest.mock import patch

from fastapi.testclient import TestClient

from app import app
from ranking import read
from scores import join_scores, valid_points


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
        private = Counter()
        for file, items in rows.values():
            self.assertRegex(file, r"^(national|private)/[0-9]{4}$")
            self.assertEqual(len({tuple(row[:3]) for row in items}), len(items))
            for r in items:
                self.assertEqual(
                    len(r), 11 if r[7] and file.startswith("private/") else 10
                )
                self.assertTrue(any(n is not None for n in r[3:7]))
                if r[7]:
                    if file.startswith("private/"):
                        self.assertTrue(valid_points(r[7]))
                        self.assertTrue(r[10]["url"].startswith("https://"))
                        self.assertRegex(r[10]["source"], r"2026|令和8年度")
                        private[file] += 1
                        continue
                    minimum, full, average, maximum = r[7]
                    present = [
                        v for v in (minimum, average, maximum, full) if v is not None
                    ]
                    self.assertEqual(present, sorted(present))
                    count += int(minimum is not None)
        self.assertEqual(count, 2157)
        self.assertEqual((len(private), sum(private.values())), (72, 5855))
        self.assertIn("history2469", rows)
        self.assertNotIn("history2469", self.units)

    def test_private_scores_match_published_methods(self):
        rows = self.data["results"]
        ryukoku = rows["4a22316c22"][1][0]
        self.assertEqual(
            ryukoku[:6], ["文", "真宗前スタンダード", "一般", 451, 445, 116]
        )
        self.assertEqual(ryukoku[7], [156, 300, None, None])
        self.assertEqual(ryukoku[10]["basis"], "converted")
        komazawa = rows["ef09785ff8"][1][0]
        self.assertEqual(komazawa[7], [199, 300, 220.7, None])
        self.assertIn("komazawa-u.ac.jp/", komazawa[10]["url"])

    def test_published_scores_are_bound_to_the_exact_selection(self):
        rows = self.data["results"]

        def score(school, faculty, route, stage):
            (row,) = [r for r in rows[school][1] if r[:3] == [faculty, route, stage]]
            return row[7]

        # The two Chiba Tech Common Test types use different weights.
        self.assertEqual(
            score("d5d2676499", "工", "機械工前期タイプⅠ", "共通テ"),
            [415, 600, None, None],
        )
        self.assertEqual(
            score("d5d2676499", "工", "機械工前期タイプⅡ", "共通テ"),
            [527, 800, None, None],
        )
        self.assertIsNone(score("d5d2676499", "工", "機械工Ａ日程", "一般"))
        # Read the admitted mean, not the applicant mean.
        self.assertEqual(
            score("74157d85c1", "人文", "日本文化Ⅰ期Ａ方式", "共通テ"),
            [400.7, 600, 451.2, None],
        )
        self.assertIsNone(score("8c953fc1dc", "体育", "体育一般", "一般"))
        self.assertEqual(
            score("8c953fc1dc", "体育", "体育文理併学部統一前期", "一般"),
            [116, 200, None, None],
        )

    def test_reject_wrong_or_duplicate_score_links(self):
        row = ["法", "法律", "一般", 103, 99, 20, 5.0, None, "", ""]
        dataset = {"year": 2026, "schools": {"a": ["private/0001", [row]]}}
        doc = {
            "url": "https://example.ac.jp/2026.pdf",
            "source": "2026",
            "basis": "raw",
            "rows": [[*row[:6], [60, 100, 70, 90]]],
        }
        supplement = {"year": 2026, "documents": [doc]}
        with self.assertRaises(ValueError):
            join_scores(dataset, "a", dict(supplement, year=2025))
        for host in ("kindai.jp", "www.hgu.jp", "img-kokugakuin.com"):
            with self.subTest(host=host), self.assertRaises(ValueError):
                other = dict(doc, url=f"https://{host}/2026.pdf")
                join_scores(dataset, "a", dict(supplement, documents=[other]))
        for i in range(6):
            with self.subTest(i=i), self.assertRaises(ValueError):
                copy = doc["rows"][0].copy()
                copy[i] = None
                join_scores(
                    dataset, "a", dict(supplement, documents=[dict(doc, rows=[copy])])
                )
        join_scores(dataset, "a", supplement)
        with self.assertRaises(ValueError):
            join_scores(dataset, "a", supplement)
        for points in (
            [1, 0, None, None],
            [0, None, 9, 10],
            [1, 10, 11, None],
            [20, 100, 15, 99],
            [10, 100, 50, 30],
            [True, 100, None, None],
        ):
            self.assertFalse(valid_points(points))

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
