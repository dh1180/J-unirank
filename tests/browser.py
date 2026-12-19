"""End-to-end smoke test for a running server or the standalone HTML snapshot."""

import os
import sys

from playwright.sync_api import sync_playwright

target = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8000/"
with sync_playwright() as ctx:
    b = ctx.chromium.launch(executable_path=os.getenv("CHROME_BIN"))
    p = b.new_page(locale="ko-KR", viewport={"width": 1440, "height": 950})
    p.set_default_timeout(6000)
    errors = []
    p.on("pageerror", lambda err: errors.append(str(err)))
    p.route("https://**/*", lambda r: r.abort())
    p.goto(target, wait_until="domcontentloaded")
    get = p.locator
    get(".school").first.wait_for()
    assert get(".rank").count() == 20
    assert get(".rank").all_inner_texts()[:3] == ["1", "1", "3"]
    p.wait_for_function('document.querySelector(".school img")?.naturalWidth>0')
    mark = get(".school .mark img").first
    assert mark.evaluate("e => getComputedStyle(e).objectFit") == "contain"
    first = mark.get_attribute("src")
    assert first.startswith(("api/logos/", "data:image/webp;base64,"))
    get(".school").first.click()
    assert get("#modal .main-mark img").get_attribute("src") == first
    assert get("#modal .credit a").first.is_visible()
    p.keyboard.press("Escape")
    # Simulate a missing logo. A school label should remain in its place.
    mark.evaluate("e => e.dispatchEvent(new Event('error'))")
    assert get(".school .mark").first.inner_text() == "東京"
    for lang in ["ko", "ja"]:
        assert get("html").get_attribute("lang") == lang
        for tab in ["rank", "eju", "compare", "saved"]:
            get("nav [data-nav=" + tab + "]").click()
            for width in (320, 375, 430, 768, 940, 1280):
                p.set_viewport_size({"width": width, "height": 906})
                assert p.evaluate("document.documentElement.scrollWidth<=innerWidth"), (
                    lang,
                    tab,
                    width,
                )
        get(".language").click()
    get("nav [data-nav=rank]").click()
    get('button[data-page="2"]').first.click()
    assert get("button.current").inner_text() == "2"
    p.fill("#query", "게이오대")
    assert get(".school").count() == 1
    get(".school").first.click()
    assert "72.5" in get("#modal").inner_text()
    get("#modal .heart").click()
    p.keyboard.press("Escape")
    p.reload()
    get("nav [data-nav=saved]").click()
    assert "慶應義塾大学" in get(".school").inner_text()
    get("nav [data-nav=rank]").click()
    get("[data-type=国立]").click()
    p.select_option("[data-filter=pref]", "東京都")
    p.fill("#query", "도쿄대학")
    assert "東京大学" in get(".school").first.inner_text()
    get("[data-act=reset]").click()
    for i in range(4):
        get(".line .add").nth(i).click()
    get("nav [data-nav=compare]").click()
    assert get(".comp").count() == 3
    assert get(".comp .mark img").count() == 3
    get(".comp [data-comp]").first.click()
    assert get(".comp").count() == 2
    get("nav [data-nav=eju]").click()
    p.fill("#query", "히토츠바시 경제")
    p.select_option("[data-filter=kind]", "admitted_min")
    p.select_option("[data-filter=year]", "2026")
    assert get(".cutline .mark img").first.is_visible()
    assert "711" in get(".cutline article").first.inner_text()
    get(".school").first.click()
    get("[data-kind=eligibility]").click()
    assert "680" in get("#modal article").first.inner_text()
    p.keyboard.press("Escape")
    get(".language").click()
    assert "最低点" in get("article").first.inner_text()
    get("nav [data-nav=eju]").click()
    p.select_option("[data-filter=year]", "survey-2025")
    assert "2025年調査" in get("article").first.inner_text()
    p.select_option("[data-filter=kind]", "guideline")
    assert "目安点" in get("article").first.inner_text()
    get("nav [data-nav=eju]").click()
    p.fill("#query", "立命館")
    p.select_option("[data-filter=kind]", "admitted_min")
    selected = get(".cutline h4").nth(3).inner_text()
    get(".school").nth(3).click()
    assert get("#modal h4").first.inner_text() == selected
    p.reload()
    assert get("#modal h4").first.inner_text() == selected
    p.set_viewport_size({"width": 320, "height": 640})
    assert get("#modal").evaluate("(el) => el.scrollWidth <= el.clientWidth")
    p.keyboard.press("Escape")
    p.fill("#query", "xxx-no-match-xxx")
    assert get(".empty").is_visible()
    assert not errors, errors
    print(
        "PASS: Korean/Japanese, 6 widths, logos, pagination, filters, favorites, compare, admission detail"
    )
    b.close()
