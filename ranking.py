"""University-level metrics. Null (BF-only) is never treated as a score."""

import json
import os
import sys
from hashlib import sha256
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data"


def read(name):
    return json.loads((DATA / name).read_bytes())


def encode(obj):
    return json.dumps(
        obj, ensure_ascii=False, separators=(",", ":"), allow_nan=False
    ).encode()


def ordered(rows):
    # Competition ranking: equal upper ends share a rank. Lower end orders ties only.
    rows = sorted(rows, key=lambda r: (-(r["hi"] or 0), -(r["lo"] or 0), r["ja"]))
    prev = rank = None
    for i, r in enumerate(rows, 1):
        if r["hi"] != prev:
            prev, rank = r["hi"], i
        yield dict(r, rank=rank if r["hi"] is not None else None)


def spark_ranks(rows):
    from pyspark.sql import SparkSession, Window
    from pyspark.sql import functions as fn

    ss = (
        SparkSession.builder.master("local[2]")
        .appName("J-unirank")
        .config("spark.ui.enabled", "false")
        .config("spark.sql.shuffle.partitions", "2")
        .getOrCreate()
    )
    try:
        scores = ss.createDataFrame(
            [(r["id"], r["hi"]) for r in rows], "id string, hi double"
        )
        window = Window.orderBy(fn.col("hi").desc_nulls_last())
        ranked = scores.withColumn(
            "rank", fn.when(fn.col("hi").isNotNull(), fn.rank().over(window))
        )
        return {r.id: r.rank for r in ranked.collect()}
    finally:
        ss.stop()


def prepare(build_spark=False):
    rows = read("schools.json")
    version = sha256(encode(rows)).hexdigest()
    dest = Path(os.getenv("RANK_FILE", ROOT / ".cache" / "ranks.json"))
    expected = {s["id"]: s["rank"] for s in ordered(rows)}
    if len(expected) != len(rows):
        raise ValueError("duplicate school ID")
    if build_spark:
        ranks = spark_ranks(rows)
        if ranks != expected:
            raise ValueError("Spark ranks differ from reference")
        dest.parent.mkdir(parents=True, exist_ok=True)
        temp = dest.with_suffix(".tmp")
        temp.write_bytes(encode({"version": version, "ranks": ranks}))
        temp.replace(dest)
    engine = "python"
    if dest.exists():
        batch = json.loads(dest.read_bytes())
        if batch.get("version") == version and batch.get("ranks") == expected:
            engine = "spark"
            expected = batch["ranks"]
    logos = read("logos.json")
    admissions = read("admissions.json")
    units = read("units.json")
    majors = read("majors.json")
    if units.keys() != expected.keys():
        raise ValueError("University and recruitment unit IDs do not match")
    indexes = {
        r["id"]: dict(r, rank=expected[r["id"]], logo=logos.get(r["ja"]), cuts=[])
        for r in rows
    }
    for school, row in indexes.items():
        faculties = dict(row["faculties"])
        row["units"] = [
            {
                "facultyJa": faculty,
                "facultyKo": faculties[faculty],
                "majorJa": major,
                "majorKo": majors[major] if major else None,
                "score": score,
                "page": page,
            }
            for faculty, major, score, page in units[school]
        ]
        if len(row["units"]) != row["count"] + row["bf"]:
            raise ValueError("Incomplete recruitment units: " + school)
    for entry in admissions:
        indexes[entry["school"]]["cuts"].append(entry)
    result = sorted(
        indexes.values(), key=lambda r: (r["rank"] or 99999, -(r["lo"] or 0), r["ja"])
    )
    return engine, result


if __name__ == "__main__":
    engine, schools = prepare(build_spark="--spark" in sys.argv)
    print(
        engine,
        len(schools),
        "schools,",
        sum(s["rank"] is not None for s in schools),
        "ranked",
    )
