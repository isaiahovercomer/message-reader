// blocks → 閱讀頁 HTML（沿用逐字稿生成器 doc.js 的 d-* 樣式名稱，另加信息小標 d-sec 與段落錨點）
import { escapeHtml } from './text.js';
import { suppliedBlocks } from './doc.js';
import { pointLabelGap } from './point-label.js';
import { VERSE_COLOR } from './verse-color.js';
import { t as tr } from './i18n.js';

/** conv: 每段文字顯示前的轉換（簡體、職事用字） */
const NUMCELL = /^-?[\d,]+(?:\.\d+)?%?$/;
/** 表格：表頭可以點來排序（app.js 接手）；數字靠右 */
export function renderTable(b, conv = t => t, attrs = '') {
  const td = (c, tag) => `<${tag}${NUMCELL.test(c) ? ' class="num"' : ''}>${linkify(c, conv)}</${tag}>`;
  const total = r => /^(小計|合計|總計|總數)$/.test(r[1] || '') || /^(小計|合計|總計|總數)$/.test(r[0] || '');
  const tots = b.rows.filter(total).length;
  const opt = tots >= 2 ? `<label class="tbl-opt"><input type="checkbox" data-hidetot> ${tr('隱藏小計、合計（共 {n} 列）', { n: tots })}</label>` : '';
  return `${attrs.includes('contenteditable') ? '' : opt}<div class="d-table-wrap"${attrs}><table class="d-table"><thead><tr>${b.head.map((h, i) => `<th scope="col" data-c="${i}" tabindex="0" aria-sort="none">${escapeHtml(conv(h))}</th>`).join('')}</tr></thead>`
    + `<tbody>${b.rows.map(r => `<tr${total(r) ? ' class="tot"' : ''}>${b.head.map((_, i) => td(r[i] ?? '', 'td')).join('')}</tr>`).join('')}</tbody></table></div>`;
}

/* 網址、Email 變成可以點的連結（只認半形字元；結尾的標點不算進網址） */
const URL_RE = /\b(?:https?:\/\/|www\.)[A-Za-z0-9\-._~:/?#\[\]@!$&'*+,;=%]+|[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}/g;
export function linkify(text, conv = t => t) {
  let out = '', last = 0;
  for (const m of String(text).matchAll(URL_RE)) {
    let u = m[0];
    const trail = u.match(/[.,;:!?'\])]+$/); if (trail) u = u.slice(0, -trail[0].length);
    if (!u || (/^www\.$/i.test(u))) continue;
    out += escapeHtml(conv(text.slice(last, m.index)));
    const href = u.includes('@') && !/^(https?:|www\.)/i.test(u) ? 'mailto:' + u : (/^www\./i.test(u) ? 'https://' + u : u);
    out += `<a class="autolink" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(u)}</a>`;
    last = m.index + u.length;
  }
  return out + escapeHtml(conv(text.slice(last)));
}

export function renderBlocks(blocks, { conv = t => t, baseUrl = '', editor = false } = {}) {
  const run = r => {
    let h = editor ? escapeHtml(conv(r.t)) : linkify(r.t, conv);
    if (r.italic) h = `<i>${h}</i>`;
    if (r.bold) h = `<b>${h}</b>`;
    if (r.mark) h = `<mark>${h}</mark>`;
    if (r.color === VERSE_COLOR) return `<span class="vr">${h}</span>`;
    return r.color ? `<span style="color:${r.color}">${h}</span>` : h;
  };
  const anc = b => b.anchor
    ? ` id="${b.anchor}"` : '';
  const link = b => b.anchor
    ? `<button type="button" class="anc" data-anchor="${b.anchor}" aria-label="${tr('複製這一段的連結')}" title="${tr('複製這一段的連結')}"></button>` : '';
  return suppliedBlocks(blocks).map((b, i) => {
    const d = ` data-i="${i}" data-k="${b.k}"${b.level != null ? ` data-lv="${b.level}"` : ''}${b.added ? ' data-added="1"' : ''}`;
    const inner = b.runs.map(run).join('');
    switch (b.k) {
      case 'doctitle': return `<h1 class="d-doctitle"${d}>${inner}</h1>`;
      case 'subject': return `<div class="d-subject"${d}>${inner}</div>`;
      case 'msgno': return `<div class="d-msgno"${d}>${inner}</div>`;
      case 'msgtitle': return `<h2 class="d-msgtitle"${d}>${inner}</h2>`;
      case 'reading': return `<div class="d-reading"${d}>${inner}</div>`;
      case 'point': return `<div class="d-pt l${b.level}"${d}${anc(b)}><span class="lab">${escapeHtml(conv(b.label))}${pointLabelGap(b.label)}</span><span class="pt-body">${inner}${link(b)}</span></div>`;
      case 'sec': {
        const lv = b.level ? Math.min(b.level, 3) : 1;
        const lab = b.label ? `<span class="lab">${escapeHtml(conv(b.label))}${pointLabelGap(b.label)}</span>` : '';
        return `<h3 class="d-sec d-pt l${lv} s${b.level || 0}"${d}${anc(b)}>${lab}<span class="pt-body">${inner}${link(b)}</span></h3>`;
      }
      case 'info': return editor ? `<p class="d-text"${d}>${inner}</p>` : `<p class="d-info"${d}>${inner}</p>`;
      case 'ptext': return `<p class="d-ptext l${b.level || 1}"${d}>${inner}</p>`;
      case 'tabmark': return editor
        ? `<div class="d-tabmark"${d}><span class="tm-lab" contenteditable="false">${tr('頁籤')}</span><span class="tm-name">${escapeHtml(b.name)}</span></div>`
        : `<h2 class="d-tabhead"${d}>${escapeHtml(conv(b.name))}</h2>`;
      case 'img': return `<figure class="d-fig${b.level ? ' l' + b.level : ''}"${d}${editor ? ` contenteditable="false" data-src="${escapeHtml(b.src || '')}"` : ''}><img data-img="${b.hash}" alt="${escapeHtml((b.alt ? conv(b.alt) : tr('文件裏的圖片')))}" loading="lazy" decoding="async">${b.alt ? `<figcaption>${escapeHtml(conv(b.alt))}</figcaption>` : ''}</figure>`;
      case 'table': return renderTable(b, conv, `${d}${editor ? ` contenteditable="false" data-src="${escapeHtml(b.src || '')}"` : ''}`);
      case 'verses': return `<div class="d-verses l${b.level || 0}"${d}>${inner}</div>`;
      case 'p': {
        const lab = b.label ? escapeHtml(conv(b.label)) + pointLabelGap(b.label) : '';
        return `<p class="d-p"${d}>${lab}${inner}</p>`;
      }
      default: return `<p class="d-text"${d}>${inner}</p>`;
    }
  }).join('\n');
}
