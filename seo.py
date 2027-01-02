"""Localized HTML entry points, structured data, sitemap, and robots for J-unirank."""

import json
import os
import re
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from functools import lru_cache
from html import escape
from urllib.parse import urlencode, urlsplit

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import (
    HTMLResponse,
    PlainTextResponse,
    RedirectResponse,
    Response,
)

from ranking import ROOT

KST = timezone(timedelta(hours=9))


def public_origin():
    """Use only the operator's HTTPS origin in links and OAuth callbacks."""
    value = os.getenv("JU_PUBLIC_URL", "").strip().rstrip("/").lower()
    if value and (
        not re.fullmatch(r"https://[a-z0-9.-]+(?::[0-9]+)?", value)
        or urlsplit(value).port == 0
    ):
        raise ValueError("JU_PUBLIC_URL must be an HTTPS origin without a path")
    return value.removesuffix(":443")


ORIGIN = public_origin() or "https://j-unirank.com"
OG_IMAGE_PATH = "/og-j-unirank.png?v=1"
LANGS = {"ko": "ko", "ja": "ja", "en": "en", "zh": "zh-Hans"}
LOCALES = {"ko": "ko_KR", "ja": "ja_JP", "en": "en_US", "zh": "zh_CN"}

# Keep the language groups in sync with K-unirank. Unknown countries (including
# Cloudflare's XX and T1) fall through to the visitor's browser preferences.
_COUNTRY_LANG = {
    "KR": "ko",
    "JP": "ja",
    **dict.fromkeys(("CN", "HK", "MO", "TW", "SG"), "zh"),
    **dict.fromkeys(("US", "GB", "CA", "AU", "NZ", "IE", "IN", "PH"), "en"),
}
_CRAWLER = re.compile(
    r"bot\b|spider|crawler|googlebot|bingbot|yeti|naverbot|slurp|facebookexternalhit|"
    r"kakaotalk-scrap|daumoa|google-inspectiontool|googleother|adsbot|mediapartners",
    re.IGNORECASE,
)


def via_cloudflare(request):
    if os.getenv("JU_CLOUDFLARE_TUNNEL") != "1":
        return False
    origin = public_origin()
    return bool(origin) and request.headers.getlist("host") == [
        origin.removeprefix("https://")
    ]


def _browser_language(header):
    best, weight = "ko", 0
    for entry in header.lower().split(","):
        tag, *params = entry.split(";")
        code = tag.strip().split("-", 1)[0]
        if code not in LANGS:
            continue
        quality = 1.0
        for param in params:
            key, _, value = param.partition("=")
            if key.strip() == "q":
                try:
                    quality = float(value)
                except ValueError:
                    quality = 0
                break
        if weight < quality <= 1:
            best, weight = code, quality
    return best


def _visitor_language(request):
    # Index the unprefixed URL consistently even from a US-based crawler.
    if _CRAWLER.search(request.headers.get("user-agent", "")):
        return "ko"
    saved = request.cookies.get("junirank_lang")
    if saved in LANGS:
        return saved
    if via_cloudflare(request):
        countries = request.headers.getlist("cf-ipcountry")
        if len(countries) == 1:
            code = countries[0].strip().upper()
            if code in _COUNTRY_LANG:
                return _COUNTRY_LANG[code]
    return _browser_language(request.headers.get("accept-language", ""))


ROUTES = {
    "": "major",
    "universities/": "directory",
    "admissions/ranking/": "rank",
    "admissions/": "eju",
}
router = APIRouter(include_in_schema=False)
_SHELL = (ROOT / "static" / "index.html").read_text(encoding="utf8")
_FALLBACK_CSS = """<style>
.catalog-fallback {padding-block:24px 56px;line-height:1.65}
.catalog-fallback .brand {gap:8px}
.catalog-fallback .brand img {display:block}
.catalog-fallback .catalog-bar {display:flex;align-items:center;gap:10px 24px;flex-wrap:wrap}
.catalog-fallback .catalog-bar a {font-weight:650;color:var(--ink)}
.catalog-fallback .catalog-bar a:hover {color:var(--accent)}
.catalog-fallback .catalog-title {margin:24px 0 18px;background:var(--soft);
    border-radius:18px;padding:clamp(20px,3vw,42px)}
.catalog-fallback h1 {font-size:clamp(24px,3vw,36px);line-height:1.25;margin-bottom:12px}
.catalog-fallback h2,.catalog-fallback h3 {margin:18px 0 8px}
.catalog-fallback .catalog-body {background:white;border:1px solid var(--stroke);
    border-radius:16px;padding:clamp(16px,2.5vw,32px)}
.catalog-fallback .catalog-nav {display:flex;flex-wrap:wrap;gap:8px 16px;margin:0 0 16px}
.catalog-fallback ul {columns:17rem;list-style:none;margin:0;padding:0}
.catalog-fallback li {padding:7px 0;break-inside:avoid}
.catalog-fallback a {font-size:15px}
.catalog-fallback table {width:100%;border-collapse:collapse;text-align:left;margin:10px 0 18px}
.catalog-fallback th,.catalog-fallback td {border-bottom:1px solid var(--stroke);padding:9px 10px}
.catalog-fallback tr>*:last-child {text-align:right;color:var(--accent)}
.catalog-fallback .catalog-faq {margin-top:24px;padding-top:16px;border-top:1px solid var(--stroke)}
.catalog-fallback .catalog-faq dt {font-weight:700;margin-top:12px}
.catalog-fallback .catalog-faq dd {margin:4px 0 0;color:var(--muted)}
@media (min-width:960px) {
 .catalog-fallback .catalog-title {background:url("/landscape.svg") right bottom / auto 170px
    no-repeat,linear-gradient(105deg,#fff1e8,#ffe7d6);padding-right:46%;min-height:184px}
}
</style>"""

_ORG_DESCRIPTIONS = {
    "ko": "일본 774개 대학의 2026 입시결과, 2027 예상 편차치, EJU 유학생 전형과 공시 지표를 비교하는 입시 데이터 플랫폼",
    "ja": "日本の大学774校の2026年度入試結果、2027年度予想偏差値、外国人留学生入試・公式指標を比較できる大学入試データプラットフォーム",
    "en": "Japanese university admissions data platform comparing 2026 exam results, 2027 estimated hensachi rankings, EJU international admissions, and official MEXT/NIAD indicators across 774 universities.",
    "zh": "汇总日本774所大学2026年录取结果、2027年预测偏差值、EJU留学生入学考试与文部科学省官方指标的高校数据平台。",
}

# Keep names and entrance requirements in their original language if no
# verified translation is available. Numbers come from ranking.prepare().
_LABELS = {
    "": (
        "일본 대학 입시결과 · 학과별 편차치 · 유학생 전형",
        "日本の大学の入試結果・学科別偏差値・留学生入試",
        "Japanese University Admission Results, Hensachi & EJU Admissions",
        "日本大学录取结果、专业偏差值与留学生招生",
    ),
    "universities/": (
        "일본 대학 목록 · 국공립·사립 774개교",
        "日本の大学一覧・国公立・私立774校",
        "All 774 Japanese Universities Directory",
        "日本774所大学一览 · 国公立与私立",
    ),
    "admissions/ranking/": (
        "2027 일본 대학 편차치 순위 · 전국 698개교",
        "2027年度 日本の大学偏差値ランキング・全国698校",
        "2027 Japanese University Hensachi Rankings",
        "2027 日本大学偏差值排名 · 全国698校",
    ),
    "admissions/": (
        "일본 대학 외국인 유학생 전형 · EJU·본고사",
        "日本の大学 外国人留学生入試・EJU・個別試験",
        "Japan University International Admissions & EJU Requirements",
        "日本大学外国留学生招生 · EJU与校内考试",
    ),
    "home_nav": ("입결 찾기", "入試検索", "Admissions", "查录取"),
    "avg": ("평균 편차치", "平均偏差値", "Mean hensachi", "平均偏差值"),
    "unit": ("학과·모집단위", "学科・募集単位", "Programs", "专业与招生单位"),
    "overview": (
        "대학 정보 · 편차치 · 입시결과",
        "大学情報・偏差値・入試結果",
        "Overview, Hensachi & Admissions",
        "大学概况、偏差值与录取结果",
    ),
    "units": ("학과별 편차치", "学科別偏差値", "Program scores", "专业偏差值"),
    "score": ("예상 편차치", "予想偏差値", "Estimated hensachi", "预测偏差值"),
    "source": ("원문", "出典", "Source", "原文"),
    "results_tab": ("2026 입시결과", "2026 入試結果", "2026 Admission Results", "2026 录取结果"),
    "methods_tab": ("2027 전형 예측", "2027 方式別予想", "2027 Forecasts", "2027 招生预测"),
    "applied": ("지원자", "志願者", "Applicants", "报名人数"),
    "admitted": ("합격자", "合格者", "Admitted", "录取人数"),
    "ratio": ("경쟁률", "倍率", "Ratio", "竞争比"),
    "min_score": ("최저점", "最低点", "Min score", "最低分"),
    "common_rate": ("공통테스트", "共テ得点率", "Common Test", "共通考试"),
    "faq_heading": ("자주 묻는 질문", "よくある質問", "Frequently Asked Questions", "常见问题"),
}

# Unique entry-page descriptions (Korean strictly <= 80 chars for Naver Search Advisor).
_ROUTE_META = {
    "": {
        "ko": (
            "일본 774개 대학 2026 입시결과 53,573건, 2027 예상 편차치와 EJU 유학생 전형을 비교하세요.",
            ["일본 대학 입결", "일본 대학 편차치", "일본 대학 순위", "EJU 유학생 전형", "일본 유학", "J-unirank"],
        ),
        "ja": (
            "日本の大学774校の2026年度入試結果53,573件、2027年度方式別・学科別予想偏差値、外国人留学生入試を一括検索できます。",
            ["日本大学 入試結果", "大学偏差値", "共通テスト得点率", "外国人留学生入試", "J-unirank"],
        ),
        "en": (
            "Search 53,573 official 2026 admission results, 22,542 2027 hensachi forecasts, and EJU international admissions across 774 Japanese universities.",
            ["Japanese university rankings", "Japan university hensachi", "EJU requirements", "study in Japan", "J-unirank"],
        ),
        "zh": (
            "一站式查询日本774所大学2026年53,573条录取结果、2027年预测偏差值、共通考试得分率及EJU留学生招生条件。",
            ["日本大学排名", "日本大学偏差值", "EJU出愿条件", "日本留学", "J-unirank"],
        ),
    },
    "universities/": {
        "ko": (
            "일본 국립·공립·사립 774개 대학을 지역·설립 유형·대학군별로 찾고 편차치와 입결을 확인하세요.",
            ["일본 대학 목록", "일본 국립대", "일본 사립대", "도쿄 대학", "일본 대학 정보"],
        ),
        "ja": (
            "全国の国立・公立・私立大学774校を都道府県・設置区分・大学群別に検索し、偏差値・入試結果・公式指標を確認できます。",
            ["日本の大学一覧", "国公立大学", "私立大学", "大学検索"],
        ),
        "en": (
            "Browse all 774 national, public, and private universities in Japan by prefecture, group, program hensachi, and international admissions.",
            ["list of Japanese universities", "Japan national universities", "Japan private universities"],
        ),
        "zh": (
            "按都道府县、国公私立类型与大学群浏览日本774所大学，查询平均偏差值、招生专业与官方指标。",
            ["日本大学一览", "日本国公立大学", "日本私立大学"],
        ),
    },
    "admissions/ranking/": {
        "ko": (
            "가와이주쿠 2027 모집단위 예상 편차치 평균으로 산정한 일본 대학 전국 순위를 비교하세요.",
            ["일본 대학 순위", "일본 대학 편차치 순위", "일본 대학 서열", "국립대 편차치", "사립대 편차치"],
        ),
        "ja": (
            "河合塾2027年度予想偏差値の全募集単位算術平均による全国698校の大学偏差値ランキングを設置区分・地域別に比較できます。",
            ["大学偏差値ランキング", "日本大学順位", "河合塾 偏差値", "国公立 偏差値"],
        ),
        "en": (
            "Compare national rankings of 698 Japanese universities based on the unweighted mean of 2027 Kawaijuku program hensachi estimates.",
            ["Japanese university hensachi ranking", "Japan university rankings 2027", "Tokyo University hensachi"],
        ),
        "zh": (
            "基于河合塾2027年各专业预测偏差值算术平均，对比日本全国698所大学偏差值排名与区间。",
            ["日本大学偏差值排名", "日本大学排名2027", "日本国立大学排名"],
        ),
    },
    "admissions/": {
        "ko": (
            "일본 508개 대학 유학생 전형 2,555건의 EJU 출원 조건, 합격 최저점, 본고사를 비교하세요.",
            ["일본 유학생 전형", "EJU 출원 조건", "EJU 커트라인", "일본 대학 본고사", "도일 전 입학허가"],
        ),
        "ja": (
            "日本508大学の外国人留学生入試2,555件のEJU出願条件、合格者最低点、個別試験、渡日前入学許可を比較検索できます。",
            ["外国人留学生入試", "EJU 出願条件", "留学生 個別試験", "渡日前入学許可"],
        ),
        "en": (
            "Compare 2,555 international student admission records across 508 Japanese universities, including EJU cutoffs, exam formats, and pre-arrival tracks.",
            ["Japan international student admissions", "EJU requirements", "Japanese university entrance exam"],
        ),
        "zh": (
            "对比日本508所大学2,555条外国留学生招生信息，涵盖EJU报考条件、历年合格最低分、校内考与渡日前入学许可。",
            ["日本留学生招生", "EJU报考条件", "日本大学校内考", "渡日前入学许可"],
        ),
    },
}

_PAGE_META = {
    "admissions/compare/": {
        "ko": (
            "내 점수로 일본 대학 찾기 · EJU·어학 성적 비교",
            "EJU·TOEFL·IELTS·TOEIC·JLPT 점수를 입력해 지원 가능한 일본 대학·학부를 바로 확인하세요.",
            ["EJU 점수 대학 찾기", "일본 유학 성적 계산", "EJU 커트라인 비교", "TOEFL 일본 대학", "JLPT 일본 대학"],
        ),
        "ja": (
            "自分の成績で日本の大学を探す・EJU・語学基準比較",
            "EJU・TOEFL・IELTS・TOEIC・JLPTの成績を入力し、2027年度外国人留学生入試の出願基準を満たす大学・学部を比較できます。",
            ["EJU 成績判定", "留学生入試 出願基準", "TOEFL 大学検索"],
        ),
        "en": (
            "Match Japanese Universities by EJU & Language Scores",
            "Enter EJU, TOEFL iBT, IELTS, TOEIC, JLPT, or JPT scores to find Japanese universities and faculties whose published criteria you meet.",
            ["EJU score matcher", "Japanese university eligibility calculator", "TOEFL Japan university"],
        ),
        "zh": (
            "按EJU与语言成绩匹配日本大学 · 留学生出愿条件对比",
            "输入EJU、TOEFL、IELTS、TOEIC、JLPT或JPT成绩，快速对比2027年度日本各大学及学部留学生出愿分数要求。",
            ["EJU成绩匹配大学", "日本留学分数查询", "托福日本大学"],
        ),
    },
    "universities/foundations/": {
        "ko": (
            "일본 대학 설립 법인·기관별 대학 749개교",
            "문부과학성 공식 대학 일람 기준 749개 일본 대학을 국립대학법인·학교법인별로 모아 확인하세요.",
            ["일본 대학 설립 법인", "일본 학교법인", "국립대학법인", "일본 대학 운영 주체"],
        ),
        "ja": (
            "日本の大学 設置者・学校法人別一覧 749校",
            "文部科学省の全国大学一覧に基づき、749校を国立大学法人・公立大学法人・学校法人別に確認できます。",
            ["大学 設置者一覧", "学校法人 大学", "国立大学法人"],
        ),
        "en": (
            "Japanese University Operators & Founding Corporations (749 Schools)",
            "Explore 749 Japanese universities grouped by their official MEXT founding corporation, national university corporation, or public operator.",
            ["Japanese university operators", "Japan university foundations", "MEXT university corporations"],
        ),
        "zh": (
            "日本大学举办者与学校法人一览 · 749所高校",
            "依据文部科学省官方大学名录，按国立大学法人、公立大学法人与学校法人分类查询749所日本大学。",
            ["日本大学学校法人", "国立大学法人", "日本大学举办者"],
        ),
    },
    "universities/groups/": {
        "ko": (
            "일본 대학군 순위 · 구제국대·소케이·GMARCH·칸칸도리츠",
            "구제국대, 소케이, 소케이조치, GMARCH, MARCH, 칸칸도리츠 등 8개 대학군 순위를 비교하세요.",
            ["일본 대학군", "구제국대", "소케이", "GMARCH", "MARCH", "칸칸도리츠", "닛토코마센", "산킨코류"],
        ),
        "ja": (
            "日本の大学群ランキング・旧帝大・早慶・GMARCH・関関同立",
            "旧帝大・早慶・早慶上智・GMARCH・MARCH・関関同立・日東駒専・産近甲龍の8大学群の偏差値と全国順位を比較できます。",
            ["大学群 ランキング", "旧帝大", "早慶", "GMARCH", "関関同立", "日東駒専", "産近甲龍"],
        ),
        "en": (
            "Japanese University Groups · Former Imperial, Sokei, GMARCH & Kankandoritsu",
            "Compare 8 major Japanese university groups including Former Imperial Universities, Sokei, GMARCH, MARCH, Kankandoritsu, and Nittokomasen.",
            ["Japanese university groups", "Former Imperial Universities", "Sokei", "GMARCH", "Kankandoritsu"],
        ),
        "zh": (
            "日本大学群排名 · 旧帝国大学·早庆·GMARCH·关关同立",
            "对比旧帝国大学、早庆、早庆上智、GMARCH、MARCH、关关同立、日东驹专与产近甲龙8大日本大学群偏差值排名。",
            ["日本大学群", "旧帝国大学", "早庆上智", "GMARCH", "关关同立"],
        ),
    },
    "ranking/": {
        "ko": (
            "일본 대학 선호도 순위 · 1:1 VS 투표 랭킹",
            "편차치 기준값과 1:1 선호도 투표 결과를 Glicko-2로 집계한 일본 대학 선호도 순위입니다.",
            ["일본 대학 선호도 순위", "일본 대학 인기 순위", "일본 대학 랭킹", "대학 VS 순위"],
        ),
        "ja": (
            "日本の大学 人気・選好度ランキング・1対1投票",
            "予想偏差値を初期値とし、1対1の大学投票結果をGlicko-2で集計した日本の大学選好度ランキングです。",
            ["大学人気ランキング", "大学選好度", "大学投票 ランキング"],
        ),
        "en": (
            "Japanese University Preference Rankings · 1:1 VS Vote Leaderboard",
            "Japanese university preference leaderboard combining hensachi baselines with 1:1 head-to-head Glicko-2 voting.",
            ["Japanese university preference ranking", "Japan university tier list", "Japan university popularity"],
        ),
        "zh": (
            "日本大学偏好度排名 · 1对1 VS投票榜单",
            "结合预测偏差值初始评分与1对1投票记录，通过Glicko-2算法汇总的日本大学人气与偏好度排名。",
            ["日本大学人气排名", "日本大学偏好度榜单", "日本大学排名"],
        ),
    },
    "vs/": {
        "ko": (
            "일본 대학 1:1 VS 투표 · 나만의 TOP 10",
            "일본 대학 두 곳을 1:1로 비교 선택해 나만의 일본 대학 TOP 10과 선호도 순위를 만들어 보세요.",
            ["일본 대학 월드컵", "일본 대학 VS 투표", "나만의 일본 대학 순위", "일본 대학 선호도 투표"],
        ),
        "ja": (
            "日本の大学 1対1 VS投票・私のTOP 10作成",
            "日本の大学2校を1対1で比較選択し、自分だけのTOP 10と全体の大学選好度ランキングを作成できます。",
            ["大学VS投票", "大学比較投票", "大学TOP10"],
        ),
        "en": (
            "Japan University 1:1 VS Vote · Build Your Personal TOP 10",
            "Compare Japanese universities head-to-head in 1:1 matchups and share your personal TOP 10 preference ranking.",
            ["Japan university VS vote", "Japanese university comparison game", "Japan university top 10"],
        ),
        "zh": (
            "日本大学1对1 VS投票 · 生成我的TOP 10榜单",
            "在日本大学中进行1对1对比选择，边看偏差值边生成并分享你的专属日本大学TOP 10排名。",
            ["日本大学VS投票", "日本大学对决", "日本大学TOP10"],
        ),
    },
    "terms/": {
        "ko": (
            "이용약관",
            "J-unirank 서비스 이용약관과 데이터 출처·저작권 및 면책 안내를 확인하세요.",
            ["J-unirank 이용약관"],
        ),
        "ja": (
            "利用規約",
            "J-unirankの利用規約、データ出典、著作権および免責事項をご確認いただけます。",
            ["J-unirank 利用規約"],
        ),
        "en": (
            "Terms of Service",
            "Read J-unirank Terms of Service, data provenance notices, intellectual property, and disclaimers.",
            ["J-unirank terms"],
        ),
        "zh": (
            "服务条款",
            "查看 J-unirank 服务条款、数据来源声明、版权与免责说明。",
            ["J-unirank 服务条款"],
        ),
    },
    "privacy/": {
        "ko": (
            "개인정보처리방침",
            "J-unirank 회원 계정, 세션 쿠키, 저장 점수와 투표 기록 처리방침을 안내합니다.",
            ["J-unirank 개인정보처리방침"],
        ),
        "ja": (
            "プライバシーポリシー",
            "J-unirankにおけるアカウント情報、セッションCookie、保存成績および投票履歴の取扱方針です。",
            ["J-unirank プライバシーポリシー"],
        ),
        "en": (
            "Privacy Policy",
            "Learn how J-unirank handles account credentials, session cookies, saved scores, and voting history.",
            ["J-unirank privacy policy"],
        ),
        "zh": (
            "隐私政策",
            "了解 J-unirank 对账号信息、会话 Cookie、保存成绩与投票记录的隐私处理政策。",
            ["J-unirank 隐私政策"],
        ),
    },
}

_PREFERENCE_SLUGS = {
    "national": (
        "国立",
        (
            "일본 국립대 선호도 순위",
            "日本の国立大学 選好度ランキング",
            "Japan National University Preference Rankings",
            "日本国立大学偏好度排名",
        ),
        (
            "일본 국립대학 편차치 기준값과 1:1 VS 투표 결과를 결합한 국립대 선호도 순위입니다.",
            "日本の国立大学における予想偏差値初期値と1対1投票結果を反映した選好度ランキングです。",
            "Preference rankings for Japanese national universities combining hensachi priors with 1:1 VS votes.",
            "结合预测偏差值与1对1投票结果的日本国立大学偏好度排名。",
        ),
    ),
    "public": (
        "公立",
        (
            "일본 공립대 선호도 순위",
            "日本の公立大学 選好度ランキング",
            "Japan Public University Preference Rankings",
            "日本公立大学偏好度排名",
        ),
        (
            "일본 공립대학 편차치 기준값과 1:1 VS 투표 결과를 결합한 공립대 선호도 순위입니다.",
            "日本の公立大学における予想偏差値初期値と1対1投票結果を反映した選好度ランキングです。",
            "Preference rankings for Japanese public universities combining hensachi priors with 1:1 VS votes.",
            "结合预测偏差值与1对1投票结果的日本公立大学偏好度排名。",
        ),
    ),
    "private": (
        "私立",
        (
            "일본 사립대 선호도 순위",
            "日本の私立大学 選好度ランキング",
            "Japan Private University Preference Rankings",
            "日本私立大学偏好度排名",
        ),
        (
            "일본 사립대학 편차치 기준값과 1:1 VS 투표 결과를 결합한 사립대 선호도 순위입니다.",
            "日本の私立大学における予想偏差値初期値と1対1投票結果を反映した選好度ランキングです。",
            "Preference rankings for Japanese private universities combining hensachi priors with 1:1 VS votes.",
            "结合预测偏差值与1对1投票结果的日本私立大学偏好度排名。",
        ),
    ),
    "overall": (
        "",
        (
            "일본 대학 전체 선호도 순위",
            "日本の大学 総合選好度ランキング",
            "Overall Japanese University Preference Rankings",
            "日本大学综合偏好度排名",
        ),
        (
            "편차치 기준값과 1:1 선호도 투표 결과를 Glicko-2로 집계한 일본 대학 전체 순위입니다.",
            "予想偏差値を初期値とし、1対1投票をGlicko-2で集計した日本の大学総合選好度ランキングです。",
            "Overall preference rankings across Japanese national, public, and private universities.",
            "汇总日本国公私立大学1对1投票结果的综合偏好度排名。",
        ),
    ),
}

_INDICATOR_META = {
    "employment-rate": {
        "ko": ("일본 국공립대 취업률 순위 · NIAD 2026 공시", "NIAD 2026 대학기본정보 기준 일본 국공립 179개 대학의 학부 졸업자 취업률 순위를 비교하세요.", ["일본 대학 취업률", "일본 국공립대 취업률 순위", "NIAD 공시 지표"]),
        "ja": ("日本の国公立大学 就職率ランキング・NIAD 2026", "NIAD大学基本情報2026に基づき、国公立179大学の学部卒業者に対する就職者比率ランキングを比較できます。", ["国公立大学 就職率ランキング", "NIAD 大学基本情報"]),
        "en": ("Japan National & Public University Employment Rate Rankings (NIAD 2026)", "Compare official 2026 undergraduate employment rates across 179 Japanese national and public universities from NIAD.", ["Japan university employment rate", "Japanese university career outcomes"]),
        "zh": ("日本国公立大学就业率排名 · NIAD 2026官方指标", "基于NIAD 2026大学基本信息，对比日本179所国公立大学本科毕业生就业率排名。", ["日本大学就业率排名", "日本国公立大学就业率"]),
    },
    "average-tuition": {
        "ko": ("일본 공립대 연간 수업료 순위 · 문부과학성 2025", "문부과학성 2025 조사 기준 일본 공립대 98개교 주간 학부 연간 수업료를 낮은 순으로 비교하세요.", ["일본 대학 학비", "일본 공립대 수업료 순위", "일본 유학 등록금"]),
        "ja": ("日本の公立大学 年間授業料ランキング・文部科学省 2025", "文部科学省2025年度調査に基づき、公立98大学の昼間部年間授業料を安い順に比較できます。", ["公立大学 授業料ランキング", "日本大学 学費"]),
        "en": ("Japan Public University Annual Tuition Rankings (MEXT 2025)", "Compare official 2025 undergraduate annual tuition in JPY across 98 Japanese public universities from MEXT.", ["Japan public university tuition", "study in Japan tuition cost"]),
        "zh": ("日本公立大学年学费排名 · 文部科学省2025", "依据文部科学省2025年度调查，按从低到高对比日本98所公立大学本科年学费。", ["日本公立大学学费", "日本留学学费排名"]),
    },
    "students-per-faculty": {
        "ko": ("일본 국공립대 교원 1인당 학생 수 순위 · NIAD 2026", "NIAD 2026 대학기본정보 기준 일본 국공립 180개 대학의 교원 1인당 학생 수 지표를 비교하세요.", ["일본 대학 교원당 학생수", "일본 국공립대 교육 여건", "NIAD 지표"]),
        "ja": ("日本の国公立大学 教員1人当たり学生数ランキング・NIAD 2026", "NIAD大学基本情報2026に基づき、国公立180大学の教員1人当たり学生数を少ない順に比較できます。", ["教員1人当たり学生数 ランキング", "国公立大学 教育環境"]),
        "en": ("Japan University Student-to-Faculty Ratio Rankings (NIAD 2026)", "Compare official 2026 student-to-faculty ratios across 180 Japanese national and public universities from NIAD.", ["Japan university student faculty ratio", "Japanese university metrics"]),
        "zh": ("日本国公立大学生师比排名 · NIAD 2026官方指标", "基于NIAD 2026数据，对比日本180所国公立大学每位教师对应学生数排名。", ["日本大学生师比", "日本国公立大学师资"]),
    },
    "graduate-rate": {
        "ko": ("일본 국공립대 대학원 진학률 순위 · NIAD 2026", "NIAD 2026 대학기본정보 기준 일본 국공립 179개 대학의 학부 졸업자 대학원 진학률 순위입니다.", ["일본 대학원 진학률", "일본 국공립대 진학률 순위", "일본 연구중심대학"]),
        "ja": ("日本の国公立大学 大学院進学率ランキング・NIAD 2026", "NIAD大学基本情報2026に基づき、国公立179大学の学部卒業者における大学院進学率を比較できます。", ["大学院進学率 ランキング", "国公立大学 進学率"]),
        "en": ("Japan University Graduate School Progression Rate Rankings (NIAD 2026)", "Compare official 2026 graduate school progression rates across 179 Japanese national and public universities.", ["Japan graduate school progression rate", "Japanese research universities"]),
        "zh": ("日本国公立大学升研率排名 · NIAD 2026官方指标", "依据NIAD 2026官方统计，对比日本179所国公立大学本科毕业生升入大学院比例排名。", ["日本大学考研率", "日本大学升学率排名"]),
    },
    "capacity": {
        "ko": ("일본 대학 학부 입학 정원 순위 · 문부과학성 2025", "문부과학성 2025 전국 대학 일람 기준 일본 749개 대학의 주간·야간 학부 입학 정원 순위입니다.", ["일본 대학 입학 정원", "일본 대규모 대학 순위", "일본 대학 규모"]),
        "ja": ("日本の大学 学部入学定員ランキング・文部科学省 2025", "文部科学省2025年度全国大学一覧に基づき、749大学の学部入学定員規模を比較できます。", ["大学 入学定員 ランキング", "大規模大学 日本"]),
        "en": ("Japan University Undergraduate Intake Capacity Rankings (MEXT 2025)", "Compare official 2025 undergraduate intake capacity across 749 Japanese universities from MEXT.", ["Japan university enrollment capacity", "largest universities in Japan"]),
        "zh": ("日本大学本科招生名额排名 · 文部科学省2025", "基于文部科学省2025年全国大学名录，对比749所日本大学本科招生定员规模排名。", ["日本大学招生人数", "日本大学规模排名"]),
    },
    "units": {
        "ko": ("일본 대학 모집단위 수 순위 · 2027 학과 편차치", "2027 가와이주쿠 편차치 표에 수록된 일본 774개 대학별 모집단위 수 순위를 비교하세요.", ["일본 대학 모집단위 수", "일본 대학 학과 수 순위"]),
        "ja": ("日本の大学 募集単位数ランキング・2027年度", "2027年度河合塾予想偏差値表に収録された774大学の募集単位数を確認・比較できます。", ["大学 募集単位数", "日本大学 学科数"]),
        "en": ("Japan University Program & Recruitment Unit Count Rankings", "Compare the number of 2027 recruitment units and majors tracked across 774 Japanese universities.", ["Japanese university majors count", "Japan university programs"]),
        "zh": ("日本大学招生专业数量排名 · 2027年度", "对比2027年度河合塾偏差值表中收录的774所日本大学招生专业与学科数量排名。", ["日本大学专业数量", "日本大学学科排名"]),
    },
    "faculties": {
        "ko": ("일본 대학 학부 수 순위 · 종합대학 규모 비교", "일본 774개 대학의 개설 학부 수와 학부 구성을 한눈에 비교해 보세요.", ["일본 대학 학부 수", "일본 종합대학 순위"]),
        "ja": ("日本の大学 学部数ランキング・総合大学比較", "日本の774大学における設置学部数と学部構成を比較できます。", ["大学 学部数 ランキング", "総合大学 一覧"]),
        "en": ("Japan University Faculty Count Rankings", "Compare the number of faculties across 774 Japanese comprehensive and specialized universities.", ["Japanese university faculty count", "comprehensive universities Japan"]),
        "zh": ("日本大学学部数量排名 · 综合大学对比", "一览并对比日本774所大学开设学部数量与学科体系规模。", ["日本大学学部数量", "日本综合大学排名"]),
    },
    "admissions": {
        "ko": ("일본 대학 유학생 전형 수록 건수 순위 · 508개교", "J-unirank에 수록된 일본 508개 대학의 외국인 유학생 전형·EJU·본고사 자료 건수 순위입니다.", ["일본 유학생 전형 많은 대학", "EJU 이용 대학 순위"]),
        "ja": ("日本の大学 外国人留学生入試 収録件数ランキング", "J-unirankに収録された508大学の外国人留学生入試・EJU・個別試験データの件数を比較できます。", ["留学生入試 大学ランキング", "EJU利用校"]),
        "en": ("Japan Universities with Documented International Admissions Rankings", "Browse Japanese universities ranked by documented international student admission guidelines and EJU tracks.", ["Japanese universities accepting EJU", "Japan international admissions count"]),
        "zh": ("日本大学留学生招生信息收录数排名 · 508校", "查看收录外国留学生招生简章、EJU与校内考信息最丰富的508所日本大学排名。", ["日本接收留学生大学", "EJU招生大学排名"]),
    },
    "exams": {
        "ko": ("일본 대학 유학생 본고사 정보 수록 순위", "면접·소논문·필기 등 유학생 전형 본고사 방식이 확인된 일본 169개 대학 순위입니다.", ["일본 유학생 본고사", "일본 대학 면접 소논문"]),
        "ja": ("日本の大学 留学生個別試験 情報収録ランキング", "面接・小論文・筆記試験など外国人留学生選抜の個別試験情報が確認できる169大学を比較できます。", ["留学生 個別試験 大学", "日本大学 面接 小論文"]),
        "en": ("Japan University International Entrance Exam Coverage Rankings", "Explore 169 Japanese universities with documented international entrance exam formats such as interviews and essays.", ["Japan university entrance exam types", "EJU interview essay universities"]),
        "zh": ("日本大学留学生校内考信息收录排名", "对比已收录面试、小论文、笔试等外国留学生校内考形式的169所日本大学。", ["日本大学校内考", "日本留学面试小论文"]),
    },
    "spread": {
        "ko": ("일본 대학 학과별 편차치 격차 순위 · 최고·최저 비교", "일본 대학 내 학과·모집단위 간 2027 예상 편차치 최고·최저 격차(스펙트럼) 순위입니다.", ["일본 대학 편차치 격차", "일본 대학 최고 최저 편차치"]),
        "ja": ("日本の大学 偏差値レンジ幅ランキング・最高・最低比較", "各大学内の学部・学科間における2027年度予想偏差値の最大値と最小値の差を比較できます。", ["大学 偏差値 レンジ", "最高偏差値 最低偏差値"]),
        "en": ("Japan University Hensachi Range Spread Rankings", "Compare the spread between highest and lowest program hensachi within each Japanese university.", ["Japan university hensachi spread", "Japanese university score range"]),
        "zh": ("日本大学校内专业偏差值跨度排名", "对比各日本大学内部最高与最低专业预测偏差值的区间跨度排名。", ["日本大学偏差值区间", "日本大学专业分数差"]),
    },
    "campuses": {
        "ko": ("일본 대학 캠퍼스 소재지 수 순위 · 문부과학성 2025", "문부과학성 2025 대학 일람에서 확인된 일본 대학별 학부·캠퍼스 소재지 수 순위입니다.", ["일본 대학 캠퍼스 수", "일본 대학 캠퍼스 위치"]),
        "ja": ("日本の大学 キャンパス所在地数ランキング・文部科学省 2025", "文部科学省2025年度全国大学一覧で確認された学部・キャンパス所在地数の多い大学を比較できます。", ["大学 キャンパス数 ランキング", "日本大学 キャンパス"]),
        "en": ("Japan University Campus Location Count Rankings (MEXT 2025)", "Compare Japanese universities by the number of documented faculty and campus locations in MEXT 2025 data.", ["Japan university campuses", "multi-campus universities Japan"]),
        "zh": ("日本大学校区数量排名 · 文部科学省2025", "依据文部科学省2025年大学名录，对比日本各大学学部与校区分布数量排名。", ["日本大学校区数量", "日本多校区大学"]),
    },
}

_HOME_FAQ = {
    "ko": [
        (
            "J-unirank의 일본 대학 입시결과와 편차치 데이터 출처는 어디인가요?",
            "2026학년도 입시결과(53,573건)와 2027학년도 예상 편차치·공통테스트 기준점은 가와이주쿠 Kei-Net과 사립대 72개교 공식 발표를, 유학생 전형은 각 대학 모집요강과 JASSO 조사를, 학교·공시 지표는 문부과학성(MEXT)과 NIAD 대학기본정보를 기준으로 집계합니다.",
        ),
        (
            "일본 대학 전국 편차치 순위는 어떻게 산정되나요?",
            "가와이주쿠 2027학년도 학부·학과별 예상 편차치에서 수치가 공개된 모집단위만 대상으로 가중치 없는 산술평균을 계산합니다. 기준선이 산정되지 않은 BF(Border Free) 모집단위는 합계와 개수에서 모두 제외하며, 동점은 공동 순위를 부여합니다.",
        ),
        (
            "내 EJU와 어학 성적으로 지원 가능한 일본 대학을 어떻게 찾나요?",
            "상단 '내 점수' 메뉴(/admissions/compare/)에서 EJU 일본어·작문·종합과목·이과·수학과 TOEFL iBT(120/6 척도 분리), IELTS, TOEIC, JLPT, JPT 점수를 입력하면 2027학년도 유학생 출원 기준 충족 여부를 즉시 비교할 수 있습니다.",
        ),
        (
            "2026 입시결과와 2027 전형별 예측은 어떻게 다른가요?",
            "2026 입시결과는 실제로 치러진 일반선발·학교추천형·종합형의 지원자·합격자·경쟁률과 공개 합격 최저·평균·최고점이며, 2027 전형별 예측은 다음 입시를 위한 가와이주쿠 방식별 예상 편차치와 공통테스트 득점률 기준입니다.",
        ),
    ],
    "ja": [
        (
            "J-unirankの入試結果と予想偏差値のデータ出典はどこですか？",
            "2026年度入試結果（53,573件）および2027年度予想偏差値・共通テスト得点率は河合塾Kei-Netと私立72大学の公式公表値を、外国人留学生入試は各大学募集要項とJASSO調査を、大学基本指標は文部科学省およびNIAD大学基本情報を基準に集計しています。",
        ),
        (
            "全国大学偏差値ランキングはどのように算出されますか？",
            "河合塾2027年度学部・学科別予想偏差値のうち数値がある募集単位のみを対象に単純算術平均を算出します。BF（ボーダーフリー）は合計・件数から除外し、同値は同順位となります。",
        ),
        (
            "EJUや語学スコアで出願可能な大学はどう探せますか？",
            "「成績判定」（/ja/admissions/compare/）でEJU各科目やTOEFL iBT（120/6尺度を分離）、IELTS、TOEIC、JLPT、JPTを入力すると、2027年度外国人留学生選抜の公開出願基準と即座に比較できます。",
        ),
        (
            "2026年度入試結果と2027年度方式別予想の違いは何ですか？",
            "2026年度入試結果は一般選抜・学校推薦型・総合型の実績（志願者・合格者・倍率・公表最低点等）であり、2027年度方式別予想は次期入試向けの方式別予想偏差値および共通テスト基準得点率です。",
        ),
    ],
    "en": [
        (
            "Where do J-unirank's Japanese university admission and hensachi data come from?",
            "2026 admission outcomes (53,573 records) and 2027 estimated hensachi/Common Test benchmarks come from Kawaijuku Kei-Net and official university disclosures across 72 private universities; international tracks come from university guidelines and JASSO surveys; institutional indicators come from MEXT and NIAD.",
        ),
        (
            "How is the Japanese university national hensachi ranking calculated?",
            "Each university's mean hensachi is the unweighted arithmetic average of all numerically scored 2027 recruitment units. Border Free (BF) units are excluded from both sum and count, and identical averages share the same rank.",
        ),
        (
            "How can I match my EJU and language test scores to Japanese universities?",
            "Open My Scores (/en/admissions/compare/) and enter EJU Japanese, Writing, General/Science, and Math plus TOEFL iBT (120 and 6 scales kept separate), IELTS, TOEIC, JLPT, or JPT to check documented 2027 international eligibility rules.",
        ),
        (
            "What is the difference between 2026 admission results and 2027 forecasts?",
            "2026 results report actual past applicants, admitted counts, competition ratios, and published minimum/average/maximum scores, whereas 2027 forecasts show Kawaijuku's method-level estimated hensachi and Common Test score rates.",
        ),
    ],
    "zh": [
        (
            "J-unirank 的日本大学录取结果和偏差值数据来源是什么？",
            "2026年录取结果（53,573条）与2027年预测偏差值、共通考试得分率源自河合塾 Kei-Net 与72所私立大学官方公布数据；留学生招生来自各大学募集要项与 JASSO 调查；官方指标来自文部科学省（MEXT）及 NIAD 大学基本信息。",
        ),
        (
            "日本大学全国偏差值排名如何计算？",
            "仅对河合塾2027年度各学部专业中有具体数值的招生单位求无权重算术平均值。未划定分数线的 BF 专业不计入总和与数量，均值相同的高校并列排名。",
        ),
        (
            "如何用我的 EJU 和语言成绩查找可申请的日本大学？",
            "在“我的成绩”（/zh/admissions/compare/）中输入 EJU 各科及 TOEFL iBT（区分120分制与6分制）、IELTS、TOEIC、JLPT 或 JPT 成绩，即可即时对比2027年度留学生出愿条件。",
        ),
        (
            "2026年录取结果与2027年招生预测有何区别？",
            "2026年录取结果为实际发生的报名、录取人数、竞争比及官方合格最低/平均/最高分；2027年预测则是面向下一考季的河合塾方式别预测偏差值与共通考试得分率基准。",
        ),
    ],
}


def _path(lang, tail):
    return ("/" if lang == "ko" else f"/{lang}/") + tail


def _name(school, lang):
    if lang == "en" and school.get("en"):
        return school["en"]
    return school.get(lang) or school["ja"]


def _mean(school):
    return "BF" if school["avg"] is None else f"{school['avg']:.3f}"


def _clamp_desc(text, lang):
    """Keep search snippets and OG/Twitter descriptions within search engine limits."""
    clean = " ".join(str(text or "").split())
    limit = 80 if lang == "ko" else 160 if lang == "en" else 120
    if len(clean) <= limit:
        return clean
    prefix = clean[: limit - 1]
    boundary = prefix.rfind(" ")
    if boundary >= limit // 2:
        prefix = prefix[:boundary]
    return prefix.rstrip(" ·,.;:-") + "…"


def _jsonld_tag(obj):
    structured = json.dumps(obj, ensure_ascii=False, separators=(",", ":")).replace(
        "<", "\\u003c"
    )
    return f'<script type="application/ld+json">{structured}</script>'


def _school_entity(origin, lang, school):
    school_id = str(school.get("id", ""))
    active = bool(school_id) and not school_id.startswith("history")
    entity = {
        "@type": "CollegeOrUniversity",
        "name": school["ja"],
        "alternateName": list(
            dict.fromkeys(filter(None, (school.get("ko"), school.get("en"))))
        ),
    }
    if active:
        entity["@id"] = f"{origin}/universities/{school_id}/#university"
        entity["url"] = origin + _path(lang, f"universities/{school_id}/")
    if school.get("logo"):
        entity["logo"] = f"{origin}/api/logos/{school['id']}"
        source = school["logo"].get("source", "")
        if school["logo"].get("type") in {"official", "icon"} and source.startswith(
            ("https://", "http://")
        ):
            entity["sameAs"] = [source]
    address = {
        "@type": "PostalAddress",
        "addressRegion": school.get("pref", ""),
        "addressCountry": "JP",
    }
    profile = school.get("profile") or {}
    if profile.get("postalCode"):
        address["postalCode"] = profile["postalCode"]
    if profile.get("address"):
        address["streetAddress"] = profile["address"]
    entity["address"] = address
    return entity


def _organization_schema(origin, lang):
    return {
        "@context": "https://schema.org",
        "@type": "Organization",
        "@id": f"{origin}/#organization",
        "name": "J-unirank",
        "url": origin,
        "logo": {
            "@type": "ImageObject",
            "url": f"{origin}/icon-512.png",
            "width": 512,
            "height": 512,
        },
        "inLanguage": LANGS[lang],
        "description": _ORG_DESCRIPTIONS[lang],
        "availableLanguage": list(LANGS.values()),
    }


def _breadcrumb_schema(origin, lang, crumbs):
    return {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        "itemListElement": [
            {
                "@type": "ListItem",
                "position": pos,
                "name": label,
                "item": origin + _path(lang, tail),
            }
            for pos, (label, tail) in enumerate(crumbs, 1)
        ],
    }


def _item_list_schema(origin, lang, title, url, schools, limit=20):
    items = []
    for pos, school in enumerate(list(schools)[:limit], 1):
        items.append(
            {
                "@type": "ListItem",
                "position": pos,
                "item": {
                    "@type": "CollegeOrUniversity",
                    "name": _name(school, lang),
                    "alternateName": school["ja"],
                    "url": origin + _path(lang, f"universities/{school['id']}/"),
                },
            }
        )
    if not items:
        return None
    return {
        "@context": "https://schema.org",
        "@type": "ItemList",
        "name": title,
        "url": url,
        "numberOfItems": len(items),
        "itemListElement": items,
    }


def _faq_schema(lang):
    return {
        "@context": "https://schema.org",
        "@type": "FAQPage",
        "mainEntity": [
            {
                "@type": "Question",
                "name": q,
                "acceptedAnswer": {"@type": "Answer", "text": a},
            }
            for q, a in _HOME_FAQ[lang]
        ],
    }


def _dataset_schema(origin, lang, name, description, tail, variables):
    return {
        "@context": "https://schema.org",
        "@type": "Dataset",
        "name": name,
        "description": description,
        "url": origin + _path(lang, tail),
        "inLanguage": LANGS[lang],
        "license": origin + _path(lang, "terms/"),
        "creator": {"@type": "Organization", "name": "J-unirank", "url": origin},
        "variableMeasured": variables,
    }


def _webapp_schema(origin, lang, name, description, tail):
    return {
        "@context": "https://schema.org",
        "@type": "WebApplication",
        "name": name,
        "description": description,
        "url": origin + _path(lang, tail),
        "inLanguage": LANGS[lang],
        "applicationCategory": "EducationalApplication",
        "operatingSystem": "All",
        "offers": {"@type": "Offer", "price": "0", "priceCurrency": "JPY"},
    }


def _head(
    lang,
    tail,
    title,
    summary,
    school,
    *,
    keywords=None,
    private=False,
    has_query=False,
    extra_schemas=None,
):
    origin = public_origin() or ORIGIN
    canonical = origin + _path(lang, tail)
    desc = _clamp_desc(summary, lang)
    og_image = origin + OG_IMAGE_PATH
    urls = {code: origin + _path(key, tail) for key, code in LANGS.items()}
    urls["x-default"] = urls["ko"]
    if private:
        robots_policy = "noindex,nofollow"
    elif has_query:
        robots_policy = "noindex,follow"
    else:
        robots_policy = (
            "index,follow,max-snippet:-1,max-image-preview:large,max-video-preview:-1"
        )
    head = [
        '<base href="/">',
        _FALLBACK_CSS,
        f"<title>{escape(title)}</title>",
        f'<meta name="description" content="{escape(desc)}">',
        f'<meta name="robots" content="{robots_policy}">',
    ]
    if keywords:
        head.append(f'<meta name="keywords" content="{escape(", ".join(keywords))}">')
    head.extend(
        [
            f'<link rel="canonical" href="{canonical}">',
            *(
                f'<link rel="alternate" hreflang="{code}" href="{url}">'
                for code, url in urls.items()
            ),
        ]
    )
    og_tags = [
        ("type", "website"),
        ("site_name", "J-unirank"),
        ("locale", LOCALES[lang]),
        *(
            ("locale:alternate", loc)
            for key, loc in LOCALES.items()
            if key != lang
        ),
        ("title", title),
        ("description", desc),
        ("url", canonical),
        ("image", og_image),
        ("image:width", "1200"),
        ("image:height", "630"),
        ("image:type", "image/png"),
        ("image:alt", title),
    ]
    head.extend(
        f'<meta property="og:{k}" content="{escape(v)}">' for k, v in og_tags
    )
    twitter_tags = [
        ("card", "summary_large_image"),
        ("title", title),
        ("description", desc),
        ("image", og_image),
    ]
    head.extend(
        f'<meta name="twitter:{k}" content="{escape(v)}">' for k, v in twitter_tags
    )
    # Keep primary schema first so existing consumers find url/inLanguage/about.
    entity = {
        "@context": "https://schema.org",
        "@type": "WebPage" if tail else "WebSite",
        "name": title,
        "url": canonical,
        "description": desc,
        "inLanguage": LANGS[lang],
    }
    if not tail:
        entity["potentialAction"] = {
            "@type": "SearchAction",
            "target": {
                "@type": "EntryPoint",
                "urlTemplate": f"{canonical}?q={{search_term_string}}",
            },
            "query-input": "required name=search_term_string",
        }
    if school:
        entity["about"] = _school_entity(origin, lang, school)
    head.append(_jsonld_tag(entity))
    if not private:
        head.append(_jsonld_tag(_organization_schema(origin, lang)))
        for schema in extra_schemas or ():
            if schema:
                head.append(_jsonld_tag(schema))
    return "\n".join(head)


def _fallback_frame(lang, labels, heading, summary, body):
    nav_items = [
        ("", labels["home_nav"]),
        ("admissions/compare/", _PAGE_META["admissions/compare/"][lang][0].split(" · ")[0].split("・")[0]),
        ("universities/", labels["universities/"].split(" · ")[0].split("・")[0]),
        ("admissions/ranking/", labels["admissions/ranking/"].split(" · ")[0].split("・")[0]),
        ("admissions/", labels["admissions/"].split(" · ")[0].split("・")[0]),
        ("universities/groups/", _PAGE_META["universities/groups/"][lang][0].split(" · ")[0].split("・")[0]),
        ("ranking/", _PAGE_META["ranking/"][lang][0].split(" · ")[0].split("・")[0]),
        ("vs/", _PAGE_META["vs/"][lang][0].split(" · ")[0].split("・")[0]),
    ]
    links = "".join(
        f'<a href="{_path(lang, tail)}">{escape(caption)}</a>'
        for tail, caption in nav_items
        if tail
    )
    return (
        f'<main class="frame catalog-fallback"><div class="catalog-bar">'
        f'<a href="{_path(lang, "")}" class="brand">'
        '<img src="/mark.svg?v=5" width="34" height="34" alt="">'
        '<img src="/logotype.svg?v=3" width="100" height="23" alt="J-unirank"></a>'
        f'{links}</div><div class="catalog-title"><h1>{escape(heading)}</h1>'
        f'<p>{escape(summary)}</p></div><div class="catalog-body">{body}</div></main>'
    )


def _profile(school, lang, labels, admissions):
    suffix = "Ko" if lang == "ko" else "Ja"
    path = f"universities/{school['id']}/"
    adm_path = f"admissions/university/{school['id']}/"
    if admissions:
        parts = [
            f'<div class="catalog-nav">'
            f'<a href="{_path(lang, path)}">{escape(labels["units"])}</a>'
            f'<a href="{_path(lang, adm_path)}">{escape(labels["results_tab"])}</a>'
            f"</div>"
        ]
        for cut in sorted(school["cuts"], key=lambda c: -int(c["year"])):
            source = cut.get("source", "")
            link = (
                f'<a href="{escape(source)}">{escape(labels["source"])}</a>'
                if source.startswith(("https://", "http://"))
                else ""
            )
            parts.append(
                f"<h3>{cut['year']} · {escape(cut['faculty' + suffix])}</h3>"
                f"<p>{escape(cut['summary' + suffix])} {link}</p>"
            )
        return "".join(parts)
    nav = [f'<a href="{_path(lang, adm_path)}">{escape(labels["results_tab"])}</a>']
    if school["cuts"]:
        nav.append(
            f'<a href="{_path(lang, path + "admissions/")}">{escape(labels["admissions/"])}</a>'
        )
    parts = [f'<div class="catalog-nav">{"".join(nav)}</div>']
    profile = school.get("profile") or {}
    meta_rows = []
    if school.get("rank") is not None:
        meta_rows.append((labels["avg"], f"{_mean(school)} (#{school['rank']})"))
    if profile.get("operator"):
        meta_rows.append(("Operator", profile["operator"]))
    if profile.get("address"):
        addr = (
            f"〒{profile['postalCode']} {profile['address']}"
            if profile.get("postalCode")
            else profile["address"]
        )
        meta_rows.append(("Address", addr))
    if profile.get("capacity"):
        meta_rows.append(("Capacity", f"{profile['capacity']:,}"))
    metrics = profile.get("metrics") or {}
    if metrics.get("employmentRate") is not None:
        meta_rows.append(("Employment", f"{metrics['employmentRate']:.2f}%"))
    if metrics.get("gradSchoolRate") is not None:
        meta_rows.append(("Graduate school", f"{metrics['gradSchoolRate']:.2f}%"))
    if metrics.get("studentFacultyRatio") is not None:
        meta_rows.append(("Students / faculty", f"{metrics['studentFacultyRatio']:.2f}"))
    tuition = school.get("tuition")
    if tuition and tuition.get("low") is not None:
        t_val = (
            f"¥{tuition['low']:,}"
            if tuition.get("high") in (None, tuition["low"])
            else f"¥{tuition['low']:,} – ¥{tuition['high']:,}"
        )
        meta_rows.append(("Tuition", t_val))
    if meta_rows:
        parts.append("<table><tbody>")
        for key, value in meta_rows:
            parts.append(f"<tr><th>{escape(key)}</th><td>{escape(str(value))}</td></tr>")
        parts.append("</tbody></table>")
    parts.append(
        f"<h2>{escape(labels['units'])}</h2><table><thead><tr><th>{escape(labels['unit'])}</th>"
        f"<th>{escape(labels['score'])}</th></tr></thead><tbody>"
    )
    for unit in school["units"]:
        heading = " · ".join(
            filter(None, (unit["faculty" + suffix], unit["major" + suffix]))
        )
        value = "BF" if unit["score"] is None else f"{unit['score']:.1f}"
        parts.append(f"<tr><td>{escape(heading)}</td><td>{value}</td></tr>")
    parts.append("</tbody></table>")
    return "".join(parts)


def _listing(schools, lang, section, labels):
    items = []
    for school in schools.values():
        if section == "admissions/ranking/" and not school["rank"]:
            continue
        if section == "admissions/" and not school["cuts"]:
            continue
        path = f"universities/{school['id']}/"
        caption = _mean(school)
        if section == "admissions/":
            path += section
            caption = str(len(school["cuts"]))
        prefix = f"{school['rank']}. " if section == "admissions/ranking/" else ""
        items.append(
            f'<li>{prefix}<a href="{_path(lang, path)}">'
            f"{escape(_name(school, lang))}</a> · {caption}</li>"
        )
        if not section and len(items) >= 20:
            break
    html = "<ul>" + "".join(items) + "</ul>"
    if not section:
        faq_items = "".join(
            f"<dt>{escape(q)}</dt><dd>{escape(a)}</dd>" for q, a in _HOME_FAQ[lang]
        )
        html += (
            f'<section class="catalog-faq"><h2>{escape(labels["faq_heading"])}</h2>'
            f"<dl>{faq_items}</dl></section>"
        )
    return html


def _school_summary(school, lang, admissions):
    name_ja = school["ja"]
    pref = school.get("pref", "")
    mean = _mean(school)
    units_n = len(school.get("units", []))
    cuts_n = len(school.get("cuts", []))
    if admissions:
        return {
            "ko": f"{name_ja}({pref}) 외국인 유학생 전형 {cuts_n}건의 EJU 출원 조건, 합격 최저점, 본고사를 확인하세요.",
            "ja": f"{name_ja}（{pref}）の外国人留学生入試{cuts_n}件のEJU出願条件・合格者最低点・個別試験と出典を確認できます。",
            "en": f"Compare {cuts_n} international student admission records, EJU thresholds, and entrance exam formats for {_name(school, 'en')} ({name_ja}).",
            "zh": f"查看{name_ja}（{pref}）{cuts_n}条外国留学生招生信息、EJU出愿条件、合格最低分及校内考形式。",
        }[lang]
    rank_text = f" · 전국 {school['rank']}위" if school.get("rank") is not None else ""
    return {
        "ko": f"{name_ja}({pref}) 평균 편차치 {mean}{rank_text}, 모집단위 {units_n}개와 입시결과·공시 지표를 확인하세요.",
        "ja": f"{name_ja}（{pref}）の平均偏差値{mean}・募集単位{units_n}件の学科別予想偏差値、2026入試結果、公式指標を確認できます。",
        "en": f"Explore {_name(school, 'en')} ({name_ja}) in {pref}: mean hensachi {mean}, {units_n} programs, 2026 admission results, and EJU admissions.",
        "zh": f"查看{name_ja}（{pref}）平均偏差值{mean}、{units_n}个专业偏差值、2026录取结果与留学生招生信息。",
    }[lang]


def _render(request, lang, section):
    origin = public_origin() or ORIGIN
    schools = request.app.state.schools
    lang_idx = tuple(LANGS).index(lang)
    labels = {k: entries[lang_idx] for k, entries in _LABELS.items()}
    school_id = request.path_params.get("school_id")
    school = None
    tail = section
    query = {"tab": ROUTES[section]}
    extra_schemas = []
    keywords = None
    if not section and not school_id:
        query["view"] = "past"
    if school_id:
        school = schools.get(school_id)
        admissions = section == "admissions/"
        if not school or (admissions and not school["cuts"]):
            raise HTTPException(404, "Unknown university or admissions page")
        tail = f"universities/{school_id}/" + (section if admissions else "")
        query.update(
            tab="directory", id=school_id, panel="cuts" if admissions else "overview"
        )
        school_label = _name(school, lang)
        heading = f"{school_label} · {labels[section if admissions else 'overview']}"
        summary = _school_summary(school, lang, admissions)
        keywords = list(
            dict.fromkeys(
                filter(
                    None,
                    (
                        school_label,
                        school["ja"],
                        school.get("en"),
                        f"{school_label} 편차치" if lang == "ko" else f"{school['ja']} 偏差値",
                        f"{school_label} 유학생 전형" if admissions and lang == "ko" else f"{school_label} 입결" if lang == "ko" else None,
                    ),
                )
            )
        )
        body = _profile(school, lang, labels, admissions)
        crumbs = [
            (labels["home_nav"], ""),
            (labels["universities/"], "universities/"),
            (school_label, f"universities/{school_id}/"),
        ]
        if admissions:
            crumbs.append((labels["admissions/"], tail))
            extra_schemas.append(
                _dataset_schema(
                    origin,
                    lang,
                    heading,
                    _clamp_desc(summary, lang),
                    tail,
                    ["EJU scores", "TOEFL/IELTS/JLPT requirements", "Entrance exam formats"],
                )
            )
        extra_schemas.append(_breadcrumb_schema(origin, lang, crumbs))
    else:
        heading = labels[section]
        summary, keywords = _ROUTE_META[section][lang]
        body = _listing(schools, lang, section, labels)
        url = origin + _path(lang, tail)
        if not section:
            extra_schemas.append(_faq_schema(lang))
            extra_schemas.append(
                _item_list_schema(
                    origin,
                    lang,
                    labels["admissions/ranking/"],
                    origin + _path(lang, "admissions/ranking/"),
                    (s for s in schools.values() if s["rank"]),
                    limit=10,
                )
            )
        else:
            list_schools = (
                (s for s in schools.values() if s["rank"])
                if section == "admissions/ranking/"
                else (s for s in schools.values() if s["cuts"])
                if section == "admissions/"
                else schools.values()
            )
            extra_schemas.append(
                _item_list_schema(origin, lang, heading, url, list_schools, limit=20)
            )
            extra_schemas.append(
                _breadcrumb_schema(origin, lang, [(labels["home_nav"], ""), (heading, tail)])
            )
    # A visit to the original home URL still honors the browser's saved language.
    if lang != "ko" or tail:
        query["lang"] = lang
    path = _path(lang, tail)
    title = f"{heading} | J-unirank"
    root = (
        f'<html lang="{LANGS[lang]}" data-path="{path}" '
        f'data-query="{escape(urlencode(query))}" data-title="{escape(title)}">'
    )
    content = _fallback_frame(lang, labels, heading, summary, body)
    shell = _SHELL.replace('<html lang="ko">', root, 1)
    shell = re.sub(
        r'<title>.*?</title>\s*<meta name="description"[^>]*>',
        lambda _: _head(
            lang,
            tail,
            title,
            summary,
            school,
            keywords=keywords,
            private=False,
            has_query=bool(request.url.query),
            extra_schemas=extra_schemas,
        ),
        shell,
        count=1,
    )
    shell = re.sub(r'<p class="loading">.*?</p>', lambda _: content, shell, count=1)
    return HTMLResponse(shell, headers={"Cache-Control": "public, max-age=300"})


# Public pages and account shells use the same language-aware router. Dynamic
# details validate both their school and the school-local record before serving.
_PAGES = {
    "admissions/compare/": ("score", "내 점수", "成績判定", "My scores", "我的成绩"),
    "universities/foundations/": (
        "foundations",
        "대학 설립 법인",
        "大学の設置者",
        "University operators",
        "大学举办者",
    ),
    "universities/groups/": (
        "groups",
        "대학군",
        "大学群",
        "University groups",
        "大学群",
    ),
    "ranking/": (
        "preference",
        "선호도 순위",
        "人気ランキング",
        "Preference rankings",
        "人气排名",
    ),
    "vs/": ("vs", "대학 투표", "大学投票", "Vote", "大学投票"),
    "ai/": ("ai", "AI 입결", "AI入試検索", "AI admissions", "AI 招生助手"),
    "mypage/": ("mypage", "마이페이지", "マイページ", "My page", "个人主页"),
    "mypage/history/": (
        "history",
        "내 투표 기록",
        "投票履歴",
        "My voting history",
        "我的投票记录",
    ),
    "mypage/compare/": (
        "workspace",
        "관심 대학 비교",
        "お気に入りの比較",
        "Compare favorites",
        "收藏对比",
    ),
    "login/": ("login", "로그인", "ログイン", "Login", "登录"),
    "register/": ("register", "회원가입", "新規登録", "Register", "注册"),
    "admin/": ("admin", "관리자", "管理者", "Administration", "管理"),
    "terms/": ("terms", "이용약관", "利用規約", "Terms", "服务条款"),
    "privacy/": (
        "privacy",
        "개인정보처리방침",
        "プライバシーポリシー",
        "Privacy",
        "隐私政策",
    ),
    "admissions/university/{school_id}/": (
        "directory",
        "입시결과",
        "入試結果",
        "Admissions",
        "录取结果",
    ),
    "admissions/unit/{record}/": (
        "unit",
        "모집단위 상세",
        "募集単位詳細",
        "Admission detail",
        "招生详情",
    ),
    "ranking/{slug}/": (
        "preference",
        "선호도 순위",
        "人気ランキング",
        "Preference rankings",
        "人气排名",
    ),
    "universities/indicators/{indicator}/": (
        "indicators",
        "대학 지표",
        "大学指標",
        "University indicators",
        "大学指标",
    ),
    "result/create/overall/": (
        "result",
        "투표 결과 만들기",
        "投票結果作成",
        "Create result",
        "生成投票结果",
    ),
    "result/{result}/": (
        "result",
        "나의 TOP 10",
        "私のTOP 10",
        "My TOP 10",
        "我的前十",
    ),
}
_INDICATORS = set(_INDICATOR_META)
_PRIVATE = {
    "login",
    "admin",
    "register",
    "result",
    "mypage",
    "workspace",
    "history",
    "saved",
    "ai",
}


def _indicator_rows(schools, indicator):
    ranked = []
    for u in schools.values():
        profile = u.get("profile") or {}
        metrics = profile.get("metrics") or {}
        val = label = None
        if indicator == "employment-rate" and metrics.get("employmentRate") is not None:
            val = metrics["employmentRate"]
            label = f"{val:.2f}%"
        elif indicator == "graduate-rate" and metrics.get("gradSchoolRate") is not None:
            val = metrics["gradSchoolRate"]
            label = f"{val:.2f}%"
        elif indicator == "students-per-faculty" and metrics.get("studentFacultyRatio") is not None:
            val = metrics["studentFacultyRatio"]
            label = f"{val:.2f}"
        elif indicator == "average-tuition" and (u.get("tuition") or {}).get("low") is not None:
            t = u["tuition"]
            val = t["low"]
            label = (
                f"¥{t['low']:,}"
                if t.get("high") in (None, t["low"])
                else f"¥{t['low']:,} – ¥{t['high']:,}"
            )
        elif indicator == "capacity" and profile.get("capacity"):
            val = profile["capacity"]
            label = f"{val:,}"
        elif indicator == "units":
            val = len(u.get("units", []))
            label = f"{val:,}"
        elif indicator == "faculties":
            val = len(u.get("faculties", []))
            label = f"{val:,}"
        elif indicator == "admissions" and u.get("cuts"):
            val = len(u["cuts"])
            label = f"{val:,}"
        elif indicator == "exams":
            cnt = sum(bool(c.get("exams")) for c in u.get("cuts", []))
            if cnt:
                val, label = cnt, f"{cnt:,}"
        elif indicator == "spread" and u.get("hi") is not None and u.get("lo") is not None:
            val = round(u["hi"] - u["lo"], 1)
            label = f"{val:.1f} ({u['lo']:.1f}–{u['hi']:.1f})"
        elif indicator == "campuses" and profile.get("campuses"):
            cnt = len({(c.get("label"), c.get("address")) for c in profile["campuses"]})
            if cnt:
                val, label = cnt, f"{cnt:,}"
        if val is not None:
            ranked.append((val, u, label))
    asc = indicator in {"average-tuition", "students-per-faculty"}
    ranked.sort(key=lambda item: (item[0] if asc else -item[0], item[1]["ja"]))
    return ranked


_PHASE_LABELS = {
    "前期": ("전기", "前期", "Early", "前期"),
    "前": ("전기", "前期", "Early", "前期"),
    "後期": ("후기", "後期", "Late", "后期"),
    "後": ("후기", "後期", "Late", "后期"),
    "中期": ("중기", "中期", "Middle", "中期"),
    "中": ("중기", "中期", "Middle", "中期"),
    "別日程": ("별도일정", "別日程", "Separate", "其他日程"),
    "別": ("별도일정", "別日程", "Separate", "其他日程"),
    "一般": ("일반선발", "一般選抜", "General", "一般选拔"),
    "一般２": ("일반 2기", "一般２", "General II", "一般二期"),
    "共通テ": ("공통테스트", "共通テスト", "Common Test", "共通考试"),
    "共通テ２": ("공통테스트 2기", "共通テ２", "Common Test II", "共通二期"),
    "suisen": ("학교추천형", "学校推薦型", "Recommendation", "学校推荐型"),
    "sougou": ("종합형", "総合型", "Holistic", "综合型"),
}


def _short_ko_school(school):
    ko = school.get("ko") or school["ja"]
    return re.sub(r"대학$", "대", ko) if len(ko) >= 4 else ko


def _localized_unit_name(school, series, row, lang, faculty_labels=None):
    lang_idx = tuple(LANGS).index(lang)
    fac_ja = str(row[0] or "").strip()
    unit_ja = str(row[1] or "").strip()
    phase_raw = str(row[2] or "").strip()
    phase = _PHASE_LABELS.get(phase_raw, (phase_raw,) * 4)[lang_idx]
    if lang == "ko":
        fac_map = dict(school.get("faculties") or ())
        fac_ko = fac_map.get(fac_ja) or (faculty_labels or {}).get(fac_ja) or ""
        major_ko = str(row[9 if series == "methods" else 8] or "").strip()
        track_ko = str(row[10 if series == "methods" else 9] or "").strip()
        parts = []
        if fac_ko and (not major_ko or (fac_ko.rstrip("학부과") not in major_ko and major_ko.rstrip("학부과") not in fac_ko)):
            parts.append(fac_ko)
        if major_ko:
            parts.append(major_ko)
        elif not parts:
            parts.append(unit_ja or fac_ja)
        if track_ko and track_ko not in " ".join(parts):
            parts.append(track_ko)
        if phase and phase not in " ".join(parts):
            parts.append(phase)
        return " ".join(parts).strip() or " · ".join(
            str(x) for x in (fac_ja, unit_ja, phase_raw) if x
        )
    parts = [p for p in (fac_ja, unit_ja) if p]
    if phase and phase not in " ".join(parts):
        parts.append(phase)
    return " ".join(parts).strip()


def _university_admissions_body(school, lang, labels, raw_entries):
    school_id = school["id"]
    nav = [
        f'<a href="{_path(lang, f"universities/{school_id}/")}">{escape(labels["overview"])}</a>'
    ]
    if school.get("cuts"):
        nav.append(
            f'<a href="{_path(lang, f"universities/{school_id}/admissions/")}">{escape(labels["admissions/"])}</a>'
        )
    parts = [f'<div class="catalog-nav">{"".join(nav)}</div>']
    data = json.loads(raw_entries) if raw_entries else {}
    past_rows = []
    for series in ("results", "special"):
        section_data = data.get(series) or {}
        table = section_data.get("table")
        fac_labels = section_data.get("faculties") or {}
        if table:
            for idx, r in enumerate(table[1]):
                past_rows.append((series, idx, r, fac_labels))
    if past_rows:
        parts.append(
            f"<h2>{escape(labels['results_tab'])} ({len(past_rows):,})</h2>"
            f"<table><thead><tr><th>{escape(labels['unit'])}</th>"
            f"<th>{escape(labels['applied'])}</th><th>{escape(labels['admitted'])}</th>"
            f"<th>{escape(labels['ratio'])}</th></tr></thead><tbody>"
        )
        for series, idx, r, fac_labels in past_rows:
            unit_name = _localized_unit_name(school, series, r, lang, fac_labels)
            href = _path(lang, f"admissions/unit/{school_id}-{series}-{idx}/")
            applied = f"{r[3]:,}" if isinstance(r[3], (int, float)) else "–"
            admitted = f"{r[5]:,}" if isinstance(r[5], (int, float)) else "–"
            ratio = f"{r[6]} : 1" if isinstance(r[6], (int, float)) else "–"
            parts.append(
                f'<tr><td><a href="{href}">{escape(unit_name)}</a></td>'
                f"<td>{applied}</td><td>{admitted}</td><td>{ratio}</td></tr>"
            )
        parts.append("</tbody></table>")
    methods_data = data.get("methods") or {}
    methods = methods_data.get("table")
    method_facs = methods_data.get("faculties") or {}
    if methods and methods[1]:
        parts.append(
            f"<h2>{escape(labels['methods_tab'])} ({len(methods[1]):,})</h2>"
            f"<table><thead><tr><th>{escape(labels['unit'])}</th>"
            f"<th>{escape(labels['score'])}</th><th>{escape(labels['common_rate'])}</th></tr></thead><tbody>"
        )
        for idx, r in enumerate(methods[1]):
            unit_name = _localized_unit_name(school, "methods", r, lang, method_facs)
            href = _path(lang, f"admissions/unit/{school_id}-methods-{idx}/")
            dev = str(r[4]) if r[4] is not None else "–"
            ct = f"{r[6][2]}%" if isinstance(r[6], list) and len(r[6]) >= 3 and r[6][2] is not None else "–"
            parts.append(
                f'<tr><td><a href="{href}">{escape(unit_name)}</a></td>'
                f"<td>{escape(dev)}</td><td>{escape(ct)}</td></tr>"
            )
        parts.append("</tbody></table>")
    return "".join(parts), len(past_rows), len(methods[1]) if methods else 0


def _unit_detail_body(school, lang, labels, series, row, is_active_school):
    nav = []
    if is_active_school:
        nav.append(
            f'<a href="{_path(lang, f"universities/{school["id"]}/")}">{escape(_name(school, lang))}</a>'
        )
        nav.append(
            f'<a href="{_path(lang, f"admissions/university/{school["id"]}/")}">{escape(labels["results_tab"])}</a>'
        )
    parts = [f'<div class="catalog-nav">{"".join(nav)}</div>' if nav else ""]
    metrics = []
    if series == "methods":
        if row[4] is not None:
            metrics.append((labels["score"], str(row[4])))
        if isinstance(row[6], list) and len(row[6]) >= 3:
            metrics.append((labels["common_rate"], f"{row[6][0]}/{row[6][1]} ({row[6][2]}%)"))
    else:
        if row[3] is not None:
            metrics.append(
                (
                    labels["applied"],
                    f"{row[3]:,}" if isinstance(row[3], (int, float)) else str(row[3]),
                )
            )
        if row[5] is not None:
            metrics.append(
                (
                    labels["admitted"],
                    f"{row[5]:,}" if isinstance(row[5], (int, float)) else str(row[5]),
                )
            )
        if row[6] is not None:
            metrics.append(
                (
                    labels["ratio"],
                    f"{row[6]} : 1" if isinstance(row[6], (int, float)) else str(row[6]),
                )
            )
        if isinstance(row[7], list) and row[7]:
            pts = row[7]
            if pts[0] is not None:
                denom = f" / {pts[1]}" if len(pts) > 1 and pts[1] is not None else ""
                metrics.append((labels["min_score"], f"{pts[0]}{denom}"))
    if metrics:
        parts.append("<table><tbody>")
        for k, v in metrics:
            parts.append(f"<tr><th>{escape(k)}</th><td>{escape(v)}</td></tr>")
        parts.append("</tbody></table>")
    return "".join(parts), metrics


def _page(request, lang, section):
    origin = public_origin() or ORIGIN
    schools = request.app.state.schools
    lang_idx = tuple(LANGS).index(lang)
    labels = {k: entries[lang_idx] for k, entries in _LABELS.items()}
    tab, *titles = _PAGES[section]
    params = request.path_params
    heading = titles[lang_idx]
    summary = heading
    keywords = None
    query = {"tab": tab, "lang": lang}
    school = None
    extra_schemas = []
    body = ""
    private = tab in _PRIVATE

    if tab in {"directory", "unit"}:
        if tab == "unit":
            match = re.fullmatch(
                r"([a-f0-9]{10}|history[0-9]+)-(results|methods|special)-(0|[1-9][0-9]{0,5})",
                params["record"],
            )
            if not match:
                raise HTTPException(404)
            key, series, idx = match.groups()
            entries = request.app.state.entries.get(key)
            parsed_entries = json.loads(entries) if entries else {}
            series_data = parsed_entries.get(series) or {}
            rows = series_data.get("table", [None, []])[1]
            if int(idx) >= len(rows):
                raise HTTPException(404)
            row = rows[int(idx)]
            fac_labels = series_data.get("faculties") or {}
            query.update(record=params["record"])
            is_active = key in schools
            school = schools.get(key) or request.app.state.archive.get(key)
            if not school:
                raise HTTPException(404)
            school_label = _name(school, lang)
            unit_label = _localized_unit_name(school, series, row, lang, fac_labels)
            orig_ja = " ".join(str(x) for x in (row[0], row[1], row[2]) if x)
            body, metric_pairs = _unit_detail_body(
                school, lang, labels, series, row, is_active
            )
            metric_snippet = ", ".join(f"{k} {v}" for k, v in metric_pairs[:3])
            edition = "2027" if series == "methods" else "2026"
            if lang == "ko":
                short_school = _short_ko_school(school)
                if series == "methods":
                    dev = row[4]
                    ct = (
                        row[6][2]
                        if isinstance(row[6], list) and len(row[6]) >= 3
                        else None
                    )
                    highlight = (
                        f" 편차치 {dev}"
                        if dev is not None
                        else f" 공통테스트 {ct}%"
                        if ct is not None
                        else ""
                    )
                    heading = f"{short_school} {unit_label}{highlight} · 2027 예상 입결"
                else:
                    has_min = isinstance(row[7], list) and row[7] and row[7][0] is not None
                    suffix = "2026 입결·합격 최저점" if has_min else "2026 입시결과·경쟁률"
                    heading = f"{short_school} {unit_label} · {suffix}"
            elif lang == "ja":
                if series == "methods":
                    dev = row[4]
                    highlight = f" 予想偏差値{dev}" if dev is not None else ""
                    heading = f"{school['ja']} {unit_label}{highlight}・2027入試予想"
                else:
                    has_min = isinstance(row[7], list) and row[7] and row[7][0] is not None
                    suffix = "2026入試結果・合格最低点" if has_min else "2026入試結果・倍率"
                    heading = f"{school['ja']} {unit_label} {suffix}"
            elif lang == "en":
                if series == "methods":
                    dev = row[4]
                    highlight = f" Hensachi {dev}" if dev is not None else ""
                    heading = f"{school_label} {unit_label}{highlight} · 2027 Forecast"
                else:
                    heading = f"{school_label} {unit_label} · 2026 Admission Results"
            else:
                if series == "methods":
                    dev = row[4]
                    highlight = f" 预测偏差值{dev}" if dev is not None else ""
                    heading = f"{school['ja']} {unit_label}{highlight} · 2027招生预测"
                else:
                    heading = f"{school['ja']} {unit_label} · 2026录取结果"
            summary = {
                "ko": f"{school_label} {unit_label} {edition}학년도 입결{': ' + metric_snippet if metric_snippet else ''} 정보를 확인하세요.",
                "ja": f"{school['ja']} {unit_label}の{edition}年度公式データ{'（' + metric_snippet + '）' if metric_snippet else ''}を確認できます。",
                "en": f"{edition} admission data for {school_label} {unit_label}{': ' + metric_snippet if metric_snippet else ''}.",
                "zh": f"查看{school['ja']} {unit_label} {edition}年度公开招生数据{'：' + metric_snippet if metric_snippet else ''}。",
            }[lang]
            keywords = list(
                dict.fromkeys(
                    filter(
                        None,
                        (
                            _short_ko_school(school) if lang == "ko" else school_label,
                            school_label,
                            school["ja"],
                            unit_label,
                            orig_ja,
                            f"{_short_ko_school(school)} {unit_label} 입결" if lang == "ko" else None,
                            f"{edition} 입결" if lang == "ko" else edition,
                        ),
                    )
                )
            )
            crumbs = [(labels["home_nav"], "")]
            if is_active:
                crumbs.append((school_label, f"universities/{key}/"))
                crumbs.append((labels["results_tab"], f"admissions/university/{key}/"))
            crumbs.append((unit_label, section.format_map(params)))
            extra_schemas.append(_breadcrumb_schema(origin, lang, crumbs))
        else:
            key = params["school_id"]
            query.update(id=key, panel="past")
            school = schools.get(key)
            if not school:
                raise HTTPException(404)
            school_label = _name(school, lang)
            heading = {
                "ko": f"{school_label} 2026 입시결과 · 2027 전형별 예상 편차치",
                "ja": f"{school['ja']} 2026入試結果・2027方式別予想偏差値",
                "en": f"{school_label} 2026 Admission Results & 2027 Forecasts",
                "zh": f"{school['ja']} 2026录取结果与2027预测偏差值",
            }[lang]
            body, past_n, method_n = _university_admissions_body(
                school, lang, labels, request.app.state.entries.get(key)
            )
            summary = {
                "ko": f"{school['ja']} 2026 입시결과 {past_n:,}건과 2027 방식별 예상 편차치 {method_n:,}건, 경쟁률·최저점을 확인하세요.",
                "ja": f"{school['ja']}の2026年度入試結果{past_n:,}件と2027年度方式別予想{method_n:,}件（倍率・最低点・共テ得点率）を確認できます。",
                "en": f"Explore {past_n:,} official 2026 admission results and {method_n:,} 2027 hensachi forecasts for {school_label} ({school['ja']}).",
                "zh": f"查询{school['ja']} 2026年度{past_n:,}条录取结果及2027年度{method_n:,}条方式别预测偏差值与竞争比。",
            }[lang]
            keywords = [
                school_label,
                school["ja"],
                f"{school_label} 입시결과" if lang == "ko" else f"{school['ja']} 入試結果",
                f"{school_label} 편차치" if lang == "ko" else f"{school['ja']} 偏差値",
            ]
            tail_now = section.format_map(params)
            extra_schemas.append(
                _dataset_schema(
                    origin,
                    lang,
                    heading,
                    _clamp_desc(summary, lang),
                    tail_now,
                    ["Applicants", "Admitted count", "Competition ratio", "Minimum score", "2027 Estimated hensachi"],
                )
            )
            extra_schemas.append(
                _breadcrumb_schema(
                    origin,
                    lang,
                    [
                        (labels["home_nav"], ""),
                        (school_label, f"universities/{key}/"),
                        (labels["results_tab"], tail_now),
                    ],
                )
            )
    elif tab == "indicators":
        indicator = params["indicator"]
        if indicator not in _INDICATORS:
            raise HTTPException(404)
        query.update(indicator=indicator)
        heading, summary, keywords = _INDICATOR_META[indicator][lang]
        ranked = _indicator_rows(schools, indicator)
        tail_now = section.format_map(params)
        switcher = "".join(
            f'<a href="{_path(lang, f"universities/indicators/{slug}/")}">'
            f"{escape(_INDICATOR_META[slug][lang][0].split(' · ')[0].split('・')[0])}</a>"
            for slug in sorted(_INDICATORS)
        )
        rows_html = "".join(
            f'<tr><td>{pos}. <a href="{_path(lang, f"universities/{u["id"]}/")}">'
            f"{escape(_name(u, lang))}</a></td><td>{escape(val_label)}</td></tr>"
            for pos, (_, u, val_label) in enumerate(ranked[:50], 1)
        )
        body = (
            f'<div class="catalog-nav">{switcher}</div>'
            f"<table><tbody>{rows_html}</tbody></table>"
        )
        extra_schemas.append(
            _item_list_schema(
                origin,
                lang,
                heading,
                origin + _path(lang, tail_now),
                (u for _, u, _ in ranked),
                limit=20,
            )
        )
        extra_schemas.append(
            _breadcrumb_schema(
                origin,
                lang,
                [
                    (labels["home_nav"], ""),
                    (labels["admissions/ranking/"], "admissions/ranking/"),
                    (heading, tail_now),
                ],
            )
        )
    elif tab == "preference":
        slug = params.get("slug", "")
        if slug:
            if slug not in _PREFERENCE_SLUGS:
                raise HTTPException(404)
            kind_filter, slug_titles, slug_descs = _PREFERENCE_SLUGS[slug]
            if kind_filter:
                query.update(type=kind_filter)
            heading = slug_titles[lang_idx]
            summary = slug_descs[lang_idx]
            keywords = _PAGE_META["ranking/"][lang][2]
        else:
            kind_filter = ""
            heading, summary, keywords = _PAGE_META["ranking/"][lang]
        tail_now = section.format_map(params)
        matched = [
            s
            for s in schools.values()
            if s["rank"] and (not kind_filter or s["type"] == kind_filter)
        ]
        nav = "".join(
            f'<a href="{_path(lang, "ranking/" if k == "overall" else f"ranking/{k}/")}">'
            f"{escape(_PREFERENCE_SLUGS[k][1][lang_idx])}</a>"
            for k in ("overall", "national", "public", "private")
        )
        items = "".join(
            f'<li>{pos}. <a href="{_path(lang, f"universities/{u["id"]}/")}">'
            f"{escape(_name(u, lang))}</a> · {_mean(u)}</li>"
            for pos, u in enumerate(matched[:30], 1)
        )
        body = f'<div class="catalog-nav">{nav}</div><ul>{items}</ul>'
        extra_schemas.append(
            _item_list_schema(
                origin, lang, heading, origin + _path(lang, tail_now), matched, limit=20
            )
        )
        extra_schemas.append(
            _breadcrumb_schema(
                origin,
                lang,
                [
                    (labels["home_nav"], ""),
                    (labels["admissions/ranking/"], "admissions/ranking/"),
                    (heading, tail_now),
                ],
            )
        )
    elif tab == "groups":
        heading, summary, keywords = _PAGE_META[section][lang]
        by_group = {}
        for u in schools.values():
            for g in u.get("groups", []):
                entry = by_group.setdefault(g["id"], (g["order"], g, []))
                entry[2].append(u)
        sections_html = []
        top_members = []
        for _, g, members in sorted(by_group.values(), key=lambda x: x[0]):
            g_label = f"{g['ko']} ({g['ja']})" if lang == "ko" and g["ko"] != g["ja"] else g["ja"]
            links = "".join(
                f'<li><a href="{_path(lang, f"universities/{u["id"]}/")}">'
                f"{escape(_name(u, lang))}</a> · {_mean(u)}</li>"
                for u in members
            )
            sections_html.append(f"<h2>{escape(g_label)}</h2><ul>{links}</ul>")
            top_members.extend(members)
        body = "".join(sections_html)
        extra_schemas.append(
            _item_list_schema(
                origin,
                lang,
                heading,
                origin + _path(lang, section),
                list({u["id"]: u for u in top_members}.values()),
                limit=25,
            )
        )
        extra_schemas.append(
            _breadcrumb_schema(
                origin,
                lang,
                [
                    (labels["home_nav"], ""),
                    (labels["universities/"], "universities/"),
                    (heading, section),
                ],
            )
        )
    elif tab == "foundations":
        heading, summary, keywords = _PAGE_META[section][lang]
        by_op = defaultdict(list)
        for u in schools.values():
            op = (u.get("profile") or {}).get("operator")
            if op:
                by_op[op].append(u)
        ordered_ops = sorted(by_op.items(), key=lambda item: (-len(item[1]), item[0]))
        rows_html = []
        for op, members in ordered_ops[:80]:
            links = ", ".join(
                f'<a href="{_path(lang, f"universities/{u["id"]}/")}">{escape(_name(u, lang))}</a>'
                for u in members[:6]
            )
            rows_html.append(f"<tr><th>{escape(op)}</th><td>{links}</td></tr>")
        body = f"<table><tbody>{''.join(rows_html)}</tbody></table>"
        extra_schemas.append(
            _breadcrumb_schema(
                origin,
                lang,
                [
                    (labels["home_nav"], ""),
                    (labels["universities/"], "universities/"),
                    (heading, section),
                ],
            )
        )
    elif tab == "score":
        heading, summary, keywords = _PAGE_META[section][lang]
        eligible = [
            u
            for u in schools.values()
            if any(c.get("rules") and not c.get("survey") for c in u.get("cuts", []))
        ]
        items = "".join(
            f'<li><a href="{_path(lang, f"universities/{u["id"]}/admissions/")}">'
            f"{escape(_name(u, lang))}</a> · {len(u['cuts'])}</li>"
            for u in eligible[:30]
        )
        body = f"<ul>{items}</ul>"
        extra_schemas.append(
            _webapp_schema(origin, lang, heading, _clamp_desc(summary, lang), section)
        )
        extra_schemas.append(
            _breadcrumb_schema(
                origin, lang, [(labels["home_nav"], ""), (heading, section)]
            )
        )
    elif tab == "vs":
        heading, summary, keywords = _PAGE_META[section][lang]
        body = (
            f'<div class="catalog-nav">'
            f'<a href="{_path(lang, "ranking/")}">{escape(_PAGE_META["ranking/"][lang][0])}</a>'
            f'<a href="{_path(lang, "admissions/ranking/")}">{escape(labels["admissions/ranking/"])}</a>'
            f"</div>"
        )
        extra_schemas.append(
            _webapp_schema(origin, lang, heading, _clamp_desc(summary, lang), section)
        )
        extra_schemas.append(
            _breadcrumb_schema(
                origin, lang, [(labels["home_nav"], ""), (heading, section)]
            )
        )
    elif section in _PAGE_META:
        heading, summary, keywords = _PAGE_META[section][lang]
        body = f'<p><a href="{_path(lang, "")}">J-unirank</a></p>'
        extra_schemas.append(
            _breadcrumb_schema(
                origin, lang, [(labels["home_nav"], ""), (heading, section)]
            )
        )
    elif tab == "result":
        value = params.get("result", "create")
        if params and not re.fullmatch(
            r"[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}", value
        ):
            raise HTTPException(404)
        query.update(result=value)

    tail = section.format_map(params)
    title = f"{heading} | J-unirank"
    shell = _SHELL.replace(
        '<html lang="ko">',
        f'<html lang="{LANGS[lang]}" data-path="{_path(lang, tail)}" data-query="{escape(urlencode(query))}" data-title="{escape(title)}">',
        1,
    )
    head = _head(
        lang,
        tail,
        title,
        summary,
        school,
        keywords=keywords,
        private=private,
        has_query=bool(request.url.query),
        extra_schemas=extra_schemas,
    )
    shell = re.sub(
        r'<title>.*?</title>\s*<meta name="description"[^>]*>',
        lambda _: head,
        shell,
        count=1,
    )
    fallback = (
        f'<div class="frame catalog-fallback"><h1>{escape(heading)}</h1><a href="{_path(lang, "")}">J-unirank</a></div>'
        if private
        else _fallback_frame(lang, labels, heading, summary, body)
    )
    shell = shell.replace('<p class="loading">J-unirank …</p>', fallback, 1)
    return HTMLResponse(
        shell,
        headers={
            "Cache-Control": "private, no-store" if private else "public, max-age=300"
        },
    )


_REDIRECTS = {
    "assemblies/": ("", 308),
    "rankings/": ("admissions/ranking/", 308),
    "favorites/": ("mypage/", 307),
    "ranking/overall/": ("ranking/", 307),
}


def _entry(lang, section):
    def serve(request: Request):
        if section in _REDIRECTS:
            target, status = _REDIRECTS[section]
            url = _path(lang, target)
            if request.url.query:
                url += "?" + request.url.query
            return RedirectResponse(url, status_code=status)
        # Only unprefixed HTML negotiates a locale. Render it on the first
        # response so the fallback and the SPA agree without another round trip.
        selected = _visitor_language(request) if lang == "ko" else lang
        render = _page if section in _PAGES else _render
        response = render(request, selected, section)
        response.headers["Content-Language"] = LANGS[selected]
        if lang == "ko":
            response.headers["Cache-Control"] = "private, no-store"
            response.headers["Vary"] = (
                "Accept-Language, CF-IPCountry, Cookie, User-Agent"
            )
        return response

    return serve


# Register exact language prefixes so static files and /api/* are never swallowed.
for _lang in LANGS:
    for _section in [*ROUTES, *_REDIRECTS, *_PAGES]:
        router.add_api_route(
            _path(_lang, _section), _entry(_lang, _section), methods=["GET", "HEAD"]
        )
    for _suffix, _section in [("", "universities/"), ("admissions/", "admissions/")]:
        router.add_api_route(
            _path(_lang, "universities/{school_id}/" + _suffix),
            _entry(_lang, _section),
            methods=["GET", "HEAD"],
        )


_ROBOTS_ALLOW_API = (
    "/api/catalog",
    "/api/health",
    "/api/results",
    "/api/special",
    "/api/methods",
    "/api/coverage",
    "/api/rankings",
    "/api/universities/",
    "/api/logos/",
    "/api/thumbs/",
)

_ROBOTS_DISALLOW = (
    "/api/",
    "/docs",
    "/openapi.json",
    "/oauth2/",
    "/admin/",
    "/mypage/",
    "/login/",
    "/register/",
    "/result/",
    "/favorites/",
    "/ai/",
)


@router.api_route("/robots.txt", methods=["GET", "HEAD"])
def robots():
    origin = public_origin() or ORIGIN
    disallow = list(_ROBOTS_DISALLOW)
    for prefix in ("ja", "en", "zh"):
        for tail in ("admin/", "mypage/", "login/", "register/", "result/", "favorites/", "ai/"):
            disallow.append(f"/{prefix}/{tail}")
    allow_api = "\n".join(f"Allow: {path}" for path in _ROBOTS_ALLOW_API)
    rules = "\n".join(f"Disallow: {path}" for path in disallow)
    agents = "\n".join(
        f"User-agent: {ua}"
        for ua in ("*", "Yeti", "Googlebot", "Bingbot", "Baiduspider")
    )
    return PlainTextResponse(
        f"{agents}\nAllow: /\n{allow_api}\n{rules}\n"
        f"Sitemap: {origin}/sitemap.xml\n"
        f"Sitemap: {origin}/sitemap-units.xml\n",
        headers={"Cache-Control": "public, max-age=300"},
    )


def _data_lastmod():
    data_dir = ROOT / "data"
    latest = max(
        (p.stat().st_mtime for p in data_dir.rglob("*.json")),
        default=0,
    )
    if latest <= 0:
        return datetime.now(KST).strftime("%Y-%m-%d")
    return datetime.fromtimestamp(latest, KST).strftime("%Y-%m-%d")


def _sitemap_meta(tail, lang):
    if tail == "":
        freq, prio = "daily", 1.0
    elif tail in {"admissions/ranking/", "admissions/", "universities/"}:
        freq, prio = "weekly", 0.9
    elif tail in {
        "admissions/compare/",
        "universities/groups/",
        "universities/foundations/",
        "ranking/",
        "vs/",
    } or tail.startswith("universities/indicators/"):
        freq, prio = "weekly", 0.8
    elif tail in {"terms/", "privacy/"}:
        freq, prio = "monthly", 0.3
    elif tail.startswith("universities/") and not tail.endswith("admissions/"):
        freq, prio = "weekly", 0.8
    else:
        freq, prio = "weekly", 0.7
    if lang != "ko":
        prio = max(0.3, round(prio - 0.1, 1))
    return freq, f"{prio:.1f}"


@lru_cache(maxsize=2)
def _sitemap(origin, schools, lastmod):
    tails = list(ROUTES)
    tails.extend(
        path
        for path, (tab, *_) in _PAGES.items()
        if "{" not in path and tab not in _PRIVATE
    )
    tails.extend(f"universities/indicators/{key}/" for key in sorted(_INDICATORS))
    for key, has_admissions in schools:
        tails.append(f"universities/{key}/")
        tails.append(f"admissions/university/{key}/")
        if has_admissions:
            tails.append(f"universities/{key}/admissions/")
    chunks = []
    for tail in tails:
        alternates = "".join(
            f'<xhtml:link rel="alternate" hreflang="{code}" href="{origin}{_path(k, tail)}"/>'
            for k, code in LANGS.items()
        ) + f'<xhtml:link rel="alternate" hreflang="x-default" href="{origin}{_path("ko", tail)}"/>'
        for lang in LANGS:
            freq, prio = _sitemap_meta(tail, lang)
            chunks.append(
                f"<url><loc>{origin}{_path(lang, tail)}</loc>"
                f"<lastmod>{lastmod}</lastmod>"
                f"<changefreq>{freq}</changefreq>"
                f"<priority>{prio}</priority>"
                f"{alternates}</url>"
            )
    return (
        '<?xml version="1.0" encoding="UTF-8"?>'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" '
        'xmlns:xhtml="http://www.w3.org/1999/xhtml">'
        + "".join(chunks)
        + "</urlset>"
    )


@router.api_route("/sitemap.xml", methods=["GET", "HEAD"])
def sitemap(request: Request):
    schools = request.app.state.schools
    body = _sitemap(
        public_origin() or ORIGIN,
        tuple((key, bool(row["cuts"])) for key, row in schools.items()),
        _data_lastmod(),
    )
    return Response(
        body,
        media_type="application/xml",
        headers={"Cache-Control": "public, max-age=3600"},
    )


@lru_cache(maxsize=2)
def _sitemap_units(origin, unit_records, lastmod):
    chunks = [
        f"<url><loc>{origin}/admissions/unit/{record}/</loc>"
        f"<lastmod>{lastmod}</lastmod>"
        f"<changefreq>monthly</changefreq>"
        f"<priority>0.6</priority></url>"
        for record in unit_records
    ]
    return (
        '<?xml version="1.0" encoding="UTF-8"?>'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
        + "".join(chunks)
        + "</urlset>"
    )


@router.api_route("/sitemap-units.xml", methods=["GET", "HEAD"])
def sitemap_units(request: Request):
    """High-value recruitment unit sitemap (published 2026 scores + major 2027 forecasts)."""
    records = getattr(request.app.state, "sitemap_unit_records", None)
    if records is None:
        schools = request.app.state.schools
        entries = request.app.state.entries
        found = []
        for sid, raw in entries.items():
            data = json.loads(raw)
            res_table = (data.get("results") or {}).get("table")
            if res_table:
                for idx, r in enumerate(res_table[1]):
                    if r[7] is not None:
                        found.append(f"{sid}-results-{idx}")
            school = schools.get(sid)
            if not school:
                continue
            is_major = (
                school.get("type") in ("国立", "公立")
                or bool(school.get("groups"))
                or (school.get("avg") or 0) >= 55
            )
            if is_major:
                met_table = (data.get("methods") or {}).get("table")
                if met_table:
                    for idx, r in enumerate(met_table[1]):
                        has_dev = isinstance(r[4], (int, float))
                        has_ct = (
                            isinstance(r[6], list)
                            and len(r[6]) >= 3
                            and r[6][2] is not None
                        )
                        if has_dev or has_ct:
                            found.append(f"{sid}-methods-{idx}")
        records = tuple(found)
        request.app.state.sitemap_unit_records = records
    body = _sitemap_units(public_origin() or ORIGIN, records, _data_lastmod())
    return Response(
        body,
        media_type="application/xml",
        headers={"Cache-Control": "public, max-age=3600"},
    )
