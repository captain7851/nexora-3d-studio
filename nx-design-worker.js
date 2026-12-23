// NEXORA 3D STUDIO v17j: the locked room where design scripts run.
// A design script can come from an AI brain, a project file someone sent you, or a saved project.
// It runs here, in a background helper that has its own copy of the 3D engine and nothing else:
// no page, no keys, no storage, no network. Only plain mesh numbers go back to the page, and the
// page stops this helper if a script takes too long.
import Module from './manifold.js';
import wasmB64 from './manifold-wasm.js';
import * as core from './core.js';
import { parse as acornParse } from './vendor/acorn/acorn.js';
core.setScriptParser(acornParse); // v17j.2: real JavaScript parser for the import check

const G = typeof self !== 'undefined' ? self : globalThis;
const post = typeof G.postMessage === 'function' ? G.postMessage.bind(G) : null;
let wasm = null, T = null, booted = null, locked = false;
const TEXT_MISS = 'NX_NEED_TEXT';

async function boot() {
  if (booted) return booted;
  booted = (async () => {
    const bin = Uint8Array.from(atob(wasmB64), c => c.charCodeAt(0));
    wasm = await Module({ wasmBinary: bin.buffer });
    wasm.setup(); T = core.installTracker(wasm);
  })();
  return booted;
}

// Everything a script could use to reach the outside world or the page is taken away once the engine is up.
export const BLOCKED = ['fetch', 'XMLHttpRequest', 'WebSocket', 'WebSocketStream', 'EventSource', 'WebTransport', 'importScripts', 'indexedDB',
  'caches', 'cookieStore', 'BroadcastChannel', 'MessageChannel', 'Worker', 'SharedWorker', 'navigator', 'Request', 'Response', 'Headers',
  'FileReader', 'FileReaderSync', 'Notification', 'postMessage', 'addEventListener', 'removeEventListener', 'dispatchEvent',
  'setTimeout', 'setInterval', 'requestAnimationFrame', 'close', 'open', 'opener', 'parent', 'top', 'document', 'localStorage', 'sessionStorage',
  'eval', 'Function'];
export function lockdown(g = G) {
  const left = [];
  for (const n of BLOCKED) {
    // shadow it on the global and remove it from every prototype the global inherits from
    let o = g;
    while (o && o !== Object.prototype) {
      try { if (Object.prototype.hasOwnProperty.call(o, n)) { if (!delete o[n]) Object.defineProperty(o, n, { value: undefined, writable: false, configurable: false }); } } catch (e) { }
      o = Object.getPrototypeOf(o);
    }
    try { Object.defineProperty(g, n, { value: undefined, writable: false, configurable: false, enumerable: false }); } catch (e) { }
    let still = false; try { still = g[n] !== undefined && g[n] !== null; } catch (e) { still = false; }
    if (still) left.push(n);
  }
  // v17j (audit fix): no script may build new code from text. Every function type loses its constructor,
  // so (function(){}).constructor, async and generator tricks give nothing back. core.js keeps its own handle.
  for (const f of [function () { }, async function () { }, function* () { }, async function* () { }]) {
    const proto = Object.getPrototypeOf(f);
    try { Object.defineProperty(proto, 'constructor', { value: undefined, writable: false, configurable: false }); } catch (e) { left.push('constructor'); }
  }
  locked = true;
  return left;
}

// letters need the page's fonts: the page draws them once, sends their outlines, and the script is run again
function textLib(texts, missing) {
  return (L, str, size, opts = {}) => {
    const k = core.textKey(str, size, opts);
    const polys = texts && texts[k];
    if (polys) return L.CS.ofPolygons(polys, 'NonZero');
    if (missing.length < 40 && !missing.some(m => m.k === k)) missing.push({ k, str: String(str).slice(0, 80), size: +size, font: opts.font ? String(opts.font).slice(0, 40) : '', weight: +opts.weight || 0 });
    throw new Error(TEXT_MISS);
  };
}

export async function handle(d) {
  if (!d || typeof d !== 'object') return { type: 'error', message: 'Empty job.' };
  if (d.type === 'ping') { await boot(); return { type: 'pong', id: d.id, locked }; }
  if (d.type !== 'run') return { type: 'error', id: d.id, message: 'Unknown job.' };
  await boot();
  if (typeof d.code !== 'string' || d.code.length > 400000) return { type: 'error', id: d.id, message: 'The design script is missing or too long.' };
  const P = d.P && typeof d.P === 'object' ? d.P : {};
  const missing = [];
  const lib = core.makeLib(wasm, { text: textLib(d.texts || {}, missing) });
  T.start();
  try {
    const r = core.runCodeAll(d.code, P, lib);
    const whole = core.meshArrays(r.whole);
    const parts = r.parts && r.parts.length ? r.parts.map(p => ({ name: p.name, color: p.color, mesh: core.meshArrays(p.solid) })) : null;
    const meta = r.parts ? r.parts.map(p => ({ name: p.name, color: p.color })) : null;
    return { type: 'done', id: d.id, whole, parts, meta };
  } catch (e) {
    const m = e instanceof Error ? e.message : typeof e === 'number' && wasm?.getExceptionMessage ? (() => { try { return wasm.getExceptionMessage(e).join(' '); } catch { return String(e); } })() : String(e?.message || e);
    if (missing.length && (m === TEXT_MISS || m.includes(TEXT_MISS))) return { type: 'text', id: d.id, missing };
    return { type: 'error', id: d.id, message: String(m).slice(0, 600), trap: /memory access out of bounds|table index is out of bounds|unreachable|Aborted\(|out of memory/i.test(m) };
  } finally { try { T.free(); } catch (e) { } }
}

if (post && typeof WorkerGlobalScope !== 'undefined') {
  const onMsg = async e => {
    const r = await handle(e.data || {});
    const tr = [];
    if (r.whole) tr.push(r.whole.pos.buffer, r.whole.idx.buffer);
    if (r.parts) for (const p of r.parts) tr.push(p.mesh.pos.buffer, p.mesh.idx.buffer);
    post(r, tr);
  };
  // the handler is set, then fixed in place before the room is locked, so a script cannot swap it or send fake answers
  G.onmessage = onMsg;
  for (let o = G; o && o !== Object.prototype; o = Object.getPrototypeOf(o)) for (const n of ['onmessage', 'onmessageerror', 'onerror']) {
    try { if (o === G || Object.prototype.hasOwnProperty.call(o, n)) Object.defineProperty(o, n, { value: o === G && n === 'onmessage' ? onMsg : null, writable: false, configurable: false }); } catch (e) { }
  }
  boot().then(() => { const left = lockdown(G); post({ type: 'ready', left }); }, e => post({ type: 'ready', error: String(e?.message || e) }));
}
