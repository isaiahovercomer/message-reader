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

/** 回傳 { url } 或 { tooLong: true } */
export async function shareLink(doc) {
  if (doc.url) return { url: base() + '?url=' + encodeURIComponent(doc.url) };
  if (typeof CompressionStream === 'undefined') return { unsupported: true };
  const url = base() + '?z=' + await packDoc(doc);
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
