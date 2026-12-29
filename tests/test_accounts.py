import os
import tempfile
import unittest
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

from fastapi import FastAPI
from fastapi.testclient import TestClient

import accounts


class Accounts(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        env = patch.dict(
            os.environ,
            {
                "JU_DB_PATH": os.path.join(folder.name, "users.sqlite3"),
                "JU_PUBLIC_URL": "",
                "JU_ADMIN_IDS": "",
            },
        )
        env.start()
        self.addCleanup(env.stop)
        limits = patch.object(accounts, "_limits", accounts.OrderedDict())
        limits.start()
        self.addCleanup(limits.stop)
        self.app = FastAPI()
        self.app.include_router(accounts.router)
        self.client = self.browser()
        self.credentials = {"username": "tester", "password": "example password"}

    def browser(self):
        client = TestClient(
            self.app,
            base_url="https://example.org",
            follow_redirects=False,
            headers={"X-J-Unirank": "1", "Origin": "https://example.org"},
        )
        self.addCleanup(client.close)
        return client

    def register(self, **changes):
        payload = dict(self.credentials, passwordConfirm=self.credentials["password"])
        response = self.client.post("/api/account/register", json=payload | changes)
        if response.status_code == 200:
            self.client.headers["X-J-User"] = str(response.json()["user"]["id"])
        return response

    def test_registration_and_session_lifecycle(self):
        self.assertEqual(self.register(passwordConfirm="wrong").status_code, 400)
        self.assertEqual(self.register(username="bad username").status_code, 400)
        self.assertEqual(self.register(email="no-email").status_code, 400)
        response = self.register(email="member@example.org")
        self.assertEqual(response.status_code, 200)
        cookie = response.headers["set-cookie"]
        for text in ("__Host-ju_session", "HttpOnly", "Secure", "SameSite=lax"):
            self.assertIn(text, cookie)
        self.assertNotIn("password", response.text)
        token = self.client.cookies["__Host-ju_session"]
        with accounts.database() as conn:
            self.assertNotIn(
                self.credentials["password"],
                conn.execute("SELECT password_hash FROM users").fetchone()[0],
            )
            self.assertNotEqual(
                token, conn.execute("SELECT digest FROM sessions").fetchone()[0]
            )
        self.assertEqual(self.register(username="TESTER").status_code, 409)
        self.assertEqual(
            self.client.patch("/api/account", json={"nickname": "도쿄"}).status_code,
            200,
        )
        self.assertEqual(self.client.post("/api/account/logout").status_code, 200)
        self.assertFalse(self.client.cookies)
        self.assertIsNone(
            self.client.get(
                "/api/account", headers={"cookie": "__Host-ju_session=" + token}
            ).json()["user"]
        )
        bad_login = self.client.post(
            "/api/account/login", json=self.credentials | {"password": "wrong"}
        )
        self.assertEqual(bad_login.status_code, 401)
        self.assertEqual(
            self.client.post("/api/account/login", json=self.credentials).json()[
                "user"
            ]["nickname"],
            "도쿄",
        )
        self.assertNotEqual(token, self.client.cookies["__Host-ju_session"])
        with accounts.database() as conn:
            conn.execute("UPDATE sessions SET expires=0")
        self.assertIsNone(self.client.get("/api/account").json()["user"])

    def test_password_change_rotates_cookie_and_revokes_other_sessions(self):
        endpoint = "/api/account/password"
        old = self.credentials["password"]
        data = {
            "currentPassword": old,
            "password": "changed password",
            "passwordConfirm": "changed password",
        }
        self.assertEqual(self.client.post(endpoint, json=data).status_code, 401)
        user = self.register().json()["user"]
        original = self.client.cookies["__Host-ju_session"]
        other = self.browser()
        other.post("/api/account/login", json=self.credentials).raise_for_status()
        for mistake in (
            {"currentPassword": "invalid"},
            {"passwordConfirm": "invalid"},
            {"password": old, "passwordConfirm": old},
            {"password": "short", "passwordConfirm": "short"},
        ):
            self.assertEqual(
                self.client.post(endpoint, json=data | mistake).status_code, 400
            )
        self.assertEqual(other.get("/api/account").json()["user"], user)
        change = self.client.post(endpoint, json=data)
        self.assertEqual(change.status_code, 200)
        self.assertNotIn(data["password"], change.text)
        self.assertNotEqual(self.client.cookies["__Host-ju_session"], original)
        self.assertEqual(self.client.get("/api/account").json()["user"], user)
        self.assertIsNone(other.get("/api/account").json()["user"])
        self.assertEqual(
            other.post("/api/account/login", json=self.credentials).status_code, 401
        )
        new = self.credentials | {"password": data["password"]}
        self.assertEqual(other.post("/api/account/login", json=new).json()["user"], user)

    def test_bookmarks_merge_changes_from_stale_tabs(self):
        self.register()
        url = "/api/account/state"
        a, b, c = sorted(accounts._schools)[:3]
        x, y, z = list(accounts._units)[:3]
        original = {"fav": [a], "majors": [x]}
        self.client.patch(url, json=original).raise_for_status()
        other = self.browser()
        user = other.post("/api/account/login", json=self.credentials).json()["user"]
        other.headers["X-J-User"] = str(user["id"])
        first = {"fav": [b], "majors": [y], "base": original}
        self.client.patch(url, json=first).raise_for_status()
        delayed = {"fav": [a, c], "majors": [x, z], "base": original}
        for _ in range(2):  # A retry after a dropped response is idempotent.
            merged = other.patch(url, json=delayed).json()["state"]
            self.assertEqual(merged["fav"], [b, c])
            self.assertEqual(merged["majors"], [y, z])
        self.assertEqual(self.client.get("/api/account").json()["state"], merged)
        for invalid in (None, [], {"scores": {}}, {"comp": []}, {"fav": ["missing"]}):
            response = other.patch(url, json={"fav": [], "base": invalid})
            self.assertEqual(response.status_code, 400)

    def test_state_saved_across_sessions_and_deleted(self):
        self.register()
        major = next(iter(accounts._units))
        university = major.split(":")[0]
        state = {
            "fav": [university],
            "history": [university],
            "comp": [university],
            "majors": [major],
            "scores": {
                "jp": "389",
                "track": "science",
                "math": 148,
                "course": "2",
                "scale": "6",
                "toefl6": 5.5,
            },
        }
        self.assertEqual(
            self.client.patch("/api/account/state", json=state).json()["state"], state
        )
        other = self.browser()
        self.assertEqual(
            other.post("/api/account/login", json=self.credentials).json()["state"],
            state,
        )
        for invalid in (
            {"majors": ["invalid"]},
            {"history": [None]},
            {"comp": ["zzzz"]},
            {"fav": [university] * 2},
            {"scores": {"jp": 401}},
            {"scores": {"track": "unknown"}},
            {"other": ["xyz"]},
        ):
            self.assertEqual(
                self.client.patch("/api/account/state", json=invalid).status_code, 400
            )
        self.client.patch("/api/account/state", json={"scores": {}})
        self.assertEqual(
            other.get("/api/account").json()["state"], state | {"scores": {}}
        )
        password = {"password": self.credentials["password"]}
        for invalid in (password, {"confirm": True}):
            self.assertEqual(
                self.client.post("/api/account/delete", json=invalid).status_code, 400
            )
        response = self.client.post(
            "/api/account/delete", json=password | {"confirm": True}
        )
        self.assertEqual(response.status_code, 200)
        self.assertIsNone(other.get("/api/account").json()["user"])
        with accounts.database() as conn:
            self.assertEqual(
                conn.execute("SELECT COUNT(*) FROM users").fetchone()[0], 0
            )
            self.assertEqual(
                conn.execute("SELECT COUNT(*) FROM sessions").fetchone()[0], 0
            )

    def test_recent_visits_merge_and_stale_tabs_cannot_restore_cleared_history(self):
        self.register().raise_for_status()
        a, b, c, d, *rest = sorted(accounts._schools)

        def visit(original, latest):
            data = {"history": latest, "base": {"history": original}}
            result = self.client.patch("/api/account/state", json=data)
            result.raise_for_status()
            return result.json()["state"]["history"]

        self.assertEqual(visit([], [a]), [a])
        self.assertEqual(visit([], [b]), [b, a])
        self.assertEqual(visit([a], [c, a]), [c, b, a])
        self.assertEqual(visit([b, a], [a, b]), [a, c, b])
        self.assertEqual(visit([a, c, b], []), [])
        self.assertEqual(visit([b, a], [d, b, a]), [d])
        self.assertEqual(visit([b, a], [d, b, a]), [d])
        old = rest[:100]
        self.assertEqual(visit([d], old), old)
        self.assertEqual(visit(old, [b] + old[:99]), [b] + old[:99])
        self.assertEqual(visit(old, [a] + old[:99]), [a, b] + old[:98])

    def test_reject_cross_origin_stale_account_and_oversize(self):
        for header in (
            {"Origin": "https://evil.example.org"},
            {"X-J-Unirank": ""},
            {"Sec-Fetch-Site": "cross-site"},
        ):
            self.assertEqual(
                self.client.post(
                    "/api/account/login", json=self.credentials, headers=header
                ).status_code,
                403,
            )
        self.assertEqual(
            self.client.post(
                "/api/account/login", json={"username": "x" * 99000}
            ).status_code,
            413,
        )
        self.assertEqual(
            self.client.patch("/api/account/state", json={}).status_code, 401
        )
        self.register()
        self.client.headers["X-J-User"] = "0"
        self.assertEqual(
            self.client.patch("/api/account/state", json={}).status_code, 409
        )
        self.assertEqual(self.client.post("/api/account/logout").status_code, 409)
        self.assertEqual(
            self.client.post("/api/account/delete", json={"confirm": True}).status_code,
            409,
        )

    def test_admin_and_rate_limit(self):
        self.assertEqual(self.client.get("/api/account/admin").status_code, 401)
        uid = self.register().json()["user"]["id"]
        self.assertEqual(self.client.get("/api/account/admin").status_code, 403)
        with patch.dict(os.environ, JU_ADMIN_IDS=str(uid)):
            response = self.client.get("/api/account/admin")
            self.assertIn("no-store", response.headers["Cache-Control"])
            data = response.json()
            self.assertEqual(data["members"], 1)
            self.assertEqual(data["activeSessions"], 1)
            self.assertEqual(len(data["activity"]), 7)
            self.assertEqual(data["activity"][-1]["members"], 1)
            self.assertNotIn("email", response.text)
        for _ in range(11):
            self.register(username="")
        self.assertEqual(self.register(username="").status_code, 429)

    def test_social_logins_are_opt_in_bound_to_browser_and_one_time(self):
        path = "/api/account/oauth/google"
        self.assertEqual(self.client.get(path).status_code, 404)
        with patch.dict(
            os.environ,
            JU_PUBLIC_URL="https://example.org",
            JU_GOOGLE_CLIENT_ID="cid",
            JU_GOOGLE_CLIENT_SECRET="some-private-secret",
        ):
            self.assertEqual(
                self.client.get("/api/account").json()["providers"], ["google"]
            )
            self.assertEqual(
                self.client.get("/api/account/oauth/kakao").status_code, 404
            )
            target = self.client.get(path).headers["location"]
            self.assertNotIn("some-private-secret", target)
            params = parse_qs(urlsplit(target).query)
            self.assertEqual(
                params["redirect_uri"], ["https://example.org" + path + "/callback"]
            )
            callback = path + "/callback?code=abc&state=" + params["state"][0]
            old_cookie = self.client.cookies["__Host-ju_oauth"]
            with patch.object(
                accounts,
                "_provider_json",
                side_effect=[
                    {"access_token": "access"},
                    {"sub": "my-id", "name": "Profile"},
                ],
            ) as provider:
                self.assertIn(
                    "error=oauth", self.browser().get(callback).headers["location"]
                )
                self.assertIn(
                    "error=oauth",
                    self.client.get(callback + "wrong").headers["location"],
                )
                provider.assert_not_called()
                self.assertEqual(
                    self.client.get(callback).headers["location"], "/#tab=mypage"
                )
                self.assertEqual(
                    self.client.get("/api/account").json()["user"]["provider"], "google"
                )
                self.client.cookies.set("__Host-ju_oauth", old_cookie)
                self.assertIn(
                    "error=oauth", self.client.get(callback).headers["location"]
                )
                self.assertEqual(provider.call_count, 2)
