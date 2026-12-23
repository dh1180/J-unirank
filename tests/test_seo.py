"""SEO HTML and SPA bootstrapping use one catalog, regardless of the Host header."""

import json
import os
import re
import unittest
from html import unescape
from tempfile import TemporaryDirectory
from unittest.mock import patch
from urllib.parse import parse_qsl
from xml.etree import ElementTree

from fastapi.testclient import TestClient

from app import app
from seo import LANGS, ORIGIN, ROUTES


class SearchPagesTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        db = cls.enterClassContext(TemporaryDirectory())
        cls.enterClassContext(patch.dict(os.environ, DB_PATH=db))
        cls.client = cls.enterClassContext(
            TestClient(app, base_url="https://preview.invalid")
        )
        cls.schools = cls.client.get("/api/catalog").json()
        cls.example = next(row for row in cls.schools if row["cuts"] and row.get("en"))

    def check_page(self, path, lang, tab):
        response = self.client.get(path)
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.headers["content-type"].startswith("text/html"))
        html = response.text
        self.assertNotIn("preview.invalid", html)
        self.assertIn('<base href="/">', html)
        self.assertIn(f'<html lang="{LANGS[lang]}" data-path="{path}"', html)
        self.assertIn(f'<link rel="canonical" href="{ORIGIN}{path}">', html)
        self.assertIn(f'<meta property="og:url" content="{ORIGIN}{path}">', html)
        self.assertEqual(html.count('<meta name="description"'), 1)
        self.assertEqual(html.count("<title>"), 1)
        self.assertIn('<script src="app.js"></script>', html)
        self.assertNotIn('<p class="loading">', html)
        alternates = re.findall(r'hreflang="(.+?)" href="(.+?)"', html)
        self.assertEqual(set(dict(alternates)), set(LANGS.values()) | {"x-default"})
        self.assertEqual(dict(alternates)[LANGS[lang]], ORIGIN + path)
        self.assertEqual(dict(alternates)["x-default"], dict(alternates)["ko"])
        query = re.search('data-query="([^"]+)"', html)[1]
        state = dict(parse_qsl(unescape(query)))
        self.assertEqual(state["tab"], tab)
        if path != "/":
            self.assertEqual(state["lang"], lang)
        schema = json.loads(re.search(r'application/ld\+json">(.+?)</script>', html)[1])
        self.assertEqual(schema["url"], ORIGIN + path)
        self.assertEqual(schema["inLanguage"], LANGS[lang])
        return html, state, schema

    def test_localized_indexes_and_detail(self):
        row = self.example
        for lang in LANGS:
            prefix = "/" if lang == "ko" else f"/{lang}/"
            path = f"{prefix}universities/{row['id']}/"
            with self.subTest(lang=lang):
                for tail, tab in ROUTES.items():
                    html, _, _ = self.check_page(prefix + tail, lang, tab)
                    if tail == "universities/":
                        self.assertIn(f'href="{path}"', html)
                html, state, schema = self.check_page(path, lang, "directory")
                self.assertIn(row["ja"], html)
                self.assertIn(f"{row['avg']:.3f}", html)
                self.assertEqual(state["id"], row["id"])
                self.assertEqual(state["panel"], "overview")
                self.assertEqual(schema["about"]["name"], row["ja"])
                self.assertIn(f'href="{path}admissions/"', html)
                page, state, _ = self.check_page(
                    path + "admissions/", lang, "directory"
                )
                self.assertEqual(state["panel"], "cuts")
                self.assertIn(str(row["cuts"][0]["year"]), page)

    def test_university_entries(self):
        for key in ("methods", "results", "special"):
            source = self.client.get("/api/" + key).json()
            for school in self.schools:
                school_id = school["id"]
                table = source["schools"].get(school_id)
                actual = app.state.entries[school_id]
                self.assertEqual(json.loads(actual).get(key, {}).get("table"), table)
            response = self.client.get("/api/universities/8302c97c77/entries")
            self.assertEqual(response.status_code, 200)
            self.assertEqual(
                response.json()[key]["table"], source["schools"]["8302c97c77"]
            )
        self.assertEqual(
            self.client.get("/api/universities/unknown/entries").status_code, 404
        )

    def test_sitemap_only_lists_real_content(self):
        robots = self.client.get("/robots.txt").text
        self.assertIn(f"Sitemap: {ORIGIN}/sitemap.xml", robots)
        self.assertIn("Disallow: /api/", robots)
        data = self.client.get("/sitemap.xml")
        self.assertTrue(data.headers["content-type"].startswith("application/xml"))
        locs = [
            node.text
            for node in ElementTree.fromstring(data.content).iterfind(".//{*}loc")
        ]
        expected = (
            len(ROUTES)
            + len(self.schools)
            + sum(bool(row["cuts"]) for row in self.schools)
        )
        self.assertEqual(len(locs), expected * len(LANGS))
        self.assertEqual(len(set(locs)), len(locs))
        self.assertTrue(
            all(url.startswith(ORIGIN + "/") and "#" not in url for url in locs)
        )
        self.assertIn(
            f"{ORIGIN}/ja/universities/{self.example['id']}/admissions/", locs
        )
        school = next(row for row in self.schools if not row["cuts"])
        missing = f"/universities/{school['id']}/admissions/"
        self.assertNotIn(ORIGIN + missing, locs)
        self.assertEqual(self.client.get(missing).status_code, 404)
        self.assertEqual(self.client.get("/en/universities/missing/").status_code, 404)
        self.assertEqual(self.client.get("/es/").status_code, 404)
        self.assertEqual(self.client.head("/zh/").status_code, 200)
