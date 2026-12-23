"""Read-only catalog and optional community API. Exactly one process owns the RocksDB volume."""

import json
import os
from base64 import b64decode
from contextlib import asynccontextmanager
from hashlib import sha256
from pathlib import Path
from time import perf_counter_ns

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from rocksdict import Options, Rdict, WriteBatch

import accounts
import advisor
import seo
import votes
from ranking import ROOT, encode, ordered, prepare, rank_order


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
        app.state.catalog = encode(catalog)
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
        for source, metric in (
            ("methods", "methods"),
            ("results", "generalResults"),
            ("special", "specialResults"),
        ):
            dataset = json.loads((ROOT / "data" / f"{source}.json").read_bytes())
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
app.add_middleware(GZipMiddleware, minimum_size=1500)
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


@app.middleware("http")
async def community_guard(request, call_next):
    if request.url.path.startswith(("/api/account", "/api/vs", "/api/advisor")):
        if not community_enabled():
            return JSONResponse(
                {"detail": "storage_unavailable"},
                status_code=503,
                headers={"Cache-Control": "no-store"},
            )
        response = await call_next(request)
        response.headers["Cache-Control"] = "private, no-store"
        return response
    return await call_next(request)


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
def admission_methods():
    return FileResponse(ROOT / "data" / "methods.json", media_type="application/json")


@app.get("/api/results")
def past_results():
    return FileResponse(ROOT / "data" / "results.json", media_type="application/json")


@app.get("/api/special")
def special_results():
    return FileResponse(ROOT / "data" / "special.json", media_type="application/json")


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
def catalog():
    return Response(
        app.state.catalog,
        media_type="application/json",
        headers={"Cache-Control": "no-cache"},
    )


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
