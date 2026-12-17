// 去掉格式：把 PDF／OCR 的「一行一行」或 TXT／Word／網頁的段落，整理成「一個段落（或一個綱目點）一行」的邏輯行。
import { ZH_L1_RE } from './zh-cap-num.js';
import { isVerseLine } from './verses.js';
import { detectLabel } from './outline-auto.js';

const CJK = '\\u3400-\\u9fff\\uf900-\\ufaff\\u3000-\\u303f\\uff00-\\uffef';
const CJK_GAP_RE = new RegExp(`([${CJK}])[ \\t]+(?=[${CJK}])`, 'g');

// PDF 常把字存成康熙部首／相容字（⼀ U+2F00、⼤…），看起來一樣、電腦卻認不得；只把這幾區轉回一般漢字
const COMPAT_RE = /[\u2E80-\u2FDF\uF900-\uFAFF]/g;
// 先變成「乾淨的純文字」再排版：統一 Unicode（NFC）、去掉私用區字（Word 符號字型）、阿拉伯文字形（亂碼常見的 ﷽）、
// 控制字元、方向／零寬等格式字元、取代字元 �；各種寬窄空白統一；中文字之間的空白拿掉。
const JUNK_RE = /[\p{Co}\p{Cs}\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}\uFFFC\uFFFD\uFFFE\uFFFF]/gu;
const CTRL_RE = /[\p{Cc}\p{Cf}]/gu;
const SPACE_RE = /[\p{Zs}\t]/gu;
export function plainText(s) {
  return String(s || '')
    .normalize('NFC')
    .replace(COMPAT_RE, c => c.normalize('NFKC'))
    .replace(JUNK_RE, '')
    .replace(/\r\n?|[\u2028\u2029\u0085\v\f]/g, '\n')
    .replace(CTRL_RE, c => (c === '\n' ? c : ''))
    .replace(SPACE_RE, c => (c === '\u3000' ? c : ' '))
    .replace(/\u301C/g, '～')
    // 中文句子裏的半形標點改成全形（數字之間的「9,11」不動）
    .replace(/(?<=[\u3400-\u9fff」』）])\s*([,;:?!])\s*(?=[\u3400-\u9fff「『（]|$)/gu, (m, p) => ({ ',': '，', ';': '；', ':': '：', '?': '？', '!': '！' }[p]))
    .replace(/(?<=[\u3400-\u9fff])\(([^()\n]{1,40})\)/g, '（$1）');
}
/** 一行文字的基本清理：先轉純文字，再去掉中文字之間多餘的空白、連續空白 */
export function normalizeLine(s) {
  return plainText(s)
    .replace(/\n+/g, ' ')
    .replace(/^[ 　]+/, '')
    // 行首的綱目編號後面若是半形空白，改成全形空白（不然下一步會把它當成中文字間多餘的空白拿掉）
    .replace(/^(拾?[壹貳參叁肆伍陸柒捌玖拾]|[一二三四五六七八九十]{1,3}|\d{1,2}[.．]?|[a-z][.．]?)[ ]+(?=[\u3400-\u9fff「『])/, '$1　')
    .replace(/ +/g, ' ')
    .replace(/　{2,}/g, '　')
    .replace(CJK_GAP_RE, '$1')
    .replace(/^[ 　]+|[ 　]+$/g, '');
}

const L2 = /^[一二三四五六七八九十]{1,3}(?:[、,，]|[ 　])/;
const L3 = /^\d{1,2}(?:[、，.．]|[ 　])(?!\d)/;
const L4 = /^[a-zａ-ｚ](?:[、，.．]|[ 　])/;
const EN = /^(?:[IVXL]+|[A-Z])\.\s/;
/** 這一行是不是綱目點或特殊行（新的一行，不接到上一行） */
export function startsBlock(s) {
  const t = String(s || '').trim();
  return ZH_L1_RE.test(t) || L2.test(t) || L3.test(t) || L4.test(t) || EN.test(t)
    || /^(讀經|總題|Scripture Reading|GENERAL SUBJECT)[：:]/i.test(t)
    || /^第[一二三四五六七八九十百]+[篇章講週周]/.test(t)
    || /^#{1,3} /.test(t)
    || isVerseLine(t)
    || isTermItem(t)
    || !!detectLabel(t, { letter: 'z', roman: 'i' });
}
/** 「保險：…」「國內外基金投資：…」這種「名稱：說明」的子項 */
export const isTermItem = t => /^[^，。；：:「『（(\s]{1,12}[：:](?!\d)/.test(String(t || '').trim());
/** 這一行是引出下面條列的（以冒號結尾），下一行不要接上來 */
const endsIntro = t => /[：:]$/.test(t);
export const isPoint = s => { const t = String(s || '').trim(); return ZH_L1_RE.test(t) || L2.test(t) || L3.test(t) || L4.test(t) || EN.test(t); };

const PAGE_NO = /^(?:[-–—~～\s]*\d{1,4}[-–—~～\s]*|☞?\s*第\s*[一二三四五六七八九十百]+\s*頁|第\s*\d+\s*頁(?:\s*[／/共]\s*\d+\s*頁?)?|\d+\s*\/\s*\d+|page\s*\d+(?:\s*of\s*\d+)?)$/i;
const sig = s => normalizeLine(s).replace(/\d+/g, '#');

/** 去掉頁碼與每頁重複的頁首、頁尾 */
export function stripPageFurniture(pages) {
  const n = pages.length;
  const count = new Map();
  for (const p of pages) {
    const ls = p.lines.filter(l => normalizeLine(l.text));
    const edge = new Set([...ls.slice(0, 2), ...ls.slice(-2)].map(l => sig(l.text)));
    for (const s of edge) count.set(s, (count.get(s) || 0) + 1);
  }
  const minRepeat = Math.max(3, Math.ceil(n * 0.5));
  return pages.map(p => {
    const ls = p.lines.filter(l => normalizeLine(l.text));
    const edgeIdx = new Set([0, 1, ls.length - 2, ls.length - 1]);
    return {
      ...p,
      lines: ls.filter((l, i) => {
        if (l.kind) return true;                       // 表格、表格說明
        const t = normalizeLine(l.text);
        if (PAGE_NO.test(t)) return false;
        if (n >= 3 && edgeIdx.has(i) && (count.get(sig(t)) || 0) >= minRepeat && t.length < 60) return false;
        return true;
      }),
    };
  });
}

const median = a => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const pct = (a, q) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * q))]; };
const joinText = (a, b) => (/[A-Za-z0-9,.;:]$/.test(a) && /^[A-Za-z0-9(]/.test(b) ? a + ' ' + b : a + b);

/**
 * 有座標的行（PDF 文字、OCR）→ 邏輯行。
 * 行寫到右邊界（滿行）＝被自動換行，下一行接回來；不滿行或下一行是綱目點／首行縮排＝新的一段。
 * pages: [{ lines: [{ text, x0, x1, h }] }]
 */
export function joinGeometricLines(pages) {
  const out = [], ind = [], heads = [], pend = [];
  let cur = null, curFull = false, curPoint = false, curInd = null;
  const flush = () => {
    if (cur) { out.push(cur); ind.push(curInd); heads.push(0); } cur = null;
    for (const m of pend.splice(0)) { out.push(m); ind.push(null); heads.push(0); }   // 段落中間的圖：放在這一段後面
  };
  const alone = (text, head = 0) => { flush(); out.push(text); ind.push(null); heads.push(head); curFull = false; };
  for (const page of stripPageFurniture(pages)) {
    if (cur && /[。！？」』]$/.test(cur)) flush();       // 上一頁最後一句已經結束：下一頁第一行另起一段
    const ls = page.lines.map(l => (l.kind === 'table' || l.kind === 'image' ? l : { ...l, text: normalizeLine(l.text).replace(/^(主後.{4,20}日)[ 　]*第[一二三四五六七八九十百]+頁$/, '$1') })).filter(l => l.text);
    if (!ls.length) continue;
    const ch = median(ls.map(l => l.h)) || 12;
    const body = ls.filter(l => l.text.length >= 8);
    const right = pct((body.length ? body : ls).map(l => l.x1), 0.85);
    const left = pct((body.length ? body : ls).map(l => l.x0), 0.1);
    ls.forEach((l, i) => { l.text = fixLabelGap(l, ls[i + 1], ch, left); });
    // 旁邊有照片時整段文字比較窄：「滿行」以前後兩行的右緣為準
    const plainIdx = ls.map((l, i) => (l.kind || l.head ? -1 : i)).filter(i => i >= 0);
    const localRight = new Map(plainIdx.map((i, k) => [i, Math.max(...plainIdx.slice(Math.max(0, k - 2), k + 3).map(j => ls[j].x1))]));
    for (const l of ls) {
      // 表格：每一行原樣；字級大的標題、表格下面的說明：自成一行，不跟上下文接
      if (l.kind === 'table') { l.md.forEach(m => alone(m)); continue; }
      if (l.kind === 'after') { alone(l.text); continue; }
      if (l.kind === 'image') { if (cur && !/[。！？」』：:]$/.test(cur)) pend.push(l.md); else alone(l.md); continue; }
      if (l.head) { alone(l.text, l.head); continue; }
      const indent = l.x0 - left >= 1.5 * ch;
      // 圖片擋在段落中間（圖旁邊的字比較短）：上一行沒有句號、這一行也不像新段落，就接回去
      // 括號原則：上一段的「（」還沒關，這一行很快就有「）」（例如「第十三篇）」），一定是同一句，接回去
      const inParen = cur && parenOpen(cur) && closesSoon(l.text);
      const acrossImg = pend.length && cur && !/[。！？」』：:]$/.test(cur) && !startsBlock(l.text) && !indent;
      // 斷句原則：上一段還沒講完（結尾不是句號、問號、冒號…）、這一行也不像新段落（沒有首行縮排、不是編號），就是同一句被換行切開
      const unfinished = cur && [...cur].length >= 26 && !/^第[一二三四五六七八九十百]+[篇章講]/.test(cur) && !/^[【〔［]/.test(l.text) && !/(?:[。！？；：:;…—]|[。！？][）」』)]|[」』])$/.test(cur) && !startsBlock(l.text) && !indent && !l.head && !isInfoish(cur) && !isInfoish(l.text);
      const newBlock = !inParen && !unfinished && (!cur || (!curFull && !acrossImg) || startsBlock(l.text) || (indent && !curPoint));
      if (newBlock) { flush(); cur = l.text; curPoint = isPoint(l.text) || !!detectLabel(l.text, { letter: 'z', roman: 'i' }); curInd = Math.round(((l.x0 - left) / ch) * 2) / 2; }
      else cur = joinText(cur, l.text);
      const lr = localRight.get(ls.indexOf(l)) ?? right;
      curFull = l.x1 >= Math.min(right, Math.max(lr, right * 0.45)) - 1.3 * ch && l.text.length >= 6 && !endsIntro(l.text) && !/[。！？」』]$/.test(l.text) || l.x1 >= right - 1.3 * ch && l.text.length >= 6 && !endsIntro(l.text);
    }
    // 換頁：上一頁最後一行若是滿行，留著讓下一頁第一行接上
  }
  flush();
  const res = out.map(t => (t.startsWith('|') || t.startsWith('![') ? t : fixDashes(t)));
  res.indents = ind;
  res.heads = heads;                   // 每一段的字級倍數（0＝內文），給分頁籤用                   // 每一段開頭的縮排（字數），給綱目自動編號用
  return res;
}

/** OCR 常把綱目編號和後面的字連在一起（「壹保羅…」）：大寫國字一律補空白；一、1、a 要看下一行是否懸掛縮排 */
function fixLabelGap(l, next, ch, left) {
  let t = l.text.replace(/^—(?=[\u3400-\u9fff])/, '一');
  // 全形空白偶爾被認成一個英文字母或豎線（「一b藉着」）：夾在中文編號和中文之間時當成空白
  t = t.replace(/^(拾?[壹貳參叁肆伍陸柒捌玖拾]|[一二三四五六七八九十]{1,3})[A-Za-z|](?=[\u3400-\u9fff])/, '$1　');
  if (/^\S{1,3}　/.test(t) && t !== l.text.replace(/^—/, '一')) return t;
  if (/^拾?[壹貳參叁肆伍陸柒捌玖拾](?=[㐀-鿿「『])/.test(t)) return t.replace(/^(拾?[壹貳參叁肆伍陸柒捌玖拾])/, '$1　');
  const m = t.match(/^([一二三四五六七八九十]{1,3}|\d{1,2}|[a-z])(?=[㐀-鿿「『])(?![節章篇首～~上下])/);
  if (!m) return t;
  const hanging = next && next.x0 - l.x0 >= 0.9 * ch && !startsBlock(next.text);
  const digitIndented = /^\d/.test(m[1]) && l.x0 - left >= 1.5 * ch;
  return hanging || digitIndented ? m[1] + '　' + t.slice(m[1].length) : t;
}

/** OCR 把破折號「—」認成「一」：經節出處前（一腓一19、一20節）改回破折號 */
const BOOK_ABBR = '(?:參)?(?:創|出|利|民|申|書|士|得|撒[上下]|王[上下]|代[上下]|拉|尼|斯|伯|詩|箴|傳|歌|賽|耶|哀|結|但|何|珥|摩|俄|拿|彌|鴻|哈|番|該|亞|瑪|太|可|路|約|徒|羅|林[前後]|加|弗|腓|西|帖[前後]|提[前後]|多|門|來|雅|彼[前後]|猶|啟)';
const DASH_RE = new RegExp(`(?<=[\\u3400-\\u9fff，。；：、）」』])一(?=${BOOK_ABBR}[一二三四五六七八九十]*\\d|[二三四五六七八九十][一二三四五六七八九十]*\\d|\\d{1,3}(?:[～~上下節,，。]|$))`, 'g');
const ENDS_WITH_BOOK = new RegExp(BOOK_ABBR + '$');
/** 括號沒關（「（」比「）」多）；這一行開頭 16 字內就把它關起來 */
const isInfoish = s => /^(?:TEL|FAX|E[-－—]?MAIL|電話|傳真|地址|網址)\s*[：:]|^https?:\/\/|^www\.|@[\w-]+\.[\w.]+$|號$/i.test(String(s).trim());
const parenOpen = s => (String(s).match(/[（(]/g) || []).length > (String(s).match(/[）)]/g) || []).length;
const closesSoon = t => /^[^（(\n]{0,16}[）)]/.test(String(t));
function fixDashes(s) {
  return s.replace(DASH_RE, (m, i) => {
    const before = s.slice(Math.max(0, i - 3), i);
    // 「腓一19」「二十一20」裏的一是章數，不動
    if (/[一二三四五六七八九十]$/.test(before) || ENDS_WITH_BOOK.test(before)) return m;
    return '—';
  });
}

/** 純文字（TXT、貼上的文字）→ 邏輯行。空行分段；偵測到「每行固定字數」的硬換行就接回去。 */
/** 行首空白換算成字數：全形空白＝1、Tab＝2、半形空白＝0.5 */
export const leadIndent = s => { const m = String(s || '').match(/^[ \t\u3000\u00A0]*/)[0]; let n = 0; for (const c of m) n += c === '\u3000' ? 1 : c === '\t' ? 2 : 0.5; return n; };
export function textToLines(text) {
  const src = String(text || '').replace(/\r\n?/g, '\n').replace(/\f/g, '\n\n').split('\n');
  const lead = src.map(leadIndent);
  const raw = src.map(normalizeLine);
  const lens = raw.filter(Boolean).map(s => [...s].length);
  const L = pct(lens, 0.8);
  const hard = L >= 15 && lens.filter(n => n >= 0.9 * L).length >= lens.length * 0.4 && lens.length >= 6;
  const out = [], ind = [];
  let cur = null, curFull = false, curInd = null;
  raw.forEach((t, i) => {
    if (!t) { if (cur) { out.push(cur); ind.push(curInd); } cur = null; curFull = false; return; }
    if (cur && ((hard && curFull && !startsBlock(t)) || (parenOpen(cur) && closesSoon(t)))) cur = joinText(cur, t);
    else { if (cur) { out.push(cur); ind.push(curInd); } cur = t; curInd = lead[i]; }
    curFull = hard && [...t].length >= 0.9 * L && !/[。！？」』）：:]$/.test(t);
  });
  if (cur) { out.push(cur); ind.push(curInd); }
  out.indents = ind;
  return out;
}

/** 網頁轉來的 Markdown → 邏輯行（拿掉連結、圖片、強調、清單符號、導覽列） */
export function markdownToLines(md) {
  let s = String(md || '').replace(/\r\n?/g, '\n');
  // r.jina.ai 的檔頭
  const mc = s.indexOf('Markdown Content:');
  let title = '';
  const tm = s.match(/^Title:\s*(.+)$/m);
  if (tm) title = tm[1].trim();
  if (mc >= 0) s = s.slice(mc + 'Markdown Content:'.length);
  s = s
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[!\[[^\]]*\]\([^)]*\)\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\((?:[^()]|\([^)]*\))*\)/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/(^|[^*])\*(?!\s)([^*\n]+)\*/g, '$1$2');
  const lines = [];
  const setext = s.split('\n');
  for (let i = 0; i < setext.length; i++) {
    let t = setext[i];
    const next = setext[i + 1] || '';
    if (/^\s*(=+|-+)\s*$/.test(next) && t.trim()) { lines.push((/=/.test(next) ? '## ' : '### ') + t.trim()); lines.push(''); i++; continue; }
    if (/^\s*([-*_]\s*){3,}$/.test(t)) { lines.push(''); continue; }
    t = t.replace(/^\s*>\s?/, '').replace(/^\s*[-*+]\s+/, '').replace(/^\s*\|/, '').replace(/\|\s*$/, '').replace(/\s*\|\s*/g, '　');
    const h = t.match(/^\s*(#{1,6})\s+(.*)$/);
    if (h) { lines.push((h[1].length <= 2 ? '## ' : '### ') + h[2].trim()); lines.push(''); continue; }
    lines.push(t);
  }
  const out = textToLines(lines.join('\n'))
    .map(t => t.replace(/^(#{2,3} )\s*/, '$1'))
    .filter(t => t.replace(/^#{2,3} /, '').length >= 2)
    .filter(t => !/^(https?:\/\/\S+|回報|回目錄|上一篇|下一篇|回頁首|簡|简|繁|A\+|A-|書卷|信息|讀經|目錄)$/.test(t.replace(/^#{2,3} /, '')))
    .map(t => t.replace(/\s*回報$/, ''))
    .filter(t => !/^(Copyright|©)|版權所有/i.test(t))
    .filter(t => !/^(回目錄|上一篇|下一篇|回頁首|回報|簡|简|繁|　)+$/.test(t))
    .filter((t, i, a) => !(/^#{2,3} /.test(t) && a.indexOf(t) < i));
  return { lines: dropNonCjk(out), title };
}

/** 以中文為主的文件：拿掉完全沒有中文字的短行（播放器按鈕、選單等雜訊） */
const HAS_CJK = /[\u3400-\u9fff]/;
export function dropNonCjk(lines) {
  const all = lines.join('');
  const cjk = (all.match(/[\u3400-\u9fff]/g) || []).length;
  if (cjk < all.replace(/\s/g, '').length * 0.5) return lines;
  return lines.filter(t => HAS_CJK.test(t) || [...t].length > 60);
}

/** HTML 原始碼（上傳的 .html）→ 邏輯行 */
export function htmlToLines(html) {
  const doc = new DOMParser().parseFromString(String(html || ''), 'text/html');
  doc.querySelectorAll('script,style,noscript,nav,header,footer,form,button,input,select,svg,iframe').forEach(n => n.remove());
  const out = [];
  const title = (doc.querySelector('title') || {}).textContent || '';
  const walk = node => {
    for (const c of node.children) {
      const tag = c.tagName;
      if (/^H[1-6]$/.test(tag)) { const t = normalizeLine(c.textContent); if (t) out.push((tag <= 'H2' ? '## ' : '### ') + t); }
      else if (/^(P|LI|BLOCKQUOTE|PRE|DT|DD|TD|TH|FIGCAPTION)$/.test(tag) || (tag === 'DIV' && !c.querySelector('p,div,h1,h2,h3,h4,h5,h6,li,table,blockquote'))) {
        for (const part of (c.innerText || c.textContent).split(/\n+/)) { const t = normalizeLine(part); if (t) out.push(t); }
      } else walk(c);
    }
  };
  walk(doc.body || doc.documentElement);
  return { lines: dropNonCjk(out.filter(t => !/^(回報|回目錄|上一篇|下一篇|回頁首|簡|简)$/.test(t))), title: normalizeLine(title) };
}
