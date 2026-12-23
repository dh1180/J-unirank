"""Build data/tuition.json using Python and Poppler's pdftotext.

Run python scripts/build_tuition.py [optional-local-source.pdf].
MEXT 公立大学基礎データ, FY2025 学生納付金調査結果, pp. 1–2, 大学昼間部 only.
https://www.mext.go.jp/a_menu/koutou/kouritsu/detail/1284429.htm
Annual undergraduate tuition in yen. Excludes exam, admission and practice fees.
"""

import json
import re
import subprocess
import sys
from hashlib import sha256
from pathlib import Path
from urllib.request import urlopen

DATA = Path(__file__).resolve().parents[1] / "data"
SOURCE = "https://www.mext.go.jp/a_menu/koutou/kouritsu/detail/20260309-ope_dev02-1.pdf"
DIGEST = "664cd8263958a70812fc7fd1cced6f3852cbfd1ad8abb4e29aff4a329306c130"
# Number, school, exam fee, local and non-local admission fees, annual tuition.
ROW = re.compile(r"^\s*\d+\s+(\S+)(?:\s+\d{2,3},\d{3}){3}\s+(\d{3},\d{3})\b")


def extract(text, public_names):
    daytime, boundary, _ = text.partition("98大学平均値")
    if "2025年度：大学昼間部" not in daytime or not boundary:
        raise ValueError("Expected FY2025 undergraduate daytime table")
    records = {}
    for line in daytime.splitlines():
        match = ROW.match(line)
        if not match:
            continue
        name, tuition = match.groups()
        if name not in public_names or name in records:
            raise ValueError(f"Unmatched or duplicate public university: {name}")
        low = high = int(tuition.replace(",", ""))
        # Only Yokohama lists a different tuition rate for its medical degree.
        if name == "横浜市立大学":
            if "授業料：医学部医学科573,000円" not in line or low != 557400:
                raise ValueError("Unexpected medical tuition note")
            high = 573000
        records[name] = {"low": low, "high": high}
    if (
        len(records) != 98
        or round(sum(r["low"] for r in records.values()) / 98) != 536520
    ):
        raise ValueError("Count or mean disagrees with MEXT's daytime table")
    return records


def build(pdf):
    if sha256(pdf).hexdigest() != DIGEST:
        raise ValueError("Review MEXT PDF before importing a changed source")
    text = subprocess.check_output(
        ["pdftotext", "-f", "1", "-l", "2", "-layout", "-enc", "UTF-8", "-", "-"],
        input=pdf,
    ).decode("utf8")
    schools = json.loads((DATA / "schools.json").read_bytes())
    return extract(text, {s["ja"] for s in schools if s["type"] == "公立"})


if __name__ == "__main__":
    if len(sys.argv) > 1:
        source = Path(sys.argv[1]).read_bytes()
    else:
        with urlopen(SOURCE, timeout=60) as response:
            source = response.read()
    rows = build(source)
    (DATA / "tuition.json").write_text(
        json.dumps(rows, ensure_ascii=False, sort_keys=True, indent=1) + "\n",
        encoding="utf8",
    )
    print("Verified public university tuition records", len(rows))
