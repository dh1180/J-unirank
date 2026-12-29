"""Exercise VS guest and member voting, public result links, and local-only mode."""

import os
import socket
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
from time import monotonic, sleep
from unittest.mock import patch

import uvicorn
from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def choose_five(page, local=False):
    get = page.locator
    counter = get(".vs-count b")
    expect(counter).to_have_text("0")
    assert get(".vs-mode").is_visible() == local
    if local:
        get("[data-act=menu]").click()
        expect(get("#menu-panel")).to_be_visible()
        page.keyboard.press("ArrowLeft")
        page.keyboard.press("s")
        expect(get("#menu-panel")).to_be_visible()
        expect(counter).to_have_text("0")
        page.keyboard.press("Escape")
    get("[data-vs-kind=national]").click()
    expect(get(".vs-kind")).to_have_text(["국립", "국립"])
    get("[data-vs=info]").first.click()
    expect(get(".vs-reference").first).to_contain_text("평균 편차치")
    expect(get("[data-vs=info]").first).to_have_attribute("aria-expanded", "true")
    get("[data-vs=skip]").click()
    expect(get(".vs-reference").first).to_be_hidden()
    expect(counter).to_have_text("0")
    winners = set()
    for index in range(5):
        expect(get("[data-vs=result]")).to_be_disabled()
        if index == 0:
            page.keyboard.press("ArrowRight")
        elif index == 1:
            get(".vs-pick").first.focus()
            page.keyboard.press("Enter")
        else:
            get(".vs-pick").first.click()
        expect(counter).to_have_text(str(index + 1))
        if index == 1:
            expect(get(".vs-pick").first).to_be_focused()
        winners.add(get(".vs-receipt").get_attribute("data-open"))
    get("[data-vs=result]").click()
    expect(get(".vs-intro p")).to_have_text(f"5회 투표로 뽑은 나의 TOP {len(winners)}")
    assert set(school_ids(page)) == winners
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.reload()
    expect(get(".vs-intro p")).to_contain_text("5회 투표")
    assert set(school_ids(page)) == winners
    get("[data-vs=copy]").click()
    page.wait_for_function("Boolean(window.copied)")
    copied = page.evaluate("window.copied")
    if local:
        assert copied.startswith(f"J-unirank TOP {len(winners)}\n") and "http" not in copied
        assert "result=local" in page.url
    else:
        assert copied == page.url and "result=local" not in copied
    return copied


def school_ids(page):
    return page.locator(".vs-row").evaluate_all("rows => rows.map(r => r.dataset.open)")


def check_ranking(page, url, total):
    get = page.locator
    get("[data-vs=ranking]").click()
    expect(get(".vs-best")).to_have_count(3)
    expect(get(".vs-row")).to_have_count(40)
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    # Filtering should preserve the original position, even in preview mode.
    query = get("#preference-query")
    target = get(".vs-row").nth(20)
    school = target.get_attribute("data-open")
    place = target.locator(".preference-place").inner_text()
    query.fill(page.evaluate("id => map.get(id).ja", school))
    expect(get(".vs-row")).to_have_count(1)
    assert school_ids(page) == [school]
    expect(get(".preference-place")).to_have_text(place)
    expect(get(".podium-grid")).to_be_hidden()
    query.fill("unmatched-0000")
    expect(get(".preference-empty")).to_be_visible()
    query.fill("도쿄대학")
    get("[data-vs-kind=private]").click()
    expect(query).to_have_value("도쿄대학")
    expect(get(".preference-empty")).to_be_visible()
    get("[data-vs-kind=all]").click()
    expect(get(".vs-row")).to_have_count(1)
    query.fill("")
    expect(get(".vs-row")).to_have_count(40)
    expect(get(".podium-grid")).to_be_visible()
    if total is None:
        expect(get(".vs-board h2")).to_contain_text("초기 점수 미리보기")
        expect(get(".vs-notice")).to_contain_text("개인 모드")
        return
    rankings = page.request.get(url + "api/vs/ranking").json()["ranking"]
    assert (
        sum(r["wins"] for r in rankings) == sum(r["losses"] for r in rankings) == total
    )
    assert school_ids(page) == [r["id"] for r in rankings[:40]]
    get("[data-vs=more]").click()
    expect(get(".vs-row")).to_have_count(80)
    get(".vs-row").first.click()
    get(".university h1").wait_for()
    page.keyboard.press("Escape")


def online(page, url):
    get = page.locator
    page.goto(url + "#tab=vs")
    guest = choose_five(page)
    check_ranking(page, url, 5)
    page.goto(url + "#tab=register")
    get(".acct-card [name=username]").fill("vote-member")
    get(".acct-card [name=password]").fill("example-password")
    get("[name=passwordConfirm]").fill("example-password")
    get(".acct-consent input").check()
    get(".acct-card button[type=submit]").click()
    get(".acct-settings").wait_for()
    get("nav [data-nav=vs]").first.click()
    member = choose_five(page)
    assert guest != member
    member_ranks = school_ids(page)
    check_ranking(page, url, 10)
    get(".acct-home").click()
    get(".acct-overview [data-nav=history]").click()
    expect(get("[data-user-action=result]")).to_have_count(1)
    expect(get("#acct-load div.acct-record")).to_have_count(6)
    expect(get("#acct-votes .acct-totals b")).to_have_text(["6", "5", "1"])
    expect(get("#acct-votes .acct-skip")).to_have_text("건너뜀")
    get("[data-user-action=result]").click()
    get(".vs-row").first.wait_for()
    assert page.url == member and school_ids(page) == member_ranks

    # History offsets begin at zero. Page two must survive reload and locale changes.
    headers = {"X-J-Unirank": "1"}
    for _ in range(15):
        pair = page.request.get(url + "api/vs/next", headers=headers).json()
        skipped = page.request.post(
            url + "api/vs/vote",
            headers=headers,
            data={"challenge": pair["challenge"], "selected": None},
        )
        assert skipped.json() == {"voteCount": 5}
    page.goto(url + "mypage/history/")
    expect(get("#acct-load div.acct-record")).to_have_count(20)
    get('[data-user-action=history-page][data-offset="1"]').click()
    expect(get(".acct-history-pages b")).to_have_text("2")
    page.reload()
    expect(get("#acct-load div.acct-record")).to_have_count(1)
    get(".footer-language").select_option("ja")
    expect(get(".acct-history-pages b")).to_have_text("2")
    expect(get("#acct-load div.acct-record")).to_have_count(1)
    get(".footer-language").select_option("ko")
    get('[data-user-action=history-page][data-offset="0"]').click()
    expect(get(".acct-history-pages b")).to_have_text("1")

    # A different visitor can view both snapshots without inheriting a session.
    page.context.clear_cookies()
    for link in (guest, member):
        page.goto(link)
        page.reload()
        expect(get(".vs-intro p")).to_contain_text("5회 투표")
        get(".acct-login").wait_for()
        if link == member:
            assert school_ids(page) == member_ranks


def local_only(page, url, snapshot):
    page.set_viewport_size({"width": 360, "height": 880})
    posts = []

    def unavailable(route):
        if route.request.method != "GET":
            posts.append(route.request.url)
        route.fulfill(status=503, json={"detail": "storage_unavailable"})

    page.route("**/api/vs/**", unavailable)
    page.goto(url + "#tab=vs")
    choose_five(page, local=True)
    check_ranking(page, url, None)
    assert not posts
    page.unroute("**/api/vs/**")
    page.context.set_offline(True)
    page.goto(snapshot.as_uri() + "#tab=vs")
    choose_five(page, local=True)
    check_ranking(page, url, None)


def run():
    sys.path.insert(0, str(ROOT))
    with (
        TemporaryDirectory() as tmp,
        patch.dict(os.environ, DB_PATH=tmp),
        socket.socket() as sock,
    ):
        os.environ.pop("JU_DB_PATH", None)
        os.environ.pop("RAILWAY_ENVIRONMENT_ID", None)
        snapshot = Path(tmp) / "offline.html"
        subprocess.run(
            [sys.executable, str(ROOT / "export.py"), str(snapshot)], check=True
        )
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
                page.add_init_script("""Object.defineProperty(navigator, 'clipboard', {
                    value: { writeText: async text => { window.copied = text; } }
                })""")
                errors = []
                page.on("pageerror", lambda err: errors.append(str(err)))
                online(page, url)
                local_only(page, url, snapshot)
                browser.close()
                assert not errors, errors
                print(
                    "VS guest, member, ranking, shared link and offline smoke tests passed"
                )
        finally:
            server.should_exit = True
            thread.join(timeout=10)


if __name__ == "__main__":
    run()
