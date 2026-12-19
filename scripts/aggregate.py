"""Recompute derived university metrics from a local copy of the source tables.
Usage: python scripts/aggregate.py PATH_TO_14_PDFS
Keep the source documents outside the repository. PyMuPDF is import-only.
"""

import hashlib
import json
import sys
from collections import defaultdict
from pathlib import Path
from statistics import mean

import fitz
from extract import BASE, extract_page

DATA = Path(__file__).resolve().parents[1] / "data"


def read(name):
    return json.loads((DATA / name).read_bytes())


def save(name, rows):
    (DATA / name).write_text(
        json.dumps(rows, ensure_ascii=False, indent=1) + "\n", encoding="utf8"
    )


def aggregate(folder):
    names = read("names.json")
    translation = read("faculties.json")
    majors = read("majors.json")
    units = {}
    parsed = defaultdict(list)
    for series in "ks":
        for area in range(1, 8):
            filename = f"g_dai_{series}0{area}.pdf"
            with fitz.open(folder / filename) as doc:
                for page in doc:
                    for _, uni, faculty, major, value in extract_page(page):
                        parsed[uni].append(
                            (faculty, value, filename, page.number + 1, major)
                        )
    if set(parsed) != set(names):
        raise ValueError(
            "Changed school coverage. Reconcile names and school IDs first."
        )
    results = []
    for uni, entries in sorted(parsed.items()):
        scores = [v for _, v, *_ in entries if v is not None]
        lo = min(scores, default=None)
        hi = max(scores, default=None)
        field = list(dict.fromkeys(f for f, *_ in entries))
        if any(f not in translation for f in field):
            raise ValueError("Missing faculty translation: " + uni)
        _, _, fn, page, _ = entries[0]
        school = hashlib.sha256(uni.encode()).hexdigest()[:10]
        if len({(f, m) for f, _, _, _, m in entries}) != len(entries):
            raise ValueError("Duplicate recruitment unit: " + uni)
        units[school] = []
        for faculty, value, source, p, major in entries:
            if source != fn:
                raise ValueError("Multiple source documents: " + uni)
            if major and major not in majors:
                raise ValueError("Missing major translation: " + major)
            units[school].append([faculty, major, value, p])
        results.append(
            dict(
                id=school,
                ja=uni,
                **names[uni],
                lo=lo,
                hi=hi,
                avg=round(mean(scores), 2) if scores else None,
                count=len(scores),
                bf=len(entries) - len(scores),
                faculties=[[f, translation[f]] for f in field],
                source=BASE + fn + "#page=" + str(page),
            )
        )
    save("schools.json", results)
    # One line per school. The page may change halfway through a school.
    with (DATA / "units.json").open("w", encoding="utf8") as stream:
        stream.write("{\n")
        stream.write(
            ",\n".join(
                f' "{key}": '
                + json.dumps(rows, ensure_ascii=False, separators=(",", ":"))
                for key, rows in sorted(units.items())
            )
        )
        stream.write("\n}\n")


if __name__ == "__main__":
    aggregate(Path(sys.argv[1]))
