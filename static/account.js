"use strict";

// Guest data stays on this device. Account data lives only in memory and on
// the server so a second user of the same browser does not inherit it.
const account = {
  user: null,
  providers: [],
  available: false,
  majors: new Set(),
  visits: [],
  scores: {},
  saved: {},
  pending: Promise.resolve(),
  failed: false,
  search: "",
  sort: "recent",
};
function accountUser() {
  return account.user;
}
function accountText(ko, ja, en, zh) {
  return { ko, ja, en, zh }[lang] ?? ko;
}
async function accountRequest(path = "", method = "GET", body) {
  const headers = { Accept: "application/json" };
  if (method !== "GET") {
    headers["Content-Type"] = "application/json";
    headers["X-J-Unirank"] = "1";
    if (account.user) headers["X-J-User"] = String(account.user.id);
  }
  const res = await fetch("/api/account" + path, {
    method,
    headers,
    body: JSON.stringify(body),
    cache: "no-store",
    credentials: "same-origin",
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) {
    const detail =
      typeof data?.detail === "string" && lang === "ko"
        ? data.detail
        : res.status === 401
          ? accountText(
              "아이디와 비밀번호를 확인하세요.",
              "IDとパスワードをご確認ください。",
              "Check your username and password.",
              "请检查用户名和密码。",
            )
          : res.status === 409
            ? accountText(
                "계정 정보를 확인하고 다시 시도하세요.",
                "アカウント情報をご確認ください。",
                "Check your account details and try again.",
                "请检查账户信息后重试。",
              )
            : accountText(
                "요청을 처리하지 못했어요. 잠시 후 다시 시도하세요.",
                "時間をおいて再度お試しください。",
                "Please try again later.",
                "请稍后重试。",
              );
    throw Object.assign(new Error(detail), { status: res.status });
  }
  return data;
}
function accountUnit(key) {
  const [id, index] = String(key).split(":");
  if (key !== id + ":" + index || !/^\d+$/.test(index)) return;
  const u = map.get(id);
  const p = u?.units[index];
  if (p && String(p.index) === index) return { u, p, key };
}
function accountSnapshot() {
  return {
    fav: [...fav],
    majors: [...account.majors],
    comp: [...comp],
    history: [...account.visits],
    scores: { ...account.scores },
  };
}
function guestList(key) {
  const list = read(key, []);
  if (!Array.isArray(list)) return [];
  if (key !== "majors") return [...new Set(list.filter((v) => typeof v === "string"))];
  // Keep bookmarks attached to the same program when the catalog is reordered.
  const units = list
    .map((entry) => {
      if (!Array.isArray(entry)) return typeof entry === "string" ? entry : null;
      const [id, faculty, major] = entry;
      const p = map
        .get(id)
        ?.units.find(
          (unit) => unit.facultyJa === faculty && unit.majorJa === major,
        );
      return p ? id + ":" + p.index : null;
    })
    .filter(accountUnit);
  return [...new Set(units)];
}
function setAccount(data) {
  advisor.turns = [];
  scoreOptions.schools = "";
  scoreOptions.min = 1;
  account.user = data?.user || null;
  if (data?.providers) account.providers = data.providers;
  account.search = "";
  account.sort = "recent";
  account.failed = false;
  const list = (key) =>
    account.user ? data.state?.[key] || [] : guestList(key);
  fav = new Set(list("fav").filter((id) => map.has(id)));
  comp = new Set(
    list("comp")
      .filter((id) => map.has(id))
      .slice(0, 3),
  );
  account.majors = new Set(list("majors").filter(accountUnit).slice(0, 1000));
  account.visits = list("history")
    .filter((id) => map.has(id))
    .slice(0, 100);
  account.scores = {};
  plan.draft = {};
  plan.profile = null;
  plan.expanded = false;
  if (account.user && data.state?.scores) {
    const scores = data.state.scores;
    try {
      const valid = normalizeScores(scores);
      if (Object.keys(valid).length) {
        plan.profile = valid;
        plan.draft = { ...scores };
        account.scores = { ...scores };
      }
    } catch {
      // A saved selection from an older score scheme may no longer be valid.
    }
  }
  account.saved = accountSnapshot();
}
async function initAccount() {
  if (!window.catalog) {
    try {
      setAccount(await accountRequest());
      account.available = true;
      return;
    } catch {
      // A static export or unavailable account service still supports guests.
    }
  }
  setAccount(null);
  account.available = false;
}
function accountSync() {
  const user = account.user;
  if (!user) {
    save(
      "majors",
      [...account.majors]
        .map(accountUnit)
        .filter(Boolean)
        .map(({ u, p }) => [u.id, p.facultyJa, p.majorJa]),
    );
    return Promise.resolve(true);
  }
  // Queue changes in order and PATCH only changed fields. A page view must
  // never overwrite favorites or saved scores changed on another device.
  account.pending = account.pending.then(async () => {
    if (account.user !== user) return false;
    const next = accountSnapshot();
    const changes = Object.fromEntries(
      Object.entries(next).filter(
        ([key, value]) =>
          JSON.stringify(value) !== JSON.stringify(account.saved[key]),
      ),
    );
    try {
      if (Object.keys(changes).length) {
        // Keep bookmarks and recent visits made on other devices.
        const base = {};
        for (const key of ["fav", "majors", "history"])
          if (changes[key]) base[key] = account.saved[key];
        const result = await accountRequest("/state", "PATCH", { ...changes, base });
        if (account.user !== user) return false;
        for (const key of Object.keys(base)) {
          if (key === "history") {
            if (JSON.stringify(account.visits) === JSON.stringify(next.history)) {
              next.history = result.state.history;
              account.visits = [...next.history];
            }
            continue;
          }
          const list = key === "fav" ? fav : account.majors;
          // A later local change is already queued and has its own delta.
          if (JSON.stringify([...list]) !== JSON.stringify(next[key])) continue;
          if (JSON.stringify(result.state[key]) === JSON.stringify(next[key])) continue;
          next[key] = result.state[key];
          list.clear();
          for (const entry of next[key]) list.add(entry);
          if ($("#acct-lists")) {
            $("#acct-lists").innerHTML = accountLists();
            $(".acct-overview [data-user-action=schools] b").textContent = fav.size;
            $(".acct-overview [data-user-action=majors] b").textContent = account.majors.size;
          }
        }
      }
      if (account.user !== user) return false;
      account.saved = next;
      account.failed = false;
      if ($("#acct-sync-error")) $("#acct-sync-error").hidden = true;
      return true;
    } catch (err) {
      if (account.user !== user) return false;
      if ([401, 409].includes(err.status)) {
        setAccount(null);
        go("login");
        toast(
          t(
            "세션이 변경됐어요. 다시 로그인하세요.",
            "再度ログインしてください。",
          ),
        );
      } else {
        account.failed = true;
        if ($("#acct-sync-error")) $("#acct-sync-error").hidden = false;
        toast(
          t(
            "저장 실패 · 마이페이지에서 다시 시도하세요.",
            "保存できませんでした。マイページから再試行してください。",
          ),
        );
      }
      return false;
    }
  });
  return account.pending;
}
function trackVisit(u) {
  if (!u || account.visits[0] === u.id) return;
  account.visits = [u.id, ...account.visits.filter((id) => id !== u.id)].slice(
    0,
    100,
  );
  if (account.user) accountSync();
  else save("history", account.visits);
}
function accountHeader() {
  const title = accountText("마이페이지", "マイページ", "My page", "我的主页");
  return `<button class="acct-home" data-nav="mypage" aria-label="${title}" title="${title}">
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="7.5" r="4"/><path d="M4 21v-2a8.5 6 0 0 1 16 0v2"/></svg>
    <span>${title}</span></button>${account.user ? "" : `<button class="acct-login" data-nav="login">${accountText("로그인", "ログイン", "Sign in", "登录")}</button>`}`;
}
function majorFavorite(u, p) {
  const key = u.id + ":" + p.index;
  const active = account.majors.has(key);
  const label = active
    ? accountText(
        "관심 학과 해제",
        "お気に入り学科から削除",
        "Remove saved major",
        "取消收藏专业",
      )
    : accountText("관심 학과 저장", "学科を保存", "Save major", "收藏专业");
  return `<button type="button" class="acct-bookmark" data-bookmark="${h(key)}" aria-pressed="${active}" aria-label="${label}" title="${label}">
    <svg width="19" height="19" viewBox="0 0 24 24" fill="${active ? "currentColor" : "none"}" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h12a1 1 0 0 1 1 1v17l-7-5-7 5V4a1 1 0 0 1 1-1Z"/></svg></button>`;
}
function accountScoreButton() {
  const message = account.user
    ? t(
        "계정에 저장한 점수만 다음 로그인에도 유지돼요.",
        "アカウントに保存した成績だけが次回も表示されます。",
      )
    : t(
        "응시한 과목만 입력하세요. 로그인 후 직접 저장한 경우에만 점수를 서버로 보내요.",
        "受験した科目のみ入力してください。ログイン後、保存を選んだ場合のみサーバーに送信します。",
      );
  return `<p>${message}</p>${account.user ? `<button type="button" class="acct-score" data-user-action="scores">${t("계정에 점수 저장", "成績を保存")}</button>` : ""}`;
}
function accountLink(tab, title, css = "acct-btn") {
  if (tab === "subjects")
    return `<button type="button" class="${css}" data-mode="major">${title}</button>`;
  const next = ["login","register"].includes(tab) && accountDestinations.has(s.next)
    ? ` data-next="${h(s.next)}"` : "";
  return `<button type="button" class="${css}" data-nav="${tab}"${next}>${title}</button>`;
}
function accountField(label, name, type, extra = "") {
  return `<label class="acct-field"><span>${label}</span><input name="${name}" type="${type}" ${extra}></label>`;
}
function accountAlert() {
  return '<p class="acct-error" role="alert"></p>';
}
const accountDestinations = new Map([
  ["/mypage/", "mypage"],
  ["/admin/", "admin"],
  ["/mypage/history/", "history"],
  ["/mypage/compare/", "workspace"],
  ["/ai/", "ai"],
  ["/vs/", "vs"],
  ["/universities/", "directory"],
  ["/admissions/compare/", "score"],
]);
function accountGate(tab) {
  const L = accountText;
  const admin = tab === "admin", history = tab === "history";
  const denied = admin && account.user;
  const title = denied
    ? L("관리자 권한이 필요합니다","管理者権限が必要です","Administrator access required","需要管理员权限")
    : admin ? L("관리자 로그인","管理者ログイン","Administrator sign-in","管理员登录")
    : history ? L("내 투표 기록","投票履歴","My voting history","我的投票记录")
    : L("마이페이지","マイページ","My page","我的主页");
  const body = denied
    ? L("이 계정으로는 운영 정보를 조회할 수 없습니다.","このアカウントでは運営情報を閲覧できません。","This account cannot access operating data.","此账户无法访问运营信息。")
    : admin ? L("관리자 계정으로 로그인해 서비스 상태와 이용 현황을 확인하세요.","管理者アカウントでログインし、利用状況をご確認ください。","Sign in with an administrator account to review usage.","请使用管理员账户登录以查看使用情况。")
    : history ? L("로그인 후 내 기록을 확인할 수 있습니다.","ログインすると投票履歴を確認できます。","Sign in to see your voting history.","登录后即可查看投票记录。")
    : L("관심 대학과 학과를 모아두고, 최대 세 대학의 입결을 한눈에 비교해 보세요.","大学・学科を保存して、最大3校の入試結果を比較できます。","Save schools and majors and compare admission results for up to three universities.","收藏大学和专业，并对比最多三所大学的录取结果。");
  const action = denied
    ? L("내 마이페이지로 이동","マイページへ","My page","我的主页")
    : admin ? L("관리자 계정으로 로그인","管理者としてログイン","Sign in as administrator","以管理员身份登录")
    : history ? L("로그인","ログイン","Sign in","登录")
    : L("로그인하고 관심 목록 보기","ログインしてお気に入りを見る","Sign in to see favorites","登录查看收藏");
  return `<section class="acct-gate">
    ${history ? "" : `<span>${admin ? '<svg width="27" height="27" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 4v16h16M9 15v-4m5 4V6m5 9v-3"/></svg>' : icon("book",27)}</span><strong>${admin ? "ADMIN CONSOLE" : "MY CAMPUS"}</strong>`}
    <h1>${title}</h1><p>${body}</p>
    <div><button class="acct-btn acct-primary" data-nav="${denied ? "mypage" : "login"}" data-next="/${pagePaths[tab]}">${action} ${icon("arrow",16)}</button>
    ${history ? "" : admin ? accountLink("major",L("홈으로","ホームへ","Home","首页")) : accountLink("directory", L("대학 둘러보기","大学を探す","Browse schools","浏览大学"))}</div>
  </section>`;
}

function accountAccess(register) {
  const L = accountText;
  const login = L("로그인", "ログイン", "Sign in", "登录");
  const signup = L("회원가입", "新規登録", "Create account", "注册");
  const password = L("비밀번호", "パスワード", "Password", "密码");
  const serviceDown = L(
    "지금은 계정 서비스를 이용할 수 없어요. 관심 대학과 학과는 이 브라우저에 저장돼요.",
    "現在アカウント機能は利用できません。お気に入りはこのブラウザに保存されます。",
    "Account services are unavailable. Saved schools and majors stay in this browser.",
    "账户服务暂时无法使用，收藏的大学和专业保存在此浏览器。",
  );
  const oauth = ["google", "kakao"]
    .filter((p) => account.providers.includes(p))
    .map(
      (provider) =>
        `<a href="/api/account/oauth/${provider}" class="acct-social ${provider}">${provider === "google" ? "Google" : "Kakao"}${L("로 계속하기", "で続ける", " · Sign in", " 登录")}</a>`,
    )
    .join("");
  const intro = L(
    "나의 대학 탐색,<br>이어서 시작하세요.",
    "気になる大学を<br>もう一度。",
    "Continue your<br>university search.",
    "继续探索<br>心仪的大学。",
  );
  const sub = L(
    "관심 대학과 학과를 저장하고<br>일본 대학 입시 정보를 한곳에서 비교하세요.",
    "気になる大学・学科を保存して、<br>入試情報を比較しましょう。",
    "Save universities and majors and compare admissions information.",
    "收藏心仪的大学和专业，在此比较日本大学招生信息。",
  );
  return `<section class="acct-access">
    <aside><strong>${intro}</strong><p>${sub}</p></aside>
    <div class="acct-card">
      <h1>${register ? signup : login}</h1>
      ${register && account.available ? `<p>${L("관심 대학을 저장하고 나의 탐색 기록을 이어가세요.", "大学を保存して、探索を続けましょう。", "Save universities and pick up where you left off.", "收藏大学，继续探索。")}</p>` : ""}
      ${
        !account.available
          ? `<p role="status">${serviceDown}</p>${!window.catalog ? `<button class="acct-btn" data-user-action="retry-login">${L("다시 시도", "再試行", "Retry", "重试")}</button>` : ""}`
          : `
      ${parse().get("error") === "oauth" ? `<p class="acct-error" role="alert">${L("소셜 로그인에 실패했어요.", "ログインに失敗しました。", "Social sign-in failed.", "第三方登录失败。")}</p>` : ""}
      ${oauth && !register ? `<div class="acct-socials">${oauth}<div class="acct-or">${L("또는 기존 아이디로 로그인","またはIDでログイン","Or sign in with a username","或使用用户名登录")}</div></div>` : ""}
      <form data-account-form="${register ? "register" : "login"}">
        ${accountField(L("아이디", "ユーザーID", "Username", "用户名"), "username", "text", `autocomplete="username" required maxlength="40" ${register ? `minlength="2" placeholder="${L("한글·일문·영문·숫자·. _ - 2~40자", "2〜40文字", "2–40 characters", "2至40个字符")}"` : ""}`)}
        ${register ? `${accountField(L("이메일 (선택)", "メールアドレス（任意）", "Email (optional)", "邮箱（可选）"), "email", "email", 'autocomplete="email" maxlength="254"')}` : ""}
        ${accountField(password, "password", "password", `autocomplete="${register ? "new" : "current"}-password" required maxlength="256" ${register ? `minlength="8" aria-describedby="acct-password-help"` : ""}`)}
        ${
          register
            ? `<p id="acct-password-help" class="acct-help">${L("아이디와 다른 비밀번호를 8자 이상으로 입력하세요.", "IDと異なる8文字以上のパスワードを入力してください。", "Use at least 8 characters and choose a password different from your username.", "密码至少为8个字符，且不能与用户名相同。")}</p>
          ${accountField(L("비밀번호 확인", "パスワード確認", "Confirm password", "确认密码"), "passwordConfirm", "password", 'autocomplete="new-password" required minlength="8" maxlength="256"')}
          <label class="acct-consent"><input type="checkbox" required>
            <span>${L("이용약관과 개인정보 처리방침을 읽고 동의합니다.", "利用規約とプライバシーポリシーに同意します。", "I agree to the terms and privacy policy.", "我同意服务条款及隐私政策。")}</span></label>
          <div class="acct-links"><a target="_blank" rel="noopener" href="${h(pageHref("terms"))}">${L("이용약관", "利用規約", "Terms", "服务条款")}</a><a target="_blank" rel="noopener" href="${h(pageHref("privacy"))}">${L("개인정보 처리방침", "プライバシーポリシー", "Privacy", "隐私政策")}</a></div>`
            : ""
        }
        ${accountAlert()}<button type="submit" class="acct-btn acct-primary">${register ? L("가입하고 시작하기","登録して始める","Create account","注册并开始") : login}</button>
      </form>
      ${register ? "" : `<p class="acct-help">${L("공용 컴퓨터에서는 이용 후 로그아웃해 주세요.", "共用パソコンでは利用後にログアウトしてください。", "Sign out after using a shared computer.", "在公共电脑上使用后请退出登录。")}</p>`}`
      }
      <div class="acct-alt">
        ${account.available ? accountLink(register ? "login" : "register", (register ? L("이미 계정이 있다면 로그인","登録済みの方はログイン","Already registered? Sign in","已有账户？登录") : L("새 계정 만들기","新規登録","Create an account","注册新账户")) + " →", "acct-link") : ""}
        ${register && account.available ? "" : accountLink("directory", L("로그인 없이 대학 둘러보기", "ログインせず大学を探す", "Browse as a guest", "以访客身份浏览") + " →", "acct-browse")}
      </div>
    </div></section>`;
}

function accountEmpty(heading, tab, action, glyph = "heart") {
  return `<div class="acct-empty">${icon(glyph, 25)}<strong>${heading}</strong>
    ${tab ? accountLink(tab, action + icon("right", 14), "acct-link") : ""}</div>`;
}
function accountPanel(title, content, action = "", id = "", amount = "") {
  return `<section class="acct-panel" ${id ? `id="${id}"` : ""}>
    <div class="acct-section">${s.tab === "history" && id === "acct-votes" ? `<h1>${title}</h1>` : `<h2>${title} ${amount !== "" ? `<b>${amount}</b>` : ""}</h2>`}${action}</div>
    ${content}</section>`;
}
function accountRemove(key, isMajor) {
  return `<div class="acct-remove"><button data-user-action="remove">${t("관심 해제", "保存解除")}</button>
    <span hidden><button class="acct-delete" ${isMajor ? "data-bookmark" : "data-fav"}="${h(key)}">${t("해제 확인", "解除する")}</button>
    <button data-user-action="cancel">${t("취소", "キャンセル")}</button></span></div>`;
}
function accountSchoolRow({ u, p, key }, visited = false) {
  const attr = p ? unitButton(u, p) : ` data-open="${u.id}"`;
  const selected = comp.has(u.id);
  const check =
    !p && !visited
      ? `<button class="acct-check" data-comp="${u.id}" aria-pressed="${selected}" aria-label="${name(u)} ${t("비교", "比較")}">
    ${selected ? icon("check", 14) : ""}</button>`
      : "";
  return `<div class="acct-row">${check}
    <button class="acct-school"${attr}>${universityMark(u)}
      <span><strong>${p ? unitName(p) : name(u)}</strong>
        <small>${p ? name(u) + " · " + unitFaculty(p) : [pref(u.pref), type(u.type), sub(u)].join(" · ")}</small></span></button>
    <div class="acct-actions">
    ${p ? `<b>${t("편차치", "偏差値")} ${num(p.score)}</b>` : ""}
    <button class="acct-btn"${attr}>${t("입시 정보", "入試情報")}</button>
    ${visited ? `<button class="acct-link" data-fav="${u.id}" aria-pressed="${fav.has(u.id)}">${fav.has(u.id) ? t("관심 해제", "保存解除") : t("관심 저장", "保存")}</button>` : accountRemove(key || u.id, !!p)}</div>
  </div>`;
}
function accountLists() {
  const query = clean(account.search);
  const terms = unitQuery(account.search);
  const sorted = (rows) => {
    const list = rows.filter(
      ({ u, p }) =>
        !query ||
        clean(pref(u.pref) + u.pref).includes(query) ||
        (p
          ? unitMatches(u, p, terms)
          : terms.some((words) => words.every((word) => schoolMatches(u, word)))),
    );
    if (account.sort === "name")
      return list.sort((a, b) => name(a.u).localeCompare(name(b.u), lang));
    if (account.sort === "score")
      return list.sort(
        (a, b) =>
          ((b.p ? b.p.score : b.u.avg) ?? -1) -
          ((a.p ? a.p.score : a.u.avg) ?? -1),
      );
    return list.reverse();
  };
  const schools = sorted(
    [...fav].map((id) => ({ u: map.get(id) })).filter(({ u }) => u),
  );
  const programs = sorted([...account.majors].map(accountUnit).filter(Boolean));
  const compare = `<div class="acct-compare"><strong>${t("대학 비교", "大学比較")} ${comp.size}/3</strong>
    <div>${[...comp].map((id) => `<button data-comp="${id}" aria-label="${name(map.get(id))} ${t("비교 제외", "比較から削除")}">${name(map.get(id))}${icon("close", 14)}</button>`).join("") || t("비교할 대학을 2~3곳 선택하세요.", "大学を2〜3校選択してください。")}</div>
    <button class="acct-btn acct-primary" data-nav="compare" ${comp.size < 2 ? "disabled" : ""}>${t("비교하기", "比較する")} ${icon("arrow", 14)}</button></div>`;
  const missing = t(
    "검색어와 일치하는 항목이 없어요.",
    "該当する項目はありません。",
  );
  const directory = t("대학 찾기", "大学を探す"),
    major = t("학과 찾기", "学科を探す");
  return (
    accountPanel(
      t("관심 대학", "お気に入り大学"),
      (fav.size >= 2 || comp.size ? compare : "") +
        (schools.length
          ? schools.map((row) => accountSchoolRow(row)).join("")
          : accountEmpty(
              query
                ? missing
                : t(
                    "아직 저장한 대학이 없어요.",
                    "保存した大学はまだありません。",
                  ),
              "directory",
              directory, "book",
            )) + (account.user && fav.size ? accountLink("workspace", accountText("관심 대학 비교 화면 열기", "お気に入り大学を比較", "Compare saved universities", "对比收藏的大学") + icon("arrow",14), "acct-link acct-more") : ""),
      accountLink("directory", directory + icon("right", 14), "acct-link"),
      "acct-schools",
      schools.length,
    ) +
    accountPanel(
      t("관심 학과·모집단위", "お気に入り学科・募集単位"),
      programs.length
        ? programs.map((row) => accountSchoolRow(row)).join("")
        : accountEmpty(
            query
              ? missing
              : t(
                  "아직 저장한 학과가 없어요.",
                  "保存した学科はまだありません。",
                ),
            "subjects",
            major,
            "book",
          ),
      accountLink("subjects", major + icon("right", 14), "acct-link"),
      "acct-majors",
      programs.length,
    )
  );
}
function accountSavedScores() {
  const rows = Object.entries(account.scores).filter(
    ([k, v]) => Object.hasOwn(scoreKeys, k) && v !== "",
  );
  if (!rows.length) return "";
  const data = rows
    .map(([k, v]) => {
      const key = k === "math" ? (String(account.scores.course) === "2" ? "math2" : "math1") : k;
      return `<div><dt>${h(subjectName(key))}</dt><dd>${k === "jlpt" ? "N" + (6 - Number(v)) : h(v)}</dd></div>`;
    })
    .join("");
  return accountPanel(
    t("저장한 점수", "保存した成績"),
    `<dl class="acct-scores">${data}</dl>`,
    `<div class="acct-actions">${accountLink("score", t("수정", "編集"), "acct-link")}<button data-user-action="clear-scores">${t("저장 점수 삭제", "保存した成績を削除")}</button></div>`,
  );
}
function accountSettings(user) {
  const L = accountText;
  const change = L("비밀번호 변경", "パスワード変更", "Change password", "修改密码");
  const password = user.provider !== "local" ? "" : `<details class="acct-password">
    <summary>${change}</summary>
    <form data-account-form="password">
      <input type="hidden" name="username" value="${h(user.username)}" autocomplete="username">
      ${accountField(t("현재 비밀번호", "現在のパスワード"), "currentPassword", "password", 'autocomplete="current-password" required maxlength="256"')}
      ${accountField(L("새 비밀번호", "新しいパスワード", "New password", "新密码"), "password", "password", 'autocomplete="new-password" required minlength="8" maxlength="256" aria-describedby="acct-new-help"')}
      <p id="acct-new-help">${L("아이디 및 현재 비밀번호와 다른 8자 이상을 입력하세요. 변경하면 다른 기기에서 로그아웃됩니다.", "IDや現在のパスワードとは異なる8文字以上を入力してください。変更すると他の端末はログアウトします。", "Use at least 8 characters, different from your username and current password. Other devices will be signed out.", "至少输入8个字符，与用户名及当前密码不同。修改后其他设备会退出登录。")}</p>
      ${accountField(L("새 비밀번호 확인", "新しいパスワードの確認", "Confirm new password", "确认新密码"), "passwordConfirm", "password", 'autocomplete="new-password" required minlength="8" maxlength="256"')}
      ${accountAlert()}<button class="acct-btn acct-primary" type="submit">${change}</button>
    </form></details>`;
  return `<details class="acct-panel acct-settings"><summary>${t("계정 설정", "アカウント設定")}</summary>
    <form data-account-form="nickname">
      ${accountField(t("닉네임", "ニックネーム"), "nickname", "text", `value="${h(user.nickname)}" autocomplete="nickname" maxlength="40" required`)}
      <button class="acct-btn" type="submit">${t("변경하기", "変更")}</button>${accountAlert()}</form>
    ${password}
    <details><summary class="acct-delete">${t("회원 탈퇴", "退会")}</summary>
      <form data-account-form="delete">
        <p>${t("탈퇴하면 이 계정의 관심 목록, 저장한 점수와 활동 기록을 복구할 수 없어요.", "退会すると、お気に入り・保存した成績・履歴を復元できません。")}</p>
        ${user.provider === "local" ? accountField(t("현재 비밀번호", "現在のパスワード"), "password", "password", 'autocomplete="current-password" required maxlength="256"') : ""}
        <label class="acct-consent"><input type="checkbox" name="confirm" required> ${t("계정 삭제에 동의합니다.", "アカウント削除に同意します。")}</label>
        <button class="acct-btn acct-delete" type="submit">${t("영구 삭제", "完全に削除")}</button>${accountAlert()}
      </form></details></details>`;
}
function accountGuestData() {
  return {
    fav: guestList("fav").filter((id) => map.has(id) && !fav.has(id)),
    majors: guestList("majors").filter(
      (key) => accountUnit(key) && !account.majors.has(key),
    ),
  };
}
function accountWorkspace() {
  const user = account.user;
  const L = accountText;
  const anonymous = L("게스트", "ゲスト", "Guest", "访客");
  const nickname = h(user?.nickname || anonymous);
  const title = L(
    nickname + "님의 마이페이지",
    nickname + "さんのマイページ",
    nickname + " · My page",
    nickname + " 的主页",
  );
  const search = L(
    "대학, 학과, 지역 검색",
    "お気に入りから検索",
    "Search saved schools and majors",
    "搜索收藏的大学和专业",
  );
  const guest = accountGuestData();
  const extra = guest.fav.length + guest.majors.length;
  return `<div class="acct-space">
    <section class="acct-panel acct-hero">
      <div class="acct-intro"><div class="acct-initial" aria-hidden="true">${h(Array.from(user?.nickname || "J")[0].toUpperCase())}</div>
        <div><span>MY CAMPUS</span><h1>${title}</h1>
          <p>${user ? h(user.email || user.username) : L("관심 목록과 최근 본 대학은 이 브라우저에 저장돼요.", "お気に入りと閲覧履歴はこのブラウザに保存されます。", "Favorites and recently viewed schools are saved in this browser.", "收藏与浏览历史保存在本浏览器中。")}</p></div>
        <div class="acct-actions">${user?.admin ? accountLink("admin", L("관리자", "管理", "Admin", "管理")) : ""}
          ${user ? `<button class="acct-btn" data-user-action="logout">${L("로그아웃", "ログアウト", "Sign out", "退出登录")}</button>` : accountLink("login", L("로그인", "ログイン", "Sign in", "登录"), "acct-btn acct-primary")}</div>
      </div>
      <div class="acct-overview">
        <button data-user-action="schools">${L("관심 대학", "お気に入り大学", "Saved schools", "收藏大学")}<b>${fav.size}</b></button>
        <button data-user-action="majors">${L("관심 학과", "お気に入り学科", "Saved majors", "收藏专业")}<b>${account.majors.size}</b></button>
        <button data-nav="history">${L("내 투표 기록", "投票履歴", "Voting history", "投票记录")}${icon("right", 17)}</button>
        <button data-nav="score">${L("내 점수로 찾기", "成績で探す", "Find by score", "按成绩查找")}${icon("right", 17)}</button>
      </div>
    </section>
    <div id="acct-sync-error" ${account.failed ? "" : "hidden"} class="acct-notice" role="alert">${t("계정에 반영되지 않은 변경이 있어요.", "未保存の変更があります。")} <button data-user-action="retry" class="acct-link">${t("다시 저장", "再度保存")}</button></div>
    ${user && extra ? `<div class="acct-notice">${L(`이 브라우저에 비회원으로 저장한 대학·학과가 ${extra}개 있어요.`, `このブラウザにゲストとして保存した大学・学科が${extra}件あります。`, `You have ${extra} guest favorites in this browser.`, `此浏览器有 ${extra} 个访客收藏。`)} <button class="acct-link" data-user-action="merge">${t("내 계정으로 복사", "アカウントにコピー")}</button></div>` : ""}
    <div class="acct-tools" ${!fav.size && !account.majors.size ? "hidden" : ""}><label>${icon("search", 19)}
      <input type="search" maxlength="100" id="acct-search" placeholder="${search}" aria-label="${search}" value="${h(account.search)}"></label>
      <select id="acct-sort" aria-label="${t("정렬", "並べ替え")}">${[
        ["recent", t("최근 저장순", "保存順")],
        ["name", t("대학명순", "大学名順")],
        ["score", t("편차치순", "偏差値順")],
      ]
        .map(
          ([k, v]) =>
            `<option value="${k}" ${account.sort === k ? "selected" : ""}>${v}</option>`,
        )
        .join("")}</select></div>
    <div id="acct-lists">${accountLists()}</div>
    ${user ? accountSavedScores() + accountSettings(user) : ""}
  </div>`;
}

function accountVoteList(data) {
  const L = accountText;
  const date = (seconds) => new Date(seconds * 1000).toLocaleString(lang);
  const school = (id) => (map.has(id) ? name(map.get(id)) : "–");
  const { total, skipped, items, page, hasNext } = data.history;
  const results = data.results || [];
  const pageLink = (offset, text) =>
    `<button class="acct-btn" data-user-action="history-page" data-offset="${offset}">${text}</button>`;
  const controls = page || hasNext ? `<div class="acct-history-pages">
    ${page ? pageLink(page - 1, L("이전","前へ","Previous","上一页")) : ""}
    <b aria-current="page">${page + 1}</b>
    ${hasNext ? pageLink(page + 1, L("다음","次へ","Next","下一页")) : ""}
  </div>` : "";
  const records = items.map(v => `<div class="acct-record">
    <span><strong>${school(v.a)} vs ${school(v.b)}</strong>
    <small>VS · ${date(v.created_at)}</small></span>
    ${v.selected === null
      ? `<span class="acct-skip">${L("건너뜀","スキップ","Skipped","已跳过")}</span>`
      : `<span class="acct-pick">${school(v.selected)} ${L("선택","選択","chosen","已选择")}</span>`}
  </div>`).join("");
  const empty = page ? pageLink(0, L("첫 페이지로 돌아가기","最初のページへ","Back to first page","返回首页"))
    : accountEmpty(L("로그인한 상태에서 투표하면 이곳에 기록이 남아요.", "ログインして投票すると履歴が残ります。", "Votes cast while signed in appear here.", "登录后的投票记录将显示在此处。"), "", "", "compare");
  return (
    accountPanel(
      L("내 투표 기록","投票履歴","My voting history","我的投票记录"),
      `<div class="acct-totals">
        <span>${L("전체","合計","Total","全部")} <b>${count(total)}</b></span>
        <span>${L("선택","選択","Choices","选择")} <b>${count(total - skipped)}</b></span>
        <span>${L("건너뛰기","スキップ","Skips","跳过")} <b>${count(skipped)}</b></span>
      </div>` + (records || empty) + controls
        + accountLink("vs", L("대학 투표하러 가기","大学投票へ","Vote on universities","去投票") + " →", "acct-link acct-more"),
      accountLink("mypage", L("마이페이지","マイページ","My page","我的主页") + " →", "acct-link"),
      "acct-votes",
    ) + (results.length ?
    accountPanel(
      t("내 투표 결과", "投票結果"),
      results
        .map(
              (item) =>
                `<button class="acct-record" data-user-action="result" data-snapshot="${h(item.id)}">
      <span><strong>${count(item.voteCount)}${t("회 투표", "回投票")}</strong> · ${date(item.created_at)}
        <small>${item.top10
          .slice(0, 3)
          .map((r) => school(r.id))
          .join(" · ")}</small></span>
      ${icon("right")}</button>`,
            )
        .join(""),
      accountLink("vs", t("투표하기", "投票する"), "acct-link"),
    )  : "")
  );
}
function accountAdmin(data) {
  const stats = [
    ["members", t("전체 회원", "会員数")],
    ["activeSessions", t("유효 세션", "有効セッション")],
    ["socialMembers", t("소셜 가입", "SNS登録")],
    ["favorites", t("저장 대학", "保存大学")],
    ["majors", t("저장 학과", "保存学科")],
    ["votes", t("누적 투표", "総投票数")],
  ];
  const max = Math.max(1, ...data.activity.map((day) => day.members));
  const table = `<div class="acct-table"><table><thead><tr>${[t("아이디", "ID"), t("닉네임", "ニックネーム"), t("가입 방식", "登録方法"), t("가입일", "登録日")].map((col) => `<th>${col}</th>`).join("")}</tr></thead>
    <tbody>${data.recentMembers.map((m) => `<tr><td>${h(m.username)}</td><td>${h(m.nickname)}</td><td>${h(m.provider)}</td><td>${new Date(m.createdAt).toLocaleDateString(lang)}</td></tr>`).join("")}</tbody></table></div>`;
  return (
    `<dl class="acct-scores acct-stats">${stats
      .map(
        ([key, label]) =>
          `<div><dt>${label}</dt><dd>${count(data[key] ?? 0)}</dd></div>`,
      )
      .join("")}</dl>` +
    accountPanel(
      t("최근 7일 신규 가입", "過去7日間の新規登録"),
      data.activity
        .map(
          (d) =>
            `<div class="acct-activity"><time>${h(d.day)}</time><meter min="0" max="${max}" value="${d.members}"></meter><b>${count(d.members)}</b></div>`,
        )
        .join(""),
    ) +
    accountPanel(t("최근 가입 회원", "最近の登録者"), table)
  );
}
function accountRecords(admin) {
  const user = account.user;
  if (admin ? !user?.admin : !user && !account.visits.length) return accountGate(s.tab);
  const recent = admin || (user && !account.visits.length)
    ? ""
    : accountPanel(
        t("최근 본 대학", "最近見た大学"),
        account.visits.length
          ? account.visits
              .map((id) => accountSchoolRow({ u: map.get(id) }, true))
              .join("")
          : accountEmpty(
              t("최근 본 대학이 없어요.", "閲覧履歴はありません。"),
              "directory",
              t("대학 찾기", "大学を探す"),
              "book",
            ),
        account.visits.length
          ? `<button data-user-action="clear-history">${t("기록 지우기", "履歴を削除")}</button>`
          : "",
        account.visits.length,
      );
  const permitted = admin ? user?.admin : !!user;
  if (permitted)
    queueMicrotask(async () => {
      const node = $("#acct-load");
      if (!node || account.user !== user) return;
      try {
        const data = admin
          ? await accountRequest("/admin")
          : await voteHistory(parse().get("page"));
        if (node.isConnected && account.user === user)
          node.innerHTML = admin ? accountAdmin(data) : accountVoteList(data);
      } catch (error) {
        if (!node.isConnected || account.user !== user) return;
        const expired = error.reload || error.status === 401;
        node.innerHTML = `<p class="acct-notice" role="alert">${t("기록을 불러오지 못했어요.", "記録を読み込めませんでした。")} <button class="acct-link" data-user-action="${expired ? "refresh" : "reload"}">${t("다시 시도", "再試行")}</button></p>`;
      }
    });
  return `<div class="acct-space">${admin ? `<div class="acct-section"><div><strong class="acct-label">ADMIN CONSOLE</strong><h1>${t("관리자 대시보드", "管理ダッシュボード")}</h1></div>
    ${accountLink("mypage", t("마이페이지", "マイページ"))}</div>` : ""}
    ${
      permitted
        ? `<div id="acct-load" aria-live="polite">${t("불러오는 중…", "読み込み中…")}</div>`
        : accountEmpty(
            admin
              ? t("관리자 권한이 필요해요.", "管理者権限が必要です。")
              : t(
                  "로그인하면 내 투표 기록을 확인할 수 있어요.",
                  "ログインすると投票履歴を確認できます。",
                ),
            !user && "login",
            t("로그인", "ログイン"),
            "info",
          )
    }
    ${recent}</div>`;
}
function accountPolicy(privacy) {
  const title = privacy
    ? t("개인정보 처리방침", "プライバシーポリシー")
    : t("이용약관", "利用規約");
  const sections = privacy
    ? [
        [
          accountText(
            "AI 입결 검색",
            "AI入試検索",
            "AI admissions search",
            "AI 入学查询",
          ),
          accountText(
            "기본 검색은 기기에서 처리합니다. 로그인 후 AI 답변을 선택하면 입력한 질문과 관련 공개 입시 자료를 OpenAI에 전송합니다. 질문에 개인정보를 포함하지 마세요.",
            "通常の検索は端末内で処理します。ログイン後にAI回答を選んだ場合は質問と関連する公開資料をOpenAIに送信します。個人情報を入力しないでください。",
            "Search runs on your device. If you sign in and opt into a generated answer, your question and relevant public admissions data are sent to OpenAI. Keep personal information out of your question.",
            "默认在本机搜索。登录并选择 AI 回答后，问题和相关公开招生资料将发送至 OpenAI。请勿在问题中输入个人信息。",
          ),
        ],
        [
          t("회원 정보", "会員情報"),
          t(
            "아이디, 닉네임, 선택 입력한 이메일과 비밀번호 해시를 로그인과 계정 관리에 사용합니다. 소셜 로그인 시 제공자가 전달한 계정 식별자와 프로필 정보를 사용합니다.",
            "ログインとアカウント管理には、ユーザーID、ニックネーム、任意のメールアドレスとパスワードのハッシュ値を利用します。外部ログインでは提供元の識別子とプロフィール情報を利用します。",
          ),
        ],
        [
          t("관심 목록과 성적", "お気に入りと成績"),
          t(
            "비회원의 관심 목록, 비교 대상, 최근 본 대학은 브라우저에 보관합니다. 로그인하면 계정별로 서버에 저장합니다. 성적은 ‘계정에 점수 저장’을 선택한 경우에만 계정에 저장하며 마이페이지에서 삭제할 수 있습니다.",
            "ゲストのお気に入り、比較、閲覧履歴はブラウザに、ログイン中はアカウントごとにサーバーに保存します。成績は保存を選んだ場合のみアカウントに保存され、マイページで削除できます。",
          ),
        ],
        [
          t("쿠키와 투표", "Cookieと投票"),
          t(
            "로그인 세션과 중복 투표 방지에 쿠키를 사용합니다. 비회원 투표 쿠키는 30일간 유효합니다. 비회원 참여 기록은 식별자를 해시해 보관하고 일정 기간 활동이 없으면 삭제합니다. 결과 링크를 가진 사람은 회원 탈퇴 시까지, 비회원 결과는 30일 동안 결과를 볼 수 있습니다.",
            "ログインと重複投票防止にCookieを使用します。ゲスト投票用Cookieは30日間有効です。ゲストの識別子はハッシュ化され、一定期間活動がなければ記録が削除されます。結果リンクは退会まで、ゲストの結果は30日間閲覧可能です。",
          ),
        ],
        [
          accountText("회원 투표 기록","会員の投票履歴","Member voting history","会员投票记录"),
          accountText(
            "로그인 중 투표에 참여하면 두 대학, 선택한 대학 또는 건너뛰기 여부, 참여 시각을 계정에 저장합니다. 마이페이지에서 본인만 볼 수 있고 탈퇴 시 삭제됩니다. 건너뛰기는 순위와 개인 결과에 반영되지 않습니다.",
            "ログイン中の対戦校、選択した大学またはスキップ、日時をアカウントに保存します。履歴は本人のみが閲覧でき、退会時に削除されます。スキップは順位や個人結果に反映されません。",
            "When you vote while signed in, we save the pair, your choice or skip, and the time. Only you can view this history in My page. Deleting your account removes it. Skips do not affect rankings or personal results.",
            "登录投票时，我们会保存两所大学、所选大学或跳过记录及时间。仅本人可在个人主页查看，注销账户后即删除。跳过不影响排名或个人结果。",
          ),
        ],
        [
          t("수정과 삭제", "変更と削除"),
          t(
            "마이페이지에서 닉네임과 저장한 정보를 관리하거나 탈퇴할 수 있습니다. 탈퇴 시 계정과 연결된 정보는 삭제되며 개인을 식별할 수 없는 투표 집계는 유지됩니다. 브라우저에 저장한 비회원 데이터는 해당 브라우저에서 별도로 지워 주세요.",
            "マイページから情報管理や退会が可能です。退会によりアカウント情報は削除されますが、匿名の投票集計は残ります。ゲストの保存データはブラウザで別途削除してください。",
          ),
        ],
      ]
    : [
        [
          t("서비스 이용", "サービスの利用"),
          t(
            "J-unirank는 일본 대학의 학과별 편차치와 유학생 전형을 비교할 수 있는 서비스입니다. 대학과 학과 검색은 로그인 없이도 이용할 수 있습니다.",
            "J-unirankは日本の大学・学科ごとの偏差値や留学生選抜を比較できるサービスです。大学や学科はログインせずに検索できます。",
          ),
        ],
        [
          t("입시 정보의 범위", "入試情報の範囲"),
          t(
            "편차치, 입시 점수, 투표 결과와 추천은 참고 자료이며 합격을 보장하지 않습니다. 지원 전 해당 연도 대학 공식 모집요강에서 자격과 마감일을 확인하세요.",
            "偏差値、入試成績、投票結果やおすすめは参考情報であり、合格を保証しません。出願前に各大学の最新の募集要項をご確認ください。",
          ),
        ],
        [
          t("계정과 투표", "アカウントと投票"),
          t(
            "본인의 계정만 사용하고 비밀번호를 안전하게 관리하세요. 타인의 정보를 도용하거나 자동화된 반복 투표로 순위를 조작하는 행위는 허용되지 않습니다.",
            "ご自身のアカウントのみを利用し、パスワードを管理してください。なりすましや自動投票による順位操作は禁止します。",
          ),
        ],
        [
          t("자료 이용", "資料の利用"),
          t(
            "대학 명칭과 로고, 원문 자료의 권리는 각 권리자에게 있습니다. 입시 정보를 인용할 때는 원문과 기준 연도를 확인하세요.",
            "大学名、ロゴ、原資料の権利は各権利者に帰属します。引用時は原典と対象年度をご確認ください。",
          ),
        ],
      ];
  const L = accountText;
  return `<article class="acct-panel acct-policy"><header><strong class="acct-label">${privacy ? "PRIVACY POLICY" : "TERMS OF SERVICE"}</strong>
    <h1>${privacy ? title : L("서비스 이용약관","利用規約","Terms of Service","服务条款")}</h1>
    <p>${privacy ? L("J-unirank가 회원 정보와 관심 목록, 성적 및 투표 기록을 수집하고 관리하는 방법을 안내합니다.", "J-unirank の会員情報、お気に入り、成績、投票履歴の取り扱いについて説明します。","How J-unirank handles account information, saved items, scores and voting history.","介绍 J-unirank 对会员信息、收藏、成绩和投票记录的管理方式。") : L("일본 대학 입시결과 조회, 성적 비교, 대학 순위, AI 입결 검색 및 대학 VS 투표에 적용되는 이용 조건입니다.", "日本の大学の入試結果、成績比較、大学ランキング、AI検索、大学投票の利用条件です。", "These terms cover admissions searches, score comparisons, rankings, AI search and university voting.", "本条款适用于日本大学入学结果查询、成绩对比、大学排名、AI 查询及大学投票。")}</p></header>
    ${sections.map(([heading, text], i) => `<section><h2>${privacy ? (i+1) + ". " : L("제"+(i+1)+"조 ", "第"+(i+1)+"条 ", (i+1)+". ", "第"+(i+1)+"条 ")}${heading}</h2><p>${text}</p></section>`).join("")}
    ${accountLink(privacy ? "terms" : "privacy", (privacy ? t("이용약관", "利用規約") : t("개인정보 처리방침", "プライバシーポリシー")) + icon("right", 14), "acct-link")}</article>`;
}
function accountPage() {
  switch (s.tab) {
    case "privacy":
    case "terms":
      return accountPolicy(s.tab === "privacy");
    case "history":
    case "admin":
      return accountRecords(s.tab === "admin");
    case "login":
    case "register":
      if (!account.user) return accountAccess(s.tab === "register");
  }
  if (!account.user && !fav.size && !account.majors.size && !comp.size && !account.visits.length) return accountGate("mypage");
  return accountWorkspace();
}

document.addEventListener("submit", async (ev) => {
  const form = ev.target;
  const action = form.dataset.accountForm;
  if (!action) return;
  ev.preventDefault();
  const error = form.querySelector(".acct-error");
  const submit = form.querySelector("[type=submit]");
  if (submit.disabled) return;
  const data = Object.fromEntries(new FormData(form));
  error.textContent = "";
  if (action === "register") {
    if (
      !/^[a-zA-Z0-9가-힣ぁ-ゖァ-ヺー一-鿿々._-]{2,40}$/.test(
        data.username.trim(),
      )
    ) {
      error.textContent = t(
        "아이디는 한글·일문·영문·숫자와 . _ - 기호로 2~40자까지 가능해요.",
        "IDには日本語・韓国語・英数字・. _ - を2〜40文字でご利用ください。",
      );
      return;
    }
  }
  if (action === "register" || action === "password") {
    if (data.password !== data.passwordConfirm) {
      error.textContent = accountText(
        "비밀번호가 서로 다릅니다.",
        "パスワードが一致しません。",
        "Passwords do not match.",
        "密码不一致。",
      );
      form.elements.passwordConfirm.focus();
      return;
    }
  }
  submit.disabled = true;
  try {
    await account.pending;
    if (!form.isConnected) return;
    if (action === "password") {
      await accountRequest("/password", "POST", data);
      form.reset();
      const panel = form.closest("details");
      panel.open = false;
      panel.querySelector("summary").focus();
      toast(accountText("비밀번호를 변경했어요.", "パスワードを変更しました。", "Password changed.", "密码已修改。"));
      return;
    }
    if (action === "nickname") {
      const res = await accountRequest("", "PATCH", data);
      if (account.user?.id !== res.user.id) return;
      Object.assign(account.user, res.user);
      render();
      toast(t("닉네임을 변경했어요.", "ニックネームを変更しました。"));
      return;
    }
    if (!["delete", "login", "register"].includes(action)) return;
    if (action === "delete") data.confirm = data.confirm === "on";
    setAccount(await accountRequest("/" + action, "POST", data));
    go(action === "delete" ? "major" : accountDestinations.get(s.next) || "mypage");
    save("sessionChanged", Date.now());
    if (action === "delete")
      toast(t("탈퇴가 완료됐어요.", "退会が完了しました。"));
  } catch (err) {
    if (account.user && [401, 409].includes(err.status)) {
      setAccount(null);
      go("login");
      toast(t("세션이 변경됐어요. 다시 로그인하세요.", "再度ログインしてください。"));
      return;
    }
    error.textContent = err.message;
  } finally {
    submit.disabled = false;
  }
});
window.addEventListener("storage", (ev) => {
  if (ev.key === "junirank.sessionChanged") location.reload();
  if (!account.user && ev.key === "junirank.history" && map)
    account.visits = guestList("history").filter((id) => map.has(id)).slice(0, 100);
});
document.addEventListener("input", (ev) => {
  if (ev.target.id !== "acct-search") return;
  account.search = ev.target.value;
  $("#acct-lists").innerHTML = accountLists();
});
document.addEventListener("change", (ev) => {
  if (ev.target.id !== "acct-sort") return;
  account.sort = ev.target.value;
  $("#acct-lists").innerHTML = accountLists();
});
async function saveAccountScores(form) {
  if (!account.user || !form?.reportValidity()) return;
  const draft = Object.fromEntries(
    [...new FormData(form)].filter(([, v]) => v !== ""),
  );
  try {
    if (!Object.keys(normalizeScores(draft)).length) throw Error();
  } catch {
    runPlan(form);
    return;
  }
  account.scores = draft;
  if (await accountSync())
    toast(t("점수를 계정에 저장했어요.", "成績を保存しました。"));
}
document.addEventListener("click", async (ev) => {
  const button = ev.target.closest(
    "button[data-user-action], button[data-bookmark]",
  );
  if (!button || button.disabled) return;
  const { userAction: action, bookmark } = button.dataset;
  if (bookmark) {
    if (!accountUnit(bookmark)) return;
    if (account.majors.has(bookmark)) {
      account.majors.delete(bookmark);
      toast(t("관심 학과에서 해제했어요.", "お気に入り学科から削除しました。"));
    } else {
      if (account.majors.size >= 1000)
        return toast(
          t(
            "학과는 1,000개까지 저장할 수 있어요.",
            "保存できる学科は1,000件までです。",
          ),
        );
      account.majors.add(bookmark);
      toast(
        t(
          "마이페이지의 관심 학과에 저장했어요.",
          "お気に入り学科に保存しました。",
        ),
      );
    }
    accountSync();
    refresh();
    return;
  }
  button.disabled = true;
  try {
    switch (action) {
      case "history-page":
        go("history", "", false, {page: button.dataset.offset === "0" ? "" : button.dataset.offset});
        break;
      case "schools":
      case "majors":
        $("#acct-" + action).scrollIntoView({ block: "start" });
        break;
      case "remove":
      case "cancel": {
        const box = button.closest(".acct-remove");
        box.querySelector("button").hidden = action === "remove";
        box.querySelector("span").hidden = action !== "remove";
        box
          .querySelector(action === "remove" ? "span button" : "button")
          .focus();
        break;
      }
      case "logout":
        await account.pending;
        if (!account.user) return;
        try {
          setAccount(await accountRequest("/logout", "POST", {}));
        } catch (error) {
          if (error.status === 409) return location.reload();
          if (error.status !== 401) throw error;
          setAccount(null);
        }
        save("sessionChanged", Date.now());
        go("major");
        break;
      case "retry-login":
        await initAccount();
        render();
        break;
      case "refresh":
        return location.reload();
      case "reload":
        render();
        break;
      case "retry":
        if (await accountSync()) render();
        break;
      case "scores":
        await saveAccountScores(button.form);
        break;
      case "clear-scores":
        if (
          !confirm(
            t(
              "계정에 저장한 점수를 삭제할까요?",
              "保存した成績を削除しますか？",
            ),
          )
        )
          return;
        account.scores = {};
        plan.draft = {};
        plan.profile = null;
        await accountSync();
        render();
        break;
      case "merge": {
        if (!account.user) return;
        const guest = accountGuestData();
        if (guest.majors.length + account.majors.size > 1000) {
          toast(
            t(
              "저장 가능한 학과 수는 1,000개예요.",
              "保存できる学科は1,000件までです。",
            ),
          );
          return;
        }
        guest.fav.forEach((id) => fav.add(id));
        guest.majors.forEach((key) => account.majors.add(key));
        if (await accountSync())
          toast(t("관심 목록을 복사했어요.", "お気に入りをコピーしました。"));
        render();
        break;
      }
      case "clear-history":
        if (
          !confirm(
            t("최근 본 대학 기록을 지울까요?", "閲覧履歴を削除しますか？"),
          )
        )
          return;
        account.visits = [];
        if (account.user) await accountSync();
        else save("history", []);
        render();
        break;
      case "result":
        go("result", "", false, { result: button.dataset.snapshot });
        break;
    }
  } catch (err) {
    toast(err.message);
  } finally {
    button.disabled = false;
  }
});
