// 經文行：辨識「一節一行」的經文（弗3:16　…／腓一19　…），以及照逐字稿生成器的「生成綱目附經文」在每一點下面附上恢復本經文。
import { allAbbrs } from './books.js';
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
export async function attachVerses(blocks) {
  const out = []; let lastBook = null; let missed = 0, added = 0;
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    out.push(b);
    if (b.k !== 'point' && b.k !== 'reading') continue;
    const text = b.runs.map(r => r.t).join('');
    const refs = extractRefs(text, lastBook);
    if (refs.length) lastBook = refs[refs.length - 1].osis;
    if (!refs.length || (blocks[i + 1] && blocks[i + 1].k === 'verses')) continue;
    const lines = await linesForOutlineRefs(refs, getVerses, verseLabel);
    if (lines.length) { out.push({ k: 'verses', level: b.k === 'reading' ? 0 : b.level, runs: [{ t: lines.join('\n'), color: settings.get().colors.verse }], added: true }); added++; }
    else missed++;
  }
  out.missed = missed; out.added = added;
  return out;
}
