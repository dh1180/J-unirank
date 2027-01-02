"""Public HTTPS through a private HTTP tunnel, without reaching the provider."""

import os
import unittest
from tempfile import TemporaryDirectory
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

from fastapi import Request
from fastapi.testclient import TestClient

import accounts
import seo
from app import app

HOST = "j-unirank.com"
ORIGIN = "https://" + HOST


class PublicOriginTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        folder = cls.enterClassContext(TemporaryDirectory())
        cls.enterClassContext(
            patch.dict(
                os.environ,
                DB_PATH=folder,
                JU_DB_PATH=os.path.join(folder, "users.sqlite3"),
                RAILWAY_ENVIRONMENT_ID="",
                JU_PUBLIC_URL=ORIGIN + "/",
                JU_CLOUDFLARE_TUNNEL="1",
                JU_GOOGLE_CLIENT_ID="example",
                JU_GOOGLE_CLIENT_SECRET="example",
            )
        )
        cls.client = cls.enterClassContext(
            TestClient(app, base_url="http://" + HOST, follow_redirects=False)
        )

    def test_canonical_and_discovery(self):
        path = "/ja/universities/"
        html = self.client.get(path, headers={"Host": "preview.invalid"}).text
        self.assertIn(f'<link rel="canonical" href="{ORIGIN}{path}">', html)
        self.assertIn(f'<meta property="og:url" content="{ORIGIN}{path}">', html)
        self.assertIn(f'content="{ORIGIN}/og-j-unirank.png?v=1"', html)
        self.assertIn(f'"{ORIGIN}/icon-512.png"', html)
        self.assertIn('name="twitter:card" content="summary_large_image"', html)
        self.assertNotIn("preview.invalid", html)
        self.assertIn(ORIGIN + "/sitemap.xml", self.client.get("/robots.txt").text)
        site = self.client.get("/sitemap.xml").text
        self.assertIn(f"<loc>{ORIGIN}{path}</loc>", site)
        self.assertNotIn("j-unirank.kro.kr", site + html)
        filtered = self.client.get(path + "?q=%E6%9D%B1%E4%BA%AC").text
        self.assertIn('<meta name="robots" content="noindex,follow">', filtered)

    def test_www_redirect_preserves_encoded_path_and_query(self):
        path = "/ja/universities/%2F/?q=%E6%9D%B1%E4%BA%AC&q=a+b%2Fc"
        response = self.client.get(path, headers={"Host": "WWW." + HOST + ":443"})
        self.assertEqual(response.status_code, 308)
        self.assertEqual(response.headers["location"], ORIGIN + path)
        self.assertEqual(self.client.get("/").status_code, 200)
        with patch.dict(os.environ, JU_PUBLIC_URL=""):
            self.assertEqual(
                self.client.get("/", headers={"Host": "www." + HOST}).status_code, 200
            )

    def test_https_cookies_origin_and_oauth(self):
        user = {"username": "tunneltest", "password": "example-password"}
        url = "/api/account/register"
        headers = {"X-J-Unirank": "1", "Origin": ORIGIN}
        response = self.client.post(
            url, headers=headers, json={**user, "passwordConfirm": user["password"]}
        )
        self.assertEqual(response.status_code, 200)
        for flag in ("__Host-ju_session", "Secure", "HttpOnly", "SameSite=lax"):
            self.assertIn(flag, response.headers["set-cookie"])
        rejected = self.client.post(
            url, headers={**headers, "Origin": "http://" + HOST}, json=user
        )
        self.assertEqual(rejected.status_code, 403)
        oauth = "/api/account/oauth/google"
        response = self.client.get(oauth)
        target = parse_qs(urlsplit(response.headers["location"]).query)
        self.assertEqual(target["redirect_uri"], [ORIGIN + oauth + "/callback"])
        self.assertEqual(
            self.client.get(oauth, headers={"Host": "preview.invalid"}).status_code, 404
        )
        with patch.dict(
            os.environ,
            JU_GOOGLE_REDIRECT_URI=ORIGIN + "/login/oauth2/code/google",
        ):
            alias = self.client.get("/oauth2/authorization/google?next=/admin/")
            self.assertEqual(alias.status_code, 303)
            self.assertEqual(alias.headers["x-robots-tag"], "noindex, nofollow")
            self.assertIn("no-store", alias.headers["cache-control"])
            query = parse_qs(urlsplit(alias.headers["location"]).query)
            self.assertEqual(
                query["redirect_uri"], [ORIGIN + "/login/oauth2/code/google"]
            )
            self.assertEqual(query["scope"], ["openid profile email"])
            cb = self.client.get("/login/oauth2/code/google?error=access_denied")
            self.assertEqual(cb.status_code, 303)
            self.assertEqual(cb.headers["x-robots-tag"], "noindex, nofollow")
            self.assertIn("oauthError=cancelled", cb.headers["location"])
        self.assertIn("Disallow: /oauth2/", self.client.get("/robots.txt").text)

    def test_tunnel_rate_limit_addresses(self):
        def address(*addresses, host=HOST):
            headers = [
                (b"host", host.encode()),
                (b"x-forwarded-for", b"192.0.2.1"),
                *((b"cf-connecting-ip", ip.encode()) for ip in addresses),
            ]
            scope = {"type": "http", "client": ("connector", 1234), "headers": headers}
            return accounts._rate_address(Request(scope))

        self.assertEqual(address("192.0.2.2"), "192.0.2.2")
        self.assertEqual(address("2001:db8::0001"), "2001:db8::1")
        self.assertEqual(address("192.0.2.3", host="localhost"), "connector")
        self.assertEqual(address(), "connector")
        self.assertEqual(address("192.0.2.3", "192.0.2.4"), "connector")
        for invalid in ("bad", "192.0.2.3,192.0.2.4", "::1%eth0"):
            self.assertEqual(address(invalid), "connector")
        with patch.dict(os.environ, JU_PUBLIC_URL=""):
            self.assertEqual(address("192.0.2.2"), "connector")
        with patch.dict(os.environ, JU_CLOUDFLARE_TUNNEL="0"):
            self.assertEqual(address("192.0.2.2"), "connector")

    def test_only_https_origins_allowed(self):
        for invalid in (
            "http://" + HOST,
            ORIGIN + "/path",
            ORIGIN + "?q",
            ORIGIN + "@x",
        ):
            with (
                patch.dict(os.environ, JU_PUBLIC_URL=invalid),
                self.assertRaises(ValueError),
            ):
                seo.public_origin()
