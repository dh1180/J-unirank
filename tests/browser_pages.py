"""Cross-page links, shared state and portrait navigation on the running app."""

import os
import sys
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright


def check_quick_links(page, base):
    card = page.get_by_role("navigation", name="빠른 입결 탐색")
    links = card.get_by_role("link")
    page.set_viewport_size({"width": 1279, "height": 900})
    expect(card).to_be_hidden()
    page.set_viewport_size({"width": 1280, "height": 900})
    expect(card).to_be_visible()
    expect(links).to_have_count(7)
    assert card.bounding_box()["width"] == 300
    page.evaluate("scrollTo(0, 500)")
    expect(card).not_to_be_in_viewport()
    page.evaluate("scrollTo(0, 0)")
    links.first.click()
    expect(page).to_have_url(base + "admissions/ranking/")
    page.set_viewport_size({"width": 1359, "height": 900})
    expect(card).to_be_hidden()
    page.set_viewport_size({"width": 1360, "height": 900})
    expect(card).to_be_visible()
    for i, (owner, label) in enumerate(
        [("国立", "국립"), ("公立", "공립"), ("私立", "사립")], start=1
    ):
        page.locator("#query").fill("東京大学")
        target = links.nth(i).evaluate("a => a.href")
        links.nth(i).click()
        expect(page).to_have_url(target)
        assert parse_qs(urlsplit(target).query) == {"type": [owner]}
        expect(page.locator("#query")).to_have_value("")
        expect(page.locator(".types .active")).to_have_text(label)
        expect(page.locator(".rank-area .tag")).to_have_text([label] * 20)
    page.reload()
    expect(page.locator(".types .active")).to_have_text("사립")
    page.go_back()
    expect(page.locator(".types .active")).to_have_text("공립")
    links.first.press("Enter")
    expect(page.locator(".types .active")).to_have_text("전체")
    for i, path in enumerate(["admissions/compare/", "ranking/", "vs/"], start=4):
        links.nth(i).click()
        expect(page).to_have_url(base + path)
    expect(page.locator(".vs-pick")).to_have_count(2)
    page.goto(base)
    page.locator(".admission-row").first.wait_for()


def check(page, base):
    get = page.locator
    errors = []
    page.on("pageerror", lambda err: errors.append(str(err)))
    page.set_default_timeout(12000)
    page.goto(base)
    get(".admission-row").first.wait_for()
    expect(get(".hero + .home-tools")).to_have_count(1)
    expect(
        get('.campus-notice, [data-nav="assemblies"], a[href*="/assemblies/"]')
    ).to_have_count(0)
    check_quick_links(page, base)
    get("header [data-nav=directory]:visible").first.click()
    get("#query").fill("東京大学")
    get(".directory-card .profile[data-open='8302c97c77']").click()
    expect(page).to_have_url(base + "universities/8302c97c77/")
    get(".university a[href*='foundations']").first.click()
    expect(get(".operator-row a.school").first).to_contain_text("도쿄대학")
    page.reload()
    expect(get("#query")).to_have_value("国立大学法人東京大学")
    get("#query").fill("")
    get('[data-category="multi"]').click()
    get(".operators section").first.wait_for()
    assert all(
        n > 1
        for n in get(".operators section").evaluate_all(
            "groups => groups.map(g => g.querySelectorAll('.operator-row').length)"
        )
    )
    page.goto(base + "universities/?view=compare&ids=89f1b5f4f8,8302c97c77")
    expect(get(".comp h2")).to_have_text(["교토대학", "도쿄대학"])
    assert page.evaluate("comp.size") == 0
    get(".comp button[data-comp]").first.click()
    assert parse_qs(urlsplit(page.url).query)["ids"] == ["8302c97c77"]
    page.reload()
    expect(get(".comp h2")).to_have_text("도쿄대학")
    get("[data-act=clear-comp]").click()
    expect(get(".comp")).to_have_count(0)
    page.set_viewport_size({"width": 320, "height": 820})
    get(".mobile-tabs [data-nav=rank]").click()
    expect(page).to_have_url(base + "admissions/ranking/")
    get(".rank-more-menu summary").click()
    get(".rank-more-menu [data-indicator=units]").click()
    expect(page).to_have_url(base + "universities/indicators/units/")
    expect(get(".rank-sheet tr.line")).to_have_count(20)
    get("[data-act=menu]").click()
    expect(get("#menu-panel a")).to_have_count(6)
    get("#menu-panel [data-nav=directory]").click()
    expect(get("#menu-panel")).to_be_hidden()
    get(".directory-foundations").click()
    expect(page).to_have_url(base + "universities/foundations/")
    page.go_back()
    expect(get(".directory-heading")).to_be_visible()
    page.go_back()
    expect(get(".rank-more-menu summary")).to_contain_text("모집단위")
    for indicator, count, query, result in [
        ("employment-rate", "179", "도쿄대학", "35.32%"),
        ("graduate-rate", "179", "도쿄대학", "51.32%"),
        ("students-per-faculty", "180", "도쿄대학", "7.66"),
        ("average-tuition", "98", "横浜市立大学", "¥557,400–573,000"),
    ]:
        get(".rank-more-menu summary").click()
        get(f".rank-more-menu [data-indicator='{indicator}']").click()
        expect(get(".resultbar strong")).to_have_text(count)
        get("#query").fill(query)
        expect(get(".rank-value strong").first).to_have_text(result)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    get(".rank-sheet .rank-school").first.click()
    get(".university button[data-indicator=average-tuition]").click()
    expect(get(".resultbar strong")).to_have_text("98")
    for target in (
        "mypage/compare/",
        "terms/",
        "privacy/",
        "admin/",
        "login/",
        "register/",
        "ja/",
        "en/universities/foundations/",
        "zh/universities/indicators/units/",
    ):
        assert page.goto(base + target).status == 200
        get(".site-head").wait_for()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), (
            target
        )
        assert not errors, errors


if __name__ == "__main__":
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=os.getenv("CHROME_BIN"))
        check(
            browser.new_page(locale="ko-KR"),
            sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8000/",
        )
        browser.close()
    print(
        "Homepage, operators, shared comparison, mobile menu and localized links passed"
    )
