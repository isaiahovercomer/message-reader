// 文件裏的照片、圖表：存在這台裝置的 IndexedDB（照內容的 SHA-256 命名）；分享時上傳到後端，別人從後端讀。
// 文字裏一行「![說明](mr:雜湊)」就是一張圖。
import { API, sessionToken } from './share.js';

export const IMG_RE = /^!\[([^\]]*)\]\(mr:([0-9a-f]{32,64})\)$/;
export const isImgLine = t => IMG_RE.test(String(t || '').trim());
export const imgLine = (hash, alt = '') => `![${String(alt).replace(/[\[\]\n]/g, ' ').trim()}](mr:${hash})`;
export const imgHashes = text => String(text || '').split('\n').map(l => (l.trim().match(IMG_RE) || [])[2]).filter(Boolean);
export const remoteUrl = hash => API + '/i/' + hash;

let dbp;
function db() {
  dbp = dbp || new Promise((res, rej) => {
    const r = indexedDB.open('mr-images', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('img');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}
const tx = async (mode, fn) => { const d = await db(); return new Promise((res, rej) => { const t = d.transaction('img', mode); const st = t.objectStore('img'); const out = fn(st); t.oncomplete = () => res(out && out.result !== undefined ? out.result : out); t.onerror = () => rej(t.error); }); };
export async function putImage(hash, blob) { try { await tx('readwrite', st => st.put(blob, hash)); } catch (e) { console.warn('圖片存不進這台裝置', e); } }
export async function getImage(hash) { try { const d = await db(); return await new Promise(res => { const r = d.transaction('img').objectStore('img').get(hash); r.onsuccess = () => res(r.result || null); r.onerror = () => res(null); }); } catch { return null; } }

export async function sha256Hex(buf) {
  const h = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(h)].map(x => x.toString(16).padStart(2, '0')).join('').slice(0, 40);
}

/** 圖片的網址：這台裝置有就用本機的，沒有就讀後端 */
const urls = new Map();
export async function imageUrl(hash) {
  if (urls.has(hash)) return urls.get(hash);
  const b = await getImage(hash);
  const u = b ? URL.createObjectURL(b) : remoteUrl(hash);
  urls.set(hash, u);
  return u;
}
/** 畫面上的 <img data-img> 補上網址 */
export function hydrateImages(root) {
  root.querySelectorAll('img[data-img]:not([src])').forEach(async img => { img.src = await imageUrl(img.dataset.img); });
}
/** 圖片的內容（匯出 Word 用） */
export async function imageBytes(hash) {
  const b = await getImage(hash);
  if (b) return new Uint8Array(await b.arrayBuffer());
  try { const r = await fetch(remoteUrl(hash)); if (r.ok) return new Uint8Array(await r.arrayBuffer()); } catch {}
  return null;
}

/** 分享前：把這份文件用到、後端還沒有的圖片傳上去 */
export async function uploadImages(text) {
  for (const hash of new Set(imgHashes(text))) {
    try {
      const head = await fetch(remoteUrl(hash), { method: 'HEAD' });
      if (head.ok) continue;
      const b = await getImage(hash);
      if (!b) continue;
      const tok = sessionToken();
      const r = await fetch(API + '/api/images/' + hash, { method: 'PUT', headers: { 'Content-Type': b.type || 'image/jpeg', ...(tok ? { Authorization: 'Bearer ' + tok } : {}) }, body: b });
      if (!r.ok) console.warn('圖片上傳失敗', hash, r.status);
    } catch (e) { console.warn('圖片上傳失敗', e); }
  }
}

/* ---------- 從 PDF 切出圖片 ---------- */
const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];

/** 一頁裏畫圖片的位置（跟文字同一個座標：左上角起算） */
export async function pdfImageBoxes(page, viewport, OPS) {
  const ops = await page.getOperatorList();
  let ctm = [1, 0, 0, 1, 0, 0]; const stack = []; const boxes = [];
  for (let i = 0; i < ops.fnArray.length; i++) {
    const fn = ops.fnArray[i], a = ops.argsArray[i];
    if (fn === OPS.save) stack.push(ctm.slice());
    else if (fn === OPS.restore) ctm = stack.pop() || [1, 0, 0, 1, 0, 0];
    else if (fn === OPS.transform) ctm = mul(ctm, a);
    else if (fn === OPS.paintFormXObjectBegin) { stack.push(ctm.slice()); if (a && a[0]) ctm = mul(ctm, a[0]); }
    else if (fn === OPS.paintFormXObjectEnd) ctm = stack.pop() || ctm;
    else if (fn === OPS.paintImageXObject || fn === OPS.paintInlineImageXObject || fn === OPS.paintImageXObjectRepeat || fn === OPS.paintJpegXObject) {
      const m = mul(viewport.transform, ctm);
      const pts = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([u, v]) => [m[0] * u + m[2] * v + m[4], m[1] * u + m[3] * v + m[5]]);
      const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
      // 原圖的像素大小（pdf.js 的參數是 [物件, 寬, 高]）：拿來算要用多細的解析度切，才不會比原檔糊
      const pw = a && typeof a[1] === 'number' ? a[1] : (a && a[0] && a[0].width) || 0;
      const shownW = Math.hypot(m[0], m[1]) || 1;          // 這張圖在頁面上（scale 1 的點數）有多寬
      boxes.push({ x0: Math.max(0, Math.min(...xs)), x1: Math.min(viewport.width, Math.max(...xs)), y0: Math.max(0, Math.min(...ys)), y1: Math.min(viewport.height, Math.max(...ys)), dens: pw ? pw / shownW : 0 });
    }
  }
  // 太小的（圖示、裝飾線）、幾乎整頁的（掃描檔、底圖）不要；重疊的併成一張
  const W = viewport.width, H = viewport.height;
  const ok = boxes.filter(b => b.x1 - b.x0 >= 60 && b.y1 - b.y0 >= 45 && (b.x1 - b.x0) * (b.y1 - b.y0) < W * H * 0.8);
  const merged = [];
  for (const b of ok.sort((p, q) => p.y0 - q.y0 || p.x0 - q.x0)) {
    const o = merged.find(m => !(b.x0 > m.x1 - 2 || b.x1 < m.x0 + 2 || b.y0 > m.y1 - 2 || b.y1 < m.y0 + 2));
    if (o) { o.x0 = Math.min(o.x0, b.x0); o.x1 = Math.max(o.x1, b.x1); o.y0 = Math.min(o.y0, b.y0); o.y1 = Math.max(o.y1, b.y1); o.dens = Math.max(o.dens || 0, b.dens || 0); } else merged.push({ ...b });
  }
  return merged;
}

/* 解析度：照原圖的像素切（跟原檔一樣細），只有超過手機畫布上限才縮；檔案控制在後端上限以內 */
const MAX_SIDE = 4096, MAX_AREA = 16_000_000, MAX_BYTES = 2_900_000;
async function encode(c) {
  for (const q of [0.92, 0.86, 0.78]) {
    const b = await new Promise(res => c.toBlob(res, 'image/jpeg', q));
    if (b && b.size <= MAX_BYTES) return b;
  }
  const k = 0.75, d = document.createElement('canvas');                 // 還是太大：縮小一點再試
  d.width = Math.round(c.width * k); d.height = Math.round(c.height * k);
  d.getContext('2d').drawImage(c, 0, 0, d.width, d.height);
  const b = await encode(d); d.width = d.height = 0; return b;
}

/** 切下每張圖：只畫那一塊，解析度跟原圖一樣，存成 JPEG */
export async function cropPdfImages(page, boxes) {
  if (!boxes.length) return [];
  const out = [];
  for (const b of boxes) {
    const w = b.x1 - b.x0, h = b.y1 - b.y0;                               // scale 1 的點數
    let scale = Math.max(2, Math.min(8, b.dens || 2));                     // 原圖每點幾個像素；不知道就用 2 倍
    scale = Math.min(scale, MAX_SIDE / w, MAX_SIDE / h, Math.sqrt(MAX_AREA / (w * h)));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * scale)); c.height = Math.max(1, Math.round(h * scale));
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    try {
      await page.render({ canvasContext: ctx, viewport: page.getViewport({ scale, offsetX: -b.x0 * scale, offsetY: -b.y0 * scale }) }).promise;
    } catch (e) { console.warn('圖片切不出來', e); c.width = c.height = 0; continue; }
    const blob = await encode(c);
    const cw = c.width, ch = c.height; c.width = c.height = 0;
    if (!blob) continue;
    const hash = await sha256Hex(await blob.arrayBuffer());
    await putImage(hash, blob);
    out.push({ ...b, hash, w: cw, h: ch });
  }
  return out;
}

/** 任何圖片（Word 裏的、使用者給的）→ 存進這台裝置，回傳雜湊；太大或不是常見格式就轉成 JPEG */
export async function storeImageBytes(bytes, type = '') {
  let blob = new Blob([bytes], { type });
  const ok = /^image\/(jpeg|png|gif|webp)$/.test(type);
  if (!ok || bytes.byteLength > MAX_BYTES) {                // 原圖能直接放就原封不動（跟原檔一樣）
    try {
      const bm = await createImageBitmap(blob);
      if (bm.width < 40 || bm.height < 30) { bm.close && bm.close(); return null; }     // 小圖示、分隔線，不要
      const k = Math.min(1, MAX_SIDE / bm.width, MAX_SIDE / bm.height, Math.sqrt(MAX_AREA / (bm.width * bm.height)));
      const c = document.createElement('canvas'); c.width = Math.round(bm.width * k); c.height = Math.round(bm.height * k);
      const cx = c.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, c.width, c.height); cx.drawImage(bm, 0, 0, c.width, c.height);
      bm.close && bm.close();
      const j = await encode(c); c.width = c.height = 0;
      if (!j) return ok ? store(blob) : null;
      blob = j;
    } catch { return ok ? store(blob) : null; }          // 瀏覽器看不懂（例如 EMF 向量圖）：能放就放，不能就略過
  }
  return store(blob);
  async function store(b) { const hash = await sha256Hex(await b.arrayBuffer()); await putImage(hash, b); return hash; }
}
