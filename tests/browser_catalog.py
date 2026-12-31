"""Audit the full catalog using the same renderers and search indexes as the UI."""

import os
import sys
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

# Generate HTML in memory to avoid attaching thousands of rows (and their
# images) to a single document. Actual navigation is in browser_university.py.
CHECKS = r"""() => {
    const counters = {schools: db.length, ranked: 0, units: 0, views: 0,
                      international: 0, results: 0, methods: 0};
    function check(ok, id, reason) {
        if (!ok) throw new Error(id + ": " + reason);
    }
    function checkHtml(html, id) {
        check(!/undefined|NaN|>null</.test(html), id, "invalid text in HTML");
    }
    for (const u of db) {
        s = {tab: "directory", panel: "overview", id: u.id};
        const scores = u.units.map(p => p.score).filter(Number.isFinite);
        const mean = scores.length ? scores.reduce((x, y) => x+y) / scores.length : null;
        check(mean === u.avg, u.id, "program mean");
        if (scores.length) {
            counters.ranked++;
            check(u.rank === 1 + db.filter(v => v.avg > mean).length, u.id, "ranking");
            check(u.lo === Math.min(...scores) && u.hi === Math.max(...scores), u.id, "range");
        } else {
            check(u.rank == null && u.lo == null && u.hi == null, u.id, "BF-only");
        }
        const entries = cachedEntries(u);
        const keys = new Set();
        for (const p of u.units) {
            counters.units++;
            const key = unitRecordKey(p);
            check(!keys.has(key), u.id, "ambiguous program");
            keys.add(key);
            const ko = p.majorKo || p.facultyKo;
            const ja = p.majorJa || p.facultyJa;
            for (const [school, subject] of [[u.ko, ko], [u.ja, ja], [u.en, ko]]) {
                if (!school) continue;
                const query = unitQuery(school + " " + subject);
                check(unitMatches(u, p, query), u.id, "program search #" + p.index);
            }
        }
        for (const c of u.cuts) {
            counters.international++;
            for (const [school, faculty] of [[u.ko, c.facultyKo], [u.ja, c.facultyJa],
                                              [u.en, c.facultyKo]]) {
                if (!school || !faculty) continue;
                s.q = school + " " + faculty;
                check(admissionMatches(u, c), u.id, "international search");
            }
        }
        s.q = "";
        for (lang of ["ko", "ja", "en", "zh"]) {
            const units = unitList(u);
            checkHtml(universityHero(u) + uniOverview(u, entries) + units, u.id);
            check(units.split('class="unit-item').length - 1 === u.units.length,
                  u.id, "program list length");
            counters.views++;
        }
    }
    lang = "ko";
    s = {tab: "major", q: "", page: 1};
    for (const key of ["results", "methods"]) {
        const past = key === "results";
        s.view = past ? "past" : "methods";
        const headers = admissionHeading(past);
        // Explicitly include BF methods, special selections and archived schools.
        const expected = (past ? ["results", "special"] : ["methods"])
            .flatMap(series => Object.values(admissionData[series].schools))
            .reduce((sum, table) => sum + table[1].length, 0);
        for (const {u, rows} of admissionGroups(key)) for (const item of rows) {
            const id = u.id + "-" + item.series + "-" + item.index;
            const html = admissionRow(item, past, headers);
            checkHtml(html, id);
            const label = item.major || (!item.row[0] && item.track) || item.row[1] || item.faculty;
            check(label && admissionWordMatches(item, clean(label)), id, "displayed name");
            check(html.includes('data-record="' + id + '"'), id, "record link");
            if (past) {
                if (item.series === "results" && item.row[10]) {
                    check(html.includes(item.row[10].url.replaceAll("&", "&amp;")), id, "official score source");
                    check(!html.includes("/past/score/2026/private/"), id, "invalid score source");
                    check(html.includes('class="ad-score-value"'), id, "missing actual points");
                }
                check(html.includes('class="ad-no-score"') !== hasAdmissionScore(item),
                      id, "score availability");
            } else {
                check(html.includes('class="ad-metrics"><div>'), id, "forecast metrics");
            }
            counters[key]++;
        }
        check(expected && expected === counters[key], key, "indexed row count");
    }
    return counters;
}"""


def main(base):
    if urlsplit(base).hostname not in {"127.0.0.1", "localhost", "::1"}:
        raise ValueError("Use the local test server")
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROME_BIN"))
        page = browser.new_page(locale="ko-KR")
        page.route("https://**/*", lambda route: route.abort())
        page.goto(base)
        page.locator(".admission-row").first.wait_for()
        counts = page.evaluate(CHECKS)
        browser.close()
    print("PASS: " + ", ".join(f"{value:,} {key}" for key, value in counts.items()))


if __name__ == "__main__":
    main(sys.argv[1])
