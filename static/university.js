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
  if (!Object.hasOwn(panels, s.panel)) s.panel = "overview";
}

function schoolHref(u, panel = "overview", extra = {}) {
  const hash = new URLSearchParams();
  const offline = location.protocol === "file:";
  const admissions = panel === "cuts" && u.cuts.length && !offline;
  if (offline) {
    hash.set("tab", "directory");
    hash.set("id", u.id);
    hash.set("lang", lang);
  }
  if (panel !== "overview" && !admissions) hash.set("panel", panel);
  for (const k of [
    "unit",
    "selected",
    "detailKind",
    "phase",
    "sort",
    "threshold",
    "metrics",
    "q",
    "page",
  ]) {
    if (extra[k] && !(k === "page" && extra[k] === 1)) hash.set(k, extra[k]);
  }
  const path = offline
    ? ""
    : (lang === "ko" ? "/" : "/" + lang + "/") +
      "universities/" +
      u.id +
      "/" +
      (admissions ? "admissions/" : "");
  return path + (hash.size ? "#" + hash : "");
}
function universityUrl() {
  return schoolHref(map.get(s.id), s.panel, s);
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

function universityHero(u) {
  const L = accountText;
  return `<nav class="uni-crumb"><button data-act="close">${icon("left", 15)}${history.state?.fromList ? L("돌아가기", "戻る", "Back", "返回") : L("대학 목록", "大学一覧", "Universities", "大学列表")}</button><span>/</span>${name(u)}</nav>
    <section class="uni-head">
      <div class="uni-banner">
      <div class="uni-ident">
        ${universityMark(u, true)}
        <div class="uni-name">
          <div class="uni-meta"><span class="tag t${types.indexOf(u.type)}">${type(u.type)}</span>${icon("pin", 15)}${pref(u.pref)}${membership(u)}</div>
          <h1 tabindex="-1">${name(u)}</h1><p>${sub(u)}</p>
        </div>
      </div>
      <div class="uni-actions">${schoolLinks(u)}${actions(u)}</div></div>
      <nav class="uni-tabs" tabindex="-1" aria-label="${name(u)}">
        ${Object.keys(panels)
          .map(
            (k) =>
              `<a href="${h(schoolHref(u, k))}" data-panel="${k}" ${s.panel === k ? 'aria-current="page"' : ""} aria-label="${panelLabel(k)}"><span>${panelLabel(k)}</span><span>${L(...compactPanels[k])}</span></a>`,
          )
          .join("")}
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

function uniOverview(u, entries) {
  const L = accountText;
  const rankLabel = u.rank ? u.rank + L("위", "位", "", "名") : "–";
  const years = [
    ...new Set(u.cuts.filter((c) => !survey(c)).map((c) => c.year)),
  ].sort((a, b) => a - b);
  const yearLabel = years.length
    ? " · " + years.join(", ") + L("학년도", "年度", "", "年")
    : "";
  const data = (key) => entries?.[key]?.table[1] || [];
  const general = data("results"),
    special = data("special"),
    methods = data("methods");
  const range = (arr, format) => {
    const values = arr.filter(Number.isFinite);
    if (!values.length) return "–";
    const min = Math.min(...values),
      max = Math.max(...values);
    return format(min) + (min === max ? "" : " – " + format(max));
  };
  function jump(panel, title, n, phase = "") {
    if (!n)
      return `<span>${title}<small>${L("미수록", "未掲載", "No records", "暂无记录")}</small></span>`;
    return `<a data-panel="${panel}" data-phase="${phase}" href="${h(schoolHref(u, panel, { phase }))}">${title}<b>${count(n)}</b>${icon("right", 15)}</a>`;
  }
  const boxTitle = (panel, title) =>
    `<a class="uni-more" href="${schoolHref(u, panel)}" data-panel="${panel}"><h2>${title}</h2>${icon("right", 20)}</a>`;
  const info = (title, value) =>
    `<div><dt>${title}</dt><dd>${value}</dd></div>`;
  const programs = u.units
    .slice()
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
    .slice(0, 6);
  const pending = `<div class="uni-wait" role="status">${L("자료를 불러오는 중…", "読み込み中…", "Loading…", "加载中…")}</div>`;
  return `<div class="uni-grid">
    <section class="uni-card uni-score">
      ${boxTitle("major", L("2027 편차치", "2027 偏差値", "2027 program scores", "2027 偏差值"))}
      <div class="facts"><div>${t("전국 순위", "全国順位")}<b>${rankLabel}</b></div><div>${t("평균 편차치", "平均偏差値")}<b>${average(u)}</b></div><div>${t("편차치 범위", "偏差値帯")}<b>${band(u)}</b></div></div>
      <div class="uni-line"><strong>${L("모집단위별 예상 편차치", "募集単位別の予想偏差値", "Forecast by program", "各专业预测偏差值")}</strong>
        <a data-panel="major" href="${schoolHref(u, "major")}">${L("전체", "全件", "All", "全部")} ${count(u.units.length)} ${icon("right", 14)}</a>
      </div>
      <div class="uni-bars">${programs.map((p) => `<a href="${h(schoolHref(u, "major", { unit: String(p.index) }))}"${unitButton(u, p)}><span>${unitName(p)}${p.majorJa ? `<small>${unitFaculty(p)}</small>` : ""}</span><i aria-hidden="true" class="${p.score != null && p.score === u.hi ? "peak" : ""}"><i style="width:${p.score == null ? 0 : Math.min(100, (p.score / 80) * 100)}%"></i></i><b>${num(p.score)}</b></a>`).join("")}</div>
      <p class="uni-note">${L("모집단위별 편차치를 한 번씩 반영한 평균입니다. BF는 계산에서 제외합니다.", "各募集単位を1回ずつ集計。BFは平均から除外。", "Each program is counted once. BF is excluded from the mean.", "各专业计入一次，BF 不计入平均值。")} ${link(u.source, "Kei-Net")}</p>
    </section>
    <section class="uni-card uni-past">
      ${boxTitle("past", panelLabel("past"))}
      ${
        entries
          ? `<div class="uni-total">${L("전형별 공개 기록", "方式別の公開記録", "Published records", "公开记录")}<b>${count(general.length + special.length)}${L("건", "件", "", "条")}</b></div>
      <div class="uni-jumps">${jump("past", L("일반선발", "一般選抜", "General", "普通选拔"), general.length, "ippan")}
      ${["suisen", "sougou"].map((k) => jump("past", L(...admissionPhases[k]), special.filter((row) => row[2] === k).length, k)).join("")}</div>
      <dl>${info(
        L(
          "일반선발 경쟁률",
          "一般選抜の倍率",
          "General admission ratio",
          "普通选拔竞争比",
        ),
        range(
          general.map((r) => r[6]),
          (n) => n.toFixed(1),
        ) +
          (general.some((r) => Number.isFinite(r[6]))
            ? L(" : 1", "倍", " : 1", "倍")
            : ""),
      )}</dl>`
          : pending
      }
    </section>
    <section class="uni-card uni-next">
      ${boxTitle("methods", panelLabel("methods"))}
      ${
        entries
          ? `<dl>${info(
              L("예상 편차치", "予想偏差値", "Hensachi", "预测偏差值"),
              range(
                methods.map((r) => r[4]),
                num,
              ),
            )}${info(
              L(
                "공통테스트 득점률",
                "共通テスト得点率",
                "Common Test",
                "共通考试得分率",
              ),
              range(
                methods.map((r) => r[6]?.[2]),
                (n) => n + "%",
              ),
            )}</dl>
      <div class="uni-jumps">${jump("methods", L("전형별 예측 보기", "方式別の予想を見る", "View forecasts", "查看预测"), methods.length)}</div>`
          : pending
      }
    </section>
    <section class="uni-card uni-location">
      <h2>${L("대학 기본 정보", "大学基本情報", "University information", "大学基本信息")}</h2>
      <dl>${info(L("설립 구분", "設置区分", "Type", "办学类型"), type(u.type))}${info(L("본부 소재지", "本部所在地", "Location", "总部地址"), h(u.profile?.address || pref(u.pref)))}
      ${u.profile?.capacity ? info(L("2025 학부 입학 정원", "2025 学部入学定員", "2025 intake capacity", "2025 本科招生名额"), count(u.profile.capacity) + L("명", "名", "", "人")) : ""}
      </dl>${campusInfo(u)}
    </section>
    <section class="uni-card uni-foreign">
      ${boxTitle("cuts", panelLabel("cuts"))}
      ${
        u.cuts.length
          ? `<div class="uni-kinds">${kinds
              .filter((k) => u.cuts.some((c) => c.kind === k))
              .map(
                (k) =>
                  `<a href="${h(schoolHref(u, "cuts", { detailKind: k }))}" data-panel="cuts" data-detail-kind="${k}">${kind(k)}</a>`,
              )
              .join("")}</div>
      <div class="uni-jumps">${jump("cuts", L("유학생 전형 자료", "留学生入試資料", "International records", "留学生招生资料") + yearLabel, u.cuts.length)}</div>`
          : noCuts()
      }
    </section>
  </div>`;
}
function noCuts() {
  return `<p class="uni-note">${accountText("이 대학의 유학생 전형은 아직 확인 중이에요. 대학 모집요강을 확인해 주세요.", "留学生選抜は確認中です。大学の募集要項をご確認ください。", "International admission details are not available here yet. Check the university guidelines.", "留学生招生信息正在确认中，请查看大学招生简章。")}</p>`;
}

function renderUniversity(u, container) {
  const L = accountText;
  const entries = cachedEntries(u);
  const panel = s.panel;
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
        const hint = L(
          "학부·학과·전형 검색",
          "学部・学科・方式を検索",
          "Find a program or method",
          "搜索院系、专业或招生方式",
        );
        container.innerHTML = `<section class="uni-card uni-table">${title}<div class="uni-tools"><label>${icon("search", 18)}<input id="query" type="search" placeholder="${hint}" aria-label="${hint}" value="${h(s.q)}"></label>${admissionFilters(past, phases)}</div><div id="uni-list"></div></section>`;
      }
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
