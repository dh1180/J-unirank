"""No network calls. Inspect the exact request built for the generation endpoint."""

import json
import os
import tempfile
import unittest
from collections import OrderedDict
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

import accounts
import advisor


class AdvisorTests(unittest.TestCase):
    def setUp(self):
        self.app = FastAPI()
        self.app.include_router(advisor.router)
        self.app.include_router(accounts.router)
        self.app.state.schools = {
            "a": {
                "ja": "大学",
                "rank": 6,
                "avg": 56.7,
                "groups": [{"ja": "大学群"}],
                "units": [{"majorJa": "情報工", "score": 61.2}, {"majorJa": "心理"}],
                "cuts": [{"year": 2027, "kind": "exam", "summaryJa": "面接"}],
                "metadata": "internal",
            }
        }
        directory = self.enterContext(tempfile.TemporaryDirectory())
        self.enterContext(
            patch.dict(
                os.environ,
                {
                    "JU_DB_PATH": os.path.join(directory, "accounts.sqlite"),
                    "JU_AI_API_KEY": "test-key",
                    "JU_AI_MODEL": "test-model",
                },
            )
        )
        self.enterContext(patch.object(accounts, "_limits", OrderedDict()))
        self.https = self.enterContext(patch.object(advisor, "HTTPSConnection"))
        self.conn = self.https.return_value
        self.res = self.conn.getresponse.return_value
        self.res.status = 200
        self.res.read.return_value = json.dumps(
            {
                "status": "completed",
                "output": [
                    {"type": "reasoning"},
                    {
                        "type": "message",
                        "role": "assistant",
                        "content": [
                            {"type": "output_text", "text": "면접이 있어요. [1]"}
                        ],
                    },
                ],
            }
        ).encode()
        self.client = self.enterContext(
            TestClient(
                self.app,
                base_url="https://example.org",
                headers={"Origin": "https://example.org", "X-J-Unirank": "1"},
            )
        )
        self.query = {
            "question": "본고사 알려줘",
            "sources": [{"school": "a", "unit": 0, "cut": 0}],
        }

    def member(self):
        credentials = {
            "username": "quiet_member",
            "password": "Local-password",
            "passwordConfirm": "Local-password",
            "email": "private@example.com",
        }
        account = self.client.post("/api/account/register", json=credentials).json()
        self.client.headers["X-J-User"] = str(account["user"]["id"])

    def post(self, **changes):
        return self.client.post("/api/advisor", json=self.query | changes)

    def test_requires_config_and_same_site_member(self):
        with patch.dict(os.environ, {"JU_AI_MODEL": " "}):
            self.assertFalse(advisor.configured())
            self.assertEqual(self.post().status_code, 503)
        with patch.dict(os.environ, {"JU_AI_API_KEY": ""}):
            self.assertEqual(self.post().status_code, 503)
        self.assertTrue(advisor.configured())
        self.assertEqual(self.post().status_code, 401)
        self.member()
        self.client.headers["Origin"] = "https://other.example.org"
        self.assertEqual(self.post().status_code, 403)
        self.https.assert_not_called()

    def test_public_excerpts_only(self):
        self.member()
        self.client.patch(
            "/api/account/state", json={"scores": {"jp": "373"}}
        ).raise_for_status()
        reply = self.post()
        self.assertEqual(reply.json(), {"answer": "면접이 있어요. [1]"})
        self.assertIn("no-store", reply.headers["cache-control"])
        self.https.assert_called_once_with("api.openai.com", timeout=8)
        method, path, raw, headers = self.conn.request.call_args.args
        self.assertEqual((method, path), ("POST", "/v1/responses"))
        self.assertEqual(headers["Authorization"], "Bearer test-key")
        body = json.loads(raw)
        self.assertIs(body["store"], False)
        self.assertEqual(body["model"], "test-model")
        prompt = json.loads(body["input"])
        self.assertEqual(prompt["question"], self.query["question"])
        record = prompt["records"][0]
        self.assertEqual(record["unit"], {"majorJa": "情報工", "score": 61.2})
        self.assertEqual(record["cut"]["summaryJa"], "面接")
        self.assertEqual(record["reference"], 1)
        for value in (
            "internal",
            "心理",
            "quiet_member",
            "373",
            "private@example.com",
            "test-key",
            self.client.cookies["__Host-ju_session"],
        ):
            self.assertNotIn(value, raw.decode())
        self.conn.close.assert_called_once()

    def test_stale_account_never_sends_question(self):
        self.member()
        self.client.headers["X-J-User"] = "0"
        self.assertEqual(self.post().status_code, 409)
        self.https.assert_not_called()

    def test_generated_references_must_exist_in_selected_rows(self):
        self.member()
        output = json.loads(self.res.read.return_value)
        for text, status in (
            ("No reference", 502),
            ("Wrong source [2]", 502),
            ("Additional source [1, 2]", 502),
            ("See https://example.com [1]", 502),
            ("Valid reference [1]", 200),
        ):
            output["output"][1]["content"][0]["text"] = text
            self.res.read.return_value = json.dumps(output).encode()
            self.assertEqual(self.post().status_code, status)

    def test_caller_cannot_supply_untrusted_records(self):
        self.member()
        row = {"school": "a"}
        for sources in (
            [],
            [row] * 7,
            ["a"],
            [{"school": "b"}],
            [row | {"url": "invalid"}],
            [row | {"unit": -1}],
            [row | {"cut": 1}],
            [row | {"cut": False}],
        ):
            with self.subTest(sources=sources):
                self.assertEqual(self.post(sources=sources).status_code, 400)
        for text in ("  ", "!" * 801, None, 4):
            self.assertEqual(self.post(question=text).status_code, 400)
        self.assertEqual(self.post(history=[]).status_code, 400)
        self.https.assert_not_called()

    def test_provider_failure_is_safe_and_rate_limited(self):
        self.member()
        self.res.status = 429
        self.assertEqual(self.post().status_code, 502)
        self.res.status = 200
        self.res.read.side_effect = [
            b'{"status":"incomplete"}',
            b'{"status":"completed","output":[]}',
            b"invalid",
            TimeoutError("secret detail"),
        ]
        for _ in range(4):
            response = self.post()
            self.assertEqual(response.status_code, 502)
            self.assertNotIn("secret detail", response.text)
        self.res.read.side_effect = None
        for _ in range(3):
            self.assertEqual(self.post().status_code, 200)
        self.assertEqual(self.post().status_code, 429)
        self.assertEqual(self.https.call_count, 8)
