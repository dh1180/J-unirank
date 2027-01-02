"use strict";
// Match the public page hierarchy while keeping old #tab links and portable exports.
const pagePaths = {
  major: "",
  score: "admissions/compare/",
  eju: "admissions/",
  directory: "universities/",
  foundations: "universities/foundations/",
  rank: "admissions/ranking/",
  preference: "ranking/",
  groups: "universities/groups/",
  ai: "ai/",
  vs: "vs/",
  mypage: "mypage/",
  workspace: "mypage/compare/",
  history: "mypage/history/",
  admin: "admin/",
  register: "register/",
  login: "login/",
  privacy: "privacy/",
  terms: "terms/",
};
const preferenceKinds = { national: "国立", public: "公立", private: "私立" };
const route = () =>
  location.pathname === document.documentElement.dataset.path
    ? document.documentElement.dataset
    : {};

function parse() {
  const hash = new URLSearchParams(location.hash.slice(1));
  if (location.protocol === "file:" || hash.has("tab")) return hash;
  const [, locale, tail] =
    location.pathname.match(/^\/(?:(ja|zh|en)\/)?(.*)$/) || [];
  const params = new URLSearchParams(route().query);
  const put = (k, v) => params.set(k, v);
  if (tail || locale) put("lang", locale || "ko");
  const p = new URLSearchParams(location.search);
  const school = tail?.match(/^universities\/([0-9a-f]{10})\/(admissions\/)?$/);
  const past = tail?.match(/^admissions\/university\/([0-9a-f]{10})\/$/);
  const unit = tail?.match(
    /^admissions\/unit\/((?:[a-f0-9]{10}|history[0-9]+)-(?:methods|special|results)-\d+)\/$/,
  );
  const indicator = tail?.match(/^universities\/indicators\/([a-z-]+)\/$/);
  const result = tail?.match(/^result\/(create\/overall|[a-f0-9-]{36})\/$/);
  const ranking = tail?.match(/^ranking\/(overall|private|national|public)\/$/);
  if (school || past) {
    put("id", (school || past)[1]);
    put("tab", "directory");
    put("panel", past ? "past" : school[2] ? "cuts" : "overview");
  } else if (unit) {
    put("tab", "unit");
    put("record", unit[1]);
  } else if (indicator) {
    put("tab", "indicators");
    put("indicator", indicator[1]);
  } else if (result) {
    put("tab", "result");
    put("result", result[1] === "create/overall" ? "create" : result[1]);
  } else if (ranking || tail === "ranking/" || tail === "vs/") {
    put("tab", tail === "vs/" ? "vs" : "preference");
    const key = ranking?.[1] || p.get("kind");
    if (Object.hasOwn(preferenceKinds, key)) put("type", preferenceKinds[key]);
    p.delete("kind");
  } else if (
    tail === "universities/" &&
    ["favorites", "compare"].includes(p.get("view"))
  ) {
    put("tab", p.get("view") === "compare" ? "compare" : "saved");
    p.delete("view");
  } else if (tail === "favorites/") put("tab", "mypage");
  else if (tail === "rankings/") put("tab", "rank");
  else {
    const tab = Object.keys(pagePaths).find((key) => pagePaths[key] === tail);
    if (tab) put("tab", tab);
    if (tab === "major") put("view", "past");
    if (tab === "admin" && p.has("tab")) put("adminTab", p.get("tab"));
  }
  for (const [k, v] of p)
    if (
      [
        "show",
        "next",
        "error",
        "oauthError",
        "state",
        "order",
        "status",
        "q",
        "page",
        "year",
        "phase",
        "type",
        "pref",
        "sort",
        "kind",
        "group",
        "metrics",
        "ids",
        "view",
        "category",
        "exam",
        "band",
        "threshold",
      ].includes(k)
    )
      put(k, v);
  if (tail === pagePaths.workspace && p.has("university"))
    put("ids", p.getAll("university").join(","));
  if (p.has("region")) put("pref", p.get("region"));
  if (p.has("owner")) put("type", p.get("owner"));
  for (const [k, v] of hash) put(k, v);
  return params;
}
function pageHref(tab, options = {}) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(options))
    if (v && k !== "tab" && !(k === "page" && v === 1)) p.set(k, v);
  if (
    location.protocol === "file:" ||
    (tab === "result" && options.result === "local")
  ) {
    if (tab === "major" && !Object.hasOwn(options, "view"))
      p.set("view", "past");
    p.set("tab", tab);
    p.set("lang", lang);
    return (location.protocol === "file:" ? "" : "/vs/") + "#" + p;
  }
  const prefix = lang === "ko" ? "/" : "/" + lang + "/";
  let path = pagePaths[tab] || "";
  if (tab === "major") {
    if (options.view === "past") p.delete("view");
    else if (Object.hasOwn(options, "view") && !options.view)
      p.set("view", "programs");
  }
  if (tab === "unit") {
    path = "admissions/unit/" + encodeURIComponent(options.record) + "/";
    p.delete("record");
  }
  if (tab === "indicators") {
    path =
      "universities/indicators/" +
      encodeURIComponent(options.indicator || "capacity") +
      "/";
    p.delete("indicator");
  }
  if (tab === "saved" || tab === "compare") {
    if (tab === "compare" && !p.has("ids") && comp.size)
      p.set("ids", [...comp].join(","));
    path = pagePaths.directory;
    p.set("view", tab === "saved" ? "favorites" : "compare");
  }
  if (tab === "workspace" && p.has("ids")) {
    for (const id of p.get("ids").split(",")) p.append("university", id);
    p.delete("ids");
  }
  if (tab === "preference" || tab === "vs") {
    const key = Object.keys(preferenceKinds).find(
      (k) => preferenceKinds[k] === options.type,
    );
    if (key) {
      p.delete("type");
      p.set("kind", key);
    }
  }
  if (tab === "result") {
    path =
      options.result && options.result !== "create"
        ? "result/" + encodeURIComponent(options.result) + "/"
        : "result/create/overall/";
    p.delete("result");
  }
  if (tab === "score" && p.get("year") === "2027") p.delete("year");
  // Keep personal searches and the transient modal out of server query logs.
  const hash = new URLSearchParams();
  for (const k of ["q", "id", "status", "selected", "detailKind"]) {
    if (p.has(k)) {
      hash.set(k, p.get(k));
      p.delete(k);
    }
  }
  return (
    prefix + path + (p.size ? "?" + p : "") + (hash.size ? "#" + hash : "")
  );
}
