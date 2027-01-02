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
const adminUi = {
  tab: "overview",
  metric: "votes",
  day: "",
  q: "",
  state: "all",
  kind: "bf_only",
  status: "all",
  order: "recent",
  page: 0,
  overview: null,
  listing: null,
  loading: false,
  error: "",
  urlSynced: false,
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
  adminUi.overview = null;
  adminUi.listing = null;
  adminUi.error = "";
  adminUi.urlSynced = false;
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
  const home = accountText("마이페이지", "マイページ", "My Page", "个人中心");
  const extra = account.user?.admin
    ? `<button class="acct-admin" data-nav="admin">${label("admin")}</button>`
    : account.user
      ? ""
      : `<button class="acct-login" data-nav="login">${accountText("로그인", "ログイン", "Sign In", "登录")}</button>`;
  return `<div class="header-account"><button class="acct-home" data-nav="mypage">${home}</button>${extra}</div>`;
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

function accountSocialIcon(provider) {
  if (provider === "google") {
    return `<svg width="19" height="19" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.44a5.5 5.5 0 0 1-2.39 3.61v3h3.87c2.26-2.08 3.57-5.15 3.57-8.64Z"/>
      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.71-4.95H1.29v3.09A12 12 0 0 0 12 24Z"/>
      <path fill="#FBBC05" d="M5.29 14.29A7.2 7.2 0 0 1 4.91 12c0-.79.14-1.56.38-2.29V6.62H1.29A12 12 0 0 0 0 12c0 1.94.46 3.77 1.29 5.38l4-3.09Z"/>
      <path fill="#EA4335" d="M12 4.76c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.62l4 3.09c.94-2.84 3.59-4.95 6.71-4.95Z"/>
    </svg>`;
  }
  return `<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 3C6.48 3 2 6.58 2 11c0 2.78 1.77 5.23 4.45 6.67l-1.13 4.14a.3.3 0 0 0 .45.33l4.87-3.23c.45.06.9.09 1.36.09 5.52 0 10-3.58 10-8s-4.48-8-10-8Z"/></svg>`;
}

function accountOAuthError() {
  const L = accountText;
  const params = parse();
  const reason = params.get("oauthError") || "";
  if (!reason && params.get("error") !== "oauth") return "";
  if (reason === "cancelled")
    return L(
      "소셜 로그인이 취소되었어요. 다시 시도할 수 있어요.",
      "ソーシャルログインがキャンセルされました。もう一度お試しいただけます。",
      "Social sign-in was cancelled. You can try again.",
      "已取消第三方登录，您可以重试。",
    );
  if (reason === "expired")
    return L(
      "로그인 요청이 만료되었어요. 로그인 버튼을 다시 눌러 주세요.",
      "ログイン要求の有効期限が切れました。もう一度お試しください。",
      "Your sign-in request expired. Please click the sign-in button again.",
      "登录请求已过期，请重新点击登录按钮。",
    );
  return L(
    "소셜 로그인을 완료하지 못했어요. 잠시 후 다시 시도해 주세요.",
    "ソーシャルログインを完了できませんでした。時間をおいて再度お試しください。",
    "Could not complete social sign-in. Please try again shortly.",
    "无法完成第三方登录，请稍后重试。",
  );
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
  const nextPath = accountDestinations.has(s.next)
    ? (lang === "ko" ? "" : "/" + lang) + s.next
    : (lang === "ko" ? "" : "/" + lang) + "/mypage/";
  const oauth = ["google", "kakao"]
    .filter((p) => account.providers.includes(p))
    .map((provider) => {
      const label =
        provider === "google"
          ? register
            ? L("Google로 시작하기", "Googleで始める", "Continue with Google", "使用 Google 继续")
            : L("Google로 로그인", "Googleでログイン", "Sign in with Google", "使用 Google 登录")
          : L("카카오 로그인", "Kakaoでログイン", "Sign in with Kakao", "使用 Kakao 登录");
      return `<a href="/api/account/oauth/${provider}?next=${encodeURIComponent(nextPath)}" class="acct-social ${provider}">${accountSocialIcon(provider)}<span>${label}</span></a>`;
    })
    .join("");
  const oauthError = accountOAuthError();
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
      ${oauthError ? `<p class="acct-error" role="alert">${h(oauthError)}</p>` : ""}
      ${oauth ? `<div class="acct-socials">${oauth}<div class="acct-or">${register ? L("또는 아이디로 회원가입", "またはIDで新規登録", "Or sign up with a username", "或使用用户名注册") : L("또는 기존 아이디로 로그인", "またはIDでログイン", "Or sign in with a username", "或使用用户名登录")}</div></div>` : ""}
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
function adminTime(value) {
  if (!value) return "—";
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return "—";
  return dt.toLocaleString(lang === "ko" ? "ko-KR" : lang === "ja" ? "ja-JP" : lang === "zh" ? "zh-CN" : "en-US", {
    timeZone: "Asia/Seoul",
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function adminRequestState(code) {
  if (code >= 200 && code < 300) return "success";
  if (code >= 400 && code < 500) return "input";
  return "error";
}

function adminSyncFromUrl() {
  if (adminUi.urlSynced) return;
  const p = parse();
  const rawTab = p.get("adminTab") || "";
  if (["overview", "ai", "members", "quality"].includes(rawTab)) adminUi.tab = rawTab;
  if (p.has("q")) adminUi.q = p.get("q") || "";
  if (["all", "social", "local", "admin"].includes(p.get("state")))
    adminUi.state = p.get("state");
  if (["bf_only", "no_intl", "missing_logo"].includes(p.get("kind")))
    adminUi.kind = p.get("kind");
  if (["all", "success", "input", "error"].includes(p.get("status")))
    adminUi.status = p.get("status");
  if (["recent", "slow"].includes(p.get("order"))) adminUi.order = p.get("order");
  const pg = parseInt(p.get("page"), 10);
  adminUi.page = Number.isFinite(pg) && pg >= 0 ? pg : 0;
  adminUi.urlSynced = true;
}

function adminSyncUrl() {
  if (location.protocol === "file:") return;
  const params = new URLSearchParams();
  if (adminUi.tab !== "overview") params.set("tab", adminUi.tab);
  if (adminUi.tab === "ai") {
    if (adminUi.status !== "all") params.set("status", adminUi.status);
    if (adminUi.order !== "recent") params.set("order", adminUi.order);
  } else if (adminUi.tab === "members") {
    if (adminUi.q.trim()) params.set("q", adminUi.q.trim());
    if (adminUi.state !== "all") params.set("state", adminUi.state);
  } else if (adminUi.tab === "quality") {
    if (adminUi.kind !== "bf_only") params.set("kind", adminUi.kind);
  }
  if (adminUi.page > 0) params.set("page", String(adminUi.page));
  const prefix = lang === "ko" ? "/" : "/" + lang + "/";
  const url = prefix + "admin/" + (params.size ? "?" + params : "");
  history.replaceState({ ...history.state, lang }, "", url);
}

function adminStatLabel(key) {
  const L = accountText;
  return (
    {
      universities: L("전체 대학", "全大学", "Universities", "全部大学"),
      ranked: L("순위 산정 대학", "順位算定大学", "Ranked schools", "参与排名大学"),
      pastResults: L("2026 입시결과", "2026 入試結果", "2026 results", "2026 录取结果"),
      methods: L("2027 전형 예측", "2027 方式予想", "2027 forecasts", "2027 招生预测"),
      admissions: L("유학생 전형", "留学生入試", "Intl admissions", "留学生招生"),
      members: L("전체 회원", "総会員数", "Total members", "总会员数"),
      socialMembers: L("소셜 가입 회원", "SNS登録会員", "Social members", "社交登录会员"),
      votes: L("누적 투표", "累計投票", "Total votes", "累计投票"),
      favorites: L("저장 대학", "保存大学", "Saved schools", "收藏大学"),
      majors: L("저장 학과", "保存学科", "Saved majors", "收藏专业"),
    }[key] || key
  );
}

function adminServiceName(raw) {
  const L = accountText;
  return (
    {
      "카탈로그 엔진 (RocksDB)": L("카탈로그 엔진 (RocksDB)", "カタログエンジン (RocksDB)", "Catalog Engine (RocksDB)", "目录引擎 (RocksDB)"),
      "회원·투표 DB (SQLite)": L("회원·투표 DB (SQLite)", "会員・投票DB (SQLite)", "Accounts & Votes DB (SQLite)", "会员与投票数据库 (SQLite)"),
      "Google 소셜 로그인": L("Google 소셜 로그인", "Google ログイン", "Google OAuth Sign-In", "Google 社交登录"),
      "AI 입결 어시스턴트": L("AI 입결 어시스턴트", "AI 入試アシスタント", "AI Admissions Advisor", "AI 录取助手"),
      "AI 입결 어시스턴트 (OpenRouter)": L("AI 입결 어시스턴트 (OpenRouter)", "AI 入試アシスタント (OpenRouter)", "AI Admissions Advisor (OpenRouter)", "AI 录取助手 (OpenRouter)"),
    }[raw] || raw
  );
}

function adminActivityWidget(days) {
  const L = accountText;
  const labels = {
    votes: L("대학 투표", "大学投票", "Votes", "大学投票"),
    members: L("신규 가입", "新規登録", "Sign-ups", "新注册"),
    ai: L("AI 요청", "AI利用", "AI requests", "AI请求"),
  };
  const metric = adminUi.metric;
  const rows = [...(days || [])]
    .sort((a, b) => a.day.localeCompare(b.day))
    .map((day) => {
      const primary = Number(day[metric] ?? 0);
      const skipped = metric === "votes" ? Number(day.skips ?? 0) : 0;
      return { day: day.day, primary, skipped, total: primary + skipped };
    });
  const max = Math.max(1, ...rows.map((r) => r.total));
  const active = rows.find((r) => r.day === adminUi.day) || rows[rows.length - 1];
  const unit = metric === "members" ? L("명", "人", "", "人") : L("건", "件", "", "次");
  const totalSum = rows.reduce((sum, r) => sum + r.total, 0);
  const describe = (r) =>
    metric === "votes"
      ? `${L("선호 선택", "選好選択", "Choices", "偏好选择")} ${count(r.primary)}${unit} · ${L("건너뛰기", "スキップ", "Skips", "跳过")} ${count(r.skipped)}${unit}`
      : `${labels[metric]} ${count(r.primary)}${unit}`;
  return `<section class="ops-panel ops-activity">
    <div class="ops-section-heading">
      <h2>${L("최근 7일", "過去7日間の", "Last 7 days ·", "近7天")} ${labels[metric]}</h2>
      <div class="ops-mode" role="group" aria-label="${L("활동 지표", "活動指標", "Activity metric", "活动指标")}">
        ${["votes", "members", "ai"]
          .map(
            (key) =>
              `<button type="button" data-admin-metric="${key}" aria-pressed="${metric === key}">${labels[key]}</button>`,
          )
          .join("")}
      </div>
    </div>
    ${
      !active
        ? `<p class="ops-empty">${L("조회할 활동 기록이 없습니다.", "活動記録はありません。", "No activity recorded.", "暂无活动记录。")}</p>`
        : `
      <div class="ops-legend">
        <strong>${count(totalSum)}${unit}</strong>
        <span>${metric === "votes" ? L("선택과 건너뛰기 합계", "選択とスキップの合計", "Choices and skips combined", "选择与跳过合计") : `${labels[metric]} ${L("합계", "合計", "total", "合计")}`}</span>
      </div>
      <div class="ops-plot" role="group" aria-label="${L("날짜별 상세 보기", "日別詳細", "Daily breakdown", "每日详情")}">
        ${rows
          .map(
            (r) => `<button type="button" data-admin-day="${h(r.day)}" aria-pressed="${active.day === r.day}" aria-label="${h(r.day + " " + describe(r))}">
              <span>${count(r.total)}</span>
              <span class="ops-bar">
                <i style="height:${(r.skipped / max) * 100}%"></i>
                <i style="height:${(r.primary / max) * 100}%"></i>
              </span>
              <span>${h(r.day.slice(5, 10).replace("-", "/"))}</span>
            </button>`,
          )
          .join("")}
      </div>
      <div class="ops-detail" aria-live="polite">
        <strong>${h(active.day.slice(5, 10).replace("-", "/"))}</strong>
        ${
          metric === "votes"
            ? `<span><i></i>${L("선호 선택", "選好選択", "Choices", "偏好选择")} ${count(active.primary)}${unit}</span>
               <span><i></i>${L("건너뛰기", "スキップ", "Skips", "跳过")} ${count(active.skipped)}${unit}</span>`
            : `<span><i></i>${h(describe(active))}</span>`
        }
      </div>`
    }
  </section>`;
}

function adminOverviewPanel(data) {
  const L = accountText;
  const services = data.services || [];
  const healthy = services.filter((item) => item.status === "UP").length;
  const topSchools = data.topUniversities || [];
  const quality = data.qualityCounts || {};
  const schoolName = (item) =>
    h(lang === "en" && item.en ? item.en : lang === "ja" ? item.ja : item.ko || item.ja);
  return `
    <div class="ops-today">
      <article><span>${L("오늘 선호 선택", "本日の選好選択", "Votes today", "今日投票")}</span><b>${count(data.votesToday ?? 0)}</b></article>
      <article><span>${L("오늘 건너뛰기", "本日のスキップ", "Skips today", "今日跳过")}</span><b>${count(data.skipsToday ?? 0)}</b></article>
      <article><span>${L("활성 로그인 세션", "有効セッション", "Active sessions", "活跃会话")}</span><b>${count(data.activeSessions ?? 0)}</b></article>
      <button type="button" class="ops-today-link" data-admin-tab="ai"><span>${L("오늘 AI 요청 ↗", "本日のAI利用 ↗", "AI requests today ↗", "今日AI请求 ↗")}</span><b>${count(data.aiUsage?.requests ?? 0)}</b></button>
    </div>
    <div class="ops-wide-grid">
      ${adminActivityWidget(data.activity)}
      <section class="ops-panel ops-health">
        <div class="ops-section-heading">
          <h2>${L("서비스 상태", "サービス状態", "Service status", "服务状态")}</h2>
          <span class="ops-status ${healthy === services.length ? "ok" : "warn"}">${healthy} / ${services.length} ${L("정상", "正常", "Healthy", "正常")}</span>
        </div>
        <ul class="ops-service-list">
          ${services
            .map(
              (svc) => `<li><span>${h(adminServiceName(svc.name))}</span>
                <b class="ops-status ${svc.status === "UP" ? "ok" : "warn"}">
                  ${svc.status === "UP" ? L("정상", "正常", "UP", "正常") : svc.status === "DOWN" ? L("확인 필요", "要確認", "DOWN", "需检查") : L("미연결", "未設定", "Not set", "未连接")}
                </b></li>`,
            )
            .join("")}
        </ul>
        <p class="ops-help">${L("조회 시점의 연결 상태입니다. 새로고침하면 다시 확인합니다.", "取得時点の接続状態です。更新すると再確認します。", "Live status at fetch time. Refresh to re-check.", "当前查询时刻的连接状态，点击刷新可重新检查。")}</p>
        <button type="button" class="ops-text-link" data-admin-tab="ai" data-admin-status="error">${L("실패한 AI 요청 보기 →", "失敗したAIリクエストを見る →", "View failed AI requests →", "查看失败的AI请求 →")}</button>
      </section>
    </div>
    <div class="ops-wide-grid">
      <section class="ops-panel">
        <div class="ops-section-heading">
          <h2>${L("최근 7일 인기 대학 TOP 5", "過去7日間の人気大学 TOP 5", "Top 5 universities (7d)", "近7天热门大学 TOP 5")}</h2>
          <button type="button" class="ops-text-link" data-nav="preference">${L("전체 순위 →", "全体順位 →", "Full ranking →", "全部排名 →")}</button>
        </div>
        ${
          topSchools.length
            ? `<ol class="ops-top-schools">${topSchools
                .slice(0, 5)
                .map((item, i) => {
                  const rate = item.match_count
                    ? Math.round((100 * item.win_count) / item.match_count)
                    : 0;
                  const u = map.get(item.id);
                  return `<li>
                    <span class="ops-rank ${i < 3 ? "top rank-" + (i + 1) : ""}">${i + 1}</span>
                    ${u ? universityMark(u) : `<span class="mark" aria-hidden="true">${h(Array.from(item.ja || "U").slice(0, 2).join(""))}</span>`}
                    <div class="ops-top-school-info">
                      <button type="button" data-open="${h(item.id)}"><strong>${schoolName(item)}</strong></button>
                      <div class="ops-winrate-bar" aria-hidden="true"><span style="width:${rate}%"></span></div>
                    </div>
                    <div class="ops-top-school-stat"><b>${rate}%</b><small>${count(item.win_count)}${L("승", "勝", "W", "胜")} / ${count(item.match_count)}${L("전", "戦", "M", "场")}</small></div>
                  </li>`;
                })
                .join("")}</ol>`
            : `<p class="ops-empty">${L("최근 7일 투표 기록이 없습니다.", "過去7日間の投票記録はありません。", "No votes recorded in the last 7 days.", "近7天暂无投票记录。")}</p>`
        }
      </section>
      <section class="ops-panel">
        <h2>${L("입결 데이터 점검", "入試データ点検", "Data quality checks", "录取数据检查")}</h2>
        <div class="ops-quality-links">
          <button type="button" data-admin-tab="quality" data-admin-kind="bf_only">
            <span>${L("BF 전용 대학 (편차치 미산정)", "BF専用大学（偏差値未算定）", "BF-only universities (unranked)", "仅BF大学（未算偏差值）")}</span>
            <strong>${count(quality.bfOnly ?? 0)} <small>${L("개교 →", "校 →", "→", "校 →")}</small></strong>
          </button>
          <button type="button" data-admin-tab="quality" data-admin-kind="no_intl">
            <span>${L("유학생 전형 미수록 대학", "留学生入試未収録大学", "No international track recorded", "未收录留学生招生大学")}</span>
            <strong>${count(quality.noIntl ?? 0)} <small>${L("개교 →", "校 →", "→", "校 →")}</small></strong>
          </button>
          <button type="button" data-admin-tab="quality" data-admin-kind="missing_logo">
            <span>${L("대학 로고 미수록", "大学ロゴ未収録", "Missing university logo", "缺少大学标志")}</span>
            <strong>${count(quality.missingLogo ?? 0)} <small>${L("개교 →", "校 →", "→", "校 →")}</small></strong>
          </button>
        </div>
        <p class="ops-help">${L("대학·학과별 원본 카탈로그 지표를 읽기 전용으로 확인할 수 있습니다.", "大学別の原本カタログ指標を読み取り専用で確認できます。", "Inspect read-only catalog indicators per university.", "可只读查看各大学原始目录指标。")}</p>
      </section>
    </div>
    <div class="ops-section-label">
      <h2>${L("전체 집계", "全体集計", "Overall metrics", "总体统计")}</h2>
      <button type="button" class="ops-text-link" data-admin-tab="members">${L("회원 조회 →", "会員一覧 →", "Browse members →", "查看会员 →")}</button>
    </div>
    <div class="ops-kpis">
      ${(data.stats || [])
        .map(
          (item) =>
            `<article class="ops-panel"><span>${h(adminStatLabel(item.key))}</span><strong>${count(item.value ?? 0)}</strong></article>`,
        )
        .join("")}
    </div>`;
}

function adminAiPanel(data) {
  const L = accountText;
  const ai = data.aiUsage || { requests: 0, successes: 0, users: 0, average_ms: 0 };
  const statuses = {
    success: L("완료", "完了", "Success", "完成"),
    input: L("입력 보완", "入力補完", "Input/Limit", "输入/限流"),
    error: L("요청 실패", "失敗", "Failed", "请求失败"),
  };
  const allRows = data.recentAiRequests || [];
  let filtered = allRows.filter(
    (r) => adminUi.status === "all" || adminRequestState(r.status_code) === adminUi.status,
  );
  if (adminUi.order === "slow") {
    filtered = [...filtered].sort((a, b) => (b.elapsed_ms || 0) - (a.elapsed_ms || 0));
  }
  const pageSize = 20;
  const page = Math.min(adminUi.page, Math.max(0, Math.floor((filtered.length - 1) / pageSize)));
  const start = page * pageSize;
  const rows = filtered.slice(start, start + pageSize);
  const hasNext = start + pageSize < filtered.length;
  const rate = ai.requests ? ((100 * ai.successes) / ai.requests).toFixed(1) + "%" : "—";
  const avgSec = ai.requests ? (ai.average_ms / 1000).toFixed(2) + L("초", "秒", "s", "秒") : "—";

  return `
    <div class="ops-kpis ops-kpis-4">
      <article class="ops-panel"><span>${L("오늘 AI 요청", "本日のAI利用", "AI requests today", "今日AI请求")}</span><strong>${count(ai.requests)}</strong></article>
      <article class="ops-panel"><span>${L("이용 회원", "利用会員", "Active users", "使用会员")}</span><strong>${count(ai.users)}</strong></article>
      <article class="ops-panel"><span>${L("성공 응답", "成功応答", "Succeeded", "成功响应")}</span><strong>${count(ai.successes)}</strong></article>
      <article class="ops-panel"><span>${L("실패·입력 보완", "失敗・入力補完", "Errors / Input", "失败·输入补全")}</span><strong>${count(Math.max(0, ai.requests - ai.successes))}</strong></article>
    </div>
    <section class="ops-panel">
      <div class="ops-section-heading">
        <h2>${L("AI 검색 이용 현황", "AI検索利用状況", "AI advisor usage", "AI搜索使用情况")}</h2>
        <span class="ops-status ok">${L("회원 전용", "会員専用", "Members only", "会员专享")}</span>
      </div>
      <div class="ops-inline-stats">
        <p>${L("오늘 성공률", "本日の成功率", "Success rate today", "今日成功率")} <b>${rate}</b></p>
        <p>${L("평균 응답 시간", "平均応答時間", "Average latency", "平均响应时间")} <b>${avgSec}</b></p>
      </div>
      <p class="ops-help">${L("입력 보완, 호출 제한, 연결 실패도 비성공 응답에 포함됩니다. 질문 원문은 저장하지 않습니다.", "入力不備・回数制限・接続失敗も非成功に含まれます。質問本文は保存しません。", "Validation errors, rate limits, and provider failures count as non-success. Raw prompts are never stored.", "输入校验、限流与连接失败均计入非成功响应，不会保存提问原文。")}</p>
      <div class="ops-day-list">
        ${(data.activity || [])
          .map(
            (d) =>
              `<div><span>${h(d.day.slice(5, 10).replace("-", "/"))}</span><b>${count(d.ai || 0)}${L("건", "件", "", "次")}</b></div>`,
          )
          .join("")}
      </div>
    </section>
    <section class="ops-panel" id="admin-results">
      <div class="ops-section-heading">
        <h2>${L("AI 요청 기록", "AIリクエスト履歴", "AI request log", "AI请求记录")}</h2>
        <span class="ops-help">${count(filtered.length)}${L("건", "件", "", "条")} / ${L("전체", "全体", "Total", "全部")} ${count(allRows.length)}${L("건", "件", "", "条")}</span>
      </div>
      <form class="ops-filters" data-admin-filter="ai">
        <label>${L("응답 상태", "応答状態", "Status", "响应状态")}
          <select name="status">
            <option value="all" ${adminUi.status === "all" ? "selected" : ""}>${L("전체 상태", "すべて", "All statuses", "全部状态")}</option>
            ${Object.entries(statuses)
              .map(
                ([key, label]) =>
                  `<option value="${key}" ${adminUi.status === key ? "selected" : ""}>${h(label)}</option>`,
              )
              .join("")}
          </select>
        </label>
        <label>${L("정렬", "並べ替え", "Sort", "排序")}
          <select name="order">
            <option value="recent" ${adminUi.order === "recent" ? "selected" : ""}>${L("최신순", "新着順", "Newest", "最新")}</option>
            <option value="slow" ${adminUi.order === "slow" ? "selected" : ""}>${L("응답이 느린 순", "応答が遅い順", "Slowest first", "按耗时降序")}</option>
          </select>
        </label>
        <button type="submit" class="acct-btn acct-primary">${L("조회", "検索", "Apply", "查询")}</button>
        <button type="button" class="acct-btn" data-admin-reset="ai">${L("초기화", "リセット", "Reset", "重置")}</button>
      </form>
      ${
        rows.length
          ? `<div class="ops-request-list">${rows
              .map((r) => {
                const outcome = adminRequestState(r.status_code);
                return `<article>
                  <div>
                    <div class="ops-user-line"><strong>${h(r.username)}</strong>${r.social ? `<span class="ops-social-badge">${L("소셜", "SNS", "Social", "社交")}</span>` : ""}</div>
                    <small>${r.nickname ? h(r.nickname) + " · " : ""}${h(adminTime(r.created_at))}</small>
                  </div>
                  <span class="ops-status ${outcome === "success" ? "ok" : "warn"}">${h(statuses[outcome])} · ${r.status_code}</span>
                  <b>${count(r.elapsed_ms ?? 0)} ms</b>
                </article>`;
              })
              .join("")}</div>`
          : `<p class="ops-empty">${L("조건에 맞는 요청 기록이 없습니다.", "条件に一致する履歴はありません。", "No matching AI requests.", "没有符合条件的请求记录。")}</p>`
      }
      ${adminPager(page, hasNext)}
    </section>`;
}

function adminPager(page, hasNext) {
  if (!page && !hasNext) return "";
  const L = accountText;
  return `<div class="acct-history-pages">
    ${page > 0 ? `<button type="button" class="acct-btn" data-admin-page="${page - 1}">${L("이전", "前へ", "Previous", "上一页")}</button>` : ""}
    <b aria-current="page">${page + 1}</b>
    ${hasNext ? `<button type="button" class="acct-btn" data-admin-page="${page + 1}">${L("다음", "次へ", "Next", "下一页")}</button>` : ""}
  </div>`;
}

function adminDirectoryPanel() {
  const L = accountText;
  const members = adminUi.tab === "members";
  const listing = adminUi.listing;
  const providerLabel = (p) =>
    p === "google" ? "Google" : p === "kakao" ? "Kakao" : L("일반", "通常", "Local", "普通");
  return `<section class="ops-panel" id="admin-results">
    <div class="ops-section-heading">
      <h2>${members ? L("회원 조회", "会員一覧", "Members", "会员查询") : L("입결·카탈로그 데이터 점검", "入試・カタログデータ点検", "Catalog data audit", "目录数据检查")}</h2>
      ${listing ? `<span class="ops-help">${L("총", "合計", "Total", "共")} ${count(listing.total)}${members ? L("명", "名", "", "人") : L("개교", "校", "", "校")}</span>` : ""}
    </div>
    <form class="ops-filters" data-admin-filter="${members ? "members" : "quality"}">
      ${
        members
          ? `<label class="ops-member-query">${L("회원 검색", "会員検索", "Search members", "搜索会员")}
               <input type="search" name="q" maxlength="80" value="${h(adminUi.q)}" placeholder="${L("아이디, 이메일 또는 닉네임", "ID・メール・ニックネーム", "Username, email, or nickname", "用户名、邮箱或昵称")}">
             </label>
             <label>${L("계정 유형", "アカウント種別", "Account type", "账户类型")}
               <select name="state">
                 <option value="all" ${adminUi.state === "all" ? "selected" : ""}>${L("전체 계정", "すべて", "All accounts", "全部账户")}</option>
                 <option value="social" ${adminUi.state === "social" ? "selected" : ""}>${L("소셜 가입", "SNS登録", "Social login", "社交登录")}</option>
                 <option value="local" ${adminUi.state === "local" ? "selected" : ""}>${L("일반 가입", "通常登録", "Local account", "普通注册")}</option>
                 <option value="admin" ${adminUi.state === "admin" ? "selected" : ""}>${L("관리자", "管理者", "Administrators", "管理员")}</option>
               </select>
             </label>`
          : `<label>${L("점검 유형", "点検項目", "Audit check", "检查类型")}
               <select name="kind">
                 <option value="bf_only" ${adminUi.kind === "bf_only" ? "selected" : ""}>${L("BF 전용 대학 (편차치 미산정)", "BF専用大学（偏差値未算定）", "BF-only universities", "仅BF大学（未算偏差值）")}</option>
                 <option value="no_intl" ${adminUi.kind === "no_intl" ? "selected" : ""}>${L("유학생 전형 미수록 대학", "留学生入試未収録大学", "No international track", "未收录留学生招生")}</option>
                 <option value="missing_logo" ${adminUi.kind === "missing_logo" ? "selected" : ""}>${L("대학 로고 미수록", "大学ロゴ未収録", "Missing university logo", "缺少大学标志")}</option>
               </select>
             </label>`
      }
      <button type="submit" class="acct-btn acct-primary">${L("조회", "検索", "Apply", "查询")}</button>
      <button type="button" class="acct-btn" data-admin-reset="${members ? "members" : "quality"}">${L("초기화", "リセット", "Reset", "重置")}</button>
    </form>
    ${!members ? `<p class="ops-help">${L("원본 카탈로그 지표를 읽기 전용으로 조회합니다. 집계값과 원본 데이터는 변경되지 않습니다.", "原本カタログを読み取り専用で照会します。データは変更されません。", "Read-only catalog inspection. No aggregated or source data is modified.", "只读查询原始目录指标，不会修改任何统计或源数据。")}</p>` : ""}
    ${
      adminUi.loading && !listing
        ? `<p class="ops-empty">${L("불러오는 중…", "読み込み中…", "Loading…", "加载中…")}</p>`
        : !listing
          ? `<p class="acct-notice" role="alert">${L("목록을 불러오지 못했습니다. 다시 조회해 주세요.", "一覧を読み込めませんでした。", "Failed to load list.", "加载列表失败。")}</p>`
          : !listing.items.length
            ? `<p class="ops-empty">${L("조건에 맞는 결과가 없습니다.", "条件に一致する結果はありません。", "No matching records.", "没有符合条件的结果。")}</p>`
            : members
              ? `<div class="ops-member-list">${listing.items
                  .map(
                    (m) => `<article>
                      <div>
                        <div class="ops-user-line">
                          <strong>${h(m.username)}</strong>
                          ${m.social ? `<span class="ops-social-badge">${h(providerLabel(m.provider))}</span>` : ""}
                        </div>
                        <small>#${h(m.id)}${m.nickname ? " · " + h(m.nickname) : ""}${m.email ? " · " + h(m.email) : ""} · ${L("가입", "登録", "Joined", "注册")} ${h(adminTime(m.createdAt))} · ${L("관심 대학", "大学", "Schools", "大学")} ${count(m.favCount || 0)} / ${L("학과", "学科", "Majors", "专业")} ${count(m.majorCount || 0)}</small>
                      </div>
                      <div class="ops-member-badges">
                        ${m.admin ? `<span class="ops-status">${L("관리자", "管理者", "Admin", "管理员")}</span>` : ""}
                        <span class="ops-status ok">${L("활성", "有効", "Active", "活跃")}</span>
                      </div>
                    </article>`,
                  )
                  .join("")}</div>`
              : `<div class="ops-quality-records">${listing.items
                  .map((r) => {
                    const u = map.get(r.id);
                    const schoolTitle = h(
                      lang === "en" && r.en ? r.en : lang === "ja" ? r.ja : r.ko || r.ja,
                    );
                    return `<article>
                      <div class="ops-quality-school">
                        ${u ? universityMark(u) : ""}
                        <div>
                          <small>${h(pref(r.pref))} · ${h(type(r.type))}${r.rank ? ` · #${r.rank}` : ""}</small>
                          <h3>${schoolTitle}</h3>
                          <code>${h(r.detail)}</code>
                        </div>
                      </div>
                      <div class="ops-quality-value">
                        <strong>${r.avg != null ? Number(r.avg).toFixed(1) : "BF"}</strong>
                        <span>${L("모집단위", "募集単位", "units", "专业")} ${count(r.unitCount || 0)}</span>
                        <button type="button" class="ops-text-link" data-open="${h(r.id)}">${L("대학 정보 확인 →", "大学詳細を見る →", "Inspect school →", "查看大学 →")}</button>
                      </div>
                    </article>`;
                  })
                  .join("")}</div>`
    }
    ${listing ? adminPager(listing.page, listing.hasNext) : ""}
  </section>`;
}

function accountAdmin(data) {
  const L = accountText;
  const adminTabs = [
    ["overview", L("운영 개요", "運営概要", "Overview", "运营概览")],
    ["ai", L("AI 이용", "AI利用", "AI Usage", "AI 使用")],
    ["members", L("회원 조회", "会員一覧", "Members", "会员查询")],
    ["quality", L("데이터 품질", "データ品質", "Data Quality", "数据质量")],
  ];
  const operator = data.operatorEmail
    ? `${data.operator} (${data.operatorEmail})`
    : data.operator;
  return `<div class="ops-board">
    <section class="ops-banner">
      <div>
        <p class="ops-eyebrow">J-UNIRANK · ADMIN</p>
        <h1>${L("사이트 운영 현황", "サイト運営状況", "Site Operations Console", "站点运营看板")}</h1>
        <small>${h(operator)} · ${h(adminTime(data.generatedAt))} KST · ${L("2026 입시결과 · 2027 편차치", "2026 入試結果・2027 偏差値", "2026 Results · 2027 Hensachi", "2026 录取结果 · 2027 偏差值")}</small>
      </div>
      <div class="ops-banner-actions">
        <a class="acct-btn" href="/docs" target="_blank" rel="noopener noreferrer">${L("API 문서 ↗", "API仕様 ↗", "API Docs ↗", "API 文档 ↗")}</a>
        ${accountLink("mypage", L("마이페이지", "マイページ", "My page", "我的主页"))}
        <button type="button" class="acct-btn acct-primary" data-admin-refresh ${adminUi.loading ? "disabled" : ""}>
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 4v6h-6M20 10a8 8 0 1 0 0 5"/></svg>
          ${adminUi.loading ? L("갱신 중", "更新中", "Refreshing", "刷新中") : L("새로고침", "更新", "Refresh", "刷新")}
        </button>
      </div>
    </section>
    <nav class="ops-tabs" aria-label="${L("관리자 메뉴", "管理者メニュー", "Admin menu", "管理菜单")}">
      ${adminTabs
        .map(
          ([id, label]) =>
            `<button type="button" data-admin-tab="${id}" class="${adminUi.tab === id ? "active" : ""}" ${adminUi.tab === id ? 'aria-current="page"' : ""}>${h(label)}</button>`,
        )
        .join("")}
    </nav>
    ${
      adminUi.tab === "overview"
        ? adminOverviewPanel(data)
        : adminUi.tab === "ai"
          ? adminAiPanel(data)
          : adminDirectoryPanel()
    }
  </div>`;
}

async function adminLoad(forceOverview = false) {
  const user = account.user;
  const node = $("#acct-load");
  if (!node || !user?.admin || s.tab !== "admin") return;
  adminUi.loading = true;
  adminUi.error = "";
  if (adminUi.overview) node.innerHTML = accountAdmin(adminUi.overview);
  try {
    const tasks = [];
    if (!adminUi.overview || forceOverview) {
      tasks.push(
        accountRequest("/admin/overview").then((res) => {
          adminUi.overview = res;
        }),
      );
    }
    if (adminUi.tab === "members") {
      const qs = new URLSearchParams({
        q: adminUi.q.trim(),
        state: adminUi.state,
        page: String(adminUi.page),
      });
      tasks.push(
        accountRequest("/admin/members?" + qs).then((res) => {
          adminUi.listing = res;
        }),
      );
    } else if (adminUi.tab === "quality") {
      const qs = new URLSearchParams({
        kind: adminUi.kind,
        page: String(adminUi.page),
      });
      tasks.push(
        accountRequest("/admin/quality?" + qs).then((res) => {
          adminUi.listing = res;
        }),
      );
    }
    await Promise.all(tasks);
    if (!node.isConnected || account.user !== user || s.tab !== "admin") return;
    adminUi.loading = false;
    adminSyncUrl();
    node.innerHTML = accountAdmin(adminUi.overview);
  } catch (error) {
    if (!node.isConnected || account.user !== user || s.tab !== "admin") return;
    adminUi.loading = false;
    const expired = error.reload || error.status === 401;
    node.innerHTML = `<p class="acct-notice" role="alert">${t("운영 현황을 불러오지 못했어요.", "運営状況を読み込めませんでした。")} <button class="acct-link" data-user-action="${expired ? "refresh" : "reload"}">${t("다시 시도", "再試行")}</button></p>`;
  }
}

function accountRecords(admin) {
  const user = account.user;
  if (admin ? !user?.admin : !user && !account.visits.length) return accountGate(s.tab);
  if (admin) adminSyncFromUrl();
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
      if (admin) {
        await adminLoad(!adminUi.overview);
        return;
      }
      const node = $("#acct-load");
      if (!node || account.user !== user) return;
      try {
        const data = await voteHistory(parse().get("page"));
        if (node.isConnected && account.user === user)
          node.innerHTML = accountVoteList(data);
      } catch (error) {
        if (!node.isConnected || account.user !== user) return;
        const expired = error.reload || error.status === 401;
        node.innerHTML = `<p class="acct-notice" role="alert">${t("기록을 불러오지 못했어요.", "記録を読み込めませんでした。")} <button class="acct-link" data-user-action="${expired ? "refresh" : "reload"}">${t("다시 시도", "再試行")}</button></p>`;
      }
    });
  return `<div class="acct-space">
    ${
      permitted
        ? `<div id="acct-load" aria-live="polite">${admin && adminUi.overview ? accountAdmin(adminUi.overview) : t("불러오는 중…", "読み込み中…")}</div>`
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
            "기본 검색은 기기에서 처리합니다. 로그인 후 AI 답변을 선택하면 입력한 질문과 관련 공개 입시 자료를 외부 AI 제공자(OpenRouter 등)에 전송합니다. 질문에 개인정보를 포함하지 마세요.",
            "通常の検索は端末内で処理します。ログイン後にAI回答を選んだ場合は質問と関連する公開資料を外部AI提供元（OpenRouter等）に送信します。個人情報を入力しないでください。",
            "Search runs on your device. If you sign in and opt into a generated answer, your question and relevant public admissions data are sent to the configured AI provider (such as OpenRouter). Keep personal information out of your question.",
            "默认在本机搜索。登录并选择 AI 回答后，问题和相关公开招生资料将发送至外部 AI 服务商（如 OpenRouter）。请勿在问题中输入个人信息。",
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
          accountText("표시 언어", "表示言語", "Display language", "界面语言"),
          accountText(
            "기본 언어는 Cloudflare가 제공하는 접속 국가 코드와 브라우저 언어 설정으로 정합니다. 직접 선택한 언어는 1년간 유효한 쿠키와 브라우저의 로컬 저장소에 저장합니다. 페이지 하단에서 ‘자동 (접속 국가)’을 선택하면 저장한 언어가 삭제됩니다.",
            "Cloudflareの国コードとブラウザの言語設定から初期言語を選びます。手動で選んだ言語は有効期間1年のCookieとブラウザのローカルストレージに保存します。ページ下部で「自動（国・地域）」を選ぶと保存した言語設定が削除されます。",
            "We use the country code from Cloudflare and your browser preferences to choose the default language. We save your manual choice in a one-year cookie and in local storage. Select “Auto (country)” in the footer to clear this preference.",
            "我们根据 Cloudflare 提供的国家或地区代码及浏览器语言设置选择默认语言。手动选择的语言将保存在有效期为一年的 Cookie 和浏览器本地存储中。在页面底部选择“自动（所在地区）”即可清除已保存的语言偏好。",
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
  if (form.dataset?.adminFilter) {
    ev.preventDefault();
    const kind = form.dataset.adminFilter;
    const fd = new FormData(form);
    adminUi.page = 0;
    if (kind === "ai") {
      adminUi.status = String(fd.get("status") || "all");
      adminUi.order = String(fd.get("order") || "recent");
      adminSyncUrl();
      if ($("#acct-load") && adminUi.overview)
        $("#acct-load").innerHTML = accountAdmin(adminUi.overview);
    } else if (kind === "members") {
      adminUi.q = String(fd.get("q") || "");
      adminUi.state = String(fd.get("state") || "all");
      adminUi.listing = null;
      await adminLoad(false);
    } else if (kind === "quality") {
      adminUi.kind = String(fd.get("kind") || "bf_only");
      adminUi.listing = null;
      await adminLoad(false);
    }
    return;
  }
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
  if (ev.target.closest?.("form[data-admin-filter]") && ev.target.tagName === "SELECT") {
    ev.target.form?.requestSubmit();
    return;
  }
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
  const adminBtn = ev.target.closest(
    "button[data-admin-tab], button[data-admin-refresh], button[data-admin-metric], button[data-admin-day], button[data-admin-page], button[data-admin-reset]",
  );
  if (adminBtn && !adminBtn.disabled) {
    const d = adminBtn.dataset;
    if ("adminRefresh" in d) {
      adminUi.listing = null;
      await adminLoad(true);
      return;
    }
    if (d.adminMetric) {
      adminUi.metric = d.adminMetric;
      if ($("#acct-load") && adminUi.overview)
        $("#acct-load").innerHTML = accountAdmin(adminUi.overview);
      return;
    }
    if (d.adminDay) {
      adminUi.day = d.adminDay;
      if ($("#acct-load") && adminUi.overview)
        $("#acct-load").innerHTML = accountAdmin(adminUi.overview);
      return;
    }
    if (d.adminReset) {
      adminUi.page = 0;
      if (d.adminReset === "ai") {
        adminUi.status = "all";
        adminUi.order = "recent";
        adminSyncUrl();
        if ($("#acct-load") && adminUi.overview)
          $("#acct-load").innerHTML = accountAdmin(adminUi.overview);
      } else if (d.adminReset === "members") {
        adminUi.q = "";
        adminUi.state = "all";
        adminUi.listing = null;
        await adminLoad(false);
      } else if (d.adminReset === "quality") {
        adminUi.kind = "bf_only";
        adminUi.listing = null;
        await adminLoad(false);
      }
      return;
    }
    if (d.adminTab) {
      adminUi.tab = d.adminTab;
      adminUi.page = 0;
      if (d.adminStatus) adminUi.status = d.adminStatus;
      if (d.adminKind) adminUi.kind = d.adminKind;
      adminUi.listing = null;
      await adminLoad(false);
      return;
    }
    if (d.adminPage != null) {
      adminUi.page = Math.max(0, parseInt(d.adminPage, 10) || 0);
      if (adminUi.tab === "ai") {
        adminSyncUrl();
        if ($("#acct-load") && adminUi.overview)
          $("#acct-load").innerHTML = accountAdmin(adminUi.overview);
      } else {
        await adminLoad(false);
      }
      $("#admin-results")?.scrollIntoView({ block: "start" });
      return;
    }
  }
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
