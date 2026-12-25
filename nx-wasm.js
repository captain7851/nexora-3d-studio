// The 3D engine's WebAssembly, loaded as a real binary file (manifold.wasm: 205 KB compressed instead of 273 KB as
// base64 text, and no slow text decoding on phones). If a host does not serve .wasm files, or the file is damaged,
// the old base64 copy (manifold-wasm.js) is loaded instead, so the engine always starts.
export const WASM_SHA256 = 'b172438703ef72dea983481a9a0328d43a9f09e224f6ab093e7bbc99f4372314';
let once = null;
async function hex(b) { const h = await crypto.subtle.digest('SHA-256', b); return [...new Uint8Array(h)].map(x => x.toString(16).padStart(2, '0')).join(''); }
// every caller gets its own copy, because the engine may take over (detach) the buffer it is given
export async function wasmBytes() { return (await load()).slice(); }
function load() {
  return once || (once = (async () => {
    try {
      const r = await fetch(new URL('./manifold.wasm', import.meta.url));
      if (r.ok) { const b = new Uint8Array(await r.arrayBuffer()); if (!globalThis.crypto?.subtle || await hex(b) === WASM_SHA256) { load.from = 'binary'; return b; } }
    } catch { }
    const { default: b64 } = await import('./manifold-wasm.js');
    load.from = 'base64'; return Uint8Array.from(atob(b64), c => c.charCodeAt(0));
  })().catch(e => { once = null; throw e; }));
}
export const wasmSource = () => load.from || null;
// Performance: the engine file is downloaded and compiled while the page draws its panels, not after.
// The compiled module is shared; each engine start makes a fresh instance from it.
let compiled = null;
export function wasmModule() {
  return compiled || (compiled = load().then(b => WebAssembly.compile(b)).catch(e => { compiled = null; throw e; }));
}
