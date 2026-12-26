// 讀入來源：PDF、Word（.docx）、TXT／Markdown、HTML、圖片、網址、貼上的文字 → { lines, title, kind }
import { t as tr } from './i18n.js';
import { joinGeometricLines, textToLines, markdownToLines, htmlToLines, normalizeLine } from './clean.js';
import { pdfImageBoxes, cropPdfImages, imgLine } from './images.js';

let pdfLoading;
function pdfLib() {
  pdfLoading = pdfLoading || new Promise((res, rej) => {
    if (window.pdfjsLib) return res(window.pdfjsLib);
    const s = document.createElement('script');
    s.src = new URL('../vendor/pdfjs/pdf.min.js', import.meta.url).href;
    s.onload = () => {
      const p = window.pdfjsLib;
      if (!p) return rej(new Error(tr('無法載入 PDF 元件')));
      p.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdfjs/pdf.worker.min.js', import.meta.url).href;
      res(p);
    };
    s.onerror = () => { pdfLoading = null; rej(new Error(tr('無法載入 PDF 元件，請檢查網路'))); };
    document.head.appendChild(s);
  });
  return pdfLoading;
}

/** PDF 一頁的文字 → 有座標的行（依高度分行、依左右排序） */
function pdfPageLines(content, viewport) {
  const items = content.items.filter(it => it.str && it.str.trim()).map(it => {
    const t = it.transform;
    const h = Math.hypot(t[2], t[3]) || it.height || 10;
    const x0 = t[4], y = viewport.height - t[5];
    return { str: it.str, x0, x1: x0 + (it.width || h * it.str.length), y, h };
  }).sort((a, b) => a.y - b.y || a.x0 - b.x0);
  const lines = [];
  for (const it of items) {
    // 同一行：高度差不多（大標題和旁邊的小字不併成一行）
    const near = l => l.items.some(o => Math.max(o.x0, it.x0) - Math.min(o.x1, it.x1) < Math.min(o.h, it.h) * 0.8);   // 左右緊貼（「第 2240 期」）
    const line = lines.find(l => Math.abs(l.y - it.y) < Math.max(Math.min(l.h, it.h) * 0.5, 2) && (Math.max(l.h, it.h) / Math.min(l.h, it.h) < 1.6 || near(l)));
    if (line) { line.items.push(it); line.h = Math.max(line.h, it.h); }
    else lines.push({ y: it.y, h: it.h, items: [it] });
  }
  lines.sort((a, b) => a.y - b.y);
  return lines.map(l => {
    l.items.sort((a, b) => a.x0 - b.x0);
    let text = '';
    l.items.forEach((it, i) => {
      if (i) {
        const gap = it.x0 - l.items[i - 1].x1;
        const ascii = /[A-Za-z0-9,.;:]$/.test(text) && /^[A-Za-z0-9(]/.test(it.str);
        text += gap > l.h * 0.8 ? '　' : (gap > l.h * 0.15 && ascii) ? ' ' : '';
      }
      text += it.str;
    });
    return { text, x0: l.items[0].x0, x1: Math.max(...l.items.map(x => x.x1)), h: l.h, y: l.y };
  });
}

/**
 * 一頁 PDF → 行：數字表格換成 Markdown 表格行；字比內文大的短行標上 head（字級倍數），之後拿來分頁籤。
 */
function pdfPage(content, viewport, imgs = [], pageTables) {
  const all = content.items.filter(it => it.str && it.str.trim()).map(it => {
    const t = it.transform; const h = Math.hypot(t[2], t[3]) || it.height || 10;
    return { s: it.str, x: t[4], y: viewport.height - t[5], h, w: it.width || h * it.str.length, it };
  });
  // 圖片：圖裏的小字（圖表上的標籤）拿掉；圖下方緊貼、在圖的寬度內的短字＝圖片說明
  const hb = new Map(); all.forEach(i => hb.set(Math.round(i.h), (hb.get(Math.round(i.h)) || 0) + i.s.length));
  const bodyH = [...hb.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || 12;
  const used = new Set(), pics = [];
  for (const b of imgs) {
    const inside = all.filter(i => i.x >= b.x0 - 2 && i.x + i.w <= b.x1 + 2 && i.y - i.h * 0.8 >= b.y0 - 2 && i.y <= b.y1 + 2);
    if (inside.reduce((n, i) => n + i.s.length, 0) > 80) continue;          // 字很多：是底圖，不是照片
    inside.forEach(i => used.add(i));
    const cap = all.filter(i => !used.has(i) && i.x >= b.x0 - 8 && i.x + i.w <= b.x1 + 8 && i.y > b.y1 && i.y - i.h <= b.y1 + bodyH * 2.2 && i.h <= bodyH * 1.15)
      .sort((p, q) => p.y - q.y || p.x - q.x);
    const capText = cap.map(i => i.s).join('').replace(/\s+/g, ' ').trim();
    if (capText.length > 70) cap.length = 0;
    cap.forEach(i => used.add(i));
    pics.push({ ...b, cap: capText.length <= 70 ? capText : '' });
  }
  const lines = pdfPageLines({ items: all.filter(i => !used.has(i)).map(i => i.it) }, viewport);
  const items = all.filter(i => !used.has(i)).map(({ it, ...rest }) => rest);
  let tables = [];
  try { tables = pageTables(items); } catch (e) { console.warn('表格辨識失敗', e); }
  // 內文字級：字數最多的字級
  const byH = new Map();
  for (const l of lines) { const k = Math.round(l.h); byH.set(k, (byH.get(k) || 0) + l.text.length); }
  const body = [...byH.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || 12;
  const out = [];
  for (const l of lines) {
    if (tables.some(t => l.y >= t.y0 - 0.5 && l.y <= t.y1 + 0.5)) continue;
    const plain = l.text.replace(/[\s　]/g, '');
    const ratio = l.h / body;
    out.push(ratio >= 1.25 && plain.length <= 30 ? { ...l, head: Math.round(ratio * 100) / 100 } : l);
  }
  for (const p of pics) out.push({ text: '｜圖｜', kind: 'image', md: imgLine(p.hash, p.cap), x0: p.x0, x1: p.x1, h: body, y: p.y1 });
  for (const t of tables) {
    out.push({ text: '｜表格｜', kind: 'table', md: t.lines, x0: 0, x1: viewport.width, h: body, y: t.y0 });
    t.after.forEach((a, i) => out.push({ text: a, x0: 0, x1: 0, h: body, y: t.y1 + 0.01 * (i + 1), kind: 'after' }));
  }
  return out.sort((a, b) => a.y - b.y);
}

const OCR_NOTE = () => tr('第一次辨識要先下載辨識模型（約 45MB），請稍候；之後就不用再下載。');

async function readPdf(file, progress) {
  const [{ pageTables }, pdfjs] = await Promise.all([import('./pdf-table.js'), pdfLib()]);
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const pages = [];
  let ocrPages = 0;
  for (let i = 1; i <= pdf.numPages; i++) {
    progress((i - 1) / pdf.numPages, tr('讀取第 {i}／{n} 頁', { i, n: pdf.numPages }));
    const page = await pdf.getPage(i);
    const viewport = page.getViewport({ scale: 1 });
    let imgs = [];
    try { imgs = await cropPdfImages(page, await pdfImageBoxes(page, viewport, pdfjs.OPS)); }
    catch (e) { console.warn('圖片切不出來', e); }
    const lines = pdfPage(await page.getTextContent(), viewport, imgs, pageTables);
    const chars = lines.reduce((n, l) => n + l.text.replace(/\s/g, '').length, 0);
    if (chars >= 24) { pages.push({ lines }); continue; }
    // 掃描頁：畫成圖再 OCR
    ocrPages++;
    const { ocrImage, ocrLoaded } = await import('./ocr.js');
    progress((i - 1) / pdf.numPages, tr('第 {i}／{n} 頁是掃描圖，用 OCR 辨識中…', { i, n: pdf.numPages }) + (ocrLoaded() ? '' : OCR_NOTE()));
    const scale = Math.min(2.5, 1800 / Math.max(1, viewport.width));
    const vp = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(vp.width); canvas.height = Math.ceil(vp.height);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    pages.push({ lines: await ocrImage(canvas) });
    canvas.width = canvas.height = 0;
  }
  try { pdf.destroy(); } catch {}
  const lines = joinGeometricLines(pages);
  return { lines, indents: lines.indents, heads: lines.heads, ocrPages, pageCount: pdf.numPages };
}

/** 文字檔：先試 UTF-8，不是就當 Big5（台灣常見的舊 TXT） */
async function readTextFile(file) {
  const buf = await file.arrayBuffer();
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf).replace(/^﻿/, ''); }
  catch { try { return new TextDecoder('big5').decode(buf); } catch { return new TextDecoder().decode(buf); } }
}

const baseName = name => String(name || '').replace(/\.[^.]+$/, '');

export async function readFile(file, progress = () => {}) {
  const name = file.name || '';
  const ext = (name.match(/\.([^.]+)$/) || [])[1]?.toLowerCase() || '';
  const type = file.type || '';
  if (ext === 'pdf' || type === 'application/pdf') {
    const r = await readPdf(file, progress);
    return { lines: r.lines, indents: r.indents, heads: r.heads, title: baseName(name), kind: r.ocrPages ? `PDF（${r.ocrPages} 頁 OCR）` : 'PDF' };
  }
  if (ext === 'docx') {
    progress(0.3, tr('讀取 Word 檔'));
    const { docxText } = await import('./docx-read.js');
    const { lines: paras, indents: pin } = await docxText(file);
    const lines = [], indents = [];
    paras.forEach((p, i) => p.split('\n').forEach((part, j) => { const t = normalizeLine(part); if (t) { lines.push(t); indents.push(j ? null : pin[i]); } }));
    return { lines, indents, title: baseName(name), kind: 'Word' };
  }
  if (ext === 'doc') throw new Error(tr('舊版 Word（.doc）讀不到，請在 Word 另存成 .docx 或 PDF 再選一次。'));
  if (/^image\//.test(type) || /^(png|jpe?g|webp|bmp|gif|heic)$/.test(ext)) {
    const { ocrImage, ocrLoaded } = await import('./ocr.js');
    progress(0.2, tr('用 OCR 辨識圖片文字…') + (ocrLoaded() ? '' : OCR_NOTE()));
    const lines = joinGeometricLines([{ lines: await ocrImage(file) }]);
    return { lines, indents: lines.indents, title: baseName(name), kind: '圖片（OCR）' };
  }
  if (ext === 'html' || ext === 'htm' || type === 'text/html') {
    const r = htmlToLines(await readTextFile(file));
    return { lines: r.lines, title: r.title || baseName(name), kind: '網頁檔' };
  }
  if (ext === 'md' || ext === 'markdown') {
    const r = markdownToLines(await readTextFile(file));
    return { lines: r.lines, title: baseName(name), kind: 'Markdown' };
  }
  if (ext === 'txt' || /^text\//.test(type) || !ext) {
    const lines = textToLines(await readTextFile(file));
    return { lines, indents: lines.indents, title: baseName(name), kind: 'TXT' };
  }
  throw new Error(tr('不支援「.{ext}」檔。可以用 PDF、Word（.docx）、TXT、圖片或網頁檔。', { ext }));
}

/** 好幾張圖片（例如手機拍的綱目照片）一起辨識，依選取順序接成一份 */
export async function readImages(files, progress = () => {}) {
  const { ocrImage, ocrLoaded } = await import('./ocr.js');
  const pages = [];
  for (let i = 0; i < files.length; i++) {
    progress(i / files.length, tr('辨識第 {i}／{n} 張圖片…', { i: i + 1, n: files.length }) + (ocrLoaded() ? '' : OCR_NOTE()));
    pages.push({ lines: await ocrImage(files[i]) });
  }
  const lines = joinGeometricLines(pages);
  return { lines, indents: lines.indents, title: baseName(files[0]?.name), kind: `圖片 ${files.length} 張（OCR）` };
}

/** 網址：透過 r.jina.ai 讀取網頁正文（它允許跨網域讀取）；PDF 網址也可以 */
export async function readUrl(url, progress = () => {}) {
  let u;
  try { u = new URL(url.trim()); } catch { throw new Error(tr('網址格式不對，請貼上以 https:// 開頭的完整網址。')); }
  if (!/^https?:$/.test(u.protocol)) throw new Error(tr('只能讀 http 或 https 的網址。'));
  progress(0.3, tr('讀取網頁內容…'));
  const res = await fetch('https://r.jina.ai/' + u.href, { headers: { 'X-Return-Format': 'markdown', 'X-Remove-Selector': 'nav, header, footer, .button, #navbottom, .tabs, script, style' } });
  if (!res.ok) throw new Error(tr('讀不到這個網址（{status}）。可以把網頁另存成檔案，或複製全文貼上。', { status: res.status }));
  const md = await res.text();
  const r = markdownToLines(md);
  if (!r.lines.length) throw new Error(tr('這個網址讀不到文字內容。'));
  return { lines: r.lines, title: r.title || u.hostname, kind: '網址' };
}

export function readPasted(text) {
  const lines = textToLines(text);
  return { lines, indents: lines.indents, title: '', kind: '貼上的文字' };
}
