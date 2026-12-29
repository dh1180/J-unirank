"""Check direct entry, content and page width across the localized navigation."""

import os
import sys

from playwright.sync_api import sync_playwright

ROUTES = (
    "",
    "?view=methods",
    "?view=programs",
    "universities/",
    "universities/?view=favorites",
    "universities/?view=compare&ids=89f1b5f4f8,8302c97c77,4dcbb9fbd0",
    "universities/foundations/",
    "universities/groups/",
    "admissions/ranking/",
    "universities/indicators/average-tuition/",
    "universities/indicators/capacity/",
    "admissions/",
    "admissions/compare/",
    "admissions/university/89f1b5f4f8/",
    "admissions/unit/89f1b5f4f8-results-9/",
    "universities/8302c97c77/",
    "universities/8302c97c77/admissions/",
    "universities/8302c97c77/#panel=major",
    "ranking/",
    "vs/",
    "ai/",
    "mypage/",
    "login/",
    "register/",
    "terms/",
    "privacy/",
    "mypage/compare/",
    "mypage/history/",
    "admin/",
)
WIDTHS = (320, 390, 760, 761, 768, 1024, 1280, 1440, 1920)


def check(browser, base):
    tested = 0
    errors = []
    for locale in ("ko", "en", "ja", "zh"):
        # Isolate storage and release the decoded catalog between locales.
        page = browser.new_page(locale="ko-KR")
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        page.on(
            "response",
            lambda r: errors.append((r.status, r.url)) if r.status >= 400 else None,
        )
        page.set_default_timeout(12000)
        for route in ROUTES:
            path = ("" if locale == "ko" else locale + "/") + route
            page.set_viewport_size({"width": WIDTHS[0], "height": 900})
            response = page.goto(base + path)
            assert response and response.status == 200, path
            page.locator(".site-head").wait_for()
            page.wait_for_function("""() => document.querySelector('#results')?.innerText.trim()
              && !document.querySelector('#results .loading')""")
            page.evaluate("document.fonts.ready")
            assert page.locator("html").get_attribute("lang") == locale, path
            # All ordinary internal links should use the same SPA navigation
            # as the top bar, preserving the header and back/forward state.
            plain = page.evaluate("""() => [...document.querySelectorAll("a[href]")]
                .filter(a => a.origin === location.origin && !a.target
                    && !a.pathname.startsWith("/api/")
                    && !a.matches("[data-nav],[data-open],[data-panel],[data-record],[data-indicator],[data-shortcut]"))
                .map(a => a.pathname)""")
            assert not plain, (path, "unexpected full document navigation", plain)
            for width in WIDTHS:
                page.set_viewport_size({"width": width, "height": 900})
                assert page.evaluate(
                    "document.documentElement.scrollWidth <= innerWidth"
                ), (path, width)
                assert page.evaluate(
                    r"""!/(?:undefined|NaN|\[object Object\])/.test(document.body.innerText)"""
                ), path
                assert page.evaluate("""() => {
                  const tabs = document.querySelector('.ju-school-tabs');
                  return !tabs || tabs.scrollWidth <= tabs.clientWidth + 1;
                }"""), (path, width, "school tabs")
                assert page.evaluate("""() => {
                  const nav = document.querySelector('.site-head .primary');
                  const logo = document.querySelector('.topbar .brand').getBoundingClientRect();
                  const tools = document.querySelector('.topbar .tools').getBoundingClientRect();
                  return nav.scrollWidth <= nav.clientWidth + 1 && logo.right <= tools.left;
                }"""), (path, width, "header overlap or clipped navigation")
                assert not errors, (path, errors)
                tested += 1
        page.close()
        print("PASS:", locale, tested, "cumulative responsive views", flush=True)


if __name__ == "__main__":
    with sync_playwright() as pl:
        browser = pl.chromium.launch(executable_path=os.getenv("CHROME_BIN"))
        check(browser, sys.argv[1])
        browser.close()
