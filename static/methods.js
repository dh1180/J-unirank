"use strict";

// Only national search needs complete datasets. A standalone unit page uses one school.
let admissionInfo = {};
const admissionData = window.admissionData || {};
const admissionRequests = new Map(),
  admissionIndex = new Map();
const admissionPhases = {
  suisen: ["학교추천형", "学校推薦型", "Recommendation", "学校推荐型"],
  sougou: ["종합형", "総合型", "Holistic", "综合型"],
  front: ["전기", "前期", "Early", "前期"],
  mid: ["중기", "中期", "Middle", "中期"],
  late: ["후기", "後期", "Late", "后期"],
  other: ["별도 일정", "別日程", "Other", "其他日程"],
  general: ["일반", "一般", "General", "一般"],
  general2: ["일반 2기", "一般２", "General II", "一般二期"],
  common: ["공통테스트", "共通テスト", "Common Test", "共通考试"],
  common2: ["공통 2기", "共通テ２", "Common II", "共通二期"],
  combined: ["공통 병용", "共テ併用", "Combined", "共通併用"],
};
function admissionEdition() {
  const past = s.view === "past",
    key = past ? "pastResults" : "methods";
  const apps = past
    ? [admissionData.results, admissionData.special]
    : [admissionData.methods];
  const available = apps.every(Boolean);
  const schools = available
    ? new Set(apps.flatMap((a) => Object.keys(a.schools))).size
    : admissionInfo[key + "Schools"];
  const n = available
    ? apps.reduce(
        (sum, a) =>
          sum +
          Object.values(a.schools).reduce((n, table) => n + table[1].length, 0),
        0,
      )
    : admissionInfo[key];
  return `<strong>${past ? 2026 : 2027}${accountText("학년도", "年度", "", "年")}</strong><span>${accountText("전국 ", "", "", "全国 ")}${schools ? count(schools) : "–"}${accountText("개 대학", "校", " schools", "所大学")}</span><span>${accountText("입결 ", "", "", "")}${n ? count(n) : "–"}${accountText("건", "件", " records", "条")}</span>`;
}
function methodPhase(row, past) {
  const value = row[2];
  if (value === "suisen" || value === "sougou") return value;
  if (value)
    return (
      {
        前: "front",
        前期: "front",
        後: "late",
        後期: "late",
        中: "mid",
        中期: "mid",
        別: "other",
        別日程: "other",
        一般: "general",
        一般２: "general2",
        共通テ: "common",
        共通テ２: "common2",
      }[value] || "other"
    );
  return past || !row[6]
    ? "general"
    : row[4] != null ||
        row[3] != null ||
        /併(?!願)|共(?:通テスト|テ)(?:個別|\+専門|2専|[23]実)/.test(row[1])
      ? "combined"
      : "common";
}
function schoolRows(u, table, labels, past) {
  const [file, records] = table,
    facs = new Map(u.faculties);
  return records.map((row, index) => {
    const phase = methodPhase(row, past);
    const unit = !past && Number.isInteger(row[8]) ? u.units[row[8]] : null;
    const faculty = facs.get(row[0]) || labels?.[row[0]] || row[0],
      major = row[past ? 8 : 9] || "",
      track = row[past ? 9 : 10] || "";
    const search = clean(
      [
        row[0],
        row[1],
        row[2],
        faculty,
        major,
        track,
        ...admissionPhases[phase],
        phase.startsWith("common") || phase === "combined" || (!past && row[6])
          ? "공통테스트 共テ 共通テスト"
          : "",
        !past && row[4] === "BF" ? "BF" : "",
      ].join("|"),
    );
    const series = !past
      ? "methods"
      : phase === "suisen" || phase === "sougou"
        ? "special"
        : "results";
    return {
      u,
      row,
      file,
      phase,
      unit,
      faculty,
      major,
      track,
      search,
      series,
      index,
    };
  });
}
function unitRecordHref(record) {
  return pageHref("unit", { record });
}
function recordLink(u, series, index) {
  const record = u.id + "-" + series + "-" + index;
  return `href="${h(unitRecordHref(record))}" data-record="${record}"`;
}
// Keys are scoped to a university. Do not infer a method from Korean labels, scores,
// other rounds, or a matching department alone. Duplicate keys stay unmatched.
const projectionIndexes = new WeakMap();
function addUnique(index, key, value) {
  index.set(key, index.has(key) ? null : value);
}
function projectionKey(row, phase) {
  return JSON.stringify([row[0], row[1], phase]);
}
function programKey(row, series) {
  // Strip the track only if there is one unambiguous program / track pair.
  return JSON.stringify([
    row[0],
    series === "special" && row[1].split(" / ").length === 2
      ? row[1].split(" / ")[0]
      : row[1],
  ]);
}
function projectionFor(item) {
  const { u, series, row, phase } = item;
  if (u.history) return {};
  const table =
    admissionData.methods?.schools[u.id] || cachedEntries(u)?.methods?.table;
  const identity = table || u;
  if (!projectionIndexes.has(identity)) {
    const methods = new Map(),
      programs = new Map();
    for (const unit of u.units)
      addUnique(programs, JSON.stringify([unit.facultyJa, unit.majorJa]), unit);
    table?.[1].forEach((m, index) => {
      addUnique(methods, projectionKey(m, methodPhase(m, false)), {
        row: m,
        file: table[0],
        index,
      });
    });
    projectionIndexes.set(identity, { methods, programs });
  }
  const { methods, programs } = projectionIndexes.get(identity);
  const method =
    series === "results" && phase !== "other"
      ? methods.get(projectionKey(row, phase))
      : null;
  const mapped = method?.row[8];
  const unit =
    item.unit ||
    (Number.isInteger(mapped) && u.units[mapped]) ||
    programs.get(programKey(row, series));
  return { unit, method };
}
// Group records for navigation only. A 2027 source index identifies a
// department even if the published label includes a track, or the department
// is null (faculty-only intake). It must never broaden the score join above.
function unitRecordKey(unit) {
  return JSON.stringify([unit.facultyJa, unit.majorJa || ""]);
}
function recordGroup(item) {
  const { unit } = projectionFor(item);
  return unit ? unitRecordKey(unit) : programKey(item.row, item.series);
}
const recordLinksByTable = new WeakMap();
function firstProgramRows(u, data, series) {
  if (!data) return;
  if (!recordLinksByTable.has(data.table)) {
    const first = new Map();
    for (const item of schoolRows(
      u,
      data.table,
      data.faculties,
      series !== "methods",
    )) {
      const group = recordGroup(item);
      if (!first.has(group)) first.set(group, item.index);
    }
    recordLinksByTable.set(data.table, first);
  }
  return recordLinksByTable.get(data.table);
}
// The second score field is the scale, not a student's result.
function hasAdmissionScore(item) {
  const row = item.row;
  if (item.series === "methods")
    return Number.isFinite(row[4]) || Number.isFinite(row[6]?.[2]);
  if ([0, 2, 3].some((i) => Number.isFinite(row[7]?.[i]))) return true;
  const { unit, method } = projectionFor(item);
  return Number.isFinite(unit?.score) || Number.isFinite(method?.row[4]);
}
function linkedScores(item, { unit, method }) {
  const tx = accountText;
  const scores = [],
    unscored = [];
  // Keep BF links accessible under admission details, outside published scores.
  function add(attrs, label, score) {
    const numeric = Number.isFinite(score);
    const dest = numeric || item.series === "methods" ? scores : unscored;
    dest.push(`<a ${attrs}>${label} <b>${numeric ? num(score) : "BF"}</b></a>`);
  }
  if (unit)
    add(
      `href="${h(schoolHref(item.u, "major", { unit: String(unit.index) }))}" ${unitButton(item.u, unit)}`,
      tx("학과별", "学科別", "Program", "按专业"),
      unit.score,
    );
  if (method?.row[4] != null)
    add(
      recordLink(item.u, "methods", method.index),
      tx("전형별", "方式別", "Method", "按方式"),
      method.row[4],
    );
  const title = `<time>2027</time> ${tx(
    "예상 편차치",
    "予想偏差値",
    "Forecast",
    "预测偏差值",
  )}`;
  return {
    scores: scores.length
      ? `<div class="ad-projection"><span>${title}</span>${scores.join("")}</div>`
      : "",
    unscored: unscored.length
      ? `<p class="ad-projection"><span>${title}</span>${unscored.join("")}</p>`
      : "",
  };
}
function buildAdmissionIndex(key) {
  if (admissionIndex.has(key)) return admissionIndex.get(key);
  const source = admissionData[key].schools,
    past = key !== "methods",
    index = [];
  const historical = Object.values(admissionData[key].archive || {}).map(
    (school) => ({
      ...school,
      history: true,
      units: [],
      faculties: [],
      groups: [],
      _name: clean(
        [
          school.ko,
          school.ko.replace(/대학$/, "대"),
          school.ja,
          school.pref,
          prefKo[prefJa.indexOf(school.pref)],
        ].join("|"),
      ),
    }),
  );
  for (const u of [...db, ...historical]) {
    if (!source[u.id]) continue;
    const rows = schoolRows(
      u,
      source[u.id],
      admissionData[key].faculties,
      past,
    );
    index.push({ u, rows });
  }
  admissionIndex.set(key, index);
  return index;
}
// Results for each school stay together. No join by a fuzzy major name or by score.
function admissionGroups(key) {
  if (key !== "results") return buildAdmissionIndex(key);
  if (!admissionIndex.has("allPast")) {
    const merged = new Map();
    for (const series of ["results", "special"]) {
      for (const { u, rows } of buildAdmissionIndex(series)) {
        if (!merged.has(u.id)) merged.set(u.id, { u, rows: [] });
        merged.get(u.id).rows.push(...rows);
      }
    }
    const order = new Map(db.map((u, i) => [u.id, i]));
    admissionIndex.set(
      "allPast",
      [...merged.values()].sort(
        (a, b) =>
          (order.get(a.u.id) ?? Infinity) - (order.get(b.u.id) ?? Infinity),
      ),
    );
  }
  return admissionIndex.get("allPast");
}
// National search starts with numeric forecasts. A profile lists every method,
// including BF, so a school with only BF entries still has a usable tab.
function onlyNumericMethods() {
  if (s.band) return s.band !== "bf";
  return isUniversity() ? s.metrics === "scored" : s.metrics !== "all";
}
function admissionWordMatches(item, word) {
  const synonym = related.get(word);
  if (synonym) {
    // A faculty may contain unrelated programs (e.g. medicine and nursing).
    // Compare aliases against the program, excluding recommendation tracks.
    const unit = item.unit || projectionFor(item).unit;
    if (unit) return subjectMatches(unit, word);
    const [faculty, label] = item.row;
    const program = item.series === "special" ? label.split(" / ")[0] : label;
    return (
      synonym.test(program || faculty) ||
      related.get(clean(item.major)) === synonym
    );
  }
  return (
    item.search.includes(word) || (item.unit && subjectMatches(item.unit, word))
  );
}
function matchingAdmissions(key, groups = admissionGroups(key)) {
  const past = key === "results",
    query = unitQuery(s.q),
    out = [];
  const scoreProfile = forecastScores.get(s);
  for (const { u, rows } of groups) {
    if (
      (s.pref && u.pref !== s.pref) ||
      (s.type && s.type !== u.type) ||
      (s.group && !u.groups.some((g) => g.id === s.group))
    )
      continue;
    const terms = query
      .map((words) => words.filter((word) => !schoolMatches(u, word)))
      .filter((words) => !words.some((word) => schoolTerms.has(word)));
    if (!terms.length) continue;
    const whole = terms.some((words) => !words.length);
    for (const x of rows) {
      const r = x.row;
      const special = x.phase === "suisen" || x.phase === "sougou";
      if (s.phase === "ippan" ? special : s.phase && x.phase !== s.phase)
        continue;
      if (past) {
        if (s.metrics === "admitted" && r[5] == null) continue;
        if (
          (s.threshold === "scores" && !hasAdmissionScore(x)) ||
          (s.threshold === "program" &&
            !Number.isFinite(projectionFor(x).unit?.score)) ||
          (s.threshold === "method" &&
            !Number.isFinite(projectionFor(x).method?.row[4])) ||
          (s.threshold === "quota" && (!special || r[10] == null)) ||
          (s.threshold === "minimum" && r[7]?.[0] == null) ||
          (s.threshold === "average" && r[7]?.[2] == null) ||
          (s.threshold === "maximum" && r[7]?.[3] == null) ||
          (s.threshold === "ratio" && r[6] == null) ||
          (s.threshold === "examined" && r[4] == null)
        )
          continue;
      } else {
        const score = r[4],
          pct = r[6]?.[2];
        if (!forecastMatches(scoreProfile, score, pct)) continue;
        if (s.threshold && (pct == null || pct < Number(s.threshold))) continue;
        if (
          s.band === "bf"
            ? score !== "BF"
            : s.band
              ? typeof score !== "number" || !scoreMatches(score)
              : onlyNumericMethods() && typeof score !== "number" && pct == null
        )
          continue;
      }
      if (
        !whole &&
        !terms.some((words) =>
          words.every((word) => admissionWordMatches(x, word)),
        )
      )
        continue;
      out.push(x);
    }
  }
  const col = {
    high: 4,
    low: 4,
    pct: 6,
    ratio: 6,
    least: 6,
    applied: 3,
    admitted: 5,
  }[s.sort];
  if (s.sort === "name") {
    const collator = new Intl.Collator(lang);
    out.sort((a, b) => collator.compare(sortName(a.u), sortName(b.u)));
  } else if (typeof col === "number") {
    const value = (x) => (s.sort === "pct" ? x.row[col]?.[2] : x.row[col]);
    out.sort((a, b) => {
      const x = value(a),
        y = value(b);
      if (typeof x !== "number" || typeof y !== "number")
        return Number(typeof x !== "number") - Number(typeof y !== "number");
      return (["low", "least"].includes(s.sort) ? 1 : -1) * (x - y);
    });
  }
  return out;
}
function admissionFilters(past, phases) {
  const tx = accountText;
  const options = Object.entries(admissionPhases)
    .filter(([key]) =>
      past
        ? key !== "combined"
        : !key.endsWith("2") && !["suisen", "sougou"].includes(key),
    )
    .map(([key, val]) => [key, tx(...val)]);
  if (past)
    options.unshift([
      "ippan",
      tx("일반선발 전체", "一般選抜すべて", "General selection", "普通选拔"),
    ]);
  const phase = select(
    "phase",
    tx("전체 전형", "全方式", "All methods", "全部方式"),
    phases ? options.filter(([k]) => phases.has(k)) : options,
  );
  const sector = select(
    "type",
    tx("전체 대학", "全大学", "All schools", "全部大学"),
    types.map((v) => [v, type(v)]),
  );
  const region = select(
    "pref",
    t("전국", "全国"),
    prefJa.map((p) => [p, pref(p)]),
  );
  const order = select(
    "sort",
    phases
      ? tx("기본 순서", "掲載順", "Default order", "默认排序")
      : tx("대학 순위순", "大学順位順", "By rank", "按大学排名"),
    [
      ...(past
        ? [
            [
              "ratio",
              tx(
                "경쟁률 높은순",
                "倍率の高い順",
                "Most competitive",
                "竞争比降序",
              ),
            ],
            [
              "least",
              tx(
                "경쟁률 낮은순",
                "倍率の低い順",
                "Least competitive",
                "竞争比升序",
              ),
            ],
            [
              "applied",
              tx(
                "지원자 많은순",
                "志願者数順",
                "Most applicants",
                "报名人数降序",
              ),
            ],
            [
              "admitted",
              tx(
                "합격자 많은순",
                "合格者数順",
                "Most admitted",
                "录取人数降序",
              ),
            ],
          ]
        : [
            ["high", t("편차치 높은순", "偏差値の高い順")],
            ["low", t("편차치 낮은순", "偏差値の低い順")],
            [
              "pct",
              tx("득점률 높은순", "得点率の高い順", "Highest %", "得分率降序"),
            ],
          ]),
      ...(phases ? [] : [["name", t("대학명순", "大学名順")]]),
    ],
  );
  const threshold = past
    ? select(
        "threshold",
        tx("전체 지표", "全指標", "All metrics", "全部指标"),
        [
          [
            "scores",
            tx(
              "점수 있는 전형만",
              "得点・偏差値あり",
              "With scores only",
              "仅有分数",
            ),
          ],
          [
            "program",
            tx(
              "2027 학과별 편차치",
              "2027 学科別偏差値",
              "2027 program score",
              "2027 专业偏差值",
            ),
          ],
          [
            "method",
            tx(
              "2027 전형별 편차치",
              "2027 方式別偏差値",
              "2027 method score",
              "2027 方式偏差值",
            ),
          ],
          [
            "quota",
            tx("모집인원 공개", "募集人員あり", "With capacity", "有招生人数"),
          ],
          ["average", tx("평균점 공개", "平均点あり", "With mean", "有平均分")],
          [
            "maximum",
            tx("최고점 공개", "最高点あり", "With maximum", "有最高分"),
          ],
          [
            "minimum",
            tx("최저점 공개", "最低点あり", "With minimum", "有最低分"),
          ],
          ["ratio", tx("경쟁률 공개", "倍率あり", "With ratio", "有竞争比")],
          [
            "examined",
            tx("응시자 공개", "受験者数あり", "With examinees", "有应考人数"),
          ],
        ],
      )
    : select(
        "threshold",
        tx(
          "공통테스트 득점률",
          "共通テスト得点率",
          "Common Test %",
          "共通考试得分率",
        ),
        [0, 50, 60, 70, 80, 90].map((n) => [
          String(n),
          n
            ? n + tx("% 이상", "%以上", "% or higher", "%以上")
            : tx("득점률 공개", "得点率あり", "With score", "已公开"),
        ]),
      );
  if (phases)
    return `<div class="uni-filters">${phase}${past ? "" : deviationBand()}${threshold}${order}</div>`;
  const more = !!(s.group || s.threshold || s.band || s.pref || s.sort);
  return `<div class="controls method-filters"><div class="dropdowns">${sector}${phase}<button data-act="method-filters" aria-expanded="${more || showMoreMethods}" aria-controls="more-filters">${icon("sort", 16)}${tx("상세 필터", "絞り込み", "Filters", "筛选")}${icon("down", 14)}</button></div>
 <div class="dropdowns" id="more-filters" ${more || showMoreMethods ? "" : "hidden"}>${region}${groupSelect()}${past ? "" : deviationBand()}${threshold}${order}</div><div class="ad-applied"></div></div>`;
}
// Preserve the meaning of the result count even when advanced filters are closed.
function syncAdmissionFilters() {
  const applied = $(".ad-applied");
  if (!applied) return;
  const remove = accountText(
    "필터 해제",
    "絞り込みを解除",
    "Remove filter",
    "取消筛选",
  );
  applied.innerHTML = Array.from(
    document.querySelectorAll("#more-filters [data-filter]"),
  )
    .filter((field) => field.value)
    .map((field) => {
      const label = h(field.selectedOptions[0].textContent);
      return `<button data-clear-ad-filter="${field.dataset.filter}" aria-label="${label} · ${remove}">${label}${icon("close", 13)}</button>`;
    })
    .join("");
}
let showMoreMethods = false;
document.addEventListener("click", (ev) => {
  const clear = ev.target.closest("[data-clear-ad-filter]");
  if (clear) {
    const field = $(
      `#more-filters [data-filter="${clear.dataset.clearAdFilter}"]`,
    );
    field.value = "";
    field.dispatchEvent(new Event("change", { bubbles: true }));
    $("[data-act=method-filters]").focus({ preventScroll: true });
    return;
  }
  const archive = ev.target.closest("[data-act=archive-details]");
  if (archive)
    archive.closest("tr").querySelector(".ad-info").toggleAttribute("open");
  const el = ev.target.closest("[data-act='method-filters']");
  if (el) {
    showMoreMethods = !$("#more-filters").toggleAttribute("hidden");
    el.setAttribute("aria-expanded", String(showMoreMethods));
  }
  if (
    ev.target.closest(
      "[data-act='reset'], [data-nav], [data-view], [data-mode]",
    )
  )
    showMoreMethods = false;
});
document.addEventListener("change", (e) => {
  if (!e.target.matches("[data-published]")) return;
  s.metrics = e.target.checked ? "admitted" : "";
  s.page = 1;
  results();
  update();
});
function specialSelection() {
  return s.phase === "suisen" || s.phase === "sougou";
}
function admissionHeading(past) {
  const tx = accountText;
  return [
    t("대학", "大学"),
    tx("모집 구분", "募集区分", "Type", "类别"),
    tx("모집단위 · 전형", "学科・方式", "Program · method", "专业 · 招生方式"),
    past
      ? tx("지원자", "志願者", "Applicants", "报名人数")
      : tx("개별 교과", "個別教科", "Subjects", "单独考试"),
    ...(past ? [tx("합격자", "合格者", "Admitted", "录取人数")] : []),
    past
      ? specialSelection()
        ? tx("모집인원", "募集人員", "Capacity", "招生人数")
        : tx("경쟁률", "倍率", "Ratio", "竞争比")
      : tx("공통 기준점", "共テ得点", "Test score", "共通分数"),
    past
      ? tx("공개 입결 지표", "入試結果", "Published results", "录取指标")
      : tx("예상 입결 지표", "予想ボーダー", "Forecasts", "预测指标"),
  ];
}
function scoreBasis(basis) {
  const L = accountText;
  return {
    raw: L("원점수", "素点", "Raw", "原始分"),
    standardized: L("표준화 점수", "標準化得点", "Standardized", "标准分"),
    converted: L("환산 점수", "換算得点", "Adjusted", "换算分"),
  }[basis] || "";
}

function publishedScores(row, year, selected) {
  const tx = accountText;
  const [low, scale, mean, high] = row[7];
  const metrics = [
    [tx("최저점", "合格最低点", "Minimum", "最低分"), low],
    [tx("평균점", "合格平均点", "Mean", "平均分"), mean],
    [tx("최고점", "合格最高点", "Maximum", "最高分"), high],
  ].filter(([, score]) => Number.isFinite(score));
  if (!metrics.length) return "";
  const value = (score) =>
    `<b>${score}${scale == null ? "" : `<small> / ${scale}</small>`}</b>`;
  const [[label, score], ...more] = metrics;
  const basis = scoreBasis(row[10]?.basis);
  const headline = `<span><time>${year}</time> ${label}</span><span class="ad-score-value">${basis ? `<small>${basis}</small>` : ""}${value(score)}</span>`;
  if (!more.length) return `<div class="ad-score-line">${headline}</div>`;
  const hint = tx("점수 더 보기", "得点の詳細", "More scores", "更多分数");
  const extra = more.map(([name, points]) =>
    `<div><span>${name}</span>${value(points)}</div>`,
  ).join("");
  return `<details class="ad-more-scores"${selected ? " open" : ""}><summary class="ad-score-line" title="${hint}">${headline}<span class="ad-score-arrow">${icon("down", 14)}<span>${hint}</span></span></summary><section>${extra}</section></details>`;
}

function admissionRow(item, past, headers, selected = false) {
  const { row: r, u, file, phase, faculty, major, track } = item;
  const projection = projectionFor(item);
  const { unit, method } = projection;
  const linked = linkedScores(item, projection);
  const tx = accountText;
  const value = (n) => (n == null ? "–" : count(n));
  const metric = (k, v) => `<div><span>${k}</span><b>${v}</b></div>`;
  const segment = tx(...admissionPhases[phase]);
  const special = phase === "suisen" || phase === "sougou",
    holistic = phase === "sougou";
  const original = [r[0], r[1], special ? admissionPhases[phase][1] : r[2]]
    .filter(Boolean)
    .join(" · ");
  const primary =
    lang === "ko" ? major || (!r[0] && track) || r[1] || faculty : r[1] || r[0];
  const extra =
    lang === "ko"
      ? [
          faculty === primary ? "" : faculty,
          (track !== primary && track) ||
            (special && major && r[1].includes(" / ")
              ? r[1].split(" / ").at(-1)
              : faculty === primary && r[0]
                ? r[0]
                : segment),
        ]
      : [r[0] === primary ? "" : r[0], segment];
  const year = past ? 2026 : 2027;
  const source = "https://www.keinet.ne.jp/exam/";
  let a, b, stats, detail, refs, admitted;
  let quotaNote = "";
  if (past) {
    a = value(r[3]);
    admitted = value(r[5]);
    stats = linked.scores;
    detail = linked.unscored;
  }
  if (special) {
    const quota =
      r[10] === "若干"
        ? tx("약간 명", "若干", "A few", "若干")
        : typeof r[10] === "string"
          ? h(r[10])
          : value(r[10]);
    b = specialSelection() ? quota : "–";
    const stage = holistic
      ? file.startsWith("private/")
        ? tx("최종 ", "最終", "Final ", "最终")
        : tx("2차 ", "二次", "Round 2 ", "第二轮")
      : "";
    if (holistic && r[5] != null)
      admitted = `<small>${stage.trim()}</small> ${admitted}`;
    if (!specialSelection() && r[10] != null)
      quotaNote = `<small class="quota-only">${tx("모집인원", "募集人員", "Capacity", "招生人数")} ${quota}</small>`;
    if (r[4] != null)
      detail += metric(
        stage + tx("응시자", "受験者", "Examinees", "应考人数"),
        value(r[4]),
      );
    if (holistic) {
      const labels = [
        tx("사전 등록", "エントリー", "Entries", "登记"),
        tx("1차 지원", "一次志願", "Round 1 applicants", "初试报名"),
        tx("1차 응시", "一次受験", "Round 1 examinees", "初试应考"),
        tx("1차 합격", "一次合格", "Passed round 1", "通过初试"),
      ];
      if (file.startsWith("private/") && r[3] != null)
        detail += metric(
          tx("최종 지원", "最終志願", "Final applicants", "最终报名"),
          value(r[3]),
        );
      detail += r[11]
        .map((n, i) => (n == null ? "" : metric(labels[i], value(n))))
        .join("");
    }
    if (
      r[10] != null &&
      r.slice(3, 6).every((n) => n == null) &&
      !(r[11] || []).some((n) => n != null)
    ) {
      detail += `<p>${tx("모집인원만 공개", "募集人員のみ", "Capacity only", "仅公布招生人数")}</p>`;
    }
    refs = link(
      `${source}past/result/${phase}/${file}.html`,
      tx("입시결과", "入試結果", "Results", "录取结果"),
    );
  } else if (past) {
    b =
      r[6] == null
        ? "–"
        : r[6].toFixed(1) +
          "<small>" +
          tx(" : 1", "倍", " : 1", "倍") +
          "</small>";
    if (r[4] != null)
      detail += metric(
        tx("응시자", "受験者", "Examinees", "应考人数"),
        value(r[4]),
      );
    if (r[7]) stats += publishedScores(r, year, selected);
    refs =
      link(
        `${source}past/result/ippan/${file}.html`,
        tx("입시결과", "入試結果", "Results", "录取结果"),
      ) +
      (r[7]
        ? link(
            r[10]?.url || `${source}past/score/2026/${file}.html`,
            tx("합격자 점수", "合格者得点", "Scores", "录取分数"),
          )
        : "");
  } else {
    const common = r[6],
      bf = r[4] === "BF";
    a = r[3] == null ? "–" : r[3] + tx("개", "教科", "", "科");
    b = common ? `${common[0]}<small> / ${common[1]}</small>` : "–";
    stats =
      (r[4] != null
        ? metric(
            tx(
              "전형별 편차치",
              "方式別偏差値",
              "Method score",
              "招生方式偏差值",
            ),
            bf ? "BF" : num(r[4]),
          )
        : "") +
      (common
        ? metric(tx("득점률", "得点率", "Test %", "得分率"), common[2] + "%")
        : "");
    detail =
      (r[5]
        ? metric(
            tx("공통테스트 유형", "共テ型", "Test type", "共通类型"),
            h(r[5]),
          )
        : "") +
      (bf
        ? `<p>${tx("BF는 합격선 산출에 필요한 자료가 부족한 경우예요.", "BFはボーダー偏差値の設定が困難な方式です。", "BF means insufficient data to set a deviation threshold.", "BF 表示无法确定偏差值分界线。")}</p>`
        : "");
    refs = link(
      `${source}ranking/2027/${file}#page=${r[7]}`,
      t("원문 " + r[7] + "쪽", "出典 " + r[7] + "頁"),
    );
  }
  const panel = past ? "past" : "methods";
  const identity = universityMark(u) + "<strong>" + name(u) + "</strong>";
  const campus = u.history
    ? `<button data-act="archive-details">${identity}</button>`
    : `<a href="${h(schoolHref(u, panel))}" data-open="${u.id}" data-admission-panel="${panel}">${identity}</a>`;
  const program = `<a class="major-link" ${recordLink(u, item.series, item.index)}${selected ? ' aria-current="page"' : ""}>${h(primary)}</a>`;
  if (unit)
    refs += link(
      u.source.split("#")[0] + "#page=" + unit.page,
      tx(
        "2027 학과별 편차치",
        "2027 学科別偏差値",
        "2027 program score",
        "2027 专业偏差值",
      ),
    );
  if (method) {
    refs += link(
      `${source}ranking/2027/${method.file}#page=${method.row[7]}`,
      tx("2027 전형 예측", "2027 方式別予想", "2027 forecast", "2027 招生预测"),
    );
  }
  const info = `<details class="ad-info"${selected ? " open" : ""}><summary>${tx("전형 상세", "方式の詳細", "Admission details", "招生详情")}${icon("down", 13)}</summary>
  <section>${detail}<p lang="ja">${h(original)}</p><div class="ad-sources">${refs}</div>${u.history ? "" : actions(u, unit)}</section></details>`;
  const single = (index, content) =>
    `<td class="ad-single" data-caption="${headers[index]}">${content}</td>`;
  return `<tr class="admission-row">
  <td class="ad-campus">${campus}</td>
  <td class="ad-phase"><span data-phase="${phase}">${segment}</span><small>${year}${tx("학년도", "年度", "", "年")}</small></td>
  <td class="ad-major">${program}<small>${h(extra.filter(Boolean).join(" · "))}</small>${past ? quotaNote + info : linked.scores}</td>
  ${single(3, a)}${past ? single(4, admitted) : ""}${single(past ? 5 : 4, b)}
  <td class="ad-metrics">${past ? stats || `<span class="ad-no-score">${tx("점수 정보 없음", "得点情報なし", "No scores available", "暂无分数")}</span>` : stats + info}</td>
 </tr>`;
}
function admissionTable(caption, rows, past, headers, selected) {
  return `<div class="ad-table${past ? " ad-past" : ""}"><table aria-label="${caption}"><thead><tr>${headers.map((label) => `<th scope="col">${label}</th>`).join("")}</tr></thead><tbody>${rows.map((x) => admissionRow(x, past, headers, selected === x)).join("")}</tbody></table></div>`;
}
function admissionList(key, container, groups) {
  const past = key === "results",
    tx = accountText;
  const bandSelect = $(
    ".uni-filters [data-filter=band], .method-filters [data-filter=band]",
  );
  if (bandSelect) bandSelect.value = s.band || "";
  syncAdmissionFilters();
  const rows = matchingAdmissions(key, groups),
    n = rows.length;
  s.page = Math.min(s.page, Math.max(1, Math.ceil(n / 20)));
  const headers = admissionHeading(past);
  const caption = past
    ? tx("입시결과", "入試結果", "Results", "录取结果")
    : tx("예상 입결", "入試予想", "Forecasts", "录取预测");
  const metrics = past
    ? `<label class="ad-metrics-toggle"><input type="checkbox" data-published ${s.metrics === "admitted" ? "checked" : ""}>${tx("합격자 수 공개 전형만 보기", "合格者数のある方式のみ", "With admitted counts", "仅显示录取人数已公布的方式")}</label>`
    : `<label class="ad-metrics-toggle"><input type="checkbox" data-metrics ${onlyNumericMethods() ? "checked" : ""}>${tx("입결 지표 있는 결과만 보기", "数値のある結果のみ", "With scores only", "仅有分数")}</label>`;
  const note = past
    ? tx(
        "2026학년도 합격점은 대학별 배점과 환산 방식이 다릅니다. 2027 예상 편차치는 같은 모집단위 또는 전형으로 확인된 경우에만 표시합니다. 사립 종합형 지원자는 최종 지원 인원입니다. 경쟁률은 공표값을 쓰며, 미공개 수치는 –로 표시합니다.",
        "2026年度の配点・換算方法は大学により異なります。2027年予想偏差値は対応する学科・方式のみ掲載。私立総合型の志願者数は最終志願者数です。倍率は公表値、未掲載は –。",
        "2026 scoring scales and adjustments vary by university. 2027 forecasts are shown only for matching programs or methods. Private holistic admissions show final applicants. Ratios as published. Missing numbers appear as –.",
        "2026年各校计分标准与换算方式不同。仅显示匹配专业或方式的2027年预测偏差值。私立大学综合型显示最终报名人数。竞争比按原文列出，未公布的数值显示为 –。",
      )
    : tx(
        "2027학년도 가와이주쿠 예측치입니다. 편차치와 공통테스트 득점률은 합격 가능성 50% 기준이며 실제 합격자 최저점과 다릅니다.",
        "2027年度河合塾予想。偏差値と共通テスト得点率は合格可能性50％の目安です。",
        "2027 Kawaijuku forecasts at 50% acceptance probability. Actual minimum scores vary.",
        "2027年河合塾预测。偏差值及共通考试得分率为录取概率50%的参考值。",
      );
  container.innerHTML =
    forecastTag() +
    `<div class="resultbar ad-result"><div>${s.q ? `<b class="ad-query" title="${h(s.q)}">‘${h(s.q)}’</b>` : ""}<b>${caption}</b><strong>${count(n)}${tx("건", "件", "", "条")}</strong></div>${metrics}
 <button data-act="reset">${icon("reset", 15)}${t("초기화", "リセット")}</button></div>` +
    (n
      ? admissionTable(
          caption,
          rows.slice((s.page - 1) * 20, s.page * 20),
          past,
          headers,
        )
      : `<div class="empty">${icon("search", 28)}<h3>${tx("조건에 맞는 입결이 없어요", "該当する結果がありません", "No matching results", "未找到相关结果")}</h3><button data-act="reset">${t("초기화", "リセット")}</button></div>`) +
    pagination(n) +
    `<p class="ad-note">${note} ${link(past ? "https://www.keinet.ne.jp/exam/past/" : "https://www.keinet.ne.jp/exam/ranking/", "Kei-Net")}</p>`;
}
function loadAdmissionData(key) {
  if (admissionData[key]) return Promise.resolve(admissionData[key]);
  if (admissionRequests.has(key)) return admissionRequests.get(key);
  const request = fetch("api/" + key)
    .then((r) => {
      if (!r.ok) throw Error(r.status);
      return r.json();
    })
    .then((data) => (admissionData[key] = data))
    .finally(() => admissionRequests.delete(key));
  admissionRequests.set(key, request);
  return request;
}
let waitingForAdmissions,
  forecastsUnavailable = false;
function renderAdmissions(container) {
  const key = s.view === "past" ? "results" : "methods";
  const required = key === "methods" ? [key] : [key, "special"];
  if (key === "results" && !forecastsUnavailable) required.push("methods");
  if (required.every((k) => admissionData[k])) {
    const edition = $(".hero .edition");
    if (edition?.textContent.includes("–"))
      edition.innerHTML = admissionEdition();
    admissionList(key, container);
    if (key === "results" && !admissionData.methods) {
      const label = accountText(
        "2027 전형 예측 불러오기 재시도",
        "2027予想を再取得",
        "Retry 2027 forecasts",
        "重新加载2027年预测",
      );
      container.insertAdjacentHTML(
        "afterbegin",
        `<button class="ad-active-score" data-act="retry-projection">${icon("reset", 15)}${label}</button>`,
      );
    }
    return;
  }
  container.innerHTML = `<p class="loading" role="status">${accountText("입결 자료를 불러오는 중…", "入試データを取得中…", "Loading results…", "正在加载…")}</p>`;
  if (waitingForAdmissions === key) return;
  waitingForAdmissions = key;
  const current = () =>
    s.tab === "major" && s.view === (key === "results" ? "past" : "methods");
  Promise.all(
    required.map((dataset) => {
      const request = loadAdmissionData(dataset);
      // Forecasts supplement last year's results. Keep results usable on a transient failure.
      if (key === "results" && dataset === "methods")
        return request.catch(() => {
          forecastsUnavailable = true;
        });
      return request;
    }),
  )
    .then(() => {
      if (current()) results();
    })
    .catch((err) => {
      console.error(err);
      if (current())
        $("#results").innerHTML =
          `<div class="empty"><p>${accountText("입결 자료를 불러오지 못했어요.", "取得できませんでした。", "Unable to load results.", "获取数据失败。")}</p><button data-act="reload-methods">${accountText("다시 시도", "再試行", "Retry", "重试")}</button></div>`;
    })
    .finally(() => {
      if (waitingForAdmissions === key) waitingForAdmissions = null;
    });
}
// Per-view scores live only in memory. They never enter navigation state or account data.
const forecastScores = new WeakMap();
function forecastForm() {
  const tx = accountText,
    profile = forecastScores.get(s);
  return `<form id="method-score" autocomplete="off">
 <div class="forecast-intro"><h3>${tx("내 점수로 학과 찾기", "成績で学科を探す", "Find a program by score", "按成绩查找专业")}</h3>
 <p>${tx("2027학년도 예상 기준과 비교해요. 두 기준이 있는 전형은 두 점수를 모두 입력하세요.", "2027年度の予想と比較。両方の基準がある方式には両方入力してください。", "Compare 2027 forecasts. Enter both scores for methods with two requirements.", "对比2027年预测。若有两个指标，请输入两项。")}</p></div>
 <div class="forecast-fields"><label>${t("편차치", "偏差値")}<input name="deviation" type="number" inputmode="decimal" min="0" max="100" step="any" value="${profile?.deviation ?? ""}" placeholder="67.5"></label>
 <label>${tx("공통테스트 득점률 (%)", "共通テスト得点率 (%)", "Common Test (%)", "共通考试得分率 (%)")}<input name="common" type="number" inputmode="decimal" min="0" max="100" step="any" value="${profile?.common ?? ""}" placeholder="86"></label></div>
 <button type="submit">${tx("2027 예상치 비교", "2027 予想と比較", "Compare 2027", "对比2027预测")}${icon("arrow", 16)}</button>
 <div class="forecast-presets" role="group" aria-label="${tx("빠른 편차치 선택", "偏差値を選択", "Quick deviation score", "快速选择偏差值")}">
 ${[50, 55, 60, 65, 70].map((n) => `<button type="button" data-forecast="${n}">${num(n)}</button>`).join("")}
 <button type="button" data-nav="score">${tx("EJU로 찾기", "EJU 検索", "EJU", "EJU 查询")}${icon("right", 13)}</button></div></form>`;
}
function forecastMatches(profile, score, rate) {
  if (!profile) return true;
  const scored = typeof score === "number";
  return (
    (scored || rate != null) &&
    (!scored || (profile.deviation != null && profile.deviation >= score)) &&
    (rate == null || (profile.common != null && profile.common >= rate))
  );
}
function forecastTag() {
  const profile = forecastScores.get(s);
  if (!profile) return "";
  const detail = [
    profile.deviation != null
      ? t("편차치", "偏差値") + " " + profile.deviation
      : "",
    profile.common != null
      ? accountText("득점률", "得点率", "Test %", "得分率") +
        " " +
        profile.common +
        "%"
      : "",
  ]
    .filter(Boolean)
    .join(" · ");
  return `<button class="ad-active-score" data-act="clear-method-score">${h(detail)} ${icon("close", 14)}</button>`;
}
document.addEventListener("submit", (e) => {
  if (e.target.id !== "method-score") return;
  e.preventDefault();
  const form = e.target.elements;
  const input = (field) => (field.value === "" ? null : field.valueAsNumber);
  const profile = {
    deviation: input(form.deviation),
    common: input(form.common),
  };
  if (profile.deviation == null && profile.common == null) {
    toast(
      accountText(
        "점수를 하나 이상 입력하세요.",
        "いずれかの得点を入力してください。",
        "Enter at least one score.",
        "请输入至少一项成绩。",
      ),
    );
    form.deviation.focus();
    return;
  }
  if (s.view === "past") {
    go("major", s.q, true, { view: "methods" });
    const form = $("#method-score");
    form.elements.deviation.value = profile.deviation ?? "";
    form.elements.common.value = profile.common ?? "";
  }
  forecastScores.set(s, profile);
  s.page = 1;
  results();
  update();
});
document.addEventListener("click", (e) => {
  if (e.target.closest("[data-act='retry-projection']")) {
    forecastsUnavailable = false;
    results();
    return;
  }
  const preset = e.target.closest("[data-forecast]");
  if (preset) {
    preset.form.elements.deviation.value = preset.dataset.forecast;
    preset.form.requestSubmit();
    return;
  }
  if (e.target.closest("[data-act='clear-method-score']")) {
    forecastScores.delete(s);
    for (const input of document.querySelectorAll("#method-score input"))
      input.value = "";
    s.page = 1;
    results();
    update();
  }
});

// Four institutions have archived results but no current catalog profile.
// Use the original results and sources, without current-school actions.
function archivedHero(u, title) {
  const L = accountText;
  return `<nav class="uni-crumb"><button data-nav="major">${icon("left", 15)}${L("입결 찾기", "入試検索", "Admissions", "录取查询")}</button><span>/</span>${name(u)}<span>/</span>${h(title)}</nav>
    <section class="uni-head"><div class="uni-banner">${universityMark(u, true)}<div class="uni-name">
    <h1 tabindex="-1">${h(title)}</h1><div class="uni-meta">${name(u)} · ${pref(u.pref)} · ${type(u.type)}</div>
    <p class="uni-note">${L("2026학년도 입시결과만 제공하는 대학입니다.", "2026年度の入試結果のみ掲載しています。", "Only 2026 results are available for this university.", "该大学仅提供2026年录取结果。")}</p>
    </div></div></section>`;
}
// Unit pages are addressable by dataset and source row within one university.
// Related records use the exact Japanese program, not display-name equivalence.
function renderUnitPage(container) {
  const tx = accountText;
  const match =
    /^([0-9a-f]{10}|history\d+)-(results|methods|special)-(0|[1-9]\d{0,5})$/.exec(
      s.record,
    );
  const archived = match?.[1].startsWith("history");
  const school = match && (archived ? { id: match[1] } : map.get(match[1]));
  const missing = () => {
    container.innerHTML = `<div class="empty"><h2>${tx("해당 모집단위를 찾을 수 없어요.", "該当する募集単位はありません。", "Program not found.", "未找到该专业。")}</h2><button data-nav="major">${tx("입결 찾기", "入試結果検索", "Find admissions", "查询录取结果")}</button></div>`;
  };
  if (!school) return missing();
  const entries = cachedEntries(school);
  if (!entries) {
    container.innerHTML = `<p role="status" class="loading">${tx("모집단위별 입결을 불러오는 중…", "入試結果を読み込み中…", "Loading admissions…", "正在加载录取结果…")}</p>`;
    const current = () =>
      container.isConnected && s.tab === "unit" && s.record === match[0];
    requestEntries(school)
      .then(() => {
        if (current()) renderUnitPage(container);
      })
      .catch(() => {
        if (current())
          container.innerHTML = `<div class="empty"><button data-act="reload-methods">${tx("조회 실패 · 다시 시도", "再読み込み", "Failed to load · retry", "加载失败 · 重试")}</button></div>`;
      });
    return;
  }
  const series = match[2],
    selectedIndex = Number(match[3]);
  const records = entries[series]?.table[1];
  if (!records || selectedIndex >= records.length) return missing();
  const raw = records[selectedIndex];
  const historical =
    archived &&
    (entries.archive || admissionData[series]?.archive?.[school.id]);
  if (archived && !historical) return missing();
  const u = archived
    ? { ...historical, history: true, units: [], faculties: [], groups: [] }
    : school;
  const recordsForSchool = ["results", "special", "methods"].flatMap(
    (source) => {
      const data = entries[source];
      return data
        ? schoolRows(u, data.table, data.faculties, source !== "methods")
        : [];
    },
  );
  const selected = recordsForSchool.find(
    (x) => x.series === series && x.index === selectedIndex,
  );
  if (!selected) return missing();
  const groupKey = recordGroup(selected);
  const all = recordsForSchool.filter((item) => recordGroup(item) === groupKey);
  const program = projectionFor(selected).unit;
  const title =
    (program &&
      (lang === "ko"
        ? program.majorKo || program.facultyKo
        : program.majorJa || program.facultyJa)) ||
    (lang === "ko" && selected.major) ||
    (series === "special" ? raw[1].split(" / ")[0] : raw[1]) ||
    (lang === "ko" && selected.faculty) ||
    raw[0];
  const year = (x) => (x.series === "methods" ? "2027" : "2026");
  const rows = all.filter(
    (x) =>
      (!s.year || s.year === year(x)) &&
      (s.metrics !== "scored" || hasAdmissionScore(x)),
  );
  const heading = tx("입시결과", "入試結果", "Admissions", "录取结果");
  document.title =
    [u[lang] || u.ja, title, heading].join(" · ") + " | J-unirank";
  const years = select(
    "year",
    tx("전체 학년도", "全年度", "All years", "全部学年"),
    (archived ? ["2026"] : ["2026", "2027"]).map((y) => [
      y,
      y + tx("학년도", "年度", "", "学年"),
    ]),
  );
  const order = year(selected) === "2027" ? ["2027", "2026"] : ["2026", "2027"];
  const groups = order
    .map((y) => {
      const group = rows.filter((x) => year(x) === y);
      if (!group.length) return "";
      const past = y === "2026",
        headers = admissionHeading(past);
      const caption = past
        ? tx("2026 입시결과", "2026 入試結果", "2026 results", "2026 录取结果")
        : tx(
            "2027 전형별 예상 입결",
            "2027 方式別予想",
            "2027 forecasts by method",
            "2027 各方式预测",
          );
      group.sort((a, b) => Number(b === selected) - Number(a === selected));
      return `<section class="record-group"><h2>${caption}</h2>${admissionTable(caption, group, past, headers, selected)}</section>`;
    })
    .join("");
  const reset = `<button data-record="${match[0]}">${icon("reset", 15)}${t("초기화", "リセット")}</button>`;
  container.innerHTML = `<div class="university university-profile record-page">
    ${archived ? archivedHero(u, title) : universityHero(u, title)}
    <div class="record-controls">
      <label class="ad-metrics-toggle"><input type="checkbox" data-record-scored ${s.metrics === "scored" ? "checked" : ""}>${tx("점수 있는 전형만 보기", "得点・偏差値あり", "With scores only", "仅有分数")}</label>
      ${years}
    </div>
    <div class="resultbar ad-result"><div><b>${h(title)} · ${heading}</b><strong>${count(rows.length)}${tx("건", "件", "", "条")}</strong></div>${reset}</div>
    ${groups || `<div class="empty">${tx("조건에 맞는 자료가 없어요.", "該当する結果がありません。", "No matching results.", "未找到相关结果。")}</div>`}
    <p class="ad-note">${tx("2026학년도 합격자 점수와 2027학년도 예상 편차치는 서로 다른 지표입니다. 학과별 편차치는 모집단위 기준이며 전형별 편차치는 시험 방식에 따라 달라집니다.", "2026年度の合格者得点と2027年度の予想偏差値は異なる指標です。学科別と方式別の偏差値は異なる場合があります。", "2026 results and 2027 forecast deviation scores are separate measures. Program scores can differ from individual admission methods.", "2026年录取成绩与2027年预测偏差值是不同指标。专业偏差值可能与具体招生方式的偏差值不同。")}</p>
  </div>`;
}
document.addEventListener("change", (event) => {
  if (!event.target.matches("[data-record-scored]")) return;
  s.metrics = event.target.checked ? "scored" : "";
  s.page = 1;
  results();
  update();
});
