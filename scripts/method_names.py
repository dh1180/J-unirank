"""Link 2027 Kei-Net method labels to existing units in the same school/faculty.

The private tables concatenate an often abbreviated subject with an exam code.
Resolve aliases only within one faculty, keep the original text in the caller,
and never guess a unit from its rank, score, or row position.
"""

import json
import re
from collections import defaultdict
from pathlib import Path
from unicodedata import normalize

_DATA = Path(__file__).resolve().parents[1] / "data"
_UNITS = json.loads((_DATA / "units.json").read_bytes())
_MAJORS = json.loads((_DATA / "majors.json").read_bytes())
_FACULTIES = json.loads((_DATA / "faculties.json").read_bytes())
_INDEX = defaultdict(dict)
for _school, _rows in _UNITS.items():
    for _i, (_faculty, _major, *_rest) in enumerate(_rows):
        _INDEX[_school, _faculty][normalize("NFKC", _major or "")] = _i


# Preserve numerical codes: "3" alone does not specify subjects or exams.
_GLOSSARY = """
共通テスト=공통테스트 共テ=공통테스트 全学部=전학부 全学=전학부 学部別=학부별 学科別=학과별
一般選抜=일반선발 一般=일반 個別学力検査=개별학력검사 個別テスト=개별시험 個別=개별 全国=전국
地方=지방 地区=지구 地域枠=지역전형 地域医療枠=지역의료전형 一般枠=일반전형 全国枠=전국전형
前期=전기 中期=중기 後期=후기 前中期=전·중기 中後期=중·후기 前後=전·후기 前中=전·중기 中後=중·후기
前=전기 中=중기 後=후기 併用=병용 併=병용 単独=단독 単=단독 方式=방식 日程=일정
入試=입시 受験=응시 科目=과목 教科=교과 期=기 月=월 日=일 学部=학부 学科=학과 系統別=계열별
文科系=문과 理科系=이과 文系=문과 理系=이과 文理=문·이과 文=문과 理=이과 理数=이수계열
英検=에이켄 英語外部=외부영어시험 英外=외부영어시험 英資=영어자격 英語=영어 英=영어
外部=외부 資格=자격 技能=기능 検定=검정 得意=강점과목 選択=선택 数学=수학 数=수학 国語=국어 国=국어
情報=정보 情=정보 理科=과학 物理=물리 化学=화학 生物=생물 地学=지구과학 地歴=지리·역사 地公=지리·역사·공민 公民=공민
物=물리 化=화학 生=생물 面接=면접 面=면접 小論文=소논문 小論=소논문 実技=실기 筆記=필기
統一=통합 統合=통합 同一=동일 分割=분할 基礎=기초 基準=기준 標準=표준 スタンダード=표준 スタン=표준 スタ=표준
高得点=고득점 高得=고득점 高点=고득점 最高=최고점 ベスト=베스트 ベス=베스트 プラス=플러스 コア=코어
特待生=특대생 特待=특대생 奨学=장학 スカラ=장학 給費=급비 専願=전속지원 学力=학력 特色=특색 意欲=의욕
均等=균등배점 傾斜=차등배점 重視=중시 重点=중점 配点=배점 型=형 タイプ=유형 パターン=유형
総合科学=종합과학 総合=종합 選抜=선발 コース=코스 特別=특별 第=제 ・=·
全=전학부 共通=공통 高=고득점 選=선택 基=기준 地域創生=지역창생 手続=수속 専門=전문 理総=이과종합 文総=문과종합 均=균등배점
多面=다면 人社=인문사회 論理=논리 イブ=야간 併願=복수지원 他=기타 グロ=글로벌 デリバリ=딜리버리 語学=어학 設問=문항 教=교과 科=과목
必=필수 探究=탐구 重=중시 主体=주체 理学=이학 個性=개성 国際的思考系=국제적사고계열 論理的思考系=논리적사고계열
数学的思考系=수학적사고계열 現文=현대문 美術=미술 未来=미래 リス=듣기 理工=이공 独自=자체 保健体育=보건체육
音楽=음악 体育=체육 書道=서도 大学入学=대학입학 トップ=톱 デリ=딜리버리 デリバ=딜리버리 データ=데이터
競技=경기 未来創生=미래창생 実=실기 薬学=약학 国際=국제 枠=전형 地域=지역 通常=통상 県=현 定着枠=정착전형
芸術=예술 札医大卒後研修枠=삿포로의대졸업후연수전형 機械=기계 情報電子=정보전자 指定診療科枠=지정진료과전형
野外科学志向選抜=야외과학지향선발 プログラム=프로그램 ポートフォリオ=포트폴리오 障害児教育=장애아동교육
ユニーク選抜=유니크선발 県民医療枠=현민의료전형 県内定着枠=현내정착전형 とっとり医療人養成枠=돗토리의료인양성전형
系=계열 造形=조형 メディアデザイン=미디어디자인 防災=방재 危機管理=위기관리 等=등 地元出身者枠=지역출신자전형 括り枠=통합전형
修学資金=학자금 人文=인문 基本=기본 固定=고정 筆記試験=필기시험 専門試験=전문시험 漢文=한문 歴史=역사
必須=필수 選考=전형 スタンダート=표준 部=부 看護=간호 特技=특기 国公立=국공립 外国=외국어
さいたま=사이타마 さい=사이타마 お茶の水=오차노미즈 お茶=오차노미즈 フレキシブル=플렉시블 フレキシ=플렉시블 芸術音=예술음악 ミュー=뮤직
東京=도쿄 東京都=도쿄도 群馬=군마 静岡=시즈오카 千葉=지바 新潟=니가타 茨城=이바라키 鳥取=돗토리 島根=시마네 長野=나가노 大阪府=오사카부
青森=아오모리 秋田=아키타 神奈川=가나가와 名古屋=나고야 蒲郡=가마고리 三重=미에 宮城=미야기 東北=도호쿠 栃木=도치기
相模原市=사가미하라시 埼玉=사이타마 山梨=야마나시 福島=후쿠시마 愛知=아이치 和歌山=와카야마 兵庫=효고 岡山=오카야마 長崎=나가사키
試験=시험 英語外部試験=외부영어시험 合算=합산 利用=이용 基準点=기준점 最高得点=최고득점 デリバリー=딜리버리
問題=문제 手続期間=수속기간 長期=장기 全課程=전과정 指定=지정 回=회 グループ=그룹 スカラシップ=장학금 大学連携=대학연계
判定=판정 トップワン=톱원 評価=평가 グローバル=글로벌 人材=인재 診療科枠=진료과전형 医療枠=의료전형 グローカル=글로컬
複合=복합 数学力=수학능력 含=포함 能力=능력 特待奨学生=특대장학생 検定試験=검정시험 べス=베스트 英外検=외부영어검정 英数理=영어·수학·과학 英国数=영어·국어·수학 英国他=영어·국어·기타
共テ2専=공통테스트·2교과+전문 共テ中併外=공통테스트·중기·외국어병용 共テ併小=공통테스트·소논문병용
活用=활용 最終=최종 民間=민간 大学院進学=대학원진학 資格取得者=자격취득자 人文社会=인문사회 国公併願=국공립복수지원
出願=출원 奨学金=장학금 学内併願=교내복수지원 リスニング=듣기 外国語=외국어 高校活動=고교활동 医学部=의학부
作業療法=작업치료 第二=제2 融合=융합 競技力加点=경기력가산점 ファイナル=파이널 東日本地域別=동일본지역별
推薦等含む=추천등포함 記述問題=서술형문항 外検=외부검정 特別奨学生=특별장학생 一期=1기 二期=2기 三期=3기
文学部=문학부 英仏資格=영·불어자격 多面的=다면적 未来構想=미래구상 追加=추가 体力=체력 募集=모집
"""
_WORDS = dict(pair.split("=") for pair in _GLOSSARY.split())
_WORD_RE = re.compile("|".join(sorted(_WORDS, key=len, reverse=True)))


def _translate(tail):
    if not tail:
        return ""
    tail = tail.lstrip("-")
    if tail.startswith("(") and tail.endswith(")") and tail.count("(") == 1:
        tail = tail[1:-1]
    tail = re.sub(r"(?<!共)テ(?=前|併|C|[+])", "共テ", tail)
    # Translate complete codes only. Never partially translate unrecognised names.
    translated = _WORD_RE.sub(lambda m: " " + _WORDS[m[0]] + " ", tail)
    if re.search(r"[ぁ-ヿ一-龯]", translated):
        return tail
    label = " ".join(translated.split()).replace(" · ", "·")
    label = re.sub(r"([(【]) | ([)】])", lambda m: m.group().strip(), label)
    return re.sub(
        r"(\d) (과목|교과|월|일|기|부|회)(?![가-힣])", r"\1\2", label
    ).replace(" 현 ", "현 ")


def _compact(s):
    return s.replace("・", "").replace(" ", "")


# Reviewed abbreviations from the narrow 学科－方式 column. Both the key and
# its expansion must occur in this faculty. Dots are optional for matching.
_ALIASES = defaultdict(set)
for _line in """
日本語日本文 日本語日文
グラ-グラフィックデザイン グラフデザ グラフィデザ
美術-グラフィックアーツ グラアーツ グラフアーツ
スポーツ健康科学 スポ健康
スポーツマネジメント スポマネ スポマネジ
スポーツコミュニケーション スポコミ
スポーツ経営学 スポ経営
スポーツ経営 スポ経営
スポーツ教育 スポ教育
スポーツ国際 スポ国際
スポーツライフマネジメント スポライ
スポーツ・レジャーマネジメント スポレ スポレジ
社会福祉・心理福祉 社会心理
人間-社会福祉・保育 保育 人-保育
人間-社会福祉・介護福祉 介護 人-介護
情報と法 情報法
日本学・国際コミュニケーション 日本国際
トリリンガル(韓国語+英語) 韓+英
トリリンガル(韓国語+中国語) 韓+中
史学-考古・日本史学 考古日史
ビューティ&ウェルネス ビューティウェル
フランス文 フラン文
国際マーケティング 国際マ 国際マーケ
国際マーケティングプラス1 国際マ+1
健康-健康スポーツ栄養 健ス
グローバルスタディーズ スタディーズ
グローバル観光 グロバル観光
美術-文化財保存修復・歴史遺産 文化財歴史
フィールド自然 自然
フィールド生態 生態
インテリジェント情報工 インテリ工
機能分子・生命化学 機能生命
グローバルビジネス グロビジ グロビ
グローバル共生 グロ共生
音楽-ミュージックエンタ・ディレクション ディレク
情報システム 情システ 情シス 情シ
情報デザイン 情デ
機械工 機工
機械システム工 機シ
機械システム工学 機械工学
機械システム 機シ
機械デザイン 機デ
情報電子工学 情電
法律-高度法実践専修 法律高度
Women’s_Global_Leade WGL
応用化学 応化
情報知能 情知 情知能
情報メディア 情メ 情メデ
グローバル グロバ
イラストレーション・美術 イラスト美
ビジネス法 ビジネ法
ビジネスDX ビDX
デジ-ゲーム&メディア メディア
デジ-ゲーム・社会デザイン 社会デザイン
中等音楽 中音楽
ビジネス心理 ビジ心理
医療-アスリート 医-アスリト
自然環境(東京) 自然(東京)
自然環境(山梨) 自然(山梨)
学校-中高保健体育 学-中高保体
こども-小学校・幼稚園教諭 こ-小学幼
こども-幼稚園教諭・保育士 こ-幼保育
ビジネス情報 ビジ情報
こどもの生活 こども生活
グローバル・コミュニケーション グロコミ グロコ
数学・情報教員養成 数情教員
現代社会 現社社会
ファッションクリエイション クリエイシ
ファッション社会 ファ社会
政治経済 政経
総合政策デイコース 総合デイ
総合政策フレックスコース 総合フレ
国際政治経済 国際政経
ネットワークデザイン ネットデザ
トータルビューティ ビューティ ビューティー
マテリアル創成工 マテ創成 マテ創成工 マテ創
電子システム工 電子シス工
生命システム工 生命シス工
機能デザイン工 機能デザ工
ミュージック・リベラルアーツ ミューリベ
ミュージックビジネス・テクノロジー ミュビジ
日本文学文化 日文
コンピュータ応用工 コンピ応用
社会福祉 社福
教育-社会福祉 社福
デザイン情報 デザ情報
教育-初等教育・社会科教育 初等社会
宇宙理学・量子物理工 宇宙量子
子ども心理 心理
フランス語フランス文 フランス語文
教育-数理教育 数理数学
システム数理 シス数理
経営データビジネス(大阪) 経営(大阪)
経営データビジネス(姫路) 経営(姫路)
ウェルビーイング社会福祉学 社会福祉学 社会福祉
ウェルネススポーツ栄養学 スポーツ栄 スポーツ栄養
化学システム工 化学シス工
情報・AI・データサイエンス(鹿児島) 情報AI鹿児 情報AI鹿児島
情報・AI・データサイエンス(東京) 情報AI東京
ビジネス法務 ビジ法務
文-歴史学・考古学 歴史考古
グリーン・デジタル デジタル
グリーン船舶システム 船舶シス 船舶システム
文化-地理学地域文化学 地理地 地理地域
生命医科学 生命医学
英語英米文 英語文
生命科学 生命学
法律-総合 法律総合
スポーツマネジメント スポマ
スポーツ健康科学 スポ健
スポーツ教育 スポ教
理学療法 理学療法学科
看護 看護看護
先進工学部大学院接続 先進工接続
グローバル教養 グロ教養 グロ教
ファッションクリエイション クリエイション
ファッション社会 ファッショ社会
スポーツライフマネジメント スポライフ
生命創薬科学 生創薬
ウェルネススポーツ栄養学 スポ栄養
社会デザイン工 社会デザ工
ビジネス法務 ビジ法
ビジネス心理 ビジ心
グローバルコミュニケーション コミ
グローバルビジネス ビジ
""".strip().splitlines():
    _full, *_labels = _line.split()
    for _label in _labels:
        _ALIASES[_label].add(_compact(_full.replace("_", " ")))


def _variants(major):
    yield _compact(major)
    if "-" in major:
        track, subject = _compact(major).split("-", 1)
        yield subject
        for n in range(1, len(track)):
            yield track[:n] + "-" + subject


def _match(mm, stem):
    if stem in mm:
        return stem
    if "+1" in stem and stem.replace("+1", "プラス1") in mm:
        return stem.replace("+1", "プラス1")
    key = _compact(stem)
    if len(key) < 2:
        return None
    exact = [m for m in mm if key in _variants(m)]
    if len(exact) == 1:
        return exact[0]
    known = [m for m in mm if _compact(m) in _ALIASES.get(key, ())]
    if len(known) == 1:
        return known[0]
    possible = [m for m in mm if any(form.startswith(key) for form in _variants(m))]
    return possible[0] if len(possible) == 1 else None


# These tokens can start a method code. Letters and digits are also used by
# departments, so try the unsplit string and the longest known stem first.
_START = re.compile(
    r"(?=[A-Za-z0-9+]|共通テスト|共テ|全学|学部|個別|一般|前|後|中|日程|方式|英語|英外|外部|全国|"
    r"選択|専願|統一|系統別|特待|奨学|給費|資格|検定|得意|理系|文系|文理|スタ|ベスト|学科別|"
    r"教科|共通|文数|グロ|文(?=前|\d)|理(?=前|スタ|\d)|全(?=[A-Z])|英国|国英|国数|英・国|学科選択|手続|国公立|"
    r"特技|薬学方式|地公|独自|国際独自|理工独自|情報$|地域創生|未来創生|小論|実技|基本|人文$|日英$|数理$|"
    r"テ(?=前|併|C)|コア|プラス|スカラ|第|学特|英数|高得点|デリ|総合|数学|理数|英検|理科|併用|併願|試験)"
)


# Previous editions may contain units which no longer exist in the current
# catalog. Do not expand a prefix to a new or renamed major in historical data.
_HISTORY_START = re.compile(
    r"単独|最高得点|地歴公民|専門試験|ファイナル|桐門の翼|東日本地域別|推薦等含む|記述問題|外検|情報サイ|"
    r"高校活動|国語[+重]|特別|一期|二期|三期|基準点|文学部日程|英仏資格|面接|多面的|情報プラス|"
    r"理工学部独自|情報1科目|未来構想|併数学|追加|学力総合|体力評価|国際学部独自"
)


def _split(mm, raw, phase, *, historical=False):
    if raw in mm:
        return raw, ""
    if list(mm) == [""]:
        return "", raw
    if phase:
        if (
            raw == "ロシア語及びウズベク語・モンゴル語"
            and "モンゴル語・ロシア語及びウズベク語" in mm
        ):
            return "モンゴル語・ロシア語及びウズベク語", ""
        if (
            raw in ("教員-芸術(音楽)", "教員-芸術(美術)", "教員-保健体育")
            and "教員-芸術・保健体育" in mm
        ):
            return "教員-芸術・保健体育", raw.split("-")[1]
        raw = raw.replace("次世-", "次世代-")
        if raw in mm:
            return raw, ""
        for m in sorted(mm, key=len, reverse=True):
            if m and raw.startswith(m):
                rest = raw[len(m) :]
                if rest == "教育":
                    return m, ""
                if re.match(
                    r"[(A-Za-z0-9]|一般|タイプ|パターン|理系|文系|文科系|理科系", rest
                ):
                    return m, rest
        return None, ""
    if historical:
        for name in sorted(mm, key=len, reverse=True):
            if not name or not raw.startswith(name):
                continue
            tail = raw[len(name) :]
            if (
                _START.match(tail)
                or _HISTORY_START.match(tail)
                or (name == "医" and "枠" in tail)
            ):
                return name, tail
            break
        return None, ""
    # Campus and course variants have a common parent unit. Retain these
    # distinctions in the method label.
    if "総合経営" in mm and re.match(r"(?:総合)?経営[(](東京|千葉)[)]", raw):
        return "総合経営", raw[raw.index("(") :]
    if "医療ビジネス薬科学" in mm and raw.startswith(("医療お茶", "医療さい")):
        return "医療ビジネス薬科学", raw[2:]
    if "作曲" in mm and raw.startswith(("作曲芸術音", "作曲ミュー")):
        return "作曲", raw[2:]
    # The 2027 flexible intake has no explicit matching department.
    if raw.startswith("フレキシ"):
        return None, raw
    # Kansai has a separate elementary-education track. Its combined
    # 総合人文併用 intake is also listed in the 2026 table (private/2533).
    if "総合人文" in mm and "総合-初等教育学" in mm and raw.startswith("総合共テ併英"):
        return "総合人文", raw[2:]
    if (
        "医" in mm
        and raw.startswith("医")
        and ("枠" in raw or raw.startswith("医修学資金"))
    ):
        return "医", raw[1:]
    pos = re.search("共テ|共通テスト", raw)
    stem = raw[: pos.start()] if pos else raw
    for i in [len(stem), *reversed([m.start() for m in _START.finditer(stem)])]:
        if stem[:i].endswith("-") and re.match(r"(?:AI|IT)", raw[i:]):
            # Older tables may list named specializations (e.g. 情報-IT経営)
            # as independent units. Do not reinterpret these as exam codes.
            continue
        m = _match(mm, stem[:i].rstrip("-"))
        if m is not None and (m or raw.startswith("共通テスト")):
            return m, raw[i:]
    return None, raw[len(stem) :]


def resolve(school_id, faculty, raw, phase, *, historical=False):
    """Return the zero-based unit index, Korean major and method (phase excluded)."""
    mm = _INDEX.get((school_id, faculty))
    if not mm:
        return None, "", ""
    name, method = _split(
        mm, normalize("NFKC", raw or ""), phase, historical=historical
    )
    if name is None:
        return None, "", _translate(method)
    index = mm[name]
    major = _UNITS[school_id][index][1]
    return index, (_MAJORS[major] if major else _FACULTIES[faculty]), _translate(method)
