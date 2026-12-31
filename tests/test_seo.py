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

    def test_public_and_personal_routes(self):
        pages = {
            "admissions/ranking/": "rank",
            "admissions/compare/": "score",
            "admissions/university/89f1b5f4f8/": "directory",
            "admissions/unit/89f1b5f4f8-results-9/": "unit",
            "admissions/unit/history2469-results-0/": "unit",
            "universities/foundations/": "foundations",
            "universities/groups/": "groups",
            "universities/indicators/units/": "indicators",
            "ranking/": "preference",
            "ranking/private/": "preference",
            "vs/": "vs",
            "result/create/overall/": "result",
            "result/00000000-0000-0000-0000-000000000000/": "result",
            "ai/": "ai",
            "login/": "login",
            "register/": "register",
            "mypage/": "mypage",
            "mypage/history/": "history",
            "mypage/compare/": "workspace",
            "terms/": "terms",
            "privacy/": "privacy",
            "admin/": "admin",
        }
        for lang in LANGS:
            prefix = "/" if lang == "ko" else f"/{lang}/"
            for tail, tab in pages.items():
                with self.subTest(path=prefix + tail):
                    html, state, _ = self.check_page(prefix + tail, lang, tab)
                    if tab in {
                        "history",
                        "mypage",
                        "workspace",
                        "admin",
                        "result",
                        "saved",
                    }:
                        self.assertIn('content="noindex,nofollow"', html)
                    if tab == "unit":
                        self.assertEqual(state["record"], tail.split("/")[-2])
                    if tab == "directory":
                        self.assertEqual(state["panel"], "past")
        for path in (
            "admissions/unit/89f1b5f4f8-results-99999/",
            "admissions/unit/history2469-methods-0/",
            "admissions/university/history2469/",
            "admissions/unit/invalid/",
            "universities/indicators/unknown/",
            "ranking/nonexistent/",
            "result/invalid/",
        ):
            self.assertEqual(self.client.get("/" + path).status_code, 404, path)

    def test_old_bookmarks(self):
        for lang in LANGS:
            prefix = "/" if lang == "ko" else f"/{lang}/"
            for old, new in [
                ("assemblies/", ""),
                ("rankings/", "admissions/ranking/"),
                ("favorites/", "mypage/"),
                ("ranking/overall/", "ranking/"),
            ]:
                redirect = self.client.get(
                    prefix + old + "?page=3", follow_redirects=False
                )
                self.assertIn(redirect.status_code, (307, 308))
                self.assertEqual(redirect.headers["location"], prefix + new + "?page=3")

    def test_operators_and_coverage(self):
        by_id = {u["id"]: u for u in self.schools}
        self.assertEqual(
            sum(bool((u.get("profile") or {}).get("operator")) for u in self.schools),
            749,
        )
        self.assertEqual(
            by_id["89f1b5f4f8"]["profile"]["operator"], "国立大学法人京都大学"
        )
        coverage = self.client.get("/api/coverage").json()
        self.assertEqual(coverage.keys(), by_id.keys())
        self.assertEqual(
            coverage["8302c97c77"], {"results": 6, "methods": 6, "special": 11}
        )
        archived = self.client.get("/api/universities/history2469/entries").json()
        self.assertEqual(archived["archive"]["ja"], "愛知工科大学")
        self.assertNotIn("history2469", coverage)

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
            + 7  # Public lists, voting, static policy pages and score entry
            + 11  # University indicators
            + 2 * len(self.schools)
            + sum(bool(row["cuts"]) for row in self.schools)
        )
        self.assertEqual(len(locs), expected * len(LANGS))
        self.assertEqual(len(set(locs)), len(locs))
        self.assertIn(f"{ORIGIN}/admissions/university/89f1b5f4f8/", locs)
        self.assertIn(f"{ORIGIN}/universities/indicators/capacity/", locs)
        self.assertNotIn(f"{ORIGIN}/mypage/", locs)
        self.assertFalse(any("/assemblies/" in link for link in locs))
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

    def test_gtm_and_naver_site_verification(self):
        for path in ("/", "/ja/universities/", "/admissions/ranking/"):
            html = self.client.get(path).text
            self.assertIn(
                "https://www.googletagmanager.com/gtm.js?id=GTM-K63DTHNH", html
            )
            self.assertIn("event: 'gtm.js'", html)
            self.assertIn(
                "https://www.googletagmanager.com/ns.html?id=GTM-K63DTHNH", html
            )
            self.assertIn(
                "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-3862816878614020",
                html,
            )
            self.assertIn(
                '<meta name="google-adsense-account" content="ca-pub-3862816878614020">',
                html,
            )
            self.assertIn('<link rel="manifest" href="/manifest.webmanifest">', html)
        verify = self.client.get("/naverff0b585565d5d3f24df9657d403b7125.html")
        self.assertEqual(verify.status_code, 200)
        self.assertEqual(
            verify.text.strip(),
            "naver-site-verification: naverff0b585565d5d3f24df9657d403b7125.html",
        )

    def test_k_unirank_parity_seo_metadata_schemas_and_ssr(self):
        # 1. All public Korean entry pages have distinct <= 80-char descriptions
        entry_paths = [
            "/",
            "/universities/",
            "/admissions/ranking/",
            "/admissions/",
            "/admissions/compare/",
            "/universities/groups/",
            "/universities/foundations/",
            "/ranking/",
            "/vs/",
            "/terms/",
            "/privacy/",
            "/universities/indicators/employment-rate/",
            "/universities/indicators/average-tuition/",
            "/universities/indicators/students-per-faculty/",
            "/universities/indicators/graduate-rate/",
            "/universities/indicators/capacity/",
            "/universities/indicators/units/",
            "/universities/indicators/faculties/",
            "/universities/indicators/admissions/",
            "/universities/indicators/exams/",
            "/universities/indicators/spread/",
            "/universities/indicators/campuses/",
        ]
        seen_descriptions = set()
        seen_titles = set()
        for path in entry_paths:
            with self.subTest(entry=path):
                html = self.client.get(path).text
                title = unescape(re.search(r"<title>(.+?)</title>", html)[1])
                desc = unescape(
                    re.search(r'<meta name="description" content="([^"]+)">', html)[1]
                )
                og_desc = unescape(
                    re.search(r'<meta property="og:description" content="([^"]+)">', html)[1]
                )
                tw_desc = unescape(
                    re.search(r'<meta name="twitter:description" content="([^"]+)">', html)[1]
                )
                self.assertLessEqual(len(desc), 80, f"{path}: {desc}")
                self.assertEqual(og_desc, desc)
                self.assertEqual(tw_desc, desc)
                self.assertNotIn(desc, seen_descriptions, f"duplicate desc: {path}")
                self.assertNotIn(title, seen_titles, f"duplicate title: {path}")
                seen_descriptions.add(desc)
                seen_titles.add(title)
                self.assertIn(
                    '<meta name="robots" content="index,follow,max-snippet:-1,max-image-preview:large,max-video-preview:-1">',
                    html,
                )
                self.assertIn('property="og:image:width" content="1200"', html)
                self.assertIn('property="og:image:height" content="630"', html)
                self.assertIn('name="twitter:card" content="summary_large_image"', html)
                self.assertIn('property="og:locale:alternate" content="ja_JP"', html)

        # 2. Filtered query strings get noindex,follow while clean canonical stays indexed
        filtered = self.client.get("/universities/?pref=東京都").text
        self.assertIn('<meta name="robots" content="noindex,follow">', filtered)

        # 3. Structured data schemas across key page archetypes
        def schemas(path):
            html = self.client.get(path).text
            return [
                json.loads(match)
                for match in re.findall(r'application/ld\+json">(.+?)</script>', html)
            ]

        home_schemas = schemas("/")
        home_types = {s["@type"] for s in home_schemas}
        self.assertTrue({"WebSite", "Organization", "FAQPage", "ItemList"} <= home_types)
        website = next(s for s in home_schemas if s["@type"] == "WebSite")
        self.assertEqual(website["potentialAction"]["@type"], "SearchAction")
        home_html = self.client.get("/").text
        self.assertIn('class="catalog-faq"', home_html)

        uni_schemas = schemas(f"/universities/{self.example['id']}/")
        self.assertTrue({"WebPage", "Organization", "BreadcrumbList"} <= {s["@type"] for s in uni_schemas})

        adm_schemas = schemas(f"/admissions/university/{self.example['id']}/")
        self.assertTrue({"WebPage", "Organization", "Dataset", "BreadcrumbList"} <= {s["@type"] for s in adm_schemas})

        vs_schemas = schemas("/vs/")
        self.assertTrue({"WebPage", "Organization", "WebApplication", "BreadcrumbList"} <= {s["@type"] for s in vs_schemas})

        # 4. Rich SSR fallback bodies exist on _page() public routes (no thin 1-line shells)
        self.assertIn("<table>", self.client.get("/admissions/university/8302c97c77/").text)
        self.assertIn("旧帝大", self.client.get("/universities/groups/").text)
        self.assertIn("<table>", self.client.get("/universities/indicators/employment-rate/").text)
        self.assertIn("<table>", self.client.get("/universities/foundations/").text)
        self.assertIn("<table>", self.client.get("/admissions/unit/89f1b5f4f8-results-9/").text)

        # 5. Discovery files: llms.txt, ads.txt, manifest, robots, OG PNG, sitemap xhtml:link
        llms = self.client.get("/llms.txt")
        self.assertEqual(llms.status_code, 200)
        self.assertIn("https://j-unirank.com/sitemap.xml", llms.text)

        ads = self.client.get("/ads.txt")
        self.assertEqual(ads.status_code, 200)
        self.assertIn("pub-3862816878614020", ads.text)

        manifest = self.client.get("/manifest.webmanifest")
        self.assertEqual(manifest.status_code, 200)
        self.assertEqual(manifest.json()["short_name"], "J-unirank")

        og = self.client.get("/og-j-unirank.png")
        self.assertEqual(og.status_code, 200)
        self.assertEqual(og.content[:8], b"\x89PNG\r\n\x1a\n")
        self.assertEqual(int.from_bytes(og.content[16:20], "big"), 1200)
        self.assertEqual(int.from_bytes(og.content[20:24], "big"), 630)

        robots = self.client.get("/robots.txt").text
        for expected in (
            "User-agent: Yeti",
            "User-agent: Googlebot",
            "Allow: /api/catalog",
            "Allow: /api/universities/",
            "Disallow: /api/",
            "Disallow: /mypage/",
            "Disallow: /admin/",
            f"Sitemap: {ORIGIN}/sitemap-units.xml",
        ):
            self.assertIn(expected, robots)

        # 6. Public read APIs carry X-Robots-Tag: noindex, nofollow
        for api_path in ("/api/health", "/api/catalog", "/api/universities/8302c97c77/entries"):
            res = self.client.get(api_path)
            self.assertEqual(res.status_code, 200)
            self.assertEqual(res.headers.get("x-robots-tag"), "noindex, nofollow")

        # 7. Korean search-intent unit titles & descriptions + full SSR links (no 60-row cap)
        utokyo_res = self.client.get("/admissions/unit/8302c97c77-results-0/").text
        self.assertIn("<title>도쿄대 문과1류 전기 · 2026 입결·합격 최저점 | J-unirank</title>", utokyo_res)
        utokyo_met = self.client.get("/admissions/unit/8302c97c77-methods-0/").text
        self.assertIn("<title>도쿄대 문과1류 전기 편차치 67.5 · 2027 예상 입결 | J-unirank</title>", utokyo_met)
        kyoto_arch = self.client.get("/admissions/unit/89f1b5f4f8-results-9/").text
        self.assertIn("<title>교토대 공학부 건축학 전기 · 2026 입결·합격 최저점 | J-unirank</title>", kyoto_arch)
        kyoto_desc = unescape(
            re.search(r'<meta name="description" content="([^"]+)">', kyoto_arch)[1]
        )
        self.assertLessEqual(len(kyoto_desc), 80)

        # Large university SSR page links ALL admission units without 60-row truncation
        kyoto_adm = self.client.get("/admissions/university/89f1b5f4f8/").text
        kyoto_entries = self.client.get("/api/universities/89f1b5f4f8/entries").json()
        total_kyoto = sum(
            len(kyoto_entries[s]["table"][1])
            for s in ("results", "special", "methods")
            if s in kyoto_entries
        )
        unit_links = re.findall(r'href="/admissions/unit/89f1b5f4f8-[a-z]+-\d+/"', kyoto_adm)
        self.assertEqual(len(unit_links), total_kyoto)

        # 8. High-value recruitment units sitemap
        sm = self.client.get("/sitemap.xml")
        self.assertLess(len(sm.content), 10 * 1024 * 1024)
        self.assertIn(b'xmlns:xhtml="http://www.w3.org/1999/xhtml"', sm.content)
        self.assertIn(b'hreflang="x-default"', sm.content)
        self.assertIn(b"<lastmod>", sm.content)
        self.assertIn(b"<priority>", sm.content)

        sm_units = self.client.get("/sitemap-units.xml")
        self.assertEqual(sm_units.status_code, 200)
        self.assertLess(len(sm_units.content), 10 * 1024 * 1024)
        unit_locs = [
            node.text
            for node in ElementTree.fromstring(sm_units.content).iterfind(".//{*}loc")
        ]
        self.assertGreater(len(unit_locs), 10000)
        self.assertIn(f"{ORIGIN}/admissions/unit/8302c97c77-results-0/", unit_locs)
        self.assertIn(f"{ORIGIN}/admissions/unit/8302c97c77-methods-0/", unit_locs)
