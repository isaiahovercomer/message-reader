# 主恢復信息文字閱讀（message-reader）

線上網址：<https://message-reader.pages.dev/>（可「安裝到手機主畫面」；舊址 <https://isaiahovercomer.github.io/message-reader/> 會自動轉到新網址，並保留路徑、query、hash）。

把 PDF、Word（.docx）、TXT、網頁檔、照片或網址裏的信息，去掉原本的格式，照 LSM 綱目規則重新排版成好讀的網頁。

- 先轉成乾淨的純文字（統一 Unicode、去掉亂碼與私用區符號、怪空白），再重新排版
- 三色照逐字稿生成器：綱要黑、經文暗紅（#8B1E1E）、其他敘述深藍（#1F3A68）
- 綱目：壹 → 一 → 1 → a → i／(1) → (a) 分層懸掛縮排，大點用楷體粗體；同一層編號欄寬固定，文字上下對齊
- 綱目自動整理（js/outline-auto.js）：編號寫法統一（全形ａ、a這、a .、b.、ii在…都認得；i 是字母還是羅馬數字看上下文）；依原檔縮排（Word 段落縮排／自動編號層級、PDF 與照片的位置、TXT 行首空白），沒編號但縮排較深的行自動補下一層編號、照順序接下去；全部靠左的檔案不自動補；綱目點結尾的經節出處前一律用「─」（照 LSM 綱目格式，沒有就補上，—、－、- 統一成 ─），節的範圍用「～」，出處裏的逗號用全形
- 綱目附經文（照生成器「生成綱目附經文」）：每個出處逐節列在該點下面，一節一行「弗3:16　經文」，恢復本經文取自 hymn-translation 語料；原文已附經文的點不重複附；接在一起的經節自動拆成一節一行
- 括號原則：一句話裏的「（…）」不可以被切成好幾段。原檔換行把括號切開（例如「（取材自《約翰福音結晶讀經》」下一行「第十三篇）」），只要上一段的「（」還沒關、下一行開頭 16 字內就出現「）」，就接回同一段、同一種字體，不會把「第十三篇」當成篇題、也不會留下單獨一個「）」；匯入時接（js/clean.js），已存的文件顯示時也會接（js/build.js mendParens）
- 斷句原則：PDF 換行切開的句子要接回去——上一段結尾不是句號、問號、驚嘆號、分號、冒號（或「。）」「」」這類收尾），這一行又沒有首行縮排、不是編號、不是大字標題，就接成同一段；太短的行（像小標題）、「第X篇」、【問題】開頭的行不接
- 聯絡資訊原則：刊頭的地址、TEL、FAX、E-MAIL、網址，用小字置中一行一項列出，不當內文；網址後面直接接中文時先分開；「E-MAIL:」單獨一行時跟下一行的信箱接在一起；英數中間的全形「－」改回「-」
- 網址與 Email：內文、表格裏的 http(s)://、www.、Email 自動變成可以點的連結（另開新分頁；Email 用 mailto:），長網址自動換行，不會把頁面撐寬
- 信息：篇序、篇題置中楷體，小標置中，段落首行縮排兩字（參考生命讀經網頁）
- 職事用字（着、裏、甚麼、彀、召會…）可在閱讀頁切換
- 閱讀工具：A−／A＋、明體／楷體、繁／簡、四種底色、行距、目錄、每個小標的錨點連結
- 編輯模式（閱讀頁「✎ 編輯」、書架每篇的「✎ 編輯」）：在排好版的頁面直接改字；Enter 分段、段首退格接回上一段；復原／重做、粗體（存成 `**…**`）、螢光標示（`==…==`）、清除格式、段落類型（大點／中點／小點／細點／一般文字／小標題）、重新編號、尋找取代（Ctrl+F）、純文字模式、改標題；Ctrl+S 儲存；已分享的文件存檔後同一個連結自動更新
- 按鈕：複製文字、複製網址、分享到 LINE、存 TXT、存 Word（.docx，版面照生成器）、存 PDF（瀏覽器儲存為 PDF，文字可選取編輯）
- 分享內容＝文件標題、空一行、網址；網址讀的信息用 `?url=`，檔案的信息把文字壓縮進連結 `?z=`（太長時請改傳檔案）
- 書架存在使用者自己的瀏覽器裏；可安裝到手機主畫面（PWA），離線可讀

## 排版規則的來源
`js/outline-parse.js`、`js/doc.js`、`js/zh-cap-num.js`、`js/point-label.js`、`js/zh-refs.js`、`js/books.js`、`js/text.js`、`js/outline-nav.js`、`js/docx-read.js`、`js/verse-color.js` 與 `css/app.css` 的 `.d-*` 樣式，複製自 [recovery-transcript](https://github.com/isaiahovercomer/recovery-transcript) v0.41.0（主恢復信息逐字稿與會議記錄生成器），之後各自維護。

## 內建 OCR
掃描的 PDF 與照片用 [PaddleOCR.js](https://github.com/PaddlePaddle/PaddleOCR/tree/main/paddleocr-js)（`@paddleocr/paddleocr-js` 0.4.2，Apache-2.0）在瀏覽器裏辨識，PP-OCRv5 mobile 模型（繁體、簡體、英文）。
- `vendor/ocr/paddleocr.mjs`：用 esbuild 打包的 SDK（含 OpenCV.js、onnxruntime-web）
- `vendor/ocr/ort-wasm-simd-threaded.*`：onnxruntime-web 1.31.1（MIT）
- `models/*.tar`：PaddleOCR 官方 PP-OCRv5_mobile_det／rec ONNX 模型（Apache-2.0）
第一次辨識約下載 45MB，之後由 Service Worker 快取。圖片不會上傳。

## 網址讀取
透過 [r.jina.ai](https://r.jina.ai) 取得網頁正文（允許跨網域讀取）。

## 其他第三方
pdf.js（Apache-2.0）、opencc-js（MIT）。

## 版本
版本號在 `js/version.js`、`version.json`、`sw.js`（`VER`）與 `index.html` 頁尾，每次改版一起更新。

## 分享後端（worker/）
`message-reader-api`：Cloudflare Worker＋KV（binding `DOCS`），網址 https://message-reader-api.isaiah-overcomer.workers.dev
- `POST /api/docs`：新增文件，回傳 `{ id, key }`（允許 https://message-reader.pages.dev 與舊的 https://isaiahovercomer.github.io 送出；每個 IP 每小時 60 份）
- `GET /api/docs/:id`：讀取（公開）
- `PUT /api/docs/:id`（標頭 `X-Edit-Key`）：分享者校對後更新同一個連結
- `GET /s/:id`：帶 og:title 的預覽頁，轉到閱讀頁
- 1.1.0 LINE 登入：`POST /api/session`（LIFF ID token → 60 天通行證，向 LINE 驗證，client_id＝LINE_CHANNEL_ID 2012412693）、`DELETE /api/session`、`GET /api/me`（我的文件）、`POST /api/docs/:id/claim`（用鑰匙認領登入前分享的文件）、`DELETE /api/docs/:id`；上傳者登入後在任何裝置都能 PUT
- LIFF：`2012412693-VthtD7sv`（「活動報名」channel，Full，端點 https://message-reader.pages.dev/，scope openid＋profile；shareTargetPicker 在 channel 層級已開）
- 閱讀頁連結：`https://message-reader.pages.dev/?s=ID`；分享文字＝標題、空一行、連結
- 測試：`cd worker && npm install && npm test`（不要提交 `package-lock.json`）；部署 Worker：在 `worker/` 跑 `npx wrangler deploy`（KV namespace `DOCS` 已建立，id 在 wrangler.toml）

## 部署前台
前台是靜態檔，沒有建置步驟。把網站根目錄（排除 `worker/`、`.git`、`node_modules`、`package-lock.json`）上傳到 Cloudflare Pages 專案 `message-reader`，正式網址是 https://message-reader.pages.dev/ 。

GitHub Pages 用獨立的 `redirect` 分支（不要把轉址頁提交到 `main`）：只含轉址用的 `index.html`、`404.html`、自毀 `sw.js` 與 `.nojekyll`。Pages 來源設成 `redirect` 分支的 `/`，舊網址會轉到對應的 pages.dev 路徑並保留 query 與 hash。

## Word 輸出：信息綱目範例格式（v0.10.0）
綱目文件按「存 Word」會問要用哪一種格式：「網站格式（三色）」或「信息綱目範例格式」。
範例格式用 `templates/lsm-outline.docx`（使用者提供的「信息綱目格式書寫範例.docx」，內文換成 `{{body}}`）當底稿，
用 docx 的 `patchDocument` 填入段落，套範例的段落樣式 01～13：編號 壹→一→1→a→(一)→(1)→(a)，編號後全形空白，出處前「—」，經文一節一行「太1:14 ⇥ 經文」。

## v0.14.0：英文介面、語言切換
- 介面有繁體中文與英文。沒有手動選過時，看系統「首選」語言 `navigator.languages[0]`（沒有時用 `navigator.language`）：zh 開頭（zh、zh-TW、zh-HK、zh-CN…）用繁中，其他用英文。
- 頁首「中 / EN」按鈕切換；選擇存在 localStorage `mr.lang`，之後優先用記住的選擇。首頁、閱讀頁就地換語言，不必重新載入。
- 只翻譯介面文字（按鈕、標題、說明、提示、錯誤訊息、aria-label、title、placeholder）；文件內容、標題、頁籤名稱、附上的恢復本經文、匯出的 Word／TXT、傳到 LINE 的圖卡都不翻譯。書架上存的「檔案類型」「來源」仍是中文資料，只在顯示時翻成英文。
- 字典在 `js/i18n.js`（鍵＝中文原文，`t('中文')` 取目前語言）；新增介面文字時要同時加英文。
- 測試：`node --test tests/*.test.mjs`（每一句 `t()` 都有英文、語言判斷規則）；`python3 tests/i18n-browser.py`（Playwright：系統語言、切換、記住選擇、390px 不左右捲）。

## v0.13.0：更新內容，連結不變
- 已經分享出去的文件，可以換成新的內容，分享連結不變，別人重新打開就是新的。
- 首頁再放同一個檔案（同檔名；或同標題、已分享的文件）：會先問「要更新原來那一份嗎？」，按確定就更新原來的文件；同一個網址直接更新。
- 閱讀頁「⋯ → 更新內容（連結不變）」、書架的「↻ 更新」：
  - 用最新規則重新整理（用存在這台裝置的原檔，或重新讀網址）
  - 換一個檔案、換網址、貼上新文字
- 原始檔案存在這台裝置（IndexedDB mr-sources，60MB 以內）；較早整理的文件沒有存原檔，再選一次同一個檔案就好。
- 設定不分享的頁籤、自己改過的標題會保留。

## v0.12.2
- 照片解析度跟原檔一樣：照 PDF 裏原圖的像素密度只切那一塊（不再先把整頁縮成 2000px 再切）；Word 裏的圖原封不動放進來，只有超過 2.9MB 才壓縮

## v0.12.1
- 新增：聯絡資訊用小字列出；斷句原則（被換行切開的句子接回去）
- 修正：網址把整行字拉開（兩端對齊遇到不能斷的長網址）；括號被換行切成三段（見上面「括號原則」）；「全部」頁籤選到時字看不見；長網址把頁面撐寬、可以往右拉出邊界（頁籤列改成只捲自己，整頁不再左右捲）
- 新增：網址、Email 可以點

## 照片與圖片（v0.12.0）

- PDF：找出頁面上的照片、圖表（記下每張圖在頁面上的位置），切成 JPEG，放在原來的段落後面；圖下方緊貼的短字當作圖片說明，不再混進內文。
- Word：取出文件裏的圖片（word/media），放在原來那一段後面。
- 文字裏用一行 `![說明](mr:雜湊)` 表示一張圖；圖存在這台裝置（IndexedDB），分享時先傳到後端 `PUT /api/images/雜湊`，別人用 `/i/雜湊` 讀（照內容的 SHA-256 命名，同一張圖只存一次）。
- 點圖片可以放大；匯出 Word 會帶圖，TXT 寫成「［圖：說明］」。
- 上方的功能鈕改成小圖示（編輯、複製文字、複製網址、分享到 LINE、存檔選單）；頁籤列改成海軍藍底、金線、襯線字，比較顯眼。

## 頁籤（v0.11.0）
長的檔案（例如台中市召會週訊、週二禱告事奉交通事項）匯入時依副標題自動分頁籤，整份還是一個連結。
- 文字格式：一行 `@@ 短名` 是一個頁籤的開頭；之前的幾行是文件抬頭（顯示在頁籤列上面）。頁籤裏第一個 `## ` 是完整標題，`### ` 是小標題（頁籤上方的小目錄）。
- 判斷順序（`js/tabs.js` detectTabs）：①週訊固定欄名（全地開展、生命讀經問答、讀經、水流交通、專項報導、召會生活、報告事項、禱告事項、人數統計）②綱目大點（壹貳叁；只在 8000 字以上或夾著統計表的文件）③表格前的「…統計」標題 ④PDF 字級比內文大 1.3 倍的短標題。PDF 的字級從 pdf.js 取得（`sources.js` pdfPage）。
- 數字表格（`js/pdf-table.js`）：依文字座標重建成 Markdown 表格（`| 大區 | 主日 | … |`）。橫向指標表轉成一列一個大區；分欄名冊（區名＋7 個數字、直排大區名、小計）攤平成一張表。閱讀頁點表頭排序，小計／合計留在最下面，可以隱藏。
- 網址：`#t=頁籤名`；段落連結 `#T2-O3`。複製網址時若正在看某個頁籤，會帶上頁籤。
- 不分享的頁籤：上傳者在 ⚙ 頁籤設定取消勾選。後端（Worker 1.2.0）公開的 `text` 拿掉這些頁籤；`full`（全文）與 `hidden` 只給上傳者本人（LINE 登入或帶修改鑰匙）。
- 存 Word／PDF：每個頁籤一章、從新的一頁開始；存 PDF（列印）時自動印出全部頁籤。
