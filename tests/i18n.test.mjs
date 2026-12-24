// 介面語言測試：系統語言判斷、記住的選擇優先、每一句介面文字都有英文、用字規則
// 執行：node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { detectLang, pickLang, EN, t, setLang, kindLabel } from '../js/i18n.js';

const ROOT = new URL('../', import.meta.url);
const read = p => readFileSync(new URL(p, ROOT), 'utf8');
const CJK = /[㐀-鿿]/;

test('系統首選語言：zh 開頭顯示繁中，其他顯示英文', () => {
  for (const l of ['zh', 'zh-TW', 'zh-HK', 'zh-CN', 'zh-Hant-TW', 'ZH-tw']) assert.equal(detectLang({ languages: [l] }), 'zh', l);
  for (const l of ['en-US', 'en', 'ja-JP', 'fr', 'ko-KR', '']) assert.equal(detectLang({ languages: [l] }), 'en', l || '(empty)');
  // 只看第一個首選語言
  assert.equal(detectLang({ languages: ['en-US', 'zh-TW'] }), 'en');
  assert.equal(detectLang({ languages: ['zh-TW', 'en-US'] }), 'zh');
  // 沒有 languages 時用 language
  assert.equal(detectLang({ language: 'zh-HK' }), 'zh');
  assert.equal(detectLang({ languages: [], language: 'de-DE' }), 'en');
  assert.equal(detectLang(undefined), 'en');
});

test('手動選過的語言優先於系統語言', () => {
  assert.equal(pickLang('en', { languages: ['zh-TW'] }), 'en');
  assert.equal(pickLang('zh', { languages: ['en-US'] }), 'zh');
  assert.equal(pickLang(null, { languages: ['zh-CN'] }), 'zh');
  assert.equal(pickLang('xx', { languages: ['en-GB'] }), 'en');
});

test('t()：英文找得到就翻譯、可帶變數；中文模式照原文', () => {
  setLang('en');
  assert.equal(t('我的書架'), 'My Shelf');
  assert.equal(t('找到 {n} 處', { n: 3 }), '3 found');
  assert.equal(kindLabel('PDF（2 頁 OCR）'), 'PDF (2 pages OCR)');
  assert.equal(kindLabel('分享連結'), 'Shared link');
  setLang('zh');
  assert.equal(t('我的書架'), '我的書架');
  assert.equal(t('找到 {n} 處', { n: 3 }), '找到 3 處');
  assert.equal(kindLabel('分享連結'), '分享連結');
});

// 從原始碼找出所有 t('…')／tr('…')／i18nT('…') 的中文字串
function calledKeys() {
  const keys = new Map();
  const files = readdirSync(new URL('js/', ROOT)).filter(f => f.endsWith('.js') && f !== 'i18n.js');
  const re = /\b(?:t|tr|i18nT)\(\s*'((?:[^'\\\n]|\\.)*)'/g;
  for (const f of files) {
    const src = read('js/' + f);
    for (const m of src.matchAll(re)) {
      const key = m[1].replace(/\\n/g, '\n').replace(/\\'/g, "'");
      if (CJK.test(key)) keys.set(key, f);
    }
    // 三元運算：t(cond ? '甲' : '乙')、t({ a: '甲' }[x])
    for (const m of src.matchAll(/\b(?:t|tr)\(([^()]*?\?[^()]*?:[^()]*?|\{[^{}]*\}\[[^\]]*\])\)/g)) {
      for (const s of m[1].matchAll(/'((?:[^'\\\n]|\\.)*)'/g)) {
        const key = s[1].replace(/\\n/g, '\n');
        if (CJK.test(key)) keys.set(key, f);
      }
    }
  }
  return keys;
}

test('程式裏每一句介面文字都有英文翻譯', () => {
  const keys = calledKeys();
  assert.ok(keys.size > 150, `應該找到很多介面字串，實際 ${keys.size}`);
  const missing = [...keys].filter(([k]) => !(k in EN)).map(([k, f]) => `${f}: ${k}`);
  assert.deepEqual(missing, []);
  for (const k of ['data-i18n="主恢復信息文字閱讀"', 'data-i18n="網頁總覽"', 'data-i18n="載入中…"']) assert.ok(read('index.html').includes(k), k);
});

test('英文不夾中文（例外：說明中文用字的範例與綱目編號）', () => {
  const allowed = new Set(['職事用字（着、裏、甚麼…）', '大點　壹', '中點　一']);
  const bad = Object.entries(EN).filter(([k, v]) => CJK.test(v) && !allowed.has(k));
  assert.deepEqual(bad, []);
});

test('繁中用字：介面文字不新增 裡、什麼、為什麼', () => {
  const zh = Object.keys(EN).join('\n') + read('index.html');
  for (const w of ['裡', '什麼', '為什麼', '为什么']) assert.ok(!zh.includes(w), w);
});

test('頁首有「中 / EN」語言切換按鈕，service worker 會快取 i18n.js', () => {
  const html = read('index.html');
  assert.match(html, /<button[^>]*data-lang-toggle[^>]*aria-label="切換語言 \/ Switch language"[^>]*>中 \/ EN<\/button>/);
  assert.ok(read('sw.js').includes("'js/i18n.js'"));
});
