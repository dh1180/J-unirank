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
    () => `<button class="vs-btn vs-primary" data-vs="participate">
      ${t("VS 투표 참여하기", "VS 投票に参加")}${icon("arrow", 16)}</button>`;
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

  function filters() {
    return `<div class="vs-filters" role="group" aria-label="${t("설립 유형", "設置区分")}">
      ${Object.keys(kinds)
        .map(
          (key) => `<button data-vs="filter" data-vs-kind="${key}"
        aria-pressed="${kind() === key}">${kindName(key)}</button>`,
        )
        .join("")}
    </div>`;
  }

  function card(u, i) {
    const id = "vs-info-" + i;
    return `<div class="vs-team">
      <button class="vs-pick" data-vs="pick" data-side="${i}">
        <span class="vs-face">
          ${universityMark(u, true)}
          <span class="vs-kind">${type(u.type)}</span>
          <strong>${name(u)}</strong><small>${icon("pin", 14)}${h(pref(u.pref))}</small>
        </span>
        <span class="vs-face vs-reference" id="${id}" hidden>
          <strong>${name(u)}</strong>
          <span>${t("평균 편차치", "平均偏差値")}<b>${average(u)}</b></span>
          <span>${t("편차치 범위", "偏差値の範囲")}<b>${band(u)}</b></span>
          <small>${t(`수치 공개 학과 ${u.count}개`, `偏差値公開 ${u.count}学科`)}</small>
        </span>
        <span class="vs-select">${t("선택하기", "選択する")}${icon("arrow", 16)}</span>
      </button>
      <button class="vs-toggle" data-vs="info" aria-controls="${id}" aria-expanded="false">
        ${icon("book", 15)}${t("입결 정보 보기", "入試情報を見る")}
      </button>
    </div>`;
  }

  function feedback(last) {
    if (!last) return "";
    return `<button class="vs-receipt" data-open="${h(last.id)}">
      ${icon("check", 18)} <b>${name(map.get(last.id))}</b>
      ${last.rating.toFixed(2)} <em>+${last.delta.toFixed(2)}</em>
      ${last.rank ? t(`전체 ${last.rank}위`, `総合 ${last.rank}位`) : t("내 점수", "個人スコア")}
      ${icon("right", 14)}
    </button>`;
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
    el.innerHTML = `<div class="vs-play">
      <div class="vs-intro">
        <h1>${t("당신의 선택, 대학 투표", "あなたが選ぶ大学投票")}</h1>
        <p>${t("둘 다 합격했다면 어느 대학에 진학할 건가요?", "両方に合格したら、どちらに進学しますか？")}<br>
        ${t("고르기 어려우면 다음 대진으로 건너뛸 수 있어요.", "迷ったら次の対戦に進めます。")}</p>
      </div>
      <div class="vs-panel">
        <div class="vs-bar">${filters()}
          <span class="vs-count" role="status">${t("내 투표", "投票数")} <b>${count(match.voteCount)}</b>${lang === "en" ? "" : t("회", "回")}</span>
        </div>
        ${match.local ? `<p class="vs-mode">${modeNote()}</p>` : ""}
        <div class="vs-feedback" aria-live="polite">${feedback(last)}</div>
        <div class="vs-arena">${schools.map(card).join("")}<span class="vs-badge" aria-hidden="true">VS</span></div>
        <div class="vs-actions">
          <button class="vs-btn" data-vs="skip">${t("건너뛰고 다음 대진", "次の対戦へ")}${icon("arrow", 16)}</button>
          <button class="vs-btn vs-primary" data-vs="result" ${left > 0 ? "disabled" : ""}>
            ${t("나의 선호도 결과 만들기", "好みの結果を作成")}
          </button>
          ${rankingLink()}
        </div>
        <p class="vs-caption">${
          left > 0
            ? t(
                `앞으로 ${left}회 더 선택하면 나의 TOP 10을 볼 수 있어요.`,
                `あと${left}回投票すると、あなたの TOP 10 が見られます。`,
              )
            : t(
                "선택한 대학 중 최대 10곳을 순위로 볼 수 있어요.",
                "選んだ大学を最大10校までランキングで確認できます。",
              )
        }</p>
        <p class="vs-keys"><kbd>←</kbd> <kbd>→</kbd> ${t("선택", "選択")}　<kbd>Space</kbd> ${t("건너뛰기", "スキップ")}</p>
      </div>
      <p class="vs-caption">${
        match.local
          ? t(
              "개인 점수는 이 기기의 선택 기록으로 계산한 Elo 점수예요.",
              "個人スコアはこの端末の選択履歴による Elo レーティングです。",
            )
          : t(
              "투표 결과는 이용자의 선호도를 보여 주며, 대학의 공식 평가와는 무관합니다.",
              "投票結果は利用者の好みを示すもので、大学の公式評価とは無関係です。",
            )
      }</p>
    </div>`;
  }

  const games = (r) =>
    t(
      `${count(r.wins + r.losses)}전 ${count(r.wins)}승 ${count(r.losses)}패`,
      `${count(r.wins + r.losses)}戦 ${count(r.wins)}勝 ${count(r.losses)}敗`,
    );
  const place = (r) =>
    `<span class="vs-place">${r.place}${t("위", "位")}</span>`;
  function podium(r) {
    const u = map.get(r.id);
    return `<button class="vs-best" data-open="${h(r.id)}">
      ${place(r)}${universityMark(u, true)}
      <b>${name(u)}</b><strong>${r.rating.toFixed(2)}</strong>
      <small>${games(r)}</small></button>`;
  }

  function rankRow(r) {
    const u = map.get(r.id);
    return `<li><button class="vs-row" data-open="${h(r.id)}">
      ${place(r)}${universityMark(u)}
      <span class="vs-school"><b>${name(u)}</b><small>${type(u.type)} · ${h(pref(u.pref))}</small></span>
      <small class="vs-games">${games(r)}</small>
      <span class="vs-rating">${r.rating.toFixed(2)}<small>Rating</small></span>
      ${icon("right", 17)}</button></li>`;
  }

  function more(el) {
    const { rows } = el;
    const list = el.querySelector(".vs-list");
    const start = list.children.length;
    list.insertAdjacentHTML(
      "beforeend",
      rows
        .slice(start, start + 40)
        .map(rankRow)
        .join(""),
    );
    const button = el.querySelector('[data-vs="more"]');
    if (!button) return;
    if (rows.length === list.children.length) button.remove();
    else
      button.textContent =
        t("더 보기", "もっと見る") +
        `  (${list.children.length}/${rows.length})`;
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
    el.rows = rows;
    const empty = !wins(board);
    const title =
      preview || empty
        ? t("초기 점수 미리보기", "初期スコアのプレビュー")
        : t("선호도 순위", "人気ランキング");
    el.innerHTML = `<div class="vs-bar">${filters()}${participate()}</div>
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
      <div class="vs-podium">${rows.slice(0, 3).map(podium).join("")}</div>
      <div class="vs-board">
        <h2>${kindName(kind())} ${title} <small>${t(`${rows.length}개 대학`, `${rows.length}校`)}</small></h2>
        <ol class="vs-list"></ol>
        <button class="vs-btn vs-more" data-vs="more"></button>
      </div>`;
    more(el);
  }

  async function showResult(el) {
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
    el.innerHTML = `<div class="vs-play">
      <div class="vs-intro"><h1>${t("나의 대학 선호도 결과", "大学の好み診断結果")}</h1>
        <p>${t(`${count(result.voteCount)}회 투표로 뽑은 나의 TOP 10`, `${count(result.voteCount)}回の投票から選んだ TOP 10`)}</p>
      </div>
      <div class="vs-board"><ol class="vs-list"></ol></div>
      <div class="vs-actions">
        <button class="vs-btn vs-primary" data-vs="copy">${icon("link", 17)}
          ${local ? t("결과 텍스트 복사", "結果をテキストでコピー") : t("결과 링크 복사", "結果のリンクをコピー")}
        </button>
        ${participate()}${rankingLink()}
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
        ? "J-unirank TOP 10\n" +
          el.rows
            .map((r) => {
              const u = map.get(r.id);
              return `${r.place}. ${lang === "en" && u.en ? u.en : t(u.ko, u.ja)}`;
            })
            .join("\n")
        : location.origin +
          location.pathname +
          "#tab=result&result=" +
          s.result +
          "&lang=" +
          lang;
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
    if (vs === "filter") return go(s.tab, "", false, { type: kinds[vsKind] });
    if (vs === "participate" || vs === "ranking")
      return go(vs === "participate" ? "vs" : "preference", "", false, {
        type: kinds[kind()],
      });
    if (vs === "reload") return location.reload();
    if (vs === "retry") return load(el);
    if (vs === "more") return more(el);
    if (vs === "copy") return copyResult(el);
    if (vs === "info") {
      const [front, back] = button.parentNode.querySelectorAll(".vs-face");
      front.hidden = !front.hidden;
      back.hidden = !front.hidden;
      button.setAttribute("aria-expanded", String(front.hidden));
      button.innerHTML =
        icon("book", 15) +
        (front.hidden
          ? t("대학 정보 보기", "大学情報を見る")
          : t("입결 정보 보기", "入試情報を見る"));
      return;
    }
    const match = el.match;
    if (vs === "result") {
      const id = match.local ? "local" : (await api("result", {})).id;
      if (el.isConnected) go("result", "", false, { result: id });
      return;
    }
    if (vs !== "pick" && vs !== "skip") return;
    const selected = vs === "pick" ? match.pair[side] : null;
    if (selected) button.classList.add("vs-picked");
    let receipt;
    if (!match.local)
      receipt = await api("vote", { challenge: match.challenge, selected });
    else if (selected) receipt = localVote(match.pair, selected);
    if (el.isConnected)
      await showPair(el, selected ? { id: selected, ...receipt } : null);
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
      document.querySelector("dialog[open]") ||
      event.target.closest("input,select,textarea,[contenteditable]")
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
})();
