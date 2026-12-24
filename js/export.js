// 匯出：TXT、Word（.docx）、PDF（瀏覽器「儲存為 PDF」，文字可選取、可編輯）。
// Word 版面照逐字稿生成器 js/export.js 的 buildDocx（字型、字級、縮排、經文一節一行），三色：綱要黑、經文暗紅、敘述深藍。
import { suppliedBlocks } from './doc.js';
import { pointLabelIndent, pointLabelGap } from './point-label.js';
import { settings } from './store.js';
import { t as tr } from './i18n.js';

const FONT_BODY = '新細明體', FONT_TITLE = '標楷體';

const SCRIPT_LOADS = new Map();
function loadScript(src) {
  if (SCRIPT_LOADS.has(src)) return SCRIPT_LOADS.get(src);
  const pr = new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = src;
    s.onload = res;
    s.onerror = () => { s.remove(); SCRIPT_LOADS.delete(src); rej(new Error(tr('Word 匯出元件載入失敗，請確認網路後再按一次'))); };
    document.head.appendChild(s);
  });
  SCRIPT_LOADS.set(src, pr);
  return pr;
}

const isIOS = () => /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function download(blob, filename) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
/** iPhone／iPad 走系統分享，才能存到「檔案」；其他直接下載 */
export async function downloadOrShare(blob, filename, mime) {
  const file = new File([blob], filename, { type: mime || blob.type || 'application/octet-stream' });
  if (isIOS() && navigator.canShare) {
    try { if (navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: filename }); return true; } }
    catch (e) { if (e && e.name === 'AbortError') return false; }
  }
  download(blob, filename);
  return true;
}

/** Word rFonts（生成器 export-prep.js）：綱要楷體要同時寫 eastAsia、ascii、hAnsi */
function docxRFonts(east, { kind = 'body' } = {}) {
  const name = String(east || '').trim();
  if (kind === 'kai' || /標楷體|DFKai-SB|BiauKai|Kaiti/i.test(name)) return { ascii: 'DFKai-SB', hAnsi: 'DFKai-SB', eastAsia: name || '標楷體', cs: 'DFKai-SB' };
  if (kind === 'tnr') return { ascii: 'Times New Roman', hAnsi: 'Times New Roman', eastAsia: name || 'Times New Roman', cs: 'Times New Roman' };
  return { ascii: 'Times New Roman', hAnsi: 'Times New Roman', eastAsia: name || '新細明體', cs: 'Times New Roman' };
}

/** 圖片 block → docx 段落（圖＋說明）；讀不到圖就只留說明 */
async function docxImage(D, b, { maxW = 420 } = {}) {
  const { imageBytes } = await import('./images.js');
  const bytes = await imageBytes(b.hash);
  const out = [];
  if (bytes) {
    let w = maxW, h = Math.round(maxW * 0.66);
    try { const bm = await createImageBitmap(new Blob([bytes])); const k = Math.min(1, maxW / bm.width); w = Math.round(bm.width * k); h = Math.round(bm.height * k); bm.close && bm.close(); } catch {}
    const jpeg = bytes[0] === 0xFF && bytes[1] === 0xD8;
    out.push(new D.Paragraph({ alignment: D.AlignmentType.CENTER, spacing: { before: 120, after: 60 }, children: [new D.ImageRun({ data: bytes, type: jpeg ? 'jpg' : 'png', transformation: { width: w, height: h } })] }));
  }
  if (b.alt || !bytes) out.push(new D.Paragraph({ alignment: D.AlignmentType.CENTER, spacing: { after: 160 }, children: [new D.TextRun({ text: b.alt || '［圖片］', size: 20, color: '67645F' })] }));
  return out;
}

/** 表格 block → docx Table（表頭粗體、數字靠右） */
function docxTable(D, b, { font, size = 20 } = {}) {
  const cell = (t, head) => new D.TableCell({
    children: [new D.Paragraph({ alignment: /^-?[\d,]+(?:\.\d+)?%?$/.test(t) ? D.AlignmentType.RIGHT : D.AlignmentType.LEFT,
      children: [new D.TextRun({ text: String(t ?? ''), bold: !!head, size, ...(font ? { font } : {}) })] })],
    margins: { top: 30, bottom: 30, left: 60, right: 60 },
  });
  return new D.Table({
    width: { size: 100, type: D.WidthType.PERCENTAGE },
    rows: [new D.TableRow({ tableHeader: true, children: b.head.map(h => cell(h, true)) }),
      ...b.rows.map(r => new D.TableRow({ children: b.head.map((_, i) => cell(r[i] ?? '', false)) }))],
  });
}

export async function buildDocx(blocks, { name = '' } = {}) {
  if (!window.docx) await loadScript(new URL('../vendor/docx.iife.js', import.meta.url).href);
  const D = window.docx;
  if (!D) throw new Error(tr('Word 匯出元件沒有載好，請重新整理頁面後再試'));
  const C = settings.get().colors;
  const CH = 240; // 12pt 一個中文字＝240 twips
  const font = (east, kind = 'body') => docxRFonts(east, { kind });
  const hex = c => (c || '#000000').replace('#', '').slice(0, 6).toUpperCase();
  const runs = (b, extra = {}) => b.runs.map(r => new D.TextRun({
    text: r.t, color: hex(r.color || extra.color), italics: !!r.italic, bold: !!r.bold || !!extra.bold, highlight: r.mark ? 'yellow' : undefined,
    font: font(extra.font || FONT_BODY, extra.kind || 'body'), size: extra.size || 24,
  }));
  const TEXT_START = { 1: 2.3, 2: 3, 3: 4, 4: 5, 5: 6 };
  const isEn = blocks.some(b => b.k === 'point' && /\./.test(b.label));
  const spacing = { line: 330, before: 0, after: 0 };
  const page = { width: 11906, height: 16838 }; // A4
  const paras = [];
  let tabNo = 0;
  for (const b of suppliedBlocks(blocks)) {
    const lv = b.level || 0;
    switch (b.k) {
      case 'tabmark':   // 頁籤：每個頁籤從新的一頁開始，名稱當大標題
        paras.push(new D.Paragraph({ pageBreakBefore: tabNo++ > 0, heading: D.HeadingLevel.HEADING_1, spacing: { after: 160 }, children: [new D.TextRun({ text: b.name, bold: true, size: 32, font: font('微軟正黑體'), color: '2F3343' })] }));
        break;
      case 'table': paras.push(docxTable(D, b, { font: font(FONT_BODY) })); paras.push(new D.Paragraph({ children: [] })); break;
      case 'img': paras.push(...(await docxImage(D, b))); break;
      case 'doctitle': paras.push(new D.Paragraph({ alignment: D.AlignmentType.CENTER, spacing: { after: 120 }, children: runs(b, { font: '微軟正黑體', size: 28, bold: true }) })); break;
      case 'subject': paras.push(new D.Paragraph({ alignment: D.AlignmentType.CENTER, spacing: { after: 160 }, children: runs(b, { font: FONT_TITLE, kind: 'kai', size: 36 }) })); break;
      case 'msgno': paras.push(new D.Paragraph({ alignment: D.AlignmentType.CENTER, children: runs(b, { font: FONT_TITLE, kind: 'kai', size: 31 }) })); break;
      case 'msgtitle': paras.push(new D.Paragraph({ alignment: D.AlignmentType.CENTER, spacing: { after: 160 }, children: runs(b, { font: FONT_TITLE, kind: 'kai', size: 31, bold: isEn }) })); break;
      case 'reading': paras.push(new D.Paragraph({ indent: { left: 2 * CH }, spacing: { after: 160 }, children: runs(b, { size: 22, color: C.verse }) })); break;
      case 'point': {
        const kai = lv === 1;
        const lay = pointLabelIndent(lv, b.label);
        const left = isEn ? (lv - 1) * 1.5 + 2 : lay.left;
        const hang = isEn ? 2 : lay.hanging;
        const kind = kai ? 'kai' : (lv === 3 || lv === 4 ? 'tnr' : 'body');
        const face = kai ? FONT_TITLE : FONT_BODY;
        const lab = new D.TextRun({ text: b.label + pointLabelGap(b.label), font: font(face, kind), size: 24, bold: kai });
        paras.push(new D.Paragraph({
          alignment: D.AlignmentType.JUSTIFIED, spacing: { ...spacing, before: kai ? 100 : 0 },
          indent: { left: Math.round(left * CH), hanging: Math.round(hang * CH) }, keepLines: true, keepNext: true,
          children: [lab, ...runs(b, { bold: isEn && kai, font: face, kind })],
        }));
        break;
      }
      case 'sec': {
        const lab = b.label ? [new D.TextRun({ text: b.label + pointLabelGap(b.label), font: font(FONT_TITLE, 'kai'), size: 26, bold: true })] : [];
        paras.push(new D.Paragraph({ alignment: lv >= 2 ? D.AlignmentType.LEFT : D.AlignmentType.CENTER, spacing: { before: 240, after: 80 }, keepNext: true,
          children: [...lab, ...runs(b, { font: FONT_TITLE, kind: 'kai', size: 26, bold: true })] }));
        break;
      }
      case 'ptext': {
        // 綱目點底下的子項（保險：…）：黑色，從上一點的文字起點開始
        paras.push(new D.Paragraph({ alignment: D.AlignmentType.JUSTIFIED, spacing, indent: { left: Math.round((TEXT_START[lv] || 2.3) * CH) }, children: runs(b, { color: C.outline }) }));
        break;
      }
      case 'verses': {
        // 一行一節；縮排跟著上面那一點；補字（斜體）保留
        const ts = lv ? (TEXT_START[lv] || 2) : 2;
        const lines = [[]];
        for (const r of b.runs) r.t.split('\n').forEach((part, k) => { if (k) lines.push([]); if (part) lines[lines.length - 1].push({ ...r, t: part }); });
        for (const line of lines)
          paras.push(new D.Paragraph({ indent: { left: Math.round(ts * CH) }, spacing, children: line.map(r => new D.TextRun({ text: r.t, italics: !!r.italic, color: hex(C.verse), font: font(FONT_BODY), size: 21 })) }));
        break;
      }
      default: {
        // 其他敘述句子：深藍；段落首行縮排兩字
        paras.push(new D.Paragraph({
          alignment: D.AlignmentType.JUSTIFIED, spacing: { ...spacing, before: 60, after: 60 },
          indent: { firstLine: b.k === 'p' ? 2 * CH : 0 },
          children: [...(b.label ? [new D.TextRun({ text: b.label + pointLabelGap(b.label), color: hex(C.transcript), font: font(FONT_BODY), size: 24 })] : []), ...runs(b, { color: C.transcript })],
        }));
      }
    }
  }
  const doc = new D.Document({
    creator: '主恢復信息文字閱讀', title: name,
    styles: { default: { document: { run: { font: font(FONT_BODY), size: 24 } } } },
    sections: [{ properties: { page: { size: page, margin: { top: 1134, bottom: 1134, left: 1554, right: 1526 } } }, children: paras }],
  });
  return D.Packer.toBlob(doc);
}

/* ---------- Word：「信息綱目格式書寫範例」格式 ----------
 * 用使用者給的範例檔（templates/lsm-outline.docx）當底稿：段落樣式、字型、縮排、頁面都照範例，
 * 只把內容換掉。樣式：01 聚會名稱／主題、02 主題／篇題、04 讀經範圍、05 經文內容、06 大點、07 中點、08 小點、
 * 09 a小點、10 (一)小點、11 (1)小點、12 (a)小點、13 參考書報。
 * 編號：壹 → 一 → 1 → a → (一) → (1) → (a)，編號後面空一個全形空白；出處前用「—」。 */
const LSM_STYLE = { 1: '06', 2: '07', 3: '08', 4: '09a', 5: '100', 6: '111', 7: '12a' };
const LSM_TEXT_START = { 1: 574, 2: 720, 3: 957, 4: 1204, 5: 1440, 6: 1675, 7: 1985 };
const CAP_N = ['壹', '貳', '參', '肆', '伍', '陸', '柒', '捌', '玖', '拾'];
const ZH_N = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
const zhNum = (n, d) => (n <= 10 ? d[n - 1] : n < 20 ? d[9] + d[n - 11] : d[Math.floor(n / 10) - 1] + d[9] + (n % 10 ? d[n % 10 - 1] : ''));
function lsmLabel(level, n) {
  if (level === 1) return zhNum(n, CAP_N);
  if (level === 2) return zhNum(n, ZH_N);
  if (level === 3) return String(n);
  if (level === 4) return String.fromCharCode(96 + ((n - 1) % 26) + 1);
  if (level === 5) return `(${zhNum(n, ZH_N)})`;
  if (level === 6) return `(${n})`;
  return `(${String.fromCharCode(96 + ((n - 1) % 26) + 1)})`;
}
const REF_DASH = /[─－]/g;   // 這個網站用「─」，範例用「—」

export async function buildDocxLsm(blocks, { name = '' } = {}) {
  if (!window.docx) await loadScript(new URL('../vendor/docx.iife.js', import.meta.url).href);
  const D = window.docx;
  if (!D) throw new Error(tr('Word 匯出元件沒有載好，請重新整理頁面後再試'));
  const res = await fetch(new URL('../templates/lsm-outline.docx', import.meta.url));
  if (!res.ok) throw new Error(tr('範例格式檔載入失敗，請確認網路後再按一次'));
  const data = await res.arrayBuffer();
  const tr = (r, extra = {}) => new D.TextRun({ text: String(r.t).replace(REF_DASH, '—'), bold: !!r.bold, italics: !!r.italic, highlight: r.mark ? 'yellow' : undefined, ...extra });
  const runs = (b, extra) => b.runs.map(r => tr(r, extra));
  const plainOf = b => b.runs.map(r => r.t).join('');
  const count = {};
  const paras = [];
  let tabNo = 0;
  for (const b of suppliedBlocks(blocks)) {
    const lv = Math.min(b.level || 0, 7);
    if (b.k === 'tabmark') { for (const k in count) count[k] = 0; paras.push(new D.Paragraph({ style: '01', pageBreakBefore: tabNo++ > 0, children: [new D.TextRun({ text: b.name })] })); continue; }
    if (b.k === 'table') { paras.push(docxTable(D, b)); paras.push(new D.Paragraph({ children: [] })); continue; }
    if (b.k === 'img') { paras.push(...(await docxImage(D, b))); continue; }
    if (b.k !== 'verses' && /^(參考書目|參考書報|參讀|Reference)/.test(plainOf(b))) { paras.push(new D.Paragraph({ style: '13', children: runs(b) })); continue; }
    switch (b.k) {
      case 'doctitle': case 'subject': paras.push(new D.Paragraph({ style: '01', children: runs(b) })); break;
      case 'msgno': case 'msgtitle': case 'sec': paras.push(new D.Paragraph({ style: '02', children: runs(b) })); break;
      case 'reading': paras.push(new D.Paragraph({ style: '04', children: runs(b) })); break;
      case 'point': {
        count[lv] = (count[lv] || 0) + 1;
        for (let k = lv + 1; k <= 7; k++) count[k] = 0;
        // (一)小點：編號維持樣式的字級，空白和內容改成 12 號字（範例檔的說明）
        const big = lv === 5 ? { size: 24 } : {};
        paras.push(new D.Paragraph({ style: LSM_STYLE[lv] || '111', children: [new D.TextRun({ text: lsmLabel(lv, count[lv]) }), new D.TextRun({ text: '　', ...big }), ...runs(b, big)] }));
        break;
      }
      case 'ptext':
        paras.push(new D.Paragraph({ indent: { left: LSM_TEXT_START[lv] || 574 }, alignment: D.AlignmentType.JUSTIFIED,
          children: runs(b, { font: { ascii: 'Times New Roman', hAnsi: 'Times New Roman', eastAsia: '新細明體', cs: 'Times New Roman' } }) }));
        break;
      case 'verses': {
        // 一節一行：「太1:14」→ Tab → 經文（照範例的 05 經文內容）
        const lines = [[]];
        for (const r of b.runs) r.t.split('\n').forEach((part, k) => { if (k) lines.push([]); if (part) lines[lines.length - 1].push({ ...r, t: part }); });
        for (const line of lines) {
          if (!line.length) continue;
          const first = line[0];
          const m = first.t.match(/^(\S+?)[ \t　]+([\s\S]*)$/);
          const kids = m ? [new D.TextRun({ text: m[1] }), new D.TextRun({ children: [new D.Tab()] }), tr({ ...first, t: m[2] }), ...line.slice(1).map(r => tr(r))] : line.map(r => tr(r));
          paras.push(new D.Paragraph({ style: '05', tabStops: [{ type: D.TabStopType.LEFT, position: 1701 }], indent: { left: 1700, hanging: 1134 }, children: kids }));
        }
        break;
      }
      default: {
        paras.push(new D.Paragraph({ alignment: D.AlignmentType.JUSTIFIED, indent: { firstLine: b.k === 'p' ? 480 : 0 },
          children: [...(b.label ? [new D.TextRun({ text: b.label + '　' })] : []), ...runs(b)] }));
      }
    }
  }
  if (!paras.length) paras.push(new D.Paragraph({ text: name || '' }));
  return D.patchDocument({ outputType: 'blob', data, patches: { body: { type: D.PatchType.DOCUMENT, children: paras } }, keepOriginalStyles: false });
}
