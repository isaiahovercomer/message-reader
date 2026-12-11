// 經文行：辨識「一節一行」的經文（弗3:16　…／腓一19　…），以及照逐字稿生成器的「生成綱目附經文」在每一點下面附上恢復本經文。
import { allAbbrs, BOOKS } from './books.js';
import { extractRefs, linesForOutlineRefs } from './zh-refs.js';
import { getVerses, verseLabel } from './text.js';
import { settings } from './store.js';

const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const ABBR = allAbbrs().sort((a, b) => b.length - a.length).map(esc).join('|');
const ZH_N = '[一二三四五六七八九十百零〇○]+';
// 經節標籤：生成器格式「弗3:16」「猶5」「詩23:1~3」，或書報格式「腓一19」「腓一19上」
export const VERSE_LABEL_SOURCE = `(?:參)?(?:${ABBR})(?:\\d{1,3}[:：]\\d{1,3}(?:[~～-]\\d{1,3})?|${ZH_N}\\d{1,3}(?:[上下])?(?:[~～]\\d{1,3}(?:[上下])?)?|\\d{1,3})`;
const VERSE_LINE_RE = new RegExp(`^(${VERSE_LABEL_SOURCE})[　 ]+(?=\\S)`);
const SPLIT_RE = new RegExp(`(?<=[。！？；」』”）　 ])[　 ]*(?=(?:${VERSE_LABEL_SOURCE})[　 ]+[\\u3400-\\u9fff「『])`, 'g');

/** 這一行是不是經文行（開頭是經節標籤，後面接經文） */
export const isVerseLine = s => VERSE_LINE_RE.test(String(s || '').trim());

/** 經文行裏若接了第二節（「…父。弗3:17　使基督…」），拆成一節一行 */
export function splitVerseLines(line) {
  const t = String(line || '').trim();
  if (!isVerseLine(t)) return [t];
  return t.split(SPLIT_RE).map(s => s.trim()).filter(Boolean);
}

/**
 * 生成綱目附經文（照 recovery-transcript merge.js 的 outlineBlocks）：
 * 每個出處逐節列在該點（或讀經）下面，一節一行「弗3:16　經文」；一個出處 40 節以內逐節列出，超過寫「從畧。」；同一點裏重複的節不再列。
 * 文件本來就附了經文的點，不再重複附。
 */
// 只寫節數的出處（「─10節」「─15節上、17節」「─18～19節」）：書卷和章沿用上一層的出處
const VERSE_ONLY_END = /[─—]((?:\d{1,3}(?:[上下]|節)*(?:[～~]\d{1,3}(?:[上下]|節)*)?)(?:[、，,]\d{1,3}(?:[上下]|節)*(?:[～~]\d{1,3}(?:[上下]|節)*)?)*)(?:[；;][^─—]*)?[。．.；;：:，,]*$/;
export function verseOnlyRefs(text, ctx) {
  if (!ctx || !ctx.osis || !ctx.ch) return [];
  const m = String(text || '').match(VERSE_ONLY_END);
  if (!m || !/節/.test(m[1])) return [];
  const refs = [];
  for (const it of m[1].matchAll(/(\d{1,3})(?:[上下]|節)*(?:[～~](\d{1,3}))?/g)) {
    const from = +it[1], to = it[2] ? +it[2] : from;
    if (from && to >= from) refs.push({ osis: ctx.osis, ch: ctx.ch, from, to });
  }
  return refs;
}

/** 這份文件主要講哪一卷：標題、讀經裏出現最多的書名（「腓立比書」「腓立比」都算） */
export function docBook(blocks) {
  const all = blocks.filter(b => b.k !== 'verses').map(b => (b.runs || []).map(r => r.t).join('')).join('\n');
  let best = null, bestN = 0;
  for (const b of BOOKS) {
    const name = b.zh || b[1];
    if (!name) continue;
    const short = name.replace(/[書記]$/, '');
    const n = all.split(name).length - 1 + (short.length >= 3 && short !== name ? all.split(short).length - 1 : 0) * 0.5;
    if (n > bestN) { bestN = n; best = b.osis || b[0]; }
  }
  return best;
}

export async function attachVerses(blocks) {
  const out = []; let missed = 0, added = 0;
  const mainBook = docBook(blocks);
  let lastBook = mainBook;
  const ctxAt = [];                                  // 各層最近一個有書卷有章的出處
  const ancestorCtx = lv => { for (let k = lv - 1; k >= 0; k--) if (ctxAt[k]) return ctxAt[k]; return null; };
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    out.push(b);
    if (b.k !== 'point' && b.k !== 'reading') continue;
    const lv = b.k === 'reading' ? 0 : (b.level || 1);
    ctxAt.length = lv + 1; ctxAt[lv] = null;          // 新的一點：自己這層和更深的上下文清掉
    const text = b.runs.map(r => r.t).join('');
    let refs = extractRefs(text, mainBook || lastBook);   // 每一點的簡寫出處（─四10）預設是這份文件的書卷
    if (refs.length) {
      lastBook = refs[refs.length - 1].osis;
      const r = refs[refs.length - 1];
      if (r.ch) ctxAt[lv] = { osis: r.osis, ch: r.ch };
    } else {
      refs = verseOnlyRefs(text, ancestorCtx(lv));
      if (refs.length) ctxAt[lv] = { osis: refs[0].osis, ch: refs[0].ch };
    }
    if (!refs.length || (blocks[i + 1] && blocks[i + 1].k === 'verses')) continue;
    const lines = await linesForOutlineRefs(refs, getVerses, verseLabel);
    if (lines.length) { out.push({ k: 'verses', level: b.k === 'reading' ? 0 : b.level, runs: [{ t: lines.join('\n'), color: settings.get().colors.verse }], added: true }); added++; }
    else missed++;
  }
  out.missed = missed; out.added = added;
  return out;
}
