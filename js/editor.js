// 編輯模式：在排好版的頁面上直接改字、改斷行（Enter 分段、段首退格併到上一段），
// 加上 Word 基本功能：復原／重做、粗體、螢光標示、清除格式、段落類型（大點／中點／小點／細點／一般文字／小標題）、重新編號、尋找取代、純文字模式。
// 存回去仍是「一段一行」的純文字（粗體記成 **…**、標示記成 ==…==），排版規則照舊套用。
import { buildDocBlocks, guessTitle } from './build.js';
import { shortName } from './tabs.js';
import { hydrateImages } from './images.js';
import { renderBlocks } from './render.js';
import { ZH_L1_RE } from './zh-cap-num.js';
import { t as tr } from './i18n.js';

const $ = (s, el = document) => el.querySelector(s);
const L1 = ['壹', '貳', '參', '肆', '伍', '陸', '柒', '捌', '玖', '拾'];
const L2 = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
const zhNum = (n, digits) => (n <= 10 ? digits[n - 1] : n < 20 ? digits[9] + digits[n - 11] : digits[Math.floor(n / 10) - 1] + digits[9] + (n % 10 ? digits[n % 10 - 1] : ''));
export function labelFor(level, n) {
  if (level === 1) return zhNum(n, L1);
  if (level === 2) return zhNum(n, L2);
  if (level === 3) return String(n);
  if (level === 5) return ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x', 'xi', 'xii'][n - 1] || `(${n})`;
  return String.fromCharCode(96 + ((n - 1) % 26) + 1);
}
const RE = {
  1: ZH_L1_RE,
  2: /^[一二三四五六七八九十]{1,3}(?:[、,，]|[ 　])/,
  3: /^\d{1,2}(?:[、，.．]|[ 　])(?!\d)/,
  4: /^[a-zａ-ｚ](?:[、，.．]|[ 　])/,
  5: /^(?:iii|ii|iv|vi{0,3}|ix|x|i|\(\d{1,2}\))[ 　]/,
};
export function levelOf(line) {
  const t = String(line || '').trim();
  for (const lv of [1, 2, 3]) if (RE[lv].test(t)) return lv;
  // i／v／x 可能是字母也可能是羅馬數字：多個字母（ii、iii）或 (1) 一定是第五層；單一個 i 留給呼叫的人看上下文
  if (/^(?:iii|ii|iv|vi{1,3}|ix|\(\d{1,2}\))[ 　]/.test(t)) return 5;
  if (RE[4].test(t)) return 4;
  return 0;
}
/** 去掉行首的綱目編號 */
export function stripLabel(line) {
  const t = String(line || '').trim();
  const lv = levelOf(t);
  if (!lv) return t;
  const m = t.match(lv === 1 ? /^拾?[壹貳參叁肆伍陸柒捌玖拾]+[、,，]?[ 　]*/ : lv === 5 ? /^(?:iii|ii|iv|vi{0,3}|ix|x|i|\(\d{1,2}\))[ 　]+/ : RE[lv]);
  return t.slice(m ? m[0].length : 0).replace(/^[ 　]+/, '');
}
const withLabel = (level, n, text) => labelFor(level, n) + (level >= 3 ? ' ' : '　') + text;

/** 全文重新編號：每一層依序 壹貳參／一二三／1 2 3／a b c，上一層換了就從頭數 */
export function renumber(lines) {
  const count = [0, 0, 0, 0, 0, 0];
  let last = 0;
  return lines.map(l => {
    let lv = levelOf(l);
    if (lv === 4 && /^[ivx][ 　]/.test(l.trim()) && last >= 4 && count[4] && String.fromCharCode(96 + count[4] + 1) !== l.trim()[0]) lv = 5;  // a、b 底下的 i 是羅馬數字
    if (lv) last = lv;
    if (!lv) return l;
    count[lv]++; for (let k = lv + 1; k <= 5; k++) count[k] = 0;
    return withLabel(lv, count[lv], stripLabel(l));
  });
}
/** 第 i 行要改成第 level 層時該用的號碼（往上數同一層，遇到更高層就停） */
function nextNumber(lines, i, level) {
  let n = 1;
  for (let k = i - 1; k >= 0; k--) {
    const lv = levelOf(lines[k]);
    if (lv && lv < level) break;
    if (lv === level) { n++; }
  }
  return n;
}

/* ---------- 排好版的畫面 → 一段一行 ---------- */
function inlineText(node) {
  let out = '';
  for (const c of node.childNodes) {
    if (c.nodeType === 3) { out += c.data; continue; }
    if (c.nodeType !== 1) continue;
    if (c.classList.contains('lab') || c.classList.contains('anc')) continue;
    const tag = c.tagName;
    if (tag === 'BR') { out += '\n'; continue; }
    let inner = inlineText(c);
    if (/^(DIV|P|H[1-6]|LI)$/.test(tag)) { out += '\n' + inner + '\n'; continue; }
    const st = c.style || {};
    const bold = tag === 'B' || tag === 'STRONG' || /^(bold|[6-9]00)$/.test(st.fontWeight || '');
    const mark = tag === 'MARK' || (st.backgroundColor && !/transparent|rgba\(0, 0, 0, 0\)/.test(st.backgroundColor));
    if (inner.trim()) {
      if (mark) inner = '==' + inner.replace(/==/g, '') + '==';
      if (bold) inner = '**' + inner.replace(/\*\*/g, '') + '**';
    }
    out += inner;
  }
  return out;
}
const tidy = t => t.replace(/ /g, ' ').replace(/\*\*\s*\*\*|====/g, '').replace(/[ \t]+$/g, '').replace(/^[ \t]+/, '');

/** 每個畫面區塊 → 它的行；回傳 [{ el, lines }] */
export function serializeBlocks(root) {
  const out = [];
  for (const el of root.children) {
    if (el.dataset.added) continue;                       // 自動附上的經文不存
    const k = el.dataset.k || 'text';
    if (k === 'table' || k === 'img') { out.push({ el, lines: (el.dataset.src || '').split('\n').filter(Boolean) }); continue; }
    if (k === 'tabmark') { const n = (el.querySelector('.tm-name') || el).textContent.replace(/^頁籤/, '').trim(); out.push({ el, lines: n ? ['@@ ' + n] : [] }); continue; }
    const lab = el.querySelector(':scope > .lab');
    const body = inlineText(el);
    const parts = body.split('\n').map(tidy).filter(s => s.trim());
    if (!parts.length) { out.push({ el, lines: [] }); continue; }
    const lines = [];
    parts.forEach((t, j) => {
      if (j > 0) { lines.push(t); return; }               // Enter 分出來的下一段：一般文字
      const labT = lab ? lab.textContent.trim() : '';
      switch (k) {
        case 'doctitle': lines.push('# ' + t); break;
        case 'msgtitle': lines.push('## ' + t); break;
        case 'sec': lines.push(labT ? labT + (/^[\da-z]/i.test(labT) ? ' ' : '　') + t : '### ' + t); break;
        case 'point': lines.push(labT ? labT + (/^[\da-z]/i.test(labT) ? ' ' : '　') + t : t); break;
        default: lines.push(t);
      }
    });
    out.push({ el, lines });
  }
  return out;
}
export const serialize = root => serializeBlocks(root).flatMap(b => b.lines);

/* ---------- 編輯畫面 ---------- */
export function openEditor(doc, { onSave, toast = () => {} }) {
  document.execCommand('defaultParagraphSeparator', false, 'p');
  const wrap = document.createElement('div');
  wrap.className = 'editor';
  wrap.setAttribute('role', 'dialog');
  wrap.setAttribute('aria-label', tr('編輯文件'));
  wrap.innerHTML = `
    <div class="ed-top">
      <button type="button" class="btn" data-x="cancel">${tr('取消')}</button>
      <input class="ed-title" type="text" aria-label="${tr('文件標題')}" placeholder="${tr('文件標題')}">
      <button type="button" class="btn primary" data-x="save">${tr('儲存')}</button>
    </div>
    <div class="ed-tools" role="toolbar" aria-label="${tr('編輯工具')}">
      <button type="button" data-x="undo" title="${tr('復原')}">${tr('↶ 復原')}</button>
      <button type="button" data-x="redo" title="${tr('重做')}">${tr('↷ 重做')}</button>
      <span class="ed-sep"></span>
      <button type="button" data-x="bold" title="${tr('粗體')}"><b>B</b> ${tr('粗體')}</button>
      <button type="button" data-x="mark" title="${tr('螢光標示')}"><mark>${tr('標示')}</mark></button>
      <button type="button" data-x="clear" title="${tr('清除格式')}">${tr('清除格式')}</button>
      <span class="ed-sep"></span>
      <label class="ed-type">${tr('這一段是')}
        <select data-x="type" aria-label="${tr('段落類型')}">
          <option value="">${tr('（選擇）')}</option>
          <option value="1">${tr('大點　壹')}</option><option value="2">${tr('中點　一')}</option>
          <option value="3">${tr('小點　1')}</option><option value="4">${tr('細點　a')}</option><option value="5">${tr('第五層　i')}</option>
          <option value="0">${tr('一般文字')}</option><option value="h">${tr('小標題')}</option><option value="t">${tr('頁籤（從這裏開始新的頁籤）')}</option>
        </select></label>
      <button type="button" data-x="renumber" title="${tr('全文重新編號')}">${tr('重新編號')}</button>
      <span class="ed-sep"></span>
      <button type="button" data-x="find" title="${tr('尋找取代')}">${tr('尋找取代')}</button>
      <button type="button" data-x="plain" title="${tr('純文字模式')}" aria-pressed="false">${tr('純文字')}</button>
    </div>
    <div class="ed-find" hidden>
      <input type="text" data-f="q" placeholder="${tr('尋找')}" aria-label="${tr('尋找')}">
      <input type="text" data-f="r" placeholder="${tr('取代為')}" aria-label="${tr('取代為')}">
      <button type="button" data-x="next">${tr('下一個')}</button>
      <button type="button" data-x="replaceAll">${tr('全部取代')}</button>
      <span class="hint" data-f="count"></span>
    </div>
    <p class="hint ed-hint">${tr('直接點文字修改。按 Enter 從游標處分成兩段；在一段的開頭按退格鍵，就接回上一段。改段落類型：先點那一段，再從「這一段是」選。')}</p>
    <div class="ed-body">
      <article class="reader-article doc editing" contenteditable="true" spellcheck="false" lang="zh-Hant"></article>
      <textarea class="ed-plain doc-edit" spellcheck="false" hidden aria-label="${tr('純文字')}" lang="zh-Hant"></textarea>
    </div>`;
  document.body.append(wrap);
  document.documentElement.classList.add('editing-open');
  const art = $('article', wrap), plainBox = $('.ed-plain', wrap), titleIn = $('.ed-title', wrap);
  titleIn.value = doc.title || '';
  let titleTouched = false;
  titleIn.addEventListener('input', () => { titleTouched = true; });
  let plainMode = false;

  const draw = (lines, focusIndex = -1) => {
    const blocks = buildDocBlocks(lines, doc.mode);
    art.innerHTML = renderBlocks(blocks, { editor: true });
    hydrateImages(art);
    art.dataset.mode = doc.mode;
    art.querySelectorAll('.anc').forEach(n => n.remove());
    savedRange = null;
    if (focusIndex >= 0) {
      const el = art.children[Math.min(focusIndex, art.children.length - 1)];
      if (el) { const r = document.createRange(); r.selectNodeContents(el); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r); el.scrollIntoView({ block: 'center' }); }
    }
  };
  const current = () => (plainMode ? plainBox.value.split('\n').map(s => s.replace(/\s+$/, '')).filter(Boolean) : serialize(art));

  // 復原／重做：存整份的快照
  const hist = [], fut = [];
  let last = JSON.stringify(doc.text.split('\n'));
  const snap = () => { const now = JSON.stringify(current()); if (now !== last) { hist.push(last); if (hist.length > 100) hist.shift(); last = now; fut.length = 0; } };
  let snapTimer;
  art.addEventListener('input', () => { clearTimeout(snapTimer); snapTimer = setTimeout(snap, 600); });
  plainBox.addEventListener('input', () => { clearTimeout(snapTimer); snapTimer = setTimeout(snap, 600); });
  const restore = json => { last = json; const lines = JSON.parse(json); if (plainMode) plainBox.value = lines.join('\n'); else draw(lines); };

  // 貼上：只貼純文字
  art.addEventListener('paste', e => {
    e.preventDefault();
    const t = (e.clipboardData || window.clipboardData).getData('text/plain');
    document.execCommand('insertText', false, t);
  });

  // Enter／退格自己處理：瀏覽器在綱目點（左右兩欄的排法）裏按 Enter 只會切開字，不會真的分成兩段
  const blockOf = node => { let n = node && node.nodeType === 3 ? node.parentNode : node; while (n && n.parentNode !== art) n = n.parentNode; return n; };
  const contentOf = blk => { if (blk.dataset.k === 'tabmark') return blk.querySelector('.tm-name') || blk; const bodies = blk.querySelectorAll(':scope > .pt-body'); return bodies.length ? bodies[bodies.length - 1] : blk; };
  const contentStart = blk => blk.querySelector(':scope > .pt-body') || blk;
  const caretTo = (node, atEnd) => { const r = document.createRange(); r.selectNodeContents(node); r.collapse(!atEnd); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); };
  art.addEventListener('keydown', e => {
    if (e.isComposing || e.keyCode === 229) return;
    const sel = getSelection(); if (!sel.rangeCount) return;
    const range = sel.getRangeAt(0);
    const blk = blockOf(range.startContainer); if (!blk) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      snap();
      if (!range.collapsed) range.deleteContents();
      const box = contentOf(blk);
      const tail = document.createRange();
      tail.setStart(range.startContainer, range.startOffset);
      tail.setEnd(box, box.childNodes.length);
      const frag = tail.extractContents();
      frag.querySelectorAll && frag.querySelectorAll('.anc').forEach(n => n.remove());
      const p = document.createElement('p');
      p.className = 'd-text'; p.dataset.k = 'text';
      p.append(frag);
      if (!p.textContent.trim()) p.innerHTML = '<br>';
      blk.after(p);
      caretTo(p, false);
      clearTimeout(snapTimer); snapTimer = setTimeout(snap, 300);
      return;
    }
    if (e.key === 'Backspace' && range.collapsed) {
      const start = contentStart(blk);
      const before = document.createRange();
      before.setStart(start, 0);
      before.setEnd(range.startContainer, range.startOffset);
      if (before.toString().length) return;              // 不在段首：照平常刪字
      const prev = blk.previousElementSibling;
      if (!prev) return;
      if (/^(table|tabmark|img)$/.test(prev.dataset.k || '') || /^(table|tabmark|img)$/.test(blk.dataset.k || '')) { e.preventDefault(); return; }   // 頁籤、表格不跟別段接
      e.preventDefault();
      snap();
      const into = contentOf(prev);
      into.querySelectorAll('.anc').forEach(n => n.remove());
      const mark = document.createTextNode('');
      into.append(mark);
      const bodies = blk.querySelectorAll(':scope > .pt-body');
      const parts = bodies.length ? [...bodies] : [blk];
      for (const part of parts) for (const c of [...part.childNodes]) { if (!(c.classList && (c.classList.contains('anc') || c.classList.contains('lab')))) into.append(c); }
      blk.remove();
      const r = document.createRange(); r.setStart(mark, 0); r.collapse(true); sel.removeAllRanges(); sel.addRange(r);
      clearTimeout(snapTimer); snapTimer = setTimeout(snap, 300);
    }
  });

  // 粗體、標示、清除格式：先把游標放回文章裏再執行（按工具列時焦點可能不在文章上）
  let savedRange = null;
  const onSel = () => { const s = getSelection(); if (s.rangeCount && art.contains(s.anchorNode)) savedRange = s.getRangeAt(0).cloneRange(); };
  document.addEventListener('selectionchange', onSel);
  const exec = (cmd, val) => {
    if (document.activeElement !== art) art.focus({ preventScroll: true });
    if (savedRange) { const s = getSelection(); s.removeAllRanges(); s.addRange(savedRange); }
    if (cmd === 'hiliteColor') document.execCommand('styleWithCSS', false, true);
    document.execCommand(cmd, false, val);
    if (cmd === 'hiliteColor') document.execCommand('styleWithCSS', false, false);
  };

  const blockIndexAtCaret = () => {
    const s = getSelection();
    let n = s.rangeCount && art.contains(s.anchorNode) ? s.anchorNode : (savedRange && savedRange.startContainer);
    if (!n) return -1;
    if (n.nodeType === 3) n = n.parentNode;
    while (n && n.parentNode !== art) n = n.parentNode;
    return n ? [...art.children].indexOf(n) : -1;
  };

  const setType = val => {
    if (plainMode) { toast(tr('純文字模式請直接在行首打編號；或切回排版畫面再選')); return; }
    const idx = blockIndexAtCaret();
    if (idx < 0) { toast(tr('請先點一下要改的那一段')); return; }
    snap();
    const blocks = serializeBlocks(art);
    const flat = []; let target = -1;
    blocks.forEach((b, bi) => { if (bi === idx) target = flat.length; flat.push(...b.lines); });
    if (target < 0 || target >= flat.length) { toast(tr('這一段不能改類型')); return; }
    const raw = flat[target].replace(/^#{1,3} /, '');
    const text = stripLabel(raw);
    if (val === 't') { flat.splice(target, 0, '@@ ' + shortName(text)); draw(flat, idx); snap(); toast(tr('已加上頁籤；頁籤名稱可以直接改')); return; }
    if (val === 'h') flat[target] = '### ' + text;
    else if (val === '0') flat[target] = text;
    else { const lv = +val; flat[target] = withLabel(lv, nextNumber(flat, target, lv), text); }
    draw(flat, idx); snap();
  };

  const findBar = $('.ed-find', wrap);
  const countHits = () => {
    const q = $('[data-f="q"]', wrap).value;
    const n = q ? current().join('\n').split(q).length - 1 : 0;
    $('[data-f="count"]', wrap).textContent = q ? tr('找到 {n} 處', { n }) : '';
    return n;
  };
  $('[data-f="q"]', wrap).addEventListener('input', countHits);

  wrap.addEventListener('mousedown', e => { if (e.target.closest('.ed-tools button')) e.preventDefault(); }); // 按工具不要讓文字失去選取
  wrap.addEventListener('change', e => { if (e.target.matches('[data-x="type"]')) { setType(e.target.value); e.target.value = ''; } });
  wrap.addEventListener('click', e => {
    const b = e.target.closest('[data-x]'); if (!b || b.tagName === 'SELECT') return;
    switch (b.dataset.x) {
      case 'cancel':
        if (JSON.stringify(current()) !== JSON.stringify(doc.text.split('\n').filter(Boolean)) && !confirm(tr('還沒儲存，確定不要這些修改？'))) return;
        close(); break;
      case 'save': {
        const lines = current();
        if (!lines.length) { toast(tr('內容是空的，不能儲存')); return; }
        const t = titleIn.value.trim();
        onSave({ text: lines.join('\n'), title: titleTouched && t ? t : null, titleSet: titleTouched && !!t });
        close(); break;
      }
      case 'undo': snap(); if (hist.length) { fut.push(last); restore(hist.pop()); } else toast(tr('沒有可以復原的')); break;
      case 'redo': if (fut.length) { hist.push(last); restore(fut.pop()); } else toast(tr('沒有可以重做的')); break;
      case 'bold': if (!plainMode) { exec('bold'); snap(); } break;
      case 'mark': if (!plainMode) { exec('hiliteColor', '#FFF1A8'); snap(); } break;
      case 'clear': if (!plainMode) { exec('removeFormat'); exec('hiliteColor', 'transparent'); snap(); } break;
      case 'renumber': { snap(); const lines = renumber(current()); if (plainMode) plainBox.value = lines.join('\n'); else draw(lines); snap(); toast(tr('已重新編號')); break; }
      case 'find': findBar.hidden = !findBar.hidden; if (!findBar.hidden) $('[data-f="q"]', wrap).focus(); break;
      case 'next': {
        const q = $('[data-f="q"]', wrap).value; if (!q) return;
        if (plainMode) { const i = plainBox.value.indexOf(q, plainBox.selectionEnd); const at = i >= 0 ? i : plainBox.value.indexOf(q); if (at >= 0) { plainBox.focus(); plainBox.setSelectionRange(at, at + q.length); } }
        else if (window.find && !window.find(q, false, false, true)) toast(tr('找不到了'));
        countHits(); break;
      }
      case 'replaceAll': {
        const q = $('[data-f="q"]', wrap).value, r = $('[data-f="r"]', wrap).value;
        if (!q) return;
        const n = countHits(); if (!n) { toast(tr('找不到「{q}」', { q })); return; }
        snap();
        const lines = current().join('\n').split(q).join(r).split('\n').filter(s => s.trim());
        if (plainMode) plainBox.value = lines.join('\n'); else draw(lines);
        snap(); countHits(); toast(tr('已取代 {n} 處', { n })); break;
      }
      case 'plain': {
        const lines = current();
        plainMode = !plainMode;
        b.setAttribute('aria-pressed', String(plainMode));
        art.hidden = plainMode; plainBox.hidden = !plainMode;
        if (plainMode) plainBox.value = lines.join('\n'); else draw(lines);
        break;
      }
    }
  });
  const onKey = e => {
    if (e.key === 'Escape' && !findBar.hidden) { findBar.hidden = true; return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); $('[data-x="save"]', wrap).click(); }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); findBar.hidden = false; $('[data-f="q"]', wrap).focus(); }
  };
  document.addEventListener('keydown', onKey);
  function close() { document.removeEventListener('keydown', onKey); document.removeEventListener('selectionchange', onSel); document.documentElement.classList.remove('editing-open'); wrap.remove(); }

  draw(doc.text.split('\n'));
  art.focus({ preventScroll: true });
  return { close, serialize: () => current() };
}

export { guessTitle };
