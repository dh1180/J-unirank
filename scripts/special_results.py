"""Import 2026 school recommendation and comprehensive selection from Kei-Net.

Save https://www.keinet.ne.jp/exam/past/result/{suisen,sougou}/{national,private}/
under DIR/{route}/{sector}.html and each university linked by those indices under
DIR/{route}/{sector}/NNNN.html. Run python scripts/special_results.py DIR.

Same rows as results.py with two additional slots: [10] is capacity (including
the source's 若干, i.e. a small unspecified number), [11] is null for suisen or
[entry, first applicants, first examinees, first admissions] for sougou.
For sougou the main figures [3:6] mean applicants, second-round examinees and
second-round admissions for public schools, and final-round applicants,
examinees and admissions for private schools. No stage is used as a fallback
for any other stage. There are no published ratios or minimum scores here.
"""

import json
import re
import sys
from pathlib import Path
from unicodedata import normalize

from method_names import _translate, resolve
from results import DATA, RENAMED, expand, index, match_school, number, release, tables

TOTALS = {
    "suisen": {"national": 173, "private": 519},
    "sougou": {"national": 120, "private": 537},
}
NAMES = {"suisen": "学校推薦型選抜", "sougou": "総合型選抜"}
YEARS = ["2026年度", "2025年度"]
COUNTS = ["志願", "受験", "合格"]
HEADERS = {
    "suisen": ["学科・専攻", "方式", *YEARS] + ["募集", *COUNTS] * 2,
    "national": ["学科", "専修・コース", "方式", *YEARS]
    + ["募集", "志願", "第１次合格", "第２次受験", "第２次合格"] * 2,
    "private": ["学科", "専攻・コース", "方式", *YEARS]
    + ["募集", "エントリー", "第１次選考", "最終選考"] * 2
    + COUNTS * 4,
}
# Use established phrases. Keep the original if a named program cannot be
# translated in full, as with the admission method labels in method_names.
GLOSSARY = """
学校推薦型=학교추천형 学校推薦=학교추천 推薦=추천 指定校制=지정교제 指定校=지정교 公募制=공모제 公募=공모
一般公募=일반공모 附属校=부속학교 付属校=부속학교 連携校=연계학교 協定校=협정학교 自己推薦=자기추천
高大連携=고교·대학연계 高大接続=고교·대학연계 調査書=학생부 専願=단독지원 併願=복수지원 スポーツ=스포츠
アスリート=운동선수 自由選抜=자유선발 自由=자유 自己表現=자기표현 自己アピール=자기소개 活動実績=활동실적
総合型=종합형 含む=포함 探究=탐구 探求=탐구 課題=과제 自己=자기 実業=실업계 育成=육성 特色=특색
学習成果=학습성과 大学理念=대학이념 基礎力=기초역량 学力=학력 主体性=주도성 適性=적성 専攻=전공
基礎学力=기초학력 学力試験=학력시험 段階=단계 制=제 奨学生=장학생 特別奨学生=특별장학생 テスト=테스트
運用能力=활용능력 外部検定=외부검정 社会人=사회인 卒業生=졸업생 帰国生=귀국학생 創造=창조
基礎学力検査=기초학력검사 特別枠=특별전형 奨学金=장학금 専門高校=전문고교 高校=고교
女子枠=여학생전형 女子=여학생 適性検査=적성검사 併設校=병설학교 併設高校=병설고교
授業体験=수업체험 体験授業=체험수업 特定教科=특정교과 共通テスト課す=공통테스트필수
共通テスト課さない=공통테스트미요구 県内枠=현내전형 同窓生=동문 子女=자녀 ファミリー=가족
プレゼンテーション=발표 教員養成=교원양성 文化活動=문화활동 アサーティブ=어서티브 未来教育=미래교육
母子家庭進学支援=모자가정진학지원 オープンキャンパス=오픈캠퍼스 普通高校=일반고교
知識=지식 基礎教養=기초교양 キャリアビジョン=진로비전 自主自律=자주자율 院友子弟=동문자녀
活動評価=활동평가 国際活躍=국제활동 附属高校=부속고교 探究活動=탐구활동 課外活動=과외활동
西南学院高校=세이난가쿠인고교 西南女学院高校=세이난조가쿠인고교 項=항 学びの計画=학업계획
強化=강화 入学試験=입학시험 リエゾン=리에종 クラブ=동아리 活動=활동 文化=문화 社会=사회
学園高校=학원고교 独自方式=독자방식 学校長=학교장 卒業生子女=졸업생자녀
同窓=동문 「志」=「뜻」 Uターン=U턴 学校型=학교형 県内=현내 実践=실천 特性=특성
アクティブ・ラーニング=능동학습 種目=종목 自由応募=자유지원 事前体験=사전체험 附属優先=부속교우선
専門課程=전문과정 沖縄=오키나와 表現力=표현력 ディスカバリー=디스커버리 キャリアデザイン=진로설계
他大学併願可能=타대학복수지원가능 独・仏・中・西・朝語=독일어·프랑스어·중국어·스페인어·한국어
チャレンジ=도전 プレゼン=발표 姉妹校=자매교 体験=체험 内部=내부 商業科=상업과 その他=기타
面接なし=면접없음 運動選手=운동선수 クリエイティブ=창의 モノづくり=제작 レポート=보고서
アピール=어필 模試結果=모의고사결과 学費免除=학비면제 商工系=상공계열 公務員=공무원
グループワーク=그룹활동 学習=학습 市内枠=시내전형 宮崎県=미야자키현 就職希望=취업희망
課題提示=과제제시 キリスト教信者=기독교신자
系列校=계열교 キリスト者=기독교인 学業成績=학업성적 同窓会=동문회 第一高校=제일고교
次募集=차모집 優先=우선 子弟=자녀 付属高校=부속고교 復興=복구 課題遂行=과제수행
参加=참여 セミナー=세미나 事前課題=사전과제 講義受講=강의수강 学際=학제 バランス=균형
貢献=공헌 ワークショップ=워크숍 及び=및 情報科=정보과 学科=학과 総合学科=종합학과
県外=현외 教育=교육 高等学校=고등학교 合格=합격 短期=단기 自己PR=자기PR
"""
_TERMS = dict(pair.split("=") for pair in GLOSSARY.split())
_TOKEN = re.compile("|".join(sorted(_TERMS, key=len, reverse=True)))


def translate_method(raw):
    text = normalize("NFKC", raw)
    translated = _translate(_TOKEN.sub(lambda m: " " + _TERMS[m[0]] + " ", text))
    if re.search(r"[ぁ-ヿ一-龯]", translated):
        return ""
    translated = re.sub(r"제 (?=[0-9IVX])", "제", translated)
    translated = re.sub(r"([0-9IVX]) (기|단계|차모집|항)\b", r"\1\2", translated)
    return re.sub(r"(\w) (형|제)\b", r"\1\2", translated)


def major_name(sid, faculty, major, course, translations):
    label = normalize("NFKC", "-".join(filter(None, [major, course])))
    if label in ("総合教育科学", "健康総合科学"):
        return {"総合教育科学": "종합교육과학", "健康総合科学": "건강종합과학"}[label]
    if not label:
        return ""
    # Course names already occupy a dedicated column here. Do not split one
    # into a method code, or use a forecast result as a historical value.
    _, ko, suffix = resolve(sid, faculty, label, "", historical=True)
    return translations.get(label, "") or (ko if not suffix else "")


def outcomes(path, name, phase, sector):
    layout = "suisen" if phase == "suisen" else sector
    labels, width = {"suisen": (2, 4), "national": (3, 5), "private": (3, 8)}[layout]
    # Some university pages already carry the new name, while the directory
    # still keeps the 2026 name. Restrict both to the same reviewed identity.
    title = f" {NAMES[phase]} 入試結果"
    alternate = RENAMED.get(name, name) + title
    for faculty, headers, table in tables(path, name + title, alternate=alternate):
        if headers != HEADERS[layout]:
            raise ValueError(f"Unexpected table {path}: {headers}")
        for row in expand(table, labels + width * 2, labels):
            values = row[labels : labels + width]
            capacity = values[0] if values[0] == "若干" else number(values[0])
            counts = [number(v) for v in values[1:]]
            if any(v is not None and not isinstance(v, int) for v in counts):
                raise ValueError(f"Unexpected count {path}: {row}")
            if capacity is None and all(v is None for v in counts):
                continue
            if layout == "suisen":
                unit, method = row[:labels]
                course = ""
                extra = None
                main = counts
            else:
                unit, course, method = row[:labels]
                if layout == "national":
                    applied, first_passed, examined, admitted = counts
                    main = [applied, examined, admitted]
                    extra = [None, None, None, first_passed]
                else:
                    extra, main = counts[:4], counts[4:]
            yield faculty, unit, course, method, main, capacity, extra


def build(folder):
    schools = {s["ja"]: s for s in json.loads((DATA / "schools.json").read_bytes())}
    history = json.loads((DATA / "history.json").read_bytes())
    translations = json.loads((DATA / "majors.json").read_bytes())
    records = {}
    for phase, sizes in TOTALS.items():
        for sector, count in sizes.items():
            links = index(folder / phase, sector, route=phase, expected=count)
            for code, name in links.items():
                source = f"{sector}/{code}"
                rows = list(
                    outcomes(folder / phase / f"{source}.html", name, phase, sector)
                )
                if not rows:
                    continue
                sid = match_school(schools, history, source, name)["id"]
                path, items = records.setdefault(sid, [source, []])
                if path != source:
                    raise ValueError(f"Different school identifiers: {name}")
                for faculty, unit, course, method, main, capacity, extra in rows:
                    raw = " / ".join(filter(None, [unit, course, method]))
                    major = major_name(sid, faculty, unit, course, translations)
                    items.append(
                        [
                            faculty,
                            raw,
                            phase,
                            *main,
                            None,
                            None,
                            major,
                            translate_method(method),
                            capacity,
                            extra,
                        ]
                    )
    return release(records, history)


if __name__ == "__main__":
    data = build(Path(sys.argv[1]))
    (DATA / "special.json").write_text(
        json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n",
        encoding="utf-8",
    )
