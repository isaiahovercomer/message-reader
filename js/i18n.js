// 介面語言：繁體中文／英文。只翻譯介面文字（按鈕、標題、說明、提示、錯誤訊息），文件內容不翻譯。
// 沒有手動選過：看系統「首選」語言 navigator.languages[0]（沒有時用 navigator.language），zh 開頭用繁中，其他用英文。
// 手動切換後記在 localStorage（mr.lang），之後優先用記住的選擇。
export const LANG_KEY = 'mr.lang';

/** 系統首選語言 → 'zh' 或 'en' */
export function detectLang(nav) {
  const first = (nav && nav.languages && nav.languages[0]) || (nav && nav.language) || '';
  return String(first).toLowerCase().startsWith('zh') ? 'zh' : 'en';
}
/** 記住的選擇優先，沒有才看系統語言 */
export function pickLang(stored, nav) {
  return stored === 'zh' || stored === 'en' ? stored : detectLang(nav);
}
const readStored = () => { try { return localStorage.getItem(LANG_KEY); } catch { return null; } };

let lang = pickLang(readStored(), globalThis.navigator);
export const getLang = () => lang;
export function setLang(l) {
  lang = l === 'en' ? 'en' : 'zh';
  try { localStorage.setItem(LANG_KEY, lang); } catch {}
  applyStatic();
  return lang;
}

/** 中文原文 → 英文；找不到英文就用中文。{name} 換成 vars.name */
export function t(zh, vars) {
  let s = lang === 'en' && Object.prototype.hasOwnProperty.call(EN, zh) ? EN[zh] : zh;
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
  return s;
}

/** 書架上「檔案類型」與「來源」存的是中文資料，只在顯示時翻成英文 */
export function kindLabel(k) {
  const s = String(k || '');
  if (lang !== 'en') return s;
  let m;
  if ((m = s.match(/^PDF（(\d+) 頁 OCR）$/))) return `PDF (${m[1]} pages OCR)`;
  if ((m = s.match(/^圖片 (\d+) 張（OCR）$/))) return `${m[1]} images (OCR)`;
  if ((m = s.match(/^(\d+) 個檔案$/))) return `${m[1]} files`;
  return Object.prototype.hasOwnProperty.call(KIND_EN, s) ? KIND_EN[s] : s;
}
const KIND_EN = {
  '圖片（OCR）': 'Image (OCR)', '網頁檔': 'Web page file', '網址': 'Web address', '貼上的文字': 'Pasted text',
  '分享連結': 'Shared link', '我的文件': 'My document', '別人分享的連結': 'A link someone shared', 'LINE 帳號': 'LINE account',
};

/** index.html 裏固定的文字：data-i18n 放中文原文，切換時換成目前語言 */
export function applyStatic(root = globalThis.document) {
  if (!root || !root.documentElement) return;
  root.documentElement.lang = lang === 'en' ? 'en' : 'zh-Hant';
  root.querySelectorAll('[data-i18n]').forEach(n => { n.textContent = t(n.dataset.i18n); });
  root.querySelectorAll('[data-date]').forEach(n => { n.textContent = lang === 'en' ? ` (${n.dataset.date})` : `（${n.dataset.date}）`; });
  if (root.title === '主恢復信息文字閱讀' || root.title === EN['主恢復信息文字閱讀']) root.title = t('主恢復信息文字閱讀');
  root.querySelectorAll('[data-lang-toggle]').forEach(b => {
    b.setAttribute('aria-label', '切換語言 / Switch language');
    b.title = lang === 'en' ? 'Switch to Chinese' : '切換成英文';
    b.dataset.lang = lang;
  });
}

/* ---------- 英文字典（鍵＝中文原文） ---------- */
export const EN = {
  // 頁首、頁尾、網頁標題
  '主恢復信息文字閱讀': 'Recovery Message Reader',
  '網頁總覽': 'All sites',
  '載入中…': 'Loading…',

  // 首頁
  '信息文字閱讀': 'Message Reader',
  '把信息變成好讀的頁面': 'Turn messages into easy-to-read pages',
  '放進 PDF、Word、TXT、照片或網址，系統會去掉原本的格式，照 LSM 綱目的規則重新排版：大點、中點、小點分層縮排，經節出處用暗紅色，字可以放大縮小。':
    'Add a PDF, Word file, TXT, photo, or web address. The original formatting is removed and the text is laid out again following LSM outline rules: main points, points, and sub-points are indented by level, verse references are dark red, and the text size can be adjusted.',
  '1. 選擇檔案': '1. Choose a file',
  '點這裏選檔案，或把檔案拖進來': 'Tap here to choose a file, or drag files in',
  'PDF、Word（.docx）、TXT、網頁檔、照片都可以。掃描的 PDF 和照片會自動用 OCR 認字，全部在你的手機或電腦上處理，不會上傳。':
    'PDF, Word (.docx), TXT, web page files, and photos all work. Scanned PDFs and photos are read with OCR automatically. Everything is processed on your phone or computer and nothing is uploaded.',
  '2. 或貼上網址': '2. Or paste a web address',
  '讀取': 'Load',
  '例如生命讀經網頁。從網址讀的信息可以把連結分享給別人。': 'For example, a Life-study web page. Messages loaded from a web address can be shared with others by link.',
  '3. 或直接貼上文字': '3. Or paste the text',
  '把信息全文貼在這裏…': 'Paste the full text of the message here…',
  '整理成閱讀頁': 'Make a reading page',
  '處理中…': 'Working…',
  '我的書架': 'My Shelf',
  '安裝到手機主畫面': 'Add to Home Screen',
  '請先貼上文字': 'Please paste some text first',
  '還沒有信息。整理好的信息會存在這台裝置上，下次可以直接打開。': 'No messages yet. Messages you prepare are saved on this device so you can open them again next time.',
  '用 LINE 登入，換手機或電腦也看得到、改得了自己的文件。': 'Log in with LINE to see and edit your documents on other phones and computers.',
  '綱目': 'Outline',
  '信息': 'Message',
  '・☁︎ 已存到我的 LINE 帳號': ' · ☁︎ Saved to my LINE account',
  '編輯「{title}」': 'Edit “{title}”',
  '✎ 編輯': '✎ Edit',
  '更新「{title}」的內容，連結不變': 'Update the content of “{title}” (the link stays the same)',
  '↻ 更新': '↻ Update',
  '唯讀': 'Read-only',
  '從書架刪除': 'Remove from shelf',
  '刪除': 'Delete',
  '從書架刪除「{title}」？\n分享出去的連結也會失效，其他裝置的書架也會拿掉。': 'Remove “{title}” from your shelf?\nThe shared link will stop working, and it will also be removed from your shelf on other devices.',
  '從書架刪除「{title}」？': 'Remove “{title}” from your shelf?',
  '雲端刪除失敗，稍後再試': 'Could not delete it from the cloud. Please try again later.',
  '處理失敗，請再試一次。': 'Something went wrong. Please try again.',
  '讀取網頁內容…': 'Loading the web page…',
  '讀取檔案…': 'Reading the file…',
  '{n} 個檔案': '{n} files',
  '整理排版…': 'Laying out the text…',
  '沒有讀到文字。若是掃描檔或照片，請確認字清楚。': 'No text was found. If this is a scan or a photo, make sure the text is clear.',
  '（已經分享出去）': ' (already shared)',
  '書架上已經有「{title}」{shared}。\n\n要用這次的內容更新原來那一份嗎？分享出去的連結不變，別人打開就是新的內容。\n\n按「取消」＝另存成一份新的文件。':
    '“{title}”{shared} is already on your shelf.\n\nUpdate that copy with this content? The shared link stays the same, and others will see the new content when they open it.\n\nChoose “Cancel” to save it as a new document instead.',
  '已更新內容，分享連結不變': 'Content updated. The shared link is unchanged.',

  // LINE 登入
  '已登入': 'Logged in',
  '已用 LINE 登入。你上傳的文件會存在這個帳號，換裝置登入也能編輯。': 'Logged in with LINE. Documents you upload are saved to this account, so you can edit them after logging in on another device.',
  '登出': 'Log out',
  '登入': 'Log in',
  'LINE 登入': 'Log in with LINE',
  'LINE 登入失敗': 'LINE login failed',
  '已登出': 'Logged out',
  '已登入：{name}': 'Logged in: {name}',
  'LINE 登入已過期，請重新登入': 'Your LINE login has expired. Please log in again.',
  'LINE 登入還在設定中，請稍後再試': 'LINE login is still being set up. Please try again later.',
  '沒有拿到 LINE 登入資料，請再試一次': 'LINE login data was not received. Please try again.',

  // 分享連結
  '這個分享連結打不開（可能被截斷了）。請對方重新複製一次連結。': 'This shared link cannot be opened (it may have been cut off). Please ask the sender to copy the link again.',
  '讀取分享的信息…': 'Loading the shared message…',
  '找不到這份分享的信息（可能已被刪除）。': 'This shared message could not be found (it may have been deleted).',
  '分享的信息暫時讀不到，請確認網路後重新打開連結。': 'The shared message cannot be loaded right now. Check your connection and open the link again.',

  // 閱讀頁
  '書架上找不到這一篇': 'This message is not on your shelf',
  '從雲端讀取最新內容…': 'Loading the latest content from the cloud…',
  '雲端讀不到這一篇，請確認網路': 'Could not load this message from the cloud. Please check your connection.',
  '← 書架': '← Shelf',
  '別人分享的，只能閱讀': 'Shared by someone else; read-only',
  '編輯、複製、分享與存檔': 'Edit, copy, share, and save',
  '編輯': 'Edit',
  '複製文字': 'Copy text',
  '複製網址': 'Copy link',
  '分享到 LINE': 'Share to LINE',
  '存檔（TXT、Word、PDF）': 'Save (TXT, Word, PDF)',
  '存檔': 'Save',
  '存 TXT': 'Save as TXT',
  '存 Word': 'Save as Word',
  '存 PDF': 'Save as PDF',
  'Word 要用哪一種格式？': 'Which Word format?',
  '網站格式（三色）': 'Site format (three colors)',
  '信息綱目範例格式': 'Message outline template format',
  '頁籤': 'Tabs',
  '來源：': 'Source: ',
  '正在附上恢復本經文…': 'Adding Recovery Version verses…',
  '經文暫時讀不到（網路或經文資料連不上），稍後重新打開即可。': 'The verses cannot be loaded right now (no connection to the network or the verse data). Open the page again later.',
  '已複製這一段的連結': 'Link to this section copied',
  '放大的圖片': 'Enlarged image',
  '頁籤設定': 'Tab settings',
  '分享時要顯示哪些頁籤？': 'Which tabs should be shown when sharing?',
  '取消勾選的頁籤只有你自己看得到；別人打開分享連結或 LINE 圖卡都看不到，也不會存到分享的內容裏。':
    'Unchecked tabs are visible only to you. Others will not see them through the shared link or the LINE card, and they are not saved in the shared content.',
  '要改頁籤名稱、加頁籤或合併：按「✎ 編輯」，頁籤名稱可以直接改；在「這一段是」選「頁籤」就從那一段開始新的頁籤。':
    'To rename, add, or merge tabs, tap “✎ Edit”. Tab names can be edited directly; choose “Tab” under “This paragraph is” to start a new tab from that paragraph.',
  '取消': 'Cancel',
  '儲存': 'Save',
  '至少要分享一個頁籤': 'At least one tab must be shared',
  '已設定：{tabs} 不分享': 'Set: {tabs} will not be shared',
  '全部頁籤都會分享': 'All tabs will be shared',
  '閱讀工具': 'Reading tools',
  '字變小': 'Smaller text',
  '字變大': 'Larger text',
  '切換字型': 'Switch typeface',
  '切換繁簡': 'Switch Traditional/Simplified Chinese',
  '切換底色': 'Switch background color',
  '底色': 'Theme',
  '回到最上面': 'Back to top',
  '更多功能': 'More options',
  '排版': 'Layout',
  '行距': 'Line spacing',
  '緊': 'Tight',
  '中': 'Normal',
  '鬆': 'Loose',
  '綱目附經文（恢復本，一節一行）': 'Add verses to outlines (Recovery Version, one verse per line)',
  '附上': 'Add',
  '不附': 'Don’t add',
  '職事用字（着、裏、甚麼…）': 'Ministry wording (着, 裏, 甚麼…)',
  '套用': 'Apply',
  '照原文': 'As written',
  '編輯文字': 'Edit text',
  '更新內容（連結不變）': 'Update content (same link)',
  '下載閱讀頁（HTML）': 'Download reading page (HTML)',
  '列印': 'Print',
  '其他分享方式…': 'Other ways to share…',
  '關閉': 'Close',
  '字體 {size}px': 'Text size {size}px',
  '米白紙': 'Ivory paper',
  '純白': 'White',
  '護眼黃': 'Soft yellow',
  '夜間': 'Night',
  '已複製全文': 'Full text copied',
  '複製失敗': 'Copy failed',
  '已存成 TXT': 'Saved as TXT',
  '正在產生這份文件的連結…': 'Creating a link for this document…',
  '分享主機暫時連不上，而這一篇又太長放不進連結。請稍後再試，或改用「存 Word」「存 PDF」把檔案傳給對方。':
    'The sharing server cannot be reached right now, and this message is too long to fit in a link. Please try again later, or use “Save as Word” or “Save as PDF” and send the file instead.',
  '分享主機暫時連不上，請稍後再試，或改用「存 Word」「存 PDF」。': 'The sharing server cannot be reached right now. Please try again later, or use “Save as Word” or “Save as PDF”.',
  '已複製：標題、空一行、網址': 'Copied: title, a blank line, and the link',
  '正在產生 Word…': 'Creating the Word file…',
  '已存成 Word': 'Saved as Word',
  'Word 匯出失敗：': 'Word export failed: ',
  '在列印畫面用兩指放大預覽，再按分享存到「檔案」': 'On the print screen, pinch to enlarge the preview, then tap Share and save to Files',
  '在列印視窗的「目的地」選「儲存為 PDF」': 'In the print dialog, set the destination to “Save as PDF”',
  '這是別人分享的信息，只有原本上傳的人可以編輯': 'This message was shared by someone else. Only the person who uploaded it can edit it.',
  '已儲存': 'Saved',
  '只有原本上傳的人可以更新內容': 'Only the person who uploaded it can update the content',
  '更新內容': 'Update content',
  '分享出去的連結不變，別人重新打開就是新的內容。': 'The shared link stays the same; others will see the new content when they open it again.',
  '這份文件還沒分享出去；更新後還是同一份文件。': 'This document has not been shared yet; after updating, it is still the same document.',
  '設定不分享的頁籤會保留。': ' Tabs set as not shared will stay that way.',
  '用最新規則重新整理': 'Re-process with the latest rules',
  '重新讀取網址': 'Reload the web address',
  '用原本貼上的文字': 'Use the text originally pasted',
  '用原本的檔案：': 'Use the original file: ',
  '換一個檔案（PDF、Word、TXT、照片）': 'Use a different file (PDF, Word, TXT, photo)',
  '或貼上網址 https://…': 'Or paste a web address https://…',
  '或直接貼上文字': 'Or paste the text',
  '把新的全文貼在這裏…': 'Paste the new full text here…',
  '用這段文字更新': 'Update with this text',
  '這份文件的原檔沒有存在這台裝置上（較早整理的文件、或在別的裝置上傳的）。請再選一次原檔：同一個檔案放進來，照片、排版都會用最新的規則重新整理。':
    'The original file for this document is not stored on this device (it was prepared earlier or uploaded on another device). Please choose the original file again; the photos and layout will be re-processed with the latest rules.',
  '由「主恢復信息文字閱讀」整理': 'Prepared with Recovery Message Reader',
  '・來源：': ' · Source: ',
  'iPhone／iPad：請用 Safari 打開這個網頁，點下方的「分享」按鈕，再選「加入主畫面」。': 'iPhone/iPad: Open this page in Safari, tap the Share button at the bottom, then choose “Add to Home Screen”.',
  'Android：請點瀏覽器右上角「⋮」選單，再選「安裝應用程式」或「加到主畫面」。電腦版 Chrome：網址列右邊的安裝圖示。':
    'Android: Tap the “⋮” menu at the top right of the browser, then choose “Install app” or “Add to Home screen”. Chrome on a computer: use the install icon at the right of the address bar.',
  '無法開啟 LINE 分享': 'Cannot open LINE sharing',
  '請關閉後從 LINE 重新開啟一次。': 'Please close this page and open it again from LINE.',

  // 頁籤、表格、圖片（render.js、tab-ui.js）
  '全部': 'All',
  '不分享': 'Not shared',
  '頁籤設定：分享時要不要顯示': 'Tab settings: choose whether each tab is shown when sharing',
  '這個頁籤的段落': 'Sections in this tab',
  '隱藏小計、合計（共 {n} 列）': 'Hide subtotals and totals ({n} rows)',
  '複製這一段的連結': 'Copy a link to this section',
  '文件裏的圖片': 'Image in the document',

  // 目錄（outline-nav.js）
  '綱目導覽': 'Outline navigation',
  '目錄': 'Contents',
  '關閉目錄': 'Close contents',
  '綱目目錄': 'Outline contents',
  '大點': 'Main point',
  '中點': 'Point',

  // 編輯（editor.js）
  '編輯文件': 'Edit document',
  '文件標題': 'Document title',
  '編輯工具': 'Editing tools',
  '復原': 'Undo',
  '↶ 復原': '↶ Undo',
  '重做': 'Redo',
  '↷ 重做': '↷ Redo',
  '粗體': 'Bold',
  '螢光標示': 'Highlight',
  '標示': 'Highlight',
  '清除格式': 'Clear formatting',
  '這一段是': 'This paragraph is',
  '段落類型': 'Paragraph type',
  '（選擇）': '(Choose)',
  '大點　壹': 'Main point  壹',
  '中點　一': 'Point  一',
  '小點　1': 'Sub-point  1',
  '細點　a': 'Minor point  a',
  '第五層　i': 'Fifth level  i',
  '一般文字': 'Normal text',
  '小標題': 'Subheading',
  '頁籤（從這裏開始新的頁籤）': 'Tab (start a new tab here)',
  '全文重新編號': 'Renumber the whole text',
  '重新編號': 'Renumber',
  '尋找取代': 'Find and replace',
  '純文字模式': 'Plain text mode',
  '純文字': 'Plain text',
  '尋找': 'Find',
  '取代為': 'Replace with',
  '下一個': 'Next',
  '全部取代': 'Replace all',
  '直接點文字修改。按 Enter 從游標處分成兩段；在一段的開頭按退格鍵，就接回上一段。改段落類型：先點那一段，再從「這一段是」選。':
    'Tap the text to edit it. Press Enter to split the paragraph at the cursor; press Backspace at the start of a paragraph to join it to the previous one. To change a paragraph’s type, tap it first, then choose from “This paragraph is”.',
  '純文字模式請直接在行首打編號；或切回排版畫面再選': 'In plain text mode, type the number at the start of the line, or switch back to the formatted view to choose',
  '請先點一下要改的那一段': 'Tap the paragraph you want to change first',
  '這一段不能改類型': 'The type of this paragraph cannot be changed',
  '已加上頁籤；頁籤名稱可以直接改': 'Tab added; you can edit the tab name directly',
  '找到 {n} 處': '{n} found',
  '還沒儲存，確定不要這些修改？': 'You have unsaved changes. Discard them?',
  '內容是空的，不能儲存': 'The content is empty and cannot be saved',
  '沒有可以復原的': 'Nothing to undo',
  '沒有可以重做的': 'Nothing to redo',
  '已重新編號': 'Renumbered',
  '找不到了': 'No more matches',
  '找不到「{q}」': '“{q}” not found',
  '已取代 {n} 處': '{n} replaced',

  // 讀檔（sources.js、docx-read.js）
  '無法載入 PDF 元件': 'Could not load the PDF component',
  '無法載入 PDF 元件，請檢查網路': 'Could not load the PDF component. Please check your connection.',
  '第一次辨識要先下載辨識模型（約 45MB），請稍候；之後就不用再下載。': ' The first time, the recognition model (about 45 MB) needs to be downloaded. Please wait; it won’t need to be downloaded again.',
  '讀取第 {i}／{n} 頁': 'Reading page {i}/{n}',
  '第 {i}／{n} 頁是掃描圖，用 OCR 辨識中…': 'Page {i}/{n} is a scanned image; recognizing text with OCR…',
  '讀取 Word 檔': 'Reading the Word file',
  '舊版 Word（.doc）讀不到，請在 Word 另存成 .docx 或 PDF 再選一次。': 'Older Word files (.doc) cannot be read. Please save it as .docx or PDF in Word and choose it again.',
  '用 OCR 辨識圖片文字…': 'Recognizing text in the image with OCR…',
  '不支援「.{ext}」檔。可以用 PDF、Word（.docx）、TXT、圖片或網頁檔。': '“.{ext}” files are not supported. You can use PDF, Word (.docx), TXT, images, or web page files.',
  '辨識第 {i}／{n} 張圖片…': 'Recognizing image {i}/{n}…',
  '網址格式不對，請貼上以 https:// 開頭的完整網址。': 'That web address is not valid. Please paste a full address starting with https://.',
  '只能讀 http 或 https 的網址。': 'Only http or https addresses can be read.',
  '讀不到這個網址（{status}）。可以把網頁另存成檔案，或複製全文貼上。': 'Could not load this address ({status}). You can save the page as a file, or copy and paste the full text.',
  '這個網址讀不到文字內容。': 'No text could be read from this address.',
  '這不是有效的 Word 檔（.docx）': 'This is not a valid Word file (.docx)',
  'Word 檔的壓縮格式不支援': 'The compression format of this Word file is not supported',
  '這個瀏覽器不能直接讀 Word 檔，請另存成 PDF 再上傳': 'This browser cannot read Word files directly. Please save it as a PDF and upload it again.',
  '讀不到 Word 檔的內容': 'Could not read the contents of the Word file',

  // 匯出（export.js）
  'Word 匯出元件載入失敗，請確認網路後再按一次': 'Could not load the Word export component. Check your connection and try again.',
  'Word 匯出元件沒有載好，請重新整理頁面後再試': 'The Word export component did not load. Please reload the page and try again.',
  '範例格式檔載入失敗，請確認網路後再按一次': 'Could not load the template file. Check your connection and try again.',

  // LINE 分享頁（liff-share.js；傳出去的圖卡內容不翻譯）
  'LINE 元件載入失敗，請確認網路': 'Could not load the LINE component. Please check your connection.',
  '準備 LINE 圖卡…': 'Preparing the LINE card…',
  '分享到 LINE｜': 'Share to LINE | ',
  '按下面的按鈕，選擇要傳給哪些群組或朋友（可以選好幾個）。': 'Tap the button below and choose the groups or friends to send to (you can choose several).',
  '選擇群組或朋友並傳送': 'Choose groups or friends and send',
  '先開啟閱讀': 'Open and read first',
  '這裏不能開啟 LINE 的群組選單，請用手機的 LINE 打開這個連結。': 'The LINE group picker cannot be opened here. Please open this link in LINE on your phone.',
  '已傳送圖卡。': 'Card sent.',
  '已傳送到 LINE': 'Sent to LINE',
  '沒有傳送（已取消）。': 'Not sent (canceled).',
  '傳送失敗：': 'Sending failed: ',
  '圖卡預覽': 'Card preview',
};
