"use strict";

// Only download the year the visitor opens. The offline edition embeds both.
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
  return records.map((row) => {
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
    return { u, row, file, phase, unit, faculty, major, track, search };
  });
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
  return isUniversity()
    ? s.metrics === "scored"
    : s.metrics !== "all" && s.band !== "bf";
}
function matchingAdmissions(key, groups = admissionGroups(key)) {
  const past = key === "results",
    query = unitQuery(s.q),
    out = [];
  const scoreProfile = forecastScores.get(s);
  const tokensBySpace = tokens(s.q).filter(Boolean);
  if (
    tokensBySpace.length >= 2 &&
    query.every((q) => q.join(" ") !== tokensBySpace.join(" "))
  )
    query.push(tokensBySpace);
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
          (s.threshold === "quota" && r[10] == null) ||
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
          words.every(
            (word) =>
              (x.unit && subjectMatches(x.unit, word)) ||
              related.get(word)?.test(r[1] || r[0]) ||
              x.search.includes(word),
          ),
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
    out.sort((a, b) =>
      collator.compare(
        a.u[lang === "ko" ? "ko" : "ja"],
        b.u[lang === "ko" ? "ko" : "ja"],
      ),
    );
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
    return `<div class="uni-filters">${phase}${threshold}${order}</div>`;
  const more = !!(s.group || s.threshold || s.band || s.pref || s.sort);
  return `<div class="controls method-filters"><div class="dropdowns">${sector}${phase}<button data-act="method-filters" aria-expanded="${more || showMoreMethods}" aria-controls="more-filters">${icon("sort", 16)}${tx("상세 필터", "絞り込み", "Filters", "筛选")}${icon("down", 14)}</button></div>
 <div class="dropdowns" id="more-filters" ${more || showMoreMethods ? "" : "hidden"}>${region}${groupSelect()}${past ? "" : deviationBand()}${threshold}${order}</div></div>`;
}
let showMoreMethods = false;
document.addEventListener("click", (ev) => {
  const archive = ev.target.closest("[data-act=archive-details]");
  if (archive)
    archive.closest("tr").querySelector("details").toggleAttribute("open");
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
function admissionRow(item, past, headers) {
  const { row: r, u, file, phase, unit, faculty, major, track } = item;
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
  let a, b, stats, detail, refs;
  if (special) {
    const quota =
      r[10] === "若干"
        ? tx("약간 명", "若干", "A few", "若干")
        : typeof r[10] === "string"
          ? h(r[10])
          : value(r[10]);
    a = value(r[3]);
    b = specialSelection() ? quota : "–";
    const stage = holistic
      ? file.startsWith("private/")
        ? tx("최종 ", "最終", "Final ", "最终")
        : tx("2차 ", "二次", "Round 2 ", "第二轮")
      : "";
    const capacity = metric(
      tx("모집인원", "募集人員", "Capacity", "招生人数"),
      quota,
    );
    const examined = metric(
      stage + tx("응시자", "受験者", "Examinees", "应考人数"),
      value(r[4]),
    );
    stats =
      metric(
        stage + tx("합격자", "合格者", "Admitted", "录取人数"),
        value(r[5]),
      ) + (specialSelection() || r[10] == null ? examined : capacity);
    detail = specialSelection() || r[10] == null ? "" : examined;
    if (holistic) {
      const labels = [
        tx("사전 등록", "エントリー", "Entries", "登记"),
        tx("1차 지원", "一次志願", "Round 1 applicants", "初试报名"),
        tx("1차 응시", "一次受験", "Round 1 examinees", "初试应考"),
        tx("1차 합격", "一次合格", "Passed round 1", "通过初试"),
      ];
      if (file.startsWith("private/"))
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
      stats =
        (specialSelection() ? "" : capacity) +
        `<p class="quota-only">${tx("모집인원만 공개", "募集人員のみ", "Capacity only", "仅公布招生人数")}</p>`;
      detail = "";
    }
    refs = link(
      `${source}past/result/${phase}/${file}.html`,
      tx("입시결과", "入試結果", "Results", "录取结果"),
    );
  } else if (past) {
    a = value(r[3]);
    b = r[6] == null ? "–" : r[6].toFixed(1) + tx(" : 1", "倍", " : 1", "倍");
    stats =
      metric(tx("합격자", "合格者", "Admitted", "录取人数"), value(r[5])) +
      (r[7]?.[0] != null
        ? metric(
            tx("최저점", "合格最低点", "Minimum", "最低分"),
            `${r[7][0]}<small> / ${r[7][1]}</small>`,
          )
        : metric(tx("응시자", "受験者", "Examinees", "应考人数"), value(r[4])));
    detail =
      r[7]?.[0] != null
        ? metric(tx("응시자", "受験者", "Examinees", "应考人数"), value(r[4]))
        : "";
    if (r[7]?.[2] != null)
      detail += metric(
        tx("합격자 평균점", "合格平均点", "Mean", "平均分"),
        `${r[7][2]}<small> / ${r[7][1]}</small>`,
      );
    if (r[7]?.[3] != null)
      detail += metric(
        tx("합격자 최고점", "合格最高点", "Maximum", "最高分"),
        `${r[7][3]}<small> / ${r[7][1]}</small>`,
      );
    refs =
      link(
        `${source}past/result/ippan/${file}.html`,
        tx("입시결과", "入試結果", "Results", "录取结果"),
      ) +
      (r[7]
        ? link(
            `${source}past/score/2026/${file}.html`,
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
        ? metric(t("편차치", "偏差値"), bf ? "BF" : num(r[4]))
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
  const schoolAction = u.history
    ? 'data-act="archive-details"'
    : `data-open="${u.id}"`;
  const identity = universityMark(u) + "<strong>" + name(u) + "</strong>";
  const campus = u.history
    ? `<button ${schoolAction}>${identity}</button>`
    : `<a href="${schoolHref(u)}" ${schoolAction}>${identity}</a>`;
  return `<tr class="admission-row">
  <td class="ad-campus">${campus}</td>
  <td class="ad-phase"><span data-phase="${phase}">${segment}</span><small>${year}${tx("학년도", "年度", "", "年")}</small></td>
  <td class="ad-major"><button ${unit ? unitButton(u, unit) : isUniversity() ? 'data-act="archive-details"' : schoolAction}>${h(primary)}</button><small>${h(extra.filter(Boolean).join(" · "))}</small></td>
  <td class="ad-single" data-caption="${headers[3]}">${a}</td>
  <td class="ad-single" data-caption="${headers[4]}">${b}</td>
  <td class="ad-metrics">${stats}<details><summary>${tx("전체 입결 지표 보기", "詳細を見る", "View details", "查看详细指标")}${icon("down", 13)}</summary>
  <section>${detail}<p lang="ja">${h(original)}</p><div class="ad-sources">${refs}</div>${u.history ? "" : actions(u, unit)}</section></details></td>
 </tr>`;
}
function admissionList(key, container, groups) {
  const past = key === "results",
    tx = accountText;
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
        "2026학년도 일반선발·학교추천형·종합형 자료입니다. 사립 종합형 지원자는 최종 지원 인원입니다. 경쟁률은 공표값을 쓰며, 미공개 수치는 –로 표시합니다.",
        "2026年度一般・学校推薦型・総合型。私立総合型の志願者数は最終志願者数です。倍率は公表値、未掲載は –。",
        "2026 results. Private holistic admissions show final applicants. Ratios as published. Missing numbers appear as –.",
        "2026年选拔结果。私立大学综合型显示最终报名人数。竞争比按原文列出，未公布的数值显示为 –。",
      )
    : tx(
        "2027학년도 가와이주쿠 예측치입니다. 편차치와 공통테스트 득점률은 합격 가능성 50% 기준이며 실제 합격자 최저점과 다릅니다.",
        "2027年度河合塾予想。偏差値と共通テスト得点率は合格可能性50％の目安です。",
        "2027 Kawaijuku forecasts at 50% acceptance probability. Actual minimum scores vary.",
        "2027年河合塾预测。偏差值及共通考试得分率为录取概率50%的参考值。",
      );
  container.innerHTML =
    forecastTag() +
    `<div class="resultbar ad-result"><div><b>${caption}</b><strong>${count(n)}${tx("건", "件", "", "条")}</strong></div>${metrics}
 <button data-act="reset">${icon("reset", 15)}${t("초기화", "リセット")}</button></div>` +
    (n
      ? `<div class="ad-table"><table aria-label="${caption}"><thead><tr>${headers.map((label) => `<th scope="col">${label}</th>`).join("")}</tr></thead><tbody>${rows
          .slice((s.page - 1) * 20, s.page * 20)
          .map((x) => admissionRow(x, past, headers))
          .join("")}</tbody></table></div>`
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
let waitingForAdmissions;
function renderAdmissions(container) {
  const key = s.view === "past" ? "results" : "methods";
  const required = key === "methods" ? [key] : [key, "special"];
  if (required.every((k) => admissionData[k])) {
    const band = $(".method-filters [data-filter=band]");
    if (band && band.value !== (s.band || "")) band.value = s.band || "";
    const edition = $(".hero .edition");
    if (edition?.textContent.includes("–"))
      edition.innerHTML = admissionEdition();
    admissionList(key, container);
    return;
  }
  container.innerHTML = `<p class="loading" role="status">${accountText("입결 자료를 불러오는 중…", "入試データを取得中…", "Loading results…", "正在加载…")}</p>`;
  if (waitingForAdmissions === key) return;
  waitingForAdmissions = key;
  const current = () =>
    s.tab === "major" && s.view === (key === "results" ? "past" : "methods");
  Promise.all(required.map(loadAdmissionData))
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
 <label>${t("편차치", "偏差値")}<input name="deviation" type="number" inputmode="decimal" min="0" max="100" step="any" value="${profile?.deviation ?? ""}" placeholder="67.5"></label>
 <label>${tx("공통테스트 득점률 (%)", "共通テスト得点率 (%)", "Common Test (%)", "共通考试得分率 (%)")}<input name="common" type="number" inputmode="decimal" min="0" max="100" step="any" value="${profile?.common ?? ""}" placeholder="86"></label>
 <button type="submit">${tx("2027 예상치 비교", "2027 予想と比較", "Compare 2027", "对比2027预测")}${icon("arrow", 16)}</button>
 <button type="button" data-nav="score">${tx("유학생 EJU로 찾기", "留学生 EJU 検索", "Search by EJU", "用 EJU 查找")}</button>
 <p>${tx("공개된 수치가 모두 내 점수 이하인 전형만 표시해요. 두 지표가 있는 전형은 두 점수를 모두 입력하세요. 합격을 보장하지 않아요.", "公表された数値がすべて入力値以下の方式を表示します。両方ある方式には両方入力してください。合格を保証するものではありません。", "Shows methods where you meet each published numeric forecast. Enter both scores for methods with both indicators. Admission is not guaranteed.", "仅显示所有已公布数值均不高于您分数的方式。若有两个指标，请输入两项。不保证录取。")}</p></form>`;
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
  if (s.view === "past") go("major", s.q, true, { view: "methods" });
  forecastScores.set(s, profile);
  s.page = 1;
  results();
  update();
});
document.addEventListener("click", (e) => {
  if (e.target.closest("[data-act='clear-method-score']")) {
    forecastScores.delete(s);
    for (const input of document.querySelectorAll("#method-score input"))
      input.value = "";
    s.page = 1;
    results();
    update();
  }
});
