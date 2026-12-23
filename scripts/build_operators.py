"""Read legal operators from MEXT's FY2025 directory (B9), keyed only by school code."""

import json
import sys
import unicodedata
from pathlib import Path

from build_profiles import CSV, DATA, DIGESTS, ROOT, source
from openpyxl import load_workbook


def extract(folder):
    folder.mkdir(exist_ok=True, parents=True)
    codes = {
        p["code"] for p in json.loads((DATA / "profiles.json").read_bytes()).values()
    }
    operators = {}
    for part in DIGESTS:
        if part == CSV:
            continue
        book = load_workbook(source(folder, part), read_only=True, data_only=True)
        try:
            for sheet in book:
                rows = list(sheet.iter_rows(max_row=9, max_col=2, values_only=True))
                code = rows[4][1]
                if code not in codes:
                    continue
                if (rows[3][1], rows[7][1]) != (
                    "学校コード",
                    "設置者",
                ) or code in operators:
                    raise ValueError(f"Unexpected operator entry {code}")
                operator = unicodedata.normalize("NFKC", str(rows[8][1] or "")).strip()
                if operator and operator not in {"-", "―"}:
                    operators[code] = operator
        finally:
            book.close()
    return operators


if __name__ == "__main__":
    records = extract(
        Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / ".cache" / "mext"
    )
    (DATA / "operators.json").write_text(
        json.dumps(records, ensure_ascii=False, indent=1, sort_keys=True) + "\n",
        encoding="utf8",
    )
    print("Verified operators", len(records))
