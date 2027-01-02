"use strict";
const $ = (s) => document.querySelector(s);
const read = (k, d) => {
  try {
    return JSON.parse(localStorage.getItem("junirank." + k)) ?? d;
  } catch {
    return d;
  }
};
const save = (k, v) => {
  try {
    localStorage.setItem("junirank." + k, JSON.stringify(v));
  } catch {}
};
const h = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const icon = (name, size = 18) =>
  '<svg aria-hidden="true" width="' +
  size +
  '" height="' +
  size +
  '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="' +
  {
    search:
      "M20.5 20.5 16 16M18 10.6A7.4 7.4 0 1 1 3.2 10.6 7.4 7.4 0 1 1 18 10.6",
    heart: "M12 21 3.7 13A5.9 5.9 0 0 1 12 4.6 5.9 5.9 0 0 1 20.3 13Z",
    globe:
      "M22 12A10 10 0 1 1 2 12 10 10 0 1 1 22 12M2 12H22M12 2C5 6 5 18 12 22 19 18 19 6 12 2",
    info: "M22 12A10 10 0 1 1 2 12 10 10 0 1 1 22 12 M12 11v5m0-9v.4",
    down: "m6 9 6 6 6-6",
    right: "m9 6 6 6-6 6",
    left: "m15 6-6 6 6 6",
    close: "M6 6l12 12M6 18 18 6",
    check: "m4 12 5 5L20 6",
    plus: "M5 12h14M12 5v14",
    share: "M14 5h5v5M19 5l-9 9M10 5H5v14h14v-5",
    pin: "M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0M14.4 10a2.4 2.4 0 1 1-4.8 0 2.4 2.4 0 0 1 4.8 0",
    sort: "M8 20V4L4 8M16 4v16l4-4",
    compare: "M3 6h16l-3-3M21 18H5l3 3M3 6v4m18 4v4",
    book: "M12 6Q5 3 2 5v14q4-2 10 1 6-3 10-1V5q-4-2-10 1v14",
    link: "M10 13a4.5 4.5 0 0 0 6.6 0l3-3a4.5 4.5 0 1 0-6.4-6.4L11 6m2.9 5a4.5 4.5 0 0 0-6.5 0l-3 3a4.5 4.5 0 0 0 6.4 6.4L13 18",
    reset: "M3 10a9 9 0 1 1 1 7M3 4v6h6",
    arrow: "M4 12h16m-6-6 6 6-6 6",
  }[name] +
  '"/></svg>';
const prefJa =
  "北海道 青森県 岩手県 宮城県 秋田県 山形県 福島県 茨城県 栃木県 群馬県 埼玉県 千葉県 東京都 神奈川県 新潟県 富山県 石川県 福井県 山梨県 長野県 岐阜県 静岡県 愛知県 三重県 滋賀県 京都府 大阪府 兵庫県 奈良県 和歌山県 鳥取県 島根県 岡山県 広島県 山口県 徳島県 香川県 愛媛県 高知県 福岡県 佐賀県 長崎県 熊本県 大分県 宮崎県 鹿児島県 沖縄県".split(
    " ",
  );
const prefKo =
  "홋카이도 아오모리 이와테 미야기 아키타 야마가타 후쿠시마 이바라키 도치기 군마 사이타마 지바 도쿄 가나가와 니가타 도야마 이시카와 후쿠이 야마나시 나가노 기후 시즈오카 아이치 미에 시가 교토 오사카 효고 나라 와카야마 돗토리 시마네 오카야마 히로시마 야마구치 도쿠시마 가가와 에히메 고치 후쿠오카 사가 나가사키 구마모토 오이타 미야자키 가고시마 오키나와".split(
    " ",
  );
const types = ["国立", "公立", "私立"];
const language = (v) => (["ja", "en", "zh"].includes(v) ? v : "ko");
function rememberLanguage(code) {
  if (code) save("lang", code);
  else {
    try {
      localStorage.removeItem("junirank.lang");
    } catch {}
  }
  if (location.protocol === "file:") return;
  try {
    const secure = location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `junirank_lang=${code}; Path=/; Max-Age=${code ? 31536000 : 0}; SameSite=Lax${secure}`;
  } catch {
    // The in-page switch and local preference still work if cookies are blocked.
  }
}
function initialLanguage() {
  const root = document.documentElement;
  const saved = read("lang", null);
  if (!root.dataset.path) {
    // Standalone HTML has no server or country information.
    const browser = navigator.languages
      .map((tag) => tag.split("-")[0])
      .find((code) => language(code) === code);
    return language(parse().get("lang") || history.state?.lang || saved || browser);
  }
  const prefix = location.pathname.match(/^\/(ja|en|zh)\//);
  if (prefix) return prefix[1];
  const legacy = new URLSearchParams(location.hash.slice(1)).get("lang");
  if (legacy) return language(legacy);

  let code = language(root.lang.split("-")[0]);
  // Upgrade a manual choice made before the server could read it. Never save
  // an inferred language, so a new visit can follow a change of country.
  if (saved && language(saved) === saved) {
    let hasCookie = false;
    try {
      hasCookie = /(?:^|;\s*)junirank_lang=(ko|ja|en|zh)(?:;|$)/.test(document.cookie);
    } catch {}
    if (!hasCookie) {
      code = saved;
      rememberLanguage(code);
    }
  }
  if (code !== "ko") {
    // Adopt the localized canonical path without dropping filters, fragments
    // or the current history entry, and without a second document request.
    history.replaceState(
      history.state,
      "",
      "/" + code + location.pathname + location.search + location.hash,
    );
  }
  return code;
}
let db = [],
  scoreYears = [],
  map,
  lang = initialLanguage();
const t = (ko, ja) =>
  lang === "ja" ? ja : lang === "ko" ? ko : localize(ko, ja, lang);
const pref = (v) => t(prefKo[prefJa.indexOf(v)] || v, v);
const type = (v) => t(["국립", "공립", "사립"][types.indexOf(v)], v);
const name = (u) => h(lang === "en" && u.en ? u.en : t(u.ko, u.ja)),
  sub = (u) => h(lang === "ko" || lang === "en" ? u.ja : u.ko);
const kinds = [
  "admitted_min",
  "eligibility",
  "exam",
  "screening",
  "guideline",
  "no_fixed_cutoff",
  "prearrival",
  "usage",
];
const kind = (k) =>
  t(
    [
      "합격자 최저점",
      "출원 자격",
      "본고사",
      "선발 기준",
      "참고 점수",
      "최저점 미명시",
      "도일 전 입학허가",
      "EJU 이용 과목",
    ][kinds.indexOf(k)],
    [
      "合格者最低点",
      "出願資格",
      "個別試験",
      "選考基準",
      "目安点",
      "最低点の明記なし",
      "渡日前入学許可",
      "EJU利用科目",
    ][kinds.indexOf(k)],
  );
const tabs = Object.keys(pageLabels);
const label = (tab) =>
  pageLabels[tab].length === 4
    ? accountText(...pageLabels[tab])
    : t(...pageLabels[tab]);
const clean = (s) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s・·.()-]/g, "")
    .replace(/대학교/g, "대학")
    .replace(/츠/g, "쓰")
    .replace(/慶応/g, "慶應");
const cutText = (c) =>
  clean(c.facultyKo + c.facultyJa + c.summaryKo + c.summaryJa);
const link = (url, txt) =>
  /^https?:\/\//.test(url)
    ? '<a href="' +
      h(url) +
      '" target="_blank" rel="noopener noreferrer">' +
      h(txt) +
      icon("share", 14) +
      "</a>"
    : "";
const num = (v) => (v == null ? "BF" : v.toFixed(1));
const average = (u) => (u.avg == null ? "BF" : u.avg.toFixed(3));
const scoreLabel = () =>
  s.sort === "hi"
    ? t("최고 편차치", "最高偏差値")
    : s.sort === "lo"
      ? t("최저 편차치", "最低偏差値")
      : t("평균 편차치", "平均偏差値");
const band = (u) => num(u.lo) + (u.lo === u.hi ? "" : " – " + num(u.hi));
// setAccount validates browser storage once the catalog is available.
let fav = new Set(),
  comp = new Set(),
  s,
  tm;
const count = (n) => n.toLocaleString("en-US");
function toast(txt) {
  clearTimeout(tm);
  $("#toast").textContent = txt;
  $("#toast").classList.add("show");
  tm = setTimeout(() => $("#toast").classList.remove("show"), 2000);
}
function state() {
  const p = parse(),
    get = (k) => p.get(k) || "";
  return {
    tab: tabs.includes(get("tab")) ? get("tab") : "major",
    view: !get("tab")
      ? "past"
      : get("tab") === "major" && ["methods", "past"].includes(get("view"))
        ? get("view")
        : "",
    phase: get("phase"),
    threshold: get("threshold"),
    metrics: get("metrics"),
    indicator: get("indicator"),
    result: get("result"),
    show: get("show"),
    next: get("next"),
    record: get("record"),
    category: get("category"),
    // Restoring our own comparison from browser history must reflect subsequent edits.
    ids:
      get("tab") === "compare" && history.state?.ownComparison
        ? ""
        : get("ids"),
    q: get("q"),
    type: get("type"),
    pref: get("pref"),
    kind: get("kind"),
    year:
      get("tab") === "score" && !scoreYears.includes(get("year"))
        ? "2027"
        : get("year"),
    group: groups.some((g) => g.id === get("group"))
      ? get("group")
      : get("tab") === "groups"
        ? "imperial"
        : "",
    exam: get("exam"),
    status: plan.profile ? get("status") : "",
    sort: get("sort") === "avg" ? "" : get("sort"),
    band: get("band"),
    unit: get("unit"),
    // The voting API uses a zero-based page, unlike the catalog.
    page:
      get("tab") === "history"
        ? get("page")
        : Math.max(1, parseInt(get("page")) || 1),
    id: get("id"),
    panel: get("panel"),
    detailKind: get("detailKind"),
    selected: get("selected"),
  };
}
function update(push = false) {
  const school = isUniversity();
  history[push ? "pushState" : "replaceState"](
    school
      ? { fromList: push || !!history.state?.fromList }
      : { lang, ownComparison: s.tab === "compare" && !s.ids },
    "",
    school ? universityUrl() : pageHref(s.tab, s),
  );
}
function logo() {
  return `<a class="brand" href="${pageHref("major")}" data-nav="major">
    <img class="brand-mark" src="mark.svg?v=5" width="34" height="34" alt="">
    <img class="brand-name" src="logotype.svg?v=3" width="100" height="23" alt="J-unirank">
  </a>`;
}
function select(k, title, choices) {
  return (
    '<label class="sel"><select aria-label="' +
    h(title) +
    '" data-filter="' +
    k +
    '">' +
    (s.tab === "score" && k === "year" ? choices : [["", title], ...choices])
      .map(
        ([v, name]) =>
          "<option " +
          (s[k] === v ? "selected" : "") +
          ' value="' +
          h(v) +
          '">' +
          h(name) +
          "</option>",
      )
      .join("") +
    "</select>" +
    icon("down", 15) +
    "</label>"
  );
}
function universityMark(u, large = false) {
  const src = window.marks?.[u.id] || (u.logo && "api/logos/" + u.id);
  const initials = Array.from(u.ja).slice(0, 2).join("");
  return (
    '<span class="mark' +
    (large ? " main-mark" : "") +
    '" aria-hidden="true">' +
    (src
      ? '<img src="' +
        h(src) +
        '" alt="" loading="' +
        (large ? "eager" : "lazy") +
        '" data-fallback="' +
        h(initials) +
        '">'
      : h(initials)) +
    "</span>"
  );
}
document.addEventListener(
  "error",
  (event) => {
    const target = event.target;
    if (target.matches?.(".mark img")) {
      target.parentElement.textContent = target.dataset.fallback;
    }
  },
  true,
);
function markSource(mark) {
  if (!mark) return "";
  const title =
    mark.type === "commons"
      ? t("로고 출처", "ロゴ出典")
      : mark.type === "icon"
        ? t("대학 공식 사이트 아이콘", "大学サイトのアイコン")
        : t("대학 로고 출처", "大学ロゴの出典");
  return (
    '<small class="credit">' +
    link(mark.source, title) +
    (mark.author ? " · " + h(mark.author) : "") +
    (mark.license
      ? " · " +
        link(mark.licenseUrl, mark.license) +
        " · " +
        t("크기·여백 조정", "サイズ・余白の調整")
      : "") +
    "</small>"
  );
}
function filters() {
  const e = s.tab === "eju";
  const score = s.tab === "score";

  return (
    '<div class="controls" data-tab="' +
    s.tab +
    '"><div class="types">' +
    ["", ...types]
      .map(
        (v) =>
          '<button class="' +
          (v === s.type ? "active" : "") +
          '" data-type="' +
          v +
          '">' +
          (v ? type(v) : t("전체", "すべて")) +
          "</button>",
      )
      .join("") +
    '</div><div class="dropdowns">' +
    select(
      "pref",
      t("전국", "全国"),
      prefJa.map((p) => [p, pref(p)]),
    ) +
    (s.tab === "groups" ? "" : groupSelect()) +
    (score
      ? select(
          "year",
          t("학년도 선택", "年度を選択"),
          scoreYears.map((y) => [y, y + t("학년도", "年度")]),
        )
      : e
        ? select(
            "kind",
            t("전체 기준", "全基準"),
            kinds.map((k) => [k, kind(k)]),
          ) +
          select(
            "year",
            t("전체 연도", "全年度"),
            [...new Set(db.flatMap((u) => u.cuts.map(cutYear)))]
              .sort()
              .reverse()
              .map((y) => [
                y,
                y.startsWith("survey-")
                  ? y.slice(7) + t("년 조사", "年調査")
                  : y,
              ]),
          )
        : s.tab === "major"
          ? majorFilters()
          : s.tab === "indicators"
            ? ""
            : ["directory", "saved", "foundations"].includes(s.tab)
              ? select("sort", t("대학명순", "大学名順"), [
                  [
                    "units",
                    accountText(
                      "모집단위 많은 순",
                      "募集単位数順",
                      "Most programs",
                      "招生单位数量",
                    ),
                  ],
                  [
                    "capacity",
                    accountText(
                      "입학 정원순",
                      "入学定員順",
                      "Largest intake",
                      "招生名额",
                    ),
                  ],
                  ["avgFirst", t("평균 편차치순", "平均偏差値順")],
                  ["hi", t("최고 편차치순", "最高偏差値順")],
                ])
              : select("sort", t("평균 편차치순", "平均偏差値順"), [
                  ["hi", t("최고 편차치순", "最高偏差値順")],
                  ["lo", t("최저 편차치순", "最低偏差値順")],
                  ["name", t("이름순", "大学名順")],
                ])) +
    "</div></div>"
  );
}
function actions(u, p) {
  const f = fav.has(u.id),
    b = comp.has(u.id),
    x = t("관심 대학", "お気に入り"),
    y = t("비교", "比較");
  return (
    '<div class="acts">' +
    (p ? majorFavorite(u, p) : "") +
    '<button class="heart ' +
    (f ? "chosen" : "") +
    '" data-fav="' +
    u.id +
    '" aria-pressed="' +
    f +
    '" aria-label="' +
    name(u) +
    " " +
    x +
    '" title="' +
    x +
    '">' +
    icon("heart", 20) +
    '</button><button data-comp="' +
    u.id +
    '" aria-pressed="' +
    b +
    '" aria-label="' +
    name(u) +
    " " +
    y +
    '" class="add ' +
    (b ? "chosen" : "") +
    '">' +
    icon(b ? "check" : "plus", 14) +
    y +
    "</button></div>"
  );
}
function base(u, admission) {
  return (
    '<a class="school" href="' +
    schoolHref(
      u,
      admission ? "cuts" : "overview",
      admission ? { selected: String(u.cuts.indexOf(admission)) } : {},
    ) +
    '" data-open="' +
    u.id +
    (admission ? '" data-entry="' + u.cuts.indexOf(admission) : "") +
    '">' +
    universityMark(u) +
    "<span><strong>" +
    name(u) +
    "</strong><small>" +
    sub(u) +
    "</small><em>" +
    type(u.type) +
    " · " +
    pref(u.pref) +
    "</em></span></a>"
  );
}
const survey = (c) => c.survey === true || c.yearType === "survey";
const cutYear = (c) => (survey(c) ? "survey-" + c.year : String(c.year));
function cut(c, personal = null) {
  return (
    '<article><div><span class="badge ' +
    h(c.kind) +
    '">' +
    kind(c.kind) +
    '</span><span class="year">' +
    c.year +
    (survey(c) ? t("년 조사", "年調査") : t("학년도", "年度")) +
    "</span></div><h4>" +
    h(t(c.facultyKo, c.facultyJa)) +
    "</h4>" +
    (personal ? scoreFeedback(c, personal) : "") +
    examTags(c) +
    "<p>" +
    h(t(c.summaryKo, c.summaryJa))
      .replace(/\d{3}\/\d{3}|\d{3}[点점]/g, "<strong>$&</strong>")
      .replace(
        /((?:기술(?:\(작문\))?|작문|서술|記述)[은도はも]?\s*)(\d{1,2}(?:\/50(?!\d)|[점点]))/g,
        "$1<strong>$2</strong>",
      ) +
    "</p>" +
    link(c.source, c.title + " " + c.page) +
    "</article>"
  );
}
function cutRow([u, c, assessment]) {
  if (s.tab === "score") return scoreCard(u, c, assessment);
  return (
    '<div class="cutline">' +
    base(u, c) +
    '<div class="cut-body">' +
    cut(c) +
    "</div>" +
    actions(u) +
    "</div>"
  );
}
const tokens = (q) => q.trim().split(/\s+/).map(clean);
function find(hits) {
  const q = clean(s.q),
    e = s.tab === "eju";
  const schools = db.filter(
    (u) =>
      (!s.group || u.groups.some((g) => g.id === s.group)) &&
      (!s.type || u.type === s.type) &&
      (!s.pref || u.pref === s.pref) &&
      (s.tab !== "saved" || fav.has(u.id)),
  );
  if (s.tab === "score") return scoreResults(schools);
  if (s.tab === "major") return unitsFor(schools);
  const query = unitQuery(s.q);
  if (
    q &&
    ["rank", "saved", "directory", "indicators", "groups"].includes(s.tab)
  ) {
    for (const u of schools) {
      if (query.some((words) => words.every((w) => schoolMatches(u, w))))
        continue;
      const found = u.units.filter((p) => unitMatches(u, p, query));
      if (found.length) hits.set(u.id, found);
    }
  }
  if (e) {
    const a = schools.flatMap((u) =>
      u.cuts
        .filter(
          (c) =>
            (!s.kind || c.kind === s.kind) &&
            (!s.year || cutYear(c) === s.year) &&
            examMatches(c) &&
            admissionMatches(u, c),
        )
        .map((c) => [u, c]),
    );
    return a.sort(
      (a, b) =>
        kinds.indexOf(a[1].kind) - kinds.indexOf(b[1].kind) ||
        b[1].year - a[1].year,
    );
  }
  const a = schools.filter((u) => {
    if (!q) return true;
    if (hits.has(u.id)) return true;
    return query.some((words) => words.every((word) => schoolMatches(u, word)));
  });
  if (["lo", "hi"].includes(s.sort))
    a.sort((a, b) => (b[s.sort] || 0) - (a[s.sort] || 0));
  if (s.sort === "units") a.sort((x, y) => y.units.length - x.units.length);
  if (s.sort === "capacity")
    a.sort((x, y) => (y.profile?.capacity || 0) - (x.profile?.capacity || 0));
  if (
    s.sort === "name" ||
    (["directory", "saved", "foundations"].includes(s.tab) && !s.sort)
  )
    a.sort((a, b) => name(a).localeCompare(name(b), lang));
  return a;
}
function pagination(n) {
  const pages = Math.ceil(n / 20),
    start = Math.max(1, Math.min(s.page - 2, pages - 4));
  if (pages < 2) return "";
  const btn = (p, label, description = p) =>
    '<button data-page="' +
    p +
    '" ' +
    (p === s.page ? 'class="current" aria-current="page"' : "") +
    (p < 1 || p > pages ? " disabled" : "") +
    ' aria-label="' +
    description +
    '">' +
    label +
    "</button>";
  return (
    '<div class="pages">' +
    btn(
      s.page - 1,
      icon("left"),
      accountText("이전 페이지", "前のページ", "Previous page", "上一页"),
    ) +
    Array.from(
      new Set([
        1,
        ...Array.from({ length: Math.min(5, pages) }, (_, i) => i + start),
        pages,
      ]),
    )
      .map((p, i, a) => (a[i - 1] < p - 1 ? "<span>…</span>" : "") + btn(p, p))
      .join("") +
    btn(
      s.page + 1,
      icon("right"),
      accountText("다음 페이지", "次のページ", "Next page", "下一页"),
    ) +
    "</div>"
  );
}
function results() {
  const container = $("#results");
  if (isUniversity()) return renderUniversity(map.get(s.id), container);
  if (s.tab === "unit") return renderUnitPage(container);
  if (s.tab === "major" && s.view) return renderAdmissions(container);
  if (s.tab === "foundations") {
    container.innerHTML = operatorList();
    return;
  }
  if (accountTabs.includes(s.tab)) {
    container.innerHTML = accountPage();
    return;
  }
  if (voteTabs.includes(s.tab)) {
    container.innerHTML = votePage();
    voteRender();
    return;
  }
  if (s.tab === "ai") {
    container.innerHTML = advisorPage();
    return;
  }
  if (["rank", "groups", "indicators"].includes(s.tab)) {
    container.innerHTML = rankPage();
    return;
  }
  if (["directory", "saved"].includes(s.tab)) {
    container.innerHTML = browseUniversities();
    return;
  }
  if (s.tab === "compare" || s.tab === "workspace") {
    $("#results").innerHTML = compare();
    return;
  }
  const major = s.tab === "major",
    personal = s.tab === "score",
    all = find(new Map()),
    a =
      personal && plan.profile && s.status
        ? all.filter((x) => x[2].status === s.status)
        : all,
    n = a.length;
  s.page = Math.min(Math.max(1, Math.ceil(n / 20)), s.page);
  const subset = a.slice((s.page - 1) * 20, s.page * 20);
  const desc = personal
    ? t(
        "공개된 점수 요건만 비교해요. 합격 가능성이나 최종 출원 자격을 뜻하지 않아요. 과목·서류·성적 유효기간은 원문을 확인하세요.",
        "公表された得点条件のみを比較します。合否や最終的な出願可否は判定しません。科目・書類・有効期間は募集要項をご確認ください。",
      )
    : major
      ? (s.q &&
        unitQuery(s.q).some((words) => words.some((w) => related.has(w)))
          ? t("관련 전공을 포함했어요. ", "関連する学科を含みます。 ")
          : "") +
        t(
          "학과별 예상 편차치는 전형별 수치와 다를 수 있어요. BF는 기준선 미산정입니다.",
          "学部学科ランクは方式別ランクと異なる場合があります。BFはボーダー未設定です。",
        )
      : t(
          "합격자 최저점은 지난 입시 결과예요. 본고사 정보가 없는 전형은 필터에서 제외되며, 필기 없음에는 면접·구술 전형이 포함될 수 있어요.",
          "最低点は過年度の結果です。個別試験の絞り込みは確認済みの情報に限定し、筆記なしには面接や口頭試問を含む場合があります。",
        );
  const title = personal
    ? t("출원 기준", "出願基準")
    : major
      ? t("모집단위", "募集単位")
      : t("유학생 전형", "留学生入試");
  const nSchools = new Set(a.map(([u]) => u.id)).size;
  const detailCount = t(nSchools + "개 대학", nSchools + "校");
  const reset =
    (personal && (scoreOptions.schools || scoreOptions.min !== 1)) ||
    s.band ||
    s.metrics ||
    s.q ||
    s.kind ||
    s.type ||
    (s.year && (!personal || s.year !== "2027")) ||
    s.sort ||
    s.pref ||
    s.exam ||
    s.status ||
    s.group;
  $("#results").innerHTML =
    filters() +
    (s.tab === "eju" ? examFilters() : personal ? scoreSummary(all) : "") +
    (major ? metricControl() : "") +
    '<div class="resultbar"><div><b>' +
    title +
    "</b><strong>" +
    count(n) +
    "</strong>" +
    (n ? '<small class="stats">' + detailCount + "</small>" : "") +
    (reset
      ? '<button class="reset" data-act="reset">' +
        icon("reset", 14) +
        t("초기화", "リセット") +
        "</button>"
      : "") +
    '</div><button data-act="help">' +
    icon("info", 15) +
    t("산정 기준 및 출처", "算出方法・出典") +
    "</button></div>" +
    (!major ? '<p class="note list-note">' + desc + "</p>" : "") +
    (n
      ? '<section class="table">' +
        (major ? unitHead() : "") +
        subset.map(major ? unitRow : cutRow).join("") +
        "</section>" +
        pagination(n)
      : '<div class="empty">' +
        t("조건에 맞는 결과가 없어요.", "条件に一致する結果がありません。") +
        '<button data-act="reset">' +
        t("검색 초기화", "条件をリセット") +
        icon("arrow") +
        "</button></div>") +
    (major ? '<p class="center note">' + desc + "</p>" : "") +
    (major || s.tab === "eju" ? exploreSchools() : "") +
    (personal && plan.profile ? scoreUniversities(all) : "");
}
const dlg = $("#modal");
const helps = () =>
  "<h2>" +
  t("데이터와 산정 기준", "データと算出方法") +
  "</h2><h3>" +
  t("편차치 순위", "偏差値ランキング") +
  "</h3><p>" +
  t(
    "2027학년도 가와이주쿠 학부·학과별 예상 편차치(2026년 11월 기준)로 계산했어요. 합격 가능성 50%를 예상하는 구간의 기준값이며, 실제 합격자 점수나 대학 교육의 질을 뜻하지 않아요.",
    "2027年度の河合塾「学部学科ランク」（2026年11月時点）に基づき集計しました。合格可能性50%の目安となる偏差値帯の値です。実際の合格者得点や教育の質を表す指標ではありません。",
  ) +
  "</p><p>" +
  t(
    "대학별로 편차치가 있는 모든 모집단위의 값을 더해 해당 모집단위 수로 나눠요. 모집인원과 관계없이 각 모집단위를 한 번씩 반영해요. BF는 계산에서 빼고, 전부 BF인 대학은 순위를 매기지 않아요. 평균을 반올림하기 전에 높은 순으로 순위를 매기고, 평균이 같으면 공동 순위예요. 화면에는 소수 셋째 자리까지 표시해요.",
    "各大学の偏差値の合計を、数値のある募集単位数で割ります。募集人員による重み付けは行いません。BFは集計から除外し、すべてBFの大学には順位を付けません。丸める前の平均値が高い順に順位を付け、同じ平均値は同順位とします。表示は小数第3位までです。",
  ) +
  "</p>" +
  "<h3>" +
  label("major") +
  "</h3><p>" +
  t(
    "학과와 세부 전공은 원자료에 나온 약칭을 사용해요. 학과명이 없으면 학부나 계열로 표시해요. 학부·학과별 예상 편차치는 전형별 편차치, 실제 합격 최저점, 유학생 전형 점수와 달라요. 한국어 번역명과 관련 검색어를 함께 사용해요. 예를 들어 컴공을 검색하면 정보공학과 컴퓨터과학 등도 나와요. 정확한 명칭은 일본어 표기와 각 행의 원문을 확인하세요.",
    "学部学科ランクの募集単位を掲載しています。学科名がない場合は学部・類の名称を表示します。方式別ランク・合格者最低点・留学生選抜の基準とは異なります。韓国語訳と関連語も検索対象です。正式な名称は各行の出典をご確認ください。",
  ) +
  "</p>" +
  link("https://www.keinet.ne.jp/exam/ranking/", "河合塾 Kei-Net") +
  "<h3>" +
  label("eju") +
  "</h3><p>" +
  t(
    "합격자 최저점은 과거 합격자 중 공개된 최저 성적이에요. 출원 자격은 지원에 필요한 조건이고, 선발 기준은 대학이 심사에 쓰는 기준이에요. 서로 다른 연도, 과목과 만점은 직접 비교하기 어려워요. 미확인은 자료를 확보하지 못한 경우예요. 지원 전 반드시 대학별 최신 모집요강을 확인하세요. JASSO 도일 전 입학허가 조사 자료는 조사 시점의 정보예요. 참고 점수는 실제 합격자 최저점과 구별해요.",
    "合格者最低点は過年度の実績、出願資格は出願の条件、選考基準は大学の判定基準です。年度、科目、配点が異なる数値の単純比較はできません。未確認は資料未収集を示します。出願前に必ず最新の募集要項をご確認ください。JASSOの渡日前入学許可に関する情報は調査時点のものです。目安点と実際の合格者最低点は異なります。",
  ) +
  "</p><h3>" +
  t("점수 비교와 본고사", "成績と個別試験") +
  "</h3><p>" +
  t(
    "작문 포함 여부와 수학 코스를 구분하고 공개된 출원 자격 중 입력한 점수만 비교해요. 필수 과목을 입력하지 않았거나 별도 조건이 있으면 추가 확인이 필요해요. JASSO 이용교 조사와 도일 전 입학허가 조사는 입학 연도에 따른 점수 판정에 쓰지 않아요. 본고사 없음은 대학 자체 시험이 없다고 확인한 경우예요. EJU·어학 점수나 서류 심사는 필요할 수 있어요.",
    "記述の有無と数学のコースを区別し、公表された出願条件を比較します。未入力の科目や別条件は要確認です。JASSO利用校・渡日前入学許可の調査は判定には使用しません。個別試験なしでもEJUや書類審査が必要な場合があります。",
  ) +
  "</p>" +
  link("https://www.jasso.go.jp/ryugaku/eju/examinee/use/", "JASSO · EJU") +
  " · " +
  link(
    "https://www.jasso.go.jp/ryugaku/eju/examinee/prearrival/uni_national.html",
    kind("prearrival"),
  ) +
  "<h3>" +
  label("groups") +
  "</h3><p>" +
  t(
    "입시에서 흔히 쓰는 대학 묶음이에요. 여러 대학군에 속할 수 있고, 순위는 전국 기준이에요.",
    "入試で使われる通称です。大学群は重複し、順位は全国順位です。",
  ) +
  "</p>" +
  link("https://plus.daigaku-fair.jp/news/112/", "マナメディア＋") +
  "<h3>" +
  t("대학 정보와 로고", "大学情報・ロゴ") +
  "</h3><p>" +
  t(
    "문부과학성 학교 코드(2026년 5월 잠정판)의 설립 유형과 본부 소재지를 기준으로 했어요. 2027년 신설·변경 예정 교명이 포함돼요. 한국어 교명과 학부·학과명은 검색용 번역이에요. 영문명은 문부과학성 영문 대학 목록을 참고했어요. 대학 식별용 로고와 공식 사이트 아이콘의 출처는 대학 상세에서 확인할 수 있어요. 각 로고의 권리는 해당 권리자에게 있어요.",
    "文科省学校コード（2026年5月暫定版）の設置区分と本部所在地に準拠。新設・改称予定の名称を含みます。韓国語名は検索用の訳です。大学の識別に使用しているロゴや大学サイトのアイコンの出典は各大学の詳細に表示しています。各ロゴの権利はそれぞれの権利者に帰属します。",
  ) +
  "</p>" +
  link("https://www.mext.go.jp/b_menu/toukei/mext_01087.html", "文部科学省") +
  "  " +
  link(
    "https://www.mext.go.jp/a_menu/koutou/ichiran/mext_00050.html",
    "University list",
  );
function cutList(u) {
  const allKinds = kinds.filter((k) => u.cuts.some((c) => c.kind === k));
  const current = allKinds.includes(s.detailKind) ? s.detailKind : "";
  const opts =
    allKinds.length > 1
      ? '<div class="choices">' +
        ["", ...allKinds]
          .map(
            (k) =>
              '<button data-kind="' +
              k +
              '" class="' +
              (k === current ? "active" : "") +
              '">' +
              (k ? kind(k) : t("전체", "すべて")) +
              "</button>",
          )
          .join("") +
        "</div>"
      : "";
  // Keep the specific faculty/year selected in the results at the top.
  const chosen = u.cuts[s.selected];
  const visible = u.cuts.filter((c) => !current || c.kind === current);
  if (visible.includes(chosen)) {
    visible.splice(visible.indexOf(chosen), 1);
    visible.unshift(chosen);
  }
  return opts + visible.map((c) => cut(c)).join("");
}
function showHelp() {
  dlg.innerHTML =
    '<div class="dialogbar"><button data-act="close" aria-label="' +
    t("닫기", "閉じる") +
    '">' +
    icon("close", 23) +
    '</button></div><div class="inside">' +
    helps() +
    "</div>";
  if (!dlg.open) dlg.showModal();
  dlg.scrollTop = 0;
}
let lastTrackedView = "";
function syncSeoHead() {
  if (location.protocol === "file:") return;
  const canonical = document.querySelector('link[rel="canonical"]');
  if (canonical) canonical.href = location.origin + location.pathname;
  const view = location.pathname + location.search;
  if (view !== lastTrackedView) {
    lastTrackedView = view;
    if (Array.isArray(window.dataLayer)) {
      window.dataLayer.push({
        event: "virtual_page_view",
        page_path: view,
        page_title: document.title,
        page_lang: lang,
      });
    }
  }
}
function render() {
  document.documentElement.lang = lang;
  if (dlg.open) dlg.close();
  if (isUniversity()) trackVisit(map.get(s.id));
  document.title =
    (isUniversity() && universityTitle(map.get(s.id))) ||
    (!location.hash && route().title) ||
    "J-unirank · " + (map.has(s.id) ? name(map.get(s.id)) : label(s.tab));
  syncSeoHead();
  renderShell();
  syncForm();
  results();
  if (s.id === "help") showHelp();
}
function go(tab, query = "", keep = false, extra = {}) {
  s = {
    tab,
    view: "",
    q: query,
    type: keep ? s.type : "",
    pref: keep ? s.pref : "",
    band: "",
    unit: "",
    year: tab === "score" ? "2027" : "",
    group: keep ? s.group : tab === "groups" ? "imperial" : "",
    exam: "",
    status: "",
    sort: "",
    kind: "",
    page: 1,
    id: "",
    panel: "",
    ...extra,
  };
  update(true);
  render();
  $("#main").focus({ preventScroll: true });
  scrollTo(0, 0);
}
function close() {
  if (dlg.open) {
    dlg.close();
    if (s.id === "help") {
      s.id = "";
      update();
    }
  } else if (isUniversity()) {
    if (history.state?.fromList) history.back();
    else go("directory");
  }
}
function rerenderSelection() {
  const overview = $(".compare-overview")?.open;
  const picker = $("#compare-search")?.value;
  render();
  if (overview != null && $(".compare-overview"))
    $(".compare-overview").open = overview;
  if (picker && $("#compare-search")) {
    $("#compare-search").value = picker;
    $("#compare-options").innerHTML = compareOptions(picker);
  }
}
function selectLanguage(value) {
  if (value === "auto") {
    rememberLanguage("");
    // Re-negotiate on the same page. Keep filters and client-only search terms.
    const url = new URL(location.href);
    url.pathname = url.pathname.replace(/^\/(ja|en|zh)\//, "/");
    const hash = new URLSearchParams(url.hash.slice(1));
    if (hash.has("lang")) {
      hash.delete("lang");
      url.hash = hash.toString();
    }
    history.replaceState(history.state, "", url);
    location.reload();
    return;
  }
  lang = language(value);
  rememberLanguage(lang);
  update();
  rerenderSelection();
}
function refresh() {
  const openCampus = $(".university .campus")?.open;
  const opened = [...document.querySelectorAll(".admission-row details")].map(
    (d) => d.open,
  );
  rerenderSelection();
  if (openCampus && $(".university .campus"))
    $(".university .campus").open = true;
  document.querySelectorAll(".admission-row details").forEach((d, i) => {
    if (opened[i]) d.open = true;
  });
  update();
}
dlg.addEventListener("cancel", (e) => {
  e.preventDefault();
  close();
});
dlg.addEventListener("click", (e) => {
  if (e.target === dlg) close();
});
document.addEventListener("click", (ev) => {
  const el = ev.target.closest(
    "button,a[data-open],a[data-panel],a[data-record],a[data-nav],a[data-indicator],a[data-shortcut]",
  );
  if (el?.tagName === "A") {
    if (ev.button || ev.ctrlKey || ev.altKey || ev.metaKey || ev.shiftKey)
      return;
    ev.preventDefault();
  }
  if (!el) return;
  const d = el.dataset;
  if (d.language) {
    selectLanguage(d.language);
    $('[data-act="menu"]').focus({ preventScroll: true });
    return;
  }
  if (d.record) return go("unit", "", false, { record: d.record });
  if (d.open && d.admissionPanel)
    return openUniversity(d.open, d.admissionPanel);
  if (d.act === "clear-comp") {
    comp.clear();
    s.ids = "";
    s.q = "";
    if (!accountUser()) save("comp", []);
    accountSync();
    refresh();
    return;
  }
  if (shellAction(d, el) || planAction(d)) return;
  if (d.act === "majors") return go("major", s.q, true);
  if (d.subject) {
    s.q = d.subject;
    s.page = 1;
    $("#query").value = s.q;
    results();
    update(true);
    return;
  }
  if (d.view)
    return go("major", d.school ? map.get(d.school).ja : s.q, !d.school, {
      view: d.view,
    });
  if (d.act === "reload-methods") return results();
  if (d.nav === "compare" && s.tab === "compare") return dismissMenu();
  if (d.nav)
    return go(
      d.nav,
      d.query || "",
      false,
      d.nav === "major" ? { view: "past" } : d.next ? { next: d.next } : {},
    );
  if (d.act === "reset" && isUniversity()) return openUniversity(s.id, s.panel);
  if (d.act === "reset")
    return go(
      s.tab,
      "",
      false,
      s.tab === "groups"
        ? { group: s.group }
        : s.tab === "indicators"
          ? { indicator: s.indicator }
          : s.view
            ? { view: s.view }
            : {},
    );
  if (d.act === "go") {
    if (!s.q) {
      $("#query").focus();
      return;
    }
    $("#query").blur();
    $("#results").scrollIntoView({ block: "start" });
    return;
  }
  if (d.act === "close") return close();
  if (d.act === "help") return showHelp();
  if (d.open || d.cuts) {
    const panel =
      "unit" in d
        ? "major"
        : d.cuts || s.tab === "eju" || s.tab === "score"
          ? "cuts"
          : "overview";
    return openUniversity(d.open || d.cuts, panel, {
      selected: d.entry ?? "",
      detailKind:
        s.tab === "eju" ? s.kind : s.tab === "score" ? "eligibility" : "",
      unit: d.unit ?? "",
    });
  }
  if (d.category != null) {
    s.category = d.category;
    s.page = 1;
    results();
    update(true);
    return;
  }
  if ("kind" in d) {
    s.detailKind = d.kind;
    s.selected = "";
    update();
    results();
    return;
  }
  if (d.panel)
    return openUniversity(s.id, d.panel, {
      phase: d.phase || "",
      band: d.band || "",
      threshold: d.threshold || "",
      detailKind: d.detailKind || "",
    });
  if (d.fav || d.comp) {
    if (d.comp && s.tab === "workspace") {
      const ids = workspaceIds();
      if (ids.has(d.comp)) ids.delete(d.comp);
      else if (ids.size < 3 && fav.has(d.comp)) ids.add(d.comp);
      else
        return toast(
          t(
            "대학은 3개까지 비교할 수 있어요.",
            "比較できる大学は3校までです。",
          ),
        );
      s.ids = Array.from(ids).join(",");
      update();
      results();
      return;
    }
    if (d.comp && s.tab === "compare" && s.ids) {
      // A shared selection only becomes the current user's selection on explicit edit.
      comp = new Set(comparisonIds());
      s.ids = "";
    }
    let id = d.fav || d.comp,
      set = d.fav ? fav : comp;
    if (set.has(id)) {
      set.delete(id);
      toast(t("목록에서 삭제했어요.", "リストから削除しました。"));
    } else {
      if (d.comp && comp.size >= 3) {
        toast(
          t(
            "대학은 3개까지 비교할 수 있어요.",
            "比較できる大学は3校までです。",
          ),
        );
        return;
      }
      set.add(id);
      toast(
        d.fav
          ? t("관심 대학에 저장했어요.", "お気に入りに追加しました。")
          : t("대학 비교에 추가했어요.", "大学比較に追加しました。"),
      );
    }
    if (s.tab === "compare" && d.comp && !set.size) s.q = "";
    if (!accountUser()) save(d.fav ? "fav" : "comp", [...set]);
    accountSync();
    const adding = !!el.closest("#compare-options");
    if (adding) $("#compare-search").value = "";
    refresh();
    if (adding)
      ($("#compare-search") || $(".compare-overview summary"))?.focus({
        preventScroll: true,
      });
    return;
  }
  if ("type" in d) {
    s.type = d.type;
    s.page = 1;
    results();
    update();
  }
  if (d.page) {
    s.page = Number(d.page);
    results();
    update(!isUniversity());
    $("#results").scrollIntoView({ block: "start" });
  }
});
document.addEventListener("input", (e) => {
  if (e.target.id === "compare-subject") {
    s.q = e.target.value;
    $("#compare-programs").innerHTML = comparePrograms(
      [...comparisonIds()].map((id) => map.get(id)),
    );
    update();
    return;
  }
  if (e.target.id === "compare-search") {
    $("#compare-options").innerHTML = compareOptions(e.target.value);
    return;
  }
  if (e.target.id === "unit-query") {
    s.q = e.target.value;
    $("#unit-list").innerHTML = unitList(map.get(s.id), s.q);
    update();
    return;
  }
  if (e.target.id === "query") {
    s.q = e.target.value;
    s.page = 1;
    results();
    update();
  }
});
document.addEventListener("keydown", (e) => {
  if (
    !e.defaultPrevented &&
    e.key === "Escape" &&
    isUniversity() &&
    !dlg.open &&
    $("#menu-panel")?.hidden &&
    !e.target.matches("input,select,textarea")
  )
    close();
  if (e.target.closest(".compare-picker") && !e.isComposing) {
    const input = $("#compare-search");
    const options = [...document.querySelectorAll("#compare-options button")];
    if (e.key === "Escape") {
      input.value = "";
      $("#compare-options").replaceChildren();
      input.focus();
    } else if (
      e.key === "Enter" &&
      e.target === input &&
      options.length === 1
    ) {
      e.preventDefault();
      options[0].click();
    } else if (["ArrowDown", "ArrowUp"].includes(e.key) && options.length) {
      e.preventDefault();
      const i = options.indexOf(e.target) + (e.key === "ArrowDown" ? 1 : -1);
      (options[i] || input).focus();
    }
  }
  if (e.target.id === "query" && e.key === "Enter" && !e.isComposing)
    $("#results").scrollIntoView({ block: "start" });
});
document.addEventListener("change", (e) => {
  if (e.target.matches(".language,.footer-language")) {
    selectLanguage(e.target.value);
    return;
  }
  if (e.target.matches("[data-ranked]")) {
    s.metrics = e.target.checked ? "ranked" : "";
    s.page = 1;
    results();
    update();
    return;
  }
  const k = e.target.dataset.filter;
  if (k) {
    s[k] = e.target.value;
    if (k === "band" && s.band) s.metrics = "";
    if (
      k === "kind" &&
      s.kind &&
      !["exam", "eligibility", "prearrival", "usage"].includes(s.kind)
    )
      s.exam = "";
    if (k === "year") s.status = "";
    s.page = 1;
    results();
    update();
  }
});
window.addEventListener("popstate", () => {
  s = state();
  normalizeUniversity();
  lang = language(parse().get("lang") || history.state?.lang || lang);
  if (s.tab === "compare" && history.state?.ownComparison) update();
  render();
});
async function init() {
  const options = window.catalog
    ? {}
    : fetch("api/health")
        .then((r) => r.json())
        .catch(() => ({}));
  db =
    window.catalog ||
    (await fetch("api/catalog").then((r) => {
      if (!r.ok) throw Error(r.status);
      return r.json();
    }));
  map = new Map(db.map((u) => [u.id, u]));
  indexGroups();
  scoreYears = [
    ...new Set(
      db.flatMap((u) =>
        u.cuts
          .filter((c) => c.kind === "eligibility" && !survey(c))
          .map(cutYear),
      ),
    ),
  ]
    .sort()
    .reverse();
  for (const [words, pattern] of majorSynonyms)
    for (const word of words) related.set(clean(word), pattern);
  for (const u of db) {
    indexUnits(u);
    for (const c of u.cuts) c._text = cutText(c);
    const alias =
      {
        東京大学: "東大 동경대 도쿄대 토쿄대 UTokyo",
        京都大学: "京大 경도대",
        慶應義塾大学: "게이오대 慶大 케이오대",
        早稲田大学: "早大",
        大阪大学: "阪大",
        北海道大学: "北大",
        一橋大学: "히토츠바시대",
        立命館大学: "리츠메이칸대",
        東京科学大学:
          "도쿄공업대 도쿄의과치과대 東京工業大学 東京医科歯科大学 Science Tokyo",
      }[u.ja] || "";
    const terms = u.groups.flatMap((g) => [g.ko, g.ja, ...g.aliases]);
    indexSchoolTerms(u, [alias, ...terms].join(" "));
    u._name = clean(
      [
        u.ko,
        u.ja,
        u.ko.replace(/대학$/, "대"),
        u.en || "",
        alias,
        ...terms,
        u.pref,
        u.profile?.address || "",
        u.profile?.operator || "",
        ...(u.profile?.campuses || []).flatMap((c) => [c.label, c.address]),
        prefKo[prefJa.indexOf(u.pref)],
      ].join("|"),
    );
  }
  await initAccount();
  admissionInfo = await options;
  advisor.enabled = admissionInfo.ai === true;
  // The first visit to / or a standalone file may use a saved language.
  // Remember that entry independently of later changes to localStorage.
  if (!parse().get("lang"))
    history.replaceState({ ...history.state, lang }, "");
  s = state();
  normalizeUniversity();
  render();
}
init().catch((e) => {
  console.error(e);
  // Preserve SSR fallback HTML if API requests are blocked (e.g. strict crawlers or offline).
  if ($("#app .catalog-fallback")) return;
  $("#app").innerHTML =
    '<p class="loading">데이터를 불러오지 못했어요. / 読み込みに失敗しました。 <button onclick="location.reload()">↻</button></p>';
});
