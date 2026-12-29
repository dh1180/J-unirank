"""A shared comparison is read-only until edited. Test offline-safe guest storage too."""

import os
import sys
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright


def check(page, base):
    errors = []
    page.on("pageerror", lambda err: errors.append(str(err)))
    page.set_default_timeout(6500)
    get = page.locator
    page.goto(base)
    get(".admission-row").first.wait_for()
    page.evaluate("""() => {
        localStorage.setItem('junirank.fav', '{}')
        localStorage.setItem('junirank.comp', 'false')
    }""")
    page.goto(base + "universities/?view=compare")
    box = get("#compare-search")
    box.fill("도쿄대")
    expect(get("#compare-options button")).to_have_count(1)
    box.press("Enter")
    expect(get(".comp h2")).to_have_text("도쿄대학")
    box.fill("도쿄대")
    expect(get("#compare-options button")).to_have_count(0)
    box.press("Escape")
    expect(box).to_have_value("")
    page.goto(
        base
        + "universities/?view=compare&ids=89f1b5f4f8,89f1b5f4f8,89f1b5f4f8,8302c97c77,unknown#q=personal"
    )
    expect(get(".comp h2")).to_have_text(["교토대학", "도쿄대학"])
    assert page.evaluate("[...comp]") == ["8302c97c77"]
    page.evaluate("""() => Object.defineProperty(navigator, "clipboard", {
        value: { writeText: async t => { window.copied = t } }
    })""")
    get("[data-act=copy-compare]").click()
    link = urlsplit(page.evaluate("window.copied"))
    assert not link.fragment
    assert parse_qs(link.query) == {
        "view": ["compare"],
        "ids": ["89f1b5f4f8,8302c97c77"],
    }
    box.fill("大阪大学")
    box.press("ArrowDown")
    expect(get("#compare-options button").first).to_be_focused()
    page.keyboard.press("Enter")
    expect(get(".comp h2")).to_have_text(["교토대학", "도쿄대학", "오사카대학"])
    expect(box).to_have_count(0)
    page.reload()
    expect(get(".comp")).to_have_count(3)
    expect(get(".compare-overview thead th")).to_have_count(4)
    expect(
        get(".compare-overview tbody:last-of-type tr").nth(1).locator("td").nth(1)
    ).to_have_text("69.167")
    subject = get("#compare-subject")
    subject.fill("교토대 건축")
    expect(get("#compare-programs td").first).to_contain_text("67.5")
    subject.fill("건축")
    expect(get("#compare-programs td").first).to_contain_text("67.5")
    expect(get("#compare-programs td").nth(1)).to_have_text("일치 없음")
    get("#compare-programs .compare-program").first.click()
    expect(get(".unit-item.selected")).to_contain_text("건축")
    page.go_back()
    expect(subject).to_have_value("건축")
    for lang in ("ko", "en", "zh", "ja"):
        get(".language").select_option(lang)
        expect(get(".comp")).to_have_count(3)
        for width in (320, 390, 768, 1024, 1440):
            page.set_viewport_size({"width": width, "height": 880})
            expect(subject).to_be_visible()
            assert page.evaluate(
                "document.documentElement.scrollWidth <= innerWidth"
            ), (lang, width)
    get(".language").select_option("ko")
    get(".compare-overview [data-admission-panel=major]").nth(1).click()
    expect(get(".university h1")).to_contain_text("도쿄대학")
    assert "panel=major" in page.url
    get(".uni-actions [data-comp]").click()
    page.go_back()
    expect(get(".comp h2")).to_have_text(["교토대학", "오사카대학"])
    assert "8302c97c77" not in page.url
    get("[data-act=clear-comp]").click()
    expect(get(".comp")).to_have_count(0)
    get(".ju-school-tabs [data-nav=directory]").click()
    get("#query").fill("교토대 건축")
    get(".school-matches [data-unit]").first.click()
    assert "panel=major" in page.url and "unit=" in page.url
    page.go_back()
    expect(get("#query")).to_have_value("교토대 건축")
    get(".ju-school-footer [data-admission-panel=major]").first.click()
    assert "panel=major" in page.url
    page.goto(base + "admissions/ranking/")
    expect(get(".rank-only b")).to_have_text("698 / 774")
    get("[data-ranked]").check()
    expect(get(".resultbar strong")).to_have_text("698")
    page.reload()
    expect(get("[data-ranked]")).to_be_checked()
    get(".resultbar [data-act=reset]").click()
    expect(get(".resultbar strong")).to_have_text("774")
    get(".pages button").last.click()
    expect(get(".pages [aria-current=page]")).to_have_text("2")
    get(".ranking-tabs [data-nav=groups]").click()
    get("#query").fill("건축")
    expect(get(".rank-note").first).to_contain_text("건축")
    page.goto(base + "admissions/ranking/")
    get("#query").fill("간호")
    summary = get(".unit-link b").inner_text()
    get(".unit-link").click()
    expect(get(".resultbar strong")).to_have_text(summary.rstrip("건"))
    page.goto(base + "admissions/university/8302c97c77/?group=march")
    expect(get(".admission-row").first).to_contain_text("문과1류")
    assert not errors, errors


if __name__ == "__main__":
    with sync_playwright() as pl:
        browser = pl.chromium.launch(executable_path=os.getenv("CHROME_BIN"))
        check(
            browser.new_page(locale="ko-KR", viewport={"width": 320, "height": 870}),
            sys.argv[1],
        )
        browser.close()
    print(
        "Shared comparison, private URL, keyboard, programs, 4 languages and 5 widths passed"
    )
