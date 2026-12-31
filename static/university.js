"use strict";

const panels = {
  overview: ["대학 정보", "大学情報", "Overview", "大学概况"],
  past: ["2026 입시결과", "2026 入試結果", "2026 results", "2026 录取结果"],
  methods: [
    "2027 전형 예측",
    "2027 方式別予想",
    "2027 forecasts",
    "2027 招生预测",
  ],
  major: ["학과별 편차치", "学科別偏差値", "Program scores", "专业偏差值"],
  cuts: ["유학생 전형", "留学生選抜", "International", "留学生招生"],
};
const compactPanels = {
  overview: ["대학 정보", "大学情報", "Info", "概况"],
  past: ["입시결과", "入試結果", "Results", "录取"],
  methods: ["전형 예측", "予想", "Forecasts", "预测"],
  major: ["편차치", "偏差値", "Scores", "偏差值"],
  cuts: ["유학생", "留学生", "EJU", "留学生"],
};
const panelLabel = (k) => accountText(...panels[k]);
const isUniversity = () => !!s?.id && map.has(s.id);
const universityTitle = (u) =>
  ((lang === "en" && u.en) || (lang === "ko" ? u.ko : u.ja)) +
  " · " +
  panelLabel(s.panel) +
  " | J-unirank";

function normalizeUniversity() {
  if (!isUniversity()) return;
  // Existing shared links may carry filters from the old list behind the dialog.
  if (s.tab !== "directory") {
    const { id, panel, unit, selected, detailKind } = s;
    s = {
      id,
      panel,
      unit,
      selected,
      detailKind,
      tab: "directory",
      page: 1,
      q: "",
    };
  }
  // A university page cannot display or clear directory-wide filters.
  s.group = s.pref = s.type = "";
  if (!Object.hasOwn(panels, s.panel)) s.panel = "overview";
}

function schoolHref(u, panel = "overview", extra = {}) {
  const hash = new URLSearchParams();
  const offline = location.protocol === "file:";
  const resultsPage = !offline && (panel === "past" || panel === "methods");
  const admissions = panel === "cuts" && u.cuts.length && !offline;
  if (offline) {
    hash.set("tab", "directory");
    hash.set("id", u.id);
    hash.set("lang", lang);
  }
  if (panel !== "overview" && !admissions && !(resultsPage && panel === "past"))
    hash.set("panel", panel);
  for (const k of [
    "unit",
    "selected",
    "detailKind",
    "phase",
    "sort",
    "threshold",
    "band",
    "metrics",
    "q",
    "page",
  ]) {
    if (extra[k] && !(k === "page" && extra[k] === 1)) hash.set(k, extra[k]);
  }
  const path = offline
    ? ""
    : (lang === "ko" ? "/" : "/" + lang + "/") +
      (resultsPage ? "admissions/university/" : "universities/") +
      u.id +
      "/" +
      (admissions ? "admissions/" : "");
  return path + (hash.size ? "#" + hash : "");
}
function universityUrl() {
  return isUniversity() ? schoolHref(map.get(s.id), s.panel, s) : location.href;
}
function openUniversity(id, panel, extra = {}) {
  if (!map.has(id)) return;
  const entering = !isUniversity();
  s = { tab: "directory", id, panel, page: 1, q: "", ...extra };
  update(entering);
  render();
  const target = entering ? $(".university h1") : $(".uni-tabs");
  target.focus({ preventScroll: true });
  if (entering) scrollTo(0, 0);
  else if (target.getBoundingClientRect().top < 75) target.scrollIntoView();
}

function schoolResultCount(entries) {
  return (
    (entries?.results?.table[1].length || 0) +
    (entries?.special?.table[1].length || 0)
  );
}

function universityHero(u, unitTitle = "") {
  const L = accountText;
  const school = name(u);
  const total = schoolResultCount(cachedEntries(u));
  const attrs = (key) =>
    `href="${h(schoolHref(u, key))}" data-panel="${key}"` +
    (unitTitle ? ` data-open="${u.id}" data-admission-panel="${key}"` : "");
  const overview = `<a ${attrs("overview")}>${school}</a>`;
  const resultsLabel = L(
    "학과별 입시결과",
    "学科別入試結果",
    "Department results",
    "专业录取结果",
  );
  const section =
    unitTitle || s.panel === "past" ? resultsLabel : panelLabel(s.panel);
  const crumbs = unitTitle
    ? `${overview}<span>/</span><a ${attrs("past")}>${resultsLabel}</a><span>/</span><strong>${h(unitTitle)}</strong>`
    : s.panel === "overview"
      ? `<strong>${school}</strong>`
      : `${overview}<span>/</span><strong>${section}</strong>`;
  const full = {
    overview: L(
      "대학 개요 · 공시지표",
      "大学概要・公示指標",
      "Overview & official indicators",
      "大学概况·公示指标",
    ),
    past: L(
      "2026 학과별 입결",
      "2026 学科別入試結果",
      "2026 department results",
      "2026 专业录取结果",
    ),
  };
  const tab = (key) => {
    const label = full[key] || panelLabel(key);
    const current = !unitTitle && s.panel === key;
    const countBadge =
      key === "past" && total
        ? `<b class="uni-tab-count">${count(total)}${L("건", "件", "", "条")}</b>`
        : "";
    return `<a ${attrs(key)} ${current ? 'aria-current="page"' : ""} aria-label="${label}"><span class="uni-full">${label}</span><span class="uni-compact">${L(...compactPanels[key])}</span>${countBadge}</a>`;
  };
  const last = unitTitle
    ? `<a aria-current="page"><span><span class="uni-full">${h(unitTitle)} · </span>${L("전형별 입결", "方式別入試結果", "Major results", "批次录取结果")}</span></a>`
    : ["methods", "major", "cuts"].map(tab).join("");
  return `<nav class="uni-crumb" aria-label="${L("현재 위치", "現在位置", "Breadcrumb", "当前位置")}">
    <button ${unitTitle ? `data-open="${u.id}" data-admission-panel="past"` : 'data-act="close"'}>${unitTitle || history.state?.fromList ? L("돌아가기", "戻る", "Back", "返回") : L("대학 찾기", "大学検索", "Find universities", "查找大学")}</button><span>/</span>${crumbs}</nav>
    <section class="uni-head">
      <div class="uni-banner">
        ${universityMark(u, true)}
        <div class="uni-name">
          <h1 tabindex="-1">${unitTitle ? h(unitTitle) : school}</h1>
          <div class="uni-meta">${icon("pin", 15)}${unitTitle ? overview + " · " : ""}${pref(u.pref)} · <span class="tag t${types.indexOf(u.type)}">${type(u.type)}</span>${!unitTitle && sub(u) !== school ? " · " + sub(u) : ""}</div>
          <div class="uni-affiliations">${u.profile?.operator ? `<a href="${h(pageHref("foundations", { q: u.profile.operator }))}" data-nav="foundations" data-query="${h(u.profile.operator)}">${h(u.profile.operator)} →</a>` : ""}${membership(u)}</div>
        </div>
        <div class="uni-actions">${schoolLinks(u)}${actions(u)}</div>
      </div>
      <nav class="uni-tabs ${unitTitle ? "is-unit" : ""}" tabindex="-1" aria-label="${school}">
        ${tab("overview")}${tab("past")}${last}
      </nav>
    </section>`;
}

// Reuse the full lists when already loaded. Direct visits download only this school's rows.
const schoolEntries = new Map(),
  pendingEntries = new Map();
function cachedEntries(u) {
  if (schoolEntries.has(u.id)) return schoolEntries.get(u.id);
  const keys = ["results", "special", "methods"];
  if (!keys.every((key) => admissionData[key])) return;
  const entries = {};
  for (const key of keys) {
    const { schools, faculties } = admissionData[key];
    if (schools[u.id]) entries[key] = { table: schools[u.id], faculties };
  }
  return entries;
}
function requestEntries(u) {
  if (!pendingEntries.has(u.id)) {
    const task = fetch("api/universities/" + u.id + "/entries")
      .then((r) => {
        if (!r.ok) throw Error(r.status);
        return r.json();
      })
      .then((data) => schoolEntries.set(u.id, data))
      .finally(() => pendingEntries.delete(u.id));
    pendingEntries.set(u.id, task);
  }
  return pendingEntries.get(u.id);
}

function uniHeading(kicker, title, detail = "") {
  return `<div class="uni-heading"><div><p>${kicker}</p><h2>${title}</h2></div>${detail ? `<span>${detail}</span>` : ""}</div>`;
}

function universityLocations(u) {
  const L = accountText,
    p = u.profile;
  // One campus may list several postcodes and full-width variants of its address.
  const places = new Map();
  const addressKey = (text) => text.normalize("NFKC").replace(/\s/g, "");
  if (p) {
    places.set(addressKey(p.address), {
      ...p,
      label: L("등록 소재지", "登録所在地", "Registered address", "注册地址"),
    });
    for (const place of p.campuses) {
      const key = addressKey(place.address);
      if (!places.has(key)) places.set(key, place);
      else if (key === addressKey(p.address))
        places.get(key).label = place.label;
    }
  }
  const cards = [...places.values()]
    .map((place, index) => {
      const mapUrl =
        "https://www.google.com/maps/search/?api=1&query=" +
        encodeURIComponent(place.address);
      return `<article class="uni-place"><a href="${mapUrl}" target="_blank" rel="noopener noreferrer">
      <span><strong lang="ja">${h(place.label)}</strong><small>${!index ? L("현재 대학", "本部", "Main", "校本部") : L("소속 캠퍼스", "キャンパス", "Campus", "校区")}</small></span>
      <span>${name(u)}</span><span lang="ja">${icon("pin", 17)}${h(place.address)}</span></a>
      ${link(index ? p.campusSource : p.source, L("공식 위치 안내", "所在地の出典", "Official source", "地址来源"))}</article>`;
    })
    .join("");
  const n = places.size;
  return `<section class="uni-card uni-location" id="university-locations">
    ${uniHeading("CAMPUS &amp; LOCATION", L("캠퍼스 · 주소", "キャンパス・所在地", "Campuses & addresses", "校区与地址"), n + L("개 소재지", "か所", n === 1 ? " location" : " locations", "处校区"))}
    <dl class="uni-strip">
      <div><dt>${L("설립 구분", "設置区分", "Type", "办学类型")}</dt><dd class="tag t${types.indexOf(u.type)}">${type(u.type)}</dd></div>
      <div><dt>${L("대표 지역", "都道府県", "Region", "主要地区")}</dt><dd>${pref(u.pref)}</dd></div>
      ${p?.capacity ? `<div><dt>${L("2025 학부 입학 정원", "2025 学部入学定員", "2025 undergraduate capacity", "2025 本科招生名额")}</dt><dd>${count(p.capacity)}${L("명", "名", "", "人")}</dd></div>` : ""}
    </dl>
    ${n ? `<div class="uni-places">${cards}</div>${campusInfo(u)}` : `<p class="uni-note">${L("등록된 주소 정보가 없습니다.", "住所は未掲載です。", "No addresses available.", "暂无地址信息。")}</p>`}
  </section>`;
}

function universityGuides(u, entries) {
  const L = accountText;
  const sources = [];
  const add = (href, label) => {
    if (href && !sources.some((item) => item.href === href))
      sources.push({ href, label });
  };
  const general = entries?.results?.table,
    special = entries?.special?.table;
  const base = "https://www.keinet.ne.jp/exam/past/";
  if (general) {
    add(
      base + "result/ippan/" + general[0] + ".html",
      L("일반선발 결과", "一般選抜結果", "General results", "普通选拔结果"),
    );
    if (general[1].some((r) => r[7] && !r[10]))
      add(
        base + "score/2026/" + general[0] + ".html",
        L("합격자 점수", "合格者得点", "Scores", "录取分数"),
      );
    for (const row of general[1]) {
      const ref = row[10];
      if (ref?.url) add(ref.url.split("#")[0], ref.source.split(" p.")[0]);
    }
  }
  if (special)
    for (const phase of ["suisen", "sougou"]) {
      if (special[1].some((r) => r[2] === phase))
        add(
          base + "result/" + phase + "/" + special[0] + ".html",
          L(...admissionPhases[phase]),
        );
    }
  add(
    u.source,
    L(
      "2027 편차치 PDF",
      "2027 偏差値 PDF",
      "2027 scores PDF",
      "2027 偏差值 PDF",
    ),
  );
  for (const c of u.cuts.filter((c) => !survey(c)))
    add(
      c.source,
      c.year +
        " " +
        panelLabel("cuts") +
        " · " +
        (lang === "ko" ? c.facultyKo : c.facultyJa),
    );
  const links = sources.map(({ href, label }) => link(href, label));
  if (!links.length) return "";
  return `<section class="uni-guides"><h2>${L("입시 자료", "入試資料", "Admissions", "招生资料")}</h2><div>${links.slice(0, 3).join("")}</div>
    ${links.length > 3 ? `<details><summary>${L("더보기", "その他", "More", "更多")} ${icon("down", 14)}</summary><div>${links.slice(3).join("")}</div></details>` : ""}</section>`;
}

function internationalOverview(u) {
  const L = accountText;
  const groups = kinds.filter((k) => u.cuts.some((c) => c.kind === k));
  const years = [
    ...new Set(u.cuts.filter((c) => !survey(c)).map((c) => c.year)),
  ].sort();
  const links = groups
    .map(
      (k) =>
        `<a href="${h(schoolHref(u, "cuts", { detailKind: k }))}" data-panel="cuts" data-detail-kind="${k}">${kind(k)} →</a>`,
    )
    .join("");
  return `<section class="uni-card">
    ${uniHeading("INTERNATIONAL ADMISSIONS", panelLabel("cuts"), years.join(" · "))}
    ${links ? `<div class="uni-kinds">${links}</div><a class="uni-cta" href="${schoolHref(u, "cuts")}" data-panel="cuts">${L("유학생 전형 전체 보기", "留学生選抜をすべて見る", "All international admissions", "全部留学生招生资料")} (${count(u.cuts.length)}) →</a>` : noCuts()}
  </section>`;
}

function publicIndicatorCards(u) {
  const L = accountText;
  const m = u.profile?.metrics;
  if (!m && !u.tuition) return "";
  const cards = [];
  const card = (key, title, value, detail) => {
    cards.push(`<div><h3>${title}</h3><strong>${value}</strong>
      <p class="uni-note">${detail}</p><button data-indicator="${key}">${L("전체 대학 비교", "全大学を比較", "Compare universities", "比较所有大学")} →</button></div>`);
  };
  if (u.tuition)
    card(
      "average-tuition",
      L(
        "2025 주간 학부 연간 수업료",
        "2025 昼間部年間授業料",
        "2025 daytime undergraduate tuition",
        "2025 日制本科年学费",
      ),
      tuitionLabel(u),
      link(
        "https://www.mext.go.jp/a_menu/koutou/kouritsu/detail/20260309-ope_dev02-1.pdf",
        "文部科学省",
      ),
    );
  if (m) {
    card(
      "students-per-faculty",
      L(
        "2026 교원 1인당 학생 수",
        "2026 本務教員1人当たり学生数",
        "2026 students per faculty member",
        "2026 每位本务教师对应学生数",
      ),
      m.studentFacultyRatio.toFixed(2),
      L("학생", "学生", "Students", "学生") +
        " " +
        count(m.students) +
        " ÷ " +
        L("본무 교원", "本務教員", "Faculty", "本务教师") +
        " " +
        count(m.faculty),
    );
    if (m.graduates) {
      const denominator =
        " / " +
        L("학부 졸업자", "学部卒業者", "Graduates", "本科毕业生") +
        " " +
        count(m.graduates);
      card(
        "employment-rate",
        L(
          "2026 학부 졸업자 중 취업자 비율",
          "2026 学部卒業者の就職者割合",
          "2026 employed share of graduates",
          "2026 本科毕业生就业占比",
        ),
        m.employmentRate.toFixed(2) + "%",
        L("취업자", "就職者", "Employed", "就业") +
          " " +
          count(m.employed) +
          denominator,
      );
      card(
        "graduate-rate",
        L(
          "2026 대학원 진학률",
          "2026 大学院進学率",
          "2026 graduate school entry",
          "2026 研究生院升学率",
        ),
        m.gradSchoolRate.toFixed(2) + "%",
        L("진학자", "進学者", "Enrolled", "升学") +
          " " +
          count(m.gradSchool) +
          denominator,
      );
    }
  }
  const scope = L(
    "학생 수에는 대학원생과 비학위과정 학생이 포함되며 본무 교원에는 부속병원·연구소 교원이 포함될 수 있습니다.",
    "学生数は大学院生・非正規生等を含み、本務教員には附属病院・研究所の教員を含む場合があります。",
    "Students include graduate and non-degree students. Faculty includes those whose primary appointment is at the university, including affiliated hospitals and research institutes.",
    "学生包含研究生及非学位学生。本务教师可能包含附属医院和研究所教师。",
  );
  const outcomes = L(
    "취업자 비율은 전체 학부 졸업자 기준이며 진학과 취업을 병행한 경우 두 지표에 모두 포함됩니다.",
    "就職者割合の分母は全学部卒業者です。大学院進学と就職を両立した方は双方に含まれます。",
    "Employment is measured across all undergraduate graduates. Those working while attending graduate school count toward both shares.",
    "就业占比以全体本科毕业生为分母，同时就业和升学者计入两项。",
  );
  return `<section class="uni-card">
    ${uniHeading("OFFICIAL DATA", L("공시 지표", "公表指標", "Official indicators", "官方公开指标"))}
    <div class="uni-indicators uni-public-metrics">${cards.join("")}</div>
    ${m ? `<p class="uni-note">${scope} ${m.graduates ? outcomes : ""} ${link("https://portal.niad.ac.jp/ptrt/r08.html", "NIAD-QE 2026")}</p>` : ""}
  </section>`;
}

function uniOverview(u, entries) {
  const L = accountText,
    data = (key) => entries?.[key]?.table[1] || [];
  const general = data("results"),
    special = data("special"),
    methods = data("methods");
  const total = schoolResultCount(entries),
    suffix = L("건", "件", "", "条");
  const phaseNames = {
    ippan: L("일반선발", "一般選抜", "General", "普通选拔"),
    suisen: L(...admissionPhases.suisen),
    sougou: L(...admissionPhases.sougou),
  };
  const jump = (phase, n) =>
    `<a data-panel="past" data-phase="${phase}" href="${h(schoolHref(u, "past", { phase }))}"><span>${phaseNames[phase]}</span><b>${count(n)}<small>${suffix}</small></b></a>`;
  const ranges = [];
  function range(label, numbers, format, suffix, max, panel, filters) {
    const { phase = "", threshold = "", band = "" } = filters;
    const vals = numbers.filter(Number.isFinite);
    if (!vals.length) return;
    const lo = Math.min(...vals),
      hi = Math.max(...vals);
    const value = format(lo) + (lo === hi ? "" : "–" + format(hi));
    const meter =
      max &&
      `<div class="uni-meter" aria-hidden="true"><i style="left:${Math.min(96, (lo * 100) / max)}%;width:${Math.max(4, ((hi - lo) * 100) / max)}%"></i></div>`;
    ranges.push(`<li><div><span>${phase ? phaseNames[phase] : "2027"}</span><h4>${label}</h4><p>${L("공개 결과", "掲載数", "Records", "公开记录")} ${count(vals.length)}${L("건", "件", "", "条")}</p>${meter || ""}</div>
      <strong>${value}<small>${suffix}</small></strong><a data-panel="${panel}" data-phase="${phase}" data-threshold="${threshold}" data-band="${band}" href="${h(schoolHref(u, panel, filters))}">${panelLabel(panel)} →</a></li>`);
  }
  range(
    L("경쟁률", "倍率", "Competition ratio", "竞争比"),
    general.map((r) => r[6]),
    (n) => n.toFixed(1),
    L(" : 1", "倍", " : 1", "倍"),
    null,
    "past",
    { phase: "ippan", threshold: "ratio" },
  );
  // Display raw cutoff ranges only when all records use the same scoring scale.
  const scores = general
    .map((r) => r[7])
    .filter((r) => r?.[0] != null && r[1] > 0);
  const bases = new Set(general.filter((r) => r[7]).map((r) => r[10]?.basis));
  if (scores.length && bases.size === 1 && scores.every((r) => r[1] === scores[0][1]))
    range(
      L("합격자 최저점", "合格最低点", "Minimum admitted score", "录取最低分"),
      scores.map((r) => r[0]),
      (n) => n.toFixed(2),
      " / " + scores[0][1],
      scores[0][1],
      "past",
      { phase: "ippan", threshold: "minimum" },
    );
  range(
    L("예상 편차치", "予想偏差値", "Forecast hensachi", "预测偏差值"),
    methods.map((r) => r[4]),
    num,
    "",
    100,
    "methods",
    { band: "scored" },
  );
  range(
    L(
      "공통테스트 득점률",
      "共通テスト得点率",
      "Common Test forecast",
      "共通考试得分率",
    ),
    methods.map((r) => r[6]?.[2]),
    String,
    "%",
    100,
    "methods",
    { threshold: "0" },
  );
  const summary = `<section class="uni-card">
    ${uniHeading("ADMISSION SNAPSHOT", L("공개 입결 요약", "入試結果の概要", "Admissions overview", "录取概况"), panelLabel("past"))}
    ${
      entries
        ? `<div class="uni-jumps">
      <a class="uni-total" data-panel="past" href="${schoolHref(u, "past")}"><span>${L("공개 전형 결과", "公開結果", "Published results", "公开结果")}</span><b>${count(total)}<small>${suffix}</small></b></a>
      ${jump("ippan", general.length)}${["suisen", "sougou"].map((k) => jump(k, special.filter((r) => r[2] === k).length)).join("")}
    </div>
    ${
      ranges.length
        ? `<h3>${L("전형별 입결 및 예측 범위", "方式別の入試結果と予想範囲", "Results and forecast ranges", "各方式录取与预测范围")}</h3><ul class="uni-ranges">${ranges.join("")}</ul>
    <p class="uni-note">${L("학과·전형별 최솟값과 최댓값입니다. 2027학년도 예측치는 실제 합격선과 다를 수 있습니다.", "学科・方式ごとの最小値と最大値です。2027年度の予想は実際の合格最低点とは異なります。", "Ranges cover individual programs and methods. The 2027 forecasts may differ from actual cutoffs.", "以上为各专业与招生方式的最小值和最大值。2027 年预测可能与实际录取线不同。")}</p>`
        : ""
    }
    <a class="uni-cta" data-panel="past" href="${schoolHref(u, "past")}">${L("공개 입시결과 전체 보기", "入試結果をすべて見る", "View all results", "查看全部录取结果")} →</a>`
        : `<div class="uni-wait" role="status">${L("자료를 불러오는 중…", "読み込み中…", "Loading…", "加载中…")}</div>`
    }
  </section>`;
  const programs = u.units
    .slice()
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
    .slice(0, 6);
  const metric = (title, value, tab) =>
    `<div><h3>${title}</h3><strong>${value}</strong><button data-nav="${tab}">${L("전체 대학 비교", "全大学を比較", "Compare universities", "比较所有大学")} →</button></div>`;
  const indicators = `<section class="uni-card">
    ${uniHeading("UNIVERSITY DATA", L("대학 지표", "大学指標", "University indicators", "大学指标"), "2027 · Kei-Net")}
    <div class="uni-indicators uni-admission-metrics">
      ${metric(t("전국 순위", "全国順位"), u.rank ? u.rank + L("위", "位", "", "名") : "–", "rank")}
      ${metric(t("평균 편차치", "平均偏差値"), average(u), "rank")}
      ${metric(t("편차치 범위", "偏差値帯"), band(u), "rank")}
      ${u.profile?.capacity ? metric(L("2025 학부 입학 정원", "2025 学部入学定員", "2025 undergraduate capacity", "2025 本科招生名额"), count(u.profile.capacity), "indicators") : ""}
    </div>
    <div class="uni-line"><h3>${panelLabel("major")}</h3><a data-panel="major" href="${schoolHref(u, "major")}">${L("전체", "全件", "All", "全部")} ${count(u.units.length)} →</a></div>
    <div class="uni-bars">${programs.map((p) => `<a href="${h(schoolHref(u, "major", { unit: String(p.index) }))}"${unitButton(u, p)}><span>${unitName(p)}${p.majorJa ? `<small>${unitFaculty(p)}</small>` : ""}</span><i aria-hidden="true"><i style="width:${p.score == null ? 0 : Math.min(100, (p.score / 80) * 100)}%"></i></i><b>${num(p.score)}</b></a>`).join("")}</div>
    <p class="uni-note">${L("각 모집단위를 한 번씩 반영한 평균입니다. BF는 제외합니다.", "各募集単位を1回ずつ集計。BFは平均から除外。", "Each program is counted once. BF is excluded from the mean.", "各专业计入一次，BF 不计入平均值。")} ${link(u.source, "Kei-Net")}</p>
  </section>`;
  return (
    universityLocations(u) +
    universityGuides(u, entries) +
    summary +
    publicIndicatorCards(u) +
    indicators +
    internationalOverview(u)
  );
}
function noCuts() {
  return `<p class="uni-note">${accountText("이 대학의 유학생 전형은 아직 확인 중이에요. 대학 모집요강을 확인해 주세요.", "留学生選抜は確認中です。大学の募集要項をご確認ください。", "International admission details are not available here yet. Check the university guidelines.", "留学生招生信息正在确认中，请查看大学招生简章。")}</p>`;
}

function universityFilterPanel(past, phases) {
  const L = accountText;
  const hint = L(
    "학과, 모집단위, 전형 검색",
    "学部・学科・方式を検索",
    "Find a program or method",
    "搜索院系、专业或招生方式",
  );
  const names = { ippan: L("일반선발", "一般選抜", "General", "普通选拔") };
  const chips = ["", ...phases]
    .map((key) => {
      const caption = !key
        ? t("전체", "すべて")
        : names[key] || (admissionPhases[key] && L(...admissionPhases[key]));
      if (!caption) return "";
      return `<button data-uni-phase="${h(key)}" aria-pressed="${(s.phase || "") === key}">${caption}</button>`;
    })
    .join("");
  return `<section class="uni-table">
    <div class="uni-card uni-tools">
      <div class="search" role="search">
        ${icon("search", 20)}<input id="query" type="search" placeholder="${hint}" aria-label="${hint}" value="${h(s.q)}">
        <button data-act="go">${t("검색", "検索")}</button>
      </div>
      <div class="uni-filter-line"><span>${L("모집 구분", "募集区分", "Type", "类别")}</span><div>${chips}</div></div>
      <div class="uni-filter-line"><span>${L("상세 조건", "詳細条件", "Filters", "详细条件")}</span>${admissionFilters(past, phases)}</div>
    </div>
    <div id="uni-list"></div>
  </section>`;
}
document.addEventListener("click", (event) => {
  const chip = event.target.closest("[data-uni-phase]");
  if (!chip) return;
  const select = $(".uni-filters [data-filter=phase]");
  select.value = chip.dataset.uniPhase;
  select.dispatchEvent(new Event("change", { bubbles: true }));
});

function updateUniversityCount(entries) {
  const L = accountText;
  const resultTab = $(".uni-tabs [data-panel=past]");
  const total = schoolResultCount(entries);
  if (total && resultTab && !resultTab.querySelector(".uni-tab-count")) {
    resultTab.insertAdjacentHTML(
      "beforeend",
      `<b class="uni-tab-count">${count(total)}${L("건", "件", "", "条")}</b>`,
    );
  }
}
function renderUniversity(u, container) {
  const L = accountText;
  const entries = cachedEntries(u);
  const panel = s.panel;
  updateUniversityCount(entries);
  const title = `<h2>${panelLabel(panel)}</h2>`;
  if (panel === "major") {
    container.innerHTML = `<section class="uni-card">${title}${unitPanel(u)}</section>`;
  } else if (panel === "cuts") {
    container.innerHTML = `<section class="uni-card">${title}${u.cuts.length ? `<p class="uni-note">${L("학년도와 배점을 확인하세요. 출원 자격은 합격을 보장하지 않아요.", "年度・配点をご確認ください。出願条件は合格を保証しません。", "Check the year and scoring scale. Eligibility does not guarantee admission.", "请确认学年和分值，符合申请条件不代表录取。")}</p>${cutList(u)}` : noCuts()}</section>`;
  } else {
    if (panel === "overview") {
      const expanded = container.querySelector(".campus")?.open;
      container.innerHTML = uniOverview(u, entries);
      if (expanded) container.querySelector(".campus").open = true;
    } else if (entries) {
      const past = panel === "past";
      const rows = (past ? ["results", "special"] : ["methods"]).flatMap(
        (k) => {
          const data = entries[k];
          return data ? schoolRows(u, data.table, data.faculties, past) : [];
        },
      );
      if (!rows.length) {
        container.innerHTML =
          `<section class="uni-card">${title}<div class="empty"><h3>${L("이 대학의 해당 연도 자료는 아직 수록되지 않았어요.", "この大学の該当年度のデータは未掲載です。", "No records for this school and year yet.", "尚未收录该校该年度的数据。")}</h3><a href="${schoolHref(u)}" data-panel="overview">${panelLabel("overview")}${icon("right", 15)}</a></div></section>` +
          markSource(u.logo);
        return;
      }
      const phases = new Set(rows.map((x) => x.phase));
      if (past && entries.results) phases.add("ippan");
      if (s.phase) phases.add(s.phase);
      if (!container.querySelector(".uni-table")) {
        container.innerHTML =
          universityFilterPanel(past, phases) + universityGuides(u, entries);
      }
      for (const chip of container.querySelectorAll("[data-uni-phase]"))
        chip.setAttribute(
          "aria-pressed",
          String(chip.dataset.uniPhase === (s.phase || "")),
        );
      admissionList(past ? "results" : "methods", $("#uni-list"), [
        { u, rows },
      ]);
    } else
      container.innerHTML = `<p class="uni-wait" role="status">${L("자료를 불러오는 중…", "読み込み中…", "Loading…", "加载中…")}</p>`;
    if (!entries) {
      const current = () =>
        container.isConnected && s.id === u.id && s.panel === panel;
      requestEntries(u)
        .then(() => {
          if (current()) results();
        })
        .catch(() => {
          if (!current()) return;
          for (const el of container.querySelectorAll(".uni-wait"))
            el.innerHTML = `<button data-act="reload-methods">${L("조회 실패 · 재시도", "再読み込み", "Failed to load · retry", "重新加载")}</button>`;
        });
    }
  }
  if (!container.querySelector(".credit"))
    container.insertAdjacentHTML("beforeend", markSource(u.logo));
}
