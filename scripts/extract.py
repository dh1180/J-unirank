"""Aggregate Kei-Net faculty bands. Run with Python 3.11+ and PyMuPDF.

Usage: python scripts/extract.py DIRECTORY_WITH_PDFS scores.json
Inputs: 14 university-based g_dai_{k,s}0[1-7].pdf files for 2027 from
https://www.keinet.ne.jp/exam/ranking/ (November 2026 forecast).
Confirm data rights and the correct edition before updating or publishing.
The application does not need these PDFs to run.
"""

import json
import sys
import unicodedata
from collections import defaultdict
from pathlib import Path

import fitz

BASE = "https://www.keinet.ne.jp/exam/ranking/2027/"
COLUMNS = {
    27: 0,
    98: 1,
    175: 2,
    267: 3,
    268: 3,
    301: 0,
    373: 1,
    449: 2,
    450: 2,
    541: 3,
    543: 3,
}


def extract_page(page):
    cells = defaultdict(dict)
    region = None
    spans = [
        s
        for b in page.get_text("dict")["blocks"]
        for line in b.get("lines", [])
        for s in line["spans"]
    ]
    if not any(
        "２０２７年度入試難易予想一覧表" in s["text"] and "学部学科ランク" in s["text"]
        for s in spans
    ):
        raise ValueError("Unexpected document edition/series")
    if not any("11月現在" in s["text"] for s in spans):
        raise ValueError("Unexpected release month")
    for span in spans:
        x, y = span["origin"]
        text = span["text"].strip()
        if text.startswith("【") and text.endswith("地区】"):
            region = text[1:-3]
        if not 94 < y < 799:
            continue
        row, column = cells[(x >= 300, round(y))], COLUMNS[round(x)]
        if column in row:
            raise ValueError(f"Overlapping cells at {x},{y}")
        row[column] = text
    if not region:
        raise ValueError("Region header missing")
    university = faculty = None
    for coordinate, row in sorted(cells.items()):
        if 0 in row:
            university = row[0] + "大学"
            faculty = None
        if 1 in row:
            faculty = row[1]
        if not (university and faculty and 3 in row):
            raise ValueError(f"Unidentified row at {coordinate} in {page}: {row}")
        raw = unicodedata.normalize("NFKC", row[3])
        score = None if raw == "BF" else float(raw)
        if score is not None and (not 35 <= score <= 75 or score % 2.5):
            raise ValueError(f"Unexpected score {score}")
        major = unicodedata.normalize("NFKC", row.get(2, "")) or None
        yield region, university, faculty, major, score


def build(folder):
    groups = defaultdict(list)
    for sector, code in (("national_public", "k"), ("private", "s")):
        for region_num in range(1, 8):
            filename = f"g_dai_{code}0{region_num}.pdf"
            with fitz.open(folder / filename) as pdf:
                for page in pdf:
                    for region, university, faculty, _, score in extract_page(page):
                        groups[(university, faculty, sector, region, filename)].append(
                            (score, page.number + 1)
                        )
    results = []
    for (name, faculty, sector, region, filename), values in groups.items():
        scores = [score for score, _ in values if score is not None]
        source = BASE + filename + f"#page={values[0][1]}"
        results.append(
            {
                "universityJa": name,
                "facultyJa": faculty,
                "min": min(scores, default=None),
                "max": max(scores, default=None),
                "year": 2027,
                "provider": "河合塾 Kei-Net",
                "source": source,
                "sector": sector,
                "areaJa": region,
                "bf": len(scores) < len(values),
            }
        )
    return results


if __name__ == "__main__":
    rows = build(Path(sys.argv[1]))
    print(
        f"Universities: {len({r['universityJa'] for r in rows})}, groups: {len(rows)}"
    )
    Path(sys.argv[2]).write_text(
        json.dumps(rows, ensure_ascii=False, separators=(",", ":")) + "\n",
        encoding="utf8",
    )
