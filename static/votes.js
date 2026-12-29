"use strict";

(() => {
  const kinds = { all: "", national: "国立", public: "公立", private: "私立" };
  const minimum = 5;
  const root = () => document.getElementById("ju-votes");
  const kind = () =>
    Object.keys(kinds).find((key) => kinds[key] === s.type) || "all";
  const kindName = (key) =>
    kinds[key] ? type(kinds[key]) : t("전체", "すべて");
  const wait = () =>
    `<p class="vs-message" role="status">${t("불러오는 중…", "読み込み中…")}</p>`;
  const participate =
    () => `<button class="vs-btn vs-primary preference-vote" data-vs="participate">
      <span class="preference-full">${t("VS 투표 참여하기", "VS 投票に参加")}</span><span class="preference-compact">${L("VS 투표","VS 投票","Vote","VS 投票")}</span>${icon("arrow", 16)}</button>`;
  const rankingLink = () =>
    `<button class="vs-btn" data-vs="ranking">${t("현재 순위 보기", "現在の順位を見る")}</button>`;
  const modeNote = () =>
    t(
      "개인 모드 · 이 브라우저에만 저장하고 전체 순위에는 반영하지 않아요.",
      "個人モード · このブラウザだけに保存され、全体順位には反映されません。",
    );

  async function api(path, data) {
    if (window.catalog || location.protocol === "file:") throw { status: 503 };
    const init = {
      headers: {
        "X-J-Unirank": "1",
        "X-J-User": String(accountUser()?.id ?? 0),
      },
      cache: "no-store",
    };
    if (data) {
      init.method = "POST";
      init.headers["Content-Type"] = "application/json";
      init.body = JSON.stringify(data);
    }
    const response = await fetch("api/vs/" + path, init);
    if (
      response.status === 409 &&
      (await response.json()).detail === "account_changed"
    )
      throw { reload: true };
    if (!response.ok) throw response;
    return response.json();
  }

  // Offline exports and hosts without a persistent volume have no shared scores.
  // Keep these choices separate. They never get posted, even after reconnecting.
  let memory = null;
  function localRows() {
    const board = read("vsLocal", null);
    if (!Array.isArray(board)) return memory || [];
    return board.filter(
      (r) =>
        r &&
        map.has(r.id) &&
        Number.isFinite(r.rating) &&
        Number.isSafeInteger(r.wins) &&
        Number.isSafeInteger(r.losses) &&
        r.wins >= 0 &&
        r.losses >= 0,
    );
  }

  const wins = (rows) => rows.reduce((total, r) => total + r.wins, 0);
  const order = (a, b) => b.rating - a.rating || b.wins - a.wins;
  function localPair() {
    const schools = db.filter((u) => !kinds[kind()] || u.type === s.type);
    if (schools.length < 2) throw new Error("empty");
    const index = Math.floor(Math.random() * schools.length);
    const [first] = schools.splice(index, 1);
    const peers = schools.slice(Math.max(0, index - 18), index + 18);
    const other = peers[Math.floor(Math.random() * peers.length)];
    return {
      pair: [first.id, other.id],
      voteCount: wins(localRows()),
      local: true,
    };
  }

  function localVote(pair, selected) {
    const rows = localRows();
    const [winner, loser] = [selected, pair.find((id) => id !== selected)].map(
      (id) => {
        let row = rows.find((r) => r.id === id);
        if (!row) {
          row = { id, wins: 0, losses: 0, rating: 1500 };
          rows.push(row);
        }
        return row;
      },
    );
    const delta = 32 / (1 + 10 ** ((winner.rating - loser.rating) / 400));
    winner.wins++;
    winner.rating += delta;
    loser.losses++;
    loser.rating -= delta;
    memory = rows;
    save("vsLocal", rows);
    return { rating: winner.rating, delta };
  }

  const L = (...args) => accountText(...args);
  const points = () => L("점", "点", " pts", "分");
  const rating = (n) => n.toLocaleString(lang, {
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  });
  function filters() {
    return `<div class="${s.tab === "vs" ? "vs" : "ranking"}-kind-tabs" role="group" aria-label="${t("설립 유형", "設置区分")}">
      ${Object.keys(kinds).map((key) => `<button class="chip ${kind() === key ? "active" : ""}"
        data-vs="filter" data-vs-kind="${key}" aria-pressed="${kind() === key}">${kindName(key)}</button>`).join("")}
    </div>`;
  }

  function card(u, i) {
    const id = "vs-info-" + i;
    return `<article class="vote-card">
      <button class="vs-pick vs-choice" data-vs="pick" data-side="${i}" aria-keyshortcuts="${i === 0 ? "ArrowLeft" : "ArrowRight"}">
        ${universityMark(u, true)}
        <span class="vs-kind vs-school-badge">${type(u.type)}</span>
        <strong>${name(u)}</strong><span class="muted">${h(pref(u.pref))}</span>
        <span class="vs-select">${t("선택하기", "選択する")}</span>
        <span class="vs-reference" id="${id}">
          <span class="vs-reference-head"><b>${name(u)}</b><span>${L("2027학년도 입시 참고","2027年度 入試参考","2027 admissions","2027 年入学参考")}</span></span>
          <span class="vs-reference-cut">${t("평균 편차치", "平均偏差値")}<b>${average(u)}</b></span>
          <span class="vs-reference-cut">${t("편차치 범위", "偏差値の範囲")}<b>${band(u)}</b></span>
          <span class="vs-reference-foot">${t(`수치 공개 학과 ${u.count}개`, `偏差値公開 ${u.count}学科`)}
          <b>${L("클릭하여 선택","クリックして選択","Click to select","点击选择")} →</b></span>
        </span>
      </button>
      <button class="vote-reference-toggle" data-vs="info" aria-controls="${id}" aria-expanded="false" aria-label="${name(u)} · ${t("입결 정보 보기", "入試情報を見る")}">
        ${t("입결 정보 보기", "入試情報を見る")}
      </button>
    </article>`;
  }

  function feedback(last) {
    if (!last) return "";
    return `<div class="vs-vote-feedback" role="status">
      <span class="vs-feedback-badge">+${last.delta.toFixed(2)}${L("점 상승", "点上昇", " pts", "分")}</span>
      <p class="vs-feedback-copy"><strong>${name(map.get(last.id))}</strong>
      <span>${L("현재", "現在", "Now", "目前")} <b>${rating(last.rating)}${points()}</b>
      ${last.rank ? " · " + t(`전체 ${last.rank}위`, `総合 ${last.rank}位`) : ""}</span></p>
      <button class="vs-receipt vs-feedback-link" data-open="${h(last.id)}">${L("대학 정보","大学情報","School info","大学信息")} →</button>
    </div>`;
  }

  function resultButton(disabled) {
    return `<button class="vs-btn" data-vs="result" ${disabled ? "disabled" : ""}>
      ${t("나의 선호도 결과 만들기", "好みの結果を作成")}</button>`;
  }

  async function showPair(el, last = null) {
    let match;
    try {
      match = el.match?.local ? localPair() : await api("next?kind=" + kind());
    } catch (error) {
      if (error.status !== 503) throw error;
      match = localPair();
    }
    if (!el.isConnected) return;
    const schools = match.pair.map((id) => map.get(id));
    if (schools.some((u) => !u)) throw new Error("catalog");
    const left = minimum - match.voteCount;
    el.match = match;
    el.innerHTML = `<div class="vote-header">
        <h1>${t("당신의 선택, 대학 투표", "あなたが選ぶ大学投票")}</h1>
        <p>${L("두 대학 중 더 선호하는 대학을 골라주세요. 선택이 모여 대학 선호도 순위를 만듭니다.", "好きな大学を選んでください。皆さんの投票で大学の人気ランキングが決まります。", "Choose the university you prefer. Your votes shape the preference ranking.", "请选择更喜欢的大学。大家的投票将决定大学偏好排名。")}</p>
        <p>${L("잘 모르는 대학이라면 건너뛰고 다음 대진에 참여할 수 있어요.", "よく知らない大学なら、次の対戦に進めます。","If you don’t know the schools, skip to the next pair.","如果不熟悉这两所大学，可以跳到下一组。")}</p>
      </div>
      <section class="vote-panel">
        <div class="vs-toolbar">${filters()}
          <span class="vs-count vote-session-pill" role="status">${t("내 투표", "自分の投票")} <b>${count(match.voteCount)}</b>${lang === "en" ? "" : t("회", "回")}</span>
        </div>
        ${match.local ? `<p class="vs-mode">${modeNote()}</p>` : ""}
        ${feedback(last)}
        <div class="vs-grid"><span class="vs-versus-badge" aria-hidden="true">VS</span>${schools.map(card).join("")}</div>
        <div class="vs-actions">
          <button class="vs-btn" data-vs="skip" aria-keyshortcuts="Space">${t("건너뛰고 다음 대진", "次の対戦へ")}</button>
          ${resultButton(left > 0)}${rankingLink()}
        </div>
        <p class="vs-keyboard-hint"><kbd>←</kbd> ${L("왼쪽 선택","左を選択","Choose left","选择左侧")} · <kbd>→</kbd> ${L("오른쪽 선택","右を選択","Choose right","选择右侧")} · <kbd>Space</kbd> ${t("건너뛰기", "スキップ")}</p>
      </section>
      <p class="vs-caption">${left > 0 ? L(`앞으로 ${left}회 더 선택하면 내 선호도 순위를 볼 수 있어요.`, `あと${left}回の投票で自分の順位を確認できます。`, `Vote ${left} more time${left === 1 ? "" : "s"} to see your ranking.`, `再投${left}次即可查看你的偏好排名。`) + " " : ""}
      ${match.local
        ? t("개인 점수는 이 기기의 선택 기록으로 계산한 Elo 점수예요.", "個人スコアはこの端末の選択履歴による Elo レーティングです。")
        : t("투표 결과는 이용자의 선호도를 보여 주며, 대학의 공식 평가와는 무관합니다.", "投票結果は利用者の好みを示すもので、大学の公式評価とは無関係です。")}
      </p>`;
  }

  function podium(r) {
    const u = map.get(r.id);
    const n = count(r.wins + r.losses);
    return `<button class="vs-best podium-card podium-${r.place}" data-open="${h(r.id)}">
      <span class="podium-rank">${r.place}</span>${universityMark(u, true)}
      <h2>${name(u)}</h2><p><b>${rating(r.rating)}</b> <span>${points()}</span></p>
      <small>${L(`${n}전 · ${count(r.wins)}승`,`${n}戦 · ${count(r.wins)}勝`,`${n} votes · ${count(r.wins)} wins`,`${n}场 · ${count(r.wins)}胜`)}</small></button>`;
  }

  function rankRow(r) {
    const u = map.get(r.id);
    if (s.tab === "result") {
      return `<li><button class="vs-row ranking-row" data-open="${h(r.id)}">
        <b class="rank-number ${r.place <= 3 ? "top rank-" + r.place : ""}">${r.place}</b>
        ${universityMark(u)}
        <span class="rank-name">${name(u)}<small>${L(`선택 ${r.wins} · 상대 선택 ${r.losses}`, `選択 ${r.wins} · 相手を選択 ${r.losses}`, `Chosen ${r.wins} · Other school ${r.losses}`, `选择 ${r.wins} · 对方 ${r.losses}`)}</small></span>
        <strong class="rank-rating">${r.rating.toFixed(1)}${points()}</strong>
      </button></li>`;
    }
    const n = count(r.wins + r.losses), w = count(r.wins), l = count(r.losses);
    return `<li><button class="vs-row preference-school" data-open="${h(r.id)}">
      <b class="preference-place ${r.place <= 3 ? "top" : ""}">${r.place}</b>${universityMark(u)}
      <span class="preference-name"><strong>${name(u)}</strong><small>${type(u.type)} · ${h(pref(u.pref))}</small></span>
      <span class="preference-rating">${r.rating.toFixed(2)}<small>Rating</small></span></button>
      <small class="preference-games">${L(`${n}전 · ${w}승 · ${l}패`,`${n}戦 · ${w}勝 · ${l}敗`,`${n} votes · ${w} wins · ${l} losses`,`${n}场 · ${w}胜 · ${l}负`)}</small>
      <div class="preference-actions">${actions(u)}</div></li>`;
  }

  function more(el) {
    const { rows } = el;
    const list = el.querySelector(".vs-list");
    const start = list.children.length;
    const limit = start ? start + 40 : Math.max(40, Math.min(rows.length, Number(s.show) || 40));
    list.insertAdjacentHTML(
      "beforeend",
      rows
        .slice(start, limit)
        .map(rankRow)
        .join(""),
    );
    const button = el.querySelector('[data-vs="more"]');
    if (!button) return;
    if (start) {
      s.show = list.children.length;
      update();
    }
    button.hidden = rows.length === list.children.length;
    if (!button.hidden) button.textContent = t("더 보기", "もっと見る");
  }

  function filterRanking(el) {
    const query = unitQuery(s.q);
    const searching = Boolean(clean(s.q));
    // Filter after ranking. A single search result keeps its actual place.
    el.rows = searching ? el.board.filter((row) => {
      const u = map.get(row.id);
      return query.some((words) => words.every((word) => schoolMatches(u, word)))
        || u.units.some((p) => unitMatches(u, p, query));
    }) : el.board;
    el.querySelector(".podium-grid").hidden = searching;
    const total = count(el.rows.length);
    el.querySelector(".preference-count").textContent = t(`${total}개 대학`, `${total}校`);
    el.querySelector(".preference-empty").hidden = el.rows.length > 0;
    el.querySelector(".vs-list").replaceChildren();
    more(el);
  }

  async function showRanking(el) {
    let board,
      preview = false;
    try {
      board = (await api("ranking")).ranking;
    } catch (error) {
      if (error.status !== 503) throw error;
      preview = true;
      board = db
        .filter((u) => u.avg != null)
        .map((u) => ({
          id: u.id,
          rating: 1500 + 20 * (u.avg - 50),
          wins: 0,
          losses: 0,
        }))
        .sort(order);
    }
    if (!el.isConnected) return;
    const rows = board.filter(
      (r) => map.has(r.id) && (!kinds[kind()] || map.get(r.id).type === s.type),
    );
    rows.forEach((r, i) => {
      r.place =
        i && rows[i - 1].rating === r.rating ? rows[i - 1].place : i + 1;
    });
    el.board = rows;
    const empty = !rows.some((r) => r.wins || r.losses);
    const title =
      preview || empty
        ? t("초기 점수 미리보기", "初期スコアのプレビュー")
        : t("선호도 순위", "人気ランキング");
    const hint = t("대학명, 학과명, 지역을 검색하세요", "大学名・学科・地域から検索");
    el.innerHTML = `<form class="preference-search section-top" role="search">
        <div class="search">${icon("search", 21)}
          <input id="preference-query" type="search" maxlength="100" autocomplete="off" placeholder="${hint}" aria-label="${hint}" value="${h(s.q)}">
          <button type="submit">${t("검색", "検索")}</button>
        </div>
      </form>
      <div class="ranking-filter-bar">${filters()}${participate()}</div>
      <div class="podium-grid">${rows.slice(0, 3).map(podium).join("")}</div>
      <div class="vs-board preference-board">
        <h2 aria-live="polite">${kindName(kind())} ${title} (<span class="preference-count"></span>)</h2>
        <p class="preference-empty" hidden>${t("조건에 맞는 결과가 없어요.", "条件に一致する結果がありません。")}</p>
        <ol class="vs-list"></ol>
        <button class="preference-more" data-vs="more"></button>
      </div>
       <div class="vs-notice">${icon("info", 17)}
        <p>${
          preview
            ? t(
                "개인 모드에서는 전체 투표를 집계하지 않아요. 평균 편차치로 계산한 초기 점수만 표시합니다.",
                "個人モードでは全体の投票を集計しません。平均偏差値による初期スコアのみ表示しています。",
              )
            : (empty
                ? t(
                    "첫 투표 전이라 초기 점수만 표시해요. ",
                    "初回投票前のため初期スコアを表示しています。",
                  )
                : "") +
              t(
                "평균 편차치로 초기 점수를 정하고 VS 투표마다 Glicko-2로 점수를 갱신해요. 투표 수가 적은 대학은 순위가 크게 바뀔 수 있어요.",
                "平均偏差値から初期スコアを算出し、VS 投票ごとに Glicko-2 で更新します。投票が少ない大学は順位が大きく変わる場合があります。",
              )
        }
        </p>
      </div>
`;
    filterRanking(el);
  }

  async function showResult(el) {
    if (s.result === "create") {
      el.innerHTML = `<div class="ranking-personal vs-intro"><h1>${L("나의 선호도 결과", "私の好みの結果", "My preferences", "我的偏好结果")}</h1>
        <p>${L("5번 이상 선택한 투표를 바탕으로 결과를 만듭니다.", "5回以上の投票で結果を作成します。", "Make at least five choices to create your results.", "至少投票五次后即可生成结果。")}</p>
        <div class="vs-actions">${resultButton(false)}${participate()}</div>
        <p role="alert" class="vs-caption"></p></div>`;
      return;
    }
    const local = s.result === "local";
    if (!local && !/^[0-9a-f-]{36}$/.test(s.result)) throw { status: 404 };
    let result;
    if (local) {
      const rows = localRows();
      if (wins(rows) < minimum) throw { status: 404 };
      result = {
        top10: rows
          .filter((r) => r.wins > 0)
          .sort(order)
          .slice(0, 10),
        voteCount: wins(rows),
      };
    } else result = await api("results/" + s.result);
    if (!el.isConnected) return;
    el.rows = result.top10
      .filter((r) => map.has(r.id))
      .map((r, i) => ({ ...r, place: i + 1 }));
    if (!el.rows.length) throw { status: 404 };
    const n = count(result.voteCount), top = "TOP " + el.rows.length;
    el.innerHTML = `<div class="ranking-personal">
      <div class="vs-intro"><h1>${t("나의 대학 선호도 결과", "大学の好み診断結果")}</h1>
        <p>${L(`${n}회 투표로 뽑은 나의 ${top}`, `${n}回の投票から選んだ ${top}`, `My ${top} from ${n} votes`, `${n}次投票选出的 ${top}`)}</p>
      </div>
      <ol class="vs-list ranking-list"></ol>
      <div class="vs-actions">
        <button class="vs-btn vs-primary" data-vs="participate">${L("다시 투표하기","もう一度投票","Vote again","再次投票")}</button>
        <button class="vs-btn" data-vs="ranking">${t("전체 대학 선호도 순위","全大学人気ランキング")}</button>
        <button class="vs-btn" data-vs="copy">${icon("link", 17)}
          ${local ? t("결과 텍스트 복사", "結果をテキストでコピー") : t("결과 링크 복사", "結果のリンクをコピー")}
        </button>

      </div>
      <p class="vs-caption">${
        local
          ? modeNote()
          : t(
              "링크를 가진 사람은 누구나 이 결과를 볼 수 있어요. 비회원 결과는 30일 동안 보관합니다.",
              "リンクを知っている方は誰でも結果を閲覧できます。ゲストの結果は30日間保存されます。",
            )
      }</p>
    </div>`;
    more(el);
  }

  async function copyResult(el) {
    const text =
      s.result === "local"
        ? `J-unirank TOP ${el.rows.length}\n` +
          el.rows
            .map((r) => {
              const u = map.get(r.id);
              return `${r.place}. ${lang === "en" && u.en ? u.en : t(u.ko, u.ja)}`;
            })
            .join("\n")
        : new URL(pageHref("result", { result: s.result }), location.href).href;
    try {
      await navigator.clipboard.writeText(text);
      toast(t("복사했어요.", "コピーしました。"));
    } catch {
      if (!el.isConnected) return;
      let field = el.querySelector("textarea");
      if (!field) {
        field = document.createElement("textarea");
        field.readOnly = true;
        field.setAttribute("aria-label", t("복사할 내용", "コピーする内容"));
        el.querySelector(".vs-actions").after(field);
      }
      field.value = text;
      field.select();
      toast(
        t(
          "선택한 내용을 직접 복사해 주세요.",
          "選択した内容をコピーしてください。",
        ),
      );
    }
  }

  async function action(el, button) {
    const { vs, vsKind, side } = button.dataset;
    if (vs === "filter") return go(s.tab, s.tab === "preference" ? s.q : "", false, { type: kinds[vsKind] });
    if (vs === "participate" || vs === "ranking")
      return go(vs === "participate" ? "vs" : "preference", "", false, {
        type: kinds[kind()],
      });
    if (vs === "reload") return location.reload();
    if (vs === "retry") return load(el);
    if (vs === "more") return more(el);
    if (vs === "copy") return copyResult(el);
    if (vs === "info") {
      const opening = button.getAttribute("aria-expanded") !== "true";
      for (const toggle of el.querySelectorAll("[data-vs=info]")) {
        const expanded = toggle === button && opening;
        toggle.closest(".vote-card").classList.toggle("reference-open", expanded);
        toggle.setAttribute("aria-expanded", String(expanded));
        toggle.textContent = expanded
          ? L("입결 정보 접기", "入試情報を閉じる", "Hide admissions", "收起入学信息")
          : t("입결 정보 보기", "入試情報を見る");
        toggle.setAttribute("aria-label", toggle.closest(".vote-card").querySelector("strong").textContent + " · " + toggle.textContent);
      }
      return;
    }
    const match = el.match;
    if (vs === "result") {
      let id;
      try {
        id = match?.local ? "local" : (await api("result", {})).id;
      } catch (error) {
        if (s.result !== "create" || ![409, 503].includes(error.status)) throw error;
        if (error.status === 503 && wins(localRows()) >= minimum) id = "local";
        else {
          el.querySelector("[role=alert]").textContent = L("5번 이상 선택한 후 다시 시도해 주세요.", "5回以上選択してから再試行してください。", "Vote at least five times before creating your results.", "请至少投票五次后重试。");
          return;
        }
      }
      if (el.isConnected) go("result", "", false, { result: id });
      return;
    }
    if (vs !== "pick" && vs !== "skip") return;
    const restoreFocus = document.activeElement === button && button.matches(":focus-visible");
    const selected = vs === "pick" ? match.pair[side] : null;
    if (selected) button.closest(".vote-card").classList.add("is-picked");
    let receipt;
    if (!match.local)
      receipt = await api("vote", { challenge: match.challenge, selected });
    else if (selected) receipt = localVote(match.pair, selected);
    if (el.isConnected) {
      await showPair(el, selected ? { id: selected, ...receipt } : null);
      if (restoreFocus && el.isConnected && document.activeElement === document.body)
        el.querySelector(selected ? `[data-side="${side}"]` : '[data-vs="skip"]').focus({ preventScroll: true });
    }
  }

  function load(el) {
    el.innerHTML = wait();
    if (s.tab === "vs") return showPair(el);
    if (s.tab === "result") return showResult(el);
    return showRanking(el);
  }

  async function run(el, button) {
    if (!el || el.working) return;
    el.working = true;
    el.setAttribute("aria-busy", "true");
    try {
      await (button ? action(el, button) : load(el));
    } catch (error) {
      if (!el.isConnected) return;
      const missing = error.status === 404;
      const message = missing
        ? t(
            "결과 링크가 만료되었거나 존재하지 않아요.",
            "結果が存在しないか、有効期限が切れました。",
          )
        : error.status === 409
          ? t(
              "투표 정보가 만료되었어요. 대진을 다시 불러와 주세요.",
              "投票情報の期限が切れました。対戦を再読み込みしてください。",
            )
          : error.status === 429
            ? t(
                "요청이 많아요. 잠시 후 다시 시도해 주세요.",
                "しばらく待ってからもう一度お試しください。",
              )
            : t(
                "정보를 불러오지 못했어요. 연결을 확인해 주세요.",
                "読み込めませんでした。接続を確認してください。",
              );
      el.innerHTML = `<div class="vs-message" role="alert"><p>${message}</p>
        ${missing ? participate() : `<button class="vs-btn" data-vs="${error.reload ? "reload" : "retry"}">${t("다시 불러오기", "再読み込み")}</button>`}</div>`;
    } finally {
      el.working = false;
      el.removeAttribute("aria-busy");
    }
  }

  document.addEventListener("input", (event) => {
    if (event.target.id !== "preference-query") return;
    s.q = event.target.value;
    s.show = "";
    filterRanking(root());
    update();
  });
  document.addEventListener("submit", (event) => {
    if (!event.target.matches(".preference-search")) return;
    event.preventDefault();
    root().querySelector(".preference-board").scrollIntoView({ block: "start" });
  });
  document.addEventListener("click", (event) => {
    const button = event.target.closest("#ju-votes button[data-vs]");
    if (button) run(root(), button);
  });
  document.addEventListener("keydown", (event) => {
    if (
      !root() ||
      s.tab !== "vs" ||
      event.repeat ||
      event.defaultPrevented ||
      event.metaKey ||
      event.altKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.isComposing ||
      document.querySelector("dialog[open],#menu-panel:not([hidden])") ||
      event.target.closest("input,select,textarea,[contenteditable],.site-head,.site-footer")
    )
      return;
    if (event.key === " " && event.target.closest("button,a")) return;
    const action = {
      ArrowLeft: '[data-side="0"]',
      ArrowRight: '[data-side="1"]',
      " ": '[data-vs="skip"]',
      s: '[data-vs="skip"]',
    }[event.key];
    const button = action && root().querySelector(action);
    if (button) {
      event.preventDefault();
      button.click();
    }
  });
  window.votePage = () => `<section id="ju-votes">${wait()}</section>`;
  window.voteRender = () => run(root());
  window.voteHistory = (page) => {
    const index = Number(page);
    return api("results?page=" + (Number.isInteger(index) && index >= 0 && index <= 100000 ? index : 0));
  };
})();
