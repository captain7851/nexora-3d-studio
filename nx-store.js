// NEXORA project storage.
// Projects and the autosave live in the browser's database (IndexedDB), which holds hundreds of MB,
// instead of localStorage, which stops at about 5 MB. Where the database is not available
// (some private windows, old browsers) everything falls back to localStorage, as before.

const DB_NAME = 'nexora', DB_VER = 1;
const LS_PROJECTS = 'nexora.projects.v1', LS_AUTO = 'nexora.autosave.v1';

function lsGet(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }
function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } }
function lsDel(k) { try { localStorage.removeItem(k); } catch { } }

function req(r) { return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }

export function makeStore(idb = globalThis.indexedDB) {
  let db = null, mode = 'local';
  const cache = new Map(); // id -> { name, modified, parts, data }
  const tx = (name, rw) => db.transaction(name, rw ? 'readwrite' : 'readonly').objectStore(name);
  const S = {
    get mode() { return mode; },
    async init() {
      if (idb) {
        try {
          db = await new Promise((res, rej) => {
            const r = idb.open(DB_NAME, DB_VER);
            r.onupgradeneeded = () => { const d = r.result; if (!d.objectStoreNames.contains('projects')) d.createObjectStore('projects'); if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv'); };
            r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); r.onblocked = () => rej(new Error('blocked'));
          });
          mode = 'db';
        } catch (e) { db = null; mode = 'local'; }
      }
      cache.clear();
      if (mode === 'db') {
        const keys = await req(tx('projects').getAllKeys()), vals = await req(tx('projects').getAll());
        keys.forEach((k, i) => cache.set(String(k), vals[i]));
        // move projects saved by older versions out of localStorage, then free that space
        const old = lsGet(LS_PROJECTS);
        if (old && typeof old === 'object') {
          let moved = 0;
          for (const [id, p] of Object.entries(old)) if (!cache.has(id)) { await req(tx('projects', true).put(p, id)); cache.set(id, p); moved++; }
          lsDel(LS_PROJECTS); S.migrated = moved;
        }
        const oldAuto = lsGet(LS_AUTO);
        if (oldAuto) { if (!(await req(tx('kv').get('autosave')))) await req(tx('kv', true).put(oldAuto, 'autosave')); lsDel(LS_AUTO); }
      } else {
        const old = lsGet(LS_PROJECTS) || {};
        for (const [id, p] of Object.entries(old)) cache.set(id, p);
      }
      return S;
    },
    all() { return Object.fromEntries(cache); },
    get(id) { return cache.get(id); },
    // resolves true when stored; false when the browser refused (full disk, quota)
    async put(id, rec) {
      if (mode === 'db') { try { await req(tx('projects', true).put(rec, id)); cache.set(id, rec); return true; } catch { return false; } }
      const all = S.all(); all[id] = rec;
      if (!lsSet(LS_PROJECTS, all)) return false;
      cache.set(id, rec); return true;
    },
    async remove(id) {
      cache.delete(id);
      if (mode === 'db') { try { await req(tx('projects', true).delete(id)); } catch { } return; }
      lsSet(LS_PROJECTS, S.all());
    },
    async getAuto() { if (mode === 'db') { try { return await req(tx('kv').get('autosave')); } catch { return null; } } return lsGet(LS_AUTO); },
    async setAuto(v) { if (mode === 'db') { try { await req(tx('kv', true).put(v, 'autosave')); return true; } catch { return false; } } return lsSet(LS_AUTO, v); },
    async delAuto() { if (mode === 'db') { try { await req(tx('kv', true).delete('autosave')); } catch { } } lsDel(LS_AUTO); },
    // P1: ask the browser not to clear NEXORA's saved projects when the disk gets full (asked only after a save,
    // never on page load, because some browsers show a question for it)
    async persisted() { try { return navigator.storage?.persisted ? await navigator.storage.persisted() : null; } catch { return null; } },
    async persist() { try { if (!navigator.storage?.persist) return null; if (await navigator.storage.persisted()) return true; return await navigator.storage.persist(); } catch { return null; } },
    async usage() { try { const e = await navigator.storage?.estimate?.(); return e ? { used: e.usage || 0, quota: e.quota || 0 } : null; } catch { return null; } },
  };
  return S;
}
