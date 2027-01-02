"""Read-only catalog and optional community API. Exactly one process owns the RocksDB volume."""

import gzip
import json
import os
from base64 import b64decode
from contextlib import asynccontextmanager
from hashlib import sha256
from pathlib import Path
from time import perf_counter_ns
from urllib.parse import quote_from_bytes

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse, RedirectResponse, Response
from fastapi.staticfiles import StaticFiles
from rocksdict import Options, Rdict, WriteBatch
from starlette.datastructures import Headers, MutableHeaders
from starlette.types import ASGIApp, Message, Receive, Scope, Send

import accounts
import advisor
import seo
import votes
from ranking import ROOT, encode, ordered, prepare, rank_order
from scores import admission_bytes


def accepts_gzip(value):
    # An explicit gzip preference overrides a wildcard, including gzip;q=0.
    wildcard = False
    for item in value.lower().split(","):
        coding, _, params = item.partition(";")
        if coding.strip() not in ("gzip", "*"):
            continue
        quality = 1
        if params:
            key, _, value = params.partition("=")
            try:
                quality = float(value) if key.strip() == "q" else 0
            except ValueError:
                quality = 0
        if coding.strip() == "gzip":
            return 0 < quality <= 1
        wildcard = 0 < quality <= 1
    return wildcard


class NegotiatedGZip(GZipMiddleware):
    async def __call__(self, scope, receive, send):
        # Starlette's substring check would otherwise recompress gzip;q=0.
        if scope["type"] == "http" and not accepts_gzip(
            Headers(scope=scope).get("accept-encoding", "")
        ):
            return await self.app(scope, receive, send)
        return await super().__call__(scope, receive, send)


class PublicDataset:
    """One snapshot for the catalog and its per-school views until restart."""

    def __init__(self, raw):
        self.raw = raw
        self.compressed = gzip.compress(raw, compresslevel=6, mtime=0)
        self.tag = '"' + sha256(raw).hexdigest() + '"'

    def response(self, request):
        headers = {
            "Cache-Control": "public, no-cache",
            "Vary": "Accept-Encoding",
            "ETag": "W/" + self.tag,
        }
        validators = request.headers.get("if-none-match", "").split(",")
        if any(v.strip().removeprefix("W/") in ("*", self.tag) for v in validators):
            return Response(status_code=304, headers=headers)
        body = self.raw
        if accepts_gzip(request.headers.get("accept-encoding", "")):
            headers["Content-Encoding"] = "gzip"
            body = self.compressed
        return Response(body, media_type="application/json", headers=headers)


def scan(db, prefix, limit=None):
    cursor = db.iter()
    cursor.seek(prefix)
    out = []
    while cursor.valid() and cursor.key().startswith(prefix):
        out.append(json.loads(cursor.value()))
        if limit and len(out) >= limit:
            break
        cursor.next()
    cursor.status()
    return out


@asynccontextmanager
async def lifespan(app):
    engine, rows = prepare()
    app.state.schools = {row["id"]: row for row in rows}
    if community_enabled():
        votes.initialize(rows)
    logos = {}
    for path in (ROOT / "data" / "thumbs").glob("*.json"):
        for key, data in json.loads(path.read_bytes()).items():
            if key in logos or not key.startswith(path.stem):
                raise ValueError(f"Invalid university ID in {path.name}")
            logos[key] = b64decode(data, validate=True)
    if {row["id"] for row in rows if row["logo"]} != set(logos):
        raise ValueError("Logo files and credits do not match")
    app.state.logos = logos
    version = sha256(encode(rows)).hexdigest()[:16]
    folder = Path(os.getenv("DB_PATH", ROOT / ".cache" / "db"))
    folder.mkdir(exist_ok=True, parents=True)
    options = Options(raw_mode=True)
    options.create_if_missing(True)
    db = Rdict(str(folder / version), options)
    try:
        reused = db.get(b"meta") == version.encode()
        if not reused:
            batch = WriteBatch(raw_mode=True)
            for pos, row in enumerate(rows):
                batch.put(b"uni:" + row["id"].encode(), encode(row))
                if row["rank"] is not None:
                    item = {
                        k: row[k]
                        for k in ["id", "ko", "ja", "avg", "hi", "lo", "count", "rank"]
                    }
                    batch.put(f"rank:{pos:05d}".encode(), encode(item))
            batch.put(b"meta", version.encode())
            db.write(batch)
            db.flush()
        app.state.db = db
        catalog = scan(db, b"uni:")
        if len(catalog) != len(rows):
            raise RuntimeError("Incomplete index")
        catalog.sort(key=rank_order)
        app.state.catalog = PublicDataset(encode(catalog))
        del catalog
        cuts = [c for r in rows for c in r["cuts"]]
        app.state.info = {
            "engine": engine,
            "community": community_enabled(),
            "ai": advisor.configured() and community_enabled(),
            "storage": "RocksDB",
            "version": version,
            "reused": reused,
            "universities": len(rows),
            "rankingMetric": "unit_mean",
            "ranked": sum(r["rank"] is not None for r in rows),
            "logos": len(logos),
            "units": sum(len(r["units"]) for r in rows),
            "scoredUnits": sum(r["count"] for r in rows),
            "admissions": len(cuts),
            "admissionSchools": sum(bool(r["cuts"]) for r in rows),
            "scoreRules": sum(
                bool(c.get("rules")) and not c.get("survey") for c in cuts
            ),
            "examRecords": sum(bool(c.get("exams")) for c in cuts),
            "universityGroups": len({g["id"] for r in rows for g in r["groups"]}),
        }
        past_ids = set()
        # Keep the encoded subsets, not a second in-memory catalog of parsed rows.
        entries = {school_id: {} for school_id in app.state.schools}
        app.state.archive = {}
        app.state.datasets = {}
        for source, metric in (
            ("methods", "methods"),
            ("results", "generalResults"),
            ("special", "specialResults"),
        ):
            raw = admission_bytes(source)
            app.state.datasets[source] = PublicDataset(raw)
            dataset = json.loads(raw)
            records = dataset["schools"]
            archived = dataset.get("archive", {})
            app.state.archive.update(archived)
            if not records.keys() <= app.state.schools.keys() | archived.keys():
                raise ValueError(f"Unknown university in {source}")
            app.state.info[metric] = sum(len(table[1]) for table in records.values())
            app.state.info[metric + "Schools"] = len(records)
            if source != "methods":
                past_ids.update(records)
            for school_id, table in records.items():
                entries.setdefault(school_id, {})
                if school_id in archived:
                    entries[school_id]["archive"] = archived[school_id]
                labels = dataset.get("faculties", {})
                entries[school_id][source] = {
                    "table": table,
                    "faculties": {
                        r[0]: labels[r[0]] for r in table[1] if r[0] in labels
                    },
                }
            del records, dataset
        app.state.info["pastResults"] = (
            app.state.info["generalResults"] + app.state.info["specialResults"]
        )
        app.state.info["pastResultsSchools"] = len(past_ids)
        app.state.entries = {key: encode(value) for key, value in entries.items()}
        app.state.coverage = encode(
            {
                school_id: {key: len(data["table"][1]) for key, data in value.items()}
                for school_id, value in entries.items()
                if school_id in app.state.schools
            }
        )
        del entries
        yield
    finally:
        db.close()


app = FastAPI(title="J-unirank", version="1.0", lifespan=lifespan)
app.add_middleware(NegotiatedGZip, minimum_size=1500)
app.include_router(accounts.router)
app.include_router(advisor.router)
app.include_router(votes.router)
app.include_router(seo.router)


def community_enabled():
    # Keep credentials, votes and account state off ephemeral deployment disks.
    if not os.getenv("RAILWAY_ENVIRONMENT_ID"):
        return True
    mount = os.getenv("RAILWAY_VOLUME_MOUNT_PATH")
    if not mount:
        return False
    path = Path(
        os.environ.get("JU_DB_PATH")
        or Path(os.getenv("DB_PATH", "/db")) / "community.sqlite3"
    )
    return path.resolve().is_relative_to(Path(mount).resolve()) and os.access(
        path.parent, os.W_OK
    )


class CommunityGuard:
    def __init__(self, app: ASGIApp):
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send):
        # A cancelled static file transfer may finish without response headers.
        # Pass non-API traffic straight through instead of wrapping send.
        is_oauth = scope["type"] == "http" and scope["path"].startswith(
            ("/login/oauth2/", "/oauth2/")
        )
        if scope["type"] != "http" or (
            not scope["path"].startswith("/api/") and not is_oauth
        ):
            return await self.app(scope, receive, send)
        community_path = is_oauth or scope["path"].startswith(
            ("/api/account", "/api/vs", "/api/advisor")
        )
        if community_path and not community_enabled():
            unavailable = JSONResponse(
                {"detail": "storage_unavailable"},
                status_code=503,
                headers={
                    "Cache-Control": "no-store",
                    "X-Robots-Tag": "noindex, nofollow",
                },
            )
            return await unavailable(scope, receive, send)

        async def send_api(message: Message):
            if message["type"] == "http.response.start":
                headers = MutableHeaders(scope=message)
                headers["X-Robots-Tag"] = "noindex, nofollow"
                if community_path:
                    headers["Cache-Control"] = "private, no-store"
            await send(message)

        await self.app(scope, receive, send_api)


app.add_middleware(CommunityGuard)


class PublicOrigin:
    """Keep the browser's HTTPS origin when the tunnel speaks HTTP locally."""

    def __init__(self, app: ASGIApp):
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send):
        if scope["type"] == "http" and (origin := seo.public_origin()):
            public_host = origin.removeprefix("https://")
            hosts = Headers(scope=scope).getlist("host")
            host = hosts[0].lower().removesuffix(":443") if len(hosts) == 1 else ""
            if not public_host.startswith("www.") and host == "www." + public_host:
                # Keep encoded path separators and repeated query parameters intact.
                path = scope.get("raw_path") or scope["path"].encode()
                query = scope.get("query_string", b"")
                safe = ":/%=@[]!$&'()*+,;"
                url = origin + quote_from_bytes(path, safe=safe)
                if query:
                    url += "?" + quote_from_bytes(query, safe=safe + "?")
                return await RedirectResponse(url, status_code=308)(
                    scope, receive, send
                )
            if host == public_host:
                scope = {**scope, "scheme": "https"}
                MutableHeaders(scope=scope)["host"] = public_host
        await self.app(scope, receive, send)


app.add_middleware(PublicOrigin)


@app.get("/login/oauth2/code/google", include_in_schema=False)
def google_oauth_callback(
    request: Request, state: str = "", code: str = "", error: str = ""
):
    return accounts.callback(request, "google", state=state, code=code, error=error)


@app.get("/oauth2/authorization/{provider}", include_in_schema=False)
def oauth_authorize(request: Request, provider: str, next: str = ""):
    return accounts.authorize(request, provider, next=next)


@app.get("/api/health")
def health():
    return app.state.info


@app.get("/api/thumbs/{school}", include_in_schema=False)
@app.get("/api/logos/{school}")
def logo(school: str):
    content = app.state.logos.get(school)
    if not content:
        raise HTTPException(404, "No university logo")
    return Response(
        content,
        media_type="image/webp",
        headers={"Cache-Control": "public,max-age=86400"},
    )


@app.get("/api/methods")
async def admission_methods(request: Request):
    return app.state.datasets["methods"].response(request)


@app.get("/api/results")
async def past_results(request: Request):
    return app.state.datasets["results"].response(request)


@app.get("/api/special")
async def special_results(request: Request):
    return app.state.datasets["special"].response(request)


@app.get("/api/universities/{school}/entries")
def university_entries(school: str):
    if school not in app.state.entries:
        raise HTTPException(404, "Unknown university")
    return Response(
        app.state.entries[school],
        media_type="application/json",
        headers={"Cache-Control": "public,max-age=300"},
    )


@app.get("/api/coverage")
def coverage():
    return Response(
        app.state.coverage,
        media_type="application/json",
        headers={"Cache-Control": "public,max-age=300"},
    )


@app.get("/api/catalog")
async def catalog(request: Request):
    return app.state.catalog.response(request)


@app.get("/api/universities/{school}")
def detail(school: str):
    record = app.state.db.get(b"uni:" + school.encode())
    if record is None:
        raise HTTPException(404, "Unknown university")
    return Response(record, media_type="application/json")


@app.get("/api/rankings")
def rankings(limit: int = Query(20, ge=1, le=800)):
    return scan(app.state.db, b"rank:", limit)


@app.get("/api/experiment")
def experiment(limit: int = Query(20, ge=1, le=100)):
    # Measure application-level rows decoded, not physical I/O.
    start = perf_counter_ns()
    rows = scan(app.state.db, b"uni:")
    raw = [r["id"] for r in ordered(rows) if r["rank"]][:limit]
    middle = perf_counter_ns()
    indexed = [r["id"] for r in rankings(limit)]
    end = perf_counter_ns()
    return {
        "same": raw == indexed,
        "top": indexed,
        "recompute_rows": len(rows),
        "index_rows": len(indexed),
        "recompute_us": (middle - start) // 1000,
        "index_us": (end - middle) // 1000,
        "engine": app.state.info["engine"],
    }


app.mount("/", StaticFiles(directory=ROOT / "static", html=True), name="web")
