// 原始檔案存在這台裝置（IndexedDB）：之後規則更新了，可以「用最新規則重新整理」，不必再找原檔
const DB = 'mr-sources', ST = 'src', MAX = 60_000_000;   // 太大的檔案（超過 60MB）不存
let dbp = null;
const db = () => dbp || (dbp = new Promise((res, rej) => {
  const r = indexedDB.open(DB, 1);
  r.onupgradeneeded = () => r.result.createObjectStore(ST);
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
}));
const run = async (mode, fn) => { const d = await db(); return new Promise((res, rej) => { const t = d.transaction(ST, mode); const q = fn(t.objectStore(ST)); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); }); };

/** src＝{ kind:'files', files:[File…] } | { kind:'url', url } | { kind:'text', text } */
export async function saveSource(id, src) {
  try {
    if (!id || !src) return false;
    let v = src;
    if (src.kind === 'files') {
      const size = src.files.reduce((n, f) => n + (f.size || 0), 0);
      if (size > MAX) return false;
      v = { kind: 'files', files: src.files.map(f => ({ name: f.name, type: f.type, lastModified: f.lastModified, blob: f })) };
    }
    await run('readwrite', s => s.put({ ...v, saved: Date.now() }, id));
    return true;
  } catch (e) { console.warn('原始檔案存不下來', e); return false; }
}
export async function getSource(id) {
  try {
    const v = await run('readonly', s => s.get(id));
    if (v && v.kind === 'files') return { ...v, files: v.files.map(f => new File([f.blob], f.name, { type: f.type, lastModified: f.lastModified })) };
    return v || null;
  } catch { return null; }
}
export async function dropSource(id) { try { await run('readwrite', s => s.delete(id)); } catch {} }
