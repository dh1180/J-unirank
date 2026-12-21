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
const parse = () => new URLSearchParams(location.hash.slice(1));
const language = (v) => (v === "ja" ? "ja" : "ko");
let db = [],
  scoreYears = [],
  map,
  lang = language(
    parse().get("lang") ||
      read("lang", navigator.language.startsWith("ja") ? "ja" : "ko"),
  );
const t = (ko, ja) => (lang === "ja" ? ja : ko);
const pref = (v) => t(prefKo[prefJa.indexOf(v)] || v, v);
const type = (v) => t(["국립", "공립", "사립"][types.indexOf(v)], v);
const name = (u) => h(t(u.ko, u.ja)),
  sub = (u) => h(t(u.ja, u.ko));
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
const tabs = ["rank", "major", "eju", "score", "groups", "compare", "saved"];
const label = (tab) =>
  t(
    [
      "편차치 순위",
      "학과 검색",
      "유학생 전형",
      "내 점수",
      "대학군",
      "대학 비교",
      "관심 대학",
    ][tabs.indexOf(tab)],
    [
      "偏差値ランキング",
      "学科検索",
      "留学生入試",
      "成績判定",
      "大学群",
      "大学比較",
      "お気に入り",
    ][tabs.indexOf(tab)],
  );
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
let fav = new Set(read("fav", [])),
  comp = new Set(read("comp", [])),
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
    tab: tabs.includes(get("tab")) ? get("tab") : "rank",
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
    page: Math.max(1, parseInt(get("page")) || 1),
    id: get("id"),
    panel: get("panel"),
    detailKind: get("detailKind"),
    selected: get("selected"),
  };
}
function url() {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(s))
    if (v && !(k === "page" && v === 1)) p.set(k, v);
  p.set("lang", lang);
  return "#" + p;
}
function update(push = false) {
  history[push ? "pushState" : "replaceState"]({}, "", url());
}
function logo() {
  return `<button class="brand" data-nav="rank">
    <img class="brand-mark" src="mark.svg?v=3" width="34" height="34" alt="">
    <img class="brand-name" src="logotype.svg?v=3" width="100" height="23" alt="J-unirank">
  </button>`;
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
function header() {
  return (
    '<header><div class="wrap head">' +
    logo() +
    "<nav>" +
    tabs
      .map(
        (tab) =>
          '<button data-nav="' +
          tab +
          '" aria-label="' +
          label(tab) +
          '" class="' +
          (tab === s.tab ? "on" : "") +
          '">' +
          (tab === "saved" ? icon("heart", 17) : "") +
          '<span class="nav-full">' +
          label(tab) +
          '</span><span class="nav-abbr">' +
          t(
            ["순위", "학과", "유학생", "내 점수", "대학군", "비교", "관심"][
              tabs.indexOf(tab)
            ],
            ["順位", "学科", "留学生", "成績", "大学群", "比較", "保存"][
              tabs.indexOf(tab)
            ],
          ) +
          "</span>" +
          (tab === "compare" && comp.size ? " <b>" + comp.size + "</b>" : "") +
          "</button>",
      )
      .join("") +
    '</nav><button class="language" data-act="lang">' +
    icon("globe", 17) +
    t("日本語", "한국어") +
    "</button></div></header>"
  );
}
function hero() {
  const e = s.tab === "eju",
    c = s.tab === "compare";
  const major = s.tab === "major";
  const score = s.tab === "score",
    cluster = s.tab === "groups";
  let title = score
    ? t("내 점수로 대학 찾기", "成績で大学を探す")
    : cluster
      ? t("일본 대학군별 순위", "大学群別ランキング")
      : major
        ? t("학과별 편차치 검색", "学科別偏差値検索")
        : e
          ? t("유학생 전형과 본고사", "留学生入試と個別試験")
          : s.tab === "rank"
            ? t("일본 대학 편차치 순위", "日本の大学偏差値ランキング")
            : label(s.tab);
  const note = score
    ? t(
        "EJU와 어학 성적을 학부별 출원 기준과 비교하세요.",
        "EJU・語学成績を学部ごとの出願基準と比較できます。",
      )
    : cluster
      ? t(
          "대학군을 선택하면 소속 대학을 평균 편차치순으로 볼 수 있어요.",
          "大学群を選択すると平均偏差値順に所属大学を確認できます。",
        )
      : major
        ? t(
            "같은 전공을 여러 대학에서 찾아 예상 편차치를 비교하세요.",
            "学部や学科から大学を探して、予想偏差値を比較できます。",
          )
        : e
          ? t(
              "대학이 공개한 합격자 최저점과 지원 조건을 구분해 확인하세요.",
              "合格者の最低点と出願に必要な条件を区別して確認できます。",
            )
          : c
            ? t(
                "최대 3개 대학의 편차치와 유학생 전형을 비교하세요.",
                "最大3校の偏差値と留学生入試を比較できます。",
              )
            : s.tab === "saved"
              ? t(
                  "이 브라우저에 저장한 대학을 모아 보세요.",
                  "このブラウザで保存した大学の一覧です。",
                )
              : t(
                  "모집단위별 예상 편차치의 평균이 높은 대학부터 보여드려요.",
                  "募集単位ごとの予想偏差値を平均し、高い順に表示します。",
                );
  return (
    '<div class="wrap"><section class="hero"><div class="eyebrow"><i></i>' +
    (e || score ? t("연도별", "年度別") : t("2027학년도", "2027年度")) +
    "<span></span>" +
    t("일본 대학 입시", "大学入試") +
    "</div><h1>" +
    title +
    "</h1><p>" +
    note +
    '</p><div class="search">' +
    icon("search", 21) +
    '<input type="search" id="query" autocomplete="off" aria-label="' +
    t("검색", "検索") +
    '" placeholder="' +
    (e || score
      ? t("대학, 학부, EJU 또는 JLPT 검색", "大学名・学部・EJU・JLPTで検索")
      : major
        ? t("학과 또는 대학명과 학과를 입력하세요", "学科名・大学名で検索")
        : t(
            "대학명, 학과명, 지역을 검색하세요",
            "大学名・学科・地域から検索",
          )) +
    '" value="' +
    h(s.q) +
    '"><button data-act="go">' +
    t("검색", "検索") +
    "</button></div></section></div>"
  );
}
function footer() {
  return (
    '<footer><div class="wrap">' +
    logo() +
    "<span>" +
    t(
      "2027학년도 편차치 예측 기준 · 대학 본부 소재지 기준",
      "2027年度 予想偏差値・本部所在地を表示",
    ) +
    '</span><button data-act="help">' +
    icon("book", 16) +
    t("데이터 출처 및 산정 기준", "データ出典・算出方法") +
    "</button></div></footer>"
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
          : select("sort", t("평균 편차치순", "平均偏差値順"), [
              ["hi", t("최고 편차치순", "最高偏差値順")],
              ["lo", t("최저 편차치순", "最低偏差値順")],
              ["name", t("이름순", "大学名順")],
            ])) +
    "</div></div>"
  );
}
function actions(u) {
  const f = fav.has(u.id),
    b = comp.has(u.id),
    x = t("관심 대학", "お気に入り"),
    y = t("비교", "比較");
  return (
    '<div class="acts"><button class="heart ' +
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
    '" class="add ' +
    (b ? "chosen" : "") +
    '">' +
    icon(b ? "check" : "plus", 14) +
    y +
    "</button></div>"
  );
}
function rank(u) {
  return '<b class="rank r' + u.rank + '">' + (u.rank || "–") + "</b>";
}
function base(u, admission) {
  return (
    '<button class="school" data-open="' +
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
    "</em></span></button>"
  );
}
function row(u, items) {
  const c = u.cuts,
    good = c.some((x) => x.kind === "admitted_min"),
    flag = c.some((x) => x.kind === "eligibility" || x.kind === "screening");
  const endpoint = s.sort === "hi" || s.sort === "lo";
  const val = endpoint ? num(u[s.sort]) : average(u);
  const detail = endpoint ? t("평균 ", "平均 ") + average(u) : band(u);
  const meter =
    u.avg == null
      ? ""
      : '<span class="meter" aria-hidden="true"><i style="left:' +
        (u.lo - 35) * 2.5 +
        "%;width:" +
        Math.max(0, (u.hi - u.lo) * 2.5) +
        '%"></i><i class="mean-point" style="left:' +
        (u.avg - 35) * 2.5 +
        '%"></i></span><small>' +
        detail +
        "</small>";
  return (
    '<div class="line">' +
    rank(u) +
    base(u) +
    '<span class="meta"><span class="tag t' +
    types.indexOf(u.type) +
    '">' +
    type(u.type) +
    "</span>" +
    pref(u.pref) +
    '</span><button class="scores" data-caption="' +
    scoreLabel() +
    '" data-open="' +
    u.id +
    '">' +
    "<strong>" +
    val +
    "</strong>" +
    meter +
    "</button>" +
    (c.length
      ? '<button data-cuts="' +
        u.id +
        '" class="view ' +
        (good ? "good" : "") +
        '">' +
        (good
          ? t("최저점 보기", "最低点")
          : flag
            ? t("조건 보기", "基準を見る")
            : c.some((x) => x.kind === "exam")
              ? t("본고사 보기", "個別試験")
              : c.some((x) => x.kind === "prearrival")
                ? t("전형 보기", "選抜情報")
                : c.some((x) => x.kind === "usage")
                  ? t("EJU 과목", "EJU科目")
                  : t("요강 확인", "入試要項")) +
        icon("right", 14) +
        "</button>"
      : '<span class="nodata">' + t("미확인", "未確認") + "</span>") +
    actions(u) +
    (items?.length ? unitHint(u, items) : "") +
    "</div>"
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
  const personal = s.tab === "score" && plan.profile ? assessment : null;
  return (
    '<div class="cutline">' +
    base(u, c) +
    '<div class="cut-body">' +
    cut(c, personal) +
    (s.tab === "score" ? scoreActions(u) : "") +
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
  if (q && (s.tab === "rank" || s.tab === "saved")) {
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
  if (s.sort === "name") a.sort((a, b) => name(a).localeCompare(name(b), lang));
  return a;
}
function pagination(n) {
  const pages = Math.ceil(n / 20),
    start = Math.max(1, Math.min(s.page - 2, pages - 4));
  if (pages < 2) return "";
  const btn = (p, label) =>
    '<button data-page="' +
    p +
    '" ' +
    (p === s.page ? 'class="current"' : "") +
    (p < 1 || p > pages ? " disabled" : "") +
    ' aria-label="' +
    p +
    '">' +
    label +
    "</button>";
  return (
    '<div class="pages">' +
    btn(s.page - 1, icon("left")) +
    Array.from(
      new Set([
        1,
        ...Array.from({ length: Math.min(5, pages) }, (_, i) => i + start),
        pages,
      ]),
    )
      .map((p, i, a) => (a[i - 1] < p - 1 ? "<span>…</span>" : "") + btn(p, p))
      .join("") +
    btn(s.page + 1, icon("right")) +
    "</div>"
  );
}
function compare() {
  const query = unitQuery(s.q),
    chosen = Array.from(comp, (id) => map.get(id));
  let sel = db
    .filter(
      (u) => !comp.has(u.id) && u.units.some((p) => unitMatches(u, p, query)),
    )
    .slice(0, 6);
  let options =
    comp.size < 3
      ? "<h3>" +
        t("비교할 대학 추가", "大学を追加") +
        '</h3><div class="suggest">' +
        (sel
          .map(
            (u) =>
              '<button data-comp="' +
              u.id +
              '">' +
              icon("plus", 16) +
              name(u) +
              "</button>",
          )
          .join("") || t("검색 결과가 없어요.", "該当する大学はありません。")) +
        "</div>"
      : "";
  return (
    '<div class="comps">' +
    chosen
      .map(
        (u) =>
          '<div class="comp"><div class="cname">' +
          base(u) +
          '<button data-comp="' +
          u.id +
          '" aria-label="' +
          t("비교에서 삭제", "削除") +
          '">' +
          icon("close") +
          "</button></div><p>" +
          type(u.type) +
          " · " +
          pref(u.pref) +
          "</p><dl><dt>" +
          t("전국 순위", "全国順位") +
          "</dt><dd>" +
          (u.rank ?? "–") +
          "</dd><dt>" +
          t("평균 편차치", "平均偏差値") +
          "</dt><dd>" +
          average(u) +
          "</dd><dt>" +
          t("편차치 범위", "偏差値帯") +
          "</dt><dd>" +
          band(u) +
          '</dd></dl><button class="view" data-open="' +
          u.id +
          '" data-unit="">' +
          t("학과별 편차치", "学科別偏差値") +
          icon("right", 14) +
          '</button> <button class="view" data-cuts="' +
          u.id +
          '">' +
          label("eju") +
          " (" +
          u.cuts.length +
          ") " +
          icon("right", 14) +
          "</button>" +
          (u.cuts.length ? cut(u.cuts[0]) : "") +
          "</div>",
      )
      .join("") +
    "</div>" +
    options
  );
}
function results() {
  if (s.tab === "compare") {
    $("#results").innerHTML = compare();
    return;
  }
  const major = s.tab === "major",
    hits = new Map(),
    personal = s.tab === "score",
    cluster = s.tab === "groups",
    e = s.tab === "eju" || personal,
    all = find(hits),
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
      : e
        ? t(
            "합격자 최저점은 지난 입시 결과예요. 본고사 정보가 없는 전형은 필터에서 제외되며, 필기 없음에는 면접·구술 전형이 포함될 수 있어요.",
            "最低点は過年度の結果です。個別試験の絞り込みは確認済みの情報に限定し、筆記なしには面接や口頭試問を含む場合があります。",
          )
        : t(
            "전국 순위는 전체 모집단위의 평균 편차치 기준이에요. 검색하거나 정렬해도 순위는 유지돼요.",
            "全国順位は募集単位の平均偏差値に基づき、絞り込み・並べ替え後も変わりません。",
          );
  const title = personal
    ? t("출원 기준", "出願基準")
    : major
      ? t("모집단위", "募集単位")
      : e
        ? t("유학생 전형", "留学生入試")
        : t("대학 목록", "大学一覧");
  const nRanked =
    e || major
      ? new Set(a.map(([u]) => u.id)).size
      : a.filter((u) => u.rank != null).length;
  const detailCount =
    e || major
      ? t(nRanked + "개 대학", nRanked + "校")
      : t("순위 산정 " + nRanked + "개교", "順位あり " + nRanked + "校");
  const head =
    '<div class="line headings"><span>' +
    t("전국 순위", "全国順位") +
    "</span><span>" +
    t("대학명", "大学名") +
    "</span><span>" +
    t("설립 · 지역", "設置・地域") +
    "</span><span>" +
    scoreLabel() +
    "</span><span>" +
    label("eju") +
    "</span><span>" +
    t("관심 · 비교", "保存・比較") +
    "</span></div>";
  const reset =
    s.band ||
    s.q ||
    s.kind ||
    s.type ||
    (s.year && (!personal || s.year !== "2027")) ||
    s.sort ||
    s.pref ||
    s.exam ||
    s.status ||
    (!cluster && s.group);
  $("#results").innerHTML =
    (cluster ? groupChooser() : "") +
    filters() +
    (s.tab === "eju" ? examFilters() : personal ? scoreSummary(all) : "") +
    (major && !s.q ? quickSubjects() : "") +
    (hits.size && s.tab === "rank" ? unitSummary(hits) : "") +
    '<div class="resultbar"><div><b>' +
    title +
    "</b><strong>" +
    count(n) +
    "</strong>" +
    ((major || e || !reset) && n
      ? '<small class="stats">' + detailCount + "</small>"
      : "") +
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
    (e || major ? '<p class="note list-note">' + desc + "</p>" : "") +
    (n
      ? '<section class="table">' +
        (major ? unitHead() : e ? "" : head) +
        subset
          .map(major ? unitRow : e ? cutRow : (u) => row(u, hits.get(u.id)))
          .join("") +
        "</section>" +
        pagination(n)
      : '<div class="empty">' +
        (s.tab === "saved" && !fav.size
          ? t(
              "하트를 눌러 관심 대학을 저장하세요.",
              "ハートで大学を保存できます。",
            )
          : t(
              "조건에 맞는 결과가 없어요.",
              "条件に一致する結果がありません。",
            )) +
        (major || e || reset
          ? '<button data-act="reset">' + t("검색 초기화", "条件をリセット")
          : '<button data-nav="rank">' + label("rank")) +
        icon("arrow") +
        "</button></div>") +
    (e || major ? "" : '<p class="center note">' + desc + "</p>");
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
function detail(u) {
  const p = u.logo,
    major = s.panel === "major",
    c = s.panel === "cuts";
  return (
    '<div class="intro">' +
    universityMark(u, true) +
    '<div><span class="year">' +
    type(u.type) +
    " · " +
    pref(u.pref) +
    "</span><h2>" +
    name(u) +
    "</h2><small>" +
    sub(u) +
    "</small>" +
    actions(u) +
    "</div></div>" +
    markSource(p) +
    membership(u) +
    '<div class="switch"><button class="' +
    (!c && !major ? "on" : "") +
    '" data-panel="score">' +
    t("편차치", "偏差値") +
    '</button><button data-panel="major" class="' +
    (major ? "on" : "") +
    '">' +
    t("학과별 편차치", "学科別偏差値") +
    '</button><button class="' +
    (c ? "on" : "") +
    '" data-panel="cuts">' +
    label("eju") +
    " " +
    u.cuts.length +
    "</button></div>" +
    (major
      ? unitPanel(u)
      : c
        ? '<p class="note">' +
          t(
            "연도와 배점을 확인하세요. 출원 자격은 합격을 보장하지 않아요.",
            "年度・配点をご確認ください。出願条件は合格を保証するものではありません。",
          ) +
          "</p>" +
          (u.cuts.length
            ? cutList(u)
            : "<p>" +
              t(
                "이 대학의 유학생 전형을 아직 확인하지 못했어요. 대학이 기준을 공개하지 않았다는 뜻은 아니에요.",
                "この大学の留学生選抜は現在未確認です。非公開とは限りません。",
              ) +
              "</p>")
        : '<div class="facts"><div>' +
          t("전국 순위", "全国順位") +
          "<b>" +
          (u.rank ? u.rank + t("위", "位") : "–") +
          "</b></div><div>" +
          t("평균 편차치", "平均偏差値") +
          "<b>" +
          average(u) +
          "</b></div><div>" +
          t("편차치 범위", "偏差値帯") +
          "<b>" +
          band(u) +
          '</b></div></div><button class="unit-link" data-panel="major">' +
          icon("book", 17) +
          t("학과별 편차치 보기", "学科別偏差値を見る") +
          " <b>" +
          u.units.length +
          "</b>" +
          icon("right", 16) +
          "</button><p>" +
          (u.count
            ? t(
                "2027학년도 모집단위 " +
                  u.count +
                  "개의 예상 편차치를 평균해 전국 순위를 매겼어요." +
                  (u.bf ? " BF " + u.bf + "개는 계산에서 제외했어요." : ""),
                "2027年度の募集単位" +
                  u.count +
                  "件の予想偏差値の平均で全国順位を算出しました。" +
                  (u.bf ? " BF " + u.bf + "件は除外しました。" : ""),
              )
            : t(
                "모든 모집단위가 BF라서 평균과 전국 순위를 산정하지 않았어요.",
                "すべての募集単位がBFのため、平均値と全国順位はありません。",
              )) +
          "</p>" +
          link(
            u.source,
            "河合塾 Kei-Net 2027 · " + t("모집단위별 원자료", "学部学科ランク"),
          ) +
          "<h3>" +
          t("수록 학부 및 모집단위", "掲載学部・募集単位") +
          '</h3><div class="tags">' +
          u.faculties
            .map(
              ([ja, ko]) =>
                '<span title="' + h(ja) + '">' + h(t(ko, ja)) + "</span>",
            )
            .join("") +
          "</div>")
  );
}
function modal() {
  const u = map.get(s.id);
  if (!u && s.id !== "help") {
    if (dlg.open) dlg.close();
    return;
  }
  dlg.innerHTML =
    '<div class="dialogbar"><button data-act="close" aria-label="' +
    t("닫기", "閉じる") +
    '">' +
    icon("close", 23) +
    '</button></div><div class="inside">' +
    (u ? detail(u) : helps()) +
    "</div>";
  if (!dlg.open) dlg.showModal();
  dlg.scrollTop = 0;
}
function render() {
  document.documentElement.lang = lang;
  document.title =
    "J-unirank · " + (map.has(s.id) ? name(map.get(s.id)) : label(s.tab));
  $("#app").innerHTML =
    header() +
    hero() +
    (s.tab === "score" ? scoreForm() : "") +
    '<main class="wrap" id="results"></main>' +
    footer();
  syncForm();
  const nav = $("nav"),
    active = nav.querySelector(".on");
  if (active && nav.scrollWidth > nav.clientWidth)
    nav.scrollLeft =
      active.offsetLeft - nav.clientWidth / 2 + active.clientWidth / 2;
  results();
  modal();
}
function go(tab, query = "", keep = false, extra = {}) {
  s = {
    tab,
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
  scrollTo(0, 0);
}
function close() {
  s.unit = s.selected = s.detailKind = s.id = s.panel = "";
  update();
  modal();
}
function refresh() {
  let y = dlg.scrollTop;
  const query = $("#unit-query")?.value;
  render();
  if (query && $("#unit-query")) {
    $("#unit-query").value = query;
    $("#unit-list").innerHTML = unitList(map.get(s.id), query);
  }
  dlg.scrollTop = y;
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
  const el = ev.target.closest("button");
  if (!el) return;
  const d = el.dataset;
  if (planAction(d)) return;
  if ((d.nav === "major" && s.tab === "rank") || d.act === "majors")
    return go("major", s.q, true);
  if (d.subject) {
    s.q = d.subject;
    s.page = 1;
    $("#query").value = s.q;
    results();
    update(true);
    return;
  }
  if (d.nav) return go(d.nav);
  if (d.act === "lang") {
    lang = t("ja", "ko");
    save("lang", lang);
    update();
    render();
    return;
  }
  if (d.act === "reset")
    return go(s.tab, "", false, s.tab === "groups" ? { group: s.group } : {});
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
  if (d.open || d.cuts || d.act === "help") {
    s.selected = d.entry ?? "";
    s.detailKind =
      s.tab === "eju" ? s.kind : s.tab === "score" ? "eligibility" : "";
    s.id = d.open || d.cuts || "help";
    s.unit = d.unit ?? "";
    s.panel =
      "unit" in d
        ? "major"
        : d.cuts || s.tab === "eju" || s.tab === "score"
          ? "cuts"
          : "";
    update(true);
    modal();
    return;
  }
  if ("kind" in d) {
    s.detailKind = d.kind;
    s.selected = "";
    update();
    modal();
    return;
  }
  if (d.panel) {
    s.panel = d.panel;
    update();
    modal();
    return;
  }
  if (d.fav || d.comp) {
    let id = d.fav || d.comp,
      set = d.fav ? fav : comp;
    if (set.has(id)) {
      set.delete(id);
      toast(t("목록에서 삭제했어요.", "リストから削除しました。"));
    } else {
      if (d.comp && comp.size >= 3) {
        if (dlg.open) {
          let tip = dlg.querySelector(".tip") || document.createElement("p");
          tip.className = "tip";
          tip.textContent = t(
            "대학 비교에서 한 곳을 먼저 제외하세요.",
            "大学比較から1校削除してください。",
          );
          dlg.querySelector(".intro").after(tip);
        } else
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
    save(d.fav ? "fav" : "comp", [...set]);
    refresh();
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
    update(true);
    $("#results").scrollIntoView({ block: "start" });
  }
});
document.addEventListener("input", (e) => {
  if (e.target.id === "unit-query") {
    $("#unit-list").innerHTML = unitList(map.get(s.id), e.target.value);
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
  if (e.target.id === "query" && e.key === "Enter" && !e.isComposing)
    $("#results").scrollIntoView({ block: "start" });
});
document.addEventListener("change", (e) => {
  const k = e.target.dataset.filter;
  if (k) {
    s[k] = e.target.value;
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
  lang = language(parse().get("lang") || lang);
  render();
});
async function init() {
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
  for (const set of [fav, comp])
    for (const id of set) if (!map.has(id)) set.delete(id);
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
        prefKo[prefJa.indexOf(u.pref)],
      ].join("|"),
    );
  }
  s = state();
  render();
}
init().catch((e) => {
  console.error(e);
  $("#app").innerHTML =
    '<p class="loading">데이터를 불러오지 못했어요. / 読み込みに失敗しました。 <button onclick="location.reload()">↻</button></p>';
});
