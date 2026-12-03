// blocks → 閱讀頁 HTML（沿用逐字稿生成器 doc.js 的 d-* 樣式名稱，另加信息小標 d-sec 與段落錨點）
import { escapeHtml } from './text.js';
import { suppliedBlocks } from './doc.js';
import { pointLabelGap } from './point-label.js';
import { VERSE_COLOR } from './verse-color.js';

/** conv: 每段文字顯示前的轉換（簡體、職事用字） */
export function renderBlocks(blocks, { conv = t => t, baseUrl = '' } = {}) {
  const run = r => {
    let h = escapeHtml(conv(r.t));
    if (r.italic) h = `<i>${h}</i>`;
    if (r.bold) h = `<b>${h}</b>`;
    if (r.mark) h = `<mark>${h}</mark>`;
    if (r.color === VERSE_COLOR) return `<span class="vr">${h}</span>`;
    return r.color ? `<span style="color:${r.color}">${h}</span>` : h;
  };
  const anc = b => b.anchor
    ? ` id="${b.anchor}"` : '';
  const link = b => b.anchor
    ? `<button type="button" class="anc" data-anchor="${b.anchor}" aria-label="複製這一段的連結" title="複製這一段的連結"></button>` : '';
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
      case 'ptext': return `<p class="d-ptext l${b.level || 1}"${d}>${inner}</p>`;
      case 'verses': return `<div class="d-verses l${b.level || 0}"${d}>${inner}</div>`;
      case 'p': {
        const lab = b.label ? escapeHtml(conv(b.label)) + pointLabelGap(b.label) : '';
        return `<p class="d-p"${d}>${lab}${inner}</p>`;
      }
      default: return `<p class="d-text"${d}>${inner}</p>`;
    }
  }).join('\n');
}
