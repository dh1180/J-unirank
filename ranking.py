"""University-level metrics. Null (BF-only) is never treated as a score."""

import json
import os
import sys
from hashlib import sha256
from pathlib import Path
from statistics import mean

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data"


def read(name):
    return json.loads((DATA / name).read_bytes())


def encode(obj):
    return json.dumps(
        obj, ensure_ascii=False, separators=(",", ":"), allow_nan=False
    ).encode()


def rank_order(row):
    # The Japanese name only stabilizes display order for equal averages.
    return (row["avg"] is None, -(row["avg"] or 0), row["ja"])


def ordered(rows):
    prev = rank = None
    for i, r in enumerate(sorted(rows, key=rank_order), 1):
        if r["avg"] != prev:
            prev, rank = r["avg"], i
        yield dict(r, rank=rank if r["avg"] is not None else None)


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
            [(r["id"], r["avg"]) for r in rows], "id string, avg double"
        )
        window = Window.orderBy(fn.col("avg").desc_nulls_last())
        ranked = scores.withColumn(
            "rank", fn.when(fn.col("avg").isNotNull(), fn.rank().over(window))
        )
        return {r.id: r.rank for r in ranked.collect()}
    finally:
        ss.stop()


def prepare(build_spark=False):
    rows = read("schools.json")
    units = read("units.json")
    if units.keys() != {r["id"] for r in rows}:
        raise ValueError("University and recruitment unit IDs do not match")
    # Each numeric recruiting unit counts once, irrespective of its faculty size.
    for row in rows:
        values = [score for _, _, score, _ in units[row["id"]] if score is not None]
        row["avg"] = mean(values) if values else None
        if len(values) != row["count"]:
            raise ValueError("Scored unit count mismatch: " + row["id"])
    version = sha256(encode(["unit-mean-v1", rows])).hexdigest()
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
    profiles = read("profiles.json")
    operators = read("operators.json")
    public_metrics = read("public_metrics.json")
    tuition = read("tuition.json")
    for profile in profiles.values():
        if profile["code"] in public_metrics:
            profile["metrics"] = public_metrics[profile["code"]]
        if profile["code"] in operators:
            profile["operator"] = operators[profile["code"]]
    logos = read("logos.json")
    admissions = read("admissions.json")
    for file in sorted((DATA / "admissions").glob("*.json")):
        admissions.extend(json.loads(file.read_bytes()))
    groups = read("groups.json")
    majors = read("majors.json")
    indexes = {
        r["id"]: dict(r, rank=expected[r["id"]], logo=logos.get(r["ja"]), cuts=[])
        for r in rows
    }
    for school, row in indexes.items():
        row["profile"] = profiles.get(row["ja"])
        if row["type"] == "公立" and row["ja"] in tuition:
            row["tuition"] = tuition[row["ja"]]
        row["groups"] = [
            {k: v for k, v in g.items() if k != "members"} | {"order": i}
            for i, g in enumerate(groups)
            if row["ja"] in g["members"]
        ]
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
    seen = set()
    for entry in admissions:
        key = (entry["school"], entry["year"], entry["kind"], entry["facultyJa"])
        if key in seen or ("rules" in entry and entry["kind"] != "eligibility"):
            raise ValueError(f"Invalid or duplicate admissions entry: {key}")
        seen.add(key)
        indexes[entry["school"]]["cuts"].append(entry)
    return engine, sorted(indexes.values(), key=rank_order)


if __name__ == "__main__":
    engine, schools = prepare(build_spark="--spark" in sys.argv)
    print(
        engine,
        len(schools),
        "schools,",
        sum(s["rank"] is not None for s in schools),
        "ranked",
    )
