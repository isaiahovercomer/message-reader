import { storeImageBytes, imgLine } from './images.js';
import { t as tr } from './i18n.js';

// 讀 Word（.docx）的文字（照片、圖片也取出來，放在原來的段落後面）：自己解 zip（瀏覽器內建 DecompressionStream），每段一行，Tab 換成全形空白
async function inflate(bytes) {
  const ds = new DecompressionStream('deflate-raw');
  const out = new Blob([bytes]).stream().pipeThrough(ds);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

/** 從 zip 取出一個檔案（沒有就回傳 null） */
async function unzipEntry(buf, want) {
  const u8 = new Uint8Array(buf), dv = new DataView(buf);
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error(tr('這不是有效的 Word 檔（.docx）'));
  const n = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const dec = new TextDecoder();
  for (let k = 0; k < n; k++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
    const nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nl));
    if (name === want) {
      const start = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
      const data = u8.subarray(start, start + csize);
      if (method === 0) return data;
      if (method === 8) return inflate(data);
      throw new Error(tr('Word 檔的壓縮格式不支援'));
    }
    p += 46 + nl + xl + cl;
  }
  return null;
}

/** .docx → 純文字（每段一行）；numbered＝有用 Word 自動編號（壹、一… 不在文字裏） */
export async function docxText(file) {
  if (typeof DecompressionStream === 'undefined') throw new Error(tr('這個瀏覽器不能直接讀 Word 檔，請另存成 PDF 再上傳'));
  const buf = await file.arrayBuffer();
  const xml = await unzipEntry(buf, 'word/document.xml');
  if (!xml) throw new Error(tr('讀不到 Word 檔的內容'));
  const doc = new DOMParser().parseFromString(new TextDecoder().decode(xml), 'application/xml');
  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  // 圖片：document.xml.rels 把 r:embed 對到 word/media/…
  const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const rels = new Map();
  try {
    const rx = await unzipEntry(buf, 'word/_rels/document.xml.rels');
    if (rx) for (const r of new DOMParser().parseFromString(new TextDecoder().decode(rx), 'application/xml').getElementsByTagName('Relationship'))
      if (/\/image$/.test(r.getAttribute('Type') || '')) rels.set(r.getAttribute('Id'), 'word/' + r.getAttribute('Target').replace(/^\.?\//, '').replace(/^word\//, ''));
  } catch {}
  const MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', tif: 'image/tiff', tiff: 'image/tiff' };
  const done = new Map();
  const picture = async rid => {
    if (done.has(rid)) return done.get(rid);
    const path = rels.get(rid); let hash = null;
    if (path) try { const b = await unzipEntry(buf, path); if (b) hash = await storeImageBytes(b, MIME[(path.split('.').pop() || '').toLowerCase()] || ''); } catch (e) { console.warn('Word 圖片讀不出來', e); }
    done.set(rid, hash); return hash;
  };
  const lines = [], indents = []; let numbered = 0;
  const num = (el, name) => { if (!el) return null; const v = el.getAttributeNS(W, name) ?? el.getAttribute('w:' + name); return v == null || v === '' ? null : +v; };
  for (const para of doc.getElementsByTagNameNS(W, 'p')) {
    const numPr = para.getElementsByTagNameNS(W, 'numPr')[0];
    if (numPr) numbered++;
    // 段落縮排（字數）：leftChars／hangingChars 是百分之一字；left／hanging 是 twips（約 210 twips 一個字）
    const pPr = para.getElementsByTagNameNS(W, 'pPr')[0];
    const ind = pPr && pPr.getElementsByTagNameNS(W, 'ind')[0];
    let indent = null;
    if (ind) {
      const chars = (a, b) => { const c = num(ind, a); if (c != null) return c / 100; const t = num(ind, b); return t != null ? t / 210 : 0; };
      indent = chars('leftChars', 'left') || chars('startChars', 'start');
      indent += chars('firstLineChars', 'firstLine') - chars('hangingChars', 'hanging');
      indent = Math.max(0, Math.round(indent * 2) / 2);
    }
    if (numPr && indent == null) { const lv = num(numPr.getElementsByTagNameNS(W, 'ilvl')[0], 'val'); indent = (lv || 0) * 2; }
    let t = ''; const pics = [];
    const walk = node => {
      for (const c of node.childNodes) {
        if (c.namespaceURI !== W && !(c.localName === 'AlternateContent' || c.localName === 'Choice')) continue;
        if (c.localName === 't') t += c.textContent;
        else if (c.localName === 'tab') t += '　';
        else if (c.localName === 'br' || c.localName === 'cr') t += '\n';
        else if (c.localName === 'drawing' || c.localName === 'pict' || c.localName === 'object') {
          const blips = [...c.getElementsByTagName('a:blip'), ...c.getElementsByTagName('v:imagedata')];
          for (const bl of blips) { const id = bl.getAttributeNS(R, 'embed') || bl.getAttributeNS(R, 'id') || bl.getAttribute('r:embed') || bl.getAttribute('r:id'); if (id) pics.push(id); }
        }
        else if (c.localName === 'r' || c.localName === 'AlternateContent' || c.localName === 'Choice' || c.localName === 'hyperlink' || c.localName === 'smartTag' || c.localName === 'ins' || c.localName === 'sdt' || c.localName === 'sdtContent' || c.localName === 'fldSimple') walk(c);
      }
    };
    walk(para);
    const lead = (t.match(/^[ \t　]*/)[0] || '');
    let extra = 0; for (const c of lead) extra += c === '　' ? 1 : 0.5;
    lines.push(t.replace(/[ \t]+$/, ''));
    indents.push(indent == null && !extra ? null : (indent || 0) + extra);
    for (const id of [...new Set(pics)]) { const h = await picture(id); if (h) { lines.push(imgLine(h)); indents.push(null); } }
  }
  return { text: lines.join('\n').replace(/\n{3,}/g, '\n\n').trim(), numbered, lines, indents };
}
