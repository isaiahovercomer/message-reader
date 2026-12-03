// 邏輯行 → 文件區塊（blocks）。綱目照逐字稿生成器的 LSM 綱目規則（壹 → 一 → 1. → a.），信息照生命讀經的「篇題＋小標＋段落」。
import { parseOutlineRows } from './outline-parse.js';
import { refRuns } from './doc.js';
import { settings } from './store.js';

const MSG_HEAD = /^(第[一二三四五六七八九十百]+[篇章講])[ 　:：、]*(.*)$/;
const END_PUNCT = /[。！？；，、：」』）)…!?;,:]$/;
const plain = t => String(t || '').replace(/^#{2,3} /, '');

/** 自動判斷：綱目（outline）或信息文字（message） */
export function detectMode(lines) {
  const rows = parseOutlineRows(lines.map(plain).join('\n'));
  const points = rows.filter(r => r.k === 'point').length;
  const longText = rows.filter(r => r.k === 'text' && [...r.text].length > 60).length;
  return points >= 3 && points >= longText ? 'outline' : 'message';
}

/** 標題：篇題或第一個標題；沒有就用來源名稱 */
export function guessTitle(lines, fallback = '') {
  const head = lines.slice(0, 20);
  const book = head.find(l => /^## /.test(l));
  for (const raw of head) {
    const m = plain(raw).trim().match(MSG_HEAD);
    if (m && m[2]) return (book && book !== raw ? plain(book) + ' ' : '') + `${m[1]}　${m[2]}`;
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

/** lines → blocks。mode: 'outline' | 'message' */
export function buildBlocks(lines, mode) {
  const verse = settings.get().colors.verse;
  const blocks = [];
  const src = [];
  // 「第四十七篇　在我們實際生活裡常時的救恩」拆成篇序＋篇題；「## 」「### 」保留給標題
  let titled = false;
  for (const raw of lines) {
    const head = raw.startsWith('### ') ? 'h3' : raw.startsWith('## ') ? 'h2' : '';
    const t = plain(raw).trim();
    if (!t) continue;
    const m = t.match(MSG_HEAD);
    if (m && !src.some(r => r.k === 'msgno') && src.length < 12) {
      // 前面的「## 書名」改當文件抬頭（例如「腓立比書生命讀經」）
      src.forEach(r => { if (r.k === 'msgtitle') r.k = 'doctitle'; });
      src.push({ k: 'msgno', text: m[1] });
      if (m[2]) { src.push({ k: 'msgtitle', text: m[2] }); titled = true; }
      continue;
    }
    if (head === 'h2' && !titled) { src.push({ k: 'msgtitle', text: t }); titled = true; continue; }
    if (head) { src.push({ k: 'heading', text: t }); continue; }
    src.push({ k: 'raw', text: t });
  }
  // 綱目解析（讀經、總題、點）
  const rawText = src.map(r => (r.k === 'raw' ? r.text : '\u0000' + src.indexOf(r))).join('\n');
  const rows = parseOutlineRows(rawText).map(r => {
    const mm = r.k === 'text' && /^\u0000(\d+)$/.exec(r.text);
    if (mm) return src[+mm[1]];
    return r.text && r.text.includes('\u0000') ? { ...r, text: r.text.replace(/\u0000\d+/g, '') } : r;
  });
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
  let sec = 0;
  rows.forEach((r, i) => {
    const next = rows[i + 1];
    switch (r.k) {
      case 'doctitle': case 'subject': case 'msgno': case 'msgtitle':
        blocks.push({ k: r.k, runs: [{ t: r.text }] }); break;
      case 'reading': blocks.push({ k: 'reading', runs: [{ t: r.text, color: verse }] }); break;
      case 'heading': blocks.push({ k: 'sec', level: 0, label: '', anchor: 'O' + (++sec), runs: refRuns(r.text) }); break;
      case 'point':
        if (mode === 'outline') blocks.push({ k: 'point', level: r.level, label: r.label, anchor: r.level <= 2 ? 'O' + (++sec) : '', runs: refRuns(r.text) });
        else if ([...r.text].length > 60) blocks.push({ k: 'p', label: r.label, runs: refRuns(r.text) });
        else blocks.push({ k: 'sec', level: r.level, label: r.label, anchor: 'O' + (++sec), runs: refRuns(r.text) });
        break;
      default: {
        const t = r.text;
        if (mode === 'message' && isHeadingText(t, next) && next && (next.k === 'text') && [...next.text].length > 26) blocks.push({ k: 'sec', level: 0, label: '', anchor: 'O' + (++sec), runs: refRuns(t) });
        else if (mode === 'outline' && [...t].length <= 60) blocks.push({ k: 'text', runs: refRuns(t) });
        else blocks.push({ k: 'p', runs: refRuns(t) });
      }
    }
  });
  return blocks;
}

/** blocks → 純文字（下載 TXT、複製全文用） */
export function blocksToPlain(blocks) {
  const tight = new Set(['point', 'msgno', 'msgtitle', 'doctitle', 'subject', 'reading', 'text']);
  let out = '', prev = null;
  for (const b of blocks) {
    const t = b.runs.map(r => r.t).join('');
    let s = t;
    if (b.k === 'point') s = '　'.repeat(b.level - 1) + b.label + (/[A-Za-z.(]|^\d/.test(b.label) ? ' ' : '　') + t;
    else if (b.k === 'sec') s = (b.label ? b.label + '　' : '') + t;
    else if (b.k === 'p') s = '　　' + (b.label ? b.label + '　' : '') + t;
    out += prev === null ? s : (tight.has(b.k) && tight.has(prev) ? '\n' : '\n\n') + s;
    prev = b.k;
  }
  return out + '\n';
}
