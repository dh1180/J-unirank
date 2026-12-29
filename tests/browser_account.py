"""Run account and localized navigation smoke tests on an isolated local server."""

import os
import socket
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
from time import monotonic, sleep
from unittest.mock import patch

import uvicorn
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def account_flow(page, url):
    get = page.locator
    page.goto(url)
    get("[data-mode=major]").click()
    get(".majorline [data-bookmark]").first.click()
    get(".majorline [data-fav]").first.click()
    get(".acct-home").click()
    schools = get("#acct-schools .acct-school")
    majors = get("#acct-majors .acct-school")
    assert schools.count() == majors.count() == 1
    get(".acct-intro [data-nav=login]").click()
    get(".acct-alt [data-nav=register]").click()

    def credentials():
        get(".acct-card [name=username]").fill("학생テスト")
        get(".acct-card [name=password]").fill("example-password")

    credentials()
    get("[name=passwordConfirm]").fill("example-password")
    get(".acct-consent input").check()
    get(".acct-card button[type=submit]").click()
    get(".acct-settings").wait_for()
    # Guest favorites should be copied only when explicitly requested.
    assert schools.count() == majors.count() == 0
    get("[data-user-action=merge]").click()
    schools.wait_for()
    assert page.evaluate("account.pending")
    page.route(
        "**/api/account/state",
        lambda route: route.fulfill(status=503, json={"detail": "storage_unavailable"}),
        times=1,
    )
    get(".acct-check").click()
    get("#acct-sync-error").wait_for()
    get("[data-user-action=retry]").click()
    get("#acct-sync-error").wait_for(state="hidden")
    assert page.evaluate("account.pending")
    get("#acct-majors .acct-section button").click()
    get(".majorline [data-bookmark]").first.wait_for()
    get(".acct-home").click()
    majors.click()
    get(".university h1").wait_for()
    get("[data-act=close]").click()

    get(".acct-overview [data-nav=score]").click()
    jp = get("#score-form [name=jp]")
    jp.fill("352")
    assert not page.evaluate("Object.keys(account.scores).length")
    get("[data-user-action=scores]").click()
    assert page.evaluate("account.pending")
    page.reload()
    assert jp.input_value() == "352"
    get(".acct-home").click()
    get(".acct-overview [data-nav=history]").click()
    get("#acct-load .acct-panel").first.wait_for()
    assert get(".acct-school").count() == 1
    get(".acct-space [data-nav=mypage]").click()
    get("#acct-search").fill("no_matches_expected")
    assert majors.count() == 0
    get("#acct-search").fill("")
    get("#acct-schools [data-user-action=remove]").click()
    get("#acct-schools [data-fav]").click()
    get("[data-user-action=merge]").wait_for()

    get(".acct-settings > summary").click()
    nickname = "학생 <script>example</script>"
    get("input[name=nickname]").fill(nickname)
    get("[data-account-form=nickname] [type=submit]").click()
    get(".acct-hero h1").filter(has_text=nickname).wait_for()
    assert get(".acct-hero h1 script").count() == 0
    for width in (320, 390, 768, 1440):
        page.set_viewport_size({"width": width, "height": 920})
        for tab in ("mypage", "history", "score", "privacy", "terms"):
            page.evaluate("tab => go(tab)", tab)
            assert page.evaluate(
                "document.documentElement.scrollWidth <= innerWidth"
            ), (tab, width)

    page.evaluate("go('mypage')")
    page.set_viewport_size({"width": 320, "height": 900})
    get(".acct-settings > summary").click()
    get(".acct-password summary").click()
    password = get("[data-account-form=password]")
    password.locator("[name=currentPassword]").fill("example-password")
    password.locator("[name=password]").fill("updated-password")
    password.locator("[name=passwordConfirm]").fill("mismatch-password")
    password.locator("[type=submit]").click()
    password.locator("[role=alert]").wait_for()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    password.locator("[name=passwordConfirm]").fill("updated-password")
    password.locator("[type=submit]").click()
    password.wait_for(state="hidden")
    assert not password.locator("[name=currentPassword]").input_value()
    page.set_viewport_size({"width": 1440, "height": 920})
    get("[data-user-action=logout]").click()
    get(".acct-login").wait_for()
    assert not page.evaluate("plan.profile")
    get(".acct-home").click()
    assert schools.count() == majors.count() == 1
    get(".acct-login").click()
    credentials()
    get(".acct-card [name=password]").fill("updated-password")
    get(".acct-card [type=submit]").click()
    get(".acct-settings").wait_for()
    assert schools.count() == 0 and majors.count() == 1
    assert page.evaluate("plan.profile.jp") == 352
    get(".acct-settings > summary").click()
    get(".acct-settings summary.acct-delete").click()
    get("[data-account-form=delete] input[name=password]").fill("updated-password")
    get(".acct-settings [name=confirm]").check()
    get("[data-account-form=delete] [type=submit]").click()
    get(".acct-login").wait_for()

    # Railway without a persistent volume must still offer the guest catalog.
    page.route(
        "**/api/account",
        lambda route: route.fulfill(status=503, json={"detail": "storage_unavailable"}),
    )
    page.goto(url + "#tab=register")
    page.reload()
    get(".acct-card [role=status]").wait_for()
    assert not get(".acct-card form").count()
    get(".acct-browse").click()
    get(".directory-card").first.wait_for()
    page.unroute("**/api/account")


def localized_navigation(page, url):
    get = page.locator
    school = "8302c97c77"
    page.goto(f"{url}en/universities/{school}/")
    get(".university h1").wait_for()
    assert page.evaluate("[s.id, lang, s.panel, s.tab]") == [
        school,
        "en",
        "overview",
        "directory",
    ]
    get("[data-act=close]").click()
    get("nav [data-nav=rank]").first.click()
    page.reload()
    get("nav [data-nav=rank]").first.wait_for()
    assert page.evaluate("[s.tab, s.id]") == ["rank", ""]
    page.go_back()
    assert page.evaluate("s.tab") == "directory"
    page.goto(f"{url}zh/universities/{school}/admissions/")
    get(".university h1").wait_for()
    assert page.evaluate("[s.id, lang, s.panel]") == [school, "zh", "cuts"]
    for locale in ("ja", "en", "zh"):
        page.goto(url + locale + "/")
        get("button.acct-login").click()
        assert page.evaluate("[lang, s.tab]") == [locale, "login"]
        page.go_back()
        assert page.evaluate("[lang, s.tab]") == [locale, "major"]


def run():
    sys.path.insert(0, str(ROOT))
    with (
        TemporaryDirectory() as tmp,
        patch.dict(os.environ, DB_PATH=tmp),
        socket.socket() as sock,
    ):
        os.environ.pop("JU_DB_PATH", None)
        os.environ.pop("RAILWAY_ENVIRONMENT_ID", None)
        sock.bind(("127.0.0.1", 0))
        url = f"http://127.0.0.1:{sock.getsockname()[1]}/"
        server = uvicorn.Server(uvicorn.Config("app:app", log_level="warning"))
        thread = Thread(target=server.run, kwargs={"sockets": [sock]}, daemon=True)
        thread.start()
        try:
            deadline = monotonic() + 30
            while not server.started and thread.is_alive() and monotonic() < deadline:
                sleep(0.05)
            assert server.started, "Temporary web server did not start"
            with sync_playwright() as driver:
                browser = driver.chromium.launch(
                    executable_path=os.getenv("CHROME_BIN")
                )
                page = browser.new_page(
                    locale="ko-KR", viewport={"width": 1440, "height": 950}
                )
                page.set_default_timeout(6000)
                page.route("https://**/*", lambda route: route.abort())
                errors = []
                page.on("pageerror", lambda err: errors.append(str(err)))
                account_flow(page, url)
                localized_navigation(page, url)
                browser.close()
                assert not errors, errors
                print("Account and localized route smoke tests passed")
        finally:
            server.should_exit = True
            thread.join(timeout=10)


if __name__ == "__main__":
    run()
