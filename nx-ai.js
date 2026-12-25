// NEXORA version 7: AI models that run inside the page (ONNX Runtime Web, WebAssembly).
// Nothing here talks to another website: the runtime and the model files are this app's own files,
// fetched from the same place as the page and then kept by the browser.
//   U-2-Net small (u2netp), Apache-2.0: separates the subject from the background.
//   Depth Anything V2 Small, Apache-2.0 (8-bit weights made by NEXORA): how near each pixel is.
import { toTensor, resizeField, unitRange } from './nx-image.js';

// Each model is stored as base64 text in a few .js files (the page host serves only web file types).
// They are read as text, never run, joined, decoded and checked against the SHA-256 below.
export const MODELS = {
  cutout: { file: 'models/u2netp.onnx', parts: 1, size: 4574861, sha256: '309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8', n: 320, name: 'U-2-Net small (Apache-2.0)' },
  depth: { file: 'models/depth-anything-v2-small-q8.onnx', parts: 5, size: 26952051, sha256: '0b3cd9be197f7fe4d96055a2a2f22ce05a9c8f2dcd703061e2117a8a061bf1e2', n: 518, name: 'Depth Anything V2 Small (Apache-2.0)' },
  // version 13: MoveNet Lightning (Google, Apache-2.0) finds 17 body points for motion from a video; it runs on TensorFlow.js
  pose: { file: 'models/movenet-lightning.bin', parts: 1, size: 4650216, sha256: 'bf97bc10d9c8a11200b0190ed64ce039b6252f1aff7cb552aca99b3d191c2f34', n: 192, name: 'MoveNet Lightning (Apache-2.0)' },
  posegraph: { file: 'models/movenet-lightning.json', parts: 1, size: 161813, sha256: 'df8cbde44d00f533ccc4916a7c6ebc17316532fb3fadad114ec667fef22872e9', name: 'MoveNet Lightning layout' },
};
export const partURL = (key, i) => `models/${key}.${i}.js`;
// When the site was uploaded without the big models/ folder (the small "web" zip), the same model files are
// fetched from these public copies instead. Each is checked against the SHA-256 above, so only the exact file is used.
export const MODEL_ALT = {
  cutout: ['https://huggingface.co/tomjackson2023/rembg/resolve/main/u2netp.onnx', 'https://huggingface.co/BritishWerewolf/U-2-Netp/resolve/main/onnx/model.onnx'],
  depth: ['https://huggingface.co/onnx-community/depth-anything-v2-small/resolve/main/onnx/model_quantized.onnx', 'https://huggingface.co/onnx-community/depth-anything-v2-small/resolve/main/onnx/model_int8.onnx', 'https://huggingface.co/onnx-community/depth-anything-v2-small/resolve/main/onnx/model_uint8.onnx'],
  pose: ['https://cdn.jsdelivr.net/gh/vladmandic/human-models@main/models/movenet-lightning.bin', 'https://cdn.jsdelivr.net/npm/@vladmandic/human-models/models/movenet-lightning.bin'],
  posegraph: ['https://cdn.jsdelivr.net/gh/vladmandic/human-models@main/models/movenet-lightning.json', 'https://cdn.jsdelivr.net/npm/@vladmandic/human-models/models/movenet-lightning.json'],
};
export const RUNTIME_ALT = {
  ort: 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/',
  tf: 'https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.22.0/dist/tf.min.js',
};
// Security: a copy from the internet runs only if its bytes match the fingerprint of the exact published file
// (Subresource Integrity). NEXORA's own copies in vendor/ are the same files and are tried first.
export const SRI = {
  'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/ort.wasm.min.js': 'sha384-tNxIwEqSlcdvKtUte98AsccPbDKM958LBXB/+3BLS42TTihXHKTWgdqPqXI/lot8',
  'https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.22.0/dist/tf.min.js': 'sha384-vE8hbVJ4lezako5rlvE7bY0BVzWlFhZncPlckrqNwcUQpVtgbENTgZ8TBbnPjZre',
  'https://cdn.jsdelivr.net/npm/occt-import-js@0.0.23/dist/occt-import-js.js': 'sha384-Z8pO9JEhFZF+mvDKxMuLvPT85VP7nly8CqYjBatl0bMeW9OsaKCes4gEUPL4nihc',
};
// loads the first script of the list that works; an outside script without a known fingerprint is never loaded
export function loadScript(list, msg) {
  return list.reduce((p, src) => p.catch(() => new Promise((ok, bad) => {
    const outside = /^https?:/i.test(src) && new URL(src).origin !== location.origin;
    if (outside && !SRI[src]) { bad(); return; }
    const s = document.createElement('script'); s.src = src;
    if (outside) { s.integrity = SRI[src]; s.crossOrigin = 'anonymous'; }
    s.onload = () => ok(src); s.onerror = () => { s.remove(); bad(); }; document.head.appendChild(s);
  })), Promise.reject()).catch(() => { throw new Error(msg || 'A program file did not load.'); });
}
async function sha(buf) { const h = await crypto.subtle.digest('SHA-256', buf); return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join(''); }
// the base64 text between the quotes of NXM("key", i, "....")
export function partData(text) { const m = /NXM\("[a-z]+",\d+,"([A-Za-z0-9+/=]+)"\)/.exec(text); if (!m) throw new Error('An AI model file is damaged. Reload the page and try again.'); return m[1]; }
export function fromBase64(parts, size) {
  const out = new Uint8Array(size); let o = 0;
  for (const b64 of parts) { const bin = atob(b64); for (let i = 0; i < bin.length; i++) out[o + i] = bin.charCodeAt(i); o += bin.length; }
  if (o !== size) throw new Error('An AI model file is incomplete. Reload the page and try again.');
  return out;
}
const state = { ort: null, sessions: {}, loading: {} };

// for tests: hand in onnxruntime and a file reader
export function useRuntime(ort, readFile) { state.ort = ort; state.readFile = readFile; }

async function runtime() {
  if (state.ort) return state.ort;
  let from = 'vendor/ort/';
  if (!window.ort) { const src = await loadScript(['vendor/ort/ort.wasm.min.js', RUNTIME_ALT.ort + 'ort.wasm.min.js'], 'The AI runtime file did not load. Check the internet connection, reload the page and try again.'); if (src.startsWith('http')) from = RUNTIME_ALT.ort; }
  const ort = window.ort; ort.env.wasm.wasmPaths = new URL(from, location.href).href;
  ort.env.wasm.numThreads = (self.crossOriginIsolated && navigator.hardwareConcurrency > 1) ? Math.min(4, navigator.hardwareConcurrency) : 1;
  state.ort = ort; return ort;
}

// reads a model with progress; the browser keeps it (Cache Storage), so the second time is quick
export async function bytes(key, m, onProgress) {
  if (state.readFile) return state.readFile(m.file, key);
  let cache = null; try { cache = await caches.open('nexora-models-v1'); const hit = await cache.match(m.file); if (hit) { onProgress?.(1, 'from this browser'); return new Uint8Array(await hit.arrayBuffer()); } } catch { cache = null; }
  const total = Math.ceil(m.size / 3) * 4; let got = 0; const parts = [];
  let first = null; try { first = await fetch(partURL(key, 0)); } catch { }
  if (!first || !first.ok || !/javascript|text\/plain|octet/.test(first.headers?.get?.('content-type') || 'javascript')) {
    // the small "web" upload has no models/ folder: fetch the exact same file from a public copy
    for (const url of MODEL_ALT[key] || []) {
      try {
        const r = await fetch(url); if (!r.ok) continue;
        let buf;
        if (r.body?.getReader) { const rd = r.body.getReader(); const chunks = []; let n = 0; for (;;) { const { done, value } = await rd.read(); if (done) break; chunks.push(value); n += value.length; onProgress?.(Math.min(1, n / m.size), Math.round(n / 1048576) + ' of ' + Math.round(m.size / 1048576) + ' MB'); } buf = new Uint8Array(n); let o = 0; for (const c of chunks) { buf.set(c, o); o += c.length; } }
        else buf = new Uint8Array(await r.arrayBuffer());
        if (buf.length !== m.size || await sha(buf) !== m.sha256) continue;
        try { if (cache) await cache.put(m.file, new Response(buf)); } catch { }
        return buf;
      } catch { }
    }
    throw new Error('This AI model is not on this website and could not be downloaded from its public copy. Upload the full NEXORA zip to your site to use it.');
  }
  for (let i = 0; i < m.parts; i++) {
    const r = i === 0 ? first : await fetch(partURL(key, i)); if (!r.ok) throw new Error('The AI model file did not load (' + r.status + '). Reload the page and try again.');
    let text = '';
    if (r.body?.getReader) { const rd = r.body.getReader(); const dec = new TextDecoder(); for (;;) { const { done, value } = await rd.read(); if (done) break; text += dec.decode(value, { stream: true }); got += value.length; onProgress?.(Math.min(1, got / total), Math.round(got / total * m.size / 1048576) + ' of ' + Math.round(m.size / 1048576) + ' MB'); } text += dec.decode(); }
    else { text = await r.text(); got += text.length; onProgress?.(Math.min(1, got / total), ''); }
    parts.push(partData(text));
  }
  const buf = fromBase64(parts, m.size);
  try { const h = await crypto.subtle.digest('SHA-256', buf); const hx = [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join(''); if (hx !== m.sha256) throw new Error('bad'); } catch (e) { if (e.message === 'bad') throw new Error('The AI model did not arrive intact. Reload the page and try again.'); }
  try { if (cache) await cache.put(m.file, new Response(buf)); } catch { }
  return buf;
}

export async function session(key, onProgress) {
  if (state.sessions[key]) return state.sessions[key];
  if (state.loading[key]) return state.loading[key];
  state.loading[key] = (async () => {
    const ort = await runtime(); const m = MODELS[key];
    const b = await bytes(key, m, onProgress);
    onProgress?.(1, 'starting the model');
    const s = await ort.InferenceSession.create(b, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
    state.sessions[key] = s; return s;
  })();
  try { return await state.loading[key]; } finally { delete state.loading[key]; }
}
export const ready = key => !!state.sessions[key];

// img: {w, h, data: RGBA}. Returns how sure the model is that each pixel belongs to the subject (0..1), at the picture's size.
export async function cutout(img, onProgress) {
  const s = await session('cutout', onProgress); const ort = state.ort; const n = MODELS.cutout.n;
  const x = new ort.Tensor('float32', toTensor(img, n), [1, 3, n, n]);
  const r = await s.run({ [s.inputNames[0]]: x }); const d0 = r[s.outputNames[0]].data;
  return resizeField(unitRange(d0), n, n, img.w, img.h);
}
// Returns relative nearness (bigger = nearer, 0..1) at the picture's size.
export async function depth(img, onProgress) {
  const s = await session('depth', onProgress); const ort = state.ort; const n = MODELS.depth.n;
  const x = new ort.Tensor('float32', toTensor(img, n), [1, 3, n, n]);
  const r = await s.run({ [s.inputNames[0]]: x }); const d = r[s.outputNames[0]].data;
  return resizeField(unitRange(d), n, n, img.w, img.h);
}

// ---------- version 13: body points for motion from a video (TensorFlow.js + MoveNet Lightning) ----------
const tfState = { tf: null, model: null, loading: null };
export function useTF(tf) { tfState.tf = tf; }
async function tfRuntime() {
  if (tfState.tf) return tfState.tf;
  if (!window.tf) await loadScript(['vendor/tfjs/tf.min.js', RUNTIME_ALT.tf], 'The motion AI runtime file did not load. Check the internet connection, reload the page and try again.');
  const tf = window.tf; try { await tf.setBackend('webgl'); } catch { } if (tf.getBackend() !== 'webgl') await tf.setBackend('cpu'); await tf.ready();
  tfState.tf = tf; return tf;
}
export async function poseModel(onProgress) {
  if (tfState.model) return tfState.model;
  if (tfState.loading) return tfState.loading;
  tfState.loading = (async () => {
    const tf = await tfRuntime();
    const g = JSON.parse(new TextDecoder().decode(await bytes('posegraph', MODELS.posegraph)));
    const w = await bytes('pose', MODELS.pose, onProgress);
    onProgress?.(1, 'starting the model');
    const m = await tf.loadGraphModel(tf.io.fromMemory({ modelTopology: g.modelTopology, weightSpecs: g.weightsManifest.flatMap(x => x.weights), weightData: w.buffer.slice(w.byteOffset, w.byteOffset + w.byteLength) }));
    tfState.model = m; return m;
  })();
  try { return await tfState.loading; } finally { tfState.loading = null; }
}
// the picture fitted into a 192 × 192 square (the rest left black), as whole-number RGB
export function letterbox(img, n = 192) {
  const out = new Int32Array(n * n * 3); const k = n / Math.max(img.w, img.h); const w = img.w * k, h = img.h * k; const ox = (n - w) / 2, oy = (n - h) / 2;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const sx = (x + 0.5 - ox) / k - 0.5, sy = (y + 0.5 - oy) / k - 0.5; if (sx < -0.5 || sy < -0.5 || sx > img.w - 0.5 || sy > img.h - 0.5) continue;
    const x0 = Math.max(0, Math.min(img.w - 1, Math.floor(sx))), y0 = Math.max(0, Math.min(img.h - 1, Math.floor(sy))), x1 = Math.min(img.w - 1, x0 + 1), y1 = Math.min(img.h - 1, y0 + 1); const fx = Math.max(0, Math.min(1, sx - x0)), fy = Math.max(0, Math.min(1, sy - y0));
    for (let c = 0; c < 3; c++) { const v = (img.data[(y0 * img.w + x0) * 4 + c] * (1 - fx) + img.data[(y0 * img.w + x1) * 4 + c] * fx) * (1 - fy) + (img.data[(y1 * img.w + x0) * 4 + c] * (1 - fx) + img.data[(y1 * img.w + x1) * 4 + c] * fx) * fy; out[(y * n + x) * 3 + c] = Math.round(v); }
  }
  return out;
}
// img: {w, h, data: RGBA} → 17 points [y, x, score], 0..1 of the square the picture was fitted into
export async function bodyPoints(img, onProgress) {
  const m = await poseModel(onProgress); const tf = tfState.tf;
  const x = tf.tensor(letterbox(img), [1, 192, 192, 3], 'int32'); const y = m.execute(x);
  const a = await y.array(); x.dispose(); y.dispose(); return a[0][0];
}
