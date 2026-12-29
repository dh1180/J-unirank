"""Regression checks for local admissions search, advisor and EJU comparisons."""

import os
import sys

from playwright.sync_api import expect, sync_playwright


def verify_advisor(page, base):
    get = page.locator
    page.goto(base + "ai/")
    ask = get("#ai-question")
    ask.wait_for()
    # Hold a dataset response while the user starts composing their next question.
    pending = []
    page.route("**/api/results", lambda route: pending.append(route), times=1)
    ask.fill("도쿄대 이과3류 최저점")
    with page.expect_request("**/api/results"):
        ask.press("Enter")
    ask.fill("그럼 경쟁률은?")
    ask.press("Enter")
    expect(get(".turn").last).to_contain_text("불러오는 중")
    ask.fill("그럼 편차치는?")
    pending[0].continue_()
    source = get(".turn").first.locator(".advice-source")
    expect(source).to_have_count(1)
    expect(source).to_contain_text("346.09 / 550")
    expect(get(".turn").last.locator(".advice-source")).to_have_count(1)
    expect(get(".turn").last).to_contain_text("이과3류")
    expect(ask).to_be_focused()
    expect(ask).to_have_value("그럼 편차치는?")
    ask.press("Enter")
    expect(get(".turn").last.locator(".advice-source")).to_have_count(1)
    expect(get(".turn").last).to_contain_text("이과3류")
    source.last.locator("button").click()
    expect(get(".record-page h1")).to_contain_text("이과3류")
    page.go_back()
    get("[data-advice-clear]").click()

    def search(text):
        ask.fill(text)
        ask.press("Enter")
        turn = get(".turn").last
        expect(turn.locator("h3")).to_have_text(text)
        expect(turn).not_to_contain_text("불러오는 중")
        return turn

    expect(search("교토대 경제학부 유학생 출원 자격")).to_contain_text("일치하는 자료가 없어요")
    expect(search("교토대 치의학과 경쟁률")).to_contain_text("일치하는 자료가 없어요")
    expect(search("도쿄대 이과3류 편차치").locator(".advice-source")).to_have_count(1)
    for question in ("그럼 경쟁률은?", "그럼 공통테스트는?", "그럼 편차치는?"):
        result = search(question).locator(".advice-source")
        expect(result).to_have_count(1)
        expect(result).to_contain_text("이과3류")
    expect(search("그럼 문과2류 경쟁률은?")).to_contain_text("문과2류")
    expect(search("교토대 공학부 출원 조건")).to_contain_text("공학부")
    expect(search("그럼 최저점은?")).to_contain_text("일치하는 자료가 없어요")
    expect(search("히토쓰바시대 경제학부 유학생 출원 조건")).to_contain_text("경제")
    minima = search("그럼 최저점은?").locator(".advice-source")
    expect(minima.first).to_be_visible()
    assert all("경제학부" in row for row in minima.all_inner_texts())
    assert page.evaluate("""() => [
        ["면접이 없는 유학 전형", ["noInterview"]],
        ["필기 시험은 없고 면접 있는 유학생 전형", ["noWritten", "interview"]],
        ["面接がない留学生入試", ["noInterview"]],
        ["Admissions without an interview", ["noInterview"]],
        ["无需面试的留学生招生", ["noInterview"]],
    ].every(([q, wanted]) => {
        const rows = advisorSearch(q, [], adviceSeries(q));
        return rows.length && rows.every(({c}) => c &&
            wanted.every((key) => matchesExamTag(c, key)));
    })""")
    econ = search("Kyoto University Economics scores")
    expect(econ).to_contain_text("경제")
    expect(econ).not_to_contain_text("정보학")
    expect(search("早稲田大学 文学部の総合型選抜の募集人員").locator(".advice-source")).to_have_count(1)
    expect(get(".turn").last).to_contain_text("문학부")
    expect(search("京都大学 法学部の学校推薦型選抜の志願者と合格者").locator(".advice-source")).to_have_count(1)
    expect(get(".turn").last).to_contain_text("법학부")
    search("x" * 800)
    expect(get(".turn")).to_have_count(6)
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")

    # All localized example questions must lead to actual records.
    assert page.evaluate("""async () => {
        await loadAdmissionData("methods");
        const original = lang;
        try {
          for (lang of ["ko", "ja", "en", "zh"]) {
            for (const q of examples()) {
              if (!advisorSearch(q, [], adviceSeries(q)).length) return false;
            }
          }
          return true;
        } finally {lang = original;}
    }""")


def verify_opt_in(page):
    # Simulate an enabled service and two users. Never contact an AI provider.
    get = page.locator
    requests = []
    page.route("**/api/advisor", lambda route: requests.append(route))
    page.evaluate("""() => {
        advisor.enabled = account.available = true;
        setAccount(null);
        results();
    }""")
    expect(get("#ai-question")).to_have_count(0)
    get("[data-advice-local]").click()
    get("[data-prompt='0']").click()
    expect(get(".advice-source").first).to_be_visible()
    assert not requests
    page.evaluate("""() => {
        setAccount({user: {id: 101}, state: {scores: {jp: "303"}}});
        results();
    }""")
    expect(get(".turn")).to_have_count(0)
    ask = get("#ai-question")
    opt_in = get("[name=generate]")
    get("[data-prompt='0']").click()
    ask.press("Enter")
    expect(get(".advice-source").first).to_be_visible()
    assert not requests
    question = "도쿄대 이과3류 편차치"
    ask.fill(question)
    opt_in.check()
    with page.expect_request("**/api/advisor"):
        ask.press("Enter")
    request = requests[0].request
    assert request.headers["x-j-user"] == "101"
    assert request.post_data_json == {
        "question": question,
        "sources": page.evaluate("advisor.turns.at(-1).matches.map(row => row.ref)"),
    }
    requests[0].fulfill(status=502, json={})
    expect(get(".turn").last).to_contain_text("AI 답변을 가져오지 못해")
    expect(get(".turn").last.locator(".advice-source")).to_have_count(1)
    expect(opt_in).not_to_be_checked()
    ask.fill(question)
    opt_in.check()
    with page.expect_request("**/api/advisor"):
        ask.press("Enter")
    page.evaluate("() => { setAccount({user: {id: 102}}); results(); }")
    requests[1].fulfill(json={"answer": "이전 계정의 응답 [1]"})
    expect(get(".turn")).to_have_count(0)
    expect(get(".advisor")).not_to_contain_text("이전 계정의 응답")
    page.unroute("**/api/advisor")


def verify_planner(page, base):
    get = page.locator
    page.goto(base + "admissions/compare/")
    get("[data-score-jp='300']").click()
    expect(get(".grade-conditions")).to_contain_text("내 점수 / 출원 기준")
    # Across the catalog, a pass must meet every clause on a complete record.
    assert page.evaluate("""() => {
        const profiles = [
          plan.profile,
          normalizeScores({jp: 400, writing: 50, general: 200, math: 200, course: 1}),
          normalizeScores({jp: 400, physics: 100, chemistry: 100, math: 200, course: 2}),
        ];
        if (profiles[2].math2 !== 200) return false;
        let pass = 0;
        for (const school of db) for (const cut of school.cuts) for (const scores of profiles) {
          if (evaluateScores(cut, scores).status !== 'pass') continue;
          if (cut.partial || cut.kind !== 'eligibility' || survey(cut)) return false;
          if (!cut.rules?.some(group => group.some(([min]) => min > 0))) return false;
          if (!cut.rules.every(group => group.some(([min, ...keys]) =>
             keys.reduce((sum, k) => sum + scores[k], 0) >= min))) return false;
          pass++;
        }
        return pass > 0;
    }""")
    get("#score-form summary").click()
    get("[data-score-schools]").fill("없는학교")
    expect(get(".grade-match")).to_have_count(0)
    get(".empty [data-act=reset]").click()
    expect(get("[data-score-schools]")).to_have_value("")
    expect(get(".resultbar strong")).to_have_text("298")
    expect(get("[name=jp]")).to_have_value("300")
    get(".compare-universities summary").click()
    get("[data-score-min]").select_option("2")
    expect(get(".compare-universities")).to_have_js_property("open", True)
    get("[data-score-min]").select_option("1")
    first = get("[data-school-pass]").first
    school = first.get_attribute("data-school-pass")
    first.click()
    expect(get("[data-status=pass]")).to_have_attribute("aria-pressed", "true")
    expect(get(".grade-match").first).to_be_visible()
    assert page.evaluate(
        """id => [...document.querySelectorAll('.grade-match')].every(row =>
           row.dataset.tone === 'pass' && row.querySelector('.match-major a').dataset.open === id)""",
        school,
    )
    get(".resultbar [data-act=reset]").click()
    get("#query").fill("교토대공학부")
    expect(get(".grade-match")).to_have_count(1)
    get("[name=course]").select_option("2")
    get("[name=math]").fill("140")
    get("#score-form [type=submit]").click()
    expect(get(".grade-conditions")).to_contain_text("수학 2 140")
    assert "140" not in page.url and "300" not in page.url
    for width in (320, 390, 768, 1280):
        page.set_viewport_size({"width": width, "height": 850})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.goto(base + "admissions/")
    get("#query").fill("京都大学工学部")
    expect(get(".cutline").first).to_contain_text("공학부")
    get("#query").fill("")
    get("[data-exam=interview]").click()
    get("[data-exam=noWritten]").click()
    get(".quick-compare summary").click()
    get("[data-preset='300']").click()
    get("#quick-score [type=submit]").click()
    expect(get("[data-exam=interview]")).to_have_attribute("aria-pressed", "true")
    expect(get("[data-exam=noWritten]")).to_have_attribute("aria-pressed", "true")
    expect(get(".grade-match").first).to_be_visible()
    assert page.evaluate("""() => {
        const actual = scoreResults(db);
        const expected = db.flatMap(u => u.cuts.filter(c =>
            c.kind === "eligibility" && !survey(c) && cutYear(c) === s.year &&
            c.exams?.includes("interview") && c.exams.includes("noWritten")));
        return actual.length === expected.length && actual.every(([,c]) => expected.includes(c));
    }""")
    get("[data-filter=year]").select_option("2026")
    expect(get(".grade-match")).to_have_count(0)
    get('[data-exam=""]').click()
    expect(get(".grade-match").first).to_be_visible()
    expect(get("[name=jp]")).to_have_value("300")


if __name__ == "__main__":
    target = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8000/"
    with sync_playwright() as browser_api:
        browser = browser_api.chromium.launch(executable_path=os.getenv("CHROME_BIN"))
        page = browser.new_page(locale="ko-KR", viewport={"width": 360, "height": 780})
        page.set_default_timeout(6000)
        page.route("https://**/*", lambda route: route.abort())
        errors = []
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        verify_advisor(page, target)
        verify_opt_in(page)
        verify_planner(page, target)
        assert not errors, errors
        browser.close()
        print("PASS: multilingual advisor, follow-ups, exact record links, EJU filtering and score summaries")
