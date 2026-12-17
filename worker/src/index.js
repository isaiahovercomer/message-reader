// message-reader-api：存放分享的信息文件，給每份文件一個短連結（?s=ID）。
// 讀取公開；新增要從允許的網站送出；修改要帶建立時拿到的修改鑰匙（只存雜湊），
// 或用 LINE 登入的上傳者本人（任何裝置都可以）。
// 1.3.0：文件裏的照片（PUT /api/images/雜湊、GET /i/雜湊，照內容的 SHA-256 命名）。
// 1.2.0：頁籤不分享（full／hidden 只給上傳者）。
// 1.1.0：LINE 登入（LIFF ID token → 本服務的 60 天通行證）、文件記上傳者、「我的文件」清單、認領舊文件、刪除。
const MAX_TEXT = 1_000_000;      // 一份文件最多約 100 萬字
const MAX_TITLE = 200;
const RATE_PER_HOUR = 60;        // 每個 IP 每小時最多新增 60 份
const ID_LEN = 10;
const SESSION_DAYS = 60;
const MAX_OWNED = 1000;
const MAX_IMAGE = 3_000_000;     // 一張圖最多 3MB
const IMG_PER_HOUR = 300;        // 每個 IP 每小時最多上傳 300 張

const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers },
});
const ALPHA = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function randomId(n = ID_LEN) {
  const b = crypto.getRandomValues(new Uint8Array(n));
  return [...b].map(x => ALPHA[x % ALPHA.length]).join('');
}
export async function sha256Bytes(buf) {
  const h = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(h)].map(x => x.toString(16).padStart(2, '0')).join('');
}
export async function sha256(s) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(h)].map(x => x.toString(16).padStart(2, '0')).join('');
}
const esc = s => String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function cors(req, env, write) {
  const origin = req.headers.get('Origin') || '';
  const allowed = (env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
  const h = { 'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, X-Edit-Key, Authorization', 'Access-Control-Max-Age': '86400', Vary: 'Origin' };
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
  if (d.full != null && (typeof d.full !== 'string' || d.full.length > MAX_TEXT)) return '文件太大';
  if (d.hidden != null && (!Array.isArray(d.hidden) || d.hidden.length > 100 || d.hidden.some(x => typeof x !== 'string' || x.length > 60))) return '頁籤設定不對';
  return '';
}
// 1.2.0：頁籤「不分享」— text 是公開的內容（拿掉不分享的頁籤），full 是含全部頁籤的全文，只給上傳者本人
const pick = d => ({ title: String(d.title || '').trim() || '未命名信息', mode: d.mode === 'outline' ? 'outline' : 'message', text: d.text, source: typeof d.source === 'string' ? d.source.slice(0, 500) : '',
  ...(typeof d.full === 'string' && d.full && Array.isArray(d.hidden) && d.hidden.length ? { full: d.full, hidden: d.hidden } : {}) });

async function rateOk(env, ip, limit = RATE_PER_HOUR) {
  const key = `rl:${ip}:${Math.floor(Date.now() / 3600000)}`;
  const n = parseInt((await env.DOCS.get(key)) || '0', 10);
  if (n >= limit) return false;
  await env.DOCS.put(key, String(n + 1), { expirationTtl: 7200 });
  return true;
}

/* ---------- LINE 登入 ---------- */
/** 向 LINE 驗證 ID token（client_id＝LINE Login channel ID）；測試時可用 env.verifyIdToken 取代 */
async function verifyIdToken(env, idToken) {
  if (typeof env.verifyIdToken === 'function') return env.verifyIdToken(idToken);
  const r = await fetch('https://api.line.me/oauth2/v2.1/verify', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ id_token: idToken, client_id: env.LINE_CHANNEL_ID || '' }),
  });
  if (!r.ok) return null;
  const d = await r.json();
  return d && d.sub ? { sub: d.sub, name: d.name || '', picture: d.picture || '' } : null;
}
/** Authorization: Bearer <通行證> → { sub, name, picture } 或 null */
async function sessionOf(req, env) {
  const m = (req.headers.get('Authorization') || '').match(/^Bearer\s+([A-Za-z0-9]{20,64})$/);
  if (!m) return null;
  const raw = await env.DOCS.get('sess:' + await sha256(m[1]));
  return raw ? JSON.parse(raw) : null;
}
async function ownedList(env, sub) { return JSON.parse((await env.DOCS.get('owner:' + sub)) || '[]'); }
async function addOwned(env, sub, id) {
  const list = (await ownedList(env, sub)).filter(x => x !== id);
  list.unshift(id);
  await env.DOCS.put('owner:' + sub, JSON.stringify(list.slice(0, MAX_OWNED)));
}
async function removeOwned(env, sub, id) {
  await env.DOCS.put('owner:' + sub, JSON.stringify((await ownedList(env, sub)).filter(x => x !== id)));
}
/** 可以修改：帶對的修改鑰匙，或登入的人就是上傳者 */
async function mayEdit(req, old, me) {
  const key = req.headers.get('X-Edit-Key');
  if (key && (await sha256(key)) === old.keyHash) return true;
  return !!(me && old.ownerId && me.sub === old.ownerId);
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
    const write = !['GET', 'HEAD', 'OPTIONS'].includes(req.method);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req, env, (req.headers.get('Access-Control-Request-Method') || '') !== 'GET') });
    const h = cors(req, env, write);
    const deny = () => json({ error: '不允許的來源' }, 403, h);
    try {
      if (path === '/health') return json({ ok: true, version: env.VERSION || '' }, 200, h);

      /* 登入：LIFF 的 ID token 換成本服務的通行證（60 天） */
      if (path === '/api/session' && req.method === 'POST') {
        if (!h['Access-Control-Allow-Origin']) return deny();
        const body = await req.json().catch(() => null);
        if (!body || typeof body.idToken !== 'string') return json({ error: '缺少登入資料' }, 400, h);
        const me = await verifyIdToken(env, body.idToken);
        if (!me) return json({ error: 'LINE 登入驗證失敗，請重新登入' }, 401, h);
        const token = randomId(40);
        await env.DOCS.put('sess:' + await sha256(token), JSON.stringify({ ...me, at: Date.now() }), { expirationTtl: SESSION_DAYS * 86400 });
        return json({ session: token, me: { name: me.name, picture: me.picture } }, 200, h);
      }
      if (path === '/api/session' && req.method === 'DELETE') {
        const m = (req.headers.get('Authorization') || '').match(/^Bearer\s+([A-Za-z0-9]{20,64})$/);
        if (m) await env.DOCS.delete('sess:' + await sha256(m[1]));
        return json({ ok: true }, 200, h);
      }
      /* 我的文件：登入的人上傳過的文件清單（換裝置也看得到） */
      if (path === '/api/me' && req.method === 'GET') {
        const me = await sessionOf(req, env);
        if (!me) return json({ error: '請先登入' }, 401, h);
        const docs = [];
        for (const id of await ownedList(env, me.sub)) {
          const raw = await env.DOCS.get('doc:' + id);
          if (!raw) continue;
          const d = JSON.parse(raw);
          docs.push({ id, title: d.title, mode: d.mode, updated: d.updated, created: d.created });
        }
        return json({ me: { name: me.name, picture: me.picture }, docs }, 200, { ...h, 'Cache-Control': 'no-store' });
      }

      if (path === '/api/docs' && req.method === 'POST') {
        if (!h['Access-Control-Allow-Origin']) return deny();
        const ip = req.headers.get('CF-Connecting-IP') || 'local';
        if (!(await rateOk(env, ip))) return json({ error: '分享太頻繁，請稍後再試' }, 429, h);
        const body = await req.json().catch(() => null);
        const bad = validDoc(body); if (bad) return json({ error: bad }, 400, h);
        const me = await sessionOf(req, env);
        let id; for (let k = 0; k < 5; k++) { id = randomId(); if (!(await env.DOCS.get('doc:' + id))) break; }
        const key = randomId(24);
        const now = new Date().toISOString();
        await env.DOCS.put('doc:' + id, JSON.stringify({ ...pick(body), created: now, updated: now, keyHash: await sha256(key), ...(me ? { ownerId: me.sub } : {}) }));
        if (me) await addOwned(env, me.sub, id);
        return json({ id, key, updated: now, mine: !!me }, 201, h);
      }

      const m = path.match(/^\/api\/docs\/([A-Za-z0-9]{6,16})(\/claim)?$/);
      if (m && !m[2] && req.method === 'GET') {
        const raw = await env.DOCS.get('doc:' + m[1]);
        if (!raw) return json({ error: '找不到這份文件' }, 404, h);
        const stored = JSON.parse(raw);
        const { keyHash, ownerId, full, hidden, ...doc } = stored;
        const me = req.headers.get('Authorization') ? await sessionOf(req, env) : null;
        const mine = !!(me && ownerId && me.sub === ownerId);
        // 全文（含不分享的頁籤）只給上傳者本人：LINE 登入的本人，或帶修改鑰匙
        const owner = mine || (req.headers.get('X-Edit-Key') ? await mayEdit(req, stored, null) : false);
        return json({ id: m[1], ...doc, mine, ...(owner && full ? { full, hidden: hidden || [] } : {}) }, 200, { ...h, 'Cache-Control': owner ? 'no-store' : 'no-cache' });
      }
      if (m && !m[2] && req.method === 'PUT') {
        if (!h['Access-Control-Allow-Origin']) return deny();
        const raw = await env.DOCS.get('doc:' + m[1]);
        if (!raw) return json({ error: '找不到這份文件' }, 404, h);
        const old = JSON.parse(raw);
        const me = await sessionOf(req, env);
        if (!(await mayEdit(req, old, me))) return json({ error: '沒有修改權限' }, 403, h);
        const body = await req.json().catch(() => null);
        const bad = validDoc(body); if (bad) return json({ error: bad }, 400, h);
        const now = new Date().toISOString();
        // 帶鑰匙的上傳者第一次登入後修改：順便記上上傳者
        const ownerId = old.ownerId || (me ? me.sub : undefined);
        await env.DOCS.put('doc:' + m[1], JSON.stringify({ ...pick(body), created: old.created, updated: now, keyHash: old.keyHash, ...(ownerId ? { ownerId } : {}) }));
        if (ownerId && !old.ownerId) await addOwned(env, ownerId, m[1]);
        return json({ id: m[1], updated: now }, 200, h);
      }
      /* 認領：登入前用鑰匙分享的文件，登入後記到自己名下 */
      if (m && m[2] && req.method === 'POST') {
        if (!h['Access-Control-Allow-Origin']) return deny();
        const me = await sessionOf(req, env);
        if (!me) return json({ error: '請先登入' }, 401, h);
        const raw = await env.DOCS.get('doc:' + m[1]);
        if (!raw) return json({ error: '找不到這份文件' }, 404, h);
        const old = JSON.parse(raw);
        if (old.ownerId && old.ownerId !== me.sub) return json({ error: '這份文件屬於別人' }, 403, h);
        if (!(await mayEdit(req, old, me))) return json({ error: '沒有修改權限' }, 403, h);
        if (!old.ownerId) await env.DOCS.put('doc:' + m[1], JSON.stringify({ ...old, ownerId: me.sub }));
        await addOwned(env, me.sub, m[1]);
        return json({ id: m[1], mine: true }, 200, h);
      }
      if (m && !m[2] && req.method === 'DELETE') {
        if (!h['Access-Control-Allow-Origin']) return deny();
        const raw = await env.DOCS.get('doc:' + m[1]);
        if (!raw) return json({ ok: true }, 200, h);
        const old = JSON.parse(raw);
        const me = await sessionOf(req, env);
        if (!(await mayEdit(req, old, me))) return json({ error: '沒有刪除權限' }, 403, h);
        await env.DOCS.delete('doc:' + m[1]);
        if (old.ownerId) await removeOwned(env, old.ownerId, m[1]);
        return json({ ok: true }, 200, h);
      }

      /* 照片：內容的 SHA-256（前 40 碼）就是名字，同一張圖只存一次；讀取公開、可以長期快取 */
      const im = path.match(/^\/api\/images\/([0-9a-f]{40})$/);
      if (im && req.method === 'PUT') {
        if (!h['Access-Control-Allow-Origin']) return deny();
        const type = (req.headers.get('Content-Type') || '').split(';')[0];
        if (!/^image\/(jpeg|png|webp|gif)$/.test(type)) return json({ error: '只收圖片' }, 400, h);
        const buf = await req.arrayBuffer();
        if (!buf.byteLength || buf.byteLength > MAX_IMAGE) return json({ error: '圖片太大' }, 400, h);
        const hash = (await sha256Bytes(buf)).slice(0, 40);
        if (hash !== im[1]) return json({ error: '圖片內容和名字對不上' }, 400, h);
        if (await env.DOCS.get('img:' + hash, 'arrayBuffer')) return json({ ok: true, exists: true }, 200, h);
        const ip = req.headers.get('CF-Connecting-IP') || 'local';
        if (!(await rateOk(env, 'img-' + ip, IMG_PER_HOUR))) return json({ error: '上傳太頻繁，請稍後再試' }, 429, h);
        await env.DOCS.put('img:' + hash, buf, { metadata: { type } });
        return json({ ok: true }, 201, h);
      }
      const ig = path.match(/^\/i\/([0-9a-f]{40})$/);
      if (ig && (req.method === 'GET' || req.method === 'HEAD')) {
        const { value, metadata } = await env.DOCS.getWithMetadata('img:' + ig[1], 'arrayBuffer');
        if (!value) return new Response(null, { status: 404, headers: { 'Access-Control-Allow-Origin': '*' } });
        return new Response(req.method === 'HEAD' ? null : value, { headers: { 'Content-Type': (metadata && metadata.type) || 'image/jpeg', 'Cache-Control': 'public, max-age=31536000, immutable', 'Access-Control-Allow-Origin': '*' } });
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
