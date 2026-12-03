import test from 'node:test';
import assert from 'node:assert/strict';
import worker, { validDoc } from '../src/index.js';

const kv = () => { const m = new Map(); return { get: async k => (m.has(k) ? m.get(k) : null), put: async (k, v) => { m.set(k, v); }, _m: m }; };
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
