// 主恢復信息文字閱讀：首頁（匯入）＋閱讀頁（排版、字體大小、繁簡、底色、目錄、校對、下載）
import { VERSION } from './version.js';
import { readFile, readImages, readUrl, readPasted } from './sources.js';
import { detectMode, guessTitle, buildBlocks, buildDocBlocks, blocksToPlain } from './build.js';
import { detectTabs, splitTabs, isTabLine, tabNames } from './tabs.js';
import { hydrateImages } from './images.js';
import { saveSource, getSource, dropSource } from './src-store.js';
import { ALL, tabFromHash, rememberTab, rememberedTab, tabBarHtml, tabTocHtml, sortTable, onSwipe } from './tab-ui.js';
import { renderBlocks } from './render.js';
import { loadOpenCC, s2t, t2s, ministryWording } from './text.js';
import { mountOutlineNav } from './outline-nav.js';
import { attachVerses } from './verses.js';
import { autoOutline } from './outline-auto.js';
import { LIFF_ID, liffShareUrl, liffShareFlow } from './liff-share.js';
import { shareLink, shareText, lineShareUrl, unpackDoc, fetchShared, publishDoc, docLink, api } from './share.js';
import { currentUser, startLogin, completeLogin, logout, dropSession } from './auth.js';
import { t, t as i18nT, getLang, setLang, kindLabel, applyStatic } from './i18n.js';

const $ = (s, el = document) => el.querySelector(s);
const main = $('#main');
document.querySelectorAll('.ver-num').forEach(n => { n.textContent = 'v' + VERSION; });
applyStatic();

/* ---------- 本機儲存（書架、閱讀設定） ---------- */
const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } },
};
const LIB = 'mr.library.v1', PREF = 'mr.prefs.v1';
const library = () => LS.get(LIB, []);
const saveLibrary = list => LS.set(LIB, list);
const findDoc = id => library().find(d => d.id === id);
function putDoc(doc) {
  const list = library().filter(d => d.id !== doc.id);
  list.unshift(doc);
  if (!saveLibrary(list.slice(0, 200))) {
    // 空間滿了：拿掉最舊的再試
    let l = list; while (l.length > 1 && !saveLibrary(l)) l = l.slice(0, -1);
  }
}
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

const prefs = Object.assign({ size: 19, font: 'serif', script: 't', theme: 'paper', wording: true, lh: 1.85, verses: true }, LS.get(PREF, {}));
const savePrefs = () => LS.set(PREF, prefs);
function applyPrefs() {
  const r = document.documentElement;
  r.style.setProperty('--read-size', prefs.size + 'px');
  r.style.setProperty('--read-lh', prefs.lh);
  r.dataset.theme = prefs.theme;
  r.dataset.font = prefs.font;
  const tc = { paper: '#2F3343', white: '#2F3343', sepia: '#5B4636', night: '#15171C' }[prefs.theme] || '#2F3343';
  $('meta[name="theme-color"]').setAttribute('content', tc);
}
applyPrefs();

/* ---------- 小工具 ---------- */
function toast(msg) {
  let t = $('#toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.setAttribute('role', 'status'); document.body.append(t); }
  t.textContent = msg; t.classList.add('on');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('on'), 2200);
}
async function copyText(s) {
  try { await navigator.clipboard.writeText(s); return true; }
  catch {
    const ta = document.createElement('textarea'); ta.value = s; document.body.append(ta); ta.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch {} ta.remove(); return ok;
  }
}
function download(name, text, type = 'text/plain;charset=utf-8') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; document.body.append(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
const safeName = s => String(s || '信息').replace(/[\\/:*?"<>|#&'%]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60) || '信息';
// 閱讀頁上方的小圖示（線條、跟着文字顏色）
const svg = d => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const IC = {
  edit: svg('<path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/>'),
  copy: svg('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>'),
  link: svg('<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>'),
  line: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M12 3C6.5 3 2 6.6 2 11c0 3.9 3.5 7.2 8.3 7.9.3.1.8.2.9.5.1.3.1.7 0 1l-.1.9c0 .3-.2 1 .9.5s5.9-3.5 8.1-6C21.5 14.2 22 12.7 22 11c0-4.4-4.5-8-10-8z"/><text x="12" y="13.6" text-anchor="middle" font-size="5.2" font-weight="800" font-family="Arial, sans-serif" fill="#06C755">LINE</text></svg>',
  save: svg('<path d="M12 4v11"/><path d="M7 10l5 5 5-5"/><path d="M5 20h14"/>'),
};
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const showTitle = t => (prefs.wording ? ministryWording(String(t || '')).text : String(t || ''));
const isMobile = () => /android|iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isAppleMobile = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
/** 能不能編輯：只有原本上傳（匯入）的人；從分享連結打開的只能閱讀 */
const isReceived = d => !!(d && (d.received || d.kind === '分享連結' || (d.share && !d.share.key)));
const canEdit = d => !!(d && (d.owned || !isReceived(d)));   // 登入的上傳者本人（owned）在任何裝置都能編輯
const fmtDate = t => { const d = new Date(t); return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`; };

/* ---------- 路由：?doc=ID 讀書架上的一篇；?url=網址 直接讀網頁；其他＝首頁 ---------- */

/* ================= 首頁 ================= */
function showHome() {
  document.body.className = 'home';
  document.title = t('主恢復信息文字閱讀');
  main.innerHTML = `
  <section class="hero">
    <div class="hero-logo" aria-hidden="true"></div>
    <p class="kicker">${t('信息文字閱讀')}</p>
    <h1>${t('把信息變成好讀的頁面')}</h1>
    <p class="lead">${t('放進 PDF、Word、TXT、照片或網址，系統會去掉原本的格式，照 LSM 綱目的規則重新排版：大點、中點、小點分層縮排，經節出處用暗紅色，字可以放大縮小。')}</p>
  </section>

  <section class="card">
    <h2 class="sec">${t('1. 選擇檔案')}</h2>
    <label class="drop" id="drop">
      <input type="file" id="file" accept=".pdf,.docx,.doc,.txt,.md,.html,.htm,image/*,application/pdf" multiple hidden>
      <b>${t('點這裏選檔案，或把檔案拖進來')}</b>
      <span class="hint">${t('PDF、Word（.docx）、TXT、網頁檔、照片都可以。掃描的 PDF 和照片會自動用 OCR 認字，全部在你的手機或電腦上處理，不會上傳。')}</span>
    </label>
  </section>

  <section class="card">
    <h2 class="sec">${t('2. 或貼上網址')}</h2>
    <form id="urlform" class="row">
      <input type="url" id="url" placeholder="https://…" inputmode="url" autocomplete="off" required>
      <button class="btn primary" type="submit">${t('讀取')}</button>
    </form>
    <p class="hint">${t('例如生命讀經網頁。從網址讀的信息可以把連結分享給別人。')}</p>
  </section>

  <section class="card">
    <details id="pastebox">
      <summary class="sec">${t('3. 或直接貼上文字')}</summary>
      <textarea id="paste" rows="8" placeholder="${t('把信息全文貼在這裏…')}"></textarea>
      <button class="btn primary" id="pastego" type="button">${t('整理成閱讀頁')}</button>
    </details>
  </section>

  <div id="prog" class="prog" hidden><i class="spin" aria-hidden="true"></i><span id="progtext">${t('處理中…')}</span><div class="bar"><i id="progbar"></i></div></div>

  <section class="card shelf">
    <h2 class="sec">${t('我的書架')}</h2>
    <div id="shelf"></div>
  </section>

  <section class="install-wrap">
    <button class="btn" id="install" type="button">${t('安裝到手機主畫面')}</button>
    <p class="hint" id="installhint" hidden></p>
  </section>`;
  paintShelf();
  if (currentUser()) syncCloud().then(() => { if (document.body.classList.contains('home')) paintShelf(); });
  const fileIn = $('#file'), drop = $('#drop');
  fileIn.addEventListener('change', () => { if (fileIn.files.length) importFiles([...fileIn.files]); fileIn.value = ''; });
  drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer.files.length) importFiles([...e.dataTransfer.files]); });
  $('#urlform').addEventListener('submit', e => { e.preventDefault(); importUrl($('#url').value); });
  $('#pastego').addEventListener('click', () => {
    const t = $('#paste').value.trim();
    if (!t) return toast(i18nT('請先貼上文字'));
    finishImport(readPasted(t), { source: '貼上的文字', src: { kind: 'text', text: t } });
  });
  setupInstall();
}

function paintShelf() {
  const el = $('#shelf'); if (!el) return;
  const list = library();
  if (!list.length) { el.innerHTML = `<p class="hint">${t('還沒有信息。整理好的信息會存在這台裝置上，下次可以直接打開。')}${currentUser() ? '' : t('用 LINE 登入，換手機或電腦也看得到、改得了自己的文件。')}</p>`; return; }
  el.innerHTML = list.map(d => `
    <div class="shelf-item">
      <a href="?doc=${encodeURIComponent(d.id)}"><b>${esc(showTitle(d.title))}</b>
      <small class="hint">${esc(kindLabel(d.kind))}・${t(d.mode === 'outline' ? '綱目' : '信息')}・${fmtDate(d.updated || d.created)}${d.owned ? t('・☁︎ 已存到我的 LINE 帳號') : ''}</small></a>
      ${canEdit(d) ? `<a class="xbtn" href="?doc=${encodeURIComponent(d.id)}&edit=1" aria-label="${esc(t('編輯「{title}」', { title: showTitle(d.title) }))}">${t('✎ 編輯')}</a><a class="xbtn" href="?doc=${encodeURIComponent(d.id)}&replace=1" aria-label="${esc(t('更新「{title}」的內容，連結不變', { title: showTitle(d.title) }))}">${t('↻ 更新')}</a>` : `<span class="ro hint">${t('唯讀')}</span>`}
      <button class="xbtn" data-del="${esc(d.id)}" type="button" aria-label="${t('從書架刪除')}">${t('刪除')}</button>
    </div>`).join('');
  el.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', () => {
    const d = findDoc(b.dataset.del);
    if (!d) return;
    const online = d.share && d.share.id && (d.owned || d.share.key);
    if (!confirm(t(online ? '從書架刪除「{title}」？\n分享出去的連結也會失效，其他裝置的書架也會拿掉。' : '從書架刪除「{title}」？', { title: d.title }))) return;
    saveLibrary(library().filter(x => x.id !== d.id)); dropSource(d.id); paintShelf();
    if (online) api('DELETE', '/api/docs/' + d.share.id, null, d.share.key).catch(e => { console.warn(e); toast(t('雲端刪除失敗，稍後再試')); });
  }));
}

let busy = false;
function progress(frac, text) {
  let p = $('#prog');
  if (!p) {                                                              // 閱讀頁裏更新內容：浮在畫面上
    p = document.createElement('div'); p.id = 'prog'; p.className = 'prog float'; p.setAttribute('role', 'status');
    p.innerHTML = `<i class="spin" aria-hidden="true"></i><span id="progtext">${t('處理中…')}</span><div class="bar"><i id="progbar"></i></div>`;
    document.body.append(p);
  }
  p.hidden = false; $('#progtext').textContent = text || t('處理中…');
  $('#progbar').style.width = Math.round(Math.max(0.03, Math.min(1, frac || 0)) * 100) + '%';
}
function progressDone() { const p = $('#prog'); if (p) p.hidden = true; busy = false; }
function fail(e) {
  progressDone();
  console.error(e);
  alert((e && e.message) || t('處理失敗，請再試一次。'));
}

/** 讀原始來源（檔案、網址、貼上的文字）→ 純文字行 */
async function readSource(src) {
  if (src.kind === 'url') { progress(0.1, t('讀取網頁內容…')); return readUrl(src.url, progress); }
  if (src.kind === 'text') return readPasted(src.text);
  const files = src.files;
  progress(0.02, t('讀取檔案…'));
  const imgs = files.filter(f => /^image\//.test(f.type));
  return imgs.length > 1 && imgs.length === files.length ? readImages(imgs, progress) : readFile(files[0], progress);
}
const srcLabel = src => src.kind === 'url' ? src.url : src.kind === 'text' ? '貼上的文字' : (src.files.length > 1 ? `${src.files.length} 個檔案` : src.files[0].name);

/** 書架上是不是已經有同一份文件（同一個檔名、同一個網址；或同標題、已經分享出去的） */
function sameDoc(src, title) {
  const mine = library().filter(d => canEdit(d) && !d.stub);
  if (src.kind === 'url') return mine.find(d => d.url === src.url) || null;
  const label = srcLabel(src);
  if (src.kind === 'files') { const d = mine.find(d => d.source === label); if (d) return d; }
  const t = String(title || '').trim();
  return t ? mine.find(d => d.share && d.share.id && String(d.title || '').trim() === t) || null : null;
}

async function importFiles(files) {
  if (busy) return; busy = true;
  try { const src = { kind: 'files', files }; await finishImport(await readSource(src), { source: srcLabel(src), src }); }
  catch (e) { fail(e); }
}

/** 更新現有文件的內容（換檔案、換網址、貼新文字，或用原檔照最新規則重新整理）：文件、分享連結都不變 */
async function replaceContent(doc, src) {
  if (busy) return; busy = true;
  try { await finishImport(await readSource(src), { source: srcLabel(src), url: src.kind === 'url' ? src.url : '', src, target: doc.id }); }
  catch (e) { fail(e); }
}

async function importUrl(url, { replace = false } = {}) {
  if (busy) return; busy = true;
  const existing = library().find(d => d.url === url);
  if (existing && replace) { busy = false; return openDoc(existing.id, { keepUrl: true }); }
  try {
    if (!$('#prog')) { main.innerHTML = `<div id="prog" class="prog"><i class="spin" aria-hidden="true"></i><span id="progtext">${t('讀取網頁內容…')}</span><div class="bar"><i id="progbar"></i></div></div>`; }
    progress(0.1, t('讀取網頁內容…'));
    const r = await readUrl(url, progress);
    await finishImport(r, { source: url, url, keepUrl: replace, src: { kind: 'url', url } });
  } catch (e) {
    if (replace) { busy = false; showHome(); }
    fail(e);
  }
}

async function finishImport(r, { source = '', url = '', keepUrl = false, src = null, target = null } = {}) {
  progress(0.95, t('整理排版…'));
  await loadOpenCC();
  // 簡轉繁時，原文已經是正體的「台」「叁」不要被改成「臺」「叄」
  const keepOrig = new Set(['台', '叁']);
  const conv = l => { const c = s2t(l); if (c.length !== l.length) return c; let o = ''; for (let i = 0; i < c.length; i++) o += keepOrig.has(l[i]) ? l[i] : c[i]; return o; };
  const entries0 = r.lines.map((l, i) => ({ text: conv(l), indent: r.indents ? r.indents[i] : null, head: r.heads ? r.heads[i] || 0 : 0 })).filter(e => e.text.trim());
  if (!entries0.length) throw new Error(t('沒有讀到文字。若是掃描檔或照片，請確認字清楚。'));
  // 依副標題自動分頁籤（週訊固定欄名、壹貳叁、統計表、大字標題）
  const entries = detectTabs(entries0);
  let lines = entries.map(e => e.text);
  // 綱目：統一編號寫法，依原檔縮排替沒編號的行補上下一階層的編號（有頁籤時每個頁籤各自判斷）
  const auto = autoOutline(entries);
  const mode = detectMode(auto);
  if (lines.some(isTabLine)) {
    const A = splitTabs(auto), R = splitTabs(lines);
    lines = [...R.head];
    R.tabs.forEach((t, i) => { const a = A.tabs[i]; lines.push('@@ ' + t.name, ...(a && detectMode(a.lines) === 'outline' ? a.lines : t.lines)); });
  } else if (mode === 'outline') lines = auto;
  const doc = {
    id: newId(), title: guessTitle(lines, r.title), kind: r.kind, source, url, mode,
    text: lines.join('\n'), created: Date.now(), updated: Date.now(),
  };
  // 同一份文件：更新原來那一份（分享連結不變）。網址相同就直接更新；檔名或標題相同先問一下
  let keep = target ? findDoc(target) : null;
  if (!keep && src) {
    const same = sameDoc(src, doc.title);
    if (same && (src.kind === 'url' || confirm(t('書架上已經有「{title}」{shared}。\n\n要用這次的內容更新原來那一份嗎？分享出去的連結不變，別人打開就是新的內容。\n\n按「取消」＝另存成一份新的文件。', { title: showTitle(same.title), shared: same.share && same.share.id ? t('（已經分享出去）') : '' })))) keep = same;
  }
  if (keep) {
    Object.assign(doc, { id: keep.id, created: keep.created || doc.created, share: keep.share, owned: keep.owned, received: false });
    if (keep.titleSet) Object.assign(doc, { title: keep.title, titleSet: true });
    if (keep.hiddenTabs) { const ns = tabNames(doc.text); doc.hiddenTabs = keep.hiddenTabs.filter(n => ns.includes(n)); }
    if (!url && keep.url && src && src.kind !== 'url') doc.url = '';
  }
  putDoc(doc);
  if (src) saveSource(doc.id, src);
  progressDone();
  openDoc(doc.id, { push: !keepUrl && !(keep && keep.id === currentDocId), keepUrl });
  if (keep && keep.share && keep.share.id) { await syncShare(doc); toast(t('已更新內容，分享連結不變')); }
  else if (currentUser()) uploadOwn(doc);
}

/* ================= LINE 登入與雲端書架 ================= */
/** 登入後把自己的文件存到 LINE 帳號名下（第一次存＝產生分享連結） */
async function uploadOwn(doc) {
  try {
    const sh = await publishDoc(doc);
    const cur = findDoc(doc.id) || doc;
    cur.share = sh; cur.owned = true; putDoc(cur);
    if (!new URLSearchParams(location.search).get('s') && document.body.classList.contains('reader') && $('#article') && cur.id === currentDocId) history.replaceState(null, '', `?s=${sh.id}${location.hash}`);
  } catch (e) { if (e.status === 401) dropSession(); console.warn('上傳到雲端失敗', e); }
}
/** 跟雲端對一次：認領登入前分享的、上傳還沒上雲的、把別的裝置上傳的放進書架 */
let syncing = null;
async function syncCloud() {
  if (!currentUser()) return;
  if (syncing) return syncing;
  syncing = (async () => {
    for (const d of library()) {
      if (isReceived(d) && !d.owned) continue;
      if (d.share && d.share.key && !d.owned) {
        try { await api('POST', `/api/docs/${d.share.id}/claim`, null, d.share.key); d.owned = true; putDoc(d); }
        catch (e) { if (e.status === 401) throw e; }
      } else if (!d.share && !isReceived(d)) await uploadOwn(d);
    }
    const r = await api('GET', '/api/me');
    for (const rd of r.docs) {
      const local = library().find(x => x.share && x.share.id === rd.id);
      if (local) {
        const changed = rd.updated !== local.share.remote;
        Object.assign(local, { owned: true, received: false, stale: changed && local.updated === local.share.ver });
        if (local.kind === '分享連結') local.kind = '我的文件';
        putDoc(local);
      } else {
        putDoc({ id: newId(), title: rd.title, mode: rd.mode, kind: '我的文件', source: 'LINE 帳號', url: '', text: '', stub: true, owned: true,
          created: Date.parse(rd.created) || Date.now(), updated: Date.parse(rd.updated) || Date.now(), share: { id: rd.id, ver: null, remote: rd.updated } });
      }
    }
  })().catch(e => { if (e.status === 401) { dropSession(); paintAcct(); toast(t('LINE 登入已過期，請重新登入')); } else console.warn('雲端同步失敗', e); })
    .finally(() => { syncing = null; });
  return syncing;
}
/** 雲端版本比較新（別的裝置改過）或只有標題的文件：打開前先抓內容 */
async function refreshFromCloud(doc) {
  const d = await fetchShared(doc.share.id, doc.share.key);
  Object.assign(doc, { title: d.title, mode: d.mode, text: d.full || d.text, stub: false, stale: false });
  if (d.full) doc.hiddenTabs = d.hidden || [];
  doc.updated = Date.now();
  doc.share = { ...doc.share, ver: doc.updated, remote: d.updated };
  if (d.mine) { doc.owned = true; doc.received = false; }
  putDoc(doc);
}

function paintAcct() {
  const el = $('#acct'); if (!el) return;
  const u = currentUser();
  el.innerHTML = u
    ? `<button type="button" class="acct-btn" id="acctbtn" aria-haspopup="true">${u.picture ? `<img src="${esc(u.picture)}" alt="">` : ''}<span>${esc(u.name || t('已登入'))}</span></button>
       <div class="acct-menu" id="acctmenu" hidden><p class="hint">${t('已用 LINE 登入。你上傳的文件會存在這個帳號，換裝置登入也能編輯。')}</p><button type="button" class="btn" id="logout">${t('登出')}</button></div>`
    : `<button type="button" class="acct-btn login" id="login" aria-label="${t('LINE 登入')}"><span class="line-ico" aria-hidden="true">LINE</span> ${t('登入')}</button>`;
  const lb = $('#login');
  if (lb) lb.addEventListener('click', async () => {
    try { const user = await startLogin(); if (user) await afterLogin(user); }
    catch (e) { toast(e.message || t('LINE 登入失敗')); }
  });
  const ab = $('#acctbtn');
  if (ab) ab.addEventListener('click', () => { const m = $('#acctmenu'); m.hidden = !m.hidden; });
  const lo = $('#logout');
  if (lo) lo.addEventListener('click', async () => {
    await logout();
    // 登出後，別的裝置上傳到帳號、這台還沒打開過的文件從書架拿掉
    saveLibrary(library().filter(d => !d.stub).map(d => ({ ...d, owned: false })));
    paintAcct(); toast(t('已登出')); location.reload();
  });
}
async function afterLogin(user) {
  paintAcct();
  toast(t('已登入：{name}', { name: user.name }));
  await syncCloud();
  if (document.body.classList.contains('home')) paintShelf();
  else if (currentDocId) openDoc(currentDocId, { keepUrl: true });
}

/* 別人分享的連結（?z=）：解開放進自己的書架再顯示；同一篇不重複存 */
async function openShared(z) {
  try {
    const d = await unpackDoc(z);
    const same = library().find(x => x.text === d.text);
    if (same) return openDoc(same.id, { keepUrl: true });
    const doc = { id: newId(), received: true, title: d.title || '分享的信息', kind: '分享連結', source: '別人分享的連結', url: '', mode: d.mode === 'outline' ? 'outline' : 'message', text: d.text, created: Date.now(), updated: Date.now() };
    putDoc(doc);
    openDoc(doc.id, { keepUrl: true });
  } catch (e) {
    console.error(e);
    history.replaceState(null, '', location.pathname);
    showHome();
    alert(t('這個分享連結打不開（可能被截斷了）。請對方重新複製一次連結。'));
  }
}

/* 後端短連結（?s=ID）：自己分享的就打開自己的；別人分享的放進書架（之後對方更新，再打開會跟着更新） */
async function openSharedId(id) {
  const mine = library().find(d => d.share && d.share.id === id);
  // 自己的文件在這台裝置改過、還沒存上雲端：先打開自己這份
  if (mine && (mine.share.key || mine.owned) && mine.updated !== mine.share.ver) return openDoc(mine.id, { keepUrl: true });
  if (mine && !mine.stub) await openDoc(mine.id, { keepUrl: true, skipRefresh: true });
  else main.innerHTML = `<div id="prog" class="prog"><i class="spin" aria-hidden="true"></i><span id="progtext">${t('讀取分享的信息…')}</span><div class="bar"><i id="progbar" style="width:40%"></i></div></div>`;
  const cachedUpdated = mine && mine.updated;
  const hadCachedBody = mine && !mine.stub;
  try {
    const d = await fetchShared(id, mine && mine.share && mine.share.key);
    if (mine && findDoc(mine.id)?.updated !== cachedUpdated) return;
    const doc = mine || { id: newId(), received: true, kind: '分享連結', source: '別人分享的連結', url: '', created: Date.now() };
    Object.assign(doc, { title: d.title, mode: d.mode, text: d.full || d.text, updated: Date.now(), stub: false, stale: false });
    if (d.full) doc.hiddenTabs = d.hidden || [];                 // 上傳者本人：拿到含「不分享」頁籤的全文
    doc.share = { ...(doc.share || {}), id, ver: doc.updated, remote: d.updated };
    if (d.mine) { doc.owned = true; doc.received = false; if (doc.kind === '分享連結') doc.kind = '我的文件'; }   // LINE 登入的上傳者本人
    putDoc(doc);
    if (!hadCachedBody || currentDocId === mine.id) openDoc(doc.id, { keepUrl: true });
  } catch (e) {
    console.error(e);
    if (mine) return openDoc(mine.id, { keepUrl: true });
    history.replaceState(null, '', location.pathname); showHome();
    alert(t(e.status === 404 ? '找不到這份分享的信息（可能已被刪除）。' : '分享的信息暫時讀不到，請確認網路後重新打開連結。'));
  }
}

/* ================= 閱讀頁 ================= */
// 存檔選單：點別的地方就收起來
document.addEventListener('click', e => {
  const m = document.getElementById('savemenu');
  if (m && !m.hidden && !e.target.closest('.tools')) { m.hidden = true; document.querySelector('[data-a="savemenu"]')?.setAttribute('aria-expanded', 'false'); }
});
let cleanupNav = () => {};
let currentDocId = null;
async function openDoc(id, { push = false, keepUrl = false, skipRefresh = false } = {}) {
  const wantEdit = new URLSearchParams(location.search).has('edit');
  const wantReplace = new URLSearchParams(location.search).has('replace');
  const doc = findDoc(id);
  if (!doc) { history.replaceState(null, '', location.pathname); toast(t('書架上找不到這一篇')); return showHome(); }
  currentDocId = id;
  if (!skipRefresh && (doc.stub || doc.stale) && doc.share && doc.share.id) {
    main.innerHTML = `<div class="prog"><i class="spin" aria-hidden="true"></i><span>${t('從雲端讀取最新內容…')}</span></div>`;
    try { await refreshFromCloud(doc); }
    catch (e) { if (doc.stub) { toast(t('雲端讀不到這一篇，請確認網路')); return showHome(); } }
  }
  if (push) history.pushState(null, '', `?doc=${encodeURIComponent(id)}`);
  else if (!keepUrl && new URLSearchParams(location.search).get('doc') !== id) history.replaceState(null, '', `?doc=${encodeURIComponent(id)}`);
  if (doc.share && doc.share.id && doc.share.ver === doc.updated) history.replaceState(null, '', `?s=${doc.share.id}${location.hash}`);
  await loadOpenCC();
  document.body.className = 'reader';
  document.title = showTitle(doc.title) + '｜' + t('主恢復信息文字閱讀');
  main.innerHTML = `
    <div class="reader-head">
      <a class="back" href="./">${t('← 書架')}</a>
      ${isReceived(doc) ? `<span class="chip muted-chip" title="${t('別人分享的，只能閱讀')}">${t('唯讀')}</span>` : ''}
      <div class="actions tools" role="toolbar" aria-label="${t('編輯、複製、分享與存檔')}">
        ${canEdit(doc) ? `<button type="button" data-a="edit" class="ic edit" aria-label="${t('編輯')}" title="${t('編輯')}">${IC.edit}</button>` : ''}
        <button type="button" data-a="copy" class="ic" aria-label="${t('複製文字')}" title="${t('複製文字')}">${IC.copy}</button>
        <button type="button" data-a="copylink" class="ic" aria-label="${t('複製網址')}" title="${t('複製網址')}">${IC.link}</button>
        <button type="button" data-a="line" class="ic line" aria-label="${t('分享到 LINE')}" title="${t('分享到 LINE')}">${IC.line}</button>
        <button type="button" data-a="savemenu" class="ic" aria-label="${t('存檔（TXT、Word、PDF）')}" title="${t('存檔')}" aria-expanded="false" aria-controls="savemenu">${IC.save}</button>
        <div class="savemenu" id="savemenu" hidden>
          <button type="button" data-a="txt">${t('存 TXT')}</button>
          <button type="button" data-a="docx">${t('存 Word')}</button>
          <button type="button" data-a="pdf">${t('存 PDF')}</button>
          <div class="docxmenu" id="docxmenu" hidden>
            <span>${t('Word 要用哪一種格式？')}</span>
            <button type="button" data-a="docx-std">${t('網站格式（三色）')}</button>
            <button type="button" data-a="docx-lsm">${t('信息綱目範例格式')}</button>
          </div>
        </div>
      </div>
    </div>
    <p class="hint versenote" id="versenote" hidden></p>
    <div class="reader-article doc dochead" id="dochead" lang="zh-Hant" hidden></div>
    <nav class="tabbar" id="tabbar" role="tablist" aria-label="${t('頁籤')}" lang="zh-Hant" hidden></nav>
    <article class="reader-article doc" id="article" lang="zh-Hant"></article>
    <p class="src hint">${doc.url ? `${t('來源：')}<a href="${esc(doc.url)}" target="_blank" rel="noopener">${esc(doc.url)}</a>` : `${t('來源：')}${esc(kindLabel(doc.source || doc.kind || ''))}`}</p>`;
  curTab = null;
  paintArticle(doc);
  mountToolbar(doc);
  wireTabs(doc);
  if (location.hash) setTimeout(() => { const t = document.getElementById(location.hash.slice(1)); if (t) t.scrollIntoView(); }, 60);
  if (wantEdit) {
    if (new URLSearchParams(location.search).has('edit')) history.replaceState(null, '', `?doc=${encodeURIComponent(doc.id)}`);
    openEditor(doc);
  } else if (wantReplace) {
    history.replaceState(null, '', `?doc=${encodeURIComponent(doc.id)}`);
    openReplace(doc);
  }
}

function convFn() {
  return t => {
    let s = t;
    if (prefs.wording) s = ministryWording(s).text;
    if (prefs.script === 's') s = t2s(s);
    return s;
  };
}

/** 文件 blocks；綱目且開了「附經文」時，照生成器在每一點下面附上恢復本經文 */
const verseCache = new Map();
async function docBlocks(doc, { withVerses = prefs.verses } = {}) {
  const blocks = buildDocBlocks(doc.text.split('\n'), doc.mode);
  if (!blocks.some(b => b.k === 'point') || !withVerses) return blocks;
  const key = doc.id + '|' + doc.updated;
  if (!verseCache.has(key)) verseCache.set(key, attachVerses(blocks).then(withTabs).catch(() => blocks));
  return verseCache.get(key);
}
/** 附上的經文 block 跟着上一個 block 的頁籤 */
function withTabs(blocks) {
  let tab; const out = blocks.map(b => { if (b.tab !== undefined) { tab = b.tab; return b; } return tab === undefined ? b : { ...b, tab }; });
  out.added = blocks.added; out.missed = blocks.missed;
  return out;
}

let paintSeq = 0;
function paintArticle(doc) {
  const seq = ++paintSeq;
  const blocks = buildDocBlocks(doc.text.split('\n'), doc.mode);
  drawBlocks(doc, blocks);
  if (blocks.some(b => b.k === 'point') && prefs.verses) {
    const note = $('#versenote');
    if (note) { note.hidden = false; note.textContent = t('正在附上恢復本經文…'); }
    docBlocks(doc).then(withV => {
      if (seq !== paintSeq) return;
      if (withV.added) {
        const anchor = [...document.querySelectorAll('#article > [data-i]')].find(n => n.getBoundingClientRect().bottom > 70);
        const anchorText = anchor && anchor.textContent.slice(0, 30);
        drawBlocks(doc, withV);
        if (anchorText && window.scrollY > 10) { const again = [...document.querySelectorAll('#article > [data-i]')].find(n => n.textContent.slice(0, 30) === anchorText); if (again) again.scrollIntoView({ block: 'start' }); }
      }
      if (note) {
        if (withV.missed && !withV.added) note.textContent = t('經文暫時讀不到（網路或經文資料連不上），稍後重新打開即可。');
        else note.hidden = true;
      }
    });
  } else { const note = $('#versenote'); if (note) note.hidden = true; }
  return blocks;
}

let curTab = null, curBlocks = null;
function drawBlocks(doc, blocks) {
  curBlocks = blocks;
  const art = $('#article'), bar = $('#tabbar'), head = $('#dochead');
  const tabs = blocks.filter(b => b.k === 'tabmark');
  let mode = doc.mode;
  if (tabs.length && bar && head) {
    const names = tabs.map(t => t.name);
    if (curTab == null || (curTab !== ALL && !names.includes(curTab))) curTab = tabFromHash(names) || rememberedTab(doc.id, names) || names[0];
    const headBlocks = blocks.filter(b => b.tab === -1);
    head.innerHTML = headBlocks.length ? renderBlocks(headBlocks, { conv: convFn() }) : '';
    head.hidden = !headBlocks.length;
    bar.hidden = false;
    bar.innerHTML = tabBarHtml(tabs, curTab, { hidden: doc.hiddenTabs || [], owner: canEdit(doc) });
    // 目前的頁籤捲到頁籤列中間（只捲頁籤列本身；用 scrollIntoView 會把整頁往旁邊推）
    const on = bar.querySelector('.tab.on');
    if (on) requestAnimationFrame(() => { const a = bar.getBoundingClientRect(), b = on.getBoundingClientRect(); bar.scrollLeft += (b.left - a.left) - (a.width - b.width) / 2; });
    let show;
    if (curTab === ALL) show = blocks.filter(b => b.tab !== -1);
    else { const ti = names.indexOf(curTab); show = blocks.filter(b => b.tab === ti && b.k !== 'tabmark'); mode = (show.find(b => b.mode) || {}).mode || doc.mode; }
    art.innerHTML = (curTab === ALL ? '' : tabTocHtml(show, convFn())) + renderBlocks(show, { conv: convFn() });
    art.dataset.tab = curTab === ALL ? 'all' : curTab;
  } else {
    if (bar) bar.hidden = true;
    if (head) { head.hidden = true; head.innerHTML = ''; }
    art.innerHTML = renderBlocks(blocks, { conv: convFn() });
    delete art.dataset.tab;
  }
  art.dataset.mode = mode;
  hydrateImages(art); if (head) hydrateImages(head);
  art.querySelectorAll('.anc').forEach(b => b.addEventListener('click', async e => {
    e.stopPropagation();
    const link = location.href.split('#')[0] + '#' + b.dataset.anchor;
    history.replaceState(null, '', '#' + b.dataset.anchor);
    toast((await copyText(link)) ? t('已複製這一段的連結') : link);
  }));
  cleanupNav();
  document.querySelectorAll('.outline-nav,.onav-fab,.onav-backdrop,.onav-drawer').forEach(n => n.remove());
  document.body.classList.remove('has-onav');
  cleanupNav = mountOutlineNav(art, {}) || (() => {});
}

/** 換頁籤：網址改成 #t=頁籤名、記住這一篇看到哪個頁籤、捲回頁籤列 */
function switchTab(doc, name) {
  if (!curBlocks) return;
  curTab = name; rememberTab(doc.id, name);
  history.replaceState(null, '', location.pathname + location.search + '#t=' + encodeURIComponent(name === ALL ? '全部' : name));
  drawBlocks(doc, curBlocks);
  const bar = $('#tabbar');
  if (bar) { const top = bar.getBoundingClientRect().top + window.scrollY - 2; if (window.scrollY > top) window.scrollTo({ top }); }
}
function wireTabs(doc) {
  const bar = $('#tabbar'), art = $('#article');
  if (!bar || !art) return;
  const top = $('.top'); if (top) document.documentElement.style.setProperty('--top-h', top.offsetHeight + 'px');
  bar.addEventListener('click', e => {
    const b = e.target.closest('[data-tab]');
    if (b) return switchTab(doc, b.dataset.tab);
    if (e.target.closest('[data-tabmanage]')) openTabManager(doc);
  });
  bar.addEventListener('keydown', e => {
    if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    const btns = [...bar.querySelectorAll('[data-tab]')]; const i = btns.findIndex(x => x.classList.contains('on'));
    const n = btns[Math.max(0, Math.min(btns.length - 1, i + (e.key === 'ArrowRight' ? 1 : -1)))];
    if (n) { switchTab(doc, n.dataset.tab); const again = $('#tabbar .tab.on'); if (again) again.focus(); }
  });
  art.addEventListener('click', e => {
    const th = e.target.closest('th[data-c]'); if (th) { sortTable(th); return; }
    if (e.target.matches('.d-fig img') && e.target.src) {                // 點照片：放大看
      const z = document.createElement('div'); z.className = 'imgzoom'; z.setAttribute('role', 'dialog'); z.setAttribute('aria-label', t('放大的圖片'));
      z.innerHTML = `<img src="${esc(e.target.src)}" alt="${esc(e.target.alt)}">${e.target.closest('figure').querySelector('figcaption') ? `<p>${esc(e.target.alt)}</p>` : ''}`;
      z.addEventListener('click', () => z.remove()); document.addEventListener('keydown', function k(ev) { if (ev.key === 'Escape') { z.remove(); document.removeEventListener('keydown', k); } });
      document.body.append(z); return;
    }
    const g = e.target.closest('[data-goto]');
    if (g) { const t = document.getElementById(g.dataset.goto); if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  });
  art.addEventListener('change', e => {
    if (!e.target.matches('[data-hidetot]')) return;
    const wrap = e.target.closest('.tbl-opt').nextElementSibling;
    if (wrap) wrap.classList.toggle('hide-tot', e.target.checked);
  });
  art.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('th[data-c]')) { e.preventDefault(); sortTable(e.target); } });
  onSwipe(art, d => {
    if (bar.hidden) return;
    const names = [...bar.querySelectorAll('[data-tab]')].map(b => b.dataset.tab).filter(n => n !== ALL);
    const i = names.indexOf(curTab); if (i < 0) return;
    const n = names[i + d]; if (n) { switchTab(doc, n); toast(n); }
  });
}
/** 存 PDF（列印）時印出全部頁籤，印完回到原本的頁籤 */
let printRestore = null;
window.addEventListener('beforeprint', () => {
  const doc = currentDocId && findDoc(currentDocId);
  if (!doc || !curBlocks || curTab === ALL || $('#tabbar')?.hidden !== false) return;
  printRestore = curTab; curTab = ALL; drawBlocks(doc, curBlocks);
});
window.addEventListener('afterprint', () => {
  const doc = currentDocId && findDoc(currentDocId);
  if (printRestore == null || !doc || !curBlocks) return;
  curTab = printRestore; printRestore = null; drawBlocks(doc, curBlocks);
});
/** 頁籤設定：哪些頁籤分享給別人看 */
function openTabManager(doc) {
  const names = tabNames(doc.text);
  const hide = new Set(doc.hiddenTabs || []);
  const back = document.createElement('div');
  back.className = 'tabmgr-back';
  back.innerHTML = `<div class="tabmgr" role="dialog" aria-modal="true" aria-label="${t('頁籤設定')}">
    <h3>${t('分享時要顯示哪些頁籤？')}</h3>
    <p class="hint">${t('取消勾選的頁籤只有你自己看得到；別人打開分享連結或 LINE 圖卡都看不到，也不會存到分享的內容裏。')}</p>
    <div class="tm-list">${names.map(n => `<label class="tm-row"><input type="checkbox" value="${esc(n)}" ${hide.has(n) ? '' : 'checked'}><span lang="zh-Hant">${esc(n)}</span></label>`).join('')}</div>
    <p class="hint">${t('要改頁籤名稱、加頁籤或合併：按「✎ 編輯」，頁籤名稱可以直接改；在「這一段是」選「頁籤」就從那一段開始新的頁籤。')}</p>
    <div class="tm-btns"><button type="button" class="btn" data-x="cancel">${t('取消')}</button><button type="button" class="btn primary" data-x="ok">${t('儲存')}</button></div>
  </div>`;
  const close = () => back.remove();
  back.addEventListener('click', e => {
    if (e.target === back || e.target.closest('[data-x="cancel"]')) return close();
    if (!e.target.closest('[data-x="ok"]')) return;
    const off = [...back.querySelectorAll('input')].filter(i => !i.checked).map(i => i.value);
    if (off.length >= names.length) { toast(t('至少要分享一個頁籤')); return; }
    doc.hiddenTabs = off; doc.updated = Date.now(); putDoc(doc);
    close(); paintArticle(doc);
    toast(off.length ? t('已設定：{tabs} 不分享', { tabs: off.join(getLang() === 'en' ? ', ' : '、') }) : t('全部頁籤都會分享'));
    syncShare(doc);
  });
  document.body.append(back);
  const first = back.querySelector('input'); if (first) first.focus();
}

function mountToolbar(doc) {
  $('#navbottom')?.remove(); $('#sheet')?.remove();
  const bar = document.createElement('nav');
  bar.id = 'navbottom'; bar.setAttribute('aria-label', t('閱讀工具'));
  bar.innerHTML = `
    <button type="button" data-a="minus" aria-label="${t('字變小')}" title="${t('字變小')}">A−</button>
    <button type="button" data-a="plus" aria-label="${t('字變大')}" title="${t('字變大')}">A＋</button>
    <button type="button" data-a="font" aria-label="${t('切換字型')}" title="${t('切換字型')}">${prefs.font === 'kai' ? '楷' : '明'}</button>
    <button type="button" data-a="script" aria-label="${t('切換繁簡')}" title="${t('切換繁簡')}">${prefs.script === 's' ? '简' : '繁'}</button>
    <button type="button" data-a="theme" aria-label="${t('切換底色')}">${t('底色')}</button>
    <button type="button" data-a="top" aria-label="${t('回到最上面')}" title="${t('回到最上面')}">↑</button>
    <button type="button" data-a="more" aria-label="${t('更多功能')}" title="${t('更多功能')}" aria-expanded="false">⋯</button>`;
  document.body.append(bar);
  const sheet = document.createElement('div');
  sheet.id = 'sheet'; sheet.hidden = true; sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-label', t('更多功能'));
  sheet.innerHTML = `
    <div class="sheet-body">
      <div class="sheet-row"${canEdit(doc) ? '' : ' hidden'}><span>${t('排版')}</span>
        <div class="seg"><button type="button" data-mode="outline">${t('綱目')}</button><button type="button" data-mode="message">${t('信息')}</button></div></div>
      <div class="sheet-row"><span>${t('行距')}</span>
        <div class="seg"><button type="button" data-lh="1.6">${t('緊')}</button><button type="button" data-lh="1.85">${t('中')}</button><button type="button" data-lh="2.1">${t('鬆')}</button></div></div>
      <div class="sheet-row"><span>${t('綱目附經文（恢復本，一節一行）')}</span>
        <div class="seg"><button type="button" data-verses="1">${t('附上')}</button><button type="button" data-verses="0">${t('不附')}</button></div></div>
      <div class="sheet-row"><span>${t('職事用字（着、裏、甚麼…）')}</span>
        <div class="seg"><button type="button" data-wording="1">${t('套用')}</button><button type="button" data-wording="0">${t('照原文')}</button></div></div>
      <div class="sheet-grid">
        ${canEdit(doc) ? `<button type="button" data-a="edit">${t('編輯文字')}</button><button type="button" data-a="replace">${t('更新內容（連結不變）')}</button>` : ''}
        <button type="button" data-a="html">${t('下載閱讀頁（HTML）')}</button>
        <button type="button" data-a="print">${t('列印')}</button>
        ${navigator.share ? `<button type="button" data-a="share">${t('其他分享方式…')}</button>` : ''}
        <button type="button" data-a="delete" class="danger">${t('從書架刪除')}</button>
      </div>
      <button type="button" class="btn sheet-close" data-a="close">${t('關閉')}</button>
    </div>`;
  document.body.append(sheet);
  const syncSeg = () => {
    sheet.querySelectorAll('[data-mode]').forEach(b => b.classList.toggle('on', b.dataset.mode === doc.mode));
    sheet.querySelectorAll('[data-lh]').forEach(b => b.classList.toggle('on', +b.dataset.lh === +prefs.lh));
    sheet.querySelectorAll('[data-wording]').forEach(b => b.classList.toggle('on', (b.dataset.wording === '1') === !!prefs.wording));
    sheet.querySelectorAll('[data-verses]').forEach(b => b.classList.toggle('on', (b.dataset.verses === '1') === !!prefs.verses));
  };
  syncSeg();
  const openSheet = on => { sheet.hidden = !on; bar.querySelector('[data-a="more"]').setAttribute('aria-expanded', String(on)); };
  const act = async a => {
    if (a !== 'savemenu' && a !== 'docx') { const m = $('#savemenu'); if (m && !m.hidden) { m.hidden = true; $('[data-a="savemenu"]')?.setAttribute('aria-expanded', 'false'); } }
    const keepTop = () => { const el = [...document.querySelectorAll('#article > *')].find(n => n.getBoundingClientRect().bottom > 60); return () => el && el.scrollIntoView({ block: 'start' }); };
    switch (a) {
      case 'minus': case 'plus': {
        const back = keepTop();
        prefs.size = Math.max(14, Math.min(36, prefs.size + (a === 'plus' ? 2 : -2))); savePrefs(); applyPrefs(); back();
        toast(t('字體 {size}px', { size: prefs.size })); break;
      }
      case 'font': prefs.font = prefs.font === 'kai' ? 'serif' : 'kai'; savePrefs(); applyPrefs(); bar.querySelector('[data-a="font"]').textContent = prefs.font === 'kai' ? '楷' : '明'; break;
      case 'script': prefs.script = prefs.script === 's' ? 't' : 's'; savePrefs(); paintArticle(doc); bar.querySelector('[data-a="script"]').textContent = prefs.script === 's' ? '简' : '繁'; break;
      case 'theme': {
        const order = ['paper', 'white', 'sepia', 'night'];
        prefs.theme = order[(order.indexOf(prefs.theme) + 1) % order.length]; savePrefs(); applyPrefs();
        toast(t({ paper: '米白紙', white: '純白', sepia: '護眼黃', night: '夜間' }[prefs.theme])); break;
      }
      case 'top': window.scrollTo({ top: 0, behavior: 'smooth' }); break;
      case 'more': openSheet(sheet.hidden); break;
      case 'close': openSheet(false); break;
      case 'edit': openSheet(false); openEditor(doc); break;
      case 'replace': openSheet(false); openReplace(doc); break;
      case 'copy': { const ok = await copyText(blocksToPlain(await currentBlocks(doc))); toast(t(ok ? '已複製全文' : '複製失敗')); break; }
      case 'txt': await downloadOrShare(new Blob(['\uFEFF' + blocksToPlain(await currentBlocks(doc))], { type: 'text/plain;charset=utf-8' }), safeName(showTitle(doc.title)) + '.txt', 'text/plain;charset=utf-8'); toast(t('已存成 TXT')); break;
      case 'html': download(safeName(showTitle(doc.title)) + '.html', await standaloneHtml(doc), 'text/html;charset=utf-8'); openSheet(false); break;
      case 'print': openSheet(false); setTimeout(() => window.print(), 100); break;
      case 'share': case 'copylink': case 'line': {
        openSheet(false);
        const title = showTitle(doc.title);
        // 電腦版先開好空白分頁，等存好連結再導過去，才不會被瀏覽器當成彈出視窗擋掉
        const desktopLine = a === 'line' && !isMobile();
        const win = desktopLine ? window.open('', '_blank') : null;
        toast(t('正在產生這份文件的連結…'));
        const r = await shareLink(doc);
        if (r.share) { doc.share = r.share; if (r.share.mine) doc.owned = true; putDoc(doc); history.replaceState(null, '', `?s=${r.share.id}${location.hash}`); }
        // 分享到 LINE：有後端連結就走 LIFF 圖卡（選群組傳 Flex 圖卡），照網頁圖卡平台的做法
        if (a === 'line' && r.share && LIFF_ID) {
          const lu = liffShareUrl(r.share.id);
          if (win) win.location.href = lu; else location.href = lu;
          break;
        }
        if (!r.url) {
          if (win) win.close();
          alert(t(r.tooLong
            ? '分享主機暫時連不上，而這一篇又太長放不進連結。請稍後再試，或改用「存 Word」「存 PDF」把檔案傳給對方。'
            : '分享主機暫時連不上，請稍後再試，或改用「存 Word」「存 PDF」。'));
          break;
        }
        // 正在看某個頁籤（不是第一個）：網址帶上頁籤，標題加上頁籤名
        const tabsNow = [...document.querySelectorAll('#tabbar [data-tab]')].map(b => b.dataset.tab);
        const onTab = !$('#tabbar')?.hidden && curTab && curTab !== ALL && curTab !== tabsNow[0] ? curTab : '';
        const text = onTab ? shareText(`${title}－${onTab}`, r.url + '#t=' + encodeURIComponent(onTab)) : shareText(title, r.url);
        if (a === 'line') {
          const lu = lineShareUrl(text, r.url);
          if (win) win.location.href = lu; else location.href = lu;   // 手機：直接開 LINE App 選聊天室
          break;
        }
        if (a === 'share') { try { await navigator.share({ text }); } catch {} break; }
        toast(t((await copyText(text)) ? '已複製：標題、空一行、網址' : '複製失敗'));
        break;
      }
      case 'savemenu': {
        const m = $('#savemenu'), btn = $('[data-a="savemenu"]');
        if (m) { m.hidden = !m.hidden; if (btn) btn.setAttribute('aria-expanded', String(!m.hidden)); if (m.hidden) { const d = $('#docxmenu'); if (d) d.hidden = true; } }
        break;
      }
      case 'docx': {
        // 綱目：讓使用者選「網站格式」或「信息綱目格式書寫範例」的格式
        if (doc.mode === 'outline') { const m = document.getElementById('docxmenu'); if (m) { m.hidden = !m.hidden; break; } }
        act('docx-std'); break;
      }
      case 'docx-std': case 'docx-lsm': {
        const m = document.getElementById('docxmenu'); if (m) m.hidden = true;
        toast(t('正在產生 Word…'));
        try {
          const { buildDocx, buildDocxLsm, downloadOrShare } = await import('./export.js');
          const blob = await (a === 'docx-lsm' ? buildDocxLsm : buildDocx)(await currentBlocks(doc), { name: showTitle(doc.title) });
          await downloadOrShare(blob, safeName(showTitle(doc.title)) + '.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
          toast(t('已存成 Word'));
        } catch (e) { alert(t('Word 匯出失敗：') + e.message); }
        break;
      }
      case 'pdf': {
        // 用瀏覽器「儲存為 PDF」：文字是真的文字，可以選取、複製、編輯；檔名用文件標題
        openSheet(false);
        const old = document.title;
        document.title = safeName(showTitle(doc.title));
        toast(t(isAppleMobile() ? '在列印畫面用兩指放大預覽，再按分享存到「檔案」' : '在列印視窗的「目的地」選「儲存為 PDF」'));
        setTimeout(() => { window.print(); setTimeout(() => { document.title = old; }, 1500); }, 350);
        break;
      }
      case 'delete':
        if (confirm(t('從書架刪除「{title}」？', { title: doc.title }))) { saveLibrary(library().filter(x => x.id !== doc.id)); dropSource(doc.id); location.href = './'; }
        break;
    }
  };
  bar.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b) act(b.dataset.a); });
  const row = $('.actions');
  if (row) row.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b) act(b.dataset.a); });
  sheet.addEventListener('click', e => {
    if (e.target === sheet) return openSheet(false);
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.a) return act(b.dataset.a);
    if (b.dataset.mode) { if (!canEdit(doc)) return; doc.mode = b.dataset.mode; doc.updated = Date.now(); putDoc(doc); syncShare(doc); paintArticle(doc); const chip = $('.reader-head .chip'); if (chip) chip.textContent = t(doc.mode === 'outline' ? '綱目' : '信息'); }
    if (b.dataset.lh) { prefs.lh = +b.dataset.lh; savePrefs(); applyPrefs(); }
    if (b.dataset.wording) { prefs.wording = b.dataset.wording === '1'; savePrefs(); paintArticle(doc); }
    if (b.dataset.verses) { prefs.verses = b.dataset.verses === '1'; savePrefs(); paintArticle(doc); }
    syncSeg();
  });
}

/** 已分享過的文件（自己的）改了以後，自動更新後端，連結打開就是最新內容 */
async function syncShare(doc) {
  if (!doc.share || !(doc.share.key || doc.owned)) { if (currentUser() && canEdit(doc)) uploadOwn(doc); return; }
  try { doc.share = await publishDoc(doc); putDoc(doc); history.replaceState(null, '', `?s=${doc.share.id}${location.hash}`); }
  catch (e) { console.warn('更新分享內容失敗', e); }
}

async function currentBlocks(doc) {
  const conv = convFn();
  return (await docBlocks(doc)).map(b => ({ ...b, label: b.label && conv(b.label), runs: b.runs.map(r => ({ ...r, t: conv(r.t) })),
    ...(b.k === 'table' ? { head: b.head.map(conv), rows: b.rows.map(r => r.map(conv)) } : {}), ...(b.k === 'tabmark' ? { name: conv(b.name) } : {}) }));
}

async function openEditor(doc) {
  if (!canEdit(doc)) { toast(t('這是別人分享的信息，只有原本上傳的人可以編輯')); return; }
  const { openEditor: openRichEditor } = await import('./editor.js');
  openRichEditor(doc, {
    toast,
    onSave: ({ text, title, titleSet }) => {
      doc.text = text;
      if (doc.hiddenTabs) { const ns = tabNames(text); doc.hiddenTabs = doc.hiddenTabs.filter(n => ns.includes(n)); }
      if (titleSet) { doc.title = title; doc.titleSet = true; }
      else if (!doc.titleSet) doc.title = guessTitle(text.split('\n'), doc.title);
      doc.updated = Date.now(); putDoc(doc);
      document.title = showTitle(doc.title) + '｜' + t('主恢復信息文字閱讀');
      paintArticle(doc); toast(t('已儲存')); syncShare(doc);
    },
  });
}

/** 更新內容：換檔案、換網址、貼新文字，或用存在這台裝置的原檔照最新規則重新整理；分享連結不變 */
async function openReplace(doc) {
  if (!canEdit(doc)) { toast(t('只有原本上傳的人可以更新內容')); return; }
  $('#replacedlg')?.remove();
  const stored = await getSource(doc.id);
  const again = stored || (doc.url ? { kind: 'url', url: doc.url } : null);
  const shared = doc.share && doc.share.id;
  const dlg = document.createElement('div');
  dlg.id = 'replacedlg'; dlg.className = 'tabmgr-back'; dlg.setAttribute('role', 'dialog'); dlg.setAttribute('aria-modal', 'true'); dlg.setAttribute('aria-label', t('更新內容'));
  dlg.innerHTML = `<div class="tabmgr replace-body">
    <h3>${t('更新內容')}</h3>
    <p class="hint">${t(shared ? '分享出去的連結不變，別人重新打開就是新的內容。' : '這份文件還沒分享出去；更新後還是同一份文件。')}${doc.hiddenTabs && doc.hiddenTabs.length ? t('設定不分享的頁籤會保留。') : ''}</p>
    ${again ? `<button type="button" class="btn primary wide" data-r="again">${t('用最新規則重新整理')}<small>${esc(again.kind === 'url' ? t('重新讀取網址') : again.kind === 'text' ? t('用原本貼上的文字') : t('用原本的檔案：') + again.files.map(f => f.name).join(getLang() === 'en' ? ', ' : '、'))}</small></button>` : ''}
    <label class="btn wide replace-file"><input type="file" id="rfile" accept=".pdf,.docx,.doc,.txt,.md,.html,.htm,image/*,application/pdf" multiple hidden>${t('換一個檔案（PDF、Word、TXT、照片）')}</label>
    <form id="rurl" class="row"><input type="url" placeholder="${t('或貼上網址 https://…')}" inputmode="url" autocomplete="off" value="${esc(doc.url || '')}" required><button class="btn" type="submit">${t('讀取')}</button></form>
    <details><summary>${t('或直接貼上文字')}</summary><textarea id="rtext" rows="6" placeholder="${t('把新的全文貼在這裏…')}"></textarea><button class="btn" type="button" data-r="text">${t('用這段文字更新')}</button></details>
    ${again ? '' : `<p class="hint">${t('這份文件的原檔沒有存在這台裝置上（較早整理的文件、或在別的裝置上傳的）。請再選一次原檔：同一個檔案放進來，照片、排版都會用最新的規則重新整理。')}</p>`}
    <button type="button" class="btn" data-r="close">${t('取消')}</button>
  </div>`;
  document.body.append(dlg);
  const close = () => dlg.remove();
  const go = src => { close(); replaceContent(doc, src); };
  dlg.addEventListener('click', e => {
    if (e.target === dlg) return close();
    const b = e.target.closest('[data-r]'); if (!b) return;
    if (b.dataset.r === 'close') close();
    if (b.dataset.r === 'again') go(again);
    if (b.dataset.r === 'text') { const t = $('#rtext').value.trim(); if (!t) return toast(i18nT('請先貼上文字')); go({ kind: 'text', text: t }); }
  });
  dlg.querySelector('#rfile').addEventListener('change', e => { const f = [...e.target.files]; if (f.length) go({ kind: 'files', files: f }); });
  dlg.querySelector('#rurl').addEventListener('submit', e => { e.preventDefault(); const u = e.target.querySelector('input').value.trim(); if (u) go({ kind: 'url', url: u }); });
  dlg.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
  (dlg.querySelector('[data-r="again"]') || dlg.querySelector('.replace-file')).focus();
}

/** 下載用的單一 HTML 檔：內含樣式與文章，離線也能看、可以傳給別人 */
async function standaloneHtml(doc) {
  const css = await Promise.all(['css/app.css'].map(p => fetch(p).then(r => r.text()).catch(() => ''))).then(a => a.join('\n'));
  const art = renderBlocks(await docBlocks(doc), { conv: convFn() });
  return `<!doctype html><html lang="${getLang() === 'en' ? 'en' : 'zh-Hant'}" data-theme="${prefs.theme}" data-font="${prefs.font}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(doc.title)}</title>
<style>${css.replace(/url\(\.\.\/icons\/emblem\.svg\)/g, 'none')}
:root{--read-size:${prefs.size}px;--read-lh:${prefs.lh}} .anc{display:none} #mini{position:fixed;right:12px;bottom:12px;display:flex;gap:6px}
#mini button{min-width:44px;min-height:44px;border-radius:99px;border:1px solid var(--line);background:var(--card);color:var(--fg);font:700 16px var(--ui)}</style></head>
<body class="reader standalone"><main class="page reader"><article class="reader-article doc" lang="zh-Hant" data-mode="${doc.mode}">${art}</article>
<p class="src hint">${t('由「主恢復信息文字閱讀」整理')}${doc.url ? `${t('・來源：')}${esc(doc.url)}` : ''}</p></main>
<div id="mini"><button onclick="z(-2)" aria-label="${t('字變小')}">A−</button><button onclick="z(2)" aria-label="${t('字變大')}">A＋</button></div>
<script>function z(d){var r=document.documentElement,s=parseFloat(getComputedStyle(r).getPropertyValue('--read-size'))||19;r.style.setProperty('--read-size',Math.max(14,Math.min(36,s+d))+'px')}</script>
</body></html>`;
}

/* ---------- 安裝到手機主畫面 ---------- */
let installEvt = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; });
function setupInstall() {
  const btn = $('#install'), hint = $('#installhint');
  if (!btn) return;
  if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) { btn.closest('.install-wrap').hidden = true; return; }
  btn.addEventListener('click', async () => {
    if (installEvt) { installEvt.prompt(); try { await installEvt.userChoice; } catch {} installEvt = null; return; }
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    hint.hidden = false;
    hint.textContent = t(ios
      ? 'iPhone／iPad：請用 Safari 打開這個網頁，點下方的「分享」按鈕，再選「加入主畫面」。'
      : 'Android：請點瀏覽器右上角「⋮」選單，再選「安裝應用程式」或「加到主畫面」。電腦版 Chrome：網址列右邊的安裝圖示。');
  });
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => reg.update()).catch(() => {});
  // 新版接手時自動重新整理一次，使用者不會卡在舊版
  if (navigator.serviceWorker.controller) {
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloading) { reloading = true; location.reload(); } });
  }
}

/* 介面語言（中 / EN）：切換後記住，畫面就地換成新語言（首頁、閱讀頁重畫；其他頁重新載入） */
function rerenderLang() {
  paintAcct();
  document.querySelectorAll('.tabmgr-back, #toast').forEach(n => n.remove());
  if (busy) return;                                           // 正在匯入：等處理完再顯示新語言
  if (document.body.classList.contains('home')) showHome();
  else if (currentDocId && $('#article')) { const y = window.scrollY; openDoc(currentDocId, { keepUrl: true }).then(() => window.scrollTo(0, y)); }
  else location.reload();
}
document.querySelectorAll('[data-lang-toggle]').forEach(b => b.addEventListener('click', () => {
  setLang(getLang() === 'en' ? 'zh' : 'en');
  rerenderLang();
}));

/* LINE 登入：畫出右上角帳號；從 LINE 登入頁回來時完成登入 */
paintAcct();
completeLogin().then(u => { if (u) afterLogin(u); }).catch(e => { console.warn(e); toast(e.message || t('LINE 登入失敗')); });

/* 路由放在最後：上面的變數（busy、installEvt…）都宣告好了才執行 */
const q = new URLSearchParams(location.search);
if (q.get('share') || q.has('liff.state')) {
  document.body.className = 'reader';
  liffShareFlow(main, { toast }).catch(e => { console.error(e); main.innerHTML = `<section class="card"><h2 class="sec">${t('無法開啟 LINE 分享')}</h2><p>${esc(e.message || e)}</p><p class="hint">${t('請關閉後從 LINE 重新開啟一次。')}</p></section>`; });
}
else if (q.get('doc')) openDoc(q.get('doc'));
else if (q.get('z')) openShared(q.get('z'));
else if (q.get('s')) openSharedId(q.get('s'));
else if (q.get('url')) importUrl(q.get('url'), { replace: true });
else { showHome(); if (q.has('install')) setTimeout(() => { const b = $('#install'); if (b) { b.scrollIntoView({ block: 'center' }); b.click(); } }, 300); }

window.addEventListener('popstate', () => location.reload());
