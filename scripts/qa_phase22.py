from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    page = browser.new_page(viewport={"width": 1280, "height": 900})
    page.add_init_script("""localStorage.setItem('english-upgrade-learner-profile', JSON.stringify({__version: 1, data: {nativeLanguage: 'Persian', targetLanguage: 'English', goals: [{type: 'vocabulary', priority: 1}], studyDurationMinutes: 15, studyDays: ['mon'], interests: [], explanationLanguage: 'bilingual', selfReportedLevel: 'B1', selectedProgramId: null, onboardingCompletedAt: Date.now(), createdAt: Date.now(), updatedAt: Date.now()}}))""")
    errors = []
    page.on("console", lambda message: errors.append((message.type, message.text)) if message.type == "error" else None)

    page.goto("http://127.0.0.1:5173/coach", wait_until="networkidle")
    assert page.get_by_text("Coach response").count() == 0
    print("coach route: ok")

    page.goto("http://127.0.0.1:5173/reading", wait_until="networkidle")
    page.wait_for_timeout(1200)
    print("reading route:", page.locator("body").inner_text()[:600].replace("\n", " | "))
    print("paragraphs:", page.locator("p").all_inner_texts()[:8])

    # Select the first visible English paragraph to exercise the shared global lookup.
    paragraph = page.locator("p").filter(has_text=" ").first
    if paragraph.count():
        text = paragraph.inner_text().strip().split()[0].strip(".,!?;:")
        page.evaluate("""(word) => {
            const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
            let node;
            while (node = walker.nextNode()) {
                const index = node.textContent.toLowerCase().indexOf(word.toLowerCase());
                if (index >= 0) {
                    const range = document.createRange(); range.setStart(node, index); range.setEnd(node, index + word.length);
                    const selection = window.getSelection(); selection.removeAllRanges(); selection.addRange(range); return true;
                }
            }
            return false;
        }""", text)
        page.mouse.up()
        page.wait_for_timeout(900)
        print("lookup selection:", text, "meaning-blocks", page.locator("[data-global-lookup]").count())

    page.goto("http://127.0.0.1:5173/coach", wait_until="networkidle")
    print("console errors:", errors)
    browser.close()
