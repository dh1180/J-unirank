"""Localized HTML entry points for the same catalog and application shell."""

import json
import os
import re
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


def public_origin():
    """Use only the operator's HTTPS origin in links and OAuth callbacks."""
    value = os.getenv("JU_PUBLIC_URL", "").strip().rstrip("/").lower()
    if value and (
        not re.fullmatch(r"https://[a-z0-9.-]+(?::[0-9]+)?", value)
        or urlsplit(value).port == 0
    ):
        raise ValueError("JU_PUBLIC_URL must be an HTTPS origin without a path")
    return value.removesuffix(":443")


ORIGIN = public_origin() or "https://j-unirank.kro.kr"
LANGS = {"ko": "ko", "ja": "ja", "en": "en", "zh": "zh-Hans"}
LOCALES = {"ko": "ko_KR", "ja": "ja_JP", "en": "en_US", "zh": "zh_CN"}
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
.catalog-fallback h2,.catalog-fallback h3 {margin:16px 0 6px}
.catalog-fallback .catalog-body {background:white;border:1px solid var(--stroke);
    border-radius:16px;padding:clamp(16px,2.5vw,32px)}
.catalog-fallback ul {columns:17rem;list-style:none;margin:0;padding:0}
.catalog-fallback li {padding:8px 0;break-inside:avoid}
.catalog-fallback a {font-size:15px}
.catalog-fallback table {width:100%;border-collapse:collapse;text-align:left}
.catalog-fallback th,.catalog-fallback td {border-bottom:1px solid var(--stroke);padding:10px}
.catalog-fallback tr>*:last-child {text-align:right;color:var(--accent)}
@media (min-width:960px) {
 .catalog-fallback .catalog-title {background:url("/landscape.svg") right bottom / auto 170px
    no-repeat,linear-gradient(105deg,#fff1e8,#ffe7d6);padding-right:46%;min-height:184px}
}
</style>"""

# Keep names and entrance requirements in their original language if no
# verified translation is available. Numbers come from ranking.prepare().
_LABELS = {
    "": (
        "일본 대학 전형별 입시결과와 학과별 편차치, 유학생 전형",
        "日本の大学の入試結果・学科別偏差値と留学生入試",
        "Japanese university admission results, scores and international admissions",
        "日本大学录取结果、专业偏差值与留学生入学考试",
    ),
    "universities/": (
        "일본 대학 목록",
        "大学一覧",
        "Universities in Japan",
        "日本大学一览",
    ),
    "admissions/ranking/": (
        "일본 대학 편차치 순위",
        "大学偏差値ランキング",
        "Japanese university rankings by hensachi",
        "日本大学偏差值排名",
    ),
    "admissions/": (
        "외국인 유학생 전형",
        "外国人留学生入試",
        "International admissions",
        "外国留学生招生",
    ),
    "avg": ("평균 편차치", "平均偏差値", "Mean hensachi", "平均偏差值"),
    "unit": ("학과·모집단위", "学科・募集単位", "Programs", "专业与招生单位"),
    "overview": (
        "대학 정보 · 입시결과 · 편차치",
        "大学情報・入試結果・偏差値",
        "Overview, results and scores",
        "大学信息、录取结果与偏差值",
    ),
    "units": ("학과별 편차치", "学科別偏差値", "Program scores", "专业偏差值"),
    "score": ("예상 편차치", "予想偏差値", "Estimated hensachi", "预测偏差值"),
    "criteria": (
        "EJU 출원 조건과 본고사 정보를 비교하세요. 지원 전 대학의 해당 연도 모집요강을 확인하세요.",
        "EJUの出願条件や個別試験を比較できます。出願前に必ず当該年度の大学の募集要項をご確認ください。",
        "Compare EJU requirements and entrance exams. Check the university’s current guidelines before applying.",
        "比较EJU报考条件和校内考试，报考前请查阅大学当年的招生简章。",
    ),
    "method": (
        "수치가 공개된 모집단위별 편차치를 한 번씩 반영한 산술평균입니다. BF는 평균에서 제외합니다.",
        "数値のある募集単位の偏差値を各1回集計した算術平均です。BFは除外しています。",
        "Each program with a numeric score contributes once to the mean. BF entries are excluded.",
        "每个有数值的招生单位计入一次算术平均值，不包括BF。",
    ),
    "home": (
        "일본 대학 {n}곳의 학과별 편차치, EJU 점수 기준과 본고사를 비교해 보세요.",
        "日本の大学{n}校の学科別偏差値やEJUの得点基準、個別試験を比較できます。",
        "Browse {n} universities in Japan. Compare program scores, EJU thresholds and entrance exams.",
        "浏览日本{n}所大学，比较各专业偏差值、EJU成绩要求及校内考试。",
    ),
    "source": ("원문", "出典", "Source", "原文"),
}


def _path(lang, tail):
    return ("/" if lang == "ko" else f"/{lang}/") + tail


def _name(school, lang):
    return school.get(lang) or school["ja"]


def _mean(school):
    return "BF" if school["avg"] is None else f"{school['avg']:.3f}"


def _head(lang, tail, title, summary, school):
    origin = public_origin() or ORIGIN
    canonical = origin + _path(lang, tail)
    urls = {code: origin + _path(key, tail) for key, code in LANGS.items()}
    urls["x-default"] = urls["ko"]
    head = [
        '<base href="/">',
        _FALLBACK_CSS,
        f"<title>{escape(title)}</title>",
        f'<meta name="description" content="{escape(summary)}">',
        f'<link rel="canonical" href="{canonical}">',
        *(
            f'<link rel="alternate" hreflang="{code}" href="{url}">'
            for code, url in urls.items()
        ),
    ]
    tags = {
        "type": "website",
        "site_name": "J-unirank",
        "locale": LOCALES[lang],
        "title": title,
        "description": summary,
        "url": canonical,
        "image": origin + "/icon-512.png",
    }
    head.extend(
        f'<meta property="og:{k}" content="{escape(v)}">' for k, v in tags.items()
    )
    head.append('<meta name="twitter:card" content="summary">')
    entity = {
        "@context": "https://schema.org",
        "@type": "WebPage" if tail else "WebSite",
        "name": title,
        "url": canonical,
        "description": summary,
        "inLanguage": LANGS[lang],
    }
    if school:
        entity["about"] = {
            "@type": "CollegeOrUniversity",
            "name": school["ja"],
            "alternateName": list(
                dict.fromkeys(filter(None, (school["ko"], school.get("en"))))
            ),
            "address": {
                "@type": "PostalAddress",
                "addressRegion": school["pref"],
                "addressCountry": "JP",
            },
        }
    structured = json.dumps(entity, ensure_ascii=False).replace("<", "\\u003c")
    head.append(f'<script type="application/ld+json">{structured}</script>')
    return "\n".join(head)


def _profile(school, lang, labels, admissions):
    suffix = "Ko" if lang == "ko" else "Ja"
    path = f"universities/{school['id']}/"
    if admissions:
        parts = [f'<p><a href="{_path(lang, path)}">{labels["units"]}</a></p>']
        for cut in sorted(school["cuts"], key=lambda c: -int(c["year"])):
            source = cut.get("source", "")
            link = (
                f'<a href="{escape(source)}">{labels["source"]}</a>'
                if source.startswith(("https://", "http://"))
                else ""
            )
            parts.append(
                f"<h3>{cut['year']} · {escape(cut['faculty' + suffix])}</h3>"
                f"<p>{escape(cut['summary' + suffix])} {link}</p>"
            )
        return "".join(parts)
    parts = []
    if school["cuts"]:
        url = _path(lang, path + "admissions/")
        parts.append(f'<p><a href="{url}">{labels["admissions/"]}</a></p>')
    parts.append(
        f"<h2>{labels['units']}</h2><table><thead><tr><th>{labels['unit']}</th>"
        f"<th>{labels['score']}</th></tr></thead><tbody>"
    )
    for unit in school["units"]:
        heading = " · ".join(
            filter(None, (unit["faculty" + suffix], unit["major" + suffix]))
        )
        value = "BF" if unit["score"] is None else f"{unit['score']:.1f}"
        parts.append(f"<tr><td>{escape(heading)}</td><td>{value}</td></tr>")
    parts.append("</tbody></table>")
    return "".join(parts)


def _listing(schools, lang, section):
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
        if not section and len(items) >= 10:
            break
    return "<ul>" + "".join(items) + "</ul>"


def _render(request, lang, section):
    schools = request.app.state.schools
    labels = {k: entries[tuple(LANGS).index(lang)] for k, entries in _LABELS.items()}
    school_id = request.path_params.get("school_id")
    school = None
    tail = section
    query = {"tab": ROUTES[section]}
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
        heading = (
            f"{_name(school, lang)} · {labels[section if admissions else 'overview']}"
        )
        summary = (
            f"{school['ja']} · {school['pref']} · {labels['avg']} {_mean(school)}. "
            + labels["criteria" if admissions else "method"]
        )
        body = _profile(school, lang, labels, admissions)
    else:
        heading = labels[section]
        summary = labels["home"].format(n=len(schools))
        if section == "admissions/ranking/":
            summary = labels["method"]
        elif section == "admissions/":
            summary = labels["criteria"]
        body = _listing(schools, lang, section)
    # A visit to the original home URL still honors the browser's saved language.
    if lang != "ko" or tail:
        query["lang"] = lang
    path = _path(lang, tail)
    title = f"{heading} | J-unirank"
    root = (
        f'<html lang="{LANGS[lang]}" data-path="{path}" '
        f'data-query="{escape(urlencode(query))}" data-title="{escape(title)}">'
    )
    links = "".join(
        f'<a href="{_path(lang, key)}">{labels[key]}</a>' for key in ROUTES if key
    )
    content = (
        f'<main class="frame catalog-fallback"><div class="catalog-bar">'
        f'<a href="{_path(lang, "")}" class="brand">'
        '<img src="/mark.svg?v=5" width="34" height="34" alt="">'
        '<img src="/logotype.svg?v=3" width="100" height="23" alt="J-unirank"></a>'
        f'{links}</div><div class="catalog-title"><h1>{escape(heading)}</h1>'
        f'<p>{escape(summary)}</p></div><div class="catalog-body">{body}</div></main>'
    )
    shell = _SHELL.replace('<html lang="ko">', root, 1)
    shell = re.sub(
        r'<title>.*?</title>\s*<meta name="description"[^>]*>',
        lambda _: _head(lang, tail, title, summary, school),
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
_INDICATORS = {
    "employment-rate",
    "average-tuition",
    "students-per-faculty",
    "graduate-rate",
    "capacity",
    "units",
    "faculties",
    "admissions",
    "exams",
    "spread",
    "campuses",
}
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


def _page(request, lang, section):
    tab, *titles = _PAGES[section]
    params = request.path_params
    heading = titles[tuple(LANGS).index(lang)]
    query = {"tab": tab, "lang": lang}
    school = None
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
            rows = (
                json.loads(entries).get(series, {}).get("table", [None, []])[1]
                if entries
                else []
            )
            if int(idx) >= len(rows):
                raise HTTPException(404)
            row = rows[int(idx)]
            heading = " · ".join(str(x) for x in (row[0], row[1], row[2], heading) if x)
            query.update(record=params["record"])
        else:
            key = params["school_id"]
            query.update(id=key, panel="past")
        school = request.app.state.schools.get(key)
        if not school and tab == "unit":
            school = request.app.state.archive.get(key)
        if not school:
            raise HTTPException(404)
        heading = f"{_name(school, lang)} · {heading}"
    elif tab == "indicators":
        if params["indicator"] not in _INDICATORS:
            raise HTTPException(404)
        query.update(indicator=params["indicator"])
    elif tab == "preference" and params:
        kinds = {"national": "国立", "public": "公立", "private": "私立", "overall": ""}
        if params["slug"] not in kinds:
            raise HTTPException(404)
        query.update(type=kinds[params["slug"]])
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
    head = _head(lang, tail, title, heading, school)
    private = tab in _PRIVATE
    if private:
        head += '\n<meta name="robots" content="noindex,nofollow">'
    shell = re.sub(
        r'<title>.*?</title>\s*<meta name="description"[^>]*>',
        lambda _: head,
        shell,
        count=1,
    )
    shell = shell.replace(
        '<p class="loading">J-unirank …</p>',
        f'<div class="frame catalog-fallback"><h1>{escape(heading)}</h1><a href="{_path(lang, "")}">J-unirank</a></div>',
    )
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
        if section in _PAGES:
            return _page(request, lang, section)
        return _render(request, lang, section)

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


@router.api_route("/robots.txt", methods=["GET", "HEAD"])
def robots():
    return PlainTextResponse(
        "User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /docs\nDisallow: /openapi.json\n"
        f"Sitemap: {public_origin() or ORIGIN}/sitemap.xml\n"
    )


@lru_cache(maxsize=1)
def _sitemap(origin, schools):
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
    # The HTML head carries the reciprocal hreflang links for every URL.
    links = "".join(
        f"<url><loc>{origin}{_path(lang, tail)}</loc></url>"
        for tail in tails
        for lang in LANGS
    )
    return (
        '<?xml version="1.0" encoding="UTF-8"?>'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
        + links
        + "</urlset>"
    )


@router.api_route("/sitemap.xml", methods=["GET", "HEAD"])
def sitemap(request: Request):
    schools = request.app.state.schools
    body = _sitemap(
        public_origin() or ORIGIN,
        tuple((key, bool(row["cuts"])) for key, row in schools.items()),
    )
    return Response(
        body,
        media_type="application/xml",
        headers={"Cache-Control": "public, max-age=3600"},
    )
