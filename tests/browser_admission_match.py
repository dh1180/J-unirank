"""Run against the local app to verify linked admissions and EJU comparison."""

import os
import sys
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

KYOTO = "89f1b5f4f8"


def check_admissions(page, base):
    get = page.locator
    errors = []
    requests = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.on("request", lambda r: requests.append(urlsplit(r.url).path))
    page.route("https://**/*", lambda route: route.abort())

    # A direct unit URL is school-scoped and links 2026 data to a separate forecast.
    path = f"admissions/unit/{KYOTO}-results-9/"
    assert page.goto(base + path).status == 200
    expect(get(".record-page h1")).to_have_text("건축학")
    expect(get(".admission-row")).to_have_count(3)
    expect(get(".ad-metrics").first).to_contain_text("596.32")
    expect(get(".ad-metrics").first).to_contain_text("639.63")
    expect(get(".ad-projection").first.locator("b")).to_have_text(["67.5", "65.0"])
    assert not set(requests) & {"/api/results", "/api/special", "/api/methods"}
    assert f"/api/universities/{KYOTO}/entries" in requests
    # Recommendation results do not inherit the regular exam's forecast.
    expect(get(".admission-row").nth(1).locator(".ad-projection b")).to_have_text(
        ["67.5"]
    )
    get("[data-filter=year]").select_option("2027")
    page.reload()
    expect(get(".admission-row")).to_have_count(1)
    expect(get(".ad-metrics")).to_contain_text("65.0")
    get(".ad-projection a").click()
    expect(get(".unit-item.selected")).to_contain_text("건축학")
    get(".unit-item.selected .unit-records a").first.click()
    expect(page).to_have_url(base + path)
    get(".ad-campus a").first.click()
    expect(page).to_have_url(base + f"admissions/university/{KYOTO}/")
    rows = get(".admission-row")
    for i, minimum in enumerate(["596.32", "615.33", "602.15", "645.49"], 9):
        row = rows.nth(i)
        expect(row.locator(".ad-metrics")).to_contain_text(minimum)
        expect(row.locator(".ad-projection b")).to_have_text(["67.5", "65.0"])
        expect(row.locator(".ad-projection a").last).to_have_attribute(
            "href", f"/admissions/unit/{KYOTO}-methods-{i - 1}/"
        )

    assert (
        page.request.get(base + f"admissions/unit/{KYOTO}-results-99999/").status == 404
    )
    assert page.goto(base + "admissions/unit/history2469-results-0/").status == 200
    expect(get(".record-page")).to_contain_text("아이치공과대학")
    expect(get(".admission-row")).to_have_count(2)
    assert not set(requests) & {"/api/results", "/api/special", "/api/methods"}
    expect(get(".ad-projection")).to_have_count(0)

    # No headcount, competition ratio or scale alone qualifies as a score.
    get("[data-record-scored]").check()
    expect(get(".admission-row")).to_have_count(0)
    get("[data-record-scored]").uncheck()
    expect(get(".admission-row")).to_have_count(2)

    # An institution publishing only a mean still has a real numeric score.
    page.goto(base + "admissions/unit/ba5960d212-results-0/")
    score = get(".ad-past .ad-metrics").first
    expect(score).to_contain_text("2026 평균점")
    expect(score).to_contain_text("469.8 / 800")
    expect(score).not_to_contain_text("최저점")
    expect(score.locator(".ad-more-scores, .ad-sources, .acts")).to_have_count(0)
    get("[data-record-scored]").check()
    expect(score).to_contain_text("469.8 / 800")

    # Failure of the optional forecast feed must not hide prior-year results.
    page.route("**/api/methods", lambda route: route.abort(), times=1)
    page.goto(base)
    get("[data-act=retry-projection]").wait_for()
    expect(get(".admission-row")).to_have_count(20)
    get("[data-act=retry-projection]").click()
    get(".ad-projection [data-record]").first.wait_for()
    get("#query").fill("교토대 건축")
    get("[data-act=method-filters]").click()
    get("[data-filter=threshold]").select_option("method")
    expect(get(".admission-row")).to_have_count(1)
    expect(get(".ad-metrics")).to_contain_text("596.32")

    page.goto(base + "admissions/compare/")
    get("[data-score-jp='300']").click()
    expect(get("#score-form [name=jp]")).to_have_value("300")
    assert "300" not in page.url
    get("#score-form summary").click()
    get("[data-score-schools]").fill("히토츠바시")
    expect(get(".grade-match")).to_have_count(1)
    get(".compare-universities summary").click()
    expect(get(".compare-universities li")).to_have_count(1)
    get("[data-score-min]").select_option("2")
    expect(get(".compare-universities li")).to_have_count(0)
    expect(get(".grade-match")).to_have_count(1)
    for width in [1440, 1024, 390, 320]:
        page.set_viewport_size({"width": width, "height": 920})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), (
            width
        )
    assert not errors, errors


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROME_BIN"))
        check_admissions(
            browser.new_page(locale="ko-KR"), sys.argv[-1].rstrip("/") + "/"
        )
        browser.close()
    print("Matched scores, admission details, fallback, archive and EJU presets passed")
