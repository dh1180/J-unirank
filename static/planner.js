"use strict";

// Each clause is mandatory. Alternatives within a clause are independent.
// Only the scores in the current tab's memory are used, never URL parameters.
const scoreKeys = {
  jp: ["일본어 (작문 제외)", "日本語（記述除く）", 400],
  writing: ["작문", "記述", 50],
  general: ["종합과목", "総合科目", 200],
  physics: ["물리", "物理", 100],
  chemistry: ["화학", "化学", 100],
  biology: ["생물", "生物", 100],
  science: ["이과 2과목", "理科2科目", 200],
  math: ["수학", "数学", 200],
  math1: ["수학 1", "数学1", 200],
  math2: ["수학 2", "数学2", 200],
  toefl: ["TOEFL iBT (120)", "TOEFL iBT (120)", 120],
  toefl6: ["TOEFL iBT (6)", "TOEFL iBT (6)", 6, 0.5, 1],
  toeic: ["TOEIC L&R", "TOEIC L&R", 990],
  ielts: ["IELTS Academic", "IELTS Academic", 9, 0.5],
  jpt: ["JPT", "JPT", 990],
  jlpt: ["JLPT", "JLPT", 5],
  jlptN1: ["JLPT N1", "JLPT N1", 180, 1, 100],
  jlptN2: ["JLPT N2", "JLPT N2", 180, 1, 90],
};
const scienceKeys = ["physics", "chemistry", "biology"];
const plan = { draft: {}, profile: null, expanded: false };
function normalizeScores(data) {
  const values = {};
  for (const [key, [, , max, step = 1, min = 0]] of Object.entries(scoreKeys)) {
    if (data[key] == null || data[key] === "") continue;
    const v = Number(data[key]);
    if (
      !Number.isFinite(v) ||
      v < min ||
      v > max ||
      !Number.isInteger(v / step)
    )
      throw Error("range");
    values[key] = v;
  }
  if (values.math != null)
    values[data.course === "2" ? "math2" : "math1"] = values.math;
  const selected = scienceKeys.filter((k) => values[k] != null);
  if (selected.length > 2 || (selected.length && values.general != null))
    throw Error("subjects");
  if (selected.length === 2)
    values.science = values[selected[0]] + values[selected[1]];
  return values;
}
function unavailable(k, values) {
  if (k === "general") return scienceKeys.some((x) => values[x] != null);
  if (k === "science" || scienceKeys.includes(k))
    return (
      values.general != null || (values.science != null && values[k] == null)
    );
  if (k === "math1" || k === "math2")
    return values.math != null && values[k] == null;
  if (k === "toefl" || k === "toefl6")
    return values[k === "toefl" ? "toefl6" : "toefl"] != null;
  return false;
}
function evaluateScores(c, values) {
  if (!values || c.kind !== "eligibility" || survey(c) || !c.rules?.length)
    return { status: "check", clauses: [] };
  const clauses = c.rules.map((alternatives) => {
    const tests = alternatives.map(([min, ...keys]) => {
      const missing = keys.filter((k) => values[k] == null);
      const sum = keys.reduce((n, k) => n + (values[k] ?? 0), 0);
      const state = missing.some((k) => unavailable(k, values))
        ? "other"
        : missing.length
          ? "missing"
          : sum < min
            ? "short"
            : "pass";
      return { state, min, keys, missing, sum };
    });
    const pass = tests.find((v) => v.state === "pass");
    if (pass) return { status: "pass", tests: [pass] };
    const possible = tests.filter((v) => v.state !== "other");
    if (!possible.length) return { status: "check", tests };
    return {
      status: possible.some((v) => v.state === "missing") ? "check" : "short",
      tests: possible,
    };
  });
  const attendanceOnly = c.rules.every((clause) =>
    clause.every(([min]) => min === 0),
  );
  const status =
    c.partial || attendanceOnly
      ? "check"
      : clauses.some((v) => v.status === "short")
        ? "short"
        : clauses.every((v) => v.status === "pass")
          ? "pass"
          : "check";
  return { status, clauses };
}
const examLabels = {
  none: ["본고사 없음", "個別試験なし"],
  noWritten: ["필기 없음", "筆記なし"],
  interview: ["면접", "面接"],
  noInterview: ["면접 없음", "面接なし"],
  oral: ["구술", "口頭試問"],
  essay: ["소논문", "小論文"],
  written: ["필기", "筆記"],
  math: ["수학", "数学"],
  english: ["영어", "英語"],
  japanese: ["일본어", "日本語"],
  science: ["이과", "理科"],
  practical: ["실기", "実技"],
  documents: ["서류 심사", "書類審査"],
};
const examLabel = (k) => t(...examLabels[k]);
const selectedExams = () =>
  s.exam ? s.exam.split(",").filter((k) => Object.hasOwn(examLabels, k)) : [];
function examMatches(c) {
  if (!s.exam) return true;
  if (s.exam === "any") return !!c.exams?.length;
  // Only a confirmed document-only/no-test route implies these absences.
  return selectedExams().every(
    (k) =>
      c.exams?.includes(k) ||
      (["noInterview", "noWritten"].includes(k) && c.exams?.includes("none")),
  );
}
function examFilters() {
  const active = selectedExams();
  return `<section class="exam-pick"><div><strong>${t("본고사", "大学独自の選考")}</strong>
    <span>${t("같은 전형에서 선택한 조건을 모두 확인한 경우만 표시해요.", "同じ選抜で選択条件がすべて確認できたものを表示。")}</span></div>
    <div class="plan-chips">${["", "any", ...Object.keys(examLabels)]
      .map(
        (k) =>
          `<button data-exam="${k}" aria-pressed="${k === "any" ? s.exam === "any" : k ? active.includes(k) : !s.exam}">${k === "any" ? t("확인된 전형", "選考情報あり") : k ? examLabel(k) : t("전체", "すべて")}</button>`,
      )
      .join("")}</div></section>`;
}
function examTags(c) {
  return !c.exams?.length
    ? ""
    : `<div class="exam-tags">${c.exams.map((k) => `<span>${examLabel(k)}</span>`).join("")}</div>`;
}
let groups = [];
function indexGroups() {
  const byId = new Map();
  for (const u of db)
    for (const group of u.groups) {
      if (!byId.has(group.id)) byId.set(group.id, { ...group, members: [] });
      byId.get(group.id).members.push(u);
    }
  groups = [...byId.values()].sort((a, b) => a.order - b.order);
}
const groupName = (g) => t(g.ko, g.ja);
function groupSelect() {
  return select(
    "group",
    t("전체 대학군", "全大学群"),
    groups.map((g) => [g.id, groupName(g)]),
  );
}
function groupChooser() {
  const active = groups.find((g) => g.id === s.group);
  return `<div class="group-choices">${groups
    .map(
      (g) =>
        `<button data-group="${g.id}" aria-pressed="${s.group === g.id}"><b>${groupName(g)}</b><span>${g.members.length}${t("개교", "校")}</span>
      <span class="group-marks">${g.members.map((u) => universityMark(u)).join("")}</span></button>`,
    )
    .join("")}</div>
    ${
      active
        ? `<div class="group-next"><h2>${groupName(active)} ${active.ko !== active.ja ? `<small>${t(active.ja, active.ko)}</small>` : ""}</h2>
    ${["major", "eju", "score"].map((tab) => `<button data-group-tab="${tab}">${label(tab)} ${icon("right", 14)}</button>`).join("")}</div>`
        : ""
    }`;
}
function membership(u) {
  return !u.groups.length
    ? ""
    : `<div class="memberships">${u.groups.map((g) => `<button data-group="${g.id}">${groupName(g)} ${icon("right", 13)}</button>`).join("")}</div>`;
}
const subjectName = (k) => t(...scoreKeys[k]);
const verdicts = {
  pass: ["점수 충족", "得点基準を満たす"],
  short: ["점수 부족", "得点不足"],
  check: ["추가 확인", "要確認"],
};
const verdict = (k) => t(...verdicts[k]);
function scoreField(k, label = subjectName(k)) {
  const [, , max, step = 1, min = 0] = scoreKeys[k];
  return `<label data-field="${k}"><span>${label}</span><span class="score-input"><input name="${k}" type="number" min="${min}" max="${max}" step="${step}" value="${h(plan.draft[k])}" inputmode="${step < 1 ? "decimal" : "numeric"}" placeholder="–" autocomplete="off" aria-label="${label}"><small>/ ${max}</small></span></label>`;
}
function scoreSelect(key, title, options) {
  return `<label><span>${title}</span><select name="${key}">${options.map(([v, l]) => `<option value="${v}" ${plan.draft[key] === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>`;
}
function scoreForm() {
  const fields = (keys) => keys.map((k) => scoreField(k)).join("");
  return `<div class="wrap">
  <form id="score-form" autocomplete="off">
    <div class="score-title"><h2>${t("EJU 성적", "EJU 成績")}</h2>
    <button type="button" data-act="clear-score">${icon("reset", 15)} ${t("점수 지우기", "入力を消去")}</button></div>
    <div class="score-grid">${fields(["jp", "writing"])}
      ${scoreSelect("course", t("수학 코스", "数学コース"), [
        ["1", t("코스 1", "コース1")],
        ["2", t("코스 2", "コース2")],
      ])}
      ${scoreField("math")}
      ${scoreSelect("track", t("선택 과목", "選択科目"), [
        ["general", subjectName("general")],
        ["science", t("이과 2과목", "理科2科目")],
      ])}
      ${fields(["general", ...scienceKeys])}
    </div>
    <details ${plan.expanded ? "open" : ""}><summary>${t("영어 · 일본어 자격 점수", "英語・日本語資格の成績")} <small>TOEFL · IELTS · TOEIC · JLPT · JPT</small></summary>
    <div class="score-grid">
      ${scoreSelect("scale", t("TOEFL 척도", "TOEFL 尺度"), [
        ["120", "0 – 120"],
        ["6", "1 – 6"],
      ])}
      ${fields(["toefl", "toefl6", "ielts", "toeic"])}
      ${scoreSelect("jlpt", t("JLPT 합격 급수", "JLPT 合格級"), [["", t("선택 안 함", "未選択")], ...["5", "4", "3", "2", "1"].map((n) => [n, "N" + (6 - Number(n))])])}
      ${fields(["jlptN1", "jlptN2", "jpt"])}
    </div></details>
    <div class="score-bottom">${accountScoreButton()}
    <button type="submit">${t("내 점수로 찾기", "成績で探す")} ${icon("arrow", 17)}</button></div>
    <div id="score-error" role="alert"></div>
  </form></div>`;
}
function syncForm() {
  const form = $("#score-form");
  if (!form) return;
  const science = form.elements.track.value === "science";
  const hidden = new Set([
    ...(science ? ["general"] : scienceKeys),
    form.elements.scale.value === "6" ? "toefl" : "toefl6",
  ]);
  if (form.elements.jlpt.value !== "5") hidden.add("jlptN1");
  if (form.elements.jlpt.value !== "4") hidden.add("jlptN2");
  for (const el of form.querySelectorAll("[data-field]")) {
    el.hidden = hidden.has(el.dataset.field);
    el.querySelector("input").disabled = el.hidden;
  }
  form.querySelector("details").ontoggle = (e) => {
    plan.expanded = e.target.open;
  };
}
function markDraft(form) {
  syncForm();
  for (const el of form.elements) if (el.name) plan.draft[el.name] = el.value;
  $("#score-error").textContent = "";
  if (plan.profile) {
    plan.profile = null;
    s.status = "";
    s.page = 1;
    update();
    results();
  }
}
function runPlan(form) {
  const error = $("#score-error");
  let values;
  try {
    values = normalizeScores(Object.fromEntries(new FormData(form)));
  } catch (e) {
    error.textContent =
      e.message === "subjects"
        ? t(
            "이과는 2과목까지만 입력하세요.",
            "理科は2科目まで入力してください。",
          )
        : t("점수 범위를 확인하세요.", "点数の範囲を確認してください。");
    return;
  }
  if (!Object.keys(values).length) {
    error.textContent = t(
      "점수를 하나 이상 입력하거나 JLPT 합격 급수를 선택하세요.",
      "成績を1つ以上入力するか、JLPTの合格級を選択してください。",
    );
    return;
  }
  plan.profile = values;
  s.status = "";
  s.page = 1;
  results();
  update();
  $("#results").scrollIntoView({ block: "start" });
}
function testExplanation(test) {
  const { keys, min, sum, missing, state } = test;
  const terms = keys.map(subjectName).join(" + ");
  if (state === "other")
    return terms + t(" 과목·척도 확인", " 科目・尺度を確認");
  if (state === "missing")
    return missing.map(subjectName).join(" + ") + t(" 미입력", " 未入力");
  if (keys[0] === "jlpt" && min > 0)
    return "JLPT N" + (6 - sum) + " / " + t("기준 N", "基準 N") + (6 - min);
  if (min === 0) return terms + t(" 입력 완료", " 入力済み");
  return (
    terms +
    " " +
    sum +
    " / " +
    min +
    (state === "short"
      ? t(" (" + (min - sum) + "점 부족)", " (" + (min - sum) + "点不足)")
      : "")
  );
}
function positionBar({ keys, min, sum, state }) {
  if (!min || ["other", "missing"].includes(state) || keys.includes("jlpt"))
    return "";
  const max = keys.reduce((acc, k) => acc + scoreKeys[k][2], 0);
  const pct = (value) => Math.min(100, (100 * value) / max);
  return `<i class="position-bar" aria-hidden="true"><i style="width:${pct(sum)}%"></i><i style="left:${pct(min)}%"></i></i>`;
}
function scoreFeedback(c, { status, clauses }) {
  return `<div class="feedback ${status}"><b>${verdict(status)}</b>${clauses
    .map(
      (clause) =>
        `<span class="${clause.status}">${clause.tests.map((test) => h(testExplanation(test)) + positionBar(test)).join(t(" 또는 ", " または "))}</span>`,
    )
    .join("")}
    ${c.partial || !clauses.length ? `<span>${t("별도 조건 또는 대체 기준을 모집요강에서 확인하세요.", "別途の条件や代替基準を募集要項で確認してください。")}</span>` : ""}</div>`;
}
function scoreActions(u) {
  const exams = u.cuts.some((c) => c.exams?.length);
  const past = u.cuts.some((c) => c.kind === "admitted_min");
  if (!exams && !past) return "";
  return `<div class="score-links">${exams ? `<button data-exam-school="${u.id}">${t("이 대학 본고사", "大学の選考方法")} ${icon("right", 13)}</button>` : ""}
  ${past ? `<button data-history="${u.id}">${t("과거 합격자 최저점", "過去の最低点")} ${icon("right", 13)}</button>` : ""}</div>`;
}
function scoreSummary(rows) {
  if (!plan.profile) return "";
  const counts = { pass: 0, short: 0, check: 0 };
  for (const [, , result] of rows) counts[result.status]++;
  return `<div class="plan-chips statuses" aria-live="polite">${[
    "",
    "pass",
    "short",
    "check",
  ]
    .map(
      (k) =>
        `<button data-status="${k}" aria-pressed="${k === s.status}">${k ? verdict(k) : t("전체", "すべて")} <b>${k ? counts[k] : rows.length}</b></button>`,
    )
    .join("")}</div>`;
}
function scoreResults(schools) {
  const rows = [];
  for (const u of schools)
    for (const c of u.cuts) {
      if (
        c.kind !== "eligibility" ||
        survey(c) ||
        cutYear(c) !== s.year ||
        !admissionMatches(u, c)
      )
        continue;
      rows.push([u, c, evaluateScores(c, plan.profile)]);
    }
  const order = { pass: 0, check: 1, short: 2 };
  if (plan.profile)
    rows.sort((a, b) => order[a[2].status] - order[b[2].status]);
  return rows;
}
function admissionMatches(u, c) {
  if (!s.q.trim()) return true;
  const text = c._text;
  return tokens(s.q).every(
    (w) =>
      schoolMatches(u, w) ||
      text.includes(w) ||
      related.get(w)?.test(c.facultyJa),
  );
}
function planAction(d) {
  if (d.act === "clear-score") {
    plan.profile = null;
    plan.draft = {};
    plan.expanded = false;
    s.status = "";
    s.page = 1;
    update();
    render();
    return true;
  }
  if (d.group || d.groupTab || d.examSchool) {
    const group = d.group || s.group;
    const tab = d.examSchool ? "eju" : d.groupTab || "groups";
    go(tab, d.examSchool ? map.get(d.examSchool).ja : "", false, {
      group: d.examSchool ? "" : group,
      exam: d.examSchool ? "any" : "",
    });
    return true;
  }
  if (d.history) {
    s.id = d.history;
    s.panel = "cuts";
    s.selected = "";
    s.detailKind = "admitted_min";
    update(true);
    modal();
    return true;
  }
  if ("exam" in d) {
    const key = d.exam;
    const tags = new Set(selectedExams());
    if (tags.has(key)) tags.delete(key);
    else {
      const written = [
        "essay",
        "written",
        "math",
        "english",
        "japanese",
        "science",
      ];
      if (key === "none")
        for (const k of tags) {
          if (k !== "documents") tags.delete(k);
        }
      if (key === "noWritten") for (const k of written) tags.delete(k);
      if (!["documents", "noWritten", "noInterview"].includes(key))
        tags.delete("none");
      if (key === "interview") tags.delete("noInterview");
      if (key === "noInterview") tags.delete("interview");
      if (written.includes(key)) tags.delete("noWritten");
      tags.add(key);
    }
    s.exam = key && key !== "any" ? [...tags].join(",") : key;
    if (
      s.exam &&
      !["exam", "eligibility", "prearrival", "usage"].includes(s.kind)
    )
      s.kind = "";
  } else if ("status" in d) s.status = d.status;
  else return false;
  s.page = 1;
  update();
  results();
  return true;
}
document.addEventListener("submit", (ev) => {
  if (ev.target.id !== "score-form") return;
  ev.preventDefault();
  runPlan(ev.target);
});
document.addEventListener("input", (ev) => {
  if (ev.target.form?.id === "score-form") markDraft(ev.target.form);
});
document.addEventListener("change", (ev) => {
  if (ev.target.form?.id === "score-form" && ev.target.tagName === "SELECT")
    syncForm();
});
