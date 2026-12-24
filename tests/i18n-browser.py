"""介面語言瀏覽器測試：系統語言自動判斷、中 / EN 切換、記住選擇、手機 390px 不左右捲、文件內容不翻譯。
執行：python3 tests/i18n-browser.py（需要 Python Playwright；Chrome 預設 /usr/bin/google-chrome，可用 CHROME=… 指定）
"""
import functools, http.server, json, os, re, threading
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
CHROME = os.environ.get('CHROME', '/usr/bin/google-chrome')
CJK = re.compile(r'[㐀-鿿]')

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


handler = functools.partial(Quiet, directory=str(ROOT))
server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), handler)
threading.Thread(target=server.serve_forever, daemon=True).start()
BASE = f'http://127.0.0.1:{server.server_address[1]}/'

# 測試用文件（使用者資料：不能被翻譯）
DOC = {'id': 'testdoc1', 'title': '測試信息', 'kind': '貼上的文字', 'source': '貼上的文字', 'url': '', 'mode': 'message',
       'text': '測試信息\n這是測試用的段落文字，用來確認文件內容不會被翻譯成英文。', 'created': 1, 'updated': 1}

VISIBLE_CJK = '''(skip) => { const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); const out = []; let n;
  while ((n = w.nextNode())) { const e = n.parentElement; if (!e || e.closest(skip) || !e.getClientRects().length) continue;
    const s = n.textContent.trim(); if (/[\\u3400-\\u9fff]/.test(s)) out.push(s); } return out; }'''
NO_HSCROLL = '() => document.documentElement.scrollWidth <= window.innerWidth'


def new_page(browser, locale, width=390):
    ctx = browser.new_context(locale=locale, viewport={'width': width, 'height': 844}, service_workers='block')
    ctx.route(re.compile(r'^https?://(?!127\.0\.0\.1)'), lambda r: r.abort())   # 不連外（字型、後端、經文）
    page = ctx.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    return ctx, page, errors


def check(cond, msg):
    if not cond:
        raise AssertionError(msg)
    print('ok -', msg)


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])

    # 1. 系統語言判斷：navigator.languages[0]
    for locale, want in [('en-US', 'en'), ('fr-FR', 'en'), ('ja-JP', 'en'), ('zh-TW', 'zh'), ('zh-HK', 'zh'), ('zh-CN', 'zh')]:
        ctx, page, errors = new_page(browser, locale)
        page.goto(BASE); page.wait_for_selector('.hero h1')
        lang = page.evaluate('document.documentElement.lang')
        h1 = page.inner_text('.hero h1')
        if want == 'en':
            check(lang == 'en' and h1 == 'Turn messages into easy-to-read pages', f'{locale} → 英文介面（{h1}）')
        else:
            check(lang == 'zh-Hant' and h1 == '把信息變成好讀的頁面', f'{locale} → 繁中介面（{h1}）')
        check(not errors, f'{locale} 沒有 JS 錯誤 {errors}')
        ctx.close()

    # 2. 英文首頁：看得到的介面文字沒有中文；390px 不左右捲；切換按鈕不跟其他按鈕重疊
    ctx, page, errors = new_page(browser, 'en-US')
    page.goto(BASE); page.wait_for_selector('.hero h1')
    left = page.evaluate(VISIBLE_CJK, '[data-lang-toggle]')
    check(not left, f'英文首頁沒有殘留中文介面文字 {left}')
    check(page.get_attribute('#url', 'placeholder') == 'https://…', 'placeholder 正確')
    check(page.get_attribute('#paste', 'placeholder') == 'Paste the full text of the message here…', '貼上文字 placeholder 已翻譯')
    check(page.title() == 'Recovery Message Reader', '網頁標題已翻譯')
    check(page.evaluate(NO_HSCROLL), '英文首頁 390px 不左右捲')
    toggle = page.locator('[data-lang-toggle]')
    check(toggle.inner_text() == '中 / EN', '切換按鈕顯示「中 / EN」')
    box = toggle.bounding_box()
    check(box['width'] >= 44 and box['height'] >= 36 and box['x'] + box['width'] <= 390, f'切換按鈕在畫面內、夠大 {box}')
    overlap = page.evaluate('''() => { const b = document.querySelector('[data-lang-toggle]').getBoundingClientRect();
      return [...document.querySelectorAll('button, a, input')].filter(e => !e.matches('[data-lang-toggle]') && e.getClientRects().length)
        .some(e => { const r = e.getBoundingClientRect(); return r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top; }); }''')
    check(not overlap, '切換按鈕不跟其他按鈕重疊')

    # 3. 手動切換 → 繁中，重新整理後記住；即使系統是英文
    toggle.click()
    page.wait_for_function("document.querySelector('.hero h1').textContent === '把信息變成好讀的頁面'")
    check(page.evaluate("localStorage.getItem('mr.lang')") == 'zh', '切換後存入 localStorage（zh）')
    check(page.evaluate(NO_HSCROLL), '繁中首頁 390px 不左右捲')
    page.reload(); page.wait_for_selector('.hero h1')
    check(page.inner_text('.hero h1') == '把信息變成好讀的頁面' and page.evaluate('document.documentElement.lang') == 'zh-Hant', '重新整理後仍是繁中（記住的選擇優先於系統語言）')
    check(page.inner_text('.brand-text') == '主恢復信息文字閱讀', '頁首標題是中文')
    page.locator('[data-lang-toggle]').click()
    page.wait_for_function("document.querySelector('.hero h1').textContent.startsWith('Turn')")
    check(page.inner_text('.brand-text') == 'Recovery Message Reader' and 'All sites' in page.inner_text('.foot'), '切回英文：頁首、頁尾一起換')
    check(not errors, f'切換時沒有 JS 錯誤 {errors}')
    ctx.close()

    # 4. 繁中系統、手動選英文 → 之後都用英文
    ctx, page, errors = new_page(browser, 'zh-TW')
    page.goto(BASE); page.wait_for_selector('.hero h1')
    page.locator('[data-lang-toggle]').click()
    page.wait_for_function("document.documentElement.lang === 'en'")
    page.reload(); page.wait_for_selector('.hero h1')
    check(page.inner_text('.hero h1').startswith('Turn'), 'zh-TW 系統但記住 EN → 英文')
    ctx.close()

    # 5. 閱讀頁（英文）：工具列、aria-label 是英文；文件內容維持中文；390px 不左右捲
    ctx, page, errors = new_page(browser, 'en-US')
    page.goto(BASE); page.wait_for_selector('.hero h1')
    page.evaluate('d => localStorage.setItem("mr.library.v1", JSON.stringify([d]))', DOC)
    page.goto(BASE + '?doc=testdoc1'); page.wait_for_selector('#article p, #article div')
    check(page.inner_text('.reader-head .back') == '← Shelf', '返回書架按鈕已翻譯')
    check(page.get_attribute('[data-a="copy"]', 'aria-label') == 'Copy text', '複製文字 aria-label 已翻譯')
    check(page.get_attribute('[data-a="line"]', 'title') == 'Share to LINE', '分享到 LINE title 已翻譯')
    check(page.get_attribute('#navbottom', 'aria-label') == 'Reading tools', '閱讀工具列 aria-label 已翻譯')
    check(page.get_attribute('#navbottom [data-a="minus"]', 'aria-label') == 'Smaller text', '字變小 aria-label 已翻譯')
    check('這是測試用的段落文字' in page.inner_text('#article'), '文件內容沒有被翻譯')
    check(page.get_attribute('#article', 'lang') == 'zh-Hant', '文件內容標記 lang="zh-Hant"')
    check('Source: Pasted text' in page.inner_text('.src'), '來源說明已翻譯')
    page.click('#navbottom [data-a="more"]')
    check('Line spacing' in page.inner_text('#sheet') and 'Remove from shelf' in page.inner_text('#sheet'), '更多功能面板已翻譯')
    page.click('#sheet [data-a="close"]')
    left = page.evaluate(VISIBLE_CJK, '[data-lang-toggle], #article, #dochead, .tabbar, #navbottom [data-a="font"], #navbottom [data-a="script"], #toast')
    check(not left, f'英文閱讀頁沒有殘留中文介面文字 {left}')
    check(page.evaluate(NO_HSCROLL), '英文閱讀頁 390px 不左右捲')
    # 閱讀頁上切換語言：就地換成繁中，文件不變
    page.locator('[data-lang-toggle]').click()
    page.wait_for_function("document.querySelector('.reader-head .back').textContent === '← 書架'")
    check(page.get_attribute('[data-a="copy"]', 'aria-label') == '複製文字', '閱讀頁切換成繁中')
    check('這是測試用的段落文字' in page.inner_text('#article'), '切換後文件內容不變')
    check(page.evaluate(NO_HSCROLL), '繁中閱讀頁 390px 不左右捲')
    check(not errors, f'閱讀頁沒有 JS 錯誤 {errors}')
    ctx.close()

    browser.close()
server.shutdown()
print('all language browser checks passed')
