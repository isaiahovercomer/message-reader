// message-reader-api：存放分享的信息文件，給每份文件一個短連結（?s=ID）。
// 讀取公開；新增要從允許的網站送出；修改要帶建立時拿到的修改鑰匙（只存雜湊）。
const MAX_TEXT = 1_000_000;      // 一份文件最多約 100 萬字
const MAX_TITLE = 200;
const RATE_PER_HOUR = 60;        // 每個 IP 每小時最多新增 60 份
const ID_LEN = 10;

const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers },
});
const ALPHA = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function randomId(n = ID_LEN) {
  const b = crypto.getRandomValues(new Uint8Array(n));
  return [...b].map(x => ALPHA[x % ALPHA.length]).join('');
}
export async function sha256(s) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(h)].map(x => x.toString(16).padStart(2, '0')).join('');
}
const esc = s => String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function cors(req, env, write) {
  const origin = req.headers.get('Origin') || '';
  const allowed = (env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
  const h = { 'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, X-Edit-Key', 'Access-Control-Max-Age': '86400', Vary: 'Origin' };
  if (!write) h['Access-Control-Allow-Origin'] = '*';
  else if (allowed.includes(origin)) h['Access-Control-Allow-Origin'] = origin;
  return h;
}

export function validDoc(d) {
  if (!d || typeof d !== 'object') return '格式不對';
  if (typeof d.text !== 'string' || !d.text.trim()) return '沒有內容';
  if (d.text.length > MAX_TEXT) return '文件太大';
  if (d.title != null && (typeof d.title !== 'string' || d.title.length > MAX_TITLE)) return '標題太長';
  if (d.mode != null && !['outline', 'message'].includes(d.mode)) return '排版類型不對';
  return '';
}
const pick = d => ({ title: String(d.title || '').trim() || '未命名信息', mode: d.mode === 'outline' ? 'outline' : 'message', text: d.text, source: typeof d.source === 'string' ? d.source.slice(0, 500) : '' });

async function rateOk(env, ip) {
  const key = `rl:${ip}:${Math.floor(Date.now() / 3600000)}`;
  const n = parseInt((await env.DOCS.get(key)) || '0', 10);
  if (n >= RATE_PER_HOUR) return false;
  await env.DOCS.put(key, String(n + 1), { expirationTtl: 7200 });
  return true;
}

/** 給 LINE 等預覽用的小頁：標題寫進 og:title，再轉到閱讀頁 */
function previewPage(env, id, doc) {
  const app = (env.APP_URL || '') + '?s=' + encodeURIComponent(id);
  const title = doc ? doc.title : '主恢復信息文字閱讀';
  const desc = doc ? doc.text.replace(/\s+/g, ' ').slice(0, 90) : '';
  return new Response(`<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><title>${esc(title)}</title>
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${esc(env.APP_URL || '')}icons/og-image.png"><meta property="og:url" content="${esc(app)}">
<meta http-equiv="refresh" content="0;url=${esc(app)}"></head><body><a href="${esc(app)}">${esc(title)}</a></body></html>`,
  { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=60' } });
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';
    const write = req.method === 'POST' || req.method === 'PUT';
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req, env, (req.headers.get('Access-Control-Request-Method') || '') !== 'GET') });
    const h = cors(req, env, write);
    try {
      if (path === '/health') return json({ ok: true, version: env.VERSION || '' }, 200, h);

      if (path === '/api/docs' && req.method === 'POST') {
        if (!h['Access-Control-Allow-Origin']) return json({ error: '不允許的來源' }, 403, h);
        const ip = req.headers.get('CF-Connecting-IP') || 'local';
        if (!(await rateOk(env, ip))) return json({ error: '分享太頻繁，請稍後再試' }, 429, h);
        const body = await req.json().catch(() => null);
        const bad = validDoc(body); if (bad) return json({ error: bad }, 400, h);
        let id; for (let k = 0; k < 5; k++) { id = randomId(); if (!(await env.DOCS.get('doc:' + id))) break; }
        const key = randomId(24);
        const now = new Date().toISOString();
        await env.DOCS.put('doc:' + id, JSON.stringify({ ...pick(body), created: now, updated: now, keyHash: await sha256(key) }));
        return json({ id, key, updated: now }, 201, h);
      }

      const m = path.match(/^\/api\/docs\/([A-Za-z0-9]{6,16})$/);
      if (m && req.method === 'GET') {
        const raw = await env.DOCS.get('doc:' + m[1]);
        if (!raw) return json({ error: '找不到這份文件' }, 404, h);
        const { keyHash, ...doc } = JSON.parse(raw);
        return json({ id: m[1], ...doc }, 200, { ...h, 'Cache-Control': 'no-cache' });
      }
      if (m && req.method === 'PUT') {
        if (!h['Access-Control-Allow-Origin']) return json({ error: '不允許的來源' }, 403, h);
        const raw = await env.DOCS.get('doc:' + m[1]);
        if (!raw) return json({ error: '找不到這份文件' }, 404, h);
        const old = JSON.parse(raw);
        if (!req.headers.get('X-Edit-Key') || (await sha256(req.headers.get('X-Edit-Key'))) !== old.keyHash) return json({ error: '沒有修改權限' }, 403, h);
        const body = await req.json().catch(() => null);
        const bad = validDoc(body); if (bad) return json({ error: bad }, 400, h);
        const now = new Date().toISOString();
        await env.DOCS.put('doc:' + m[1], JSON.stringify({ ...pick(body), created: old.created, updated: now, keyHash: old.keyHash }));
        return json({ id: m[1], updated: now }, 200, h);
      }

      const s = path.match(/^\/s\/([A-Za-z0-9]{6,16})$/);
      if (s && req.method === 'GET') {
        const raw = await env.DOCS.get('doc:' + s[1]);
        return previewPage(env, s[1], raw ? JSON.parse(raw) : null);
      }
      return json({ error: '找不到' }, 404, h);
    } catch (e) {
      return json({ error: '伺服器錯誤' }, 500, h);
    }
  },
};
