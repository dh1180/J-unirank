"use strict";

function campusNotice() {
  return `<a class="campus-notice" href="${pageHref("assemblies")}" data-nav="assemblies">
    <span>2026–27</span><strong>${label("assemblies")}</strong>
    <span>${accountText("입시결과 · 전형 예측 · 유학생 전형", "入試結果・方式別予想・留学生選抜", "Results, forecasts & international admissions", "录取结果、预测与留学生招生")}</span>${icon("arrow", 18)}
  </a>`;
}

function boardHeader() {
  const L = accountText;
  return `<section class="board-hero">
    <div class="board-arc" aria-hidden="true"></div>
    <div class="board-edition">2026–27 <span></span> ${L("일본 대학 입시", "大学入試", "Admissions in Japan", "日本大学招生")}</div>
    <h1>${L("일본 대학 <span>입시자료 현황</span>", "大学別 <span>入試資料の収録状況</span>", "University <span>admissions coverage</span>", "日本大学<span>招生资料收录情况</span>")}</h1>
    <p>${L(`일본 ${count(db.length)}개 대학의 2026학년도 입시결과와 2027학년도 전형별 예측, 유학생 전형 자료를 확인하세요.`, `日本の${count(db.length)}大学について、2026年度入試結果・2027年度方式別予想・留学生選抜資料を確認できます。`, `Explore 2026 results, 2027 forecasts and international admissions records across ${count(db.length)} universities in Japan.`, `查询日本 ${count(db.length)} 所大学的 2026 年录取结果、2027 年招生预测与留学生招生资料。`)}</p>
    <div class="board-updated" aria-live="polite"></div>
  </section>
  <div class="board-controls">
    <div class="board-tabs" role="group" aria-label="${L("자료 분류", "資料の種類", "Record type", "资料分类")}"></div>
    ${searchBox()}
  </div>
  <div class="board-context">
    <span>${L("분류별 대학 수입니다. 한 대학이 여러 분류에 포함될 수 있습니다.", "分類別の大学数です。複数の分類に含まれる大学があります。", "Counts show universities. A school may appear in several categories.", "各分类显示大学数量。同一所大学可属于多个分类。")}</span>
    <details><summary>${L("집계 기준", "集計基準", "How we count", "统计标准")}</summary>
      <p>${L("현재 대학 목록에 있는 학교만 집계합니다. 일반선발과 학교추천형·종합형은 2026학년도 입시결과, 2027학년도 자료는 가와이주쿠의 예측치입니다. 건수는 수록된 전형별 기록 수입니다.", "現在の大学一覧にある大学を対象に、2026年度の一般選抜・学校推薦型・総合型選抜の結果と、河合塾の2027年度予想を方式ごとに数えています。", "The current directory defines the list of schools. Each record covers one method, either a 2026 general, recommendation or holistic result, or a 2027 Kawaijuku forecast.", "仅统计当前目录中的大学。按招生方式统计 2026 年普通、学校推荐和综合选拔结果及河合塾的 2027 年预测。")}</p>
      <p>${L("유학생 자료는 대학별 모집요강과 EJU 이용 자료를 포함합니다. 미수록은 J-unirank에 해당 자료가 없다는 뜻입니다.", "留学生資料には大学の募集要項と EJU 利用資料を含みます。未掲載は J-unirank に該当資料がないことを意味します。", "International records include university guidelines and EJU usage. Missing entries indicate gaps in J-unirank’s coverage.", "留学生资料包含大学招生简章及 EJU 使用情况。未收录表示 J-unirank 暂无相关资料。")}</p>
    </details>
  </div>`;
}

const boardState = {
  counts: null,
  checked: 0,
  busy: false,
  failed: false,
  timer: null,
};
function boardCategories() {
  const L = accountText;
  return [
    [
      "",
      t("전체", "すべて"),
      L("전체 대학", "すべての大学", "All universities", "全部大学"),
      () => true,
    ],
    [
      "results",
      L("일반선발", "一般", "General", "普通"),
      L(
        "2026 일반선발 결과",
        "2026 一般選抜結果",
        "2026 general results",
        "2026 普通选拔结果",
      ),
      (row) => row.results > 0,
    ],
    [
      "special",
      L("추천·종합", "推薦・総合", "Special", "推荐·综合"),
      L(
        "2026 학교추천형·종합형 결과",
        "2026 学校推薦型・総合型選抜結果",
        "2026 recommendation and holistic results",
        "2026 学校推荐与综合选拔结果",
      ),
      (row) => row.special > 0,
    ],
    [
      "methods",
      L("예측", "予想", "Forecasts", "预测"),
      panelLabel("methods"),
      (row) => row.methods > 0,
    ],
    [
      "cuts",
      L("유학생", "留学生", "Intl.", "留学生"),
      panelLabel("cuts"),
      (row) => row.u.cuts.length > 0,
    ],
    [
      "missing",
      L("결과 없음", "結果なし", "No results", "无结果"),
      L(
        "2026 입시결과 미수록",
        "2026 入試結果未掲載",
        "No 2026 results on file",
        "未收录 2026 年录取结果",
      ),
      (row) => !row.results && !row.special,
    ],
  ];
}

function boardEntry({ u, results, special, methods }) {
  const L = accountText;
  const detail = (panel, text) =>
    `<a href="${h(schoolHref(u, panel))}" data-open="${u.id}" data-admission-panel="${panel}">${text} ${icon("right", 13)}</a>`;
  const stat = (text, n) =>
    `<div><dt>${text}</dt><dd>${n ? count(n) : "–"}</dd></div>`;
  return `<article class="board-entry">
    <div class="board-identity">
      <a href="${h(schoolHref(u))}" data-open="${u.id}">${universityMark(u)}<div><h3>${name(u)}</h3><small>${sub(u)}</small></div></a>
      <span class="tag t${types.indexOf(u.type)}">${type(u.type)}</span>
    </div>
    <div class="board-info">
      <strong>${icon("pin", 15)} ${pref(u.pref)}</strong>
      <p>${L("모집단위", "募集単位", "Programs", "招生专业")} ${count(u.units.length)}</p>
    </div>
    <div class="board-detail">
      <p>2026 ${L("입시결과", "入試結果", "results", "录取结果")} · ${results + special ? count(results + special) + L("건", "件", "", "条") : L("미수록", "未掲載", "Not available", "未收录")}</p>
      <dl class="board-stats">
        ${stat(L("일반", "一般", "General", "普通"), results)}
        ${stat(L("추천·종합", "推薦・総合", "Special", "推荐·综合"), special)}
        ${stat(L("2027 예측", "2027 予想", "2027 forecast", "2027 预测"), methods)}
        ${stat(L("유학생", "留学生", "Intl.", "留学生"), u.cuts.length)}
      </dl>
      <div class="board-links">
        ${results + special ? detail("past", L("입시결과", "入試結果", "Results", "录取结果")) : ""}
        ${methods ? detail("methods", L("전형 예측", "方式別予想", "Forecasts", "招生预测")) : ""}
        ${u.cuts.length ? detail("cuts", panelLabel("cuts")) : ""}
        ${!results && !special && !methods && !u.cuts.length ? detail("overview", panelLabel("overview")) : ""}
      </div>
    </div>
  </article>`;
}

function boardStatus() {
  const L = accountText;
  const offline = location.protocol === "file:";
  const { checked, busy } = boardState;
  const time = checked
    ? new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Tokyo",
        hour: "2-digit",
        minute: "2-digit",
      }).format(checked)
    : "";
  const status = $(".board-updated");
  const state = [checked, busy, lang].join("-");
  if (status.dataset.state === state) return;
  status.dataset.state = state;
  status.innerHTML = offline
    ? L("오프라인 저장본", "オフライン版", "Offline edition", "离线版")
    : `<span>${time ? L("조회 시각", "確認時刻", "Checked", "查询时间") + " " + time + " JST" : ""}</span>
    <button data-board-refresh ${busy ? "disabled" : ""}>${icon("reset", 14)}${busy ? L("확인 중", "確認中", "Checking", "查询中") : L("새로고침", "更新", "Refresh", "刷新")}</button>`;
}

async function refreshBoard() {
  if (
    s.tab !== "assemblies" ||
    boardState.busy ||
    location.protocol === "file:"
  )
    return;
  clearTimeout(boardState.timer);
  boardState.busy = true;
  boardStatus();
  let changed = true;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch("api/coverage", {
      cache: "no-store",
      signal: controller.signal,
    });
    if (!res.ok) throw Error(res.status);
    const payload = await res.json();
    if (!payload || !db.some((u) => payload[u.id]))
      throw Error("Invalid coverage response");
    // Preserve focus and scroll in the list when a background check finds no changes.
    changed =
      boardState.failed ||
      JSON.stringify(boardState.counts) !== JSON.stringify(payload);
    boardState.counts = payload;
    boardState.checked = Date.now();
    boardState.failed = false;
  } catch {
    boardState.failed = true;
  } finally {
    clearTimeout(timeout);
    boardState.busy = false;
    if (s.tab === "assemblies") {
      if (changed || !$(".board-section, .board-empty"))
        renderBoard($("#results"));
      else boardStatus();
      boardState.timer = setTimeout(() => {
        if (!document.hidden) refreshBoard();
      }, 60000);
    }
  }
}

function renderBoard(container) {
  const L = accountText;
  if (!boardState.counts && location.protocol === "file:") {
    boardState.counts = Object.fromEntries(
      db.map((u) => [
        u.id,
        Object.fromEntries(
          ["methods", "results", "special"].map((key) => [
            key,
            admissionData[key]?.schools[u.id]?.[1]?.length || 0,
          ]),
        ),
      ]),
    );
  }
  boardStatus();
  const message = boardState.failed
    ? `<p class="board-error" role="alert">${
        boardState.counts
          ? L(
              "최신 자료를 불러오지 못해 마지막 조회 결과를 표시합니다.",
              "更新できないため、前回の結果を表示します。",
              "Could not refresh. Showing the last available data.",
              "无法刷新，正在显示上次结果。",
            )
          : L(
              "자료를 불러오지 못했어요. 새로고침을 눌러 다시 시도하세요.",
              "資料を取得できません。更新ボタンで再試行してください。",
              "Unable to load data. Select Refresh to retry.",
              "加载失败，请点击刷新重试。",
            )
      }</p>`
    : "";
  if (!boardState.counts) {
    container.innerHTML =
      message ||
      `<p class="loading" role="status">${L("자료를 불러오는 중…", "読み込み中…", "Loading…", "加载中…")}</p>`;
    if (!boardState.failed) refreshBoard();
    return;
  }
  const query = unitQuery(s.q);
  const rows = db
    .filter(
      (u) =>
        !s.q ||
        query.some((words) => words.every((w) => schoolMatches(u, w))) ||
        u.units.some((p) => unitMatches(u, p, query)),
    )
    .map((u) => {
      const {
        results = 0,
        special = 0,
        methods = 0,
      } = boardState.counts[u.id] || {};
      return { u, results, special, methods };
    });
  const categories = boardCategories();
  const active =
    categories.find(([key]) => key === s.category) || categories[0];
  const shown = rows.filter(active[3]);
  const tabs = $(".board-tabs");
  if (!tabs.childElementCount)
    tabs.innerHTML = categories
      .map(
        ([key, text]) =>
          `<button data-category="${key}">${text}<strong></strong></button>`,
      )
      .join("");
  categories.forEach(([key, , , match], i) => {
    const button = tabs.children[i];
    button.setAttribute("aria-pressed", String(active[0] === key));
    button.querySelector("strong").textContent = count(
      rows.filter(match).length,
    );
  });
  s.page = Math.min(s.page, Math.max(1, Math.ceil(shown.length / 20)));
  container.innerHTML =
    message +
    (shown.length
      ? `<section class="board-section"><h2>${active[2]} <span>${count(shown.length)}</span></h2>
      <div class="board-list">${shown
        .slice(20 * (s.page - 1), 20 * s.page)
        .map(boardEntry)
        .join("")}</div>${pagination(shown.length)}</section>`
      : `<div class="board-empty"><p>${L("조건에 맞는 기록이 없습니다.", "条件に一致する記録はありません。", "No matching entries.", "没有符合条件的记录。")}</p><button data-act="reset">${L("전체 기록 보기", "すべての記録を表示", "See all records", "查看所有记录")}</button></div>`);
  if (!boardState.failed && Date.now() - boardState.checked >= 60000)
    refreshBoard();
}
document.addEventListener("click", (e) => {
  if (e.target.closest("[data-board-refresh]")) refreshBoard();
});
document.addEventListener("visibilitychange", () => {
  if (
    !document.hidden &&
    typeof s !== "undefined" &&
    s?.tab === "assemblies" &&
    Date.now() - boardState.checked >= 60000
  )
    refreshBoard();
});
