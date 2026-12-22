"""Catalog, shared storage and guardrails on the production ASGI app."""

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
                    self.assertEqual(client.get("/api/" + path).status_code, 503)
                self.assertFalse(self.path.exists())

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
