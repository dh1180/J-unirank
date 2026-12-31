import os
import tempfile
import unittest
from statistics import mean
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
        self.assertEqual(
            [r["rank"] for r in self.rows[:10]], [1, 2, 3, 4, 5, 6, 6, 6, 9, 10]
        )
        self.assertEqual(
            [r["ja"] for r in self.rows[:5]],
            ["東京大学", "京都大学", "早稲田大学", "一橋大学", "慶應義塾大学"],
        )
        self.assertTrue(all(r["avg"] is None for r in self.rows[698:]))
        self.assertEqual(self.rows[0]["ja"], "東京大学")
        for r in self.rows:
            self.assertTrue(r["ko"] and r["ja"] and r["pref"])
            self.assertEqual(r["count"] == 0, r["rank"] is None)
            if r["count"]:
                self.assertTrue(35 <= r["lo"] <= r["avg"] <= r["hi"] <= 75)
                self.assertEqual(
                    r["rank"], 1 + sum((u["avg"] or 0) > r["avg"] for u in self.rows)
                )
            else:
                self.assertTrue(
                    r["hi"] is None and r["lo"] is None and r["avg"] is None
                )

    def test_programs_reproduce_all_university_statistics(self):
        all_units = [unit for school in self.rows for unit in school["units"]]
        self.assertEqual(len(all_units), 6678)
        self.assertEqual(sum(not p["majorJa"] for p in all_units), 115)
        self.assertEqual(sum(p["score"] is None for p in all_units), 660)
        self.assertEqual(
            {p["majorJa"] for p in all_units if p["majorJa"]}, set(read("majors.json"))
        )
        for school in self.rows:
            units = school["units"]
            self.assertTrue(units)
            self.assertEqual(
                len({(p["facultyJa"], p["majorJa"]) for p in units}), len(units)
            )
            scores = [p["score"] for p in units if p["score"] is not None]
            self.assertEqual(len(scores), school["count"])
            self.assertEqual(len(units) - len(scores), school["bf"])
            self.assertEqual(min(scores, default=None), school["lo"])
            self.assertEqual(max(scores, default=None), school["hi"])
            self.assertEqual(mean(scores) if scores else None, school["avg"])
            for unit in units:
                self.assertEqual(
                    unit["facultyKo"], dict(school["faculties"])[unit["facultyJa"]]
                )
                self.assertEqual(bool(unit["majorJa"]), bool(unit["majorKo"]))
                self.assertTrue(unit["page"] >= 1)
                if unit["score"] is not None:
                    self.assertEqual(unit["score"] % 2.5, 0)
                    self.assertTrue(35 <= unit["score"] <= 75)

    def test_named_units_and_page_boundaries(self):
        schools = {r["ja"]: r for r in self.rows}

        def find(name, ja, faculty):
            return next(
                p
                for p in schools[name]["units"]
                if p["majorJa"] == ja and p["facultyJa"] == faculty
            )

        info = find("京都大学", "情報", "工")
        self.assertEqual(
            (info["majorKo"], info["score"], info["page"]), ("정보학", 67.5, 1)
        )
        self.assertEqual(find("京都大学", None, "法")["score"], 65.0)
        self.assertEqual(find("早稲田大学", "経済", "政治経済")["page"], 13)
        self.assertEqual(find("東京大学", None, "理科三類")["score"], 72.5)
        self.assertEqual(len({p["page"] for p in schools["日本大学"]["units"]}), 2)

    def test_tie_and_bf(self):
        sample = [
            {"ja": "B", "hi": 72.5, "avg": 60.0},
            {"ja": "C", "hi": 75.0, "avg": 59.999},
            {"ja": "D", "hi": None, "avg": None},
            {"ja": "A", "hi": 65.0, "avg": 60.0},
        ]
        self.assertEqual(
            [(u["ja"], u["rank"]) for u in ordered(sample)],
            [("A", 1), ("B", 1), ("C", 3), ("D", None)],
        )

    def test_mean_before_rounding(self):
        schools = {r["ja"]: r for r in self.rows}
        cached = {r["id"]: r["avg"] for r in read("schools.json")}
        self.assertEqual(cached, {r["id"]: r["avg"] for r in self.rows})
        for first, second in [("九州大学", "立教大学"), ("奈良女子大学", "立命館大学")]:
            a, b = schools[first], schools[second]
            self.assertEqual(round(a["avg"], 2), round(b["avg"], 2))
            self.assertGreater(a["avg"], b["avg"])
            self.assertLess(a["rank"], b["rank"])
        self.assertEqual(schools["早稲田大学"]["avg"], 65.625)
        self.assertEqual(schools["東京大学"]["avg"], 415 / 6)
        self.assertTrue(any(r["bf"] and r["avg"] for r in self.rows))

    def test_intl_coverage(self):
        entries = [c for u in self.rows for c in u["cuts"]]
        self.assertEqual(len({c["school"] for c in entries}), 508)
        self.assertEqual(len(entries), 2555)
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
                    "exam",
                    "prearrival",
                    "usage",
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

    def test_groups_and_exams(self):
        groups = read("groups.json")
        self.assertEqual([len(g["members"]) for g in groups], [7, 2, 3, 6, 5, 4, 4, 4])
        self.assertEqual(len({g["id"] for g in groups}), len(groups))
        for g in groups:
            members = [
                r["ja"]
                for r in self.rows
                if any(item["id"] == g["id"] for item in r["groups"])
            ]
            self.assertCountEqual(members, g["members"])
        entries = [c for u in self.rows for c in u["cuts"]]
        exams = [c for c in entries if c.get("exams")]
        self.assertEqual(len(exams), 911)
        self.assertEqual(len({c["school"] for c in exams}), 169)
        tags = {
            "interview",
            "noInterview",
            "oral",
            "written",
            "none",
            "noWritten",
            "math",
            "english",
            "science",
            "japanese",
            "essay",
            "practical",
            "documents",
        }
        for c in exams:
            selected = set(c["exams"])
            self.assertTrue(selected <= tags)
            self.assertEqual(len(selected), len(c["exams"]))
            if "noInterview" in selected:
                self.assertNotIn("interview", selected)
            if "none" in selected:
                self.assertTrue(selected <= {"none", "noWritten", "documents"})
            if "noWritten" in selected:
                self.assertFalse(
                    selected
                    & {"written", "math", "english", "science", "japanese", "essay"}
                )
        for kind, expected in (("usage", 1221), ("prearrival", 514)):
            data = [c for c in entries if c["kind"] == kind]
            self.assertEqual(len(data), expected)
            self.assertTrue(all(c.get("survey") and not c.get("rules") for c in data))

    def test_score_rules(self):
        data = [c for u in self.rows for c in u["cuts"] if c.get("rules")]
        latest = [c for c in data if c["year"] == 2027 and not c.get("survey")]
        self.assertEqual(len(latest), 287)
        self.assertEqual(len({c["school"] for c in latest}), 60)
        limits = {
            "jp": 400,
            "writing": 50,
            "math": 200,
            "math1": 200,
            "math2": 200,
            "general": 200,
            "science": 200,
            "physics": 100,
            "biology": 100,
            "chemistry": 100,
            "jlpt": 5,
            "jlptN1": 180,
            "jlptN2": 180,
            "toefl": 120,
            "toefl6": 6,
            "ielts": 9,
            "toeic": 990,
            "jpt": 990,
        }
        for c in data:
            self.assertEqual(c["kind"], "eligibility")
            for clause in c["rules"]:
                self.assertTrue(clause)
                for minimum, *keys in clause:
                    self.assertTrue(keys)
                    self.assertEqual(len(keys), len(set(keys)))
                    self.assertTrue(0 <= minimum <= sum(limits[k] for k in keys))

    def test_logo_sources(self):
        logos = read("logos.json")
        self.assertEqual(
            {r["ja"] for r in self.rows} - set(logos),
            {"和歌山リハビリテーション専門職大学"},
        )
        self.assertEqual(len(logos), 773)
        for name, logo in logos.items():
            self.assertIn(logo["type"], ("official", "icon", "commons"), name)
            for field in ("source", "url"):
                url = urlsplit(logo[field])
                self.assertIn(url.scheme, {"http", "https"}, name)
                self.assertTrue(url.hostname, name)
            if logo["type"] == "commons":
                self.assertTrue(
                    logo["author"] and logo["license"] and logo["licenseUrl"]
                )
                self.assertEqual(
                    urlsplit(logo["source"]).hostname, "commons.wikimedia.org"
                )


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
            for path in [
                "/",
                "/app.js",
                "/majors.js",
                "/planner.js",
                "/landscape.svg",
                "/app.css",
                "/mark.svg",
                "/logotype.svg",
                "/favicon.ico",
                "/icon-512.png",
                "/apple-touch-icon.png",
                "/og-j-unirank.png",
                "/llms.txt",
                "/ads.txt",
                "/manifest.webmanifest",
                "/naverff0b585565d5d3f24df9657d403b7125.html",
            ]:
                self.assertEqual(client.get(path).status_code, 200)
            schools = client.get("/api/catalog").json()
            self.assertEqual(len(schools), 774)
            stats = client.get("/api/health").json()
            self.assertEqual(stats["units"], sum(len(u["units"]) for u in schools))
            self.assertEqual(stats["scoredUnits"], 6018)
            self.assertEqual(stats["admissions"], 2555)
            self.assertEqual(stats["admissionSchools"], 508)
            self.assertEqual(stats["scoreRules"], 302)
            self.assertEqual(stats["examRecords"], 911)
            self.assertEqual(stats["universityGroups"], 8)
            for u in schools[:3]:
                self.assertEqual(client.get("/api/universities/" + u["id"]).json(), u)
                self.assertEqual(
                    client.get("/api/thumbs/" + u["id"]).content[8:12], b"WEBP"
                )
            self.assertEqual(client.get("/api/universities/404").status_code, 404)
            self.assertEqual(client.get("/api/thumbs/404").status_code, 404)
            self.assertEqual(client.get("/data/schools.json").status_code, 404)

    def test_full_logo_coverage(self):
        with TestClient(app) as client:
            rows = client.get("/api/catalog").json()
            matches = {u["id"] for u in rows if u["logo"]}
            self.assertEqual(set(app.state.logos), matches)
            self.assertEqual(len(matches), client.get("/api/health").json()["logos"])
            self.assertTrue(all("photo" not in u for u in rows))
            self.assertEqual(len(set(app.state.logos.values())), len(matches))
            for key in matches:
                image = app.state.logos[key]
                self.assertEqual(image[:4], b"RIFF")
                self.assertEqual(image[8:12], b"WEBP")
                self.assertEqual(int.from_bytes(image[4:8], "little") + 8, len(image))
            self.assertEqual(client.get("/api/logos/missing").status_code, 404)
            for u in rows:
                if not u["logo"]:
                    self.assertEqual(
                        client.get("/api/logos/" + u["id"]).status_code, 404
                    )
                    continue
                response = client.get("/api/logos/" + u["id"])
                self.assertEqual(response.headers["content-type"], "image/webp")
                self.assertEqual(response.content, app.state.logos[u["id"]])

    def test_rank_index_matches_every_mean(self):
        with TestClient(app) as client:
            self.assertEqual(
                client.get("/api/health").json()["rankingMetric"], "unit_mean"
            )
            catalog = client.get("/api/catalog").json()
            indexed = client.get("/api/rankings?limit=800").json()
            fields = ("id", "ja", "ko", "avg", "hi", "lo", "count", "rank")
            self.assertEqual(
                indexed, [{k: r[k] for k in fields} for r in catalog if r["rank"]]
            )
            self.assertEqual(
                [r["avg"] for r in indexed],
                sorted((r["avg"] for r in indexed), reverse=True),
            )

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
