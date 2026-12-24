// 閱讀頁的頁籤：頁籤列（最上面、往下捲也看得到）、網址 #t=頁籤名、左右滑動換頁籤、頁籤裏的小目錄、表格排序。
import { escapeHtml as esc } from './text.js';
import { t as tr } from './i18n.js';

const LS_KEY = id => 'mr.tab.' + id;
export const ALL = '__all__';

/** 網址上的頁籤：#t=名稱；段落連結 #T2-O3 → 第 2 個頁籤 */
export function tabFromHash(names) {
  const h = decodeURIComponent(location.hash.slice(1) || '');
  const m = h.match(/^t=(.+)$/);
  if (m) return m[1] === '全部' ? ALL : names.includes(m[1]) ? m[1] : null;
  const a = h.match(/^T(\d+)-/);
  if (a && names[+a[1] - 1]) return names[+a[1] - 1];
  return null;
}
export function rememberTab(docId, name) { try { localStorage.setItem(LS_KEY(docId), name); } catch {} }
export function rememberedTab(docId, names) { try { const n = localStorage.getItem(LS_KEY(docId)); return n === ALL || names.includes(n) ? n : null; } catch { return null; } }

/** 頁籤列 HTML */
export function tabBarHtml(tabs, cur, { hidden = [], owner = false } = {}) {
  const hide = new Set(hidden);
  return tabs.map(t => `<button type="button" role="tab" class="tab${t.name === cur ? ' on' : ''}${hide.has(t.name) ? ' hid' : ''}" aria-selected="${t.name === cur}" data-tab="${esc(t.name)}">${hide.has(t.name) ? `<span class="lock" role="img" aria-label="${tr('不分享')}" title="${tr('不分享')}">🔒</span>` : ''}${esc(t.name)}</button>`).join('')
    + `<button type="button" role="tab" class="tab all${cur === ALL ? ' on' : ''}" aria-selected="${cur === ALL}" data-tab="${ALL}">${tr('全部')}</button>`
    + (owner ? `<button type="button" class="tab manage" data-tabmanage="1" aria-label="${tr('頁籤設定：分享時要不要顯示')}" title="${tr('頁籤設定')}">⚙</button>` : '');
}

/** 頁籤裏有兩個以上的小標題：上方放一排小目錄 */
export function tabTocHtml(blocks, conv = t => t) {
  const secs = blocks.filter(b => b.k === 'sec' && b.anchor);
  if (secs.length < 2) return '';
  return `<nav class="tabtoc" aria-label="${tr('這個頁籤的段落')}" lang="zh-Hant">${secs.map(b => `<button type="button" data-goto="${b.anchor}">${esc(conv((b.label ? b.label + ' ' : '') + b.runs.map(r => r.t).join('')).slice(0, 18))}</button>`).join('')}</nav>`;
}

/** 表格排序：點表頭；數字照大小，文字照筆畫；小計、合計、總計留在最下面 */
export function sortTable(th) {
  const table = th.closest('table'); if (!table) return;
  const c = +th.dataset.c;
  const dir = th.getAttribute('aria-sort') === 'descending' ? 'ascending' : 'descending';
  table.querySelectorAll('th').forEach(x => x.setAttribute('aria-sort', 'none'));
  th.setAttribute('aria-sort', dir);
  const tb = table.tBodies[0];
  const rows = [...tb.rows];
  const keep = rows.filter(r => r.classList.contains('tot'));
  const val = r => { const t = (r.cells[c] && r.cells[c].textContent.trim()) || ''; const n = parseFloat(t.replace(/[,%]/g, '')); return Number.isFinite(n) && /^-?[\d,.]+%?$/.test(t) ? n : t; };
  const sorted = rows.filter(r => !keep.includes(r)).map((r, i) => ({ r, v: val(r), i }));
  sorted.sort((a, b) => {
    let d;
    if (typeof a.v === 'number' && typeof b.v === 'number') d = a.v - b.v;
    else if (typeof a.v === 'number') d = -1; else if (typeof b.v === 'number') d = 1;
    else d = String(a.v).localeCompare(String(b.v), 'zh-Hant-TW-u-co-stroke');
    return (dir === 'ascending' ? d : -d) || a.i - b.i;
  });
  tb.append(...sorted.map(x => x.r), ...keep);
}
/** 回到原本的順序 */
export function resetTables(root) { root.querySelectorAll('table.d-table').forEach(t => { t.querySelectorAll('th').forEach(x => x.setAttribute('aria-sort', 'none')); }); }

/** 左右滑動換頁籤（表格裏的左右捲動不算） */
export function onSwipe(el, cb) {
  let sx = 0, sy = 0, t0 = 0, skip = false;
  el.addEventListener('touchstart', e => { const t = e.touches[0]; sx = t.clientX; sy = t.clientY; t0 = Date.now(); skip = !!e.target.closest('.d-table-wrap, .tabtoc, input, textarea, [contenteditable="true"]') || e.touches.length > 1; }, { passive: true });
  el.addEventListener('touchend', e => {
    if (skip) return;
    const t = e.changedTouches[0]; const dx = t.clientX - sx, dy = t.clientY - sy;
    if (Date.now() - t0 < 700 && Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.8) cb(dx < 0 ? 1 : -1);
  }, { passive: true });
}
