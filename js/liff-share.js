// 分享到 LINE：照「LINE網頁圖卡分享建立平台」的做法，用 LIFF 的 shareTargetPicker 把 Flex 圖卡傳到自選的群組或朋友。
// 圖卡：預覽圖、文件標題、簡介、「開啟閱讀」「加到手機主畫面」按鈕、「轉傳給其他群組或朋友」連結。
import { fetchShared, docLink } from './share.js';
import { t as tr } from './i18n.js';

const DEFAULT_LIFF_ID = '2012412693-VthtD7sv';   // LINE Developers「活動報名」channel 裏的 LIFF（端點 https://message-reader.pages.dev/）
export const LIFF_ID = (() => { try { return localStorage.getItem('mr.liff') || DEFAULT_LIFF_ID; } catch { return DEFAULT_LIFF_ID; } })();
const APP = 'https://message-reader.pages.dev/';
const THEME = { btn: '#2F3343', notch: '#C49356', paper: '#FFFDF8', ink: '#2F3343', muted: '#67645F', line: '#E4DCCC' };

export const liffShareUrl = id => `https://liff.line.me/${LIFF_ID}?share=${encodeURIComponent(id)}`;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** 圖卡上的簡介：綱目寫「綱目・幾大點」，信息寫第一段開頭 */
export function cardDesc(doc) {
  const lines = String(doc.text || '').split('\n').map(s => s.replace(/^#{2,3} /, '').trim()).filter(Boolean);
  const reading = lines.find(l => /^讀經[：:]/.test(l));
  if (doc.mode === 'outline') {
    const big = lines.filter(l => /^拾?[壹貳參叁肆伍陸柒捌玖拾][　 、]/.test(l)).length;
    return [big ? `綱目・${big} 大點` : '綱目', reading].filter(Boolean).join('\n').slice(0, 120);
  }
  const para = lines.find(l => [...l].length > 30 && !/^讀經/.test(l)) || '';
  return ([...para].slice(0, 56).join('') + ([...para].length > 56 ? '…' : '')) || '信息';
}

export function buildFlex(doc, id) {
  const t = THEME;
  const open = APP + '?s=' + encodeURIComponent(id);
  const body = [
    { type: 'text', text: '📖 主恢復信息文字閱讀', size: 'xs', color: t.muted, wrap: true },
    { type: 'text', text: String(doc.title || '信息').slice(0, 200), weight: 'bold', size: 'xl', wrap: true, color: t.ink, margin: 'sm', action: { type: 'uri', label: '開啟閱讀', uri: open } },
  ];
  const desc = cardDesc(doc);
  if (desc) body.push({ type: 'text', text: desc, size: 'sm', color: t.muted, wrap: true, margin: 'md' });
  const footer = [
    { type: 'button', style: 'primary', color: t.btn, height: 'sm', action: { type: 'uri', label: '開啟閱讀', uri: open } },
    { type: 'button', style: 'secondary', color: t.line, height: 'sm', margin: 'sm', action: { type: 'uri', label: '📲 加到手機主畫面', uri: APP + '?install=1&openExternalBrowser=1' } },
    // LINE 不一定能長按轉傳 Flex 圖卡，所以附一個轉傳連結
    { type: 'button', style: 'link', height: 'sm', color: t.muted, margin: 'xs', action: { type: 'uri', label: '轉傳給其他群組或朋友', uri: liffShareUrl(id) } },
  ];
  return {
    type: 'flex', altText: `📖 ${doc.title || '信息'}`.slice(0, 400),
    contents: {
      type: 'bubble',
      styles: { body: { backgroundColor: t.paper }, footer: { backgroundColor: t.paper } },
      hero: { type: 'image', url: APP + 'icons/og-image.png', size: 'full', aspectRatio: '1.91:1', aspectMode: 'cover', action: { type: 'uri', uri: open } },
      body: { type: 'box', layout: 'vertical', paddingAll: '20px', paddingBottom: '12px', contents: body },
      footer: { type: 'box', layout: 'vertical', paddingAll: '16px', paddingTop: '8px', paddingBottom: '8px', contents: footer },
    },
  };
}

/** 網頁上的圖卡預覽（跟 LINE 裏看到的一樣） */
export function cardPreview(doc, id) {
  return `<article class="lcard" lang="zh-Hant" aria-label="${tr('圖卡預覽')}">
    <img class="lcard-hero" src="icons/og-image.png" alt="">
    <div class="lcard-main"><p class="lcard-site">📖 主恢復信息文字閱讀</p><h2>${esc(doc.title || '信息')}</h2><p class="lcard-desc">${esc(cardDesc(doc)).replace(/\n/g, '<br>')}</p></div>
    <div class="lcard-stub"><span class="lbtn primary">開啟閱讀</span><span class="lbtn second">📲 加到手機主畫面</span><span class="lbtn link">轉傳給其他群組或朋友</span></div>
  </article>`;
}

let sdk;
export function loadLiffSdk() {
  sdk = sdk || new Promise((res, rej) => {
    if (window.liff) return res(window.liff);
    const s = document.createElement('script');
    s.src = 'https://static.line-scdn.net/liff/edge/2/sdk.js';
    s.onload = () => res(window.liff);
    s.onerror = () => { sdk = null; rej(new Error(tr('LINE 元件載入失敗，請確認網路'))); };
    document.head.appendChild(s);
  });
  return sdk;
}

/** LIFF 分享頁：?share=ID（從 liff.line.me 進來時先是 ?liff.state=…，liff.init 會轉回來） */
export async function liffShareFlow(main, { toast }) {
  main.innerHTML = `<div class="prog"><i class="spin" aria-hidden="true"></i><span>${tr('準備 LINE 圖卡…')}</span></div>`;
  const liff = await loadLiffSdk();
  await liff.init({ liffId: LIFF_ID });
  const id = new URLSearchParams(location.search).get('share');
  if (!id) return false;                                   // liff.init 還在轉址
  if (!liff.isLoggedIn()) { liff.login({ redirectUri: location.href }); return true; }
  const doc = await fetchShared(id);
  document.title = tr('分享到 LINE｜') + doc.title;
  main.innerHTML = `
    <section class="share-page">
      <h1 class="sec">${tr('分享到 LINE')}</h1>
      <p class="hint">${tr('按下面的按鈕，選擇要傳給哪些群組或朋友（可以選好幾個）。')}</p>
      ${cardPreview(doc, id)}
      <button class="btn primary big" id="pick" type="button">${tr('選擇群組或朋友並傳送')}</button>
      <a class="btn" href="${esc(docLink(id))}">${tr('先開啟閱讀')}</a>
      <p class="hint" id="pickmsg" role="status"></p>
    </section>`;
  main.querySelector('#pick').addEventListener('click', async () => {
    const msg = main.querySelector('#pickmsg');
    if (!liff.isApiAvailable('shareTargetPicker')) { msg.textContent = tr('這裏不能開啟 LINE 的群組選單，請用手機的 LINE 打開這個連結。'); return; }
    try {
      const res = await liff.shareTargetPicker([buildFlex(doc, id)], { isMultiple: true });
      if (res) { msg.textContent = tr('已傳送圖卡。'); toast(tr('已傳送到 LINE')); if (liff.isInClient()) setTimeout(() => liff.closeWindow(), 1200); }
      else msg.textContent = tr('沒有傳送（已取消）。');
    } catch (e) { msg.textContent = tr('傳送失敗：') + (e.message || e); }
  });
  return true;
}
