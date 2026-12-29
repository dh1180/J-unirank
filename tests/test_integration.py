"""Catalog, shared storage and guardrails on the production ASGI app."""

import asyncio
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch

from fastapi.testclient import TestClient

import app


class Integration(TestCase):
    def setUp(self):
        folder = Path(self.enterContext(TemporaryDirectory()))
        self.mount = folder / "state"
        self.path = self.mount / "community" / "community.sqlite3"
        self.path.parent.mkdir(parents=True)
        self.env = self.enterContext(
            patch.dict(
                os.environ,
                {
                    "RAILWAY_ENVIRONMENT_ID": "test",
                    "DB_PATH": str(folder / "catalog"),
                    "JU_DB_PATH": str(self.path),
                    "RAILWAY_VOLUME_MOUNT_PATH": str(self.mount),
                },
            )
        )

    def test_no_ephemeral_community(self):
        for mount in ("", self.mount / "other"):
            os.environ["RAILWAY_VOLUME_MOUNT_PATH"] = str(mount)
            with TestClient(app.app) as client:
                self.assertFalse(client.get("/api/health").json()["community"])
                for path in ("account", "vs/ranking", "advisor"):
                    response = client.get("/api/" + path)
                    self.assertEqual(response.status_code, 503)
                    self.assertEqual(response.json()["detail"], "storage_unavailable")
                    self.assertEqual(response.headers["cache-control"], "no-store")
                self.assertFalse(self.path.exists())

    def test_cancelled_logo_transfer_does_not_raise_or_return_500(self):
        # The browser may navigate away before the server opens the SVG.
        async def receive():
            return {"type": "http.disconnect"}

        async def send(message):
            if message["type"] == "http.response.start":
                self.assertEqual(message["status"], 200)

        scope = {
            "type": "http",
            "asgi": {"version": "3.0", "spec_version": "2.3"},
            "method": "GET",
            "path": "/mark.svg",
            "query_string": b"",
            "headers": [(b"accept-encoding", b"gzip")],
        }
        asyncio.run(app.app(scope, receive, send))

    def test_restart_preserves_user_and_votes(self):
        headers = {"X-J-Unirank": "1"}
        login = {"username": "browser-test", "password": "example-password"}
        with TestClient(app.app, headers=headers) as client:
            self.assertTrue(client.get("/api/health").json()["community"])
            user = client.post(
                "/api/account/register",
                json={**login, "passwordConfirm": login["password"]},
            ).json()["user"]
            client.headers["X-J-User"] = str(user["id"])
            pair = client.get("/api/vs/next").json()
            winner = pair["pair"][0]
            res = client.post(
                "/api/vs/vote",
                json={"challenge": pair["challenge"], "selected": winner},
            )
            self.assertEqual(res.status_code, 200, res.text)
            client.patch(
                "/api/account/state", json={"fav": [winner]}
            ).raise_for_status()
        self.assertTrue(self.path.is_file())
        with TestClient(app.app, headers=headers) as client:
            other = client.post("/api/account/login", json=login).json()
            self.assertEqual(other["state"]["fav"], [winner])
            board = client.get("/api/vs/ranking").json()["ranking"]
            self.assertEqual(next(x["wins"] for x in board if x["id"] == winner), 1)

    def test_verified_profiles(self):
        _, rows = app.prepare()
        profiles = [r["profile"] for r in rows if r["profile"]]
        self.assertEqual(len(profiles), 755)
        self.assertEqual(len({x["code"] for x in profiles}), 755)
        self.assertEqual(sum(bool(x["capacity"]) for x in profiles), 749)
        self.assertEqual(sum(bool(x["campuses"]) for x in profiles), 401)
        self.assertEqual(rows[0]["profile"]["capacity"], 3063)
        self.assertEqual(rows[0]["ja"], "東京大学")
        self.assertTrue(
            all(x["source"].startswith("https://www.mext.go.jp/") for x in profiles)
        )

    def test_cache_negotiation_and_entries(self):
        import json

        with TestClient(app.app) as client:
            tags = set()
            for key in ("catalog", "methods", "results", "special"):
                url = "/api/" + key
                zipped = client.get(url, headers={"Accept-Encoding": "gzip"})
                self.assertEqual(zipped.headers["content-encoding"], "gzip")
                self.assertEqual(zipped.headers["vary"], "Accept-Encoding")
                self.assertEqual(zipped.headers["cache-control"], "public, no-cache")
                tag = zipped.headers["etag"]
                tags.add(tag)
                for encoding in ("identity", "br, gzip;q=0, *;q=1"):
                    raw = client.get(url, headers={"Accept-Encoding": encoding})
                    self.assertNotIn("Content-Encoding", raw.headers)
                    self.assertEqual(zipped.content, raw.content)
                    self.assertEqual(raw.headers["etag"], tag)
                for header in (tag, '"other", ' + tag.removeprefix("W/"), "*"):
                    response = client.get(url, headers={"If-None-Match": header})
                    self.assertEqual(response.status_code, 304)
                    self.assertFalse(response.content)
                    self.assertEqual(response.headers["etag"], tag)
                    self.assertEqual(response.headers["vary"], "Accept-Encoding")
                fresh = client.get(url, headers={"If-None-Match": '"stale"'})
                self.assertEqual(fresh.status_code, 200)
                self.assertEqual(fresh.content, zipped.content)
            self.assertEqual(len(tags), 4)
            for path in ("account", "vs/ranking"):
                response = client.get("/api/" + path)
                self.assertEqual(response.headers["cache-control"], "private, no-store")
                self.assertNotIn("ETag", response.headers)
            denied = client.get("/api/account/admin")
            self.assertEqual(denied.status_code, 401)
            self.assertEqual(denied.headers["cache-control"], "private, no-store")

            # Validate every school and archived table against its complete source.
            entries = {k: json.loads(v) for k, v in app.app.state.entries.items()}
            coverage = client.get("/api/coverage").json()
            self.assertEqual(coverage.keys(), app.app.state.schools.keys())
            for key in ("methods", "results", "special"):
                full = client.get("/api/" + key).json()
                self.assertEqual(
                    full["schools"].keys(), {k for k, v in entries.items() if key in v}
                )
                for uid, table in full["schools"].items():
                    self.assertEqual(entries[uid][key]["table"], table, uid)
                    if uid in coverage:
                        self.assertEqual(coverage[uid][key], len(table[1]), uid)
                    else:
                        self.assertEqual(entries[uid]["archive"], full["archive"][uid])
                    for code, label in entries[uid][key]["faculties"].items():
                        self.assertEqual(label, full["faculties"][code])
