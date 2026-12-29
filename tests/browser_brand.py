"""Regression for disappearing header artwork on SPA navigation and history changes."""

import os
import sys
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright

# Check identity on mutations as well as at paint time. A warm image cache
# can hide a detached/recreated logo from even a pixel-perfect screenshot.
WATCH = """async () => {
  const head = document.querySelector('.site-head');
  const link = head.querySelector('.brand');
  const images = [...link.querySelectorAll('img')];
  await Promise.all([...images.map(img => img.decode()), document.fonts.ready]);
  const nodes = [head, link, ...images];
  const rect = node => {
    const {x, y, width, height} = node.getBoundingClientRect();
    return [x,y,width,height].join('/');
  };
  const before = images.map(rect);
  const status = window.brandCheck = {frames: 0, failures: []};
  new MutationObserver(changes => {
    if (changes.some(change => [...change.removedNodes].some(
        root => nodes.some(n => root.contains(n)))))
      status.failures.push('detached');
  }).observe(document.body, {childList:true, subtree:true});
  for (const img of images) {
    img.addEventListener('load', () => status.failures.push('reloaded'));
    img.addEventListener('error', () => status.failures.push('broken'));
  }
  function sample() {
    status.frames++;
    if (!head.isConnected || images.length !== 2 || images.some((img, i) =>
        !img.isConnected || !img.complete || !img.naturalWidth ||
        !img.checkVisibility({opacityProperty:true,visibilityProperty:true}) ||
        rect(img) !== before[i])) {
      status.failures.push('invisible, moved or replaced');
      return;
    }
    requestAnimationFrame(sample);
  }
  sample();
}"""


def check(browser, base, width):
    initial_lang = "ja" if width == 390 else "ko"
    page = browser.new_page(
        locale=initial_lang, viewport={"width": width, "height": 880}
    )
    page.set_default_timeout(12000)
    errors = []
    page.on("pageerror", lambda err: errors.append(str(err)))
    page.route("https://**/*", lambda r: r.abort())
    get = page.locator
    page.goto(base)
    get(".admission-row").first.wait_for()
    page.evaluate(WATCH)
    logo = get(".site-head .brand")
    initial = logo.bounding_box()
    before = page.screenshot(clip=initial)
    # The root URL can represent a saved locale. Changing language on a
    # different screen must not rewrite the earlier history entry.
    get(".topbar .acct-login").click()
    get(".language").select_option("en")
    page.go_back()
    expect(get(".language")).to_have_value(initial_lang)
    expect(get(".route-major")).to_be_visible()
    page.go_forward()
    expect(get(".language")).to_have_value("en")
    get(".language").select_option("ko")
    mobile = width < 761
    nav = ".mobile-tabs" if mobile else ".primary"
    for tab in ("score", "directory", "rank", "vs", "ai", "major", "directory"):
        panel = nav
        if mobile and tab == "ai":
            get("[data-act=menu]").click()
            panel = "#menu-panel"
        get(f"{panel} [data-nav={tab}]").click()
        expect(get(f".route-{tab}")).to_be_visible()
        expect(get("#menu-panel")).to_be_hidden()
        expect(get(f".primary [data-nav={tab}]")).to_have_attribute(
            "aria-current", "page"
        )
        assert page.screenshot(clip=initial) == before, (width, tab)

    get("#query").fill("東京大学")
    get(".directory-card .profile[data-open='8302c97c77']").click()
    get(".uni-affiliations a[href*='foundations']").first.click()
    expect(get("#query")).to_have_value("国立大学法人東京大学")
    page.go_back()
    expect(get(".uni-head")).to_be_visible()
    page.go_forward()
    expect(get(".route-foundations")).to_be_visible()
    for lang in ("ja", "en", "zh", "ko"):
        get(".language").select_option(lang)
        expect(get("html")).to_have_attribute("lang", lang)
        href = urlsplit(logo.get_attribute("href"))
        if base.startswith("file:"):
            assert parse_qs(href.fragment)["lang"] == [lang]
        else:
            assert href.path == ("/" if lang == "ko" else f"/{lang}/")
        logo.click()
        expect(get(".route-major")).to_be_visible()
        expect(get(".site-head")).to_have_count(1)
        expect(get(".site-footer")).to_have_count(1)
    if mobile:
        toggle = get("[data-act=menu]")
        toggle.click()
        get("#menu-panel a").first.focus()
        page.keyboard.press("Escape")
        expect(toggle).to_be_focused()
        expect(toggle).to_have_attribute("aria-expanded", "false")
    assert page.screenshot(clip=initial) == before
    stats = page.evaluate("window.brandCheck")
    assert stats and stats["frames"] and not stats["failures"], (width, stats)
    assert not errors, errors
    print("PASS: stable header", width, stats, flush=True)
    page.close()


if __name__ == "__main__":
    with sync_playwright() as ctx:
        chromium = ctx.chromium.launch(executable_path=os.getenv("CHROME_BIN"))
        for size in (1440, 390):
            check(chromium, sys.argv[1], size)
        chromium.close()
