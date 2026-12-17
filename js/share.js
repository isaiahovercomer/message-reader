import { publicText } from './tabs.js';
import { uploadImages } from './images.js';
// 分享連結：從網址讀的信息用 ?url=；檔案或貼上的信息把整理好的文字壓縮進連結（?z=），別人打開就看到同樣的排版。
// LINE 一則訊息上限 5000 字，所以連結太長（大約超過 4000 字元）時改請使用者傳檔案。
export const MAX_LINK = 4000;

const b64url = bytes => {
  let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const unb64url = s => {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(bin, c => c.charCodeAt(0));
};
async function pipe(bytes, stream) {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
}

export async function packDoc(doc) {
  const json = JSON.stringify({ t: doc.title, m: doc.mode, x: doc.text });
  return b64url(await pipe(new TextEncoder().encode(json), new CompressionStream('deflate-raw')));
}
export async function unpackDoc(z) {
  const bytes = await pipe(unb64url(z), new DecompressionStream('deflate-raw'));
  const d = JSON.parse(new TextDecoder().decode(bytes));
  return { title: d.t, mode: d.m, text: d.x };
}

const base = () => location.origin + location.pathname;

/* ---------- 後端：message-reader-api（Cloudflare Worker＋KV），每份文件一個短連結 ?s=ID ---------- */
const DEFAULT_API = 'https://message-reader-api.isaiah-overcomer.workers.dev';
export const API = (() => { try { return localStorage.getItem('mr.api') || DEFAULT_API; } catch { return DEFAULT_API; } })();

/** LINE 登入後的通行證（js/auth.js 存的） */
export function sessionToken() { try { const s = JSON.parse(localStorage.getItem('mr.session') || 'null'); return s && s.token; } catch { return null; } }
export async function api(method, path, body, key) {
  const tok = sessionToken();
  const r = await fetch(API + path, {
    method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(key ? { 'X-Edit-Key': key } : {}), ...(tok ? { Authorization: 'Bearer ' + tok } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(d.error || ('HTTP ' + r.status)); e.status = r.status; throw e; }
  return d;
}

/** 把文件存到後端（第一次新增；之後有修改鑰匙就更新同一個連結）。回傳 doc.share＝{ id, key?, ver } */
export async function publishDoc(doc) {
  // 設成「不分享」的頁籤：公開的 text 拿掉它們；全文 full 只有上傳者本人讀得到
  const hidden = (doc.hiddenTabs || []).filter(Boolean);
  const body = { title: doc.title, mode: doc.mode, text: publicText(doc.text, hidden), source: doc.url || doc.source || '',
    ...(hidden.length ? { full: doc.text, hidden } : { full: null, hidden: [] }) };
  const sh = doc.share;
  if (sh && sh.id && sh.ver === doc.updated) return sh;                  // 沒改過：用原來的連結
  await uploadImages(doc.text);                                         // 照片先傳上去，別人才看得到
  if (sh && sh.id && (sh.key || doc.owned)) {                           // 有鑰匙，或 LINE 登入的上傳者本人
    try { const d = await api('PUT', '/api/docs/' + sh.id, body, sh.key); return { ...sh, ver: doc.updated, remote: d.updated }; }
    catch (e) { if (e.status !== 404 && e.status !== 403) throw e; }    // 後端找不到或鑰匙不對：另開新連結
  }
  const d = await api('POST', '/api/docs', body);
  return { id: d.id, key: d.key, ver: doc.updated, remote: d.updated, mine: !!d.mine };
}
export const fetchShared = (id, key) => api('GET', '/api/docs/' + encodeURIComponent(id), null, key || undefined);
export const docLink = id => base() + '?s=' + id;

/** 回傳 { url, share? } 或 { tooLong: true }。先用後端短連結；後端連不上才退回 ?url= 或 ?z= */
export async function shareLink(doc) {
  try { const share = await publishDoc(doc); return { url: docLink(share.id), share }; }
  catch (e) { console.warn('後端分享失敗，改用備用連結', e); }
  if (doc.url) return { url: base() + '?url=' + encodeURIComponent(doc.url) };
  if (typeof CompressionStream === 'undefined') return { unsupported: true };
  const url = base() + '?z=' + await packDoc({ ...doc, text: publicText(doc.text, doc.hiddenTabs) });
  return url.length > MAX_LINK ? { tooLong: true, length: url.length } : { url };
}

/** 分享文字：文件標題，空一行，網址 */
export const shareText = (title, url) => `${title}\n\n${url}`;

/** 手機：直接開 LINE App 的分享（選聊天室）；電腦：LINE 官方網頁分享按鈕 */
export function lineShareUrl(text, url) {
  const mobile = /android|iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (mobile || !url) return 'https://line.me/R/share?text=' + encodeURIComponent(text);
  return 'https://social-plugins.line.me/lineit/share?url=' + encodeURIComponent(url) + '&text=' + encodeURIComponent(text);
}
