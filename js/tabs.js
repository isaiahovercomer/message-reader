// 頁籤：文件文字裏一行「@@ 短名」就是一個頁籤的開頭；之前的幾行是文件抬頭（顯示在頁籤列上面）。
// 匯入時依內容自動加上：①週訊固定欄名（水流交通、報告事項…）②綱目的大點（壹、貳、叁）
// ③表格前的統計標題 ④PDF 裏字級比內文大的標題。

export const TAB_RE = /^@@ (.+)$/;
export const isTabLine = t => TAB_RE.test(String(t || ''));
export const tabName = t => (String(t || '').match(TAB_RE) || [])[1]?.trim() || '';

/** lines → { head: 抬頭行, tabs: [{ name, lines }] } */
export function splitTabs(lines) {
  const head = [], tabs = [];
  for (const l of lines) {
    const m = String(l).match(TAB_RE);
    if (m) tabs.push({ name: m[1].trim(), lines: [] });
    else (tabs.length ? tabs[tabs.length - 1].lines : head).push(l);
  }
  return { head, tabs };
}
export const tabNames = text => String(text || '').split('\n').filter(isTabLine).map(tabName);

/** 分享出去的文字：拿掉設成「不分享」的頁籤 */
export function publicText(text, hidden = []) {
  const hide = new Set(hidden || []);
  if (!hide.size) return text;
  const out = []; let skip = false;
  for (const l of String(text || '').split('\n')) {
    const m = l.match(TAB_RE);
    if (m) skip = hide.has(m[1].trim());
    if (!skip) out.push(l);
  }
  return out.join('\n');
}

/* ---------- 自動分頁籤 ---------- */
const squash = t => String(t || '').replace(/[\s　]/g, '');
// 台中市召會週訊每期固定的欄
const KNOWN = [
  [/^全地開展$/, '全地開展'],
  [/^生命讀經問答$/, '生命讀經問答'],
  [/聖經學習單/, '讀經', true],
  [/讀經拾穗/, '讀經', true],
  [/^水流交通$/, '水流交通'],
  [/^專項報導$/, '專項報導'],
  [/^召會生活$/, '召會生活'],
  [/^報告事項$/, '報告事項'],
  [/^禱告事項$/, '禱告事項'],
  [/^召會生活人數(統計)?$/, '人數統計'],
];
const known = (t, isHead) => {
  const s = squash(t);
  for (const [re, name, loose] of KNOWN) if (re.test(s) && (isHead || !loose)) return { name, exact: !loose };
  return null;
};
const CAP = /^(拾?[壹貳參叁参叄叅肆伍陸柒捌玖拾])[、，,．.　 ]/;
const isTable = t => /^\|/.test(String(t || ''));
const DATE_RANGE = /(\d{1,2}\/\d{1,2})\s*[～~\-－至]\s*(\d{1,2}\/\d{1,2})/;

/** 頁籤短名：去掉編號、括號裏的說明、結尾冒號；最多 10 個字 */
export function shortName(text) {
  let t = String(text || '').trim().replace(CAP, '').replace(/^[一二三四五六七八九十]+[、．.]/, '');
  t = t.replace(/[（(][^）)]*[）)]/g, '').replace(/[「」『』"]/g, '').replace(/[：:，,。、\s　]+$/g, '').trim();
  return [...t].slice(0, 10).join('') || '頁籤';
}
const uniq = (names, n) => { let s = n, k = 2; while (names.has(s)) s = `${n}（${k++}）`; names.add(s); return s; };

/**
 * entries: [{ text, indent, head }]（head＝字級倍數，0＝內文）→ 加上頁籤行的 entries。
 * 判斷不出兩個以上的頁籤就原樣回傳。
 */
export function detectTabs(entries) {
  if (!entries.length || entries.some(e => isTabLine(e.text))) return entries;
  const hasHeads = entries.some(e => e.head > 0);
  const starts = new Map();            // 索引 → { name, title, keep }
  // ① 週訊固定欄名
  let lastName = '';
  entries.forEach((e, i) => {
    const k = known(e.text, hasHeads ? e.head > 0 : true);
    if (!k || (hasHeads && !(e.head > 0) && !k.exact) || k.name === lastName) return;
    starts.set(i, { name: k.name, keepAsTitle: !k.exact });
    lastName = k.name;
  });
  if (starts.size < 2) {
    starts.clear();
    // ② 綱目大點（壹、貳、叁）：只在很長、或夾著統計表的文件才分（一般一篇綱目不拆開）
    const total = entries.reduce((n, e) => n + e.text.length, 0);
    if (total >= 8000 || entries.some(e => isTable(e.text))) entries.forEach((e, i) => { if (CAP.test(e.text)) starts.set(i, { name: shortName(e.text), keepLine: true }); });
    if (starts.size < 2) starts.clear();
    // ③ 表格前的統計標題（不是綱目點的「12/7～12/13 召會生活人數統計…」）
    entries.forEach((e, i) => {
      if (starts.has(i) || !/統計/.test(e.text) || CAP.test(e.text) || /^[一二三四五六七八九十]+[、．.]/.test(e.text)) return;
      if (![1, 2, 3].some(d => entries[i + d] && isTable(entries[i + d].text))) return;
      const m = e.text.match(DATE_RANGE);
      starts.set(i, { name: m ? `統計 ${m[1]}～${m[2]}` : '統計', keepAsTitle: true });
    });
    if (starts.size < 2) starts.clear();
  }
  // ④ 大字標題
  if (starts.size < 2 && hasHeads) {
    starts.clear();
    const chars = entries.reduce((n, e) => n + e.text.length, 0);
    const cand = entries.map((e, i) => (e.head >= 1.3 && [...squash(e.text)].length <= 16 && !/[。！？]$/.test(e.text) ? i : -1)).filter(i => i >= 0);
    if (cand.length >= 3 && chars >= 1500) {
      for (const i of cand) {
        if (starts.has(i - 1)) continue;     // 緊接在上一個標題下面的是那一篇的完整標題
        starts.set(i, { name: shortName(entries[i].text), keepAsTitle: true });
      }
    }
    if (starts.size < 2) starts.clear();
  }
  if (!starts.size) return entries;

  // 組合：抬頭 →（夠長就當「首頁」頁籤）→ 各頁籤
  const first = Math.min(...starts.keys());
  const pre = entries.slice(0, first);
  const preChars = pre.reduce((n, e) => n + e.text.length, 0);
  const names = new Set();
  const out = [];
  const marker = name => ({ text: '@@ ' + uniq(names, name), indent: null, head: 0 });
  const titled = new Set();
  const asTitle = (e, h) => ({ ...e, text: (h === 2 ? '## ' : '### ') + e.text.replace(/^#{1,3} /, '') });
  if (pre.length > 3 || preChars > 160) {
    out.push(marker('首頁'));
    let t = false;
    pre.forEach((e, k) => {
      // 刊名後面的期數（「第2240期」）併進刊名
      if (t && /^第\s*\d+\s*期$/.test(squash(e.text)) && /^## /.test(out[out.length - 1].text)) { out[out.length - 1] = { ...out[out.length - 1], text: out[out.length - 1].text + ' ' + squash(e.text) }; return; }
      if (hasHeads && e.head > 0 && !isTable(e.text)) { out.push(asTitle(e, t ? 3 : 2)); t = true; } else out.push(e);
    });
    // 刊名（第一個大標題）移到首頁最上面
    const start = out.findIndex(e => isTabLine(e.text));
    const mi = out.findIndex((e, k) => k > start && /^## /.test(e.text));
    if (mi > start + 1) { const [m] = out.splice(mi, 1); out.splice(start + 1, 0, m); }
  } else out.push(...pre);
  for (let i = first; i < entries.length; i++) {
    const e = entries[i];
    const st = starts.get(i);
    if (st) {
      out.push(marker(st.name));
      if (st.keepLine) { out.push(e); continue; }
      const next = entries[i + 1];
      if (st.keepAsTitle) out.push(asTitle(e, 2));
      else if (next && next.head > 0 && !starts.has(i + 1)) { out.push(asTitle(next, 2)); titled.add(i + 1); }
      else out.push({ ...e, text: '## ' + e.text.replace(/[\s　]+/g, '') });   // 「報 告 事 項」→ 報告事項
      continue;
    }
    if (titled.has(i)) continue;
    // 頁籤裏其他的大字標題：小標題（頁籤上方的小目錄）
    if (hasHeads && e.head > 0 && !isTable(e.text)) { out.push(asTitle(e, 3)); continue; }
    out.push(e);
  }
  return out;
}
