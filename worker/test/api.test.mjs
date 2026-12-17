import test from 'node:test';
import assert from 'node:assert/strict';
import worker, { validDoc } from '../src/index.js';

const kv = () => { const m = new Map(), meta = new Map(); return { get: async k => (m.has(k) ? m.get(k) : null), put: async (k, v, o) => { m.set(k, v); if (o && o.metadata) meta.set(k, o.metadata); }, getWithMetadata: async k => ({ value: m.has(k) ? m.get(k) : null, metadata: meta.get(k) || null }), _m: m }; };
const env = () => ({ DOCS: kv(), VERSION: 't', ALLOWED_ORIGINS: 'https://message-reader.pages.dev,https://isaiahovercomer.github.io', APP_URL: 'https://message-reader.pages.dev/' });
const req = (method, path, { body, origin = 'https://message-reader.pages.dev', key } = {}) => new Request('https://api.test' + path, {
  method, headers: { Origin: origin, 'Content-Type': 'application/json', ...(key ? { 'X-Edit-Key': key } : {}) }, body: body ? JSON.stringify(body) : undefined,
});

test('新增、讀取、修改', async () => {
  const e = env();
  const r = await worker.fetch(req('POST', '/api/docs', { body: { title: '聖別理財', mode: 'outline', text: '壹　認識錢財的本質' } }), e);
  assert.equal(r.status, 201);
  const { id, key } = await r.json();
  assert.match(id, /^[A-Za-z0-9]{10}$/);
  const g = await (await worker.fetch(req('GET', '/api/docs/' + id), e)).json();
  assert.equal(g.title, '聖別理財'); assert.equal(g.keyHash, undefined);
  assert.equal((await worker.fetch(req('PUT', '/api/docs/' + id, { body: { title: 'x', text: 'y' }, key: 'wrong' }), e)).status, 403);
  assert.equal((await worker.fetch(req('PUT', '/api/docs/' + id, { body: { title: '聖別理財', mode: 'outline', text: '壹　改過' }, key }), e)).status, 200);
  assert.equal((await (await worker.fetch(req('GET', '/api/docs/' + id), e)).json()).text, '壹　改過');
});

test('其他網站不能新增；讀取公開', async () => {
  const e = env();
  assert.equal((await worker.fetch(req('POST', '/api/docs', { body: { text: 'a' }, origin: 'https://evil.example' }), e)).status, 403);
  assert.equal((await worker.fetch(req('POST', '/api/docs', { body: { text: 'a' }, origin: 'https://isaiahovercomer.github.io' }), e)).status, 201);
  const r = await worker.fetch(req('GET', '/api/docs/abcdefghij', { origin: 'https://evil.example' }), e);
  assert.equal(r.status, 404); assert.equal(r.headers.get('Access-Control-Allow-Origin'), '*');
});

test('檢查內容', () => {
  assert.equal(validDoc({ text: '' }), '沒有內容');
  assert.equal(validDoc({ text: 'x', mode: 'bad' }), '排版類型不對');
  assert.equal(validDoc({ text: 'x', title: 'a'.repeat(300) }), '標題太長');
  assert.equal(validDoc({ text: 'x', mode: 'outline' }), '');
});

test('預覽頁帶標題並轉到閱讀頁', async () => {
  const e = env();
  const { id } = await (await worker.fetch(req('POST', '/api/docs', { body: { title: '聖別<理財>', text: '內容' } }), e)).json();
  const html = await (await worker.fetch(req('GET', '/s/' + id), e)).text();
  assert.match(html, /og:title" content="聖別&lt;理財&gt;"/);
  assert.match(html, new RegExp('\\?s=' + id));
});

test('每小時新增上限', async () => {
  const e = env();
  for (let i = 0; i < 60; i++) assert.equal((await worker.fetch(req('POST', '/api/docs', { body: { text: 't' + i } }), e)).status, 201);
  assert.equal((await worker.fetch(req('POST', '/api/docs', { body: { text: 'over' } }), e)).status, 429);
});

/* ---------- 1.1.0：LINE 登入 ---------- */
const envLogin = () => ({ ...env(), verifyIdToken: async t => (t === 'tok-A' ? { sub: 'UA', name: '甲', picture: '' } : t === 'tok-B' ? { sub: 'UB', name: '乙', picture: '' } : null) });
const kvDel = e => { e.DOCS.delete = async k => { e.DOCS._m.delete(k); }; return e; };
const authed = (method, path, sess, opts = {}) => { const r = req(method, path, opts); r.headers.set('Authorization', 'Bearer ' + sess); return r; };
async function login(e, tok) { const r = await worker.fetch(req('POST', '/api/session', { body: { idToken: tok } }), e); return (await r.json()).session; }

test('登入、上傳者在別的裝置也能改、別人不能改', async () => {
  const e = kvDel(envLogin());
  assert.equal((await worker.fetch(req('POST', '/api/session', { body: { idToken: 'bad' } }), e)).status, 401);
  const a1 = await login(e, 'tok-A'), a2 = await login(e, 'tok-A'), b = await login(e, 'tok-B');
  const { id } = await (await worker.fetch(authed('POST', '/api/docs', a1, { body: { title: '甲的', text: '壹　一' } }), e)).json();
  // 另一台裝置（新的通行證、沒有鑰匙）
  assert.equal((await worker.fetch(authed('PUT', '/api/docs/' + id, a2, { body: { title: '甲的', text: '壹　改' } }), e)).status, 200);
  assert.equal((await worker.fetch(authed('PUT', '/api/docs/' + id, b, { body: { title: 'x', text: 'y' } }), e)).status, 403);
  const me = await (await worker.fetch(authed('GET', '/api/me', a2), e)).json();
  assert.deepEqual(me.docs.map(d => d.id), [id]);
  assert.equal((await (await worker.fetch(authed('GET', '/api/docs/' + id, a2), e)).json()).mine, true);
  assert.equal((await (await worker.fetch(authed('GET', '/api/docs/' + id, b), e)).json()).mine, false);
  const pub = await (await worker.fetch(req('GET', '/api/docs/' + id), e)).json();
  assert.equal(pub.ownerId, undefined); assert.equal(pub.mine, false);
});

test('登入前分享的文件可以認領；登出後通行證失效；刪除', async () => {
  const e = kvDel(envLogin());
  const { id, key } = await (await worker.fetch(req('POST', '/api/docs', { body: { title: '舊的', text: '壹　舊' } }), e)).json();
  const a = await login(e, 'tok-A');
  assert.equal((await worker.fetch(authed('POST', `/api/docs/${id}/claim`, a), e)).status, 403);      // 沒鑰匙不能認領
  assert.equal((await worker.fetch(authed('POST', `/api/docs/${id}/claim`, a, { key }), e)).status, 200);
  const b = await login(e, 'tok-B');
  assert.equal((await worker.fetch(authed('POST', `/api/docs/${id}/claim`, b, { key }), e)).status, 403); // 已經是甲的
  assert.equal((await (await worker.fetch(authed('GET', '/api/me', a), e)).json()).docs.length, 1);
  assert.equal((await worker.fetch(authed('DELETE', '/api/docs/' + id, b), e)).status, 403);
  assert.equal((await worker.fetch(authed('DELETE', '/api/docs/' + id, a), e)).status, 200);
  assert.equal((await (await worker.fetch(authed('GET', '/api/me', a), e)).json()).docs.length, 0);
  await worker.fetch(authed('DELETE', '/api/session', a), e);
  assert.equal((await worker.fetch(authed('GET', '/api/me', a), e)).status, 401);
});

test('不分享的頁籤：公開內容沒有，全文只給帶鑰匙的上傳者', async () => {
  const e = env();
  const full = '@@ 報告事項\n一　報告\n@@ 人數統計\n| 大區 | 主日 |';
  const r = await worker.fetch(req('POST', '/api/docs', { body: { title: '週訊', text: '@@ 報告事項\n一　報告', full, hidden: ['人數統計'] } }), e);
  const { id, key } = await r.json();
  const pub = await (await worker.fetch(req('GET', '/api/docs/' + id), e)).json();
  assert.equal(pub.text.includes('人數統計'), false); assert.equal(pub.full, undefined); assert.equal(pub.hidden, undefined);
  const own = await (await worker.fetch(req('GET', '/api/docs/' + id, { key }), e)).json();
  assert.equal(own.full, full); assert.deepEqual(own.hidden, ['人數統計']);
  const bad = await (await worker.fetch(req('GET', '/api/docs/' + id, { key: 'wrong' }), e)).json();
  assert.equal(bad.full, undefined);
  // 全部改回分享：不再存全文
  await worker.fetch(req('PUT', '/api/docs/' + id, { body: { title: '週訊', text: full, full: null, hidden: [] }, key }), e);
  const again = await (await worker.fetch(req('GET', '/api/docs/' + id, { key }), e)).json();
  assert.equal(again.full, undefined); assert.equal(again.text, full);
  assert.equal(validDoc({ text: 'x', hidden: [1] }), '頁籤設定不對');
});

test('照片：照內容雜湊命名、讀取公開', async () => {
  const e = env();
  const bytes = new Uint8Array([255, 216, 255, 224, 1, 2, 3, 4]);
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(x => x.toString(16).padStart(2, '0')).join('').slice(0, 40);
  const put = (h, body, type = 'image/jpeg', origin = 'https://message-reader.pages.dev') => worker.fetch(new Request('https://api.test/api/images/' + h, { method: 'PUT', headers: { Origin: origin, 'Content-Type': type }, body }), e);
  assert.equal((await put(hash, bytes, 'text/plain')).status, 400);
  assert.equal((await put('0'.repeat(40), bytes)).status, 400);
  assert.equal((await put(hash, bytes, 'image/jpeg', 'https://evil.example')).status, 403);
  assert.equal((await put(hash, bytes)).status, 201);
  assert.equal((await put(hash, bytes)).status, 200);
  const g = await worker.fetch(new Request('https://api.test/i/' + hash), e);
  assert.equal(g.status, 200); assert.equal(g.headers.get('Content-Type'), 'image/jpeg');
  assert.deepEqual(new Uint8Array(await g.arrayBuffer()), bytes);
  assert.equal((await worker.fetch(new Request('https://api.test/i/' + 'a'.repeat(40)), e)).status, 404);
});
