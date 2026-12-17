// 綱目自動整理：把各種寫法的編號統一（全形ａ→a、有點沒點、a這／a .／b. 都認得、i ii iii 羅馬數字），
// 再依原檔的縮排，替沒有編號、但縮排比上一點深的行自動補上下一階層的編號；同一階層照順序接下去。
// 階層：壹(1) → 一(2) → 1(3) → a(4) → i／(1)(5) → (a)(6)
// 另外：綱目點結尾的經節出處前面一律用「─」（照 LSM 綱目格式，例如「…得救─腓一19。」）；原檔沒有就補上，—、－、- 統一成 ─。
import { allAbbrs } from './books.js';
const CAP = '壹貳參叁肆伍陸柒捌玖拾';
const ZHN = '一二三四五六七八九十';
const CJK_NEXT = '(?=[\\u3400-\\u9fff「『（(〈《“])';
const SEP = '[ \\t　]*[.．、,，:：)）]?[ \\t　]*';
const RE = {
  cap: new RegExp(`^(拾?[${CAP}]{1,2})(?:[ \\t　]*[、,，.．][ \\t　]*|[ \\t　]+)`),
  zh: new RegExp(`^([${ZHN}]{1,3})(?:[ \\t　]*[、,，.．][ \\t　]*|[ \\t　]+)`),
  pdig: /^[（(][ \t　]*(\d{1,2})[ \t　]*[)）][ \t　]*/,
  plet: /^[（(][ \t　]*([a-z])[ \t　]*[)）][ \t　]*/,
  pzh: new RegExp(`^[（(]([${ZHN}]{1,3})[)）][ \\t　]*`),
  dig: new RegExp(`^(\\d{1,2})(?![\\d節章篇首～~年月日時分])(?![:：/／.．,，]\\d)${SEP}${CJK_NEXT}`),
  dig2: /^(\d{1,2})[.．、][ \t　]*(?=\S)/,
  roman: new RegExp(`^(iii|ii|iv|vi{0,3}|ix|x|i)${SEP}${CJK_NEXT}`),
  let: new RegExp(`^([a-z])${SEP}${CJK_NEXT}`),
};
const toHalf = s => s.replace(/^[ \t　]*([Ａ-Ｚａ-ｚ０-９（）．、]+)/, m => m.replace(/[Ａ-Ｚａ-ｚ０-９（）．]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)));
const ROMAN = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x', 'xi', 'xii'];
const zhN = (n, d) => (n <= 10 ? d[n - 1] : n < 20 ? d[9] + d[n - 11] : d[Math.floor(n / 10) - 1] + d[9] + (n % 10 ? d[n % 10 - 1] : ''));

/** 第 n 個（從 1 起）的編號，照各階層的寫法 */
export function labelText(level, n, style) {
  if (level === 1) return zhN(n, ['壹', '貳', '參', '肆', '伍', '陸', '柒', '捌', '玖', '拾']);
  if (level === 2) return zhN(n, ZHN.split(''));
  if (level === 3) return String(n);
  if (level === 4) return String.fromCharCode(96 + ((n - 1) % 26) + 1);
  if (level === 5) return style === 'pdig' ? `(${n})` : (ROMAN[n - 1] || `(${n})`);
  return `(${String.fromCharCode(96 + ((n - 1) % 26) + 1)})`;
}
const gapFor = lab => (/^[\dA-Za-z(]/.test(lab) ? ' ' : '　');

/** 認行首的編號：回傳 { level, type, n, label, rest } 或 null。prev 用來分辨 i 是字母還是羅馬數字 */
export function detectLabel(line, prev = {}) {
  const t = toHalf(String(line || '').replace(/^[ \t　]+/, ''));
  let m;
  if ((m = t.match(RE.cap))) return { level: 1, type: 'cap', label: m[1], rest: t.slice(m[0].length) };
  if ((m = t.match(RE.pzh))) return { level: 5, type: 'pdig', label: `(${m[1]})`, rest: t.slice(m[0].length) };
  if ((m = t.match(RE.zh))) return { level: 2, type: 'zh', label: m[1], rest: t.slice(m[0].length) };
  if ((m = t.match(RE.pdig))) return { level: 5, type: 'pdig', label: `(${m[1]})`, n: +m[1], rest: t.slice(m[0].length) };
  if ((m = t.match(RE.plet))) return { level: 6, type: 'plet', label: `(${m[1]})`, rest: t.slice(m[0].length) };
  if ((m = t.match(RE.dig) || t.match(RE.dig2))) return { level: 3, type: 'dig', label: m[1], n: +m[1], rest: t.slice(m[0].length) };
  const r = t.match(RE.roman), l = t.match(RE.let);
  if (r) {
    const one = r[1].length === 1;
    // 單一個 i／v／x：上一個字母是 h／u／w 就是字母，否則（已經在羅馬數字裏、或接在字母點底下）是羅馬數字
    const letterNext = one && prev.letter && String.fromCharCode(prev.letter.charCodeAt(0) + 1) === r[1];
    if (!letterNext && (!one || prev.letter || prev.roman)) return { level: 5, type: 'roman', label: r[1], n: ROMAN.indexOf(r[1]) + 1, rest: t.slice(r[0].length) };
  }
  if (l) return { level: 4, type: 'let', label: l[1], n: l[1].charCodeAt(0) - 96, rest: t.slice(l[0].length) };
  return null;
}

const SPECIAL = /^(@@ |\||!\[|#{1,3} |讀經|總題|第[一二三四五六七八九十百]+[篇章講]|Scripture Reading|GENERAL SUBJECT|參考書目|詩歌|附註|註[:：])/;
const VERSE = /^(?:參)?[㐀-鿿]{1,2}\d{1,3}[:：]\d/;

/**
 * entries：[{ text, indent }]（indent＝原檔縮排，以「字」為單位；不知道就是 null）
 * 回傳整理好的行：編號統一成「壹　」「一　」「1 」「a 」「i 」「(1) 」，沒編號但縮排較深的補上編號。
 */
export function autoOutline(entries) {
  const out = [];
  const lv = [];                    // out 每一行的階層（不是綱目點就是 0）
  const stack = [];                 // 目前所在的點：[{ level, indent, type }]
  const count = {};                 // 每一階層目前數到幾（上一層換了就重來）
  const prev = { letter: null, roman: null };
  const reset = lv => { for (let k = lv + 1; k <= 6; k++) count[k] = 0; };
  for (const e of entries) {
    const text = String(e.text || '').trim();
    const indent = Number.isFinite(e.indent) ? e.indent : null;
    if (!text) continue;
    // 頁籤行：每個頁籤重新數編號；表格行原樣
    if (/^@@ /.test(text)) { out.push(text); lv.push(0); stack.length = 0; reset(0); prev.letter = prev.roman = null; continue; }
    if (/^\||^!\[/.test(text)) { out.push(text); lv.push(0); continue; }
    const d = SPECIAL.test(text) || VERSE.test(text) ? null : detectLabel(text, prev);
    if (d) {
      const n = d.n || (count[d.level] || 0) + 1;
      count[d.level] = n; reset(d.level);
      if (d.level === 4) { prev.letter = d.label; prev.roman = null; }
      else if (d.level === 5) prev.roman = d.label;
      else if (d.level < 4) { prev.letter = null; prev.roman = null; }
      while (stack.length && stack[stack.length - 1].level >= d.level) stack.pop();
      const ch = ctxChapter(stack);
      const body = addRefDash(d.rest.trim(), { ch });
      stack.push({ level: d.level, indent, type: d.type, parentIndent: stack.length ? stack[stack.length - 1].indent : null, ch: refChapter(body) || ch });
      out.push(d.label + gapFor(d.label) + body); lv.push(d.level);
      continue;
    }
    // 沒有編號、接在一個還沒說完的長句後面（上一行結尾不是句號、冒號、出處，又差不多排滿一行）：
    // 是原檔硬換行斷開的同一句，接回去，不當成下一層的點
    const prevOut = out[out.length - 1];
    // 只在匯入原檔時（知道縮排）做；書架上、編輯器裏的文件，換行是使用者自己斷的，不動
    if (indent != null && prevOut != null && lv[lv.length - 1] && [...prevOut].length >= 22 && !/[。．.：:；;！!？?」』）)\d上下節]$/.test(prevOut)
        && !SPECIAL.test(text) && !VERSE.test(text)) {
      const k = out.length - 1;
      const joined = prevOut + text.replace(/^[ 　]+/, '');
      const m = joined.match(/^(\S+?)([ 　])([\s\S]*)$/);
      out[k] = m ? m[1] + m[2] + addRefDash(m[3], { ch: ctxChapter(stack.slice(0, -1)) }) : joined;
      if (stack.length && !stack[stack.length - 1].ch) stack[stack.length - 1].ch = refChapter(out[k]);
      continue;
    }
    // 沒有編號：只有知道縮排、而且縮排得比某一點的文字還深，才自動補編號
    const top = stack[stack.length - 1];
    if (indent == null || !top || top.indent == null || SPECIAL.test(text) || VERSE.test(text) || /^[，。；：、）」』]/.test(text)) { out.push(text); lv.push(0); continue; }
    let level;
    if (indent >= top.indent + 1) level = Math.min(top.level + 1, 6);           // 比上一點深：下一階層
    else {
      // 跟某一層的點對齊、而且那一層本來就比上一層縮排（原檔真的用縮排分層）：當那一層的下一點
      let best = null;
      for (const s of stack) if (s.indent != null && Math.abs(s.indent - indent) < 1 && s.parentIndent != null && s.indent >= s.parentIndent + 1) best = s;
      if (!best) { out.push(text); lv.push(0); continue; }
      level = best.level;
    }
    while (stack.length && stack[stack.length - 1].level >= level) stack.pop();
    const n = (count[level] || 0) + 1;
    count[level] = n; reset(level);
    const style = level === 5 && stack.some(s => s.type === 'pdig') ? 'pdig' : '';
    const label = labelText(level, n, style);
    if (level === 4) { prev.letter = label; prev.roman = null; }
    if (level === 5) prev.roman = label;
    const ch = ctxChapter(stack);
    const body = addRefDash(text, { ch });
    stack.push({ level, indent, type: 'auto', parentIndent: stack.length ? stack[stack.length - 1].indent : null, ch: refChapter(body) || ch });
    out.push(label + gapFor(label) + body); lv.push(level);
  }
  // 句尾標點：底下還有下一層的點 → 「：」；沒有 → 「。」（照 LSM 綱目格式，標點放在出處後面）
  for (let i = 0; i < out.length; i++) {
    if (!lv[i]) continue;
    let j = i + 1;
    while (j < out.length && !lv[j] && (VERSE.test(out[j]) || SPECIAL_SKIP.test(out[j]))) j++;   // 跳過附上的經文
    if (j < out.length && !lv[j] && !SPECIAL.test(out[j])) continue;   // 「參考書目」這類不算接續          // 後面接的是沒有編號的文字（可能是句子接續或說明），不動
    out[i] = endPunct(out[i], j < out.length && lv[j] > lv[i] ? '：' : '。');
  }
  return out;
}
const SPECIAL_SKIP = /^(?:參)?[㐀-鿿]{1,2}[一二三四五六七八九十○〇]+\d/;   // 「腓一1　…」這種經文行

/** 把句尾標點換成 p；問號、驚嘆號保留 */
export function endPunct(line, p) {
  const t = String(line).replace(/[ 　]+$/, '');
  if (/[？！?!]$/.test(t)) return t;
  const core = t.replace(/[。．.；;：:，,、]+$/, '');
  if (!core || /^\S+$/.test(core) && core.length <= 4) return t;   // 只有編號，不加
  return core + p;
}

/* ---------- 上一層出處的章（給只寫節數的出處用） ---------- */
const ctxChapter = stack => { for (let k = stack.length - 1; k >= 0; k--) if (stack[k].ch) return stack[k].ch; return null; };
/** 點的文字結尾出處裏的章：「…─四10～20：」→ 4；只有節數或沒有出處 → null */
export function refChapter(text) {
  const m = String(text || '').match(/[─—](?:參)?[\u3400-\u9fff]{0,2}?([一二三四五六七八九十百]+)\d[^─—]*$/);
  return m ? ZH_NUM(m[1]) : null;
}

/* ---------- 經節出處前的破折號 ---------- */
const ABBR = allAbbrs().map(a => a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).sort((a, b) => b.length - a.length).join('|');
const CHN = '[一二三四五六七八九十○〇]+';
const VS = '\\d{1,3}[上下]?(?:～\\d{1,3}[上下]?)?節?';
const CROSS = `(?:～${CHN}\\d{1,3}[上下]?)?`;
const BOOK_ONE = `(?:參)?(?:${ABBR})${CHN}${VS}${CROSS}`;
const MORE = `(?:[，,、](?:(?:參)?(?:${ABBR}))?(?:${CHN})?${VS}${CROSS})*`;
const CHUNK_BOOK = `${BOOK_ONE}${MORE}`;
const CHUNK_BARE = `(?:${CHN})?${VS}${CROSS}(?:[，,](?:${CHN})?${VS}${CROSS})*`;
const DASHED = new RegExp(`[ 　]*(?:—|－|─|–|―|-{1,2})[ 　]*(${CHUNK_BOOK}|${CHUNK_BARE})$`);
const BOOK_END = new RegExp(`(?<=[\\u3400-\\u9fff」』）)A-Za-z0-9])[ 　]*(${CHUNK_BOOK})$`);
const GLUED_CH = new RegExp(`(?<=[\\u3400-\\u9fff」』）])(${CHN}${VS}${CROSS}(?:[，,](?:${CHN})?${VS}${CROSS})*)$`);
const BARE_END = new RegExp(`[ 　]+(${CHUNK_BARE})$`);

// 聖經人名、地名、書名的最後一個字剛好是書卷簡稱（提摩太的「太」＝馬太福音、摩西的「西」＝歌羅西書…）：
// 出處緊接在這些詞後面時，那個字是名字的一部分，不是書卷，例如「保羅和提摩太一1」＝腓立比書一1
const NAME_ENDS = ['提摩太', '加拉太', '馬太', '猶太', '希伯來', '歌羅西', '摩西', '路加', '馬可', '彼得', '路得', '提多', '彼拉多', '腓利門', '所羅門',
  '約書亞', '以賽亞', '撒迦利亞', '俄巴底亞', '以利亞', '馬利亞', '瑪利亞', '撒瑪利亞', '亞細亞', '庇哩亞', '挪亞', '亞拿尼亞', '西番雅', '哈該', '約伯', '雅歌', '哀歌',
  '約珥', '約拿', '亞拿', '哈拿', '那鴻', '以西結', '以斯拉', '撒拉', '西拉', '百基拉', '亞居拉', '掃羅', '使徒行傳', '傳道', '保羅', '大數的掃羅'];
const NAME_END_RE = new RegExp(`(?:${NAME_ENDS.sort((a, b) => b.length - a.length).join('|')})$`);

// 綱目文字優先：出處前面那個字如果跟前面的字組成一個詞（聖徒、使徒、應該、出來…），它是綱目文字，不是書卷簡稱。
// 例如「經歷基督與關心聖徒一20～21」＝關心聖徒─一20～21，不是使徒行傳一20～21
const WORDS = ['聖徒', '使徒', '信徒', '門徒', '教徒', '學徒', '歹徒',
  '付出', '指出', '顯出', '發出', '生出', '流出', '活出', '說出', '看出', '走出', '傳出', '舉出', '列出', '提出', '突出', '分出', '湧出', '產出',
  '獲得', '曉得', '使得', '覺得', '記得', '值得', '懂得', '取得', '贏得', '認得', '捨得', '免得', '總得',
  '勝利', '權利', '順利', '便利', '人民', '選民', '子民', '國民', '經書', '讀書', '聖書', '書信',
  '君王', '國王', '為王', '作王', '掌王', '時代', '世代', '交代', '後代', '取代', '替代', '詩歌', '唱歌', '讚美詩',
  '如何', '任何', '為何', '幾何', '應該', '不可', '寧可', '許可', '認可', '道路', '走路', '出路', '生路', '窄路', '新約', '舊約', '盟約', '立約', '契約',
  '增加', '更加', '參加', '附加', '東西', '大門', '窄門', '進門', '出門', '出來', '起來', '將來', '原來', '後來', '從來', '未來', '回來', '下來', '上來', '過來', '進來', '本來', '向來', '帶來', '到來',
  '優雅', '文雅', '團結', '聯結', '連結', '終結', '總結', '歸結', '悲哀', '宣傳', '流傳', '相傳', '比賽', '不但', '開啟', '戰士', '人士', '博士', '教士', '一番', '森林', '基督徒'];
const WORD_RE = new RegExp(`(?:${WORDS.sort((a, b) => b.length - a.length).join('|')})$`);
// 已經有「─」的（例如之前自動加錯的「聖─徒一20」）：只認「─」前面那個字幾乎不會自己收尾的詞，免得把「相信─徒十六31」改壞
const STRONG = ['聖徒', '使徒', '應該', '如何', '任何', '為何', '曉得', '獲得', '東西', '將來', '原來', '從來', '未來', '基督徒'];
const STRONG_RE = new RegExp(`(?:${STRONG.join('|')})$`);
const isTextWord = (before, ab, strict) => ab.length === 1 && (NAME_END_RE.test(before + ab) || (strict ? STRONG_RE : WORD_RE).test(before + ab));
const bookOf = chunk => { const m = chunk.match(new RegExp(`^(?:參)?(${ABBR})`)); return m ? m[1] : ''; };

/** 綱目點的文字：結尾若是經節出處，前面放「─」 */
// 這些詞以「一」結尾（是一、合一、唯一…）：後面接節數時，「一」是文字，不是打錯的破折號
const ONE_WORD = /(?:是|為|爲|合|成|歸|唯|惟|統|同|專|單|獨|劃|第|萬|一|聯為|調為|聯結為)一$/;
// 中文數字章數（一～百五十）
const ZH_NUM = s => { const d = '一二三四五六七八九'; let n = 0, cur = 0; for (const c of s) { if (c === '十') { n += (cur || 1) * 10; cur = 0; } else if (c === '百') { n += (cur || 1) * 100; cur = 0; } else cur = d.indexOf(c) + 1; } return n + cur; };
export const zhChapter = ZH_NUM;

/**
 * 打錯成「一」的破折號：「出於生命一 10」「生命一—10節」→「出於生命—10」。
 * 「一」和數字之間有空白或破折號，就一定不是章數（真的章數「一10」不會隔開）；
 * 緊貼的「一10」只有在上一層出處的章不是第一章時，才當成打錯的破折號（第一章時兩種讀法同一節）。
 */
function fixOneDash(t, ch) {
  const m = t.match(/^([\s\S]*?[\u3400-\u9fff」』）)])一([ 　]*(?:[─—－–-][ 　]*)?|)(\d{1,3}(?:[上下]|節)*(?:[～~-]\d{1,3}(?:[上下]|節)*)?(?:[、，,][ 　]*\d{1,3}(?:[上下]|節)*(?:[～~-]\d{1,3}(?:[上下]|節)*)?)*)([。．.；;：:，,]*)$/);
  if (!m) return t;
  const [, before, gap, verses, punct] = m;
  if (ONE_WORD.test(before + '一')) return t;                 // 「與祂是一 5」：一是文字
  // 前面是書卷簡稱（腓一20、弗三16 的「腓」）：那是真的出處，除非簡稱跟前面組成詞（聖徒一20 的「徒」）
  const bm = before.match(new RegExp(`(?:${ABBR})$`));
  if (bm && !isTextWord(before.slice(0, -bm[0].length), bm[0], false)) return t;
  if (!gap && !(ch && ch !== 1)) return t;                    // 緊貼又沒有別章的上下文：可能真的是第一章
  return before + '─' + verses + punct;
}

export function addRefDash(text, { ch = null } = {}) {
  let t = fixOneDash(String(text || '').replace(/\\([~～*_\-.])/g, '$1'), ch);   // Markdown 的跳脫「\~」先拿掉
  // 節的範圍統一用「～」：5-6、6~7、3－4 → 5～6
  t = t.replace(/(\d)[ 　]*[-–－~][ 　]*(?=\d)/g, '$1～');
  const m = t.match(/^([\s\S]*?)([。．.；;：:，,]*)$/);
  let core = m[1].replace(/[ 　]+$/, ''), punct = m[2];
  let r;
  const full = c => c.replace(/[ 　]*,[ 　]*/g, '，');          // 出處裏的逗號用全形
  if ((r = core.match(DASHED))) {
    const before = core.slice(0, r.index), ab = bookOf(r[1]);
    const tight = /^[─—－–―-]/.test(core.slice(r.index));   // 「─」緊貼前面的字
    if (ab && tight && /^[^參]/.test(r[1]) && isTextWord(before, ab, true)) core = before + ab + '─' + full(r[1].slice(ab.length));
    else core = before + '─' + full(r[1]);
  }
  else if ((r = core.match(BOOK_END))) {
    const ab = bookOf(r[1]);
    const before = core.slice(0, r.index).replace(/[ 　]+$/, '');
    const glued = before.length === r.index;            // 簡稱緊接在前面的字後面（沒有空白）
    if (glued && !/^參/.test(r[1]) && isTextWord(before, ab, false)) {
      // 是名字的最後一個字：破折號放在名字後面，出處只剩章節（沿用這份綱目的書卷）
      core = before + ab + '─' + full(r[1].slice(r[1].indexOf(ab) + 1));
    } else core = before + '─' + full(r[1]);
  }
  else if ((r = core.match(BARE_END)) && /\d/.test(r[1]) && r.index > 0) core = core.slice(0, r.index) + '─' + full(r[1]);
  // 中文章數緊接著阿拉伯數字（「問安一2」「喜樂四4～7」）：一定是章節，前面補「─」（「第一2」除外）
  else if ((r = core.match(GLUED_CH)) && !/[第每]$/.test(core.slice(0, r.index))) core = core.slice(0, r.index) + '─' + full(r[1]);
  // 出處只有節數（沒有書卷、沒有章）：數字後面加「節」，例如「─16」→「─16節」、「─6～8」→「─6～8節」
  core = core.replace(/─([\d～上下，、]+)$/, (all, v) => (/\d/.test(v) && /[\d上下]$/.test(v) ? '─' + v + '節' : all));
  return core + punct;
}

/** 書架上已經存的文件（不知道縮排）：只把編號寫法統一 */
export const normalizeOutlineLines = lines => autoOutline(lines.map(text => ({ text, indent: null })));
