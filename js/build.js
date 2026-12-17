// 邏輯行 → 文件區塊（blocks）。綱目照逐字稿生成器的 LSM 綱目規則（壹 → 一 → 1. → a.），信息照生命讀經的「篇題＋小標＋段落」。
import { parseOutlineRows } from './outline-parse.js';
import { refRuns } from './doc.js';
import { settings } from './store.js';
import { isVerseLine, splitVerseLines } from './verses.js';
import { normalizeLine, isTermItem, isPoint } from './clean.js';
import { normalizeOutlineLines } from './outline-auto.js';
import { splitTabs, TAB_RE, detectTabs } from './tabs.js';
import { IMG_RE } from './images.js';

const MSG_HEAD = /^(第[一二三四五六七八九十百]+[篇章講])[ 　:：、]*(.*)$/;
const END_PUNCT = /[。！？；，、：」』）)…!?;,:]$/;
const plain = t => stripMarks(String(t || '').replace(/^#{1,3} /, ''));

/** 行內格式：**粗體**、==螢光標示==（編輯模式加上的），其餘照經節出處上色 */
export function richRuns(text) {
  const parts = String(text).split(/(\*\*[^*\n]+?\*\*|==[^=\n]+?==)/);
  const out = [];
  for (const part of parts) {
    if (!part) continue;
    if (/^\*\*[\s\S]+\*\*$/.test(part)) out.push(...refRuns(part.slice(2, -2), { bold: true }));
    else if (/^==[\s\S]+==$/.test(part)) out.push(...refRuns(part.slice(2, -2), { mark: true }));
    else out.push(...refRuns(part));
  }
  return out.length ? out : [{ t: '' }];
}
const stripMarks = t => String(t).replace(/\*\*([^*\n]+?)\*\*|==([^=\n]+?)==/g, '$1$2');

/** 自動判斷：綱目（outline）或信息文字（message） */
export function detectMode(lines) {
  const rows = parseOutlineRows(normalizeOutlineLines(lines.map(plain)).join('\n'));
  const points = rows.filter(r => r.k === 'point').length;
  const longText = rows.filter(r => r.k === 'text' && [...r.text].length > 60).length;
  return points >= 3 && points >= longText ? 'outline' : 'message';
}

/** 標題：篇題或第一個標題；沒有就用來源名稱 */
export function guessTitle(lines, fallback = '') {
  // 有頁籤的文件：抬頭的第一行，或第一個頁籤裏的第一個大標題（週訊的「台中市召會週訊 第2240期」）
  if (lines.some(l => TAB_RE.test(l))) {
    const fi = lines.findIndex(l => TAB_RE.test(l));
    const top = lines.slice(0, fi).map(l => plain(l).trim()).find(Boolean);
    if (top && [...top].length <= 40 && !/[。！？]$/.test(top)) return top;
    const h2 = lines.slice(fi, fi + 40).find(l => /^## /.test(l));
    if (h2) return plain(h2).trim();
  }
  lines = lines.filter(l => !TAB_RE.test(l) && !/^\|/.test(l) && !IMG_RE.test(String(l).trim()));
  const head = lines.slice(0, 20);
  const book = head.find(l => /^## /.test(l));
  for (const raw of head) {
    const m = plain(raw).trim().match(MSG_HEAD);
    if (m && m[2]) return (book && book !== raw ? plain(book) + ' ' : '') + `${m[1]}　${m[2]}`;
  }
  // 篇序自己一行（「第二篇」），下一行短的是篇題
  const ni = head.findIndex(l => /^第[一二三四五六七八九十百]+[篇章講]$/.test(plain(l).trim()));
  if (ni >= 0 && head[ni + 1]) {
    const t2 = plain(head[ni + 1]).trim();
    if ([...t2].length <= 40 && !/[。！？]$/.test(t2) && !/^(讀經|總題)[：:]/.test(t2)) {
      const top = ni > 0 ? plain(head[0]).trim() : '';
      return (top && [...top].length <= 24 && !/^(讀經|總題)/.test(top) ? top + ' ' : '') + plain(head[ni]).trim() + '　' + t2;
    }
  }
  if (book) return plain(book).trim();
  const first = plain(lines.find(l => plain(l).trim()) || '').trim();
  if (first && [...first].length <= 40 && !/[。！？]$/.test(first)) return first;
  return fallback || '未命名信息';
}

const isHeadingText = (t, next) => {
  const n = [...t].length;
  return n >= 2 && n <= 26 && !END_PUNCT.test(t) && !/^[『「“(（]/.test(t) && !!next;
};

/** Markdown 表格行 → { head, rows } */
export function parseTable(lines) {
  const cells = l => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim());
  const body = lines.filter(l => !/^\|[\s\-:|]+\|$/.test(l.trim()));
  const [head = [], ...rows] = body.map(cells);
  return { head, rows };
}
const tableBlock = lines => { const t = parseTable(lines); return { k: 'table', head: t.head, rows: t.rows, src: lines.join('\n'), runs: [{ t: [t.head, ...t.rows].map(r => r.join('\t')).join('\n') }] }; };

/**
 * 整份文件 → blocks：有頁籤（@@ 行）時，每個頁籤各自判斷綱目或信息、各自排版；
 * 每個 block 帶 tab（頁籤序號，抬頭是 -1），頁籤開頭有一個 tabmark。
 */
/** 括號原則：一句話的「（…）」被換行切開（例如「（取材自《…》」／「第十三篇）」），顯示前先接回同一段 */
export function mendParens(lines) {
  const out = [];
  for (const l of lines) {
    const prev = out.length ? out[out.length - 1] : null;
    const t = String(l), p = prev == null ? '' : String(prev);
    const open = (p.match(/[（(]/g) || []).length > (p.match(/[）)]/g) || []).length;
    if (prev != null && open && /^[^（(]{0,16}[）)]/.test(t.trim()) && !/^(\||@@ |!\[)/.test(t) && !/^(\||@@ |!\[)/.test(p))
      out[out.length - 1] = p.replace(/\s+$/, '') + t.trim();
    else out.push(l);
  }
  return out;
}

/** 聯絡資訊（地址、電話、傳真、Email、網址）：用小字列出，不當內文 */
const INFO_RE = /^(?:(?:TEL|FAX|E[-－—]?MAIL|Email|電話|傳真|地址|網址|網站|信箱|LINE(?: ID)?)\s*[：:]|https?:\/\/\S+$|www\.\S+$|[\w.+-]+@[\w-]+(?:\.[\w-]+)+$|.{0,8}[區市縣鄉鎮]?.{1,10}[路街大道](?:[一二三四五六七八九十]段)?.{0,10}號(?:\d+樓)?$)/i;
export const isInfoLine = t => { const s = String(t || '').trim(); return [...s].length <= 60 && INFO_RE.test(s); };

/** 顯示前的修補：括號接回；網址後面直接接中文就分行；「E-MAIL:」單獨一行就跟下一行的信箱接起來；英數中間的全形「－」改回「-」 */
export function mendLines(lines) {
  const out = [];
  for (let l of mendParens(lines)) {
    let t = String(l);
    if (/^(\||@@ |!\[)/.test(t)) { out.push(l); continue; }
    const m = t.trim().match(/^((?:https?:\/\/|www\.)[\x21-\x7e]+?)([\u3400-\u9fff].*)$/);
    if (m) { out.push(m[1], m[2]); continue; }
    const prev = out.length ? String(out[out.length - 1]).trim() : '';
    if (/^(?:E[-－—]?MAIL|Email|電子信箱|信箱)\s*[：:]$/i.test(prev) && /^[\w.+-]+@[\w-]+(?:\.[\w-]+)+$/.test(t.trim())) { out[out.length - 1] = prev + ' ' + t.trim(); continue; }
    out.push(l);
  }
  return out.map(l => (isInfoLine(l) ? String(l).replace(/(?<=[A-Za-z0-9])[－—─](?=[A-Za-z0-9])/g, '-') : l));
}

export function buildDocBlocks(lines, mode) {
  lines = mendLines(lines);
  // 書架上以前存的文件沒有頁籤行：顯示時也試著分頁籤（存的內容不變，編輯存檔後才寫進去）
  if (!lines.some(l => TAB_RE.test(l))) {
    const auto = detectTabs(lines.map(text => ({ text, indent: null, head: 0 })));
    if (auto.length !== lines.length || auto.some(e => TAB_RE.test(e.text))) lines = auto.map(e => e.text);
  }
  const { head, tabs } = splitTabs(lines);
  if (!tabs.length) return buildBlocks(lines, mode);
  const out = [];
  if (head.some(l => String(l).trim())) out.push(...buildBlocks(head, 'message').map(b => ({ ...b, tab: -1 })));
  tabs.forEach((t, ti) => {
    out.push({ k: 'tabmark', tab: ti, name: t.name, runs: [{ t: t.name }] });
    const m = t.lines.some(l => String(l).trim()) ? detectMode(t.lines) : 'message';
    for (const b of buildBlocks(t.lines, m)) out.push({ ...b, tab: ti, mode: m, ...(b.anchor ? { anchor: `T${ti + 1}-${b.anchor}` } : {}) });
  });
  return out;
}

/** lines → blocks。mode: 'outline' | 'message' */
export function buildBlocks(lines, mode) {
  if (mode === 'outline') lines = normalizeOutlineLines(lines);   // 編號寫法統一（全形ａ、a這、a .、ii在…）
  const verse = settings.get().colors.verse;
  const blocks = [];
  const src = [];
  // 「第四十七篇　在我們實際生活裡常時的救恩」拆成篇序＋篇題；「## 」「### 」保留給標題
  let titled = false;
  // 書架上的舊資料也先過一次純文字清理（亂碼、怪空白）
  for (const raw of lines.flatMap(l => (/^\|/.test(l) || TAB_RE.test(l) || IMG_RE.test(String(l).trim()) ? [String(l).trim()] : splitVerseLines((l.match(/^#{2,3} /) || [''])[0] + normalizeLine(l.slice((l.match(/^#{2,3} /) || [''])[0].length)))))) {
    if (/^\|/.test(raw)) { const prev = src[src.length - 1]; if (prev && prev.k === 'table') prev.lines.push(raw); else src.push({ k: 'table', lines: [raw] }); continue; }
    if (TAB_RE.test(raw)) { src.push({ k: 'tabmark', text: raw.match(TAB_RE)[1].trim() }); continue; }
    if (IMG_RE.test(raw)) { const m = raw.match(IMG_RE); src.push({ k: 'img', alt: m[1], hash: m[2], src: raw }); continue; }
    const head = raw.startsWith('### ') ? 'h3' : raw.startsWith('## ') ? 'h2' : '';
    const t = raw.replace(/^#{2,3} /, '').trim();      // 保留 **粗體**、==標示== 和「# 」抬頭
    const tp = stripMarks(t);                           // 判斷類型用的純文字
    if (!tp) continue;
    const m = tp.match(MSG_HEAD);
    if (m && !src.some(r => r.k === 'msgno') && src.length < 12) {
      // 前面的「## 書名」改當文件抬頭（例如「腓立比書生命讀經」）
      src.forEach(r => { if (r.k === 'msgtitle') r.k = 'doctitle'; });
      src.push({ k: 'msgno', text: m[1] });
      if (m[2]) { src.push({ k: 'msgtitle', text: m[2] }); titled = true; }
      continue;
    }
    if (head === 'h2' && !titled) { src.push({ k: 'msgtitle', text: t }); titled = true; continue; }
    if (head) { src.push({ k: 'heading', text: t }); continue; }
    if (isVerseLine(tp)) { src.push({ k: 'verseline', text: t }); continue; }
    if (!head && isInfoLine(tp) && !isPoint(tp)) { src.push({ k: 'info', text: t }); continue; }
    // 「保險：…」這種子項自成一段，不讓綱目解析把它接到上一點後面
    if (isTermItem(tp) && !isPoint(tp) && !/^(讀經|總題|Scripture Reading)/.test(tp)) { src.push({ k: 'term', text: t }); continue; }
    src.push({ k: 'raw', text: t });
  }
  // 綱目解析（讀經、總題、點）：只對一般行分段解析；經文行、子項、標題這些特殊行原樣插回，不會被接到上一點後面
  const rows = [];
  let run = [];
  const flushRun = () => { if (run.length) rows.push(...parseOutlineRows(run.join('\n'), { join: false })); run = []; };
  for (const r of src) {
    if (r.k === 'raw') run.push(r.text);
    else { flushRun(); rows.push(r); }
  }
  flushRun();
  // 綱目的抬頭：篇序後面的短行＝篇題；總題、篇序之前的短行＝特會名稱
  const short = r => r && r.k === 'text' && [...r.text].length <= 40 && !/[。！？]$/.test(r.text);
  rows.forEach((r, i) => { if (r.k === 'msgno' && short(rows[i + 1]) && !rows.some(x => x.k === 'msgtitle')) rows[i + 1] = { k: 'msgtitle', text: rows[i + 1].text }; });
  const firstHead = rows.findIndex(r => ['subject', 'msgno', 'reading', 'point'].includes(r.k));
  for (let i = 0; i < firstHead && i < 3; i++) if (short(rows[i]) && rows.slice(i + 1, firstHead + 1).some(x => x.k === 'subject' || x.k === 'msgno')) rows[i] = { k: 'doctitle', text: rows[i].text };
  // 沒有篇題時：開頭的短行當篇題
  if (!rows.some(r => r.k === 'msgtitle' || r.k === 'doctitle')) {
    const i = rows.findIndex(r => r.k === 'text' || r.k === 'heading');
    if (i >= 0 && i <= 2 && [...rows[i].text].length <= 40 && !/[。！？]$/.test(rows[i].text)) rows[i] = { k: 'msgtitle', text: rows[i].text };
  }
  let sec = 0, lastLevel = 0;
  rows.forEach((r, i) => {
    const next = rows[i + 1];
    if (r.k === 'point') lastLevel = r.level;
    if (r.k === 'reading') lastLevel = 0;
    switch (r.k) {
      case 'verseline': {
        // 一節一行，連續的經文行併成一個經文區塊，縮排跟著上面那一點
        const prev = blocks[blocks.length - 1];
        if (prev && prev.k === 'verses') prev.runs[0].t += '\n' + r.text;
        else blocks.push({ k: 'verses', level: mode === 'outline' ? lastLevel : 0, runs: [{ t: r.text, color: verse }] });
        break;
      }
      case 'doctitle': case 'subject': case 'msgno': case 'msgtitle':
        blocks.push({ k: r.k, runs: [{ t: r.text }] }); break;
      case 'reading': blocks.push({ k: 'reading', runs: [{ t: r.text, color: verse }] }); break;
      case 'table': blocks.push(tableBlock(r.lines)); break;
      case 'img': blocks.push({ k: 'img', hash: r.hash, alt: r.alt, src: r.src, level: mode === 'outline' ? lastLevel : 0, runs: [{ t: r.alt }] }); break;
      case 'tabmark': blocks.push({ k: 'tabmark', name: r.text, runs: [{ t: r.text }] }); break;
      case 'info': blocks.push({ k: 'info', runs: [{ t: r.text }] }); break;
      case 'heading': blocks.push({ k: 'sec', level: 0, label: '', anchor: 'O' + (++sec), runs: richRuns(r.text) }); break;
      case 'point':
        if (mode === 'outline') blocks.push({ k: 'point', level: r.level, label: r.label, anchor: r.level <= 2 ? 'O' + (++sec) : '', runs: richRuns(r.text) });
        else if ([...r.text].length > 60) blocks.push({ k: 'p', label: r.label, runs: richRuns(r.text) });
        else blocks.push({ k: 'sec', level: r.level, label: r.label, anchor: 'O' + (++sec), runs: richRuns(r.text) });
        break;
      default: {
        const t = r.text;
        if (mode === 'message' && isHeadingText(t, next) && next && (next.k === 'text') && [...next.text].length > 26) blocks.push({ k: 'sec', level: 0, label: '', anchor: 'O' + (++sec), runs: richRuns(t) });
        // 綱目裏、點後面沒有編號的段落（例如「保險：…」「直銷：…」子項）＝綱目內容：黑色，縮排在上一點底下
        else if (mode === 'outline' && lastLevel > 0) blocks.push({ k: 'ptext', level: lastLevel, runs: richRuns(t) });
        else if (mode === 'outline' && [...t].length <= 60) blocks.push({ k: 'text', runs: richRuns(t) });
        else blocks.push({ k: 'p', runs: richRuns(t) });
      }
    }
  });
  return blocks.map(b => (['p', 'text', 'ptext', 'point', 'sec'].includes(b.k) ? { ...b, runs: redQuotes(b.runs, verse) } : b));
}

/** 『』是職事書報引用經文的引號：後面緊接經節出處、或夠長的『…』整段用經文的暗紅色；
 *  短的『』多半是書名（『理財之法』），「」是一般引號，都不變。 */
export function redQuotes(runs, verse) {
  if (!runs.some(r => /[『』]/.test(r.t))) return runs;
  const full = runs.map(r => r.t).join('');
  const keep = new Set();
  const re = /『[^『』]*(?:『[^『』]*』[^『』]*)*』/g; let m;
  while ((m = re.exec(full))) {
    const end = m.index + m[0].length;
    const tail = full.slice(end, end + 4);
    const refFollows = /^[，。；：、]?[（(—─\s]*(?:參)?[\u3400-\u9fff]{1,2}[一二三四五六七八九十百\d]/.test(tail) && charColorAt(runs, end + tail.search(/[\u3400-\u9fff]/)) === verse;
    if (refFollows || [...m[0]].length - 2 >= 12) keep.add(m.index);
  }
  if (!keep.size) return runs;
  return colorQuotes(runs, verse, keep);
}
function charColorAt(runs, idx) {
  let i = 0;
  for (const r of runs) { if (idx < i + r.t.length) return r.color; i += r.t.length; }
  return undefined;
}
function colorQuotes(runs, verse, starts) {
  const out = []; let depth = 0, pos = 0;
  for (const r of runs) {
    let buf = '', inQ = depth > 0;
    const push = () => { if (buf) out.push(inQ ? { ...r, t: buf, color: verse } : { ...r, t: buf }); buf = ''; };
    for (const ch of r.t) {
      const here = pos; pos += ch.length;
      if (ch === '『' && (depth > 0 || starts.has(here))) { if (depth === 0) { push(); inQ = true; } depth++; buf += ch; continue; }
      buf += ch;
      if (ch === '』' && depth > 0) { depth--; if (depth === 0) { push(); inQ = false; } }
    }
    push();
  }
  return out;
}

/** blocks → 純文字（下載 TXT、複製全文用） */
export function blocksToPlain(blocks) {
  const tight = new Set(['point', 'ptext', 'verses', 'msgno', 'msgtitle', 'doctitle', 'subject', 'reading', 'text']);
  let out = '', prev = null;
  for (const b of blocks) {
    const t = b.runs.map(r => r.t).join('');
    let s = t;
    if (b.k === 'point') s = '　'.repeat(b.level - 1) + b.label + (/[A-Za-z.(]|^\d/.test(b.label) ? ' ' : '　') + t;
    else if (b.k === 'sec') s = (b.label ? b.label + '　' : '') + t;
    else if (b.k === 'p') s = '　　' + (b.label ? b.label + '　' : '') + t;
    else if (b.k === 'ptext') s = '　'.repeat(b.level + 1) + t;
    else if (b.k === 'tabmark') s = '【' + t + '】';
    else if (b.k === 'table') s = t;
    else if (b.k === 'img') s = '［圖' + (t ? '：' + t : '') + '］';
    else if (b.k === 'verses') s = t.replace(/\[([^\[\]\n]{1,40})\]/g, '$1').split('\n').map(x => '　'.repeat((b.level || 0) + 1) + x).join('\n');
    out += prev === null ? s : (tight.has(b.k) && tight.has(prev) ? '\n' : '\n\n') + s;
    prev = b.k;
  }
  return out + '\n';
}
