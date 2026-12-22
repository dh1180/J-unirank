"use strict";

// The on-device retrieval path works with the offline export, too. Track
// at most six questions in memory, and never share them across accounts.
const advisor = { turns: [], owner: null, enabled: false };
const adviceText = (...args) => accountText(...args);
const examples = () => [
  adviceText(
    "교토대 정보학과 편차치는?",
    "京都大学の情報学科の偏差値は？",
    "Kyoto University computer science scores",
    "京都大学计算机科学的偏差值",
  ),
  adviceText(
    "히토쓰바시대 경제학부 유학생 출원 조건",
    "一橋大学 経済学部の出願条件",
    "Hitotsubashi University EJU requirements",
    "一桥大学 EJU 出愿条件",
  ),
  adviceText(
    "도쿄대와 교토대 평균 편차치 비교",
    "東京大学と京都大学の平均偏差値",
    "Compare UTokyo and Kyoto University",
    "东京大学和京都大学排名对比",
  ),
  adviceText(
    "면접 없는 유학생 전형",
    "面接なしの留学生入試",
    "Admissions without an interview",
    "无需面试的留学生招生",
  ),
];

// Use character n-grams so related faculty names can still be ranked in
// Japanese and Korean even if spacing, particles, and suffixes differ.
function grams(raw) {
  const word = clean(raw);
  const result = new Set();
  for (let i = 0; i < word.length - 1; i++) result.add(word.slice(i, i + 2));
  return result;
}
function advisorSearch(question, previous = []) {
  const text = clean(question);
  const namesFound = new Map();
  const aliases = [
    ["一桥大学", "一橋大学"],
    ["东京大学", "東京大学"],
    ["庆应义塾大学", "慶應義塾大学"],
    ["早稻田大学", "早稲田大学"],
  ];
  const normal = aliases.reduce(
    (q, [from, to]) => q.replaceAll(from, to),
    text,
  );
  const strings = [];
  for (const [term, ids] of schoolTerms) {
    if (term.length >= 2 && normal.includes(term)) strings.push([term, ids]);
  }
  for (const u of db) {
    const english = clean(u.en || "");
    if (english.length >= 4 && normal.includes(english))
      strings.push([english, [u.id]]);
  }
  const accepted = [];
  for (const [token, ids] of strings.sort(
    (a, b) => b[0].length - a[0].length,
  )) {
    if (accepted.some((x) => x.includes(token))) continue;
    accepted.push(token);
    for (const id of ids) namesFound.set(id, map.get(id));
  }
  const residual = accepted.reduce(
    (q, token) => q.replaceAll(token, ""),
    normal,
  );
  const query = grams(residual);
  const exam =
    /면접없는|면접없이|면접없|面接なし|withoutan?interview|withoutinterview|无需面试/.test(
      text,
    )
      ? "noInterview"
      : /본고사없는|본고사없|個別試験なし|noentranceexam|免校考/.test(text)
        ? "none"
        : /면접|面接|interview|面试/.test(text)
          ? "interview"
          : /소논문|小論文|essay|小论文/.test(text)
            ? "essay"
            : "";
  const admission =
    !!exam ||
    /유학생|전형|출원|지원자격|조건|본고사|합격|최저점|eju|jlpt|toefl|ielts|留学|出願|入試|最低点|admission|eligibility|requirements?|出愿|招生|考试/.test(
      text,
    );
  const schoolOnly =
    /순위|평균|비교|평가|順位|平均|比較|rank|compare|排名|对比/.test(residual);
  const subjects = [...related.keys()].filter(
    (w) => residual.includes(w) && (w !== "ai" || /\bai\b/i.test(question)),
  );
  const year = Number(text.match(/20[12]\d/)?.[0] || 0);
  const kindWanted = /합격|최저점|合格|最低点|minimumadmitted/.test(residual)
    ? "admitted_min"
    : /조건|출원|지원자격|出願|eligibility|requirement|出愿/.test(residual)
      ? "eligibility"
      : "";
  const region = prefJa.find(
    (v, i) => residual.includes(v) || residual.includes(prefKo[i]),
  );
  const category = types.find(
    (v) => residual.includes(v) || residual.includes(type(v).toLowerCase()),
  );
  const followUp =
    !namesFound.size &&
    !region &&
    !category &&
    /^(그럼|거기|그대학|여기|또|그중|では|そこの|whatabout|and|那)/.test(text);
  let schools = namesFound.size
    ? [...namesFound.values()]
    : followUp
      ? [...new Set(previous.map((r) => r.u))]
      : db;
  schools = schools.filter(
    (u) => (!region || region === u.pref) && (!category || u.type === category),
  );
  const hasAnchor = namesFound.size || region || category || followUp;
  if (
    !hasAnchor &&
    !admission &&
    !subjects.length &&
    schoolOnly &&
    !/(전국|일본대학|일본대|日本の大学|日本大学|日本全国|japaneseuniversit|universitiesinjapan)/.test(
      text,
    )
  )
    return [];
  const candidates = [];
  const similarity = (value) => {
    const terms = grams(value);
    let common = 0;
    for (const gram of terms) if (query.has(gram)) common++;
    return common / Math.sqrt((terms.size || 1) * (query.size || 1));
  };
  for (const u of schools) {
    if (admission) {
      for (const [index, c] of u.cuts.entries()) {
        if ((year && c.year !== year) || (kindWanted && c.kind !== kindWanted))
          continue;
        if (
          exam &&
          !c.exams?.includes(exam) &&
          !(exam === "noInterview" && c.exams?.includes("none"))
        )
          continue;
        const facultyMatch = Math.max(
          similarity(c.facultyKo),
          similarity(c.facultyJa),
        );
        const subjectMatch = subjects.some((w) =>
          related.get(w).test(c.facultyJa),
        );
        if (subjects.length && !subjectMatch && !facultyMatch) continue;
        const summaryMatch = Math.max(
          similarity(c.summaryKo),
          similarity(c.summaryJa),
        );
        if (
          !hasAnchor &&
          !exam &&
          !subjectMatch &&
          !facultyMatch &&
          !summaryMatch &&
          !kindWanted
        )
          continue;
        const weight =
          facultyMatch * 6 +
          Number(subjectMatch) * 3 +
          summaryMatch +
          0.1 * (c.year - 2025) +
          Number(!survey(c)) * 0.3;
        candidates.push({ u, c, weight, ref: { school: u.id, cut: index } });
      }
    } else {
      if (year && year !== 2027) continue;
      if (
        !subjects.length &&
        (schoolOnly ||
          (hasAnchor && !residual.match(/학과|학부|学科|学部|专业|department/)))
      ) {
        candidates.push({ u, weight: 0, ref: { school: u.id } });
        if (schoolOnly) continue;
      }
      for (const p of u.units) {
        const exact = subjects.some((w) => subjectMatches(p, w));
        if (subjects.length && !exact) continue;
        const weight =
          Number(exact) * 2 +
          Math.max(
            similarity(p.majorKo || p.facultyKo),
            similarity(p.majorJa || p.facultyJa),
            similarity(p.facultyKo),
            similarity(p.facultyJa),
          );
        if (weight > 0.18)
          candidates.push({
            u,
            p,
            weight,
            ref: { school: u.id, unit: p.index },
          });
      }
    }
  }
  candidates.sort(
    (a, b) => b.weight - a.weight || (b.p?.score || 0) - (a.p?.score || 0),
  );
  // Give each explicitly compared university a slot before filling remaining matches.
  const top = candidates[0]?.weight;
  const filtered = candidates.filter(
    (r) => top === 0 || r.weight > 0 || admission,
  );
  const schoolsSeen = new Set();
  const matches = [];
  for (const row of filtered) {
    if ((namesFound.size > 1 || !hasAnchor) && schoolsSeen.has(row.u.id))
      continue;
    schoolsSeen.add(row.u.id);
    matches.push(row);
    if (matches.length === 5) break;
  }
  return matches;
}
function answerCard({ u, p, c, ref }, i) {
  const attr = p
    ? unitButton(u, p)
    : c
      ? `data-cuts="${u.id}" data-entry="${ref.cut}"`
      : `data-open="${u.id}"`;
  const txt = p
    ? `${unitFaculty(p)} · ${unitName(p)} · 2027 ${t("편차치", "偏差値")} <b>${num(p.score)}</b>`
    : `${t("전국 순위", "全国順位")} <b>${u.rank || "–"}</b> · ${t("평균 편차치", "平均偏差値")} <b>${average(u)}</b>`;
  return `<div class="advice-source"><button ${attr}><span>${i + 1}</span>${universityMark(u)}${name(u)}${icon("right", 15)}</button>
 ${c ? cut(c) : `<p>${txt}</p>${p ? unitSource(u, p) : link(u.source, t("편차치", "偏差値"))}`}</div>`;
}
function advisorPage() {
  const L = adviceText,
    user = accountUser()?.id || 0;
  if (advisor.owner !== user) {
    advisor.owner = user;
    advisor.turns = [];
  }
  const hasResults = advisor.turns.length > 0;
  const enabled = advisor.enabled && user;
  return `<section class="advisor"><div class="advice-head"><h1>${icon("book", 25)} ${L("AI 입결 검색", "AI入試検索", "AI admissions search", "AI 入学查询")}</h1>
 ${hasResults ? `<button data-advice-clear>${icon("reset", 15)}${L("새 질문", "新しい質問", "Start over", "新问题")}</button>` : ""}</div>
 <div class="advisor-feed" aria-live="polite">
 ${
   !hasResults
     ? `<h2>${L("어떤 대학과 학과가 궁금하세요?", "どの大学・学科について知りたいですか？", "Which school or program interests you?", "你想了解哪所大学或专业？")}</h2>
 <p>${L("대학명과 함께 편차치, 유학생 출원 조건, 본고사를 물어보세요.", "大学名と偏差値、出願条件、個別試験について質問できます。", "Ask about scores, eligibility and entrance exams by university.", "可提问偏差值、留学生报考条件及校内考试。")}</p>
 <div class="question-grid">${examples()
   .map(
     (x, i) => `<button data-prompt="${i}">${x} ${icon("arrow", 16)}</button>`,
   )
   .join("")}</div>`
     : ""
 }
 ${advisor.turns
   .map(
     ({
       question,
       matches,
       generated,
       pending,
       failed,
     }) => `<div class="turn"><h3>${h(question)}</h3>
 ${pending ? `<p>${t("불러오는 중…", "読み込み中…")}</p>` : ""}
 ${generated ? `<p>${h(generated)}</p>` : ""}
 ${failed ? `<p>${L("AI 답변을 가져오지 못해 관련 자료를 보여드려요.", "AIの回答を取得できないため関連資料を表示します。", "AI is unavailable. Showing matching records.", "AI 暂不可用，显示相关资料。")}</p>` : ""}
 ${matches.length ? matches.map(answerCard).join("") : `<p>${L("일치하는 자료가 없어요. 대학명이나 학과명을 더해 보세요.", "該当資料がありません。大学名や学科名を追加してください。", "No matching records. Try adding a school or program name.", "未找到匹配的资料。请添加大学或专业名称。")}</p>`}
 </div>`,
   )
   .join("")}</div>
 <form id="ask"><label><input aria-label="${t("AI 입결", "AI入試検索")}" maxlength="800" required autocomplete="off" placeholder="${L("대학 입시에 대해 질문하세요", "入試について質問", "Ask about admissions", "请输入入学问题")}">
 <button type="submit" aria-label="${t("검색", "検索")}">${icon("arrow", 21)}</button></label>
 ${enabled ? `<label class="allow-ai"><input type="checkbox" name="generate">${L("질문과 공개 입시 자료를 OpenAI로 보내 답변 받기", "質問と公開資料をOpenAIに送って回答を受け取る", "Send my question and public data to OpenAI for an answer", "将问题及公开数据发送至 OpenAI 以获取回答")}</label>` : ""}
 <small>${L("기본 검색은 이 기기에서 공개 입시 자료를 찾아 보여줘요. 합격 예측은 제공하지 않아요.", "通常の検索はこの端末で公開資料を検索します。合否予測は行いません。", "Local search retrieves public records on this device. It does not predict admission.", "默认在本机检索公开资料，不预测录取结果。")}</small>
 ${advisor.enabled && !user ? `<button data-nav="login" type="button">${t("로그인", "ログイン")} ${icon("right", 15)}</button>` : ""}</form></section>`;
}
async function askAdvisor(question, generate = false) {
  if (!question) return;
  const matches = advisorSearch(question, advisor.turns.at(-1)?.matches);
  const turn = { question, matches, pending: generate && matches.length > 0 };
  advisor.turns.push(turn);
  if (advisor.turns.length > 6) advisor.turns.shift();
  results();
  document
    .querySelector(".turn:last-child")
    ?.scrollIntoView({ block: "start" });
  if (!turn.pending) return;
  try {
    const res = await fetch("/api/advisor", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-J-Unirank": "1" },
      body: JSON.stringify({
        question,
        sources: matches.map((row) => row.ref),
      }),
    });
    if (!res.ok) throw Error("provider");
    turn.generated = (await res.json()).answer;
  } catch {
    turn.failed = true;
  }
  turn.pending = false;
  if (s.tab === "ai" && advisor.turns.includes(turn)) {
    const current = $("#ask input").value;
    results();
    $("#ask input").value = current;
  }
}
document.addEventListener("submit", (e) => {
  if (e.target.id !== "ask") return;
  e.preventDefault();
  askAdvisor(
    $("#ask input").value.trim(),
    !!$("#ask [name=generate]")?.checked,
  );
});
document.addEventListener("click", (e) => {
  const el = e.target.closest("button");
  if (!el) return;
  if (el.hasAttribute("data-prompt")) askAdvisor(examples()[el.dataset.prompt]);
  if (el.hasAttribute("data-advice-clear")) {
    advisor.turns = [];
    results();
    $("#ask input").focus();
  }
});
