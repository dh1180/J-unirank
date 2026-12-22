"""Build registered addresses (MEXT provisional 2026-05-01) and FY2025 locations and intake.

Requires openpyxl 3.1.5 for this import only. Run python scripts/build_profiles.py
optionally passing an existing folder of the source files as the first argument.
No geocoding or fuzzy matching. The FY2025 total is worksheet N323 under 学部,
covering day and night admission capacity and excluding transfers, graduate
programs and the separately tabulated correspondence courses.
"""

import csv
import json
import re
import sys
import unicodedata
from hashlib import sha256
from pathlib import Path
from urllib.request import urlopen

from openpyxl import load_workbook

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
REGISTER = "https://www.mext.go.jp/b_menu/toukei/mext_01087.html"
DIRECTORY = "https://www.mext.go.jp/a_menu/koutou/ichiran/mext_00050.html"
CSV = "20260825-mxt_chousa01-000011635_6.csv"
DIGESTS = {
    CSV: "cfe73c8cfc96e442ff4f6728343975cc46676f6a2fc07137cde101ac3096e000",
    "01": "489477827f158246d74d5f266e2473cf7ee2aac952900b86ab46a426b49ab24d",
    "02": "a62522ffaf104031dfafc0c804d7aaf8d39836b2f8f678b49c97da1c9c33a1eb",
    "03-1": "e725706109debd01bd5b3e2a2a535892f35435ae60478688baedda92f43cb1b5",
    "03-2": "823e1e1c7b3186454cc271dd60a025f3aef5e40daa984de9a1c94cf7d3e94b50",
    "03-3": "0540fd944b2a963b4dea558031349b13e4c8ef0837634d969c2024cd36f3a27b",
    "03-4": "aa6aee160266f7ddc77dcd26f5fd3e753f2247385f4c13736578743cfae3cba4",
    "03-5": "7ea2128ffedec46e7baf55042b745612e0ea406963a8d436692560fe5bbe826b",
    "03-6": "b3cd74fef7f1e8eee8350717cb06456e58d897a3c4b879da57e19747c5112137",
    "03-7": "2fc2d43fb24e78662dc6d9e7da9266829c53c7d512dc74085b038901b7eeef5c",
    "03-8": "a2b7aa059540da6cd0d107bd53a5c93003e91fbe8bd60cb46d881dd3a4162fbe",
}


def source(folder, part):
    day = "20261021" if part == "03-2" else "20260620"
    file = CSV if part == CSV else f"{day}-mxt_daigakuc01-000050331_{part}.xlsx"
    path = folder / file
    if not path.is_file():
        with urlopen("https://www.mext.go.jp/content/" + file, timeout=60) as response:
            content = response.read()
        if sha256(content).hexdigest() != DIGESTS[part]:
            raise ValueError(f"Source changed. Inspect {file} before updating.")
        path.write_bytes(content)
    if sha256(path.read_bytes()).hexdigest() != DIGESTS[part]:
        raise ValueError(f"Check the downloaded source file {file}")
    return path


def postal(value):
    digits = re.sub(r"\D", "", unicodedata.normalize("NFKC", str(value)))
    return digits[:3] + "-" + digits[3:] if len(digits) == 7 else ""


def register(folder):
    catalog = {
        row["ja"]: row for row in json.loads((DATA / "schools.json").read_bytes())
    }
    profiles = {}
    with source(folder, CSV).open(encoding="utf-8-sig", newline="") as f:
        records = csv.reader(f)
        next(records)
        fields = next(records)
        if fields[:2] != ["学校コード", "学校種"] or fields[5:8] != [
            "学校名",
            "学校所在地",
            "郵便番号",
        ]:
            raise ValueError("MEXT register layout changed")
        for row in records:
            if row[1] != "F1(大学)" or row[4] != "1(本)" or row[9]:
                continue
            name = row[5]
            if name not in catalog:
                continue
            school = catalog[name]
            if not row[6].startswith(school["pref"]) or school["type"][0] != row[3][2]:
                raise ValueError(f"Inconsistent school record {name}")
            if name in profiles or not postal(row[7]):
                raise ValueError(f"Duplicate or incomplete record {name}")
            profiles[name] = {
                "code": row[0],
                "address": row[6],
                "postalCode": postal(row[7]),
                "source": REGISTER,
                "campuses": [],
                "capacity": None,
                "campusSource": DIRECTORY,
            }
    return profiles


def supplement(path, by_code, seen):
    book = load_workbook(path, read_only=True, data_only=True)
    try:
        for sheet in book:
            rows = [None, *sheet.iter_rows(max_row=323, max_col=14, values_only=True)]
            code = rows[5][1]
            if code not in by_code:
                continue
            if code in seen:
                raise ValueError(f"Duplicate MEXT school code {code}")
            seen.add(code)
            profile = by_code[code]
            if (rows[4][1], rows[11][1], rows[12][1], rows[12][6]) != (
                "学校コード",
                "学部・研究科所在地（キャンパス名など）",
                "名称",
                "所在地",
            ):
                raise ValueError(f"Location schema changed for {code}")
            for row in rows[13:63]:
                label = str(row[1] or "").strip().replace("_x000D_", "")
                address = str(row[8] or "").strip().replace("_x000D_", "")
                if (
                    not label
                    or label in ("-", "－", "―")
                    or not address
                    or not postal(row[6])
                ):
                    continue
                location = {
                    "label": label,
                    "address": address,
                    "postalCode": postal(row[6]),
                }
                if location not in profile["campuses"]:
                    profile["campuses"].append(location)
            if (rows[220][1], rows[221][11], rows[222][13], rows[323][3]) != (
                "学部",
                "入学定員",
                "計",
                "合計",
            ):
                raise ValueError(f"Capacity schema changed for {code}")
            total = rows[323][13]
            if isinstance(total, int) and total > 0:
                amounts = [r[13] for r in rows[223:323] if isinstance(r[13], int)]
                if total != sum(amounts):
                    raise ValueError(f"Capacity sum mismatch for {code}")
                profile["capacity"] = total
    finally:
        book.close()


def main(folder):
    folder.mkdir(parents=True, exist_ok=True)
    profiles = register(folder)
    by_code = {v["code"]: v for v in profiles.values()}
    seen = set()
    for part in DIGESTS:
        if part != CSV:
            supplement(source(folder, part), by_code, seen)
            print(part, len(seen), flush=True)
    print(
        "Addresses",
        len(profiles),
        "capacities",
        sum(p["capacity"] is not None for p in profiles.values()),
        "named location records",
        sum(len(p["campuses"]) for p in profiles.values()),
    )
    (DATA / "profiles.json").write_text(
        json.dumps(profiles, ensure_ascii=False, sort_keys=True, indent=1) + "\n",
        encoding="utf-8",
    )


if __name__ == "__main__":
    main(Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / ".cache" / "mext")
