"use strict";

// The on-device retrieval path works with the offline export, too. Track
// at most six questions in memory, and never share them across accounts.
const advisor = { turns: [], owner: null, enabled: false, local: false };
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
  adviceText(
    "2026 도쿄대 이과3류 경쟁률과 최저점",
    "2026年度 東京大学 理科三類の倍率と合格最低点",
    "2026 UTokyo 理科三類 ratio and minimum score",
    "2026 东京大学理科三類竞争比与最低分",
  ),
  adviceText(
    "2027 교토대 정보학과 공통테스트 득점률",
    "2027年度 京都大学 情報学科の共通テスト得点率",
    "2027 Kyoto University computer science Common Test %",
    "2027 京都大学计算机科学共通考试得分率",
  ),
  adviceText(
    "교토대 법학부 학교추천형 지원자와 합격자",
    "京都大学 法学部の学校推薦型選抜の志願者と合格者",
    "Kyoto University school recommendation applicants",
    "京都大学法学部学校推荐型报名人数与录取人数",
  ),
  adviceText(
    "와세다대 문학부 종합형 모집인원",
    "早稲田大学 文学部の総合型選抜の募集人員",
    "Waseda University holistic admissions capacity",
    "早稻田大学文学部综合型招生人数",
  ),
];

// Keep international admission requirements separate from domestic selection.
// The latter is looked up locally, with only a dataset key sent to the server.
const generalSelection = /일반(선발|전형|입시)|一般(選抜|入試|选拔)|generalselection/;
const internationalQuestion =
  /유학|외국인|출원|지원자격|본고사|면접|필기|留学|外国人|出願|出愿|面接|面试|筆記|笔试|writtenexam|eju|jlpt|toefl|ielts|international|interview|eligibility/;
const minimumQuestion =
  /최저점|최저합격|최저득점|最低点|最低分|minimumscore|커트라인|최저컷|합격컷/;
const commonTestQuestion =
  /공통(테|시험|기준점)|공테|득점률|共通テ|共テ|得点率|共通考试|得分率|commontest/;
const specialQuestions = {
  suisen:
    /학교추천|추천형|추천전형|学校推薦|推薦型|学校推荐|推荐型|recommendation/,
  sougou: /종합형|종합전형|総合型|综合型|holistic|comprehensiveselection/,
};
function adviceSeries(question) {
  const q = clean(question);
  if (internationalQuestion.test(q)) return "";
  const year = Number(q.match(/20\d\d/)?.[0]);
  const min = minimumQuestion.test(q);
  const general = generalSelection.test(q);
  const results =
    /평균점|최고점|平均点|最高点|경쟁[률율]|倍率|ratio|competition|竞争比|지원자|지원인원|응시자|합격자수|합격자몇|합격인원|몇명합격|입시결과|志願|受験者|合格者数|入試結果|报名人数|录取人数|applicants?|examinees?|admitted|admissionresults/.test(
      q,
    ) ||
    (year === 2026 && /합격자|合格者/.test(q));
  const common = commonTestQuestion.test(q);
  const methods =
    /전형별|방식별|[a-z]방식|개별교과|전기전형|후기전형|方式|method|전형.*편차치|편차치.*전형|(?:전기|후기|중기)편차치/.test(
      q,
    );
  if (Object.values(specialQuestions).some((pattern) => pattern.test(q)))
    return year && year !== 2026 ? "unsupported" : "special";
  const past = /입결/.test(q) && year !== 2027 && !/편차치|예상|예측/.test(q) && !common;
  if (!(general || common || results || methods || min || past)) return "";
  const key =
    results || past || (min && !common) || year === 2026 ? "results" : "methods";
  if (year && year !== (key === "results" ? 2026 : 2027)) return "unsupported";
  return key;
}

// Use character n-grams so related faculty names can still be ranked in
// Japanese and Korean even if spacing, particles, and suffixes differ.
function grams(raw) {
  const word = clean(raw);
  const result = new Set();
  for (let i = 0; i < word.length - 1; i++) result.add(word.slice(i, i + 2));
  return result;
}
// A named faculty must match a program on the record itself. In particular,
// matching the common "학부" suffix or the university alone is not evidence.
// Some guidelines list multiple faculties as "상학·경제·법·사회학부".
function programMention(text, ...labels) {
  for (const label of labels) {
    for (const part of (label || "").split(/[·・、/\s]+/)) {
      const stem = clean(part).replace(/학[부과]?$|学[部科]?$/, "");
      if (!stem) continue;
      for (const suffix of ["학부", "학과", "学部", "学科"])
        if (text.includes(stem + suffix)) return stem + suffix;
    }
  }
  return "";
}
const adviceFollowUp =
  /^(그럼|거기|그대학|여기|또|그중|では|そこの|whatabout|and|那)/;

// Match only conditions actually confirmed for a route. Negations need to
// be resolved before the shorter positive terms, including Korean particles.
function adviceExams(text) {
  const tags = [];
  if (
    /본고사[가를는]?(?:없|면제)|個別試験(?:が|は)?(?:なし|ない|不要)|noentranceexam|免校考/.test(
      text,
    )
  )
    tags.push("none");
  if (
    /면접[이을은]?(?:없|면제)|面接(?:が|は)?(?:なし|ない|不要)|(?:without|no)(?:an?)?interview|(?:无需|无|免)面试/.test(
      text,
    )
  )
    tags.push("noInterview");
  else if (/면접|面接|interview|面试/.test(text)) tags.push("interview");
  if (
    /필기(?:시험|고사)?[가이를을는은]?(?:없|면제)|筆記(?:試験)?(?:が|は)?(?:なし|ない|不要)|(?:without|no)a?written(?:test|exam)|(?:无需|无|免)笔试/.test(
      text,
    )
  )
    tags.push("noWritten");
  else if (/필기|筆記|written(?:test|exam)|笔试/.test(text))
    tags.push("written");
  if (/소논문|小論文|essay|小论文/.test(text)) tags.push("essay");
  return tags;
}

function advisorSearch(question, previous = [], series = "") {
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
  const namedProgram = /[가-힣]학[부과]|[一-龥]学[部科]/.test(residual);
  const query = grams(
    series === "special"
      ? residual
          .replace(specialQuestions.suisen, "")
          .replace(specialQuestions.sougou, "")
      : residual,
  );
  const exams = adviceExams(text);
  const admission =
    minimumQuestion.test(text) ||
    exams.length > 0 ||
    internationalQuestion.test(text) ||
    /유학생|전형|출원|지원자격|조건|본고사|합격|최저점|eju|jlpt|toefl|ielts|留学|出願|入試|最低点|admission|eligibility|requirements?|出愿|招生|考试/.test(
      text,
    );
  const schoolOnly =
    /순위|평균|비교|평가|順位|平均|比較|rank|compare|排名|对比/.test(residual);
  // Do not interpret Economics as CS, or 치의학과/수의학과 as 의학과.
  const subjects = [];
  let remaining = residual;
  for (const w of [...related.keys()].sort((a, b) => b.length - a.length)) {
    if (!remaining.includes(w)) continue;
    if ((w === "cs" || w === "ai") && !new RegExp("\\b" + w + "\\b", "i").test(question))
      continue;
    subjects.push(w);
    remaining = remaining.replaceAll(w, "|");
  }
  const year = Number(text.match(/20[12]\d/)?.[0] || 0);
  const kindWanted =
    minimumQuestion.test(residual) || /합격|合格|minimumadmitted/.test(residual)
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
    !namesFound.size && !region && !category && adviceFollowUp.test(text);
  let schools = namesFound.size
    ? [...namesFound.values()]
    : followUp
      ? [...new Set(previous.map((r) => r.u))]
      : db;
  schools = schools.filter(
    (u) => (!region || region === u.pref) && (!category || u.type === category),
  );
  const hasAnchor = namesFound.size || region || category || followUp;
  // A follow-up about an EJU minimum must not pick up domestic exam scores.
  if (
    followUp &&
    series === "results" &&
    previous.some((item) => item.c) &&
    !generalSelection.test(text)
  ) {
    if (!minimumQuestion.test(text)) return [];
    series = "";
  }
  // Carry the program across forecast, historical and program datasets.
  // A new explicitly named program or a university-wide comparison overrides it.
  const context = new Map(),
    faculties = new Map();
  const explicitlyNamed = (p) =>
    [p.majorKo, p.majorJa, p.facultyKo, p.facultyJa].some(
      (term) => term?.length > 1 && residual.includes(clean(term)),
    );
  if (
    followUp &&
    !subjects.length &&
    !namedProgram &&
    (!schoolOnly || series) &&
    !schools.some((u) => u.units.some(explicitlyNamed))
  ) {
    for (const { u, p, record, askedFaculty } of previous) {
      if (askedFaculty) {
        if (!faculties.has(u)) faculties.set(u, new Set());
        faculties.get(u).add(askedFaculty);
      }
      if (!p && !record) continue;
      if (!context.has(u)) context.set(u, new Set());
      context.get(u).add(p ? unitRecordKey(p) : recordGroup(record));
    }
  }
  if (
    !hasAnchor &&
    !series &&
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
  if (series) {
    if (!hasAnchor && !subjects.length) return [];
    const permitted = new Set(schools.map((u) => u.id));
    const past = series !== "methods";
    const schedule = residual.replace(/전기(전자|공학)/g, "");
    const phase = Object.entries(admissionPhases).find(
      ([key, terms]) =>
        ["front", "mid", "late", "combined"].includes(key) &&
        terms.some((term) => schedule.includes(clean(term))),
    )?.[0];
    const common = commonTestQuestion.test(residual);
    const ordinary = /일반전형|一般方式/.test(residual);
    const method = residual.match(/([a-z])(?:방식|전형|方式)/)?.[1];
    const minimum = minimumQuestion.test(residual);
    for (const { u, rows } of buildAdmissionIndex(series)) {
      if (!map.has(u.id) || !permitted.has(u.id)) continue;
      const found = [];
      for (const record of rows) {
        if (context.has(u) && !context.get(u).has(recordGroup(record))) continue;
        const { row, unit, faculty, major, track, search } = record;
        if (
          namedProgram && !subjects.length &&
          !programMention(residual, faculty, major, row[0], row[1])
        )
          continue;
        if (series === "special" && !specialQuestions[record.phase]?.test(text))
          continue;
        if (
          phase &&
          record.phase !== phase &&
          !search.includes(clean(admissionPhases[phase][0]))
        )
          continue;
        if (
          method &&
          !search.includes(method + "방식") &&
          !search.includes(method + "方式")
        )
          continue;
        if (common && (past ? !record.phase.startsWith("common") : !row[6]))
          continue;
        if (
          ordinary &&
          u.type === "私立" &&
          !record.phase.startsWith("general")
        )
          continue;
        if (
          subjects.length &&
          !subjects.some(
            (w) =>
              search.includes(w) ||
              (unit && subjectMatches(unit, w)) ||
              related.get(w).test(row[1] || row[0]),
          )
        )
          continue;
        const program = Math.max(
          ...[faculty, major, row[0], row[0] + "学部", ...row[1].split(" / ")].map((v) => {
            const term = clean(v);
            if (term.length > 1 && residual.includes(term))
              return 1 + term.length / 100;
            // The shared 学部 suffix alone is not a faculty match.
            return similarity(v.replace(/学部$|학부$/, ""));
          }),
        );
        const weight =
          program + (track && residual.includes(clean(track)) ? 0.25 : 0);
        found.push({
          u,
          record,
          series,
          weight,
          minimum,
          ref: { school: u.id, series, entry: record.index },
        });
      }
      const best = Math.max(0, ...found.map((x) => x.weight));
      for (const item of found) {
        if (item.weight !== best) continue;
        if (
          followUp &&
          !best &&
          !subjects.length &&
          !phase &&
          !method &&
          previous.some((x) => x.series === series && x.u === u) &&
          !previous.some((x) => x.record === item.record)
        )
          continue;
        candidates.push(item);
      }
    }
    return selectAdvice(candidates, namesFound.size > 1 || !hasAnchor, true);
  }
  for (const u of schools) {
    if (admission) {
      const program = namedProgram
        ? residual
        : [...(faculties.get(u) || [])].join("|");
      for (const [index, c] of u.cuts.entries()) {
        if ((year && c.year !== year) || (kindWanted && c.kind !== kindWanted))
          continue;
        if (!exams.every((key) => matchesExamTag(c, key))) continue;
        const facultyMatch = Math.max(
          similarity(c.facultyKo),
          similarity(c.facultyJa),
        );
        const subjectMatch = subjects.some((w) =>
          related.get(w).test(c.facultyJa),
        );
        const askedFaculty =
          program && programMention(program, c.facultyKo, c.facultyJa);
        if (program && !askedFaculty) continue;
        if (
          !namedProgram &&
          subjects.length &&
          !subjectMatch &&
          !subjects.some((w) => clean(c.facultyKo).includes(w))
        )
          continue;
        const summaryMatch = Math.max(
          similarity(c.summaryKo),
          similarity(c.summaryJa),
        );
        if (
          !hasAnchor &&
          !exams.length &&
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
        candidates.push({
          u,
          c,
          askedFaculty,
          weight,
          ref: { school: u.id, cut: index },
        });
      }
    } else {
      if (year && year !== 2027) continue;
      if (context.has(u)) {
        for (const p of u.units)
          if (context.get(u).has(unitRecordKey(p)))
            candidates.push({
              u,
              p,
              weight: 1,
              ref: { school: u.id, unit: p.index },
            });
        continue;
      }
      if (
        !subjects.length &&
        !namedProgram &&
        (schoolOnly ||
          (hasAnchor && !residual.match(/학과|학부|学科|学部|专业|department/)))
      ) {
        candidates.push({ u, weight: 0, ref: { school: u.id } });
        if (schoolOnly) continue;
      }
      const exactUnits = u.units.filter((p) =>
        namedProgram
          ? programMention(
              residual,
              p.majorKo,
              p.majorJa,
              p.facultyKo,
              p.facultyJa,
            )
          : explicitlyNamed(p),
      );
      if (namedProgram && !exactUnits.length && !subjects.length) continue;
      for (const p of exactUnits.length ? exactUnits : u.units) {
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
  return selectAdvice(candidates, namesFound.size > 1 || !hasAnchor, admission);
}
function selectAdvice(candidates, distinct, admission) {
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
    if (distinct && schoolsSeen.has(row.u.id)) continue;
    schoolsSeen.add(row.u.id);
    matches.push(row);
    if (matches.length === 5) break;
  }
  return matches;
}
function specialAnswer({ row: r, file, phase, faculty, major, track }) {
  const L = adviceText;
  const value = (n) =>
    n == null
      ? "–"
      : n === "若干"
        ? L("약간 명", "若干", "A few", "若干")
        : count(n);
  const method =
    track ||
    (r[1].includes(" / ") ? r[1].split(" / ").slice(1).join(" / ") : "");
  const labels =
    lang === "ko"
      ? [
          faculty,
          major || (!track || r[1].includes(" / ") ? r[1].split(" / ")[0] : ""),
          method,
        ]
      : [r[0], r[1]];
  const heading = [...new Set(labels.filter(Boolean))].join(" · ");
  const holistic = phase === "sougou";
  const final = holistic && file.startsWith("private/");
  const stage = final
    ? L("최종 ", "最終", "Final ", "最终")
    : holistic
      ? L("2차 ", "二次", "Round 2 ", "第二轮")
      : "";
  const stats = [];
  const add = (title, n) => stats.push(`<span>${title}<b>${h(value(n))}</b></span>`);
  add(L("모집인원", "募集人員", "Capacity", "招生人数"), r[10]);
  if (!final) add(L("지원자", "志願者", "Applicants", "报名人数"), r[3]);
  if (holistic) {
    const extra = [
      L("사전 등록", "エントリー", "Entries", "登记"),
      L("1차 지원", "一次志願", "Round 1 applicants", "初试报名"),
      L("1차 응시", "一次受験", "Round 1 examinees", "初试应考"),
      L("1차 합격", "一次合格", "Passed round 1", "通过初试"),
    ];
    r[11]?.forEach((n, i) => {
      if (n != null) add(extra[i], n);
    });
  }
  if (final)
    add(L("최종 지원", "最終志願", "Final applicants", "最终报名"), r[3]);
  add(stage + L("응시자", "受験者", "Examined", "应考人数"), r[4]);
  add(stage + L("합격자", "合格者", "Admitted", "录取人数"), r[5]);
  const url = `https://www.keinet.ne.jp/exam/past/result/${phase}/${file}.html`;
  return `<p><strong>2026 ${L(...admissionPhases[phase])}</strong> · ${h(heading)}</p><div class="advice-stats">${stats.join("")}</div>${link(url, "Kei-Net")}`;
}
function admissionAnswer(record, past, wantMinimum) {
  const { row: r, faculty, major, track, phase, file } = record;
  const L = adviceText;
  const title = past
    ? L(
        "2026 일반선발 결과",
        "2026 一般選抜結果",
        "2026 general results",
        "2026 一般选拔结果",
      )
    : L(
        "2027 전형별 예상치",
        "2027 方式別予想",
        "2027 forecast",
        "2027 招生预测",
      );
  const fields = lang === "ko" ? [faculty, major || r[1], track] : [r[0], r[1]];
  const heading = [
    ...new Set([...fields, L(...admissionPhases[phase])].filter(Boolean)),
  ].join(" · ");
  const base = "https://www.keinet.ne.jp/exam/";
  const stats = [],
    refs = [];
  const add = (label, value) => stats.push(`<span>${label}<b>${h(value)}</b></span>`);
  if (past) {
    const labels = [
      L("지원자", "志願者", "Applicants", "报名人数"),
      L("응시자", "受験者", "Examined", "应考人数"),
      L("합격자", "合格者", "Admitted", "录取人数"),
    ];
    labels.forEach((label, i) =>
      add(label, r[3 + i] == null ? "–" : count(r[3 + i])),
    );
    add(
      L("경쟁률", "倍率", "Ratio", "竞争比"),
      r[6] == null ? "–" : r[6].toFixed(1) + L(" : 1", "倍", " : 1", "倍"),
    );
    refs.push(link(base + "past/result/ippan/" + file + ".html", "Kei-Net"));
    if (r[7] || wantMinimum) {
      const minimum = L("합격 최저점", "合格最低点", "Minimum score", "最低分");
      add(
        minimum,
        r[7]?.[0] != null
          ? r[7].slice(0, 2).filter((n) => n != null).join(" / ")
          : L("자료 없음", "資料なし", "Unavailable", "无数据"),
      );
      const basis = scoreBasis(r[10]?.basis);
      if (basis) add(L("점수 기준", "得点区分", "Scoring", "计分方式"), basis);
      if (r[7]?.[2] != null)
        add(L("평균점", "平均点", "Mean", "平均分"), r[7][2]);
      if (r[7]?.[3] != null)
        add(L("최고점", "最高点", "Maximum", "最高分"), r[7][3]);
      if (r[7])
        refs.push(
          link(
            r[10]?.url || base + "past/score/2026/" + file + ".html",
            L("합격자 점수", "合格者得点", "Scores", "录取分数"),
          ),
        );
    }
  } else {
    if (r[4] != null)
      add(t("편차치", "偏差値"), r[4] === "BF" ? "BF" : num(r[4]));
    if (r[6])
      add(
        L("공통테스트", "共通テスト", "Common Test", "共通考试"),
        r[6][0] + " / " + r[6][1] + " (" + r[6][2] + "%)",
      );
    if (r[3] != null)
      add(L("개별 교과", "個別教科", "Subjects", "单独考试"), r[3]);
    refs.push(
      link(base + "ranking/2027/" + file + "#page=" + r[7], "Kei-Net PDF"),
    );
  }
  return `<p><strong>${title}</strong> · ${h(heading)}</p><div class="advice-stats">${stats.join("")}</div>${refs.join(" · ")}`;
}
function answerCard({ u, p, c, ref, series, record, minimum }, i) {
  if (record) {
    const past = series !== "methods";
    return `<div class="advice-source"><button data-record="${u.id}-${series}-${record.index}"><span>${i + 1}</span>${universityMark(u)}${name(u)}${icon("right", 15)}</button>${series === "special" ? specialAnswer(record) : admissionAnswer(record, past, minimum)}</div>`;
  }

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
function advisorTurn({
  question, matches, generated, pending, failed, unavailable, unsupported,
}) {
  const L = adviceText;
  return `<div class="turn"><h3>${h(question)}</h3>
 ${pending ? `<p>${t("불러오는 중…", "読み込み中…")}</p>` : ""}
 ${generated ? `<p>${h(generated)}</p>` : ""}
 ${failed ? `<p>${L("AI 답변을 가져오지 못해 관련 자료를 보여드려요.", "AIの回答を取得できないため関連資料を表示します。", "AI is unavailable. Showing matching records.", "AI 暂不可用，显示相关资料。")}</p>` : ""}
 ${unsupported ? `<p>${L("일반선발은 2026학년도 입시결과와 2027학년도 전형별 예상치, 학교추천형과 종합형은 2026학년도 결과를 검색할 수 있어요.", "一般選抜は2026年度の結果と2027年度の予想、学校推薦型・総合型は2026年度の結果を検索できます。", "Search 2026 selection results or 2027 general selection forecasts.", "可以查询2026年选拔结果或2027年一般选拔预测。")}</p>` : ""}
 ${unavailable ? `<p>${L("입시 자료를 불러오지 못했어요. 잠시 후 다시 질문해 주세요.", "入試データを取得できません。再度お試しください。", "Unable to load admissions data. Please try again.", "无法加载入学资料，请重试。")}</p>` : ""}
 ${matches.length ? `<h4>${L("입결 검색 결과","入試検索結果","Admissions results","招生查询结果")}</h4>` : ""}
 ${matches.map(answerCard).join("")}
 ${matches[0]?.series === "special" ? `<p>${L("공개되지 않은 인원은 –로 표시해요. 경쟁률과 최저점은 이 자료에 없어요.", "未掲載の人数は – です。この資料には倍率と最低点がありません。", "Missing counts are shown as –. The source does not include ratios or minimum scores.", "未公布人数以 – 表示。资料中没有竞争比和最低分。")}</p>` : ""}
 ${matches.length || pending || unavailable || unsupported ? "" : `<p>${L("일치하는 자료가 없어요. 대학명이나 학과명을 더해 보세요.", "該当資料がありません。大学名や学科名を追加してください。", "No matching records. Try adding a school or program name.", "未找到匹配的资料。请添加大学或专业名称。")}</p>`}
 </div>`;
}
function advisorPage() {
  const L = adviceText,
    user = accountUser()?.id || 0;
  if (advisor.owner !== user) {
    advisor.owner = user;
    advisor.local = false;
    advisor.turns = [];
  }
  const hasResults = advisor.turns.length > 0;
  const enabled = advisor.enabled && user;
  const gated = advisor.enabled && account.available && !user && !advisor.local;
  const prompts = examples().map((x, i) =>
    `<button data-prompt="${i}">${x} ${icon("arrow", 16)}</button>`
  );
  // Only the index of a public example may follow the user across login.
  let initial = !hasResults && s.q ? s.q.slice(0,800) : "";
  if (enabled && !hasResults) {
    try {
      const choice = sessionStorage.getItem("junirank.advisorExample");
      if (choice !== null) {
        sessionStorage.removeItem("junirank.advisorExample");
        initial ||= examples()[Number(choice)] || "";
      }
    } catch {}
  }
  const gate = `<div class="advisor-entry">
    <button class="advisor-login" data-nav="login" data-next="/ai/">${L("로그인하고 AI 입결 검색하기","ログインしてAI入試検索","Sign in to use AI admissions search","登录后使用 AI 招生查询")}<span>${icon("arrow",21)}</span></button>
    <div class="advisor-note"><small>${L("로그인하면 공개 입시 자료를 바탕으로 AI 답변을 받을 수 있어요.","ログインすると公開資料に基づくAI回答を利用できます。","Sign in for AI answers based on public admissions data.","登录后可根据公开招生信息获取 AI 回答。")}</small>
      <button data-nav="register" data-next="/ai/">${L("회원가입","新規登録","Register","注册")}</button></div>
    <button class="advice-local" data-advice-local>${L("로그인 없이 공개 자료 검색","ログインせずに公開資料を検索","Search public records as a guest","无需登录即可查询公开资料")} →</button>
  </div>`;
  return `<section class="advisor"><div class="advice-head"><h1>${icon("book", 25)} ${L("AI 입결 검색", "AI入試検索", "AI admissions search", "AI 入学查询")}</h1>
 ${hasResults ? `<button data-advice-clear>${icon("reset", 15)}${L("새 질문", "新しい質問", "Start over", "新问题")}</button>` : ""}</div>
 <div class="advisor-feed" aria-live="polite">
 ${
   !hasResults
     ? `<h2>${L("어떤 대학과 학과가 궁금하세요?", "どの大学・学科について知りたいですか？", "Which school or program interests you?", "你想了解哪所大学或专业？")}</h2>
 <p>${L("대학명과 함께 입시결과, 전형별 예상 편차치, 유학생 출원 조건을 물어보세요.", "大学名と入試結果、方式別予想、留学生の出願条件について質問できます。", "Ask about outcomes, forecasts or international eligibility by university.", "可提问录取结果、招生预测及留学生报考条件。")}</p>
 <div class="question-grid">${prompts.slice(0,4).join("")}</div>
 ${gated ? "" : `<details class="advisor-examples"><summary>${L("질문 예시 더 보기", "質問例をもっと見る", "More examples", "更多示例")}</summary><div class="question-grid">${prompts.slice(4).join("")}</div></details>`}`
     : ""
 }
 ${advisor.turns.map(advisorTurn).join("")}</div>
 ${gated ? gate : `<form id="ask"><label><input id="ai-question" aria-describedby="ai-length" value="${h(initial)}" aria-label="${t("AI 입결", "AI入試検索")}" maxlength="800" required autocomplete="off" placeholder="${hasResults ? L("이어서 질문하세요","続けて質問してください","Ask a follow-up","继续提问") : L("대학 입시에 대해 질문하세요", "入試について質問", "Ask about admissions", "请输入入学问题")}">
 <button type="submit" aria-label="${t("검색", "検索")}">${icon("arrow", 21)}</button></label>
 ${enabled ? `<label class="allow-ai"><input type="checkbox" name="generate">${L("질문과 공개 입시 자료를 AI로 보내 답변 받기", "質問と公開資料をAIに送って回答を受け取る", "Send my question and public data to AI for an answer", "将问题及公开数据发送至 AI 以获取回答")}</label>` : ""}
 <div class="advisor-note"><small>${hasResults ? L("이전 질문의 조건을 이어서 검색해요. 합격 여부는 예측하지 않아요.","前の質問の条件を引き継ぎます。合否予測は行いません。","Follow-ups use your previous search. This does not predict admission.","将沿用之前的查询条件，不预测录取结果。") : L("기본 검색은 이 기기에서 공개 입시 자료를 찾아 보여줘요. 합격 예측은 제공하지 않아요.", "通常の検索はこの端末で公開資料を検索します。合否予測は行いません。", "Local search retrieves public records on this device. It does not predict admission.", "默认在本机检索公开资料，不预测录取结果。")}</small><small id="ai-length">${initial.length} / 800</small></div>
 ${advisor.enabled && account.available && !user ? `<button data-nav="login" data-next="/ai/" type="button">${t("로그인", "ログイン")} ${icon("right", 15)}</button>` : ""}</form>`}</section>`;
}
async function askAdvisor(question, generate = false) {
  if (!question) return;
  const previous = advisor.turns.at(-1);
  const waitFor = adviceFollowUp.test(clean(question)) && previous?.lookup;
  const series = adviceSeries(question);
  const matches =
    series || waitFor ? [] : advisorSearch(question, previous?.matches);
  const turn = {
    question,
    matches,
    unsupported: series === "unsupported",
    pending: series
      ? series !== "unsupported"
      : !!waitFor || (generate && matches.length > 0),
  };
  advisor.turns.push(turn);
  if (advisor.turns.length > 6) advisor.turns.shift();
  results();
  document
    .querySelector(".turn:last-child")
    ?.scrollIntoView({ block: "start" });
  if (!turn.pending) return;
  try {
    if (series || waitFor) {
      // Only dependent questions wait. The next lookup needs the actual
      // matches, not the empty array shown while a dataset is downloading.
      turn.lookup = Promise.all([
        waitFor,
        series && loadAdmissionData(series),
      ]).then(() => {
        if (advisor.turns.includes(turn))
          turn.matches = advisorSearch(question, previous?.matches, series);
      });
      await turn.lookup;
      if (!advisor.turns.includes(turn)) return;
    }
    if (generate && turn.matches.length && turn.matches.every((row) => row.ref)) {
      const res = await fetch("/api/advisor", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-J-Unirank": "1",
          "X-J-User": String(advisor.owner),
        },
        body: JSON.stringify({
          question,
          sources: turn.matches.map((row) => row.ref),
        }),
      });
      if (!res.ok) throw Error("provider");
      turn.generated = (await res.json()).answer;
    }
  } catch (err) {
    if (err?.message === "provider") turn.failed = true;
    else if (series || !turn.matches.length) turn.unavailable = true;
    else turn.failed = true;
  }
  delete turn.lookup;
  turn.pending = false;
  if (s.tab === "ai" && advisor.turns.includes(turn)) {
    // Update only this result. Replacing the composer interrupts IME input,
    // drops focus and silently clears the next question's opt-in.
    const index = advisor.turns.indexOf(turn);
    const row = document.querySelectorAll(".advisor-feed .turn")[index];
    if (row) row.outerHTML = advisorTurn(turn);
  }
}
document.addEventListener("input", (e) => {
  if (e.target.id === "ai-question")
    $("#ai-length").textContent = e.target.value.length + " / 800";
});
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
  if (el.hasAttribute("data-advice-local")) {
    advisor.local = true;
    results();
    $("#ai-question").focus();
  }
  if (el.hasAttribute("data-prompt")) {
    const question = examples()[el.dataset.prompt];
    if (!$("#ask")) {
      try { sessionStorage.setItem("junirank.advisorExample", el.dataset.prompt); } catch {}
      return go("login", "", false, { next: "/ai/" });
    }
    if (advisor.enabled && accountUser()) {
      $("#ai-question").value = question;
      $("#ai-length").textContent = question.length + " / 800";
      $("#ai-question").focus();
    } else askAdvisor(question);
  }
  if (el.hasAttribute("data-advice-clear")) {
    advisor.turns = [];
    results();
    $("#ask input").focus();
  }
});
