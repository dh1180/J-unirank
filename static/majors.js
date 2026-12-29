"use strict";

// Indexed in both languages, regardless of the interface language.
// Keep faculty names separate so a search for 医学科 won't include nursing.
const majorSynonyms = [
  [
    [
      "计算机科学",
      "컴공",
      "컴퓨터공학",
      "컴퓨터공학과",
      "전산학",
      "컴퓨터",
      "컴퓨터과학",
      "컴퓨터과학과",
      "컴퓨터학과",
      "コンピュータ工学",
      "コンピュータ工学科",
      "cs",
      "computerscience",
    ],
    /コンピュータ|情報工|情報科|計算機|情報理工|^情報$|ソフトウェア/,
  ],
  [
    [
      "Mechanical Engineering",
      "机械工程",
      "기계과",
      "기계공",
      "기계공학",
      "기계공학과",
      "機械工学",
      "機械工学科",
    ],
    /機械/,
  ],
  [["화공", "화공과", "화학공학과", "화학공학"], /化学工|化工/],
  [
    ["전자공학", "전자공학과", "전기전자", "전기전자공학과", "전기공학과"],
    /電気電子|電気・電子|電子工|電子電気|電気工|電子情報工/,
  ],
  [
    [
      "데이터과학",
      "데이터사이언스",
      "데이터사이언스학과",
      "데이터과학과",
      "データサイエンス",
    ],
    /データサイエンス|データ科学/,
  ],
  [["인공지능", "AI", "인공지능학과", "AI학과"], /人工知能|AI/],
  [
    ["Nursing", "护理学", "간호학과", "간호학", "간호", "간호대", "看護学科"],
    /看護/,
  ],
  [
    ["Medicine", "医学", "의대", "의학과", "의예과", "医学科", "의학"],
    /^医$|^医学$/,
  ],
  [["약대", "약학", "약학과", "薬学科"], /^薬$|^薬学$|^薬\(/],
  [["치대", "치의학", "치의학과", "치의예과", "歯学科"], /^歯$|^歯学$/],
  [["수의대", "수의학", "수의학과", "수의예과", "獣医学科"], /^獣医$|^獣医学$/],
  [["법학과", "법학", "법대", "法学科"], /^法$|法律|(?:^|[^療])法学/],
  [["Management", "经营学", "경영", "경영학과", "경영학", "経営学科"], /経営/],
  [["Economics", "经济学", "경제", "경제학과", "경제학", "経済学科"], /経済/],
  [["건축학과", "건축학", "建築学科"], /建築/],
  [["물리치료학과", "물리치료", "물리치료학"], /理学療法/],
];
const related = new Map();
const schoolTerms = new Map();
let longestSchoolTerm = 0;
function indexSchoolTerms(u, aliases) {
  const extra = aliases.replace("Science Tokyo", "ScienceTokyo").split(" ");
  for (const term of [
    u.ko,
    u.ja,
    u.en || "",
    u.ko.replace(/대학$/, "대"),
    ...extra,
    ...extra.filter((name) => name.endsWith("대")).map((name) => name + "학"),
  ]) {
    const key = clean(term);
    if (!key) continue;
    longestSchoolTerm = Math.max(longestSchoolTerm, key.length);
    if (!schoolTerms.has(key)) schoolTerms.set(key, new Set());
    schoolTerms.get(key).add(u.id);
  }
}
function indexUnits(u) {
  for (const [i, p] of u.units.entries()) {
    p.index = i;
    const ja = p.majorJa || p.facultyJa;
    const ko = p.majorKo || p.facultyKo;
    p._synonym = related.get(clean(ko));
    const jaNames = [ja, ja + "科", ja + "学科"];
    if (/工$/.test(ja)) jaNames.push(ja + "学");
    p._major = clean([ko, ko + "과", ko + "학과", ...jaNames].join("|"));
    p._faculty = clean(
      [p.facultyKo, p.facultyJa, p.facultyJa + "学部", p.facultyJa + "部"].join(
        "|",
      ),
    );
    p._label = clean(
      [p.facultyKo + ko, p.facultyJa + ja, p.facultyJa + "学部" + ja].join("|"),
    );
  }
}
function unitQuery(text) {
  const joined = clean(text);
  const words = tokens(text).filter(Boolean);
  if (!joined) return [[]];
  if (schoolTerms.has(joined) || related.has(joined)) return [[joined]];
  // Keep a known school name together even if it contains a subject such as
  // "Medicine". Only the words after it may be separate program/track filters.
  for (let i = Math.min(longestSchoolTerm, joined.length - 1); i >= 2; i--) {
    const left = joined.slice(0, i);
    if (schoolTerms.has(left)) {
      const rest = joined.slice(i);
      let skip = i;
      const suffix = [];
      for (const word of words) {
        if (skip < word.length) suffix.push(word.slice(skip));
        skip = Math.max(0, skip - word.length);
      }
      if (suffix.length > 1 && !related.has(rest))
        return [
          [left, rest],
          [left, ...suffix],
        ];
      return [[left, rest]];
    }
  }
  return words.length > 1 ? [[joined], words] : [words];
}
function schoolMatches(u, word) {
  const exact = schoolTerms.get(word);
  if (exact) return exact.has(u.id);
  return !related.has(word) && u._name.includes(word);
}
function subjectMatches(p, word) {
  if (schoolTerms.has(word)) return false;
  const synonym = related.get(word);
  if (synonym)
    return p._synonym === synonym || synonym.test(p.majorJa || p.facultyJa);
  return (
    p._major.includes(word) ||
    p._faculty.includes(word) ||
    p._label.includes(word)
  );
}
function unitMatches(u, p, query) {
  return query.some((words) =>
    words.every((word) => schoolMatches(u, word) || subjectMatches(p, word)),
  );
}
function scoreMatches(value) {
  if (!s.band) return s.metrics === "all" || value != null;
  if (s.band === "bf") return value == null;
  if (value == null) return false;
  if (s.band === "scored") return true;
  const [lo, hi] = s.band.split("-").map(Number);
  return value >= lo && value < hi;
}
function sortName(u) {
  return lang === "en" && u.en ? u.en : lang === "ko" ? u.ko : u.ja;
}
function unitsFor(schools) {
  const matches = [],
    query = unitQuery(s.q);
  for (const u of schools)
    for (const p of u.units) {
      if (scoreMatches(p.score) && unitMatches(u, p, query))
        matches.push([u, p]);
    }
  const byScore = ([, a], [, b]) => {
    if (a.score == null || b.score == null)
      return Number(a.score == null) - Number(b.score == null);
    return (s.sort === "asc" ? 1 : -1) * (a.score - b.score);
  };
  const collator = new Intl.Collator(lang);
  return matches.sort((a, b) => {
    if (s.sort === "name")
      return collator.compare(sortName(a[0]), sortName(b[0])) || byScore(a, b);
    return byScore(a, b);
  });
}
function deviationBand() {
  return select("band", t("전체 편차치", "偏差値指定なし"), [
    ["65-100", t("65 이상", "65以上")],
    ["60-65", "60 – 62.5"],
    ["55-60", "55 – 57.5"],
    ["50-55", "50 – 52.5"],
    ["45-50", "45 – 47.5"],
    ["0-45", t("45 미만", "45未満")],
    [
      "scored",
      accountText(
        "편차치 공개",
        "偏差値あり",
        "With deviation scores",
        "已公开偏差值",
      ),
    ],
    ["bf", t("BF만", "BFのみ")],
  ]);
}
function majorFilters() {
  return (
    deviationBand() +
    select("sort", t("편차치 높은순", "偏差値の高い順"), [
      ["asc", t("편차치 낮은순", "偏差値の低い順")],
      ["name", t("대학명순", "大学名順")],
    ])
  );
}
function unitName(p) {
  return h(t(p.majorKo || p.facultyKo, p.majorJa || p.facultyJa));
}
function unitFaculty(p) {
  return p.majorJa
    ? h(t(p.facultyKo, p.facultyJa))
    : t("학과 구분 없음", "学科区分なし");
}
function unitOriginal(p) {
  const a = t(p.facultyJa, p.facultyKo),
    b = t(p.majorJa, p.majorKo);
  return h(b && a !== b ? a + " · " + b : a);
}
function unitSource(u, p) {
  return link(
    u.source.split("#")[0] + "#page=" + p.page,
    t("원문 " + p.page + "쪽", "出典 " + p.page + "頁"),
  );
}
function unitButton(u, p) {
  return ' data-open="' + u.id + '" data-unit="' + p.index + '"';
}
function unitHead() {
  return (
    '<div class="majorline headings">' +
    [
      t("대학명", "大学名"),
      t("학부", "学部"),
      t("학과 · 모집단위", "学科・募集単位"),
      t("예상 편차치", "予想偏差値"),
      t("관심 · 대학 비교", "保存・大学比較"),
    ]
      .map((x) => "<span>" + x + "</span>")
      .join("") +
    "</div>"
  );
}
function unitRow([u, p]) {
  const attr = unitButton(u, p);
  const href = h(schoolHref(u, "major", { unit: String(p.index) }));
  return (
    '<div class="majorline"><a class="school" href="' +
    schoolHref(u) +
    '" data-open="' +
    u.id +
    '"' +
    ">" +
    universityMark(u) +
    "<span><strong>" +
    name(u) +
    "</strong><small>" +
    type(u.type) +
    " · " +
    pref(u.pref) +
    "</small></span></a>" +
    '<a class="m-faculty" href="' +
    href +
    '"' +
    attr +
    ">" +
    unitFaculty(p) +
    "</a>" +
    '<a class="m-name" href="' +
    href +
    '" data-faculty="' +
    unitFaculty(p) +
    '"' +
    attr +
    "><strong>" +
    unitName(p) +
    "</strong><small>" +
    unitOriginal(p) +
    "</small></a>" +
    '<div class="m-score"><button data-caption="' +
    t("편차치", "偏差値") +
    '"' +
    attr +
    ' aria-label="' +
    unitName(p) +
    " " +
    t("편차치", "偏差値") +
    " " +
    num(p.score) +
    '">' +
    num(p.score) +
    "</button>" +
    unitSource(u, p) +
    "</div>" +
    actions(u, p) +
    "</div>"
  );
}
function quickSubjects() {
  const subjects = t(
    ["컴퓨터공학", "경영학", "기계공학", "경제학", "의학과", "간호학"],
    ["情報工", "経営", "機械工", "経済", "医学科", "看護"],
  );
  return (
    '<div class="subjects"><span>' +
    icon("search", 15) +
    t("바로 검색", "学科を探す") +
    "</span>" +
    subjects
      .map((x) => '<button data-subject="' + x + '">' + x + "</button>")
      .join("") +
    "</div>"
  );
}
function unitSummary(schools) {
  // The linked majors page initially shows only programs with a numeric score.
  const query = unitQuery(s.q);
  let total = 0,
    number = 0;
  for (const u of schools) {
    const found = u.units.filter(
      (p) => p.score != null && unitMatches(u, p, query),
    );
    if (found.length) total++;
    number += found.length;
  }
  if (!number) return "";
  return (
    '<button class="unit-link" data-act="majors">' +
    icon("book", 17) +
    "<span>" +
    t(
      count(total) + "개 대학의 학과별 편차치",
      count(total) + "校の学科別偏差値",
    ) +
    " <b>" +
    count(number) +
    t("건", "件") +
    "</b></span>" +
    icon("right", 16) +
    "</button>"
  );
}
function unitHint(u, items) {
  return (
    '<div class="unit-hint">' +
    items
      .slice(0, 2)
      .map(
        (p) =>
          "<button" +
          unitButton(u, p) +
          ">" +
          unitName(p) +
          " <b>" +
          num(p.score) +
          "</b></button>",
      )
      .join("") +
    (items.length > 2
      ? '<button data-open="' +
        u.id +
        '" data-unit="">+' +
        (items.length - 2) +
        "</button>"
      : "") +
    "</div>"
  );
}
// Use the same university-scoped grouping as the linked record page.
function unitRecordLinks(u, p, data) {
  if (!data) return "";
  const L = accountText;
  const key = unitRecordKey(p);
  const first = (series) => firstProgramRows(u, data[series], series)?.get(key);
  const past = first("results") >= 0 ? "results" : "special";
  const links = [
    [
      past,
      L("2026 입시결과", "2026 入試結果", "2026 results", "2026 录取结果"),
    ],
    [
      "methods",
      L(
        "2027 전형별 예측",
        "2027 方式別予想",
        "2027 forecasts",
        "2027 招生预测",
      ),
    ],
  ]
    .map(([series, text]) => {
      const index = first(series);
      return index >= 0
        ? `<a ${recordLink(u, series, index)}>${text}${icon("right", 12)}</a>`
        : "";
    })
    .join("");
  return links ? `<div class="unit-records">${links}</div>` : "";
}
function unitList(u, q = "") {
  const data = cachedEntries(u);
  const query = unitQuery(q),
    selected = u.units.find((p) => String(p.index) === s.unit);
  const filtered = u.units.filter((p) => unitMatches(u, p, query));
  const summary = q.trim()
    ? `<p class="unit-match-count" role="status">${accountText("검색 결과", "検索結果", "Matches", "搜索结果")} <b>${filtered.length}</b> / ${u.units.length}</p>`
    : "";
  if (!filtered.length)
    return (
      summary +
      '<p class="note">' +
      t("일치하는 학과가 없어요.", "該当する学科がありません。") +
      "</p>"
    );
  if (filtered.includes(selected)) {
    filtered.splice(filtered.indexOf(selected), 1);
    filtered.unshift(selected);
  }
  return (
    summary +
    filtered
      .map(
        (p) =>
          '<div class="unit-item' +
          (p === selected ? " selected" : "") +
          '"><div><small>' +
          unitFaculty(p) +
          "</small><strong>" +
          unitName(p) +
          "</strong><small>" +
          unitOriginal(p) +
          "</small>" +
          unitRecordLinks(u, p, data) +
          '</div><div class="m-score"><b>' +
          num(p.score) +
          "</b>" +
          unitSource(u, p) +
          "</div>" +
          majorFavorite(u, p) +
          "</div>",
      )
      .join("")
  );
}
function unitPanel(u) {
  const current = () => s.id === u.id && s.panel === "major" && $("#unit-list");
  if (!cachedEntries(u))
    requestEntries(u)
      .then(() => {
        if (current()) {
          updateUniversityCount(cachedEntries(u));
          $("#unit-list").innerHTML = unitList(u, s.q);
        }
      })
      .catch(() => {
        if (!current()) return;
        const retry = accountText(
          "전형별 자료 다시 불러오기",
          "入試データを再取得",
          "Retry admission links",
          "重新加载录取资料",
        );
        $("#unit-list").insertAdjacentHTML(
          "beforebegin",
          `<button class="ad-active-score" data-act="reload-methods">${icon("reset", 14)}${retry}</button>`,
        );
      });
  const title = t("학과·학부 검색", "学科・学部を検索");
  return (
    '<div class="unit-tools"><label>' +
    icon("search", 17) +
    '<input type="search" autocomplete="off" value="' +
    h(s.q) +
    '" id="unit-query" aria-label="' +
    title +
    '" placeholder="' +
    title +
    '"></label><span>' +
    u.units.length +
    t("개 모집단위", "募集単位") +
    "</span></div>" +
    '<p class="unit-note">' +
    t(
      "2027학년도 학부·학과별 예상 편차치 · BF는 기준선 미산정",
      "2027年度 学部学科ランク · BFはボーダー未設定",
    ) +
    '</p><div id="unit-list">' +
    unitList(u, s.q) +
    "</div>"
  );
}
