"""Import the 2026 general selection outcomes, separate from the 2027 forecast.

Requires lxml for import only. Run python scripts/results.py DIR with local copies:
  https://www.keinet.ne.jp/exam/past/result/ippan/{national,private}/
    -> DIR/{national,private}.html and linked DIR/{national,private}/NNNN.html
  https://www.keinet.ne.jp/exam/past/score/2026/national/index.html
    -> DIR/score/national.html and linked DIR/score/national/NNNN.html

Per school: [source path without extension, rows]. Per row: [faculty, original
unit/method, schedule or type, applied, examined, admitted, published ratio,
[minimum, possible points, average, maximum] or null, Korean major, Korean method].
Missing numbers stay null. Original Japanese labels remain searchable.
A published ratio normally uses examinees, or applicants when examinees are
unavailable. Never infer capacity or compare results across different routes.
"""

import json
import re
import sys
from collections import defaultdict
from pathlib import Path
from unicodedata import normalize

from lxml import html
from method_names import _translate, resolve

DATA = Path(__file__).resolve().parents[1] / "data"
# Verified by old and new name at https://search.keinet.ne.jp/{school number}/.
# A campus with no corresponding 2027 entry retains its historical identity.
RENAMED = {
    "札幌大谷大学": "札幌芸術大学",
    "富士大学": "いわて富士大学",
    "仙台白百合女子大学": "仙台白百合大学",
    "東京純心大学": "東京純心看護大学",
    "東京福祉大学": "開智大学",
    "新潟薬科大学": "新潟科学大学",
    "岐阜保健大学": "日本保健大学",
    "武庫川女子大学": "武庫川大学",
    "広島女学院大学": "ＹＩＣ学院大学",
    "活水女子大学": "活水大学",
}
SECTORS = {"national": 179, "private": 567}


def index(folder, sector, scores=False, *, route="ippan", expected=None):
    series = "score/2026" if scores else f"result/{route}"
    href = re.compile(rf"/exam/past/{series}/{sector}/(\d{{4}})\.html")
    root = html.fromstring((folder / f"{sector}.html").read_text("utf-8"))
    links = {}
    for a in root.xpath("//a[@href]"):
        match = href.fullmatch(a.get("href"))
        if match:
            code = match[1]
            links[code] = a.text_content().strip() + "学"
    if len(links) != (expected or SECTORS[sector]):
        raise ValueError(f"Unexpected release of {sector} {series} directory")
    return links


def tables(path, title, *, alternate=None):
    root = html.fromstring(path.read_text("utf-8"))
    if root.xpath("normalize-space(//h1)") not in (title, alternate):
        raise ValueError(f"Unexpected university or edition: {path}")
    for table in root.xpath("//table[thead]"):
        faculty = table.xpath("normalize-space(preceding::h2[1])")
        headers = [th.text_content().strip() for th in table.xpath("thead/tr/th")]
        if (
            not faculty
            and "合格最高点" in title
            and not table.xpath("tbody/tr/td[normalize-space()='総合']")
        ):
            continue  # No published scores.
        # Doho publishes program-independent routes (e.g. １期Ａ３科目型)
        # under a blank heading. Its whole-university total is a separate table.
        no_faculty = title == "一般選抜 入試結果（同朋大）" and path.name == "2449.html"
        if not faculty and not no_faculty:
            raise ValueError(f"Missing faculty in {path}")
        yield faculty, headers, table


def expand(table, width, labels=None):
    """Unroll row labels. Never duplicate one shared number across programs."""
    active = {}
    for tr in table.xpath("tbody/tr"):
        if tr.get("class") == "-orange":
            if tr[0].text_content().strip() not in ("日程計", "計") or active:
                raise ValueError("Unexpected subtotal")
            continue
        cells = iter(tr.xpath("td"))
        row = []
        for i in range(width):
            if i in active:
                value, left = active.pop(i)
            else:
                cell = next(cells, None)
                if cell is None or cell.get("colspan", "1") != "1":
                    raise ValueError(f"Unexpected row layout {tr.text_content()}")
                value = cell.text_content().strip()
                left = int(cell.get("rowspan", "1"))
                if labels is not None and i >= labels and left > 1:
                    raise ValueError(f"Unexpected shared value {tr.text_content()}")
            if left > 1:
                active[i] = (value, left - 1)
            row.append(value)
        if next(cells, None) is not None:
            raise ValueError(f"Unexpected column {tr.text_content()}")
        yield row
    if active:
        raise ValueError("Incomplete span")


def number(raw):
    if raw in ("", "-", "－"):
        return None
    value = raw.replace(",", "")
    if not re.fullmatch(r"\d+(?:\.\d+)?", value):
        raise ValueError(raw)
    return float(value) if "." in value else int(value)


def match_school(schools, history, source, name):
    school = schools.get(RENAMED.get(name, name))
    if school is None:
        key = "history" + source.split("/")[1]
        school = history.get(key)
        if not school or school["id"] != key or school["ja"] != name:
            raise ValueError(f"Unknown historical university: {source}, {name}")
    # Tohoku Koeki transitioned to public control on 2026-04-01,
    # after the historical private admissions round (source 2085).
    transitioned = source == "private/2085" and name == "東北公益文科大学"
    if (school["type"] == "私立") != source.startswith("private/") and not transitioned:
        raise ValueError(f"Inconsistent university: {source}, {name}")
    return school


def release(records, history):
    archive = {sid: school for sid, school in history.items() if sid in records}
    labels = json.loads((DATA / "faculties.json").read_bytes())
    labels.update(json.loads((DATA / "past-faculties.json").read_bytes()))
    names = sorted({r[0] for _, rows in records.values() for r in rows if r[0]})
    return {
        "year": 2026,
        "schools": records,
        "archive": archive,
        "faculties": {name: labels[name] for name in names},
    }


def outcomes(path, name, public):
    title = f"一般選抜 入試結果（{name[:-1]}）"
    labels = ["学科", "日程"] if public else ["学科"]
    columns = ["志願者", "受験者", "合格者", "倍率"]
    expected = labels + ["2026年度", "2025年度", "志願者前年比"] + columns * 2
    for faculty, headers, table in tables(path, title):
        if not headers[0] and faculty.endswith("大学計"):
            continue
        if headers != expected:
            raise ValueError(f"Unexpected results table {path}: {headers}")
        # The source marks second-round private recruitment with a suffix ２.
        if not public:
            late = "２" if faculty.endswith("２") else ""
            faculty = faculty.removesuffix("２")
            route = "共通テ" if faculty.endswith("共通テ") else "一般"
            faculty = faculty.removesuffix("共通テ")
        for row in expand(table, len(labels) + 9, len(labels)):
            if not faculty and not row[0]:
                continue
            method = row[1] if public else route + late
            counts = [number(x) for x in row[len(labels) : len(labels) + 4]]
            if any(x is not None and not isinstance(x, int) for x in counts[:3]):
                raise ValueError(f"Invalid count {path}: {row}")
            if any(x is not None for x in counts):
                yield [faculty, row[0], method, *counts]


def total_scores(path, name):
    title = f"2026年度 {name} 合格最高点・最低点・平均点一覧"
    scores = defaultdict(list)
    for faculty, headers, table in tables(path, title):
        if headers != [
            "学科",
            "日程",
            "区分",
            "配点",
            "最高点",
            "最低点",
            "平均点",
            "備考",
        ]:
            raise ValueError(f"Unexpected score table {path}: {headers}")
        for unit, phase, kind, full, high, low, avg, note in expand(table, 8, 3):
            if kind != "総合" or note:
                continue
            total, minimum, average, maximum = map(number, (full, low, avg, high))
            if not total or all(n is None for n in (minimum, average, maximum)):
                continue
            known = [n for n in (minimum, average, maximum, total) if n is not None]
            if known[0] <= 1 or sorted(known) != known:
                continue
            scores[(faculty, unit, phase)].append([minimum, total, average, maximum])
    return {k: v[0] for k, v in scores.items() if len(v) == 1}


def build(folder):
    schools = {s["ja"]: s for s in json.loads((DATA / "schools.json").read_bytes())}
    history = json.loads((DATA / "history.json").read_bytes())
    translations = json.loads((DATA / "majors.json").read_bytes())
    records = {}
    scores = index(folder / "score", "national", scores=True)
    for sector in SECTORS:
        public = sector == "national"
        for code, name in index(folder, sector).items():
            source = f"{sector}/{code}"
            rows = list(outcomes(folder / f"{source}.html", name, public))
            if not rows:
                continue
            school = match_school(schools, history, source, name)
            if school["id"] in records:
                raise ValueError(f"Inconsistent university: {source}, {name}")
            points = {}
            if public:
                if scores[code] != name:
                    raise ValueError(f"Score directory mismatch: {source}")
                points = total_scores(folder / "score" / f"{source}.html", name)
            if len({tuple(row[:3]) for row in rows}) != len(rows):
                raise ValueError(f"Duplicate method within {source}")
            for row in rows:
                faculty, raw, method = row[:3]
                _, major_ko, method_ko = resolve(
                    school["id"],
                    faculty,
                    normalize("NFKC", raw),
                    method[0] if public else "",
                    historical=True,
                )
                if not faculty:
                    major_ko = ""
                    method_ko = _translate(normalize("NFKC", raw))
                elif not major_ko:
                    # An exact name translation does not establish a cross-year link.
                    major_ko = translations.get(normalize("NFKC", raw), "")
                row.extend([points.get((faculty, raw, method)), major_ko, method_ko])
            records[school["id"]] = [source, rows]
    return release(records, history)


if __name__ == "__main__":
    results = build(Path(sys.argv[1]))
    (DATA / "results.json").write_text(
        json.dumps(results, ensure_ascii=False, separators=(",", ":")) + "\n",
        encoding="utf-8",
    )
