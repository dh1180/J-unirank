import os
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

import accounts
import votes
from ranking import prepare


class VoteTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.schools = prepare()[1]
        cls.kinds = {u["id"]: u["type"] for u in cls.schools}
        cls.app = FastAPI()
        cls.app.include_router(votes.router)
        cls.app.include_router(accounts.router)

    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        db = patch.dict(os.environ, JU_DB_PATH=os.path.join(folder.name, "votes.db"))
        db.start()
        self.addCleanup(db.stop)
        votes.initialize(self.schools)
        self.client = self.new_client()

    def new_client(self):
        client = TestClient(self.app, headers={"X-J-Unirank": "1"})
        self.addCleanup(client.close)
        return client

    def draw(self, kind="all"):
        response = self.client.get("/api/vs/next", params={"kind": kind})
        self.assertEqual(response.status_code, 200, response.text)
        data = response.json()
        a, b = data["pair"]
        self.assertNotEqual(a, b)
        if kind != "all":
            self.assertEqual(self.kinds[a], votes.KINDS[kind])
            self.assertEqual(self.kinds[b], votes.KINDS[kind])
        return {"challenge": data["challenge"], "selected": a}

    def test_glicko_reference_example(self):
        # Published Glicko-2 worked example (M. Glickman, steps 2-8).
        score, rd, sigma = votes.glicko(
            (1500, 200, 0.06), [(1400, 30, 1), (1550, 100, 0), (1700, 300, 0)]
        )
        self.assertAlmostEqual(score, 1464.06, delta=0.02)
        self.assertAlmostEqual(rd, 151.52, delta=0.01)
        self.assertAlmostEqual(sigma, 0.059996, delta=0.000001)

    def test_challenge_binding_skip_expiry_and_origin(self):
        first = self.draw("national")
        url = "/api/vs/vote"
        self.assertEqual(self.new_client().post(url, json=first).status_code, 409)
        other = dict(first, selected="not-a-school")
        self.assertEqual(self.client.post(url, json=other).status_code, 400)
        headers = {"Origin": "https://invalid.example"}
        self.assertEqual(
            self.client.post(url, json=first, headers=headers).status_code, 403
        )
        skipped = self.client.post(url, json=dict(first, selected=None))
        self.assertEqual(skipped.json(), {"voteCount": 0})
        self.assertEqual(self.client.post(url, json=first).status_code, 409)
        expired = self.draw("public")
        with accounts.database() as db:
            db.execute("UPDATE vote_challenges SET expires=0")
        self.assertEqual(self.client.post(url, json=expired).status_code, 409)
        self.assertEqual(self.client.get("/api/vs/results").json()["recent"], [])

    def test_concurrent_replay_changes_both_ratings_exactly_once(self):
        choice = self.draw("private")
        with ThreadPoolExecutor(2) as pool:
            responses = list(
                pool.map(
                    lambda _: self.client.post("/api/vs/vote", json=choice), range(2)
                )
            )
        self.assertEqual(sorted(r.status_code for r in responses), [200, 409])
        receipt = next(r.json() for r in responses if r.status_code == 200)
        self.assertEqual(receipt["voteCount"], 1)
        self.assertGreater(receipt["delta"], 0)
        # Re-initializing the catalog must not reset votes.
        votes.initialize(self.schools)
        rows = self.client.get("/api/vs/ranking").json()["ranking"]
        self.assertEqual(sum(r["wins"] for r in rows), 1)
        self.assertEqual(sum(r["losses"] for r in rows), 1)
        self.assertEqual(next(r for r in rows if r["wins"])["id"], choice["selected"])

    def create_snapshot(self):
        self.assertEqual(self.client.get("/api/vs/next").json()["voteCount"], 0)
        self.assertEqual(self.client.post("/api/vs/result").status_code, 409)
        for i in range(5):
            data = self.client.post("/api/vs/vote", json=self.draw()).json()
            self.assertEqual(data["voteCount"], i + 1)
        token = self.client.post("/api/vs/result").json()["id"]
        self.assertEqual(self.client.post("/api/vs/result").json()["id"], token)
        link = "/api/vs/results/" + token
        history = self.client.get("/api/vs/results").json()
        self.assertEqual(len(history["recent"]), 5)
        public = self.new_client().get(link).json()
        self.assertEqual(set(public), {"id", "voteCount", "created_at", "top10"})
        self.assertEqual(history["results"], [public])
        self.assertEqual(public["voteCount"], 5)
        self.assertEqual(sum(r["wins"] for r in public["top10"]), 5)
        self.client.post("/api/vs/vote", json=self.draw())
        self.assertEqual(public, self.client.get(link).json())
        return link

    def test_guest_snapshot_expires(self):
        link = self.create_snapshot()
        with accounts.database() as db:
            db.execute("UPDATE vote_results SET expires=0")
            db.execute("UPDATE vote_profiles SET expires=0")
        self.assertEqual(self.client.get(link).status_code, 404)
        self.assertEqual(
            self.client.get("/api/vs/results").json(), {"results": [], "recent": []}
        )

    def test_account_change_and_invalid_votes_do_not_consume_pair(self):
        pending = self.draw()
        endpoint = "/api/vs/vote"
        wrong = self.client.post(endpoint, json=pending, headers={"X-J-User": "42"})
        self.assertEqual(wrong.status_code, 409)
        self.assertEqual(
            self.client.post(endpoint, json={"challenge": "x"}).status_code, 422
        )
        self.assertEqual(
            self.client.post(endpoint, json={"huge": "a" * 100000}).status_code, 413
        )
        self.assertEqual(
            self.client.post(endpoint, json=pending).json()["voteCount"], 1
        )

    def test_password_change_invalidates_another_devices_pending_vote(self):
        credentials = {"username": "voter", "password": "example-password"}
        registration = credentials | {"passwordConfirm": credentials["password"]}
        member = self.client.post("/api/account/register", json=registration).json()
        user = str(member["user"]["id"])
        self.client.headers["X-J-User"] = user
        pending = self.draw()
        other = self.new_client()
        other.post("/api/account/login", json=credentials).raise_for_status()
        other.headers["X-J-User"] = user
        change = {
            "currentPassword": credentials["password"],
            "password": "updated-password",
            "passwordConfirm": "updated-password",
        }
        other.post("/api/account/password", json=change).raise_for_status()
        for response in (
            self.client.post("/api/vs/vote", json=pending),
            self.client.get("/api/vs/results"),
            self.client.get("/api/vs/next"),
            self.client.post("/api/vs/result"),
        ):
            self.assertEqual(response.status_code, 409)
            self.assertEqual(response.json()["detail"], "account_changed")
        self.assertEqual(other.get("/api/vs/results").json()["history"]["total"], 0)
        self.assertEqual(other.get("/api/vs/next").json()["voteCount"], 0)

    def test_member_profile_cascade_leaves_only_aggregate_scores(self):
        registration = {
            "username": "match-user",
            "password": "test-vote-user-123",
            "passwordConfirm": "test-vote-user-123",
        }
        response = self.client.post("/api/account/register", json=registration)
        self.assertEqual(response.status_code, 200)
        link = self.create_snapshot()
        with accounts.database() as db:
            db.execute("DELETE FROM users")
            for table in [
                "vote_profiles",
                "vote_challenges",
                "vote_recent",
                "vote_results",
                "vote_totals",
            ]:
                self.assertEqual(
                    db.execute(f"SELECT count(*) FROM {table}").fetchone()[0], 0
                )
            self.assertEqual(
                db.execute("SELECT sum(wins) FROM vote_ratings").fetchone()[0], 6
            )
        self.assertEqual(self.client.get(link).status_code, 404)

    def test_member_skip_history_is_private_paginated_and_unrated(self):
        password = "example-password"

        def register(client, name):
            result = client.post(
                "/api/account/register",
                json={
                    "username": name,
                    "password": password,
                    "passwordConfirm": password,
                },
            )
            self.assertEqual(result.status_code, 200)

        register(self.client, "skip-history")
        path = "/api/vs/results"
        other = self.new_client()
        register(other, "other-history")
        original = self.client.get("/api/vs/ranking").json()
        for _ in range(votes.HISTORY_SIZE):
            body = dict(self.draw(), selected=None)
            self.assertEqual(
                self.client.post("/api/vs/vote", json=body).json(), {"voteCount": 0}
            )
        self.assertEqual(self.client.post("/api/vs/vote", json=body).status_code, 409)
        self.assertEqual(self.client.post("/api/vs/result").status_code, 409)
        self.assertEqual(self.client.get("/api/vs/ranking").json(), original)
        self.assertEqual(self.client.get(path).json()["recent"], [])
        self.assertEqual(other.get(path).json()["history"]["total"], 0)
        self.assertEqual(
            self.client.get(path, headers={"X-J-User": "0"}).status_code, 409
        )
        self.assertEqual(self.client.get(path + "?page=-1").status_code, 422)

        pair = self.client.get("/api/vs/next").json()
        winner = pair["pair"][1]
        result = self.client.post(
            "/api/vs/vote", json={"challenge": pair["challenge"], "selected": winner}
        )
        self.assertEqual(result.json()["voteCount"], 1)
        votes.initialize(self.schools)
        first = self.client.get(path)
        self.assertIn("private", first.headers["Cache-Control"])
        page = first.json()["history"]
        self.assertEqual(page["total"], votes.HISTORY_SIZE + 1)
        self.assertEqual(page["skipped"], votes.HISTORY_SIZE)
        self.assertTrue(page["hasNext"])
        self.assertEqual(len(page["items"]), votes.HISTORY_SIZE)
        entry = page["items"][0]
        self.assertEqual([entry["a"], entry["b"]], pair["pair"])
        self.assertEqual(entry["selected"], winner)
        self.assertEqual(set(entry), {"a", "b", "selected", "created_at"})
        final = self.client.get(path + "?page=1").json()["history"]
        self.assertEqual(len(final["items"]), 1)
        self.assertIsNone(final["items"][0]["selected"])
        self.assertFalse(final["hasNext"])

        deletion = self.client.post(
            "/api/account/delete",
            json={"confirm": True, "password": password},
            headers={
                "X-J-User": str(self.client.get("/api/account").json()["user"]["id"])
            },
        )
        self.assertEqual(deletion.status_code, 200)
        with accounts.database() as db:
            self.assertEqual(
                db.execute("SELECT COUNT(*) FROM vote_history").fetchone()[0], 0
            )

    def test_history_import_preserves_legacy_member_choices_only(self):
        self.client.post("/api/vs/vote", json=self.draw())
        password = "example-password"
        self.client.post(
            "/api/account/register",
            json={
                "username": "legacy-voter",
                "password": password,
                "passwordConfirm": password,
            },
        )
        body = self.draw()
        self.client.post("/api/vs/vote", json=body)
        with accounts.database() as db:
            db.execute("DROP TABLE vote_history")
        for _ in range(2):
            votes.initialize(self.schools)
        data = self.client.get("/api/vs/results").json()["history"]
        self.assertEqual(data["total"], 1)
        self.assertEqual(len(data["items"]), 1)
        self.assertEqual(data["items"][0]["selected"], body["selected"])
        with accounts.database() as db:
            self.assertEqual(
                db.execute("SELECT COUNT(*) FROM vote_history").fetchone()[0], 1
            )
