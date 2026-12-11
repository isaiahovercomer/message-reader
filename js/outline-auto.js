// 綱目自動整理：把各種寫法的編號統一（全形ａ→a、有點沒點、a這／a .／b. 都認得、i ii iii 羅馬數字），
// 再依原檔的縮排，替沒有編號、但縮排比上一點深的行自動補上下一階層的編號；同一階層照順序接下去。
// 階層：壹(1) → 一(2) → 1(3) → a(4) → i／(1)(5) → (a)(6)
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

const SPECIAL = /^(#{1,3} |讀經|總題|第[一二三四五六七八九十百]+[篇章講]|Scripture Reading|GENERAL SUBJECT|參考書目|詩歌|附註|註[:：])/;
const VERSE = /^(?:參)?[㐀-鿿]{1,2}\d{1,3}[:：]\d/;

/**
 * entries：[{ text, indent }]（indent＝原檔縮排，以「字」為單位；不知道就是 null）
 * 回傳整理好的行：編號統一成「壹　」「一　」「1 」「a 」「i 」「(1) 」，沒編號但縮排較深的補上編號。
 */
export function autoOutline(entries) {
  const out = [];
  const stack = [];                 // 目前所在的點：[{ level, indent, type }]
  const count = {};                 // 每一階層目前數到幾（上一層換了就重來）
  const prev = { letter: null, roman: null };
  const reset = lv => { for (let k = lv + 1; k <= 6; k++) count[k] = 0; };
  for (const e of entries) {
    const text = String(e.text || '').trim();
    const indent = Number.isFinite(e.indent) ? e.indent : null;
    if (!text) continue;
    const d = SPECIAL.test(text) || VERSE.test(text) ? null : detectLabel(text, prev);
    if (d) {
      const n = d.n || (count[d.level] || 0) + 1;
      count[d.level] = n; reset(d.level);
      if (d.level === 4) { prev.letter = d.label; prev.roman = null; }
      else if (d.level === 5) prev.roman = d.label;
      else if (d.level < 4) { prev.letter = null; prev.roman = null; }
      while (stack.length && stack[stack.length - 1].level >= d.level) stack.pop();
      stack.push({ level: d.level, indent, type: d.type, parentIndent: stack.length ? stack[stack.length - 1].indent : null });
      out.push(d.label + gapFor(d.label) + d.rest.trim());
      continue;
    }
    // 沒有編號：只有知道縮排、而且縮排得比某一點的文字還深，才自動補編號
    const top = stack[stack.length - 1];
    if (indent == null || !top || top.indent == null || SPECIAL.test(text) || VERSE.test(text) || /^[，。；：、）」』]/.test(text)) { out.push(text); continue; }
    let level;
    if (indent >= top.indent + 1) level = Math.min(top.level + 1, 6);           // 比上一點深：下一階層
    else {
      // 跟某一層的點對齊、而且那一層本來就比上一層縮排（原檔真的用縮排分層）：當那一層的下一點
      let best = null;
      for (const s of stack) if (s.indent != null && Math.abs(s.indent - indent) < 1 && s.parentIndent != null && s.indent >= s.parentIndent + 1) best = s;
      if (!best) { out.push(text); continue; }
      level = best.level;
    }
    while (stack.length && stack[stack.length - 1].level >= level) stack.pop();
    const n = (count[level] || 0) + 1;
    count[level] = n; reset(level);
    const style = level === 5 && stack.some(s => s.type === 'pdig') ? 'pdig' : '';
    const label = labelText(level, n, style);
    if (level === 4) { prev.letter = label; prev.roman = null; }
    if (level === 5) prev.roman = label;
    stack.push({ level, indent, type: 'auto', parentIndent: stack.length ? stack[stack.length - 1].indent : null });
    out.push(label + gapFor(label) + text);
  }
  return out;
}

/** 書架上已經存的文件（不知道縮排）：只把編號寫法統一 */
export const normalizeOutlineLines = lines => autoOutline(lines.map(text => ({ text, indent: null })));
