"use strict";

function directoryHeader() {
  const L = accountText;
  return `<div class="section-top"><div class="directory-heading">
 <div><h1>${L("전국 대학 찾기", "全国の大学を探す", "Find universities", "查找全国大学")}</h1>
 <p>${L("궁금한 대학의 정보와 학과별 입시결과를 한눈에.", "大学情報と学科別入試結果を一覧で確認。", "Compare university profiles and admission results by program.", "查看大学信息与各专业录取结果。")}</p></div>
 <a href="${pageHref("foundations")}" data-nav="foundations" class="directory-foundations">${L("학교법인별 대학 보기", "設置者から探す", "View operators", "按举办者查看")}${icon("arrow", 16)}</a></div>
 <div class="ranking-tabs ju-school-tabs">${navLinks(["directory", "saved", "compare"], s.tab)}</div>
 ${s.tab === "compare" ? "" : searchBox()}</div>`;
}
function schoolMeta(u) {
  return `<span class="school-meta"><span class="tag t${types.indexOf(u.type)}">${type(u.type)}</span><span>·</span>${pref(u.pref)}</span>`;
}
function entryAnchor(u, caption, panel = "past") {
  return `<a data-open="${u.id}" data-admission-panel="${panel}" href="${h(schoolHref(u, panel))}">${caption}${icon("right", 14)}</a>`;
}
function universityCard(u, matches) {
  const L = accountText;
  return `<article class="school-card directory-card"><a href="${schoolHref(u)}" class="profile school ju-school-profile" data-open="${u.id}">${universityMark(u)}<div><h2>${name(u)}</h2><small>${sub(u)}</small></div></a>
 <div class="ju-school-meta">${schoolMeta(u)}<strong>${t("평균 편차치", "平均偏差値")} ${average(u)}</strong></div>
 ${matches?.length ? `<div class="school-matches">${unitHint(u, matches)}</div>` : ""}
 <div class="ju-school-footer">${entryAnchor(u, L("모집단위", "募集単位", "Programs", "招生专业") + " " + count(u.units.length), "major")}${actions(u)}</div></article>`;
}
function browseUniversities() {
  const hits = new Map(),
    items = find(hits),
    n = items.length;
  s.page = Math.min(s.page, Math.max(1, Math.ceil(n / 20)));
  const subset = items.slice((s.page - 1) * 20, s.page * 20);
  return `${filters()}<div class="ju-school-count"><p>${lang === "ko" ? "총 " : ""}<b>${count(n)}</b>${accountText("개 대학", "校", " universities", " 所大学")}</p>
 ${s.type || s.pref || s.sort || s.q || s.group ? `<button data-act="reset">${t("초기화", "リセット")}</button>` : ""}</div>
 ${n ? `<div class="school-grid">${subset.map((u) => universityCard(u, hits.get(u.id))).join("")}</div>${pagination(n)}` : `<div class="empty">${s.tab === "saved" && !fav.size ? t("하트를 눌러 관심 대학을 저장하세요.", "ハートで大学を保存できます。") : t("조건에 맞는 결과가 없어요.", "条件に一致する結果がありません。")}</div>`}`;
}
function exploreSchools() {
  return `<section class="browse"><div><h2>${t("대학 둘러보기", "大学を探す")}</h2><a data-nav="directory" href="${pageHref("directory")}">${accountText("전체 대학 보기", "すべての大学", "All schools", "全部大学")}${icon("arrow", 17)}</a></div>
 <div class="home-school-grid">${db
   .slice(0, 6)
   .map(
     (u) =>
       `<a class="home-school" data-open="${u.id}" href="${schoolHref(u)}">${universityMark(u)}<strong>${name(u)}</strong><small>${pref(u.pref)}</small></a>`,
   )
   .join("")}</div></section>`;
}
function sharedSchools(favoritesOnly) {
  const selected = new Set();
  for (const id of (s.ids || "").split(",")) {
    if (map.has(id) && (!favoritesOnly || fav.has(id))) selected.add(id);
    if (selected.size === 3) break;
  }
  return selected;
}
function workspaceIds() {
  return sharedSchools(true);
}
function comparisonIds() {
  if (s.tab === "workspace") return workspaceIds();
  return s.ids ? sharedSchools(false) : comp;
}
function comparePicker() {
  const label = accountText(
    "대학명으로 검색해 비교에 추가",
    "大学名で検索して比較に追加",
    "Find a university to add",
    "搜索大学并添加对比",
  );
  return `<div class="compare-picker"><label>${icon("search")}<input id="compare-search" type="search" maxlength="100" autocomplete="off" placeholder="${label}" aria-label="${label}" aria-controls="compare-options"></label><div id="compare-options" aria-live="polite"></div></div>`;
}

function compareOptions(value) {
  if (!clean(value)) return "";
  const query = unitQuery(value),
    selected = comparisonIds();
  const matches = db
    .filter(
      (u) =>
        !selected.has(u.id) &&
        query.some((words) => words.every((w) => schoolMatches(u, w))),
    )
    .slice(0, 6);
  if (!matches.length)
    return `<p>${accountText("추가할 수 있는 대학이 없어요.", "追加できる大学はありません。", "No more matching schools.", "没有可添加的大学。")}</p>`;
  return matches
    .map(
      (u) =>
        `<button data-comp="${u.id}">${universityMark(u)}<span>${name(u)}<small>${sub(u)}</small></span>${icon("plus")}</button>`,
    )
    .join("");
}

function comparePrograms(chosen) {
  if (!clean(s.q || "")) return "";
  const query = unitQuery(s.q);
  const none = accountText("일치 없음", "該当なし", "No match", "无匹配项");
  return `<tr><th scope="row">${accountText("학과별 편차치", "学科別偏差値", "Program scores", "专业偏差值")}<small> 2027</small></th>${chosen
    .map((u) => {
      const matches = u.units.filter((p) => unitMatches(u, p, query));
      const links = matches
        .map((p) => {
          const caption = p.majorJa ? `<small>${unitFaculty(p)}</small>` : "";
          const url = schoolHref(u, "major", { unit: String(p.index) });
          return `<a class="compare-program" href="${h(url)}"${unitButton(u, p)}>${caption}${unitName(p)}<b>${num(p.score)}</b></a>`;
        })
        .join("");
      return `<td>${links || `<small>${none}</small>`}</td>`;
    })
    .join("")}</tr>`;
}

function compareOverview(chosen) {
  const L = accountText;
  const rows = [
    [t("전국 순위", "全国順位"), (u) => u.rank ?? "–"],
    [t("평균 편차치", "平均偏差値"), average],
    [t("편차치 범위", "偏差値帯"), band],
    [
      L(
        "편차치 공개 / 전체",
        "偏差値あり / 全体",
        "Scored / total programs",
        "有偏差值 / 全部专业",
      ),
      (u) =>
        entryAnchor(u, count(u.count) + " / " + count(u.units.length), "major"),
    ],
    [
      L("유학생 전형", "留学生入試", "Int’l entries", "留学生招生"),
      (u) =>
        u.cuts.length ? entryAnchor(u, count(u.cuts.length), "cuts") : "–",
    ],
    [
      indicatorOptions()["capacity"][0],
      (u) => (u.profile?.capacity ? count(u.profile.capacity) : "–"),
    ],
    ...comparisonFields(),
  ];
  const placeholder = L(
    "학과를 입력해 편차치 비교",
    "学科名から偏差値を比較",
    "Compare scores by program",
    "搜索专业比较偏差值",
  );
  return `<details class="compare-overview" ${s.q || matchMedia("(max-width: 900px)").matches ? "open" : ""}><summary>${icon("compare")}${L("한눈에 비교", "比較一覧", "Compare at a glance", "对比一览")}${icon("down", 16)}</summary>
  <label class="compare-subject">${icon("search", 16)}<input type="search" id="compare-subject" maxlength="80" aria-label="${placeholder}" placeholder="${placeholder}" autocomplete="off" value="${h(s.q)}"></label>
  <table><thead><tr><th scope="col">${L("비교 항목", "項目", "Metric", "比较项")}</th>${chosen.map((u) => `<th scope="col"><a data-open="${u.id}" href="${schoolHref(u)}">${name(u)}</a></th>`).join("")}</tr></thead>
  <tbody id="compare-programs" aria-live="polite">${comparePrograms(chosen)}</tbody>
  <tbody>${rows.map(([title, value]) => `<tr><th scope="row">${title}</th>${chosen.map((u) => `<td>${value(u)}</td>`).join("")}</tr>`).join("")}</tbody></table>
  <small>${L("– 자료 미수록 · BF 편차치 산출 불가", "– 未収録 · BF 偏差値算出不可", "– No data · BF No numerical score", "– 暂无数据 · BF 无法计算偏差值")}</small></details>`;
}

function compare() {
  const L = accountText,
    workspace = s.tab === "workspace";
  if (workspace && !accountUser())
    return `<div class="ju-comparison-empty"><a href="${h(pageHref("login", { next: "/mypage/compare/" }))}" data-nav="login" data-next="/mypage/compare/">${L("로그인하고 비교하기", "ログインして比較", "Sign in to compare", "登录后对比")}</a></div>`;
  const ids = comparisonIds(),
    chosen = Array.from(ids, (id) => map.get(id));
  const picker = workspace
    ? `<div class="favorite-picker">${[...fav]
        .filter((id) => map.has(id))
        .map(
          (id) =>
            `<button data-comp="${id}" aria-pressed="${ids.has(id)}">${icon(ids.has(id) ? "check" : "plus", 15)}${name(map.get(id))}</button>`,
        )
        .join("")}</div>`
    : chosen.length < 3
      ? comparePicker()
      : "";
  if (!chosen.length)
    return (
      picker +
      `<div class="ju-comparison-empty"><p>${L("비교할 대학을 2~3곳 골라 주세요.", "比較したい大学を2〜3校選んでください。", "Choose two or three universities to compare.", "请选两至三所大学进行对比。")}</p><a data-nav="directory" href="${pageHref("directory")}">${L("대학 고르기", "大学を選ぶ", "Choose universities", "选择大学")} →</a></div>`
    );
  return (
    picker +
    `<div class="ju-comparison"><div class="ju-comparison-tools"><strong>${L("선택한 대학", "選択した大学", "Selected", "已选大学")} <span>${chosen.length} / 3</span></strong>
 ${chosen.length > 1 && !workspace && location.protocol !== "file:" ? `<button class="compare-copy" data-act="copy-compare">${icon("link", 16)}${L("비교 링크 복사", "比較リンクをコピー", "Copy link", "复制对比链接")}</button>` : ""}
 ${!workspace ? `<button data-act="clear-comp">${icon("reset", 14)}${t("초기화", "リセット")}</button>` : ""}</div>
 ${chosen.length > 1 ? compareOverview(chosen) : ""}
 <div class="ju-comparison-list">${chosen
   .map(
     (u) => `<article class="ju-comparison-card comp">
 <div class="ju-comparison-top"><a href="${schoolHref(u)}" data-open="${u.id}" class="ju-comparison-title">${universityMark(u)}<div><h2>${name(u)}</h2><p>${schoolMeta(u)}</p></div></a><button data-comp="${u.id}" aria-label="${name(u)} ${t("비교에서 삭제", "削除")}">${icon("close")}</button></div>
 <dl class="ju-comparison-metrics"><div><dt>${t("전국 순위", "全国順位")}</dt><dd>${u.rank ?? "–"}</dd></div><div><dt>${t("평균 편차치", "平均偏差値")}</dt><dd>${average(u)}</dd></div></dl>
 <div class="ju-comparison-cut"><h3>${t("편차치 범위", "偏差値帯")} <span>2027</span></h3><dl><div><dt>${L("학과별", "学科別", "Programs", "专业")}</dt><dd>${band(u)}</dd></div><div>${entryAnchor(u, L("모집단위", "募集単位", "Programs", "招生专业") + " " + u.units.length, "major")}</div></dl></div>
 <div class="ju-comparison-cut"><h3>${label("eju")}<span>${count(u.cuts.length)}</span></h3>${u.cuts.length ? entryAnchor(u, L("출원 기준과 본고사", "出願基準・個別試験", "Application criteria", "申请条件"), "cuts") : "–"}</div>
 ${comparisonIndicators(u)}
 <div class="ju-comparison-detail">${entryAnchor(u, L("학과별 입시결과 보기", "学科別入試結果", "Results by program", "查看专业录取结果"))}</div>
 </article>`,
   )
   .join("")}</div></div>`
  );
}
function comparisonFields() {
  const labels = indicatorOptions();
  return [
    "employment-rate",
    "graduate-rate",
    "students-per-faculty",
    "average-tuition",
  ].map((id) => {
    const [label, readValue] = labels[id];
    const title =
      lang === "en" && id === "employment-rate" ? "Employed" : label;
    const heading = `<a data-indicator="${id}" href="${pageHref("indicators", { indicator: id })}">${title} <small>${id === "average-tuition" ? "2025" : "2026"}</small></a>`;
    const format = (u) => {
      const value = readValue(u);
      if (value == null) return "–";
      if (id === "average-tuition") return tuitionLabel(u);
      return id.endsWith("rate") ? value.toFixed(2) + "%" : count(value);
    };
    return [heading, format];
  });
}
function comparisonIndicators(u) {
  return `<div class="ju-comparison-cut"><h3>${label("indicators")}</h3><div class="compare-official">${comparisonFields()
    .map(
      ([heading, value]) => `<div>${heading}<strong>${value(u)}</strong></div>`,
    )
    .join(
      "",
    )}</div><small>${accountText("– 자료 미수록", "– 未収録", "– No data", "– 暂无数据")}</small></div>`;
}
function operatorHeader() {
  const L = accountText;
  return `<div class="section-top"><div class="crumb"><a href="${pageHref("directory")}" data-nav="directory">${t("대학 찾기", "大学を探す")}</a> / ${label("foundations")}</div>
 <h1>${L("일본 대학 설립 법인·기관", "大学の設置者一覧", "University operators in Japan", "日本大学举办者")}</h1>
 <p>${L("문부과학성의 2025년도 대학 목록에서 확인한 설립 주체별로 정리했어요.", "文部科学省の令和7年度全国大学一覧に基づく設置者別の一覧です。", "Grouped by the operator recorded in the 2025 MEXT directory.", "按文部科学省 2025 年大学名录中的举办者分组。")} ${link("https://www.mext.go.jp/a_menu/koutou/ichiran/mext_00050.html", "文部科学省")}</p>
 ${searchBox()}</div>`;
}
function operatorList() {
  const L = accountText;
  const groups = new Map();
  const tracked = db.filter((u) => u.profile?.operator);
  for (const u of tracked) {
    if ((s.type && u.type !== s.type) || (s.pref && u.pref !== s.pref))
      continue;
    const op = u.profile.operator;
    if (!groups.has(op)) groups.set(op, []);
    groups.get(op).push(u);
  }
  const query = clean(s.q);
  const items = [...groups]
    .filter(
      ([op, schools]) =>
        (s.category !== "multi" || schools.length > 1) &&
        (!query ||
          clean(op).includes(query) ||
          schools.some((u) => u._name.includes(query))),
    )
    .sort(
      (a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0], "ja"),
    );
  const n = items.length;
  s.page = Math.min(s.page, Math.max(1, Math.ceil(n / 20)));
  return `<div class="operator-filters"><div class="phases">${["", ...types].map((v) => `<button data-type="${v}" aria-pressed="${v === s.type}">${v ? type(v) : t("전체", "すべて")} (${tracked.filter((u) => !v || v === u.type).length})</button>`).join("")}</div>
 <div class="phases"><button data-category="" aria-pressed="${!s.category}">${t("전체", "すべて")}</button><button data-category="multi" aria-pressed="${s.category === "multi"}">${L("2개교 이상", "2校以上", "2+ schools", "至少两所")}</button></div></div>
 <div class="ju-school-count"><p><b>${n}</b> ${L("개 설립 주체", "設置者", "operators", "个举办者")} · ${items.reduce((t, x) => t + x[1].length, 0)} ${label("directory")}</p><button data-act="reset">${t("초기화", "リセット")}</button></div>
 <div class="operators">${
   items
     .slice((s.page - 1) * 20, s.page * 20)
     .map(
       ([op, schools]) =>
         `<section><h2>${h(op)} <small>${schools.length}</small></h2>${schools.map((u) => `<div class="operator-row">${base(u)}<div>${schoolMeta(u)}<span>${t("평균 편차치", "平均偏差値")} <b>${average(u)}</b></span></div>${entryAnchor(u, L("학과별 입결", "入試結果", "Admissions", "录取结果"))}${actions(u)}</div>`).join("")}</section>`,
     )
     .join("") ||
   `<div class="empty">${t("조건에 맞는 결과가 없어요.", "条件に一致する結果がありません。")}</div>`
 }</div>${pagination(n)}`;
}

function tuitionLabel(u) {
  if (!u.tuition) return "–";
  const { low, high } = u.tuition;
  return "¥" + count(low) + (low === high ? "" : "–" + count(high));
}

function publicIndicatorNote(key) {
  const L = accountText;
  if (key === "average-tuition")
    return (
      L(
        "2025년 일본 공립대 주간 학부의 연간 수업료입니다. 입학금과 전형료는 제외하며 학과별 차이가 있으면 범위를 표시하고 최저액이 낮은 순으로 정렬합니다.",
        "2025年度の公立大学昼間部の年間授業料。入学料・検定料を除き、学科差がある場合は範囲を示し、最低額の昇順で掲載します。",
        "Annual tuition for public daytime undergraduate programs in 2025, excluding admission and application fees. Ranges are sorted by the lower amount, lowest first.",
        "2025年公立大学日制本科年学费，不含入学金及报名费。不同专业学费以范围显示，按最低额升序排列。",
      ) +
      " " +
      link(
        "https://www.mext.go.jp/a_menu/koutou/kouritsu/detail/20260309-ope_dev02-1.pdf",
        "文部科学省",
      )
    );
  const note = {
    "employment-rate": L(
      "학부 졸업자 중 취업자의 비율입니다. 구직자 기준 취업률과 다릅니다. 진학과 취업을 병행한 사람도 포함합니다.",
      "学部卒業者に占める就職者の割合です。就職希望者を分母とする就職率とは異なり、進学者のうち就職している者を含みます。",
      "Employed graduates as a share of all undergraduate graduates, including those also in further education. The denominator includes graduates who did not seek work.",
      "就业人数占全体本科毕业生的比例，包含同时升学和就业者。分母包括未求职者。",
    ),
    "graduate-rate": L(
      "학부 졸업자 중 대학원 연구과에 진학한 비율입니다. 취업자와 일부 겹칠 수 있습니다.",
      "学部卒業者のうち大学院研究科への進学者の割合。就職者と重複する場合があります。",
      "Share of undergraduate graduates who advanced to graduate school. Some also work.",
      "本科毕业生中升入研究生院的比例，可能与就业人数重叠。",
    ),
    "students-per-faculty": L(
      "대학원·비학위과정 등을 포함한 학생 수를 본무 교원 수로 나눴습니다. 부속병원·연구소 소속 교원이 포함될 수 있으며 학생 수가 적은 순입니다.",
      "大学院生・非正規生等を含む学生数を本務教員数で割った値です。附属病院・研究所の教員を含む場合があります。少ない順です。",
      "Students including graduate and non-degree students per primary faculty member, lowest first. Faculty may include affiliated hospital and research staff.",
      "含研究生和非学位学生的学生总数除以本务教师人数，从低到高排列。可能包含附属医院和研究所教师。",
    ),
  }[key];
  if (!note) return "";
  return (
    L(
      "2026년 국립·공립대 조사 기준입니다. ",
      "2026年度の国公立大学の調査です。",
      "2026 survey of national and public universities. ",
      "2026年国公立大学调查。",
    ) +
    note +
    " " +
    link("https://portal.niad.ac.jp/ptrt/r08.html", "NIAD-QE")
  );
}

function indicatorOptions() {
  const L = accountText;
  return {
    "employment-rate": [
      L("취업자 비율", "就職者割合", "Employment", "就业占比"),
      (u) => u.profile?.metrics?.employmentRate,
    ],
    "average-tuition": [
      L("연간 수업료", "年間授業料", "Tuition", "年学费"),
      (u) => u.tuition?.low,
    ],
    "graduate-rate": [
      L("대학원 진학률", "大学院進学率", "Further study", "升研率"),
      (u) => u.profile?.metrics?.gradSchoolRate,
    ],
    "students-per-faculty": [
      L("교원당 학생 수", "教員当たり学生数", "Students per faculty", "生师比"),
      (u) => u.profile?.metrics?.studentFacultyRatio,
    ],
    capacity: [
      L("입학 정원", "入学定員", "Intake", "招生名额"),
      (u) => u.profile?.capacity,
    ],
    units: [t("모집단위 수", "募集単位数"), (u) => u.units.length],
    faculties: [
      t("학부 수", "学部数"),
      (u) => new Set(u.units.map((p) => p.facultyJa)).size,
    ],
    admissions: [
      L("유학생 전형", "留学生入試", "International", "留学生招生"),
      (u) => u.cuts.length,
    ],
    exams: [
      L("본고사 정보", "個別試験", "Exams", "校内考试"),
      (u) => u.cuts.filter((c) => c.exams?.length).length,
    ],
    campuses: [
      L("캠퍼스 소재지", "所在地", "Locations", "校区地址"),
      (u) => new Set((u.profile?.campuses || []).map((c) => c.address)).size,
    ],
    spread: [
      L("편차치 폭", "偏差値幅", "Score range", "偏差值极差"),
      (u) => (u.count ? +(u.hi - u.lo).toFixed(1) : null),
    ],
  };
}
function indicatorKey() {
  return Object.hasOwn(indicatorOptions(), s.indicator)
    ? s.indicator
    : "capacity";
}
function rankHeader() {
  const L = accountText,
    key = indicatorKey();
  const indicator = s.tab === "indicators",
    items = indicatorOptions();
  const edition =
    s.tab === "rank" || s.tab === "groups"
      ? "2027"
      : indicator && ["capacity", "campuses", "average-tuition"].includes(key)
        ? "2025"
        : indicator &&
            [
              "graduate-rate",
              "employment-rate",
              "students-per-faculty",
            ].includes(key)
          ? "2026"
          : "";
  const links = Object.entries(items).map(
    ([k, [title]]) =>
      `<a href="${h(pageHref("indicators", { indicator: k }))}" ${k === "capacity" ? 'data-nav="indicators"' : ""} data-indicator="${k}" ${indicator && key === k ? 'aria-current="page"' : ""}>${title}</a>`,
  );
  const primaryCount = 6;
  const extra = indicator && Object.keys(items).indexOf(key) >= primaryCount;
  return `<div class="section-top rank-page-header">
 <div class="rank-title"><h1>${t("대학 순위", "大学順位")}</h1>${edition ? `<small>${edition}${L("학년도", "年度", "", "年度")}</small>` : ""}</div>
 <div class="ranking-tabs rank-sections">${navLinks(["rank", "preference", "groups"], s.tab)}
 <div class="rank-indicators">${links.slice(0, primaryCount).join("")}</div>
 <details class="rank-more-menu"><summary class="${indicator ? "selected" : ""} ${extra ? "extra" : ""}"><span class="metric-small">${indicator ? items[key][0] : L("대학 지표", "大学指標", "Indicators", "大学指标")}</span><span class="metric-wide">${extra ? items[key][0] : L("더보기", "もっと見る", "More", "更多")}</span>${icon("down", 14)}</summary><div><div class="metric-small">${links.slice(0, primaryCount).join("")}</div>${links.slice(primaryCount).join("")}</div></details></div>
 ${s.tab === "preference" ? "" : searchBox()}</div>`;
}
function rankPage() {
  const L = accountText;
  const metric = s.tab === "indicators",
    key = indicatorKey();
  const [title, value] = metric
    ? indicatorOptions()[key]
    : [
        scoreLabel(),
        (u) => (["lo", "hi"].includes(s.sort) ? u[s.sort] : u.avg),
      ];
  const columns = [
    t("순위", "順位"),
    t("대학명", "大学名"),
    t("설립 · 지역", "設置・地域"),
    title,
    L("상세 보기", "詳細", "Details", "详情"),
    t("관심 · 비교", "保存・比較"),
  ];
  const hits = new Map(),
    ranks = new Map();
  let items = find(hits);
  const ranked = items.filter((u) => u.rank != null);
  const rankedOnly = !metric && s.metrics === "ranked";
  const rankFilter =
    !metric && (rankedOnly || ranked.length < items.length)
      ? `<label class="rank-only"><input type="checkbox" data-ranked ${rankedOnly ? "checked" : ""}>${L("순위가 있는 대학만", "順位のある大学のみ", "Ranked schools only", "仅显示有排名的大学")} <b>${count(ranked.length)} / ${count(items.length)}</b></label>`
      : "";
  if (rankedOnly) {
    items = ranked;
    for (const id of hits.keys()) if (map.get(id).rank == null) hits.delete(id);
  }
  const publicNote = metric ? publicIndicatorNote(key) : "";
  const direction = ["average-tuition", "students-per-faculty"].includes(key)
    ? 1
    : -1;
  if (metric) {
    db.map(value)
      .filter((v) => v != null && (v > 0 || key === "spread" || publicNote))
      .sort((a, b) => direction * (a - b))
      .forEach((v, i) => {
        if (!ranks.has(v)) ranks.set(v, i + 1);
      });
    items = items
      .filter((u) => ranks.has(value(u)))
      .sort((a, b) => direction * (value(a) - value(b)));
  }
  const n = items.length,
    top = metric ? Math.max(1, ...ranks.keys()) : 80;
  s.page = Math.min(s.page, Math.max(1, Math.ceil(n / 20)));
  const subset = items.slice((s.page - 1) * 20, s.page * 20);
  const row = (u) => {
    const pos = metric ? ranks.get(value(u)) : u.rank;
    const number = value(u),
      score = metric
        ? key === "average-tuition"
          ? tuitionLabel(u)
          : ["employment-rate", "graduate-rate"].includes(key)
            ? number.toFixed(2) + "%"
            : count(number)
        : ["hi", "lo"].includes(s.sort)
          ? num(number)
          : average(u);
    const detail = ["hi", "lo"].includes(s.sort)
      ? t("평균 ", "平均 ") + average(u)
      : band(u);
    const high =
      number == null
        ? 0
        : metric
          ? (number / top) * 100
          : Math.max(0, Math.min(100, (number - 35) * 2.5));
    const matching = hits.get(u.id);
    return `<tr class="line"><td class="rank-order"><b class="rank" data-rank="${pos}">${pos || "–"}</b></td>
   <th scope="row"><a class="school rank-school" href="${schoolHref(u)}" data-open="${u.id}">${universityMark(u)}<span><strong>${name(u)}</strong><small>${sub(u)}</small><span class="rank-mobile-info">${type(u.type)} · ${pref(u.pref)}</span></span></a></th>
   <td class="rank-area">${schoolMeta(u)}</td>
   <td class="rank-score"><a class="scores" data-open="${u.id}" data-admission-panel="${metric ? "overview" : "major"}" href="${schoolHref(u, metric ? "overview" : "major")}"><span class="rank-score-caption">${title}</span>
   <span class="rank-value"><strong>${score}</strong></span>
   ${number == null ? "" : `<span class="rank-scale" aria-hidden="true"><span style="left:${high}%"></span></span>${metric ? "" : `<small>${detail}</small>`}`}</a></td>
   <td class="rank-visit"><div class="rank-actions">${entryAnchor(u, metric ? L("대학 정보", "大学情報", "Overview", "大学信息") : L("학과별 입결", "学科別入試", "Admissions", "录取结果"), metric ? "overview" : "past")}${actions(u)}</div></td></tr>
   ${matching?.length ? `<tr class="rank-note"><td colspan="5">${unitHint(u, matching)}</td></tr>` : ""}`;
  };
  const caption =
    publicNote ||
    (metric
      ? ["capacity", "campuses"].includes(key)
        ? (key === "capacity"
            ? L(
                "학부 주·야간 입학 정원의 합계입니다. 편입·대학원·통신 과정은 제외합니다.",
                "昼夜の学部入学定員の合計。編入・大学院・通信を除きます。",
                "Undergraduate intake excluding transfers, graduate and distance programs.",
                "日夜间本科招生名额合计，不含插班、研究生及函授。",
              )
            : L(
                "공개된 학부·캠퍼스 주소 중 중복을 제외한 수입니다.",
                "学部・キャンパス所在地の重複を除いた件数。",
                "Distinct published faculty and campus addresses.",
                "去重后的学部和校区地址数。",
              )) +
          " " +
          link(
            "https://www.mext.go.jp/a_menu/koutou/ichiran/mext_00050.html",
            "文部科学省",
          )
        : L(
            "J-unirank 수록 자료 기준입니다. 자료가 없는 대학은 제외합니다.",
            "収録資料に基づき、未収録の大学は除外します。",
            "Based on available J-unirank data. Schools without data are excluded.",
            "基于已收录的数据，未收录的大学除外。",
          )
      : t(
          "전국 순위는 전체 모집단위의 평균 편차치 기준이에요. 검색하거나 정렬해도 순위는 유지돼요.",
          "全国順位は募集単位の平均偏差値に基づき、絞り込み・並べ替え後も変わりません。",
        ));
  const reset =
    rankedOnly ||
    s.type ||
    s.q ||
    s.pref ||
    s.sort ||
    (s.tab !== "groups" && s.group);
  return `${s.tab === "groups" ? groupChooser() : ""}${filters()}${hits.size && !metric ? unitSummary(items) : ""}
 <div class="resultbar"><div><b>${metric ? title : t("대학 목록", "大学一覧")}</b><strong>${count(n)}</strong>
 ${reset ? `<button class="reset" data-act="reset">${icon("reset", 14)}${t("초기화", "リセット")}</button>` : ""}</div>
 <button data-act="help">${icon("info", 15)}${L("산정 기준", "算出基準", "Method", "计算方法")}</button></div>
 ${rankFilter}${publicNote ? `<p class="ju-official-note">${publicNote}</p>` : ""}
 ${n ? `<div class="rank-sheet ${key === "average-tuition" ? "rank-yen" : ""}"><table><thead class="headings"><tr><th class="rank-order">${columns[0]}</th><th>${columns[1]}</th><th class="rank-area"><span>${columns[2]}</span></th><th class="rank-score">${title}</th><th class="rank-visit"><span>${columns[4]}</span><span>${columns[5]}</span></th></tr></thead><tbody>${subset.map(row).join("")}</tbody></table></div>${pagination(n)}` : `<div class="empty">${t("조건에 맞는 결과가 없어요.", "条件に一致する結果がありません。")}</div>`}
 ${publicNote ? "" : `<p class="note center">${caption}</p>`}`;
}
