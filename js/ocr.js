// 內建 OCR：PaddleOCR 官方瀏覽器版（@paddleocr/paddleocr-js，Apache-2.0），PP-OCRv5 一個模型認繁體、簡體、英文。
// 全部在使用者的瀏覽器裏跑，圖片不上傳；模型與執行檔第一次用時下載（約 45MB），之後由 Service Worker 快取。
let ready = null;

const asset = p => new URL(p, import.meta.url).href;

export function ocrLoaded() { return !!ready; }

export function loadOcr() {
  if (!ready) {
    ready = (async () => {
      const { PaddleOCR, ortEnv } = await import('../vendor/ocr/paddleocr.mjs');
      try { ortEnv.logLevel = 'error'; } catch {}
      return PaddleOCR.create({
        textDetectionModelName: 'PP-OCRv5_mobile_det',
        textDetectionModelAsset: { url: asset('../models/PP-OCRv5_mobile_det_onnx_infer.tar') },
        textRecognitionModelName: 'PP-OCRv5_mobile_rec',
        textRecognitionModelAsset: { url: asset('../models/PP-OCRv5_mobile_rec_onnx_infer.tar') },
        textRecognitionBatchSize: 8,
        ortOptions: { backend: 'wasm', wasmPaths: asset('../vendor/ocr/'), numThreads: Math.min(4, navigator.hardwareConcurrency || 2) },
      });
    })().catch(e => { ready = null; throw e; });
  }
  return ready;
}

/** 把辨識出來的文字框排成行：同一高度的框併成一行，框之間的大空隙換成全形空白 */
export function itemsToLines(items) {
  const boxes = (items || []).filter(it => it && it.text && String(it.text).trim()).map(it => {
    const xs = it.poly.map(p => p[0]), ys = it.poly.map(p => p[1]);
    const y0 = Math.min(...ys), y1 = Math.max(...ys);
    return { text: String(it.text).trim(), x0: Math.min(...xs), x1: Math.max(...xs), y0, y1, cy: (y0 + y1) / 2, h: y1 - y0 };
  }).sort((a, b) => a.cy - b.cy || a.x0 - b.x0);
  const lines = [];
  for (const b of boxes) {
    const line = lines.find(l => Math.abs(l.cy - b.cy) < Math.min(l.h, b.h) * 0.5);
    if (line) { line.items.push(b); line.cy = (line.cy + b.cy) / 2; line.h = Math.max(line.h, b.h); }
    else lines.push({ cy: b.cy, h: b.h, items: [b] });
  }
  lines.sort((a, b) => a.cy - b.cy);
  return lines.map(l => {
    l.items.sort((a, b) => a.x0 - b.x0);
    let text = '';
    l.items.forEach((it, i) => {
      if (i) {
        const gap = it.x0 - l.items[i - 1].x1;
        const ascii = /[A-Za-z0-9]$/.test(text) && /^[A-Za-z0-9]/.test(it.text);
        text += gap > l.h * 0.8 ? '　' : ascii ? ' ' : '';
      }
      text += it.text;
    });
    return { text, x0: l.items[0].x0, x1: l.items[l.items.length - 1].x1, h: l.h };
  });
}

/** 一張圖（Blob／canvas）→ 有座標的行 */
export async function ocrImage(img) {
  const ocr = await loadOcr();
  const [res] = await ocr.predict(img);
  return itemsToLines(res ? res.items : []);
}
