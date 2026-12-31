"""First-party accounts and opt-in saved data, separate from the versioned catalog."""

import json
import os
import re
import secrets
import sqlite3
import threading
import time
from collections import OrderedDict, deque
from contextlib import contextmanager
from datetime import UTC, datetime, timedelta, timezone
from hashlib import scrypt, sha256
from http.client import HTTPException as HTTPError
from http.client import HTTPSConnection
from ipaddress import ip_address
from pathlib import Path
from typing import Annotated
from urllib.parse import urlencode, urlsplit

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import RedirectResponse

from ranking import ROOT, read
from seo import public_origin

router = APIRouter(prefix="/api/account", tags=["account"])
SESSION_AGE = 14 * 86400
NO_STORE = {"Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer"}
_SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    nickname TEXT NOT NULL,
    email TEXT NOT NULL,
    provider TEXT NOT NULL,
    subject TEXT,
    password_hash TEXT,
    created_at INTEGER NOT NULL,
    state TEXT NOT NULL DEFAULT '{}',
    UNIQUE(provider, subject)
);
CREATE TABLE IF NOT EXISTS sessions (
    digest TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
CREATE TABLE IF NOT EXISTS oauth_states (
    digest TEXT PRIMARY KEY,
    expires INTEGER NOT NULL
);
"""
_init_lock = threading.Lock()
_initialized = set()


@contextmanager
def database():
    path = Path(
        os.getenv("JU_DB_PATH")
        or Path(os.getenv("DB_PATH", ROOT / ".cache" / "db")) / "community.sqlite3"
    )
    path.parent.mkdir(parents=True, exist_ok=True)
    with _init_lock:
        initialize = path not in _initialized or not path.exists()
        conn = sqlite3.connect(path, timeout=10)
        try:
            conn.row_factory = sqlite3.Row
            conn.execute("PRAGMA foreign_keys=ON")
            if initialize:
                conn.execute("PRAGMA journal_mode=WAL")
                conn.executescript(_SCHEMA)
                _initialized.add(path)
        except Exception:
            conn.close()
            raise
    try:
        with conn:
            yield conn
    finally:
        conn.close()


# Single-worker service. Do not trust client-supplied X-Forwarded-For headers.
_limits = OrderedDict()
_limit_lock = threading.Lock()


def _rate_address(request):
    # Opt in only when cloudflared is the sole way to reach the app.
    if (
        os.getenv("JU_CLOUDFLARE_TUNNEL") == "1"
        and (origin := public_origin())
        and request.headers.getlist("host") == [origin.removeprefix("https://")]
    ):
        addresses = request.headers.getlist("cf-connecting-ip")
        if len(addresses) == 1 and "%" not in addresses[0]:
            try:
                return str(ip_address(addresses[0]))
            except ValueError:
                pass
    return request.client.host if request.client else ""


def rate_limit(request, scope, limit, seconds):
    key = (scope, _rate_address(request))
    with _limit_lock:
        now = time.monotonic()
        events = _limits.setdefault(key, deque())
        _limits.move_to_end(key)
        if len(_limits) > 4096:
            _limits.popitem(last=False)
        while events and events[0] <= now - seconds:
            events.popleft()
        if len(events) >= limit:
            raise HTTPException(
                429,
                "잠시 후 다시 시도해 주세요.",
                headers={"Retry-After": str(int(events[0] + seconds - now) + 1)},
            )
        events.append(now)


def secure_cookie(request):
    # Permit HTTP only during local development.
    return request.url.scheme == "https" or request.url.hostname not in {
        "localhost",
        "127.0.0.1",
        "::1",
        "testserver",
    }


def check_origin(request: Request):
    origin = request.headers.get("origin")
    scheme = "https" if secure_cookie(request) else "http"
    if (
        request.headers.get("x-j-unirank") != "1"
        or request.headers.get("sec-fetch-site", "same-origin") != "same-origin"
        or (origin is not None and origin != f"{scheme}://{request.url.netloc}")
    ):
        raise HTTPException(403, "같은 사이트에서 다시 요청해 주세요.")


async def payload(request: Request):
    check_origin(request)
    if (
        request.headers.get("content-type", "").split(";")[0].strip().lower()
        != "application/json"
    ):
        raise HTTPException(415, "JSON으로 요청해 주세요.")
    raw = bytearray()
    async for chunk in request.stream():
        raw.extend(chunk)
        if len(raw) > 96 * 1024:
            raise HTTPException(413, "입력한 정보가 너무 깁니다.")
    try:
        data = json.loads(raw)
    except (ValueError, RecursionError):
        data = None
    if not isinstance(data, dict):
        raise HTTPException(400, "요청 내용을 확인해 주세요.")
    return data


def _cookie(request):
    return "__Host-ju_session" if secure_cookie(request) else "ju_session"


def _digest(token):
    return sha256(token.encode()).hexdigest()


def _session(request):
    return _digest(request.cookies.get(_cookie(request), ""))


def _lookup(conn, request):
    return conn.execute(
        """SELECT users.* FROM sessions JOIN users ON users.id=sessions.user_id
           WHERE digest=? AND expires>?""",
        (_session(request), time.time()),
    ).fetchone()


def get_user(request):
    if _cookie(request) in request.cookies:
        with database() as conn:
            return _lookup(conn, request)
    return None


def require_user(request):
    user = get_user(request)
    if not user:
        raise HTTPException(401, "다시 로그인해 주세요.")
    return user


def _check_user(request):
    user = require_user(request)
    if request.headers.get("x-j-user") != str(user["id"]):
        raise HTTPException(409, "계정이 변경되었습니다. 새로고침해 주세요.")
    return user


def _grant(conn, request, response, user_id):
    token = secrets.token_urlsafe(32)
    now = int(time.time())
    conn.execute(
        "DELETE FROM sessions WHERE digest=? OR expires<=?", (_session(request), now)
    )
    conn.execute(
        "INSERT INTO sessions VALUES(?,?,?)",
        (_digest(token), user_id, now + SESSION_AGE),
    )
    response.set_cookie(
        _cookie(request),
        token,
        max_age=SESSION_AGE,
        httponly=True,
        secure=secure_cookie(request),
        samesite="lax",
    )


def _admin(user):
    return str(user["id"]) in os.getenv("JU_ADMIN_IDS", "").replace(" ", "").split(",")


def _public(user):
    return {
        "username": user["username"],
        "nickname": user["nickname"],
        "provider": user["provider"],
        "createdAt": datetime.fromtimestamp(user["created_at"], UTC).isoformat(),
    }


# Persist stable names instead of catalog offsets; refresh indices on catalog changes.
_units = {
    f"{school}:{index}": (school, faculty, major)
    for school, rows in read("units.json").items()
    for index, (faculty, major, *_) in enumerate(rows)
}
_indices = {value: key for key, value in _units.items()}
_schools = {key[0] for key in _indices}
_lists = {"fav": 800, "comp": 3, "history": 100, "majors": 1000}
_scores = {
    "jp": 400,
    "writing": 50,
    "general": 200,
    "physics": 100,
    "chemistry": 100,
    "biology": 100,
    "science": 200,
    "math": 200,
    "math1": 200,
    "math2": 200,
    "toefl": 120,
    "toefl6": 6,
    "toeic": 990,
    "ielts": 9,
    "jpt": 990,
    "jlpt": 5,
    "jlptN1": 180,
    "jlptN2": 180,
}
_choices = {
    "track": ("general", "science"),
    "scale": ("120", "6"),
    "course": ("1", "2"),
}


def _score_valid(key, value):
    if type(value) not in (str, int, float) or len(str(value)) > 16:
        return False
    if key in _choices:
        return str(value) in _choices[key]
    if key not in _scores:
        return False
    if value == "":
        return True
    try:
        score = float(value)
    except ValueError:
        return False
    step = 0.5 if key in ("toefl6", "ielts") else 1
    minimum = {"jlptN1": 100, "jlptN2": 90, "jlpt": 1, "toefl6": 1}.get(key, 0)
    return minimum <= score <= _scores[key] and score % step == 0


def _patch(data):
    for field, values in data.items():
        if field == "scores":
            if not isinstance(values, dict) or not all(
                _score_valid(k, v) for k, v in values.items()
            ):
                raise HTTPException(400, "저장할 점수를 확인해 주세요.")
        elif (
            field not in _lists
            or not isinstance(values, list)
            or len(values) > _lists[field]
            or not all(
                isinstance(v, str) and v in (_units if field == "majors" else _schools)
                for v in values
            )
            or len(set(values)) != len(values)
        ):
            raise HTTPException(400, "저장할 대학과 학과 목록을 확인해 주세요.")
    return data


def _bookmarks(state, key):
    if key == "majors":
        return [
            _indices[tuple(v)]
            for v in state.get("majors", [])
            if tuple(v) in _indices
        ]
    return [s for s in state.get(key, []) if s in _schools]


def _merge_lists(state, changes, base):
    """Apply only this device's changes to the current lists."""
    for key, original in base.items():
        if key == "history":
            # A visit moves one school to the front. The untouched suffix
            # stays in its old relative order, even at the 100-school limit.
            # Replaying that suffix would restore a different tab's deletions.
            if not changes[key]:  # Explicitly clear all recent visits.
                continue
            positions = {school: i for i, school in enumerate(original)}
            start, limit = len(changes[key]), len(original)
            for school in reversed(changes[key]):
                index = positions.get(school, limit)
                if index >= limit:
                    break
                start -= 1
                limit = index
            recent = changes[key][:start] + _bookmarks(state, key)
            changes[key] = list(dict.fromkeys(recent))[: _lists[key]]
            continue
        previous = set(original)
        removed = previous.difference(changes[key])
        existing = [v for v in _bookmarks(state, key) if v not in removed]
        added = [v for v in changes[key] if v not in previous]
        merged = list(dict.fromkeys(existing + added))
        if len(merged) > _lists[key]:
            raise HTTPException(400, "저장 가능한 관심 목록 수를 초과했습니다.")
        changes[key] = merged
    if "majors" in changes:
        changes["majors"] = [_units[k] for k in changes["majors"]]


def _result(request, response, user=None):
    response.headers.update(NO_STORE)
    state = json.loads(user["state"]) if user else {}
    return {
        "user": {
            **_public(user),
            "id": user["id"],
            "email": user["email"],
            "admin": _admin(user),
        }
        if user
        else None,
        "state": {
            **{k: _bookmarks(state, k) for k in _lists},
            "scores": state.get("scores", {}),
        },
        "providers": [p for p in _providers if _oauth_config(request, p)],
    }


@router.get("")
def account(request: Request, response: Response):
    return _result(request, response, get_user(request))


_hash_slots = threading.BoundedSemaphore(2)


def _password(password, salt=None):
    salt = salt or secrets.token_hex(16)
    with _hash_slots:
        key = scrypt(
            password.encode(),
            salt=bytes.fromhex(salt),
            n=2**15,
            r=8,
            p=3,
            maxmem=64 * 1024**2,
        )
    return salt + ":" + key.hex()


def _matches(password, stored):
    actual = _password(password, stored.split(":")[0] if stored else None)
    return bool(stored) and secrets.compare_digest(stored, actual)


def _text(data, key):
    value = data.get(key)
    if not isinstance(value, str) or re.search(r"[\x00-\x1f\ud800-\udfff]", value):
        return ""
    return value


def _new_password(data, username):
    password = _text(data, "password")
    if not 8 <= len(password) <= 256 or password.casefold() == username.casefold():
        raise HTTPException(400, "비밀번호는 아이디와 다른 8~256자를 입력해 주세요.")
    if password != data.get("passwordConfirm"):
        raise HTTPException(400, "비밀번호가 서로 다릅니다.")
    return password


def _add_user(
    conn, username, nickname, email, provider, subject=None, password_hash=None
):
    # Nonsequential, JS-safe IDs avoid reassigning admin access after a DB reset.
    uid = secrets.randbits(52) + 1
    conn.execute(
        """INSERT INTO users(id,username,nickname,email,provider,subject,password_hash,created_at)
           VALUES(?,?,?,?,?,?,?,?)""",
        (
            uid,
            username,
            nickname,
            email,
            provider,
            subject,
            password_hash,
            int(time.time()),
        ),
    )
    return uid


@router.post("/register")
def register(
    request: Request, response: Response, data: Annotated[dict, Depends(payload)]
):
    rate_limit(request, "register", 12, 600)
    username = _text(data, "username").strip()
    email = _text(data, "email").strip()
    if not re.fullmatch(r"[a-zA-Z0-9가-힣ぁ-ゖァ-ヺー一-鿿々._-]{2,40}", username):
        raise HTTPException(
            400,
            "아이디는 영문, 한글, 일본어, 숫자, 점, 밑줄, 붙임표로 2~40자를 입력해 주세요.",
        )
    if email and (
        len(email) > 254 or not re.fullmatch(r"[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+", email)
    ):
        raise HTTPException(400, "이메일 형식을 확인해 주세요.")
    hashed = _password(_new_password(data, username))
    with database() as conn:
        try:
            uid = _add_user(
                conn, username, username, email, "local", password_hash=hashed
            )
        except sqlite3.IntegrityError:
            raise HTTPException(409, "이미 사용 중인 아이디입니다.") from None
        _grant(conn, request, response, uid)
        return _result(
            request,
            response,
            conn.execute("SELECT * FROM users WHERE id=?", (uid,)).fetchone(),
        )


@router.post("/login")
def login(
    request: Request, response: Response, data: Annotated[dict, Depends(payload)]
):
    rate_limit(request, "login", 20, 300)
    username = _text(data, "username").strip()
    password = _text(data, "password")
    with database() as conn:
        user = conn.execute(
            "SELECT * FROM users WHERE username=? AND provider='local'", (username,)
        ).fetchone()
        stored = user["password_hash"] if user else None
        if not _matches(password[:257], stored):
            raise HTTPException(401, "아이디와 비밀번호를 확인해 주세요.")
        # Hash outside the write lock, then recheck for an intervening password
        # change or account deletion before creating a session.
        conn.execute("BEGIN IMMEDIATE")
        user = conn.execute(
            "SELECT * FROM users WHERE id=? AND password_hash=?", (user["id"], stored)
        ).fetchone()
        if not user:
            raise HTTPException(401, "아이디와 비밀번호를 확인해 주세요.")
        _grant(conn, request, response, user["id"])
        return _result(request, response, user)


@router.post("/password")
def change_password(
    request: Request, response: Response, data: Annotated[dict, Depends(payload)]
):
    user = _check_user(request)
    if user["provider"] != "local":
        raise HTTPException(403, "소셜 계정은 로그인 제공자에서 비밀번호를 변경해 주세요.")
    rate_limit(request, "password", 10, 300)
    password = _new_password(data, user["username"])
    old = _text(data, "currentPassword")
    if not _matches(old[:257], user["password_hash"]):
        raise HTTPException(400, "현재 비밀번호를 확인해 주세요.")
    if old == password:
        raise HTTPException(400, "현재 비밀번호와 다른 비밀번호를 입력해 주세요.")
    hashed = _password(password)
    with database() as conn:
        conn.execute("BEGIN IMMEDIATE")
        current = _lookup(conn, request)
        if not current or current["password_hash"] != user["password_hash"]:
            raise HTTPException(401, "다시 로그인해 주세요.")
        uid = user["id"]
        conn.execute("UPDATE users SET password_hash=? WHERE id=?", (hashed, uid))
        conn.execute("DELETE FROM sessions WHERE user_id=?", (uid,))
        _grant(conn, request, response, uid)
        return _result(request, response, current)


@router.post("/logout", dependencies=[Depends(check_origin)])
def logout(request: Request, response: Response):
    _check_user(request)
    with database() as conn:
        conn.execute("DELETE FROM sessions WHERE digest=?", (_session(request),))
    response.delete_cookie(
        _cookie(request), secure=secure_cookie(request), httponly=True
    )
    return _result(request, response)


@router.post("/delete")
def delete(
    request: Request, response: Response, data: Annotated[dict, Depends(payload)]
):
    user = _check_user(request)
    rate_limit(request, "delete", 10, 300)
    if data.get("confirm") is not True or (
        user["provider"] == "local"
        and not _matches(_text(data, "password")[:257], user["password_hash"])
    ):
        raise HTTPException(400, "회원 탈퇴 확인과 비밀번호를 확인해 주세요.")
    with database() as conn:
        conn.execute("BEGIN IMMEDIATE")
        if not _lookup(conn, request):
            raise HTTPException(401, "다시 로그인해 주세요.")
        conn.execute("DELETE FROM users WHERE id=?", (user["id"],))
    response.delete_cookie(
        _cookie(request), secure=secure_cookie(request), httponly=True
    )
    return _result(request, response)


@router.patch("")
def edit_account(
    request: Request, response: Response, data: Annotated[dict, Depends(payload)]
):
    user = _check_user(request)
    nickname = _text(data, "nickname").strip()
    if not 1 <= len(nickname) <= 40:
        raise HTTPException(400, "닉네임은 1~40자를 입력해 주세요.")
    with database() as conn:
        conn.execute("BEGIN IMMEDIATE")
        if not _lookup(conn, request):
            raise HTTPException(401, "다시 로그인해 주세요.")
        conn.execute("UPDATE users SET nickname=? WHERE id=?", (nickname, user["id"]))
        return _result(request, response, _lookup(conn, request))


@router.patch("/state")
def edit_state(
    request: Request, response: Response, data: Annotated[dict, Depends(payload)]
):
    user = _check_user(request)
    rate_limit(request, "save", 180, 60)
    base = data.pop("base", {})
    if (
        not isinstance(base, dict)
        or not base.keys() <= {"fav", "majors", "history"} & data.keys()
    ):
        raise HTTPException(400, "저장할 대학과 학과 목록을 확인해 주세요.")
    _patch(base)
    changes = _patch(data)
    with database() as conn:
        conn.execute("BEGIN IMMEDIATE")
        current = _lookup(conn, request)
        if not current or current["id"] != user["id"]:
            raise HTTPException(401, "다시 로그인해 주세요.")
        state = json.loads(current["state"])
        _merge_lists(state, changes, base)
        state.update(changes)
        conn.execute(
            "UPDATE users SET state=? WHERE id=?", (json.dumps(state), user["id"])
        )
        return _result(request, response, _lookup(conn, request))


@router.get("/admin")
def admin(request: Request, response: Response):
    if not _admin(require_user(request)):
        raise HTTPException(403, "관리자만 확인할 수 있습니다.")
    response.headers.update(NO_STORE)
    today = datetime.now(timezone(timedelta(hours=9))).date()
    with database() as conn:

        def count(sql, params=()):
            return conn.execute(sql, params).fetchone()[0] or 0

        days = dict(
            conn.execute(
                """SELECT date(created_at,'unixepoch','+9 hours'),count(*) FROM users
               WHERE created_at>=? GROUP BY 1""",
                (time.time() - 7 * 86400,),
            )
        )
        return {
            "members": count("SELECT count(*) FROM users"),
            "socialMembers": count(
                "SELECT count(*) FROM users WHERE provider!='local'"
            ),
            "activeSessions": count(
                "SELECT count(*) FROM sessions WHERE expires>?", (time.time(),)
            ),
            "favorites": count(
                "SELECT sum(json_array_length(state,'$.fav')) FROM users"
            ),
            "majors": count(
                "SELECT sum(json_array_length(state,'$.majors')) FROM users"
            ),
            "votes": count("SELECT sum(wins) FROM vote_ratings")
            if count("SELECT count(*) FROM sqlite_master WHERE name='vote_ratings'")
            else 0,
            "recentMembers": [
                _public(u)
                for u in conn.execute(
                    "SELECT * FROM users ORDER BY created_at DESC, id DESC LIMIT 20"
                )
            ],
            "activity": [
                {"day": str(day), "members": days.get(str(day), 0)}
                for day in (today - timedelta(days=i) for i in reversed(range(7)))
            ],
        }


# No social providers are advertised on a host without a registered callback.
_providers = {
    "google": (
        "https://accounts.google.com/o/oauth2/v2/auth",
        "https://oauth2.googleapis.com/token",
        "https://openidconnect.googleapis.com/v1/userinfo",
    ),
    "kakao": (
        "https://kauth.kakao.com/oauth/authorize",
        "https://kauth.kakao.com/oauth/token",
        "https://kapi.kakao.com/v2/user/me",
    ),
}


def _oauth_config(request, provider):
    base = public_origin()
    if provider not in _providers or base != f"https://{request.url.netloc}":
        return None
    client = os.getenv(f"JU_{provider.upper()}_CLIENT_ID")
    secret = os.getenv(f"JU_{provider.upper()}_CLIENT_SECRET")
    if client and secret:
        return {
            "client_id": client,
            "client_secret": secret,
            "redirect_uri": f"{base}/api/account/oauth/{provider}/callback",
        }
    return None


@router.get("/oauth/{provider}")
def authorize(request: Request, provider: str):
    config = _oauth_config(request, provider)
    if not config:
        raise HTTPException(404, "이 로그인 방법은 사용할 수 없습니다.")
    rate_limit(request, "oauth", 20, 300)
    state = secrets.token_urlsafe(32)
    cookie = secrets.token_urlsafe(32)
    with database() as conn:
        conn.execute("DELETE FROM oauth_states WHERE expires<=?", (time.time(),))
        conn.execute(
            "INSERT INTO oauth_states VALUES(?,?)",
            (_digest(f"{provider}:{cookie}:{state}"), int(time.time()) + 600),
        )
    params = {
        "client_id": config["client_id"],
        "redirect_uri": config["redirect_uri"],
        "state": state,
        "response_type": "code",
    }
    if provider == "google":
        params["scope"] = "openid profile"
    response = RedirectResponse(
        _providers[provider][0] + "?" + urlencode(params),
        status_code=303,
        headers=NO_STORE,
    )
    response.set_cookie(
        "__Host-ju_oauth",
        cookie,
        max_age=600,
        httponly=True,
        secure=True,
        samesite="lax",
    )
    return response


def _provider_json(url, form=None, token=None):
    # Only fixed hosts above. Never follow credential-bearing redirects.
    location = urlsplit(url)
    conn = HTTPSConnection(location.hostname, timeout=7)
    try:
        if form:
            conn.request(
                "POST",
                location.path,
                urlencode(form),
                {"Content-Type": "application/x-www-form-urlencoded"},
            )
        else:
            conn.request(
                "GET", location.path, headers={"Authorization": "Bearer " + token}
            )
        result = conn.getresponse()
        if result.status != 200:
            raise ValueError("Provider rejected request")
        data = json.loads(result.read(65536))
        if not isinstance(data, dict):
            raise TypeError("Invalid response")
        return data
    finally:
        conn.close()


@router.get("/oauth/{provider}/callback")
def callback(request: Request, provider: str, state: str = "", code: str = ""):
    failed = RedirectResponse(
        "/#tab=login&error=oauth", status_code=303, headers=NO_STORE
    )
    config = _oauth_config(request, provider)
    cookie = request.cookies.get("__Host-ju_oauth")
    if not (config and state and cookie and code):
        return failed
    with database() as conn:
        consumed = conn.execute(
            "DELETE FROM oauth_states WHERE digest=? AND expires>?",
            (_digest(f"{provider}:{cookie}:{state}"), time.time()),
        )
        if not consumed.rowcount:
            return failed
    _, token_url, profile_url = _providers[provider]
    try:
        token = _provider_json(
            token_url, {**config, "code": code, "grant_type": "authorization_code"}
        )
        profile = _provider_json(profile_url, token=token["access_token"])
        if provider == "google":
            subject = profile["sub"]
            nickname = profile.get("name")
        else:
            subject = profile["id"]
            nickname = profile.get("properties", {}).get("nickname")
        if type(subject) not in (str, int) or not subject or len(str(subject)) > 255:
            return failed
    except (OSError, HTTPError, KeyError, AttributeError, TypeError, ValueError):
        return failed
    # Never identify or merge accounts by unverified user-supplied email.
    response = RedirectResponse("/#tab=mypage", status_code=303, headers=NO_STORE)
    response.delete_cookie("__Host-ju_oauth", secure=True, httponly=True)
    with database() as conn:
        conn.execute("BEGIN IMMEDIATE")
        existing = conn.execute(
            "SELECT id FROM users WHERE provider=? AND subject=?",
            (provider, str(subject)),
        ).fetchone()
        if existing:
            uid = existing["id"]
        else:
            username = provider + ":" + secrets.token_hex(8)
            display = _text({"name": nickname}, "name").strip()[:40] or provider
            uid = _add_user(conn, username, display, "", provider, str(subject))
        _grant(conn, request, response, uid)
    return response
