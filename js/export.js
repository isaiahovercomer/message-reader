// 匯出：TXT、Word（.docx）、PDF（瀏覽器「儲存為 PDF」，文字可選取、可編輯）。
// Word 版面照逐字稿生成器 js/export.js 的 buildDocx（字型、字級、縮排、經文一節一行），三色：綱要黑、經文暗紅、敘述深藍。
import { suppliedBlocks } from './doc.js';
import { pointLabelIndent, pointLabelGap } from './point-label.js';
import { settings } from './store.js';

const FONT_BODY = '新細明體', FONT_TITLE = '標楷體';

const SCRIPT_LOADS = new Map();
function loadScript(src) {
  if (SCRIPT_LOADS.has(src)) return SCRIPT_LOADS.get(src);
  const pr = new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = src;
    s.onload = res;
    s.onerror = () => { s.remove(); SCRIPT_LOADS.delete(src); rej(new Error('Word 匯出元件載入失敗，請確認網路後再按一次')); };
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

export async function buildDocx(blocks, { name = '' } = {}) {
  if (!window.docx) await loadScript(new URL('../vendor/docx.iife.js', import.meta.url).href);
  const D = window.docx;
  if (!D) throw new Error('Word 匯出元件沒有載好，請重新整理頁面後再試');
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
  for (const b of suppliedBlocks(blocks)) {
    const lv = b.level || 0;
    switch (b.k) {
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
