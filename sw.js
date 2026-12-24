// 離線快取：網頁本體每次改版換新；OCR 模型、執行檔、字型第一次用到時存起來，之後不再下載
const VER = '0.14.0';
const SHELL = 'mr-shell-' + VER;
const BIG = 'mr-big-v1';
const SHELL_FILES = [
  './', 'index.html', 'css/app.css', 'css/outline-nav.css', 'manifest.webmanifest',
  'js/app.js?v=0.14.0', 'js/version.js', 'js/i18n.js', 'js/sources.js', 'js/clean.js', 'js/build.js', 'js/render.js', 'js/ocr.js', 'js/verses.js', 'js/export.js', 'js/share.js', 'js/liff-share.js', 'js/editor.js', 'js/auth.js', 'js/outline-auto.js',
  'js/doc.js', 'js/text.js', 'js/books.js', 'js/zh-refs.js', 'js/zh-cap-num.js', 'js/outline-parse.js',
  'js/point-label.js', 'js/verse-color.js', 'js/store.js', 'js/outline-nav.js', 'js/docx-read.js', 'js/tabs.js', 'js/tab-ui.js', 'js/pdf-table.js', 'js/images.js', 'js/src-store.js',
  'vendor/opencc.js', 'vendor/docx.iife.js', 'templates/lsm-outline.docx', 'vendor/pdfjs/pdf.min.js', 'vendor/pdfjs/pdf.worker.min.js',
  'icons/emblem.svg', 'icons/favicon.svg', 'icons/icon-192.png', 'icons/icon-512.png',
];
self.addEventListener('install', e => {
  // cache: 'reload'：略過瀏覽器的 HTTP 快取（GitHub Pages 會讓檔案在瀏覽器存 10 分鐘），確保拿到這一版
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(SHELL_FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('mr-shell-') && k !== SHELL).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
const isBig = url => /\/(models|vendor\/ocr)\//.test(url.pathname) || /fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (isBig(url)) {
    e.respondWith(caches.open(BIG).then(async c => {
      const hit = await c.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok || res.type === 'opaque') c.put(req, res.clone());
      return res;
    }));
    return;
  }
  if (url.origin !== location.origin) return;
  // 網頁本體：先上網拿最新的（向伺服器確認有沒有改版，不吃瀏覽器的舊快取），離線時用快取
  const fresh = req.mode === 'navigate' ? fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }) : fetch(req, { cache: 'no-cache' });
  e.respondWith(fresh.then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(SHELL).then(c => c.put(req, copy)); }
    return res;
  }).catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match('index.html'))));
});
