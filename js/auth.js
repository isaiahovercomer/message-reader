// LINE 登入：用 LIFF 登入 LINE，拿 ID token 向後端換 60 天的通行證（存在這個瀏覽器）。
// 登入後，自己上傳的文件記在 LINE 帳號名下，換手機或電腦登入同一個 LINE 也能看到、編輯。
import { LIFF_ID, loadLiffSdk } from './liff-share.js';
import { api } from './share.js';
import { t as tr } from './i18n.js';

const KEY = 'mr.session', PENDING = 'mr.loginPending';
export function currentUser() { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } }
export const loginReady = () => !!LIFF_ID;

/** 按「LINE 登入」：沒登入 LINE 就轉到 LINE 登入頁，回來後 completeLogin 接著做 */
export async function startLogin() {
  if (!LIFF_ID) throw new Error(tr('LINE 登入還在設定中，請稍後再試'));
  localStorage.setItem(PENDING, String(Date.now()));
  const liff = await loadLiffSdk();
  await liff.init({ liffId: LIFF_ID });
  if (!liff.isLoggedIn()) { liff.login({ redirectUri: location.href }); return null; }
  return exchange(liff);
}
/** 從 LINE 登入頁回來（或在 LINE App 裏打開）時完成登入；不是在登入流程中就什麼都不做 */
export async function completeLogin() {
  const pending = +localStorage.getItem(PENDING) || 0;
  if (!pending || Date.now() - pending > 15 * 60000 || !LIFF_ID) { localStorage.removeItem(PENDING); return null; }
  const liff = await loadLiffSdk();
  await liff.init({ liffId: LIFF_ID });
  if (!liff.isLoggedIn()) return null;
  return exchange(liff);
}
async function exchange(liff) {
  localStorage.removeItem(PENDING);
  const idToken = liff.getIDToken();
  if (!idToken) throw new Error(tr('沒有拿到 LINE 登入資料，請再試一次'));
  const r = await api('POST', '/api/session', { idToken });
  const user = { token: r.session, name: r.me.name, picture: r.me.picture, at: Date.now() };
  localStorage.setItem(KEY, JSON.stringify(user));
  try { if (!liff.isInClient()) liff.logout(); } catch {}   // 之後用本站通行證，不必一直留在 LIFF 登入狀態
  return user;
}
export async function logout() {
  try { await api('DELETE', '/api/session'); } catch {}
  localStorage.removeItem(KEY);
}
/** 通行證過期或失效（後端回 401）時清掉 */
export function dropSession() { localStorage.removeItem(KEY); }
