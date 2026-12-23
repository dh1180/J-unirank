"""Build 2026 national/public university indicators by exact MEXT school code.

Sources: NIAD 大学基本情報 2026, https://portal.niad.ac.jp/ptrt/r08.html
MEXT 2026 School Basic Survey, Table 5 note 2 (employment definition):
https://www.mext.go.jp/content/20261216-mxt_chousa01-000050842_01.pdf.pdf#page=8

Run with openpyxl 3.1.5. An optional argument gives the source workbook folder.
"""

import json
import sys
from collections import defaultdict
from hashlib import sha256
from pathlib import Path
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
SOURCE = "https://portal.niad.ac.jp/ptrt/xlsx2/R08/"
DIGESTS = {
    "07go_A": "dd5ec1c05269c3e7dcdb5087371972f2bbc78e869e5a361128f2465bd9045e2d",
    "07go_B": "ede88881ae1a0ff5730f71c0bfdf97a448f12fba54c875e163e9e05434532661",
    "30go_2_1": "9be2c1d3af5b8504af001236c858c71c3b4907300ccc0ab8af24df601c08a629",
}


def records(folder, key, header, names):
    from openpyxl import load_workbook

    path = folder / f"2026_{key}.xlsx"
    if not path.exists():
        with urlopen(SOURCE + path.name, timeout=60) as response:
            data = response.read()
        if sha256(data).hexdigest() != DIGESTS[key]:
            raise ValueError(f"Updated source, review before importing {path.name}")
        path.write_bytes(data)
    if sha256(path.read_bytes()).hexdigest() != DIGESTS[key]:
        raise ValueError(f"Unexpected workbook {path.name}")
    workbook = load_workbook(path, read_only=True, data_only=True)
    try:
        rows = workbook.worksheets[0].iter_rows(min_row=header, values_only=True)
        if next(rows)[:2] != ("年度", "学校コード"):
            raise ValueError("School code header changed")
        for row in rows:
            code = row[1]
            if code not in names:
                continue
            name = row[5] if key == "30go_2_1" else row[2]
            if str(row[0]) != "2026" or name != names[code]:
                raise ValueError(f"Invalid year or name for {code}: {row[0]}, {name}")
            yield code, row
    finally:
        workbook.close()


def outcomes(row):
    # Columns N:AB partition all graduates (AC). AD:AF are subsets.
    # Blank numeric cells in these sheets mean zero. Reconcile both totals.
    n = [value or 0 for value in row[13:32]]
    graduates = n[15]
    if graduates != sum(n[:15]) or graduates != (row[42] or 0):
        raise ValueError("Graduate counts do not reconcile")
    # S + T + AD + AE + AF. Count only year-long full-time-equivalent
    # fixed-term contracts. Some students pursuing further study also work.
    employed = n[5] + n[6] + sum(n[16:19])
    if n[18] > n[7] or n[16] + n[17] > sum(n[:5]) or employed > graduates:
        raise ValueError("Employment subset exceeds its parent")
    return graduates, employed, n[0]  # N: graduate school specifically


def build(folder):
    folder.mkdir(parents=True, exist_ok=True)
    profiles = json.loads((DATA / "profiles.json").read_bytes())
    # NIAD also includes a corporation-operated private school. Limit these
    # indicators to the national/public population identified on the site.
    schools = json.loads((DATA / "schools.json").read_bytes())
    names = {
        profiles[u["ja"]]["code"]: u["ja"]
        for u in schools
        if u["type"] in {"国立", "公立"} and u["ja"] in profiles
    }
    students = defaultdict(dict)
    faculty = {}
    totals = defaultdict(lambda: [0, 0, 0])
    for code, row in records(folder, "07go_A", 5, names):
        # W includes both undergraduate and graduate students, as well as
        # nondegree students. Day and night are separate records.
        period = row[3]
        total = row[22] or 0
        if period in students[code] or total != sum(v or 0 for v in row[4:20]):
            raise ValueError(f"Invalid student counts for {code}")
        students[code][period] = total
    for code, row in records(folder, "07go_B", 4, names):
        # Only the institution total in W, never the sum of subtotals plus total.
        if row[5] != "9999":
            continue
        if code in faculty or row[4] != "計" or row[22] != sum(row[20:22]):
            raise ValueError(f"Invalid primary faculty for {code}")
        faculty[code] = row[22]
    for code, row in records(folder, "30go_2_1", 7, names):
        if row[6] != "1":  # 凡例: 1 = undergraduate, 2 = graduate
            continue
        for index, value in enumerate(outcomes(row)):
            totals[code][index] += value
    if faculty.keys() != students.keys() or not totals.keys() <= students.keys():
        raise ValueError("Mismatched schools across NIAD worksheets")
    result = {}
    for code, periods in students.items():
        if set(periods) != {"昼間", "夜間"} or not faculty[code]:
            raise ValueError(f"Missing student or faculty records for {code}")
        n = sum(periods.values())
        result[code] = {
            "students": n,
            "faculty": faculty[code],
            "studentFacultyRatio": round(n / faculty[code], 2),
        }
        if code in totals and totals[code][0]:
            graduates, employed, advanced = totals[code]
            result[code].update(
                graduates=graduates,
                employed=employed,
                gradSchool=advanced,
                employmentRate=round(employed * 100 / graduates, 2),
                gradSchoolRate=round(advanced * 100 / graduates, 2),
            )
    return result


if __name__ == "__main__":
    metrics = build(
        Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / ".cache" / "niad"
    )
    (DATA / "public_metrics.json").write_text(
        json.dumps(metrics, indent=1, sort_keys=True) + "\n", encoding="utf8"
    )
    print(
        len(metrics),
        "universities,",
        sum("graduates" in m for m in metrics.values()),
        "with outcomes",
    )
