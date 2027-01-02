"use strict";
const pageLabels = {
  unit: ["모집단위 상세", "募集単位詳細", "Admission details", "招生详情"],
  workspace: [
    "관심 대학 비교",
    "お気に入りの比較",
    "Compare favorites",
    "收藏对比",
  ],
  foundations: [
    "학교법인별 대학",
    "大学の設置者",
    "University operators",
    "大学举办者",
  ],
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
  history: ["내 투표 기록", "投票履歴", "My voting history", "我的投票记录"],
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
// The two sites share navigation labels and order. Page titles and the
// compact bottom dock can describe the Japanese admissions data separately.
const primaryLabels = {
  major: ["입결 찾기", "入試結果", "Admissions", "录取查询"],
  score: ["내 점수", "成績比較", "Grade Match", "成绩匹配"],
  directory: ["대학", "大学一覧", "Universities", "日本大学"],
  rank: ["대학 순위", "大学順位", "Rankings", "大学排名"],
  ai: ["AI 입결", "AI検索", "AI Search", "AI查分"],
  vs: ["대학 투표", "大学投票", "VS Vote", "大学投票"],
};
const primaryTabs = Object.keys(primaryLabels);
const isHome = () => ["major", "eju"].includes(s.tab);
const activeTab = () =>
  isHome()
    ? "major"
    : rankingTabs.includes(s.tab)
      ? "rank"
      : ["compare", "saved", "foundations", "unit"].includes(s.tab)
        ? "directory"
        : s.tab === "workspace"
          ? "mypage"
          : s.tab === "result"
            ? "vs"
            : s.tab;
function navLinks(items, active = activeTab(), primary = false) {
  return items
    .map((tab) => {
      const shortTabs = {
        directory: "Schools",
        saved: "Saved",
        compare: "Compare",
      };
      const caption =
        lang === "en" && items[0] === "directory" && shortTabs[tab]
          ? shortTabs[tab]
          : primary && primaryLabels[tab]
            ? accountText(...primaryLabels[tab])
            : label(tab);
      const count =
        tab === "compare"
          ? (s.tab === "compare" ? comparisonIds() : comp).size
          : tab === "saved"
            ? fav.size
            : 0;
      const selection =
        tab === "compare" && s.tab === "compare"
          ? { ids: [...comparisonIds()].join(",") }
          : {};
      return `<a href="${h(pageHref(tab, selection))}" data-nav="${tab}" ${active === tab ? 'aria-current="page" class="on"' : ""}>${caption}${count ? ` <b>${count}</b>` : ""}</a>`;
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
          `<a href="${h(pageHref(tab))}" data-nav="${tab}" ${current === tab ? 'aria-current="page" class="on"' : ""}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>${title}</a>`,
      )
      .join("")}</div>`;
}
const languageNames = { ko: "한국어", en: "English", ja: "日本語", zh: "中文" };
function mobileLanguages() {
  const buttons = Object.entries(languageNames).map(
    ([code, title]) =>
      `<button type="button" lang="${code}" data-language="${code}" aria-pressed="${code === lang}" aria-label="${title}" title="${title}">${code === "zh" ? title : code.toUpperCase()}</button>`,
  );
  return `<div class="mobile-nav-lang"><div class="lang-switcher" role="group" aria-label="Language">${buttons.join("")}</div></div>`;
}
function menuLabel(open) {
  return open
    ? accountText("메뉴 닫기", "メニューを閉じる", "Close menu", "关闭菜单")
    : accountText("메뉴 열기", "メニューを開く", "Open menu", "打开菜单");
}
function headerTools() {
  return `${accountHeader()}
    <button type="button" data-act="menu" aria-controls="menu-panel" aria-expanded="false" aria-label="${menuLabel(false)}">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
        <path d="M4 7h16M4 12h16M4 17h16"/><path d="M6 6l12 12M18 6L6 18"/>
      </svg>
    </button>`;
}

// Keep the header outside the replaceable page content. The brand and its
// decoded SVGs stay connected even when the controls change language.
function renderShell() {
  const app = $("#app");
  if (!$(".site-head")) {
    app.insertAdjacentHTML(
      "beforebegin",
      `
      <button class="skip-nav" data-act="skip"></button>
      <header class="site-head"><div class="frame topbar">
        ${logo()}<nav class="primary"></nav><div class="tools"></div>
        <div id="menu-panel" role="navigation" hidden></div>
        <div class="menu-backdrop" aria-hidden="true"></div>
      </div></header>`,
    );
  }
  const head = $(".site-head");
  const localized = head.lang === lang;
  dismissMenu();
  if (!localized) {
    head.lang = lang;
    $(".skip-nav").textContent = accountText(
      "본문 바로가기",
      "本文へ",
      "Skip to content",
      "跳至正文",
    );
    $(".topbar .brand").setAttribute("href", pageHref("major"));
    const menuTitle = accountText(
      "주요 메뉴",
      "メインメニュー",
      "Main menu",
      "主菜单",
    );
    const links = navLinks(primaryTabs, activeTab(), true);
    $(".topbar .primary").setAttribute("aria-label", menuTitle);
    $("#menu-panel").setAttribute("aria-label", menuTitle);
    $(".topbar .primary").innerHTML = links;
    $("#menu-panel").innerHTML = links + mobileLanguages();
    $(".mobile-tabs")?.remove();
    head.insertAdjacentHTML("beforeend", mobileDock());
    $(".back-to-top")?.remove();
    $(".site-footer")?.remove();
    app.insertAdjacentHTML("afterend", footer());
  }
  const tools = $(".topbar .tools");
  const user = accountUser();
  const role = user?.admin ? "admin" : user ? "member" : "guest";
  if (!localized || tools.dataset.role !== role) {
    tools.dataset.role = role;
    tools.innerHTML = headerTools();
  }
  const current = activeTab();
  for (const link of document.querySelectorAll(
    ".topbar .primary a, .tools [data-nav], #menu-panel a, .mobile-tabs a, .footer-links a",
  )) {
    const active =
      link.dataset.nav === (link.closest(".footer-links") ? s.tab : current);
    link.classList.toggle("on", active);
    if (active) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  app.innerHTML = pageShell();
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
  if (rankingTabs.includes(s.tab)) return rankHeader();
  if (["directory", "saved", "compare"].includes(s.tab))
    return directoryHeader();
  if (s.tab === "foundations") return operatorHeader();
  if (s.tab === "workspace")
    return `<div class="section-top directory-heading"><h1>${label("workspace")}</h1><a href="${pageHref("mypage")}" data-nav="mypage">${label("mypage")} →</a></div>`;
  if (s.tab !== "score") return "";
  return `<div class="section-top comparison-intro"><h1>${t("내 점수로 대학 찾기", "成績で大学を探す")}</h1>
  <p>${t("EJU와 어학 성적을 학부별 출원 기준과 비교하세요.", "EJU・語学成績を学部ごとの出願基準と比較できます。")}</p>${searchBox()}</div>`;
}
function quickLinks() {
  const links = [
    ["rank", t("전체 대학 편차치 순위", "全大学の偏差値ランキング")],
    ["rank", t("국립대 편차치 순위", "国立大学の偏差値ランキング"), "国立"],
    ["rank", t("공립대 편차치 순위", "公立大学の偏差値ランキング"), "公立"],
    ["rank", t("사립대 편차치 순위", "私立大学の偏差値ランキング"), "私立"],
    ["score", t("내 점수로 학과 찾기", "成績で学科を探す")],
    ["preference", t("전체 대학 선호도 순위", "全大学人気ランキング")],
    ["vs", t("대학 1:1 선호도 투표", "大学1対1投票")],
  ];
  const items = links.map(([tab, title, owner]) => {
    const href = pageHref(tab, { type: owner });
    const action = owner ? `data-shortcut="${owner}"` : `data-nav="${tab}"`;
    return `<li><a href="${h(href)}" ${action}>
      <span>${title}</span><span class="quick-arrow" aria-hidden="true">›</span>
    </a></li>`;
  });
  return `<aside class="rail"><nav class="quick-links" aria-labelledby="quick-heading">
    <div class="quick-head"><strong id="quick-heading">${t("빠른 입결 탐색", "クイック入試検索")}</strong><span>2027</span></div>
    <ul>${items.join("")}</ul>
  </nav></aside>`;
}
function footer() {
  return `<button class="back-to-top" data-act="top" aria-label="${accountText("맨 위로 이동", "トップへ戻る", "Back to top", "返回顶部")}" ${window.scrollY > 420 ? "" : "hidden"}>
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg></button>
 <footer class="site-footer">
 <div class="frame foot"><div>${logo()}<p>${accountText("일본 대학 입시정보를 한곳에서", "日本の大学入試情報をひとつに", "Explore university admissions in Japan", "一站式了解日本大学招生信息")}</p>
 <label>${icon("globe", 16)}<select class="language footer-language" aria-label="Language">${Object.entries(languageNames)
   .map(
     ([k, v]) =>
       `<option value="${k}" ${k === lang ? "selected" : ""}>${v}</option>`,
   )
   .join("")}${location.protocol === "file:" ? "" : `<option value="auto">${accountText("자동 (접속 국가)", "自動（国・地域）", "Auto (country)", "自动（所在地区）")}</option>`}</select></label></div>
 <div><div class="footer-links">${navLinks([...primaryTabs, "mypage", "privacy", "terms"], s.tab, true)}</div>
 <p>${accountText("학과별 편차치는 예상치입니다. 최종 지원 전 대학별 모집요강을 확인하세요.", "偏差値は予想値です。出願前に各大学の募集要項をご確認ください。", "Scores are estimates. Check official requirements before applying.", "偏差值为预测值，请在申请前查看各大学的招生简章。")}<br>
 <button data-act="help">${t("데이터 출처 및 산정 기준", "データ出典・算出方法")}</button></p></div></div>
 <div class="frame foot-bottom"><span>© J-unirank</span><span>${accountText("2026 입시결과 · 2027 예상 편차치", "2026 入試結果 · 2027 予想偏差値", "2026 results · 2027 forecasts", "2026 录取结果 · 2027 预测偏差值")}</span></div></footer>`;
}
function pageShell() {
  const rail =
    !accountTabs.includes(s.tab) && !["ai", "workspace"].includes(s.tab);
  return `<div class="frame layout route-${s.tab} ${isUniversity() || s.tab === "unit" ? "university" : ""} ${rail ? "with-rail" : "solo"} ${isHome() ? "landing" : ""}"><main id="main" tabindex="-1" class="${isUniversity() ? "" : ["directory", "compare", "saved"].includes(s.tab) ? "ju-directory" : s.tab === "score" ? "comparison-page" : ""}">
 ${isUniversity() ? universityHero(map.get(s.id)) : sectionHeading()}${s.tab === "score" ? scoreForm() : ""}<div id="results"></div>
 </main>${rail ? quickLinks() : ""}</div>
 ${comp.size && !["compare", "workspace"].includes(s.tab) && !accountTabs.includes(s.tab) && !voteTabs.includes(s.tab) && s.tab !== "ai" ? `<button class="compare-bar" data-nav="compare">${icon("compare")}${label("compare")} (${comp.size}/3) ${icon("right", 15)}</button>` : ""}`;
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
function shellAction(d, el) {
  if (d.act === "skip") {
    $("#main").focus();
    return true;
  }
  if (d.act === "top") {
    window.scrollTo({
      top: 0,
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  } else if (d.act === "menu") {
    setMenuOpen($("#menu-panel").hidden);
  } else if (d.act === "copy-school" || d.act === "copy-compare") {
    const target =
      d.act === "copy-compare"
        ? pageHref("compare", { ids: [...comparisonIds()].join(",") })
        : universityUrl();
    const address = new URL(target, location.href).href;
    const done = () => (el.textContent = t("복사 완료", "コピーしました"));
    const show = () => window.prompt(t("링크 복사", "リンクをコピー"), address);
    if (navigator.clipboard)
      navigator.clipboard.writeText(address).then(done, show);
    else show();
  } else if (d.mode) go(d.mode, s.q, true);
  else if (d.preset) $("#quick-score input").value = d.preset;
  else if (d.shortcut) go("rank", "", false, { type: d.shortcut });
  else if (d.indicator) {
    go("indicators", "", false, { indicator: d.indicator });
  } else return false;
  return true;
}
window.addEventListener(
  "scroll",
  () => {
    // Scroll restoration can run before app.js defines the $ helper.
    const button = document.querySelector(".back-to-top");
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
  const fromEju = s.tab === "eju";
  go(
    "score",
    fromEju ? s.q : "",
    true,
    fromEju
      ? {
          exam: s.exam,
          year: scoreYears.includes(s.year) ? s.year : "2027",
        }
      : {},
  );
  runPlan($("#score-form"));
});
function setMenuOpen(open) {
  const toggle = $('[data-act="menu"]');
  $("#menu-panel").hidden = !open;
  toggle.setAttribute("aria-expanded", String(open));
  toggle.setAttribute("aria-label", menuLabel(open));
}
function dismissMenu() {
  if ($("#menu-panel")?.hidden === false) setMenuOpen(false);
}
matchMedia("(max-width: 760px)").addEventListener("change", dismissMenu);
function dismissOutsideMenu(e) {
  if (!e.target.closest("#menu-panel,[data-act=menu]")) dismissMenu();
}
document.addEventListener("click", dismissOutsideMenu);
document.addEventListener("focusin", dismissOutsideMenu);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && $("#menu-panel") && !$("#menu-panel").hidden) {
    e.preventDefault();
    dismissMenu();
    $('[data-act="menu"]').focus();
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
