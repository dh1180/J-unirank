"""Head-to-head university preferences. Only server-issued pairs can change ratings."""

import json
import math
import re
import secrets
import time
import uuid
from hashlib import sha256
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from accounts import (
    _lookup,
    check_origin,
    database,
    payload,
    rate_limit,
    secure_cookie,
)

router = APIRouter(prefix="/api/vs")
GUEST_COOKIE = "junirank_vote"
GUEST_TTL = 30 * 86400
HISTORY_SIZE = 20
KINDS = {"national": "国立", "public": "公立", "private": "私立", "all": ""}
SCALE = 173.7178
TAU = 0.5


def glicko(player, matches):
    """Glickman, Glicko-2 steps 2–8. Both schools use pre-match ratings."""
    rating, rd, sigma = player
    mu, phi = (rating - 1500) / SCALE, rd / SCALE
    information = change = 0.0
    for other, other_rd, score in matches:
        weight = 1 / math.sqrt(1 + 3 * (other_rd / SCALE / math.pi) ** 2)
        expected = 1 / (1 + math.exp(weight * ((other - 1500) / SCALE - mu)))
        information += weight**2 * expected * (1 - expected)
        change += weight * (score - expected)
    if not matches:
        return rating, SCALE * math.hypot(phi, sigma), sigma
    variance = 1 / max(information, 1e-14)
    delta = variance * change
    a = math.log(sigma**2)

    def objective(x):
        ex = math.exp(x)
        total = phi**2 + variance + ex
        return ex * (delta**2 - total) / (2 * total**2) - (x - a) / TAU**2

    # Bracket the new volatility, then bisect (orientation may be reversed).
    left = a
    if delta**2 > phi**2 + variance:
        right = math.log(delta**2 - phi**2 - variance)
    else:
        right = a - TAU
        while objective(right) < 0:
            right -= TAU
    for _ in range(64):
        mid = (left + right) / 2
        if abs(right - left) < 1e-8:
            break
        if objective(left) * objective(mid) <= 0:
            right = mid
        else:
            left = mid
    sigma = math.exp(mid / 2)
    phi = 1 / math.sqrt(1 / (phi**2 + sigma**2) + information)
    return 1500 + SCALE * (mu + phi**2 * change), SCALE * phi, sigma


def initialize(rows):
    """Persist scores across restarts and catalog refreshes, never seed fictitious votes."""
    with database() as db:
        db.executescript("""
            CREATE TABLE IF NOT EXISTS vote_ratings (
                school TEXT PRIMARY KEY, kind TEXT NOT NULL, active INTEGER NOT NULL,
                seeded INTEGER NOT NULL, rating REAL NOT NULL, rd REAL NOT NULL,
                volatility REAL NOT NULL, wins INTEGER NOT NULL DEFAULT 0,
                losses INTEGER NOT NULL DEFAULT 0
            );
            CREATE TABLE IF NOT EXISTS vote_profiles (
                owner TEXT PRIMARY KEY, user_id INTEGER UNIQUE REFERENCES users(id)
                    ON DELETE CASCADE, expires INTEGER, count INTEGER NOT NULL DEFAULT 0
            );
            CREATE INDEX IF NOT EXISTS vote_expiry ON vote_profiles(expires);
            CREATE TABLE IF NOT EXISTS vote_challenges (
                token TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES vote_profiles(owner)
                    ON DELETE CASCADE, a TEXT NOT NULL, b TEXT NOT NULL, expires INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS challenge_expiry ON vote_challenges(expires);
            CREATE INDEX IF NOT EXISTS challenge_owner ON vote_challenges(owner);
            CREATE TABLE IF NOT EXISTS vote_totals (
                owner TEXT NOT NULL REFERENCES vote_profiles(owner) ON DELETE CASCADE,
                school TEXT NOT NULL, rating REAL NOT NULL DEFAULT 1500,
                rd REAL NOT NULL DEFAULT 350, volatility REAL NOT NULL DEFAULT 0.06,
                wins INTEGER NOT NULL DEFAULT 0, losses INTEGER NOT NULL DEFAULT 0,
                PRIMARY KEY (owner, school)
            );
            CREATE TABLE IF NOT EXISTS vote_recent (
                owner TEXT NOT NULL REFERENCES vote_profiles(owner) ON DELETE CASCADE,
                seq INTEGER NOT NULL, winner TEXT NOT NULL, loser TEXT NOT NULL,
                created_at INTEGER NOT NULL, PRIMARY KEY (owner, seq)
            );
            CREATE TABLE IF NOT EXISTS vote_history (
                id INTEGER PRIMARY KEY,
                owner TEXT NOT NULL REFERENCES vote_profiles(owner) ON DELETE CASCADE,
                a TEXT NOT NULL, b TEXT NOT NULL, selected TEXT, choice_seq INTEGER,
                created_at INTEGER NOT NULL,
                UNIQUE(owner, choice_seq)
            );
            CREATE INDEX IF NOT EXISTS vote_history_owner ON vote_history(owner, id);
            CREATE INDEX IF NOT EXISTS vote_history_skips ON vote_history(owner)
                WHERE selected IS NULL;
            CREATE TABLE IF NOT EXISTS vote_results (
                id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES vote_profiles(owner)
                    ON DELETE CASCADE, count INTEGER NOT NULL, created_at INTEGER NOT NULL,
                top10 TEXT NOT NULL, expires INTEGER, UNIQUE (owner, count)
            );
            CREATE INDEX IF NOT EXISTS result_expiry ON vote_results(expires);
        """)
        # Import only the member choices retained by older installations.
        # Null sequence numbers keep skips independent of the rating counter.
        db.execute(
            """INSERT INTO vote_history(owner,a,b,selected,choice_seq,created_at)
               SELECT r.owner,r.winner,r.loser,r.winner,r.seq,r.created_at
               FROM vote_recent r JOIN vote_profiles p ON p.owner=r.owner
               WHERE p.user_id IS NOT NULL ORDER BY r.owner,r.seq
               ON CONFLICT(owner,choice_seq) DO NOTHING"""
        )
        db.execute("UPDATE vote_ratings SET active=0")
        db.executemany(
            """INSERT INTO vote_ratings (school,kind,active,seeded,rating,rd,volatility)
               VALUES (?,?,1,?,?,?,0.06)
               ON CONFLICT(school) DO UPDATE SET active=1, kind=excluded.kind,
                 seeded=excluded.seeded,
                 rating=CASE WHEN wins+losses=0 THEN excluded.rating ELSE rating END,
                 rd=CASE WHEN wins+losses=0 THEN excluded.rd ELSE rd END""",
            [
                (
                    row["id"],
                    row["type"],
                    row["avg"] is not None,
                    1500 + 20 * (row["avg"] - 50) if row["avg"] is not None else 1500,
                    95 if row["avg"] is not None else 150,
                )
                for row in rows
            ],
        )


def owner(db, request, response=None):
    # Resolve the session in the same snapshot as the vote or its history.
    # Logout, deletion and password changes may revoke it while waiting for a lock.
    user = _lookup(db, request)
    expected = request.headers.get("x-j-user")
    if expected is not None and expected != str(user["id"] if user else 0):
        raise HTTPException(409, "account_changed")
    if user:
        return "u:" + str(user["id"]), user["id"]
    cookie = "__Host-" + GUEST_COOKIE if secure_cookie(request) else GUEST_COOKIE
    token = request.cookies.get(cookie, "")
    if not re.fullmatch(r"[a-f0-9]{64}", token):
        if response is None:
            raise HTTPException(409, "expired")
        token = secrets.token_hex(32)
    if response is not None:
        response.set_cookie(
            cookie,
            token,
            max_age=GUEST_TTL,
            path="/",
            httponly=True,
            secure=secure_cookie(request),
            samesite="strict",
        )
    return "g:" + sha256(token.encode()).hexdigest(), None


@router.get("/next")
def next_pair(
    request: Request,
    response: Response,
    kind: Literal["national", "public", "private", "all"] = "all",
):
    check_origin(request)
    rate_limit(request, "vs-next", 120, 60)
    response.headers["Cache-Control"] = "private, no-store"
    with database() as db:
        db.execute("BEGIN IMMEDIATE")
        key, user_id = owner(db, request, response)
        now = int(time.time())
        db.execute("DELETE FROM vote_challenges WHERE expires<=?", (now,))
        db.execute("DELETE FROM vote_results WHERE expires<=?", (now,))
        db.execute("DELETE FROM vote_profiles WHERE expires<=?", (now,))
        db.execute(
            """INSERT INTO vote_profiles(owner,user_id,expires) VALUES(?,?,?)
               ON CONFLICT(owner) DO UPDATE SET expires=excluded.expires""",
            (key, user_id, None if user_id else now + GUEST_TTL),
        )
        choices = [
            row[0]
            for row in db.execute(
                """SELECT school FROM vote_ratings WHERE active AND (?='' OR kind=?)
                   ORDER BY rating DESC, school""",
                (KINDS[kind], KINDS[kind]),
            )
        ]
        if len(choices) < 2:
            raise HTTPException(503, "empty")
        # Pair near peers, with a random side so the left card is not always stronger.
        i = secrets.randbelow(len(choices))
        neighbours = choices[max(0, i - 18) : i] + choices[i + 1 : i + 19]
        pair = [choices[i], secrets.choice(neighbours)]
        challenge = secrets.token_urlsafe(32)
        db.execute(
            "INSERT INTO vote_challenges VALUES(?,?,?,?,?)",
            (challenge, key, *pair, now + 600),
        )
        count = db.execute(
            "SELECT count FROM vote_profiles WHERE owner=?", (key,)
        ).fetchone()[0]
    return {"challenge": challenge, "pair": pair, "voteCount": count}


class Choice(BaseModel):
    model_config = ConfigDict(extra="forbid")
    challenge: str = Field(min_length=43, max_length=43)
    selected: str | None = Field(max_length=64)


def update_pair(db, winner, loser, key=None):
    """One vote is one rating period. A personal board starts without admission priors."""
    if key is None:
        rows = db.execute(
            "SELECT * FROM vote_ratings WHERE active AND school IN (?,?)",
            (winner, loser),
        )
    else:
        db.executemany(
            "INSERT OR IGNORE INTO vote_totals(owner,school) VALUES(?,?)",
            [(key, winner), (key, loser)],
        )
        rows = db.execute(
            "SELECT * FROM vote_totals WHERE owner=? AND school IN (?,?)",
            (key, winner, loser),
        )
    before = {
        row["school"]: (row["rating"], row["rd"], row["volatility"]) for row in rows
    }
    if len(before) != 2:
        raise HTTPException(409, "expired")
    win = glicko(before[winner], [(*before[loser][:2], 1)])
    loss = glicko(before[loser], [(*before[winner][:2], 0)])
    for school, score, won in [(winner, win, 1), (loser, loss, 0)]:
        if key is None:
            db.execute(
                """UPDATE vote_ratings SET rating=?, rd=?, volatility=?,
                   wins=wins+?, losses=losses+? WHERE school=?""",
                (*score, won, 1 - won, school),
            )
        else:
            db.execute(
                """UPDATE vote_totals SET rating=?, rd=?, volatility=?,
                   wins=wins+?, losses=losses+? WHERE school=? AND owner=?""",
                (*score, won, 1 - won, school, key),
            )
    return win[0], win[0] - before[winner][0]


@router.post("/vote")
def vote(request: Request, data: Annotated[dict, Depends(payload)]):
    rate_limit(request, "vs-vote", 90, 60)
    try:
        body = Choice.model_validate(data)
    except ValidationError:
        raise HTTPException(422, "invalid") from None
    with database() as db:
        # Read, consume token, update BOTH boards and record history atomically.
        db.execute("BEGIN IMMEDIATE")
        key, user_id = owner(db, request)
        now = int(time.time())
        pair = db.execute(
            """SELECT a,b FROM vote_challenges WHERE token=? AND owner=? AND expires>?""",
            (body.challenge, key, now),
        ).fetchone()
        if pair is None:
            raise HTTPException(409, "expired")
        winner = body.selected
        if winner is not None and winner not in tuple(pair):
            raise HTTPException(400, "invalid")
        db.execute("DELETE FROM vote_challenges WHERE token=?", (body.challenge,))
        count = db.execute(
            "SELECT count FROM vote_profiles WHERE owner=?", (key,)
        ).fetchone()[0]
        if user_id is not None:
            db.execute(
                """INSERT INTO vote_history(owner,a,b,selected,choice_seq,created_at)
                   VALUES(?,?,?,?,?,?)""",
                (key, *pair, winner, count + 1 if winner is not None else None, now),
            )
        if winner is None:
            return {"voteCount": count}
        loser = pair[1] if winner == pair[0] else pair[0]
        after, delta = update_pair(db, winner, loser)
        update_pair(db, winner, loser, key)
        count += 1
        db.execute("UPDATE vote_profiles SET count=? WHERE owner=?", (count, key))
        db.execute(
            "INSERT INTO vote_recent VALUES(?,?,?,?,?)",
            (key, count, winner, loser, now),
        )
        db.execute(
            "DELETE FROM vote_recent WHERE owner=? AND seq<=?", (key, count - 30)
        )
        rank = db.execute(
            """SELECT count(*)+1 FROM vote_ratings WHERE active AND rating>?
               AND (seeded OR wins+losses>0)""",
            (after,),
        ).fetchone()[0]
    return {"voteCount": count, "rating": after, "delta": delta, "rank": rank}


@router.get("/ranking")
def ranking(response: Response):
    response.headers["Cache-Control"] = "no-store"
    with database() as db:
        rows = db.execute(
            """SELECT school AS id,rating,wins,losses FROM vote_ratings
               WHERE active AND (seeded OR wins+losses>0) ORDER BY rating DESC,school"""
        )
        return {"ranking": [dict(row) for row in rows]}


@router.post("/result")
def create_result(request: Request):
    check_origin(request)
    rate_limit(request, "vs-result", 20, 60)
    with database() as db:
        db.execute("BEGIN IMMEDIATE")
        key, user_id = owner(db, request)
        now = int(time.time())
        profile = db.execute(
            "SELECT count FROM vote_profiles WHERE owner=? AND (expires IS NULL OR expires>?)",
            (key, now),
        ).fetchone()
        if profile is None or profile[0] < 5:
            raise HTTPException(409, "not_enough")
        count = profile[0]
        # Store only public statistics, no email, name, account ID or raw ballots.
        top = db.execute(
            """SELECT school AS id,rating,wins,losses FROM vote_totals
               WHERE owner=? AND wins>0 ORDER BY rating DESC,wins DESC,school LIMIT 10""",
            (key,),
        )
        snapshot = json.dumps([dict(row) for row in top], allow_nan=False)
        db.execute("DELETE FROM vote_results WHERE owner=? AND expires<=?", (key, now))
        if not user_id:
            db.execute(
                "UPDATE vote_profiles SET expires=? WHERE owner=?",
                (now + GUEST_TTL, key),
            )
        db.execute(
            """INSERT INTO vote_results(id,owner,count,created_at,top10,expires)
               VALUES(?,?,?,?,?,?) ON CONFLICT(owner,count) DO NOTHING""",
            (
                str(uuid.uuid4()),
                key,
                count,
                now,
                snapshot,
                None if user_id else now + GUEST_TTL,
            ),
        )
        result_id = db.execute(
            "SELECT id FROM vote_results WHERE owner=? AND count=?", (key, count)
        ).fetchone()[0]
    return {"id": result_id}


def snapshot(row):
    return {
        "id": row["id"],
        "created_at": row["created_at"],
        "voteCount": row["count"],
        "top10": json.loads(row["top10"]),
    }


@router.get("/results/{result_id}")
def result(result_id: uuid.UUID, response: Response):
    response.headers["Cache-Control"] = "no-store"
    with database() as db:
        row = db.execute(
            "SELECT * FROM vote_results WHERE id=? AND (expires IS NULL OR expires>?)",
            (str(result_id), int(time.time())),
        ).fetchone()
        if row is None:
            raise HTTPException(404, "not_found")
        return snapshot(row)


@router.get("/results")
def history(
    request: Request,
    response: Response,
    page: Annotated[int, Query(ge=0, le=100000)] = 0,
):
    response.headers["Cache-Control"] = "private, no-store"
    with database() as db:
        db.execute("BEGIN")
        key, user_id = owner(db, request)
        active = db.execute(
            "SELECT count FROM vote_profiles WHERE owner=? AND (expires IS NULL OR expires>?)",
            (key, int(time.time())),
        ).fetchone()
        if not active and user_id is None:
            return {"results": [], "recent": []}
        rows = db.execute(
            """SELECT * FROM vote_results WHERE owner=? AND (expires IS NULL OR expires>?)
               ORDER BY count DESC LIMIT 30""",
            (key, int(time.time())),
        )
        recent = db.execute(
            "SELECT winner, loser, created_at FROM vote_recent WHERE owner=? ORDER BY seq DESC",
            (key,),
        )
        data = {
            "results": [snapshot(row) for row in rows],
            "recent": [dict(row) for row in recent],
        }
        if user_id is not None:
            choices = active["count"] if active else 0
            skipped = db.execute(
                "SELECT COUNT(*) FROM vote_history WHERE owner=? AND selected IS NULL",
                (key,),
            ).fetchone()[0]
            items = db.execute(
                """SELECT a,b,selected,created_at FROM vote_history WHERE owner=?
                   ORDER BY id DESC LIMIT ? OFFSET ?""",
                (key, HISTORY_SIZE + 1, page * HISTORY_SIZE),
            ).fetchall()
            data["history"] = {
                "total": choices + skipped,
                "skipped": skipped,
                "page": page,
                "hasNext": len(items) > HISTORY_SIZE,
                "items": [dict(row) for row in items[:HISTORY_SIZE]],
            }
        return data
