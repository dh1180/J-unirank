"""Read-only API. Exactly one process owns the RocksDB volume."""

import json
import os
from base64 import b64decode
from contextlib import asynccontextmanager
from hashlib import sha256
from pathlib import Path
from time import perf_counter_ns

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import Response
from fastapi.staticfiles import StaticFiles
from rocksdict import Options, Rdict, WriteBatch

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
        yield
    finally:
        db.close()


app = FastAPI(title="J-unirank", version="1.0", lifespan=lifespan)
app.add_middleware(GZipMiddleware, minimum_size=1500)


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
