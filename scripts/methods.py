"""Parse the 14 university tables for 方式別ランク from the November 2026 edition.
Run python scripts/methods.py PATH_TO_PDFS with PyMuPDF installed.
"""

import json
import re
import sys
import unicodedata
from bisect import bisect_right
from collections import defaultdict
from pathlib import Path

import fitz

DATA = Path(__file__).resolve().parents[1] / "data"


def norm(s):
    return unicodedata.normalize("NFKC", s).strip()


def page_rows(page, public):
    rows = defaultdict(lambda: [""] * 8)
    # Partition by character origins as adjacent columns can share one PDF text span.
    cols = (
        [66, 79, 111, 179, 200, 269, 280] if public else [81, 113, 168, 185, 205, 230]
    )
    doc = page.get_text("rawdict", flags=fitz.TEXT_INHIBIT_SPACES)
    head = ""
    for block in doc["blocks"]:
        for line in block.get("lines", []):
            for span in line["spans"]:
                for ch in span["chars"]:
                    x, y = ch["origin"]
                    if not 93 < y < 799:
                        head += ch["c"]
                        continue
                    side = x >= 300
                    if side:
                        x -= 274.32
                    row = rows[side, round(y)]
                    row[bisect_right(cols, x)] += ch["c"]
    if (
        "2027年度入試難易予想一覧表" not in norm(head)
        or "方式別ランク" not in head
        or "11月現在" not in head
    ):
        raise ValueError(head)
    for coord, row in sorted(rows.items()):
        if not public:
            uni, fac, major, n, score, pattern, points, _ = row
            row = [uni, "", fac, major, pattern, points, n, score]
        yield row


def parse(folder):
    for series in "ks":
        for region in range(1, 8):
            file = folder / f"h_dai_{series}0{region}.pdf"
            with fitz.open(file) as pdf:
                for page in pdf:
                    uni = fac = phase = None
                    for (
                        name,
                        term,
                        faculty,
                        major,
                        pattern,
                        points,
                        n,
                        score,
                    ) in page_rows(page, series == "k"):
                        if name:
                            uni = name + "大学"
                            fac = phase = None
                        if faculty:
                            fac = faculty
                            phase = term
                        if not uni or not fac or (series == "k" and not phase):
                            raise ValueError((uni, fac, phase, file, page))
                        yield [
                            uni,
                            fac,
                            norm(major),
                            norm(phase or ""),
                            norm(pattern),
                            norm(points),
                            norm(n),
                            norm(score),
                            file.name,
                            page.number + 1,
                        ]


FACULTIES = dict(
    line.split()
    for line in """総合文系 総合入試文系
総合理系 総合入試理系
ソフト情報 ソフトウェア
情報データ 情報・データ
社シス経営 社会シス経営
教育夜間 教育－夜
芸術・観光 芸術文化・観光
経済マネ 経済・マネジメント
国際－夜 国際地域－夜
リベラル グローバル・リベラル
コミュ政策 コミュニティ
心理福祉 心理・福祉
宇宙半導体 宇宙・半導体工
国際政経 国際政治経済
ネット情報 ネットワーク
モチベ行動 モチベーション
国際イブ 国際－イブニング
スポ文化 スポーツ文化
スポマネ スポーツマネ
コミュ福祉 コミュニティ
バイオ化学 バイオ・化学
栄養子ども 栄養・子ども
建築都市デ 建築・都市デザイン
グローコミ グローバルコミュ
グロー地域 グローバル地域文化
心理社福 心理・社会福祉
健康・スポ 健康スポーツ
医療マネ 医療福祉マネ
総政－徳島 総合政策（徳島）
総政－香川 総合政策（香川）
保福－徳島 保健福祉（徳島）
保福－香川 保健福祉（香川）
経済－福岡 経済（福岡）
経済－兵庫 経済（兵庫）
経営－福岡 経営（福岡）
経営－東京 経営（東京）""".splitlines()
)


def expand(name, options, fallback=None):
    if name in options:
        return name
    candidates = [t for t in options if t.startswith(name)]
    if len(candidates) == 1:
        return candidates[0]
    if fallback in options:
        return fallback
    raise ValueError((name, candidates))


def reconcile(rows):
    schools = json.loads((DATA / "schools.json").read_bytes())
    regions = defaultdict(dict)
    for u in schools:
        regions[u["source"].split("#")[0].split("/")[-1][2:]][u["ja"][:-2]] = u
    for name, f, m, phase, pat, pts, n, score, fn, page in rows:
        options = regions[fn[2:]]
        u = options[
            expand(
                name[:-2],
                options,
                "ノートルダム清心女子" if name == "ノートル清心女大学" else None,
            )
        ]
        faculty = expand(f, dict(u["faculties"]), FACULTIES.get(f))
        yield [u["id"], faculty, m, phase, pat, pts, n, score, fn, page]


def compile_methods(records, resolve):
    out = {}
    seen = set()
    for uid, fac, raw, term, pat, pts, n, score, file, page in records:
        key = (uid, fac, raw, term)
        if (
            key in seen
            or term not in ("", "前", "中", "後", "別")
            or bool(term) != file.startswith("h_dai_k")
        ):
            raise ValueError(key)
        seen.add(key)
        if not pts and not score:
            raise ValueError(key)
        subjects = None if n == "-" else int(n)
        hensachi = score or None
        if score and score != "BF":
            hensachi = float(score)
            if not 35 <= hensachi <= 75 or hensachi % 2.5:
                raise ValueError(key)
        common = None
        if pts:
            m = re.fullmatch(r"(\d+)/(\d+)\((\d+)\)", pts)
            if not m:
                raise ValueError(key)
            b, t, p = map(int, m.groups())
            # Percentages are published independently; examples like 22/40 (54%) are rounded.
            if not (
                0 < b <= t
                and 0 < p <= 100
                and abs(b - t * p / 100) <= max(0.501, t * 0.01)
            ):
                raise ValueError((key, pts))
            common = [b, t, p]
        idx, ko, track = resolve(uid, fac, raw, term)
        target = out.setdefault(uid, [file, []])
        if target[0] != file:
            raise ValueError(uid)
        target[1].append(
            [
                fac,
                raw,
                term,
                subjects,
                hensachi,
                pat,
                common,
                page,
                idx,
                ko or "",
                track or "",
            ]
        )
    return {"year": 2027, "asOf": "2026-11", "schools": out}


def save(data):
    with (DATA / "methods.json").open("w", encoding="utf-8") as f:
        f.write('{"year":2027,"asOf":"2026-11","schools":{\n')
        f.write(
            ",\n".join(
                '"'
                + k
                + '":'
                + json.dumps(v, ensure_ascii=False, separators=(",", ":"))
                for k, v in sorted(data["schools"].items())
            )
        )
        f.write("\n}}\n")


if __name__ == "__main__":
    from method_names import resolve

    save(compile_methods(reconcile(parse(Path(sys.argv[1]))), resolve))
