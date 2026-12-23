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
    get(".admission-row").first.wait_for()
    assert "53,573" in get(".ad-result strong").inner_text()
    get("[data-published]").check()
    assert "47,322" in get(".ad-result strong").inner_text()
    get("[data-published]").uncheck()
    get(".ad-metrics summary").first.click()
    assert "352.7684" in get(".ad-metrics").first.inner_text()
    assert "430.13" in get(".ad-metrics").first.inner_text()
    get("[data-act=method-filters]").click()
    for mode, expected in [
        ("scores", "19,073"),
        ("minimum", "2,157"),
        ("average", "2,133"),
        ("maximum", "2,008"),
    ]:
        p.select_option("[data-filter=threshold]", mode)
        assert expected in get(".ad-result strong").inner_text()
        assert not get(".ad-no-score").count()
    get(".ad-result [data-act=reset]").click()
    p.select_option("[data-filter=phase]", "ippan")
    assert "29,946" in get(".ad-result strong").inner_text()
    p.select_option("[data-filter=phase]", "sougou")
    assert "12,014" in get(".ad-result strong").inner_text()
    get("[data-view=methods]").click()
    get(".admission-row").first.wait_for()
    assert "22,542" in get(".hero .edition").text_content()
    assert "21,918" in get(".ad-result strong").inner_text()
    get(".quick-compare summary").click()
    get("#method-score [name=deviation]").fill("67.5")
    get("#method-score [name=common]").fill("85.5")
    get("#method-score button[type=submit]").click()
    assert "문과2류" in get(".admission-row").first.inner_text()
    assert "67.5" not in p.url and "85.5" not in p.url
    get(".ad-active-score").click()
    get("[data-metrics]").uncheck()
    assert "22,542" in get(".ad-result strong").inner_text()
    p.fill("#query", "쓰쿠바대 물리")
    p.select_option("[data-filter=phase]", "late")
    assert "86%" in get(".ad-metrics").first.inner_text()
    assert "편차치" not in get(".ad-metrics").first.inner_text()
    get(".ad-metrics summary").first.click()
    assert "h_dai_k" in get(".ad-sources a").first.get_attribute("href")
    get("[data-act=method-filters]").click()
    p.select_option("[data-filter=threshold]", "90")
    assert not get(".admission-row").count()
    get(".ad-result [data-act=reset]").click()
    p.fill("#query", "도쿄대")
    get("[data-view=past]").click()
    get(".admission-row").first.wait_for()
    p.select_option("[data-filter=phase]", "front")
    assert get(".admission-row").count() == 6
    assert "1,229" in get(".admission-row").first.inner_text()
    assert "325.01" in get(".ad-metrics").first.inner_text()
    assert get(".ad-metrics .ad-projection b").first.inner_text() == "67.5"
    assert get(".ad-major .ad-projection").count() == 0
    first = get(".admission-row").first
    assert first.locator(".ad-single").all_inner_texts() == ["1,229", "403", "2.4 : 1"]
    assert "합격자" not in first.locator(".ad-metrics").text_content()
    assert "응시자" not in first.locator(".ad-metrics").text_content()
    p.select_option("[data-filter=phase]", "suisen")
    assert "학교추천형" in get(".admission-row").first.inner_text()
    assert "모집인원" in get(".ad-table th").nth(5).inner_text()
    assert "합격자" in get(".ad-table th").nth(4).inner_text()
    assert "모집인원" not in get(".ad-metrics").first.text_content()
    get(".ad-info summary").first.click()
    assert "result/suisen/national/" in get(".ad-sources a").first.get_attribute("href")
    get(".ad-campus a").first.click()
    assert not get("dialog[open]").count()
    assert "도쿄대학" in get(".university h1").inner_text()
    if not target.startswith("file:"):
        assert p.url.endswith("/admissions/university/8302c97c77/")
    get(".uni-tabs [data-panel=past]").click()
    p.select_option("[data-filter=phase]", "front")
    assert get(".admission-row").count() == 6
    assert "325.01" in get(".ad-metrics").first.inner_text()
    get(".uni-tabs [data-panel=methods]").click()
    assert get(".admission-row").count() == 6
    get(".uni-crumb [data-act=close]").click()
    assert get("#query").input_value() == "도쿄대"
    assert get("[data-filter=phase]").input_value() == "suisen"
    get(".ad-result [data-act=reset]").click()
    get("[data-mode=major]").click()
    get(".majorline .school").first.wait_for()

    def visit(tab):
        get("header.site-head").wait_for()
        if tab in {"saved", "compare"}:
            visit("directory")
            get(f".ranking-tabs [data-nav={tab}]").click()
            return
        if tab == "groups":
            visit("rank")
            get(".ranking-tabs [data-nav=groups]").click()
            return
        if tab == "eju":
            get("header .brand").click()
            get("[data-mode=eju]").click()
            return
        link = get(f"header [data-nav={tab}]:visible").first
        if not link.count():
            get("[data-act=menu]").click()
        link.click()

    def swap_language():
        get(".language").select_option(
            "ja" if get("html").get_attribute("lang") == "ko" else "ko"
        )

    assert "입결 찾기" in get("h1").inner_text()
    assert get(".resultbar strong").inner_text() == "6,018"
    get("[data-metrics]").uncheck()
    assert get(".resultbar strong").inner_text() == "6,678"
    get(".quick-compare summary").click()
    get("[data-preset='300']").click()
    get("#quick-score button[type=submit]").click()
    assert get("#score-form [name=jp]").input_value() == "300"
    assert "300" not in p.url
    assert get(".position-bar").count()
    get("[data-act=clear-score]").click()

    visit("directory")
    p.fill("#query", "도쿄대학")
    get(".directory-card .profile").first.click()
    get(".campus summary").click()
    assert "3,063" in get(".campus").inner_text()
    assert "文京区" in get(".campus").inner_text()
    get("[data-act=close]").click()
    visit("rank")
    get(".rank-indicators [data-nav=indicators]").click()
    assert get(".resultbar strong").inner_text() == "749"
    get(".rank-indicators [data-indicator=units]").click()
    assert get(".resultbar strong").inner_text() == "774"
    visit("ai")
    get("[data-prompt='0']").click()
    assert "67.5" in get(".advice-source").first.inner_text()
    get("[data-advice-clear]").click()
    get("[data-prompt='1']").click()
    assert "680" in get(".advice-source").first.inner_text()
    assert "히토쓰바시" not in p.url
    get("[data-advice-clear]").click()
    get("#ask input").first.fill("2026 도쿄대 이과3류 경쟁률과 최저점")
    get("#ask input").first.press("Enter")
    get(".advice-source").first.wait_for()
    assert "346.09 / 550" in get(".advice-source").first.inner_text()
    get("[data-advice-clear]").click()
    get("#ask input").first.fill("교토대 법학부 학교추천형 합격자 수")
    get("#ask input").first.press("Enter")
    get(".advice-source").first.wait_for()
    assert "suisen" in get(".advice-source a").first.get_attribute("href")
    get("[data-advice-clear]").click()
    get("#ask input").first.fill("<script>unknownquery</script>")
    get("#ask input").first.press("Enter")
    assert get(".turn h3").inner_text() == "<script>unknownquery</script>"
    assert not get(".turn script").count()
    visit("rank")
    for area in ("header", "footer"):
        brand = get(f"{area} .brand")
        assert brand.get_by_alt_text("J-unirank").is_visible()
        assert brand.locator(".brand-mark").get_attribute("src") == get(
            'link[rel="icon"][type="image/svg+xml"]'
        ).get_attribute("href")
    p.evaluate("""async () => {
        const icons = document.querySelectorAll('link[rel=icon], link[rel=apple-touch-icon]');
        for (const icon of icons) {
            const img = new Image();
            img.src = icon.href;
            await img.decode();
        }
        await Promise.all(Array.from(document.querySelectorAll('.brand img'), img => img.decode()));
    }""")
    assert get(".rank").count() == 20
    assert get(".rank").all_inner_texts()[:9] == [
        "1",
        "2",
        "3",
        "4",
        "5",
        "6",
        "6",
        "6",
        "9",
    ]
    assert get(".scores strong").all_inner_texts()[:5] == [
        "69.167",
        "66.071",
        "65.625",
        "65.500",
        "65.313",
    ]
    assert get(".school strong").all_inner_texts()[:3] == [
        "도쿄대학",
        "교토대학",
        "와세다대학",
    ]
    assert "평균 편차치" in get(".headings").inner_text()
    assert get(".scores small").first.inner_text() == "67.5 – 72.5"
    p.select_option("[data-filter=sort]", "hi")
    assert get(".rank").all_inner_texts()[:2] == ["1", "5"]
    assert get(".scores strong").all_inner_texts()[:2] == ["72.5", "72.5"]
    p.select_option("[data-filter=sort]", "lo")
    assert get(".scores strong").first.inner_text() == "67.5"
    p.select_option("[data-filter=sort]", "")
    get("[data-type=私立]").click()
    assert get(".rank").first.inner_text() == "3"
    assert get(".scores strong").first.inner_text() == "65.625"
    get("[data-act=reset]").click()
    p.fill("#query", "立教大学")
    assert get(".rank").inner_text() == "26"
    assert get(".scores strong").inner_text() == "58.636"
    get("[data-act=reset]").click()
    p.wait_for_function('document.querySelector(".school img")?.naturalWidth>0')
    mark = get(".school .mark img").first
    assert mark.evaluate("e => getComputedStyle(e).objectFit") == "contain"
    first = mark.get_attribute("src")
    assert first.startswith(("api/logos/", "data:image/webp;base64,"))
    get(".school").first.click()
    assert get(".university .main-mark img").get_attribute("src") == first
    assert get(".university .credit a").first.is_visible()
    assert get(".university .uni-admission-metrics strong").all_inner_texts()[:3] == [
        "1위",
        "69.167",
        "67.5 – 72.5",
    ]
    p.keyboard.press("Escape")
    get(".university").wait_for(state="detached")
    # Simulate a missing logo. A school label should remain in its place.
    mark.evaluate("e => e.dispatchEvent(new Event('error'))")
    assert get(".school .mark").first.inner_text() == "東京"
    for lang in ["ko", "ja"]:
        assert get("html").get_attribute("lang") == lang
        for tab in ["rank", "major", "eju", "score", "groups", "compare", "saved"]:
            visit(tab)
            for width in (320, 375, 430, 768, 940, 1280):
                p.set_viewport_size({"width": width, "height": 906})
                assert p.evaluate("document.documentElement.scrollWidth<=innerWidth"), (
                    lang,
                    tab,
                    width,
                )
        swap_language()
    visit("rank")
    p.set_viewport_size({"width": 1440, "height": 950})
    p.fill("#query", "교토대 정보")
    assert get(".unit-hint").count() == 1
    assert "67.5" in get(".unit-hint").inner_text()
    get("[data-act=majors]").click()
    assert get("#query").input_value() == "교토대 정보"
    assert get(".majorline .school").count() == 1
    assert "공학부" in get(".m-faculty").inner_text()
    assert get(".m-score button").inner_text() == "67.5"
    assert get(".m-score a").get_attribute("href").endswith("g_dai_k05.pdf#page=1")
    get(".m-name").click()
    p.reload()
    get(".unit-item.selected").first.wait_for()
    assert "정보학" in get(".unit-item.selected").inner_text()
    assert get(".unit-item").count() == 21
    p.fill("#unit-query", "의학과")
    assert get(".unit-item").count() == 1
    assert "70.0" in get(".unit-item").inner_text()
    p.fill("#unit-query", "NOT FOUND")
    assert get("#unit-list .note").is_visible()
    get(".university [data-act=close]").click()
    get(".university").wait_for(state="detached")
    for q in ["京都大学 情報", "京大 情報", "교토대학교정보학과"]:
        p.fill("#query", q)
        assert get(".majorline .school").count() == 1, q
        assert "67.5" in get(".m-score button").inner_text()
    p.fill("#query", "의학과")
    assert get(".resultbar strong").inner_text() == "80", get(".resultbar").inner_text()
    p.fill("#query", "도쿄대학")
    assert get(".majorline .school").count() == 6
    assert get(".m-name strong").first.inner_text() == "이과3류"
    get("[data-act=reset]").click()
    assert get(".resultbar strong").inner_text() == "6,018"
    get('[data-subject="컴퓨터공학"]').click()
    total = get(".resultbar strong").inner_text()
    assert int(total) > 100
    p.fill("#query", "컴공")
    assert get(".resultbar strong").inner_text() == total
    get('button[data-page="2"]').first.click()
    assert get("button.current").inner_text() == "2"
    p.select_option("[data-filter=band]", "65-100")
    assert all(float(v) >= 65 for v in get(".m-score button").all_inner_texts())
    p.fill("#query", "교토대")
    get("[data-type=国立]").click()
    p.select_option("[data-filter=pref]", "京都府")
    p.select_option("[data-filter=sort]", "asc")
    scores = [float(v) for v in get(".m-score button").all_inner_texts()]
    assert scores and scores == sorted(scores) and scores[0] >= 65
    get("[data-act=reset]").click()
    p.select_option("[data-filter=band]", "bf")
    assert get(".resultbar strong").inner_text() == "660"
    assert set(get(".m-score button").all_inner_texts()) == {"BF"}
    swap_language()
    get("[data-act=reset]").click()
    p.fill("#query", "早稲田 経済学科")
    assert "経済" in get(".m-name").first.inner_text()
    assert (
        get(".m-score a").first.get_attribute("href").endswith("g_dai_s03.pdf#page=13")
    )
    assert get(".m-score button").first.inner_text() == "70.0"
    p.set_viewport_size({"width": 320, "height": 800})
    get(".m-name").first.click()
    assert get(".university").evaluate("el => el.scrollWidth <= el.clientWidth")
    p.keyboard.press("Escape")
    get(".university").wait_for(state="detached")
    swap_language()
    p.set_viewport_size({"width": 1280, "height": 906})
    visit("rank")
    get('button[data-page="2"]').first.click()
    assert get("button.current").inner_text() == "2"
    p.fill("#query", "게이오대")
    assert get(".school").count() == 1
    get(".school").first.click()
    assert "72.5" in get(".university").inner_text()
    assert get(".uni-admission-metrics strong").all_inner_texts()[:2] == [
        "5위",
        "65.313",
    ]
    get(".uni-head .heart").click()
    p.keyboard.press("Escape")
    get(".university").wait_for(state="detached")
    p.reload()
    visit("saved")
    assert "慶應義塾大学" in get(".school").inner_text()
    visit("rank")
    get("[data-type=国立]").click()
    p.select_option("[data-filter=pref]", "東京都")
    p.fill("#query", "도쿄대학")
    assert "東京大学" in get(".school").first.inner_text()
    get("[data-act=reset]").click()
    for i in range(4):
        get(".line .add").nth(i).click()
    visit("compare")
    assert get(".comp").count() == 3
    assert get(".comp .mark img").count() == 3
    assert get(".comp").first.locator("dd").all_inner_texts() == [
        "1",
        "69.167",
        "67.5 – 72.5",
    ]
    get(".comp [data-comp]").first.click()
    assert get(".comp").count() == 2
    visit("eju")
    p.fill("#query", "히토츠바시 경제")
    p.select_option("[data-filter=kind]", "admitted_min")
    p.select_option("[data-filter=year]", "2026")
    assert get(".cutline .mark img").first.is_visible()
    assert "711" in get(".cutline article").first.inner_text()
    get(".school").first.click()
    get("[data-kind=eligibility]").click()
    assert "680" in get(".university article").first.inner_text()
    p.keyboard.press("Escape")
    get(".university").wait_for(state="detached")
    swap_language()
    assert "最低点" in get("article").first.inner_text()
    visit("eju")
    p.select_option("[data-filter=year]", "survey-2025")
    assert "2025年調査" in get("article").first.inner_text()
    p.select_option("[data-filter=kind]", "guideline")
    assert "目安点" in get("article").first.inner_text()
    visit("eju")
    p.fill("#query", "大阪大学 工学部")
    p.select_option("[data-filter=kind]", "eligibility")
    assert "25点" in get(".cutline article p strong").all_inner_texts()
    p.fill("#query", "立命館")
    p.select_option("[data-filter=kind]", "admitted_min")
    scores = get(".cutline article p").filter(has_text="512/650").locator("strong")
    assert scores.all_inner_texts() == ["512/650", "300/400", "35/50"]
    selected = get(".cutline h4").nth(3).inner_text()
    get(".school").nth(3).click()
    assert get(".university h4").first.inner_text() == selected
    assert (
        "40/50"
        in get(".university article").first.locator("p strong").all_inner_texts()
    )
    p.reload()
    assert get(".university h4").first.inner_text() == selected
    p.set_viewport_size({"width": 320, "height": 640})
    assert get(".university").evaluate("(el) => el.scrollWidth <= el.clientWidth")
    p.keyboard.press("Escape")
    get(".university").wait_for(state="detached")
    p.fill("#query", "xxx-no-match-xxx")
    assert get(".empty").is_visible()
    # Different groups overlap, but filters never replace national ranks.
    swap_language()
    visit("groups")
    assert get(".group-choices button").count() == 8
    assert get(".rank").count() == 7
    get("[data-group=gmarch]").first.click()
    assert get(".rank").count() == 6
    get("[data-group-tab=major]").click()
    assert get("[data-filter=group]").input_value() == "gmarch"
    assert get(".majorline .school").count()
    visit("rank")
    p.fill("#query", "MARCH")
    assert get(".rank").count() == 5
    p.fill("#query", "소케이")
    assert get(".rank").all_inner_texts() == ["3", "5"]

    visit("eju")
    get("[data-exam=interview]").click()
    get("[data-exam=essay]").click()
    assert get(".cutline").count() > 0
    for x in get(".cutline .exam-tags").all_inner_texts():
        assert "면접" in x and "소논문" in x
    get("[data-exam=none]").click()
    p.reload()
    get(".cutline").first.wait_for()
    assert get("[data-exam=interview]").get_attribute("aria-pressed") == "false"
    assert all("본고사 없음" in x for x in get(".exam-tags").all_inner_texts())
    get('[data-exam=""]').click()
    p.select_option("[data-filter=kind]", "usage")
    assert get(".resultbar strong").inner_text() == "1,221"
    assert "2026년 조사" in get("article").first.inner_text()
    p.select_option("[data-filter=kind]", "prearrival")
    assert get(".resultbar strong").inner_text() == "514"

    visit("score")
    submit = get("#score-form button[type=submit]")
    submit.click()
    assert get("#score-error").inner_text()
    p.fill("#query", "히토츠바시")
    p.fill("[name=jp]", "330")
    p.fill("[name=math]", "180")
    p.fill("[name=general]", "170")
    p.fill("[name=writing]", "50")
    submit.click()
    assert get(".feedback.check").count() == 1
    get("#score-form summary").click()
    p.fill("[name=toefl]", "48")
    submit.click()
    assert get(".feedback.pass").count() == 1
    assert "680 / 680" in get(".feedback").inner_text()
    assert "330" not in p.url and "180" not in p.url
    assert p.evaluate('Object.keys(localStorage).every(k=>!k.includes("score"))')
    get("[data-history]").click()
    assert "합격자 최저점" in get(".university article").first.inner_text()
    p.keyboard.press("Escape")
    get(".university").wait_for(state="detached")
    p.fill("[name=general]", "169")
    assert not get(".feedback").count()
    submit.click()
    assert "1점 부족" in get(".feedback.short").inner_text()
    p.fill("[name=general]", "170")
    p.select_option("[name=scale]", "6")
    p.fill("[name=toefl6]", "2.5")
    submit.click()
    assert "0.5점 부족" in get(".feedback.short").inner_text()
    p.fill("[name=toefl6]", "3")
    submit.click()
    assert get(".feedback.pass").count() == 1
    get("[data-status=pass]").click()
    swap_language()
    assert "得点基準" in get(".feedback.pass").inner_text()
    swap_language()
    get("[data-exam-school]").click()
    assert "一橋大学" in get(".cutline .school").first.text_content()
    assert "히토쓰바시대학" in get(".cutline .school").first.inner_text()
    assert get(".cutline .exam-tags").first.is_visible()
    get("[data-exam=noInterview]").click()
    assert "면접 없음" in get(".cutline .exam-tags").first.inner_text()
    p.go_back()
    get("#score-form").wait_for()
    assert get(".feedback.pass").count() == 1
    get("[data-act=clear-score]").click()
    assert get("[name=jp]").input_value() == ""
    p.fill("#query", "京都大学")
    p.select_option("[name=course]", "2")
    p.select_option("[name=track]", "science")
    for field, value in {
        "jp": 300,
        "math": 160,
        "physics": 100,
        "chemistry": 90,
    }.items():
        p.fill("[name=" + field + "]", str(value))
    submit.click()
    assert get(".feedback.pass").count() >= 1
    p.fill("[name=biology]", "90")
    submit.click()
    assert "2과목" in get("#score-error").inner_text()
    p.reload()
    get("#score-form").wait_for()
    assert get("[name=jp]").input_value() == ""
    assert not get(".feedback").count()
    # A missing/ambiguous option, survey or historical cutoff must never pass.
    assert (
        p.evaluate("""()=>{
        const match=(rules, values, opts={})=>evaluateScores(
            {kind:'eligibility',rules,...opts},normalizeScores(values)).status;
        const alt=[[[250,'jp'],[4,'jlpt']]];
        const results=[
            match(alt,{jp:100}),
            match(alt,{jp:100,jlpt:4}),
            match(alt,{jp:100,jlpt:3}),
            match(alt,{jp:300},{partial:true}),
            match(alt,{jp:300},{kind:'admitted_min'}),
            match(alt,{jp:300},{survey:true}),
            match([[[300,'jp','writing']]],{jp:280,writing:20}),
            match([[[260,'science','math2']]],{physics:55,biology:65,math:140,course:'2'}),
            match([[[260,'science','math2']]],{physics:55,biology:65,math:140,course:'1'}),
        ];
        return results.join(',');
    }""")
        == "check,pass,short,check,check,check,pass,pass,check"
    )
    assert not errors, errors
    print(
        "PASS: mean ranks, tie order, filters, detail/compare, Korean/Japanese, 6 widths, bilingual major search, source pages, logos, pagination, filters, favorites, compare, admission detail, score rules, exam combinations, survey dates, university groups"
    )
    b.close()
