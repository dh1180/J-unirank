import os
import tempfile
import unittest
from unittest.mock import patch
from urllib.parse import urlsplit

from fastapi.testclient import TestClient

from app import app
from ranking import ordered, prepare, read


class DataTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.rows = prepare()[1]

    def test_matching_and_rank(self):
        self.assertEqual(len({r["id"] for r in self.rows}), 774)
        self.assertEqual(sum(r["rank"] is not None for r in self.rows), 698)
        self.assertEqual(sum(r["count"] + r["bf"] for r in self.rows), 6678)
        self.assertEqual([r["rank"] for r in self.rows[:3]], [1, 1, 3])
        self.assertEqual(self.rows[0]["ja"], "東京大学")
        for r in self.rows:
            self.assertTrue(r["ko"] and r["ja"] and r["pref"])
            self.assertEqual(r["count"] == 0, r["rank"] is None)
            if r["count"]:
                self.assertTrue(35 <= r["lo"] <= r["avg"] <= r["hi"] <= 75)
                self.assertEqual(
                    r["rank"], 1 + sum((u["hi"] or 0) > r["hi"] for u in self.rows)
                )
            else:
                self.assertTrue(
                    r["hi"] is None and r["lo"] is None and r["avg"] is None
                )

    def test_tie_and_bf(self):
        sample = [
            {"ja": n, "hi": hi, "lo": lo}
            for n, hi, lo in [
                ("B", 60, 40),
                ("C", 55, 45),
                ("D", None, None),
                ("A", 60, 50),
            ]
        ]
        self.assertEqual(
            [(u["ja"], u["rank"]) for u in ordered(sample)],
            [("A", 1), ("B", 1), ("C", 3), ("D", None)],
        )

    def test_intl_coverage(self):
        entries = read("admissions.json")
        self.assertEqual(len({c["school"] for c in entries}), 73)
        self.assertEqual(len(entries), 269)
        self.assertEqual(
            len({(c["school"], c["year"], c["facultyJa"], c["kind"]) for c in entries}),
            len(entries),
        )
        self.assertEqual(sum(c["kind"] == "admitted_min" for c in entries), 68)
        for c in entries:
            self.assertTrue(
                all(
                    c[k]
                    for k in (
                        "facultyJa",
                        "facultyKo",
                        "summaryJa",
                        "summaryKo",
                        "title",
                        "source",
                        "year",
                    )
                )
            )
            self.assertIn(
                c["kind"],
                (
                    "admitted_min",
                    "eligibility",
                    "screening",
                    "guideline",
                    "no_fixed_cutoff",
                ),
            )
            self.assertEqual(urlsplit(c["source"]).scheme, "https")
        hit = next(u for u in self.rows if u["ja"] == "一橋大学")
        self.assertTrue(
            any(
                c["kind"] == "eligibility" and "680" in c["summaryKo"]
                for c in hit["cuts"]
            )
        )
        self.assertTrue(
            any(
                c["year"] == 2026
                and c["kind"] == "admitted_min"
                and "711" in c["summaryKo"]
                for c in hit["cuts"]
            )
        )

    def test_images_have_attribution(self):
        photos = read("photos.json")
        self.assertEqual(len(photos), 754)
        self.assertEqual(len({v["source"] for v in photos.values()}), len(photos))
        for p in photos.values():
            self.assertEqual(urlsplit(p["url"]).hostname, "upload.wikimedia.org")
            self.assertTrue(p["license"] and p["licenseUrl"] and p["author"])
            self.assertEqual(urlsplit(p["source"]).hostname, "commons.wikimedia.org")


class ApiTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        env = patch.dict(os.environ, DB_PATH=self.temp.name)
        env.start()
        self.addCleanup(env.stop)

    def test_persistence(self):
        with TestClient(app) as client:
            self.assertFalse(client.get("/api/health").json()["reused"])
            first = client.get("/api/catalog").content
        with TestClient(app) as client:
            self.assertTrue(client.get("/api/health").json()["reused"])
            self.assertEqual(first, client.get("/api/catalog").content)

    def test_lookup_and_static(self):
        with TestClient(app) as client:
            for path in ["/", "/app.js", "/landscape.svg", "/app.css", "/mark.svg"]:
                self.assertEqual(client.get(path).status_code, 200)
            schools = client.get("/api/catalog").json()
            self.assertEqual(len(schools), 774)
            for u in schools[:3]:
                self.assertEqual(client.get("/api/universities/" + u["id"]).json(), u)
                self.assertEqual(
                    client.get("/api/thumbs/" + u["id"]).content[8:12], b"WEBP"
                )
            self.assertEqual(client.get("/api/universities/404").status_code, 404)
            self.assertEqual(client.get("/api/thumbs/404").status_code, 404)
            self.assertEqual(client.get("/data/schools.json").status_code, 404)

    def test_full_photo_coverage(self):
        with TestClient(app) as client:
            rows = client.get("/api/catalog").json()
            matches = {u["id"] for u in rows if u["photo"]}
            self.assertEqual(set(app.state.thumbs), matches)
            self.assertEqual(len(set(app.state.thumbs.values())), 754)
            for key in matches:
                image = app.state.thumbs[key]
                self.assertEqual(image[:4], b"RIFF")
                self.assertEqual(image[8:12], b"WEBP")
                self.assertEqual(int.from_bytes(image[4:8], "little") + 8, len(image))
            fallback = next(u["id"] for u in rows if not u["photo"])
            self.assertEqual(client.get("/api/thumbs/" + fallback).status_code, 404)

    def test_top_k(self):
        with TestClient(app) as client:
            for k in [1, 20, 100]:
                result = client.get("/api/experiment", params={"limit": k}).json()
                self.assertTrue(result["same"])
                self.assertEqual(
                    (result["recompute_rows"], result["index_rows"]), (774, k)
                )
            self.assertEqual(client.get("/api/rankings?limit=0").status_code, 422)
            self.assertEqual(client.get("/api/experiment?limit=101").status_code, 422)
            self.assertEqual(len(client.get("/api/rankings?limit=800").json()), 698)
