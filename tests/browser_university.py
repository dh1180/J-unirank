"""Run with a local J-unirank HTTP base URL to test university detail navigation."""

import os
import sys
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

TOKYO = "universities/8302c97c77/"
NO_RECORDS = "universities/853851d233/"  # Heisei College of Music, 2026–27


def check_pages(page, base):
    get = page.locator
    requests = []
    errors = []
    page.on("request", lambda req: requests.append(urlsplit(req.url).path))
    page.on("pageerror", lambda err: errors.append(str(err)))

    def tab(panel):
        return get(f".uni-tabs [data-panel='{panel}']")

    def check_width():
        assert page.evaluate(
            "document.documentElement.scrollWidth <= window.innerWidth"
        ), page.url

    # A direct link must not download Japan-wide results to show a single school.
    page.goto(base + TOKYO)
    expect(get(".university h1")).to_have_text("도쿄대학")
    expect(get("dialog[open]")).to_have_count(0)
    expect(get(".uni-total b")).to_contain_text("17")
    # Operator links keep the current document and prefill the precise name.
    get(".uni-affiliations [data-nav=foundations]").click()
    expect(get("#query")).to_have_value("国立大学法人東京大学")
    expect(get(".operators .school strong")).to_have_text("도쿄대학")
    assert "/universities/foundations/" not in requests
    page.go_back()
    expect(page).to_have_url(base + TOKYO)
    get(".uni-jumps [data-phase=suisen]").click()
    expect(get("[data-filter=phase]")).to_have_value("suisen")
    expect(get(".admission-row")).to_have_count(11)
    get("[data-filter=phase]").select_option("front")
    get("#query").fill("이과3류")
    expect(get(".admission-row")).to_have_count(1)
    expect(get(".ad-metrics")).to_contain_text("346.09")
    link = page.url
    page.reload()
    expect(get("#query")).to_have_value("이과3류")
    expect(get("[data-filter=phase]")).to_have_value("front")
    expect(get(".admission-row")).to_have_count(1)
    expect(page).to_have_url(link)
    tab("methods").click()
    expect(get(".admission-row")).to_have_count(6)
    get("#query").fill("교토대학")
    expect(get(".admission-row")).to_have_count(0)
    get(".ad-result [data-act=reset]").click()
    expect(get(".admission-row")).to_have_count(6)
    expect(tab("methods")).to_have_attribute("aria-current", "page")
    assert "/api/universities/8302c97c77/entries" in requests
    assert not set(requests) & {"/api/results", "/api/special", "/api/methods"}

    # List selection and browser back should preserve the original search.
    page.goto(base + "universities/")
    get("#query").fill("도쿄대")
    profile = get(".directory-card a.profile[data-open='8302c97c77']")
    expect(profile).to_have_attribute("href", "/" + TOKYO)
    original = page.url
    profile.click()
    expect(page).to_have_url(base + TOKYO)
    expect(tab("overview")).to_have_attribute("aria-current", "page")
    page.go_back()
    expect(get("#query")).to_have_value("도쿄대")
    expect(page).to_have_url(original)
    page.go_forward()
    expect(get(".university h1")).to_have_text("도쿄대학")

    # A transient API failure should remain recoverable without leaving the school.
    page.route(
        "**/api/universities/*/entries", lambda r: r.fulfill(status=503), times=1
    )
    page.goto(base + "universities/204ed8cf51/#panel=past")
    get(".university [data-act=reload-methods]").first.click()
    expect(get(".university h1")).to_have_text("와세다대학")
    expect(get(".admission-row")).to_have_count(20)
    get(".pages [data-page='2']").first.click()
    expect(get(".pages .current")).to_have_text("2")
    page.reload()
    expect(get(".pages .current")).to_have_text("2")

    # Localized direct links, narrow layouts and deeply linked admissions.
    page.set_viewport_size({"width": 320, "height": 740})
    for locale, title in [
        ("ja", "東京大学"),
        ("zh", "東京大学"),
        ("en", "The University of Tokyo"),
    ]:
        page.goto(base + locale + "/" + TOKYO)
        expect(get(".university h1")).to_have_text(title)
        expect(get(".uni-total")).to_be_visible()
        check_width()
        for key, loaded in [
            ("past", ".admission-row"),
            ("methods", ".admission-row"),
            ("major", ".unit-item"),
            ("cuts", ".university article"),
        ]:
            tab(key).click()
            expect(tab(key)).to_have_attribute("aria-current", "page")
            expect(get(loaded).first).to_be_visible()
            check_width()
        expect(page).to_have_url(base + locale + "/" + TOKYO + "admissions/")
        page.reload()
        expect(tab("cuts")).to_have_attribute("aria-current", "page")
        expect(get(".university article").first).to_be_visible()

    # A summary link preserves the same score scope after reloading.
    page.goto(base + TOKYO)
    get('.uni-ranges [data-band="scored"]').click()
    expect(get("[data-filter=band]")).to_have_value("scored")
    page.reload()
    expect(get("[data-filter=band]")).to_have_value("scored")
    check_width()

    # The academic data survives a failed optional feed, with a working retry.
    page.route(
        "**/api/universities/*/entries", lambda r: r.fulfill(status=503), times=1
    )
    page.goto(base + TOKYO + "#panel=major")
    get("#unit-query").fill("이과3류")
    expect(get(".unit-item")).to_contain_text("72.5")
    get(".university [data-act=reload-methods]").click()
    expect(get(".unit-records a")).to_have_count(2)
    expect(get(".uni-tab-count").first).to_contain_text("17")
    expect(get("#unit-query")).to_have_value("이과3류")

    # Different admission track names link to the same academic program.
    page.goto(base + "universities/00a6c909c4/#panel=major&unit=0")
    get('.unit-item.selected .unit-records a[href*="-methods-"]').click()
    expect(get(".record-page h1")).to_have_text("경영사회학")
    expect(get(".admission-row")).to_have_count(16)
    check_width()

    page.goto(base + TOKYO + "#panel=major")
    get("#unit-query").fill("이과3류")
    page.reload()
    expect(get("#unit-query")).to_have_value("이과3류")
    expect(get(".unit-item")).to_have_count(1)
    expect(get(".unit-item")).to_contain_text("72.5")
    get("#unit-query").fill("도쿄대 이과3류")
    expect(get(".unit-match-count b")).to_have_text("1")
    expect(get(".unit-records a")).to_have_count(2)
    get("[data-act=menu]").click()
    page.keyboard.press("Escape")
    expect(get("#menu-panel")).to_be_hidden()
    expect(get(".university h1")).to_be_visible()

    # An unscored method is still a real method, and the toggle is shareable.
    page.goto(base + "universities/746cb0fc5d/#panel=methods")
    expect(get(".admission-row")).to_have_count(1)
    expect(get(".admission-row")).to_contain_text("BF")
    get("[data-metrics]").check()
    page.reload()
    expect(get("[data-metrics]")).to_be_checked()
    expect(get(".admission-row")).to_have_count(0)
    get("[data-metrics]").uncheck()
    expect(get(".admission-row")).to_have_count(1)
    get("[data-filter=band]").select_option("scored")
    expect(get("[data-metrics]")).to_be_checked()
    expect(get(".admission-row")).to_have_count(0)
    get("[data-metrics]").uncheck()
    expect(get("[data-filter=band]")).to_have_value("")
    expect(get(".admission-row")).to_have_count(1)
    page.goto(base + NO_RECORDS)
    expect(get(".uni-total b")).to_contain_text("0")
    for panel in ("past", "methods"):
        tab(panel).click()
        expect(get(".admission-row")).to_have_count(0)
        expect(get(".university .empty")).to_be_visible()
    tab("cuts").click()
    expect(get(".university .uni-note")).to_be_visible()
    page.reload()
    expect(tab("cuts")).to_have_attribute("aria-current", "page")
    expect(get(".university article")).to_have_count(0)
    assert not errors, errors


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROME_BIN"))
        check_pages(browser.new_page(locale="ko-KR"), sys.argv[-1].rstrip("/") + "/")
        browser.close()
    print(
        "University detail, scoped results, back/forward and localized mobile views passed"
    )
