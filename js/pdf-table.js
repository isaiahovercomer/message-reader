// PDF 一頁裏的數字表格 → Markdown 表格（「| 大區 | 主日 | … |」）。只靠文字的座標，不靠框線。
// 兩種常見的版面：
//   A. 橫向指標表：每一列是一個指標（基數、主日、小排…），往右是各大區的數字（週訊、交通事項的大區統計）。
//      轉成「一列一個大區」，才能按指標排序。
//   B. 分欄名冊：一行有好幾組「區名＋同樣幾個數字」（交通事項後面的各區人數表），左邊直排大區名、每組最後有「小計」。
// items: [{ s, x, y, h, w }]，y 由上往下。回傳 [{ y0, y1, lines: [Markdown 行…], after: [表格外的文字行…] }]

const NUM = /^(?=[^\d]*\d)[\d,]+(?:\.\d+)?%?$/;
const isNum = s => NUM.test(s.trim());
const CJK = /[\u3400-\u9fff]/;
// 直排或斜排的表頭常拆成單字，順序會亂：認得的指標名稱照原本的寫法
const KNOWN = ['主日', '基數', '禱告', '家聚會', '生命讀經', '小排', '出訪', '青職主日', '青職小排', '青年受浸', '小排比例', '家聚', '大區', '區名', '照顧區', '小計', '合計', '總計'];
const sortChars = s => [...s].sort().join('');
const KNOWN_BY_CHARS = new Map(KNOWN.map(k => [sortChars(k), k]));
const fixName = s => { const t = s.replace(/\s+/g, ''); return KNOWN_BY_CHARS.get(sortChars(t)) || t; };

/** 一個文字片段裏有空白（「大區 一 四 三三…」整行一段）：拆成一個一個字詞，依字數估計各自的 x */
function splitItems(items) {
  const out = [];
  for (const it of items) {
    const s = it.s;
    if (!/\S\s+\S/.test(s.trim())) { out.push({ ...it, s: s.trim() }); continue; }
    const w = it.w || it.h * s.length, per = w / Math.max(1, s.length);
    const re = /\S+/g; let m;
    while ((m = re.exec(s))) out.push({ ...it, s: m[0], x: it.x + m.index * per, w: m[0].length * per });
  }
  return out;
}

function rowsOf(items) {
  const rows = [];
  for (const it of splitItems(items).sort((a, b) => a.y - b.y || a.x - b.x)) {
    const r = rows.find(r => Math.abs(r.y - it.y) <= Math.max(2.5, Math.min(r.h, it.h) * 0.3));
    if (r) { r.items.push(it); r.h = Math.max(r.h, it.h); } else rows.push({ y: it.y, h: it.h, items: [it] });
  }
  rows.sort((a, b) => a.y - b.y);
  rows.forEach(r => r.items.sort((a, b) => a.x - b.x));
  return rows;
}
const cx = it => it.x + (it.w || it.h * it.s.length) / 2;

/** 一行切成「標籤＋數字們」的段 */
function segments(row) {
  const segs = []; let cur = null, prevEnd = -Infinity;
  for (const it of row.items) {
    const s = it.s.trim();
    if (!s) continue;
    if (isNum(s)) { if (!cur) { cur = { label: '', lx: it.x, nums: [] }; segs.push(cur); } cur.nums.push({ v: s, x: cx(it) }); }
    else if (cur && !cur.nums.length && it.x - prevEnd <= it.h * 0.5) cur.label += s;     // 同一個名稱（拆成好幾段的字）
    else { cur = { label: s, lx: it.x, nums: [] }; segs.push(cur); }
    prevEnd = it.x + (it.w || it.h * s.length);
  }
  return segs;
}
/** 數字列：有一段「標籤＋至少 4 個數字」，或有兩段以上各帶 3 個以上數字 */
const isData = row => { const ss = segments(row); return ss.some(x => x.nums.length >= 4) || ss.filter(x => x.nums.length >= 3).length >= 2; };
const numCount = row => row.items.filter(it => isNum(it.s)).length;
// 一般句子（不是表頭）：有長字串，或整行很長而且字詞平均也長；表頭是一格一格的短字詞
const longText = row => {
  if (isData(row)) return false;
  const toks = row.items.map(i => i.s), total = toks.join('').length;
  return toks.some(t => CJK.test(t) && t.length >= 10) || (total >= 30 && total / toks.length >= 4);
};
// 表格上方的標題或綱目行（「一、各大區…統計：」），不是表頭
const titleLike = row => { const t = row.items.map(i => i.s).join(''); return /[：:]$/.test(t) || /^[一二三四五六七八九十壹貳參叁肆伍]+、/.test(t) || /統計|（|[。；【】]/.test(t); };

/** 把 x 座標分群（同一欄） */
function clusterX(xs, tol) {
  const cols = [];
  for (const x of [...xs].sort((a, b) => a - b)) {
    const c = cols[cols.length - 1];
    if (c && x - c.max <= tol) { c.xs.push(x); c.max = x; } else cols.push({ xs: [x], max: x });
  }
  return cols.map(c => c.xs.reduce((a, b) => a + b, 0) / c.xs.length);
}
const nearest = (cols, x) => { let bi = 0, bd = Infinity; cols.forEach((c, i) => { const d = Math.abs(c - x); if (d < bd) { bd = d; bi = i; } }); return { i: bi, d: bd }; };
const md = rows => [ '| ' + rows[0].join(' | ') + ' |', '|' + rows[0].map(() => '---').join('|') + '|', ...rows.slice(1).map(r => '| ' + r.map(c => (c == null ? '' : String(c))).join(' | ') + ' |') ];

export function pageTables(items) {
  const rows = rowsOf(items.filter(it => it.s && it.s.trim()));
  const lh = rows.length ? rows.map(r => r.h).sort((a, b) => a - b)[Math.floor(rows.length / 2)] : 10;
  const out = [];
  let i = 0;
  while (i < rows.length) {
    if (!isData(rows[i])) { i++; continue; }
    // 一個表格區：從這一列往下，數字列之間最多夾 3 列非數字（表頭、直排字），遇到長句子就停
    let j = i, gapRows = 0, last = i;
    for (let k = i + 1; k < rows.length; k++) {
      if (longText(rows[k])) break;
      if (rows[k].y - rows[last].y > lh * 5) break;
      if (isData(rows[k])) { last = k; gapRows = 0; } else if (++gapRows > 3) break;
      j = k;
    }
    j = last;
    // 往上找表頭：緊鄰、沒有長句、最多 3 列
    let h0 = i;
    for (let k = i - 1; k >= 0 && i - k <= 3; k--) {
      if (longText(rows[k]) || titleLike(rows[k]) || rows[i].y - rows[k].y > lh * 3.2 || isData(rows[k])) break;
      h0 = k;
    }
    const region = rows.slice(h0, j + 1);
    if (region.filter(isData).length < 2) { i = j + 1; continue; }
    const t = layoutB(region, lh) || layoutA(region, lh);
    for (const tb of (t ? (t.tables || [t]) : [])) {
      if (tb.lines.length <= 3) continue;
      const prev = out[out.length - 1];
      // 上下兩半（同樣的欄位）：接成一個表
      if (prev && prev.lines[0] === tb.lines[0] && region[0].y - prev.y1 < lh * 12) { prev.lines.push(...tb.lines.slice(2)); prev.after.push(...(tb.after || [])); prev.y1 = rows[j].y + 1; }
      else out.push({ y0: region[0].y - 1, y1: rows[j].y + 1, lines: tb.lines, after: tb.after || [] });
    }
    if (t && !t.tables && !t.lines) {}
    i = j + 1;
  }
  return out;
}

/* ---------- A：橫向指標表 → 一列一個欄名（大區） ---------- */
function layoutA(region, lh) {
  // 子表：表頭列（非數字）＋接著的數字列；上下兩段同樣的角落名稱（大區）接成一個表，不同的（照顧區）另成一表
  const subs = []; let cur = null;
  for (const r of region) {
    if (!isData(r)) { if (!cur || cur.data.length) { cur = { head: [], data: [] }; subs.push(cur); } cur.head.push(r); }
    else { if (!cur) { cur = { head: [], data: [] }; subs.push(cur); } cur.data.push(r); }
  }
  const tables = [];
  let tb = null;
  for (const sub of subs) {
    if (!sub.data.length) continue;
    // 欄位以數字最多的那幾列為準；數字少一半以上的列（合併儲存格的「合計」）另外寫成文字
    const maxN = Math.max(...sub.data.map(r => Math.max(...segments(r).map(x => x.nums.length))));
    const full = sub.data.filter(r => Math.max(...segments(r).map(x => x.nums.length)) >= maxN * 0.6);
    const cols = clusterX(full.flatMap(r => segments(r).flatMap(x => x.nums.map(n => n.x))), Math.max(4, lh * 0.6));
    // 欄名：表頭裏、位在數字欄上方的字；最左邊、在第一欄左邊的是角落（大區、照顧區）
    const names = cols.map(() => []);
    let corner = '';
    for (const hr of sub.head) for (const it of hr.items) {
      const x = cx(it);
      if (x < cols[0] - Math.max(8, lh)) { corner += it.s; continue; }
      const n = nearest(cols, x);
      if (n.d <= Math.max(10, lh * 1.2)) names[n.i].push({ y: it.y, x: it.x, s: it.s });
    }
    corner = fixName(corner) || (tb ? tb.corner : '項目');
    if (!tb || tb.corner !== corner) { tb = { corner, entities: [], metrics: [], vals: new Map(), after: [] }; tables.push(tb); }
    const colNames = names.map((arr, ci) => fixName(arr.sort((p, q) => p.y - q.y || p.x - q.x).map(p => p.s).join('')) || `第${tb.entities.length + ci + 1}欄`);
    const base = tb.entities.length;
    tb.entities.push(...colNames);
    for (const r of sub.data) {
      const segs = segments(r);
      const seg = segs.reduce((m, x) => (x.nums.length > (m ? m.nums.length : -1) ? x : m), null);
      const label = fixName(seg.label || segs.map(x => x.label).join(''));
      if (!label) continue;
      if (!full.includes(r)) { tb.after.push(label + '：' + seg.nums.map(n => n.v).join('、')); continue; }
      if (!tb.vals.has(label)) { tb.vals.set(label, []); tb.metrics.push(label); }
      const arr = tb.vals.get(label);
      for (const n of seg.nums) arr[base + nearest(cols, n.x).i] = n.v;
    }
  }
  const out = tables.filter(t => t.entities.length && t.metrics.length).map(t => {
    const table = [[t.corner, ...t.metrics]];
    t.entities.forEach((e, ei) => table.push([e, ...t.metrics.map(m => (t.vals.get(m)[ei] ?? ''))]));
    return { lines: md(table), after: t.after };
  });
  return out.length ? { tables: out } : null;
}

/* ---------- B：一行好幾組「區名＋k 個數字」 ---------- */
function layoutB(region, lh) {
  const data = region.filter(isData);
  const segRows = data.map(r => segments(r).filter(s => s.label && s.nums.length));
  const kCount = new Map();
  segRows.flat().forEach(s => kCount.set(s.nums.length, (kCount.get(s.nums.length) || 0) + 1));
  const [k, kc] = [...kCount.entries()].sort((a, b) => b[1] - a[1])[0] || [0, 0];
  const multi = segRows.filter(ss => ss.filter(s => s.nums.length === k).length >= 2).length;
  if (k < 3 || k > 12 || multi < Math.max(3, data.length * 0.5) || kc < 6) return null;
  // 每一組的位置（區名的 x）→ 分成幾欄
  const goods = segRows.flat().filter(s => s.nums.length === k);
  const blockX = clusterX(goods.map(s => s.lx), lh * 3);
  const blocks = blockX.map(x => ({ lx: x, recs: [], numX: [] }));
  const after = [];
  data.forEach(r => {
    const rest = [];
    for (const s of segments(r)) {
      if (s.label && s.nums.length === k) {
        const b = blocks[nearest(blockX, s.lx).i];
        b.recs.push({ y: r.y, name: s.label, nums: s.nums.map(n => n.v) });
        s.nums.forEach((n, ni) => { (b.numX[ni] = b.numX[ni] || []).push(n.x); });
      } else if (s.nums.length) rest.push((s.label ? s.label + ' ' : '') + s.nums.map(n => n.v).join(' '));
    }
    if (rest.length) after.push(rest.join('　'));
  });
  blocks.forEach(b => { b.cols = b.numX.map(xs => xs.reduce((a, c) => a + c, 0) / xs.length); });
  const head = region.filter(r => !isData(r) && r.y < data[0].y);
  const first = blocks[0];
  // 欄名
  const names = first.cols.map(() => []);
  let nameHead = '', groupHead = '';
  for (const hr of head) for (const it of hr.items) {
    const x = cx(it);
    if (x > (blocks[1] ? blocks[1].lx - lh : Infinity)) continue;
    if (Math.abs(it.x - first.lx) <= lh * 1.5 && it.s.length >= 2) { nameHead = fixName(it.s); continue; }
    if (x < first.lx - lh * 0.5) { groupHead += it.s; continue; }
    const n = nearest(first.cols, x);
    if (n.d <= lh * 1.6) names[n.i].push({ y: it.y, x: it.x, s: it.s });
  }
  const colNames = names.map((arr, i) => fixName(arr.sort((a, b) => a.y - b.y || a.x - b.x).map(a => a.s).join('')) || `欄${i + 1}`);
  // 直排的大組名（大區）：每欄區名左邊、不是數字的字，依上下分群
  const labelsOf = (b, bi) => {
    const left = bi ? blocks[bi - 1].cols[blocks[bi - 1].cols.length - 1] + lh * 0.6 : -Infinity;
    const recNames = new Set(blocks.flatMap(bb => bb.recs.map(r => r.name)));
    const chars = region.filter(r => r.y >= data[0].y - 1).flatMap(r => r.items).filter(it => !isNum(it.s) && CJK.test(it.s) && it.x < b.lx - lh * 0.4 && it.x > left && it.s.length <= 3 && !recNames.has(it.s));
    chars.sort((a, b2) => a.y - b2.y || a.x - b2.x);
    const groups = [];
    for (const c of chars) {
      const g = groups[groups.length - 1];
      if (g && c.y - g.y1 <= lh * 1.7) { g.s += c.s; g.y1 = c.y; } else groups.push({ s: c.s, y0: c.y, y1: c.y });
    }
    return groups.map(g => ({ s: g.s, y: (g.y0 + g.y1) / 2 }));
  };
  const table = [[fixName(groupHead) || '組別', nameHead || '名稱', ...colNames]];
  blocks.forEach((b, bi) => {
    const labels = labelsOf(b, bi);
    b.recs.sort((a, c) => a.y - c.y);
    let grp = [];
    const flush = () => {
      if (!grp.length) return;
      const y0 = grp[0].y - lh * 0.8, y1 = grp[grp.length - 1].y + lh * 0.8;
      const lab = labels.find(l => l.y >= y0 && l.y <= y1);
      grp.forEach(rec => table.push([lab ? lab.s : '', rec.name, ...rec.nums]));
      grp = [];
    };
    for (const rec of b.recs) { grp.push(rec); if (/^小計$/.test(rec.name)) flush(); }
    flush();
  });
  return { lines: md(table), after };
}
