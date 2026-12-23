"use strict";
const pageLabels = {
  major: ["입결 찾기", "入試検索"],
  eju: ["유학생 전형", "留学生入試"],
  score: ["내 점수", "成績判定"],
  directory: ["대학", "大学"],
  compare: ["대학 비교", "大学比較"],
  saved: ["관심 대학", "お気に入り"],
  rank: ["편차치 순위", "偏差値ランキング"],
  preference: ["선호도 순위", "人気ランキング"],
  indicators: ["대학 지표", "大学指標"],
  groups: ["대학군", "大学群"],
  ai: ["AI 입결", "AI入試検索"],
  vs: ["대학 투표", "大学投票"],
  result: ["나의 TOP 10", "私のTOP 10"],
  mypage: ["마이페이지", "マイページ"],
  login: ["로그인", "ログイン"],
  register: ["회원가입", "新規登録"],
  history: ["최근 본 대학", "閲覧履歴"],
  admin: ["관리자", "管理者"],
  terms: ["이용약관", "利用規約"],
  privacy: ["개인정보처리방침", "プライバシーポリシー"],
};
const accountTabs = [
  "mypage",
  "login",
  "register",
  "history",
  "admin",
  "terms",
  "privacy",
];
const voteTabs = ["preference", "vs", "result"];
const rankingTabs = ["rank", "preference", "indicators", "groups"];
const exploreTabs = ["major", "score", "directory", "rank"];
const primaryTabs = [...exploreTabs, "ai", "vs"];
const isHome = () => ["major", "eju"].includes(s.tab);
const activeTab = () =>
  isHome()
    ? "major"
    : rankingTabs.includes(s.tab)
      ? "rank"
      : ["compare", "saved"].includes(s.tab)
        ? "directory"
        : s.tab === "result"
          ? "vs"
          : s.tab;
function navLinks(items, active = activeTab(), primary = false) {
  return items
    .map((tab) => {
      const caption =
        primary && tab === "rank" ? t("대학 순위", "大学順位") : label(tab);
      const count =
        tab === "compare" ? comp.size : tab === "saved" ? fav.size : 0;
      return `<button data-nav="${tab}" ${active === tab ? 'aria-current="page" class="on"' : ""}>${caption}${count ? ` <b>${count}</b>` : ""}</button>`;
    })
    .join("");
}
function mobileDock() {
  const current = activeTab();
  const entries = [
    [
      "major",
      accountText("입결 찾기", "入試検索", "Search", "查录取"),
      "M16 16l5 5M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0",
    ],
    [
      "score",
      accountText("내 점수", "成績判定", "Scores", "我的成绩"),
      "M3 20h18M5 16v-5m7 5V4m7 12V8",
    ],
    [
      "directory",
      accountText("대학", "大学", "Schools", "大学"),
      "M2 9l10-6 10 6H2zm4 3v6m6-6v6m6-6v6M3 21h18",
    ],
    [
      "rank",
      accountText("대학 순위", "大学順位", "Ranks", "大学排名"),
      "M7 3h10v6a5 5 0 0 1-10 0zM7 5H3q0 6 5 6m9-6h4q0 6-5 6m-4 3v6m-4 1h8",
    ],
    [
      "vs",
      accountText("대학 투표", "大学投票", "Vote", "大学投票"),
      "M4 7h16l-4-4m4 14H4l4 4",
    ],
  ];
  return `<div class="mobile-tabs" role="navigation" aria-label="${t("메뉴", "メニュー")}">
    ${entries
      .map(
        ([tab, title, path]) =>
          `<button data-nav="${tab}" ${current === tab ? 'aria-current="page" class="on"' : ""}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>${title}</button>`,
      )
      .join("")}</div>`;
}
function header() {
  const main = navLinks(primaryTabs, activeTab(), true);
  return `<header class="site-head"><div class="frame topbar">${logo()}
   <nav class="primary">${main}</nav>
   <div class="tools">
    <label class="locale">${icon("globe", 17)}<select class="language" aria-label="Language">
      ${Object.entries({ ko: "KO", en: "EN", ja: "JA", zh: "中文" })
        .map(
          ([key, v]) =>
            `<option value="${key}" ${key === lang ? "selected" : ""}>${v}</option>`,
        )
        .join("")}
    </select>${icon("down", 13)}</label>
    ${accountHeader()}
    <button data-act="menu" aria-controls="menu-panel" aria-expanded="false" aria-label="${t("메뉴", "メニュー")}"><svg width="23" height="23" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 5h18M3 12h18M3 19h18"/></svg></button>
   </div>
   <div id="menu-panel" hidden>${main}${navLinks(["eju", "groups", "saved", "compare", "preference", "indicators", "history", "mypage"], s.tab)}</div>
 </div>${mobileDock()}</header>`;
}
function searchBox() {
  const hint =
    s.tab === "eju" || s.tab === "score"
      ? t("대학, 학부, EJU 또는 JLPT 검색", "大学名・学部・EJU・JLPTで検索")
      : s.tab === "major" && s.view
        ? accountText(
            "대학명, 학과명, 전형 검색",
            "大学名・学科・方式で検索",
            "University, major or admission type",
            "搜索大学、专业或招生方式",
          )
        : t("대학명, 학과명, 지역을 검색하세요", "大学名・学科・地域から検索");
  return `<div class="search">${icon("search", 21)}<input type="search" id="query" autocomplete="off" aria-label="${t("검색", "検索")}" placeholder="${hint}" value="${h(s.q)}"><button data-act="go">${t("검색", "検索")}</button></div>`;
}
function hero() {
  const eju = s.tab === "eju";
  const schools = eju ? db.filter((u) => u.cuts.length) : db;
  const total = count(
    schools.reduce((n, u) => n + (eju ? u.cuts : u.units).length, 0),
  );
  return `<section class="hero"><div class="ju-intro">
   <p class="edition">${!eju && s.view ? admissionEdition() : `<strong>${eju ? t("유학생 전형", "留学生入試") : t("2027학년도", "2027年度")}</strong><span>${count(schools.length)}${t("개 대학", "校")}</span><span>${total}${t("건", "件")}</span>`}</p>
   <h1>${eju ? t("유학생", "留学生") : t("대학·학과", "大学・学科")} <em>${eju ? t("전형 찾기", "入試検索") : t("입결 찾기", "入試検索")}</em></h1>
   ${searchBox()}
 </div></section>
 <div class="home-tools"><div class="phases">
   <button data-view="past" aria-pressed="${s.view === "past"}">${accountText("입시결과", "入試結果", "Results", "录取结果")}</button>
   <button data-view="methods" aria-pressed="${s.view === "methods"}">${accountText("전형별 예측", "方式別予想", "Forecasts", "招生预测")}</button>
   <button data-mode="major" aria-pressed="${!eju && !s.view}">${accountText("학과별", "学科別", "Majors", "专业")}</button>
   <button data-mode="eju" aria-pressed="${eju}">${accountText("유학생", "留学生", "EJU", "留学生")}</button>
 </div>${s.view ? admissionFilters(s.view === "past") : ""}<details class="quick-compare"><summary>${icon("compare", 17)}${t("내 점수와 비교", "成績と比較")}${icon("down", 16)}</summary>
 ${
   s.view
     ? forecastForm()
     : `<form id="quick-score"><label>${t("EJU 일본어 (작문 제외)", "EJU 日本語（記述除く）")}<input inputmode="numeric" type="number" name="jp" min="0" max="400" required placeholder="0 – 400" value="${h(plan.draft.jp)}"></label>
 ${[250, 300, 350].map((n) => `<button type="button" data-preset="${n}">${n}${t("점", "点")}</button>`).join("")}
 <button type="submit">${t("출원 기준 비교", "出願条件と比較")}${icon("arrow", 16)}</button></form>`
 }</details></div>`;
}
function sectionHeading() {
  if (isHome()) return hero();
  if (
    accountTabs.includes(s.tab) ||
    s.tab === "ai" ||
    ["vs", "result"].includes(s.tab)
  )
    return "";
  const rank = rankingTabs.includes(s.tab);
  const dir = ["directory", "saved", "compare"].includes(s.tab);
  const title = rank
    ? t("대학 순위", "大学順位")
    : s.tab === "directory"
      ? accountText(
          "전국 대학 찾기",
          "全国の大学を探す",
          "Find universities",
          "查找全国大学",
        )
      : s.tab === "score"
        ? t("내 점수로 대학 찾기", "成績で大学を探す")
        : label(s.tab);
  const notes = {
    rank: t(
      "각 대학의 모집단위별 예상 편차치를 평균해 산정한 전국 순위예요.",
      "募集単位ごとの予想偏差値を平均した全国順位です。",
    ),
    score: t(
      "EJU와 어학 성적을 학부별 출원 기준과 비교하세요.",
      "EJU・語学成績を学部ごとの出願基準と比較できます。",
    ),
    compare: t(
      "최대 3개 대학의 편차치와 유학생 전형을 비교하세요.",
      "最大3校の偏差値と留学生入試を比較できます。",
    ),
    groups: t(
      "대학군을 선택하면 소속 대학을 평균 편차치순으로 볼 수 있어요.",
      "大学群ごとに平均偏差値順で確認できます。",
    ),
  };
  return `<div class="section-top"><h1>${title}</h1>
 ${rank || dir ? `<div class="ranking-tabs">${navLinks(rank ? rankingTabs : ["directory", "saved", "compare"], s.tab)}</div>` : ""}
 ${notes[s.tab] ? `<p>${notes[s.tab]}</p>` : ""}
 ${s.tab !== "preference" ? searchBox() : ""}</div>`;
}
function quickLinks() {
  const links = [
    ["rank", t("대학 평균 편차치 순위", "大学平均偏差値ランキング")],
    ["groups", t("대학군별 순위", "大学群別ランキング")],
    ["eju", t("유학생 합격자 최저점", "留学生合格者最低点"), "admitted_min"],
    ["eju", t("본고사 유형별 전형", "個別試験別の入試"), "exam"],
    ["score", t("내 점수로 학과 찾기", "成績で学科を探す")],
    ["preference", t("전체 대학 선호도 순위", "全大学人気ランキング")],
    ["vs", t("대학 1:1 선호도 투표", "大学1対1投票")],
  ];
  return `<aside class="rail"><div class="quick-links"><h2>${t("빠른 입결 탐색", "クイック入試検索")}</h2>${links.map(([tab, title, kind]) => `<button ${kind ? `data-shortcut="${kind}"` : `data-nav="${tab}"`}>${title}${icon("right", 15)}</button>`).join("")}</div></aside>`;
}
function footer() {
  return `<button class="back-to-top" data-act="top" aria-label="${accountText("맨 위로 이동", "トップへ戻る", "Back to top", "返回顶部")}" ${window.scrollY > 420 ? "" : "hidden"}>
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg></button>
  <footer><div class="frame foot">${logo()}<div>
 ${navLinks(["terms", "privacy"], s.tab)}<button data-act="help">${t("데이터 출처 및 산정 기준", "データ出典・算出方法")}</button></div>
 <small>© J-unirank · ${t("2027학년도 편차치 예측 기준 · 대학 본부 소재지 기준", "2027年度 予想偏差値・本部所在地を表示")}</small></div></footer>`;
}
function pageShell() {
  const rail =
    !isUniversity() && !accountTabs.includes(s.tab) && s.tab !== "ai";
  return `${header()}<div class="frame layout ${isUniversity() ? "university" : ""} ${rail ? "with-rail" : "solo"} ${isHome() ? "landing" : ""}"><main>
 ${isUniversity() ? universityHero(map.get(s.id)) : sectionHeading()}${s.tab === "score" ? scoreForm() : ""}<div id="results"></div>
 </main>${rail ? quickLinks() : ""}</div>
 ${comp.size && s.tab !== "compare" && !accountTabs.includes(s.tab) && !voteTabs.includes(s.tab) && s.tab !== "ai" ? `<button class="compare-bar" data-nav="compare">${icon("compare")}${label("compare")} (${comp.size}/3) ${icon("right", 15)}</button>` : ""}${footer()}`;
}
function metricControl() {
  return `<div class="metric-control"><label><input type="checkbox" data-metrics ${s.metrics !== "all" && s.band !== "bf" ? "checked" : ""}>${t("편차치가 있는 결과만 보기", "偏差値のある結果のみ")}</label>${!s.q ? quickSubjects() : ""}</div>`;
}
function schoolLinks(u) {
  const guides = [
    ...new Map(
      u.cuts.filter((c) => !survey(c)).map((c) => [c.source, c]),
    ).values(),
  ].sort((a, b) => b.year - a.year);
  const site =
    ["official", "icon"].includes(u.logo?.type) &&
    /^https?:\/\//.test(u.logo.source)
      ? u.logo.source
      : "";
  return `<div class="school-links">
 ${site ? link(site, t("대학 홈페이지", "公式サイト")) : ""}
 ${guides.length ? link(guides[0].source, t("유학생 전형 원문", "留学生入試資料")) : ""}
 <button data-act="copy-school">${icon("link", 15)}${t("링크 복사", "リンクをコピー")}</button>
 </div>`;
}
function universityCard(u) {
  return `<div class="directory-card"><a href="${schoolHref(u)}" class="profile" data-open="${u.id}">${universityMark(u)}<span><strong>${name(u)}</strong><small>${sub(u)}</small></span></a>
 <p><span class="school-meta"><span class="tag t${types.indexOf(u.type)}">${type(u.type)}</span><span>·</span>${pref(u.pref)}</span> <b>${t("평균 편차치", "平均偏差値")} ${average(u)}</b></p>
 <div><button data-open="${u.id}" data-unit="">${accountText("모집단위", "募集単位", "Programs", "招生专业")} ${count(u.units.length)} ${icon("right", 13)}</button>${actions(u)}</div></div>`;
}
function exploreSchools() {
  return `<section class="browse"><div><h2>${t("대학 둘러보기", "大学を探す")}</h2><button data-nav="directory">${t("전체 보기", "すべて表示")}${icon("right", 16)}</button></div><div class="school-grid">${db.slice(0, 6).map(universityCard).join("")}</div></section>`;
}
function browseUniversities() {
  const indicators = {
    capacity: [
      accountText(
        "학부 입학 정원",
        "学部入学定員",
        "Undergraduate intake",
        "本科招生名额",
      ),
      (u) => u.profile?.capacity ?? null,
    ],
    units: [t("모집단위 수", "募集単位数"), (u) => u.units.length],
    faculties: [
      t("학부 수", "学部数"),
      (u) => new Set(u.units.map((p) => p.facultyJa)).size,
    ],
    admissions: [
      t("유학생 전형 자료 수", "留学生入試資料数"),
      (u) => u.cuts.length,
    ],
    exams: [
      t("본고사 정보 수", "個別試験情報数"),
      (u) => u.cuts.filter((c) => c.exams?.length).length,
    ],
    spread: [
      t("편차치 범위 차이", "偏差値の幅"),
      (u) => (u.count ? u.hi - u.lo : null),
    ],
  };
  const metric = s.tab === "indicators";
  const key = Object.hasOwn(indicators, s.indicator) ? s.indicator : "capacity";
  const [title, value] = indicators[key];
  const ranks = new Map();
  if (metric) {
    const scores = db
      .map(value)
      .filter((v) => v != null && (key === "spread" || v > 0))
      .sort((a, b) => b - a);
    scores.forEach((v, i) => {
      if (!ranks.has(v)) ranks.set(v, i + 1);
    });
  }
  let items = find(new Map());
  if (metric)
    items = items
      .filter((u) => ranks.has(value(u)))
      .sort((a, b) => value(b) - value(a));
  const n = items.length;
  s.page = Math.min(s.page, Math.max(1, Math.ceil(n / 20)));
  const subset = items.slice((s.page - 1) * 20, s.page * 20);
  const row = (u) =>
    `<div class="indicator-row"><b>${ranks.get(value(u))}</b>${base(u)}<span><small>${title}</small>${count(value(u))}</span>${actions(u)}</div>`;
  return `${
    metric
      ? `<div class="indicators"><select data-indicator-select aria-label="${label("indicators")}">
          ${Object.entries(indicators)
            .map(
              ([k, [name]]) =>
                `<option value="${k}" ${key === k ? "selected" : ""}>${name}</option>`,
            )
            .join("")}</select>${Object.entries(indicators)
            .map(
              ([k, [name]]) =>
                `<button data-indicator="${k}" aria-pressed="${key === k}">${name}</button>`,
            )
            .join(
              "",
            )}</div><p class="note">${key === "capacity" ? accountText("2025학년도 주·야간 학부 정원 합계입니다. 편입, 대학원, 통신 과정은 제외합니다.", "2025年度の昼夜の学部入学定員です。編入・大学院・通信課程を除きます。", "2025 undergraduate capacity, excluding transfers, graduate and distance programs.", "2025 年日夜间本科招生名额总数，不含插班、研究生和函授课程。") + " " + link("https://www.mext.go.jp/a_menu/koutou/ichiran/mext_00050.html", "文部科学省") : t("J-unirank에 수록된 자료 기준입니다. 미수록 대학은 제외하며 자료 수는 실제 모집인원과 다릅니다.", "収録データを集計し、未収録の大学を除きます。資料数は募集人数と異なります。")}</p>`
      : ""
  }
 ${filters()}<div class="resultbar"><div><b>${metric ? title : t("대학 목록", "大学一覧")}</b><strong>${count(n)}</strong>
 <button data-act="reset" class="reset">${icon("reset", 14)}${t("초기화", "リセット")}</button></div></div>
 ${n ? `<div class="${metric ? "table" : "school-grid"}">${subset.map(metric ? row : universityCard).join("")}</div>${pagination(n)}` : `<div class="empty">${t("조건에 맞는 결과가 없어요.", "条件に一致する結果がありません。")}</div>`}`;
}
function shellAction(d, el) {
  if (d.act === "top") {
    window.scrollTo({
      top: 0,
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  } else if (d.act === "menu") {
    const menu = $("#menu-panel");
    menu.hidden = !menu.hidden;
    el.setAttribute("aria-expanded", !menu.hidden);
  } else if (d.act === "copy-school") {
    const address = new URL(universityUrl(), location.href).href;
    const done = () => (el.textContent = t("복사 완료", "コピーしました"));
    const show = () => window.prompt(t("링크 복사", "リンクをコピー"), address);
    if (navigator.clipboard)
      navigator.clipboard.writeText(address).then(done, show);
    else show();
  } else if (d.mode) go(d.mode, s.q, true);
  else if (d.preset) $("#quick-score input").value = d.preset;
  else if (d.shortcut)
    go(
      "eju",
      "",
      false,
      d.shortcut === "exam" ? { exam: "any" } : { kind: d.shortcut },
    );
  else if (d.indicator) {
    s.indicator = d.indicator;
    s.page = 1;
    results();
    update(true);
  } else return false;
  return true;
}
window.addEventListener(
  "scroll",
  () => {
    const button = $(".back-to-top");
    if (button && button.hidden !== window.scrollY <= 420)
      button.hidden = window.scrollY <= 420;
  },
  { passive: true },
);
document.addEventListener("change", (e) => {
  if (e.target.matches("[data-indicator-select]"))
    return shellAction({ indicator: e.target.value }, e.target);
  if (!e.target.matches("[data-metrics]")) return;
  s.metrics = e.target.checked ? (isUniversity() ? "scored" : "") : "all";
  if (s.metrics === "all" || ["bf", "scored"].includes(s.band)) s.band = "";
  s.page = 1;
  results();
  update();
});
document.addEventListener("submit", (e) => {
  if (e.target.id !== "quick-score") return;
  e.preventDefault();
  plan.draft.jp = e.target.elements.jp.value;
  go("score", s.tab === "eju" ? s.q : "", true);
  runPlan($("#score-form"));
});
function dismissMenu() {
  const menu = $("#menu-panel");
  if (!menu || menu.hidden) return;
  menu.hidden = true;
  $('[data-act="menu"]').setAttribute("aria-expanded", "false");
}
document.addEventListener("click", (e) => {
  if (!e.target.closest("#menu-panel,[data-act=menu]")) dismissMenu();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && $("#menu-panel") && !$("#menu-panel").hidden) {
    e.preventDefault();
    dismissMenu();
  }
});

function campusInfo(u) {
  const profile = u.profile;
  if (!profile) return "";
  const L = accountText;
  function address(place) {
    const text = "〒" + place.postalCode + " " + place.address;
    return link(
      "https://www.google.com/maps/search/?api=1&query=" +
        encodeURIComponent(place.address),
      text,
    );
  }
  const places = [
    ...new Map(
      profile.campuses.map((c) => [c.label + "|" + c.address, c]),
    ).values(),
  ];
  return `<details class="campus"><summary>${icon("pin", 16)}${L("학교 주소와 캠퍼스", "大学所在地とキャンパス", "School and campus locations", "学校地址与校区")} ${icon("down", 16)}</summary>
 <p>${L("등록 주소", "登録住所", "Registered address", "注册地址")} · ${link(profile.source, "文部科学省 2026.05")}<br>${address(profile)}</p>
 ${profile.capacity ? `<p>${L("학부 입학 정원", "学部入学定員", "Undergraduate intake", "本科招生名额")} <b>${count(profile.capacity)}</b> · ${link(profile.campusSource, "文部科学省 2025")}</p>` : ""}
 ${
   places.length
     ? `<div>${link(profile.campusSource, L("2025학년도 학부·캠퍼스 소재지", "2025年度 学部・キャンパス所在地", "2025 faculty and campus addresses", "2025 年学部及校区地址"))}
 ${places.map((c) => `<p>${h(c.label)}<br>${address(c)}</p>`).join("")}</div>`
     : ""
 }</details>`;
}
