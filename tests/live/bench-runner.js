// NEXORA live AI benchmark, run in a real browser on the buyer's own free Hugging Face quota (no server, $0).
// For each of the 12 benchmark pictures it sends (1) the picture as it is and (2) the picture after NEXORA's own
// check and preparation (crop with a 12 % margin, centre on a 1024 square) to Stable Fast 3D with the same seed, then
// measures every returned model in the page: triangles, separate pieces, open edges, proportions against the known
// true size, and NEXORA's missing-feature outline check. Results stay in window.__nxBench (small JSON only); a grid of
// rendered models is drawn on the page for a screenshot. Stops at the first quota refusal and says so.
import * as GEN from '../../nx-gen.js';
import * as I from '../../nx-image.js';
import * as PREP from '../../nx-prep.js';
import { compareOutline } from '../../nx-silhouette.js';
import { inspectGLB } from '../../ai/assets/glb-inspect.js';
const BASE = new URL('../../', import.meta.url).href;
const S = (window.__nxBench = window.__nxBench || { log: [], results: [], done: false, stopped: null, started: null });
const say = m => { S.log.push(new Date().toISOString().slice(11, 19) + ' ' + m); if (S.log.length > 200) S.log.shift(); };

async function imageData(url) {
  const b = await (await fetch(url)).blob(); const bmp = await createImageBitmap(b);
  const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height; const g = c.getContext('2d'); g.drawImage(bmp, 0, 0);
  return { w: c.width, h: c.height, data: g.getImageData(0, 0, c.width, c.height).data };
}
function pngBlob(img) {
  const c = document.createElement('canvas'); c.width = img.w; c.height = img.h; c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(img.data), img.w, img.h), 0, 0);
  return new Promise(ok => c.toBlob(ok, 'image/png'));
}
// minimal GLB mesh reader: every primitive's POSITION and indices, with node transforms (matrix or TRS)
function readGLB(buf) {
  const dv = new DataView(buf); const jl = dv.getUint32(12, true); const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jl)));
  const binOff = 20 + jl + 8; const acc = i => { const a = json.accessors[i], bv = json.bufferViews[a.bufferView]; const off = binOff + (bv.byteOffset || 0) + (a.byteOffset || 0); const n = a.count * { SCALAR: 1, VEC3: 3, VEC4: 4, VEC2: 2 }[a.type];
    const T = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array, 5121: Uint8Array }[a.componentType]; const stride = bv.byteStride; if (stride && stride !== n / a.count * T.BYTES_PER_ELEMENT) { const comp = n / a.count, out = new T(n); for (let k = 0; k < a.count; k++) for (let j = 0; j < comp; j++) out[k * comp + j] = new T(buf, off + k * stride + j * T.BYTES_PER_ELEMENT, 1)[0]; return out; } return new T(buf.slice(off, off + n * T.BYTES_PER_ELEMENT)); };
  const mul = (a, b) => { const o = new Array(16).fill(0); for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
  const trs = n => { if (n.matrix) return n.matrix; const [x, y, z, w] = n.rotation || [0, 0, 0, 1], [sx, sy, sz] = n.scale || [1, 1, 1], [tx, ty, tz] = n.translation || [0, 0, 0];
    return [(1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0, 2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0, 2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0, tx, ty, tz, 1]; };
  const pos = [], idx = []; const I4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const visit = (ni, M) => { const n = json.nodes[ni]; const W = mul(M, trs(n));
    if (n.mesh != null) for (const p of json.meshes[n.mesh].primitives) { if (p.attributes.POSITION == null) continue; const P = acc(p.attributes.POSITION); const o = pos.length / 3;
      for (let i = 0; i < P.length; i += 3) { const [x, y, z] = [P[i], P[i + 1], P[i + 2]]; pos.push(W[0] * x + W[4] * y + W[8] * z + W[12], W[1] * x + W[5] * y + W[9] * z + W[13], W[2] * x + W[6] * y + W[10] * z + W[14]); }
      const ix = p.indices != null ? acc(p.indices) : Array.from({ length: P.length / 3 }, (_, i) => i); for (const v of ix) idx.push(v + o); }
    for (const c of n.children || []) visit(c, W); };
  for (const r of (json.scenes?.[json.scene || 0]?.nodes || json.nodes.map((_, i) => i))) visit(r, I4);
  return { pos: Float32Array.from(pos), idx: Uint32Array.from(idx) };
}
// welded-mesh checks: separate pieces, open and non-manifold edges
function meshStats(m) {
  const nv = m.pos.length / 3; let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < nv; i++) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], m.pos[i * 3 + k]); hi[k] = Math.max(hi[k], m.pos[i * 3 + k]); }
  const q = Math.max(...hi.map((h, k) => h - lo[k])) * 1e-5 || 1e-9; const key = new Map(), id = new Uint32Array(nv);
  for (let i = 0; i < nv; i++) { const s = Math.round(m.pos[i * 3] / q) + ',' + Math.round(m.pos[i * 3 + 1] / q) + ',' + Math.round(m.pos[i * 3 + 2] / q); let j = key.get(s); if (j == null) { j = key.size; key.set(s, j); } id[i] = j; }
  const par = new Int32Array(key.size).map((_, i) => i); const f = x => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
  const edges = new Map();
  for (let t = 0; t < m.idx.length; t += 3) { const a = id[m.idx[t]], b = id[m.idx[t + 1]], c = id[m.idx[t + 2]]; par[f(b)] = f(a); par[f(c)] = f(a);
    for (const [u, v] of [[a, b], [b, c], [c, a]]) { if (u === v) continue; const k = u < v ? u + '_' + v : v + '_' + u; edges.set(k, (edges.get(k) || 0) + 1); } }
  let open = 0, nonMan = 0; for (const n of edges.values()) { if (n === 1) open++; else if (n > 2) nonMan++; }
  const roots = new Set(); for (let t = 0; t < m.idx.length; t++) roots.add(f(id[m.idx[t]]));
  return { tris: m.idx.length / 3, pieces: roots.size, openEdges: open, nonManifoldEdges: nonMan, size: hi.map((h, k) => h - lo[k]) };
}
// proportions: the three sizes sorted and divided by the largest, against the true object (orientation-free)
function proportionErr(size, trueSize) {
  const a = [...size].sort((x, y) => y - x), b = [...trueSize].sort((x, y) => y - x);
  const ra = [a[1] / a[0], a[2] / a[0]], rb = [b[1] / b[0], b[2] / b[0]];
  return +(((Math.abs(ra[0] - rb[0]) / rb[0]) + (Math.abs(ra[1] - rb[1]) / rb[1])) / 2 * 100).toFixed(1);
}
async function measure(url, picMask, pw, ph, trueSize) {
  const buf = await (await fetch(url)).arrayBuffer(); const ins = inspectGLB(new Uint8Array(buf)); const m = readGLB(buf); const st = meshStats(m);
  const zUp = new Float32Array(m.pos.length); for (let i = 0; i < m.pos.length; i += 3) { zUp[i] = m.pos[i]; zUp[i + 1] = -m.pos[i + 2]; zUp[i + 2] = m.pos[i + 1]; }
  const oc = compareOutline(picMask, pw, ph, zUp, m.idx);
  return { kb: Math.round(buf.byteLength / 1024), textures: ins.textures ?? null, ...st, size: st.size.map(v => +v.toFixed(3)), proportionErrPct: proportionErr(st.size, trueSize), outlineOverlap: oc.overlap, missingPct: oc.missingPct, missingWhere: oc.missingWhere, missingWarn: oc.warn };
}
export async function start({ engine = 'sf3d', only = null, variants = ['original', 'prepared'], seed = 0 } = {}) {
  if (S.started && !S.done) return 'already running';
  Object.assign(S, { log: [], results: [], done: false, stopped: null, started: new Date().toISOString(), engine });
  const index = await (await fetch(BASE + 'tests/ai-creative-benchmark/images/index.json')).json();
  const list = index.images.filter(x => !only || only.includes(x.file));
  for (const it of list) {
    if (S.stopped) break;
    const img = await imageData(BASE + 'tests/ai-creative-benchmark/images/' + it.file); const an = I.analyseImage(img); const chk = PREP.checkPicture(img, an); const prep = PREP.preparePicture(img, an);
    const row = { file: it.file, description: it.description, trueSize: it.trueSize, pictureWarnings: chk.warnings?.map(w => w.id || w.kind || String(w).slice(0, 30)) ?? [], prepDone: prep.done, runs: {} };
    S.results.push(row);
    for (const v of variants) {
      if (S.stopped) break;
      const pic = v === 'prepared' ? prep.img : img; const t0 = performance.now(); say(`${it.file} ${v}: sending to ${engine}`);
      try {
        const r = await GEN.imageTo3D({ blob: await pngBlob(pic) }, { kind: 'hf', fetch: (...a) => fetch(...a) }, { engine, seed, onStatus: s => say(`${it.file} ${v}: ${String(s).slice(0, 80)}`) });
        const sec = +((performance.now() - t0) / 1000).toFixed(1); const mt = await measure(r.url, an.mask, img.w, img.h, it.trueSize);
        row.runs[v] = { ok: true, seconds: sec, url: r.url, ...mt }; say(`${it.file} ${v}: OK in ${sec}s, ${mt.tris} tris, ${mt.pieces} pieces, proportions off ${mt.proportionErrPct}%, outline ${mt.outlineOverlap}%`);
      } catch (e) {
        const msg = String(e?.message || e).slice(0, 220); row.runs[v] = { ok: false, error: msg, seconds: +((performance.now() - t0) / 1000).toFixed(1) }; say(`${it.file} ${v}: FAILED ${msg}`);
        if (/quota/i.test(msg)) { S.stopped = 'quota: ' + msg; say('stopping: the free quota is used up'); }
      }
    }
  }
  S.done = true; say('done'); return 'finished';
}
// a grid for the screenshot: picture | model from the picture as it is | model from the prepared picture
export async function grid() {
  const load = src => new Promise((ok, bad) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = bad; document.head.appendChild(s); });
  if (!window.THREE) { await load(BASE + 'vendor/three.min.js'); await load(BASE + 'vendor/GLTFLoader.js'); await load(BASE + 'vendor/RoomEnvironment.js'); }
  const T = window.THREE; const R = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); R.setSize(220, 220); R.outputEncoding = T.sRGBEncoding;
  const pm = new T.PMREMGenerator(R); const env = pm.fromScene(new T.RoomEnvironment(), 0.04).texture;
  const shot = async url => { const g = await new Promise((ok, bad) => new T.GLTFLoader().load(url, ok, null, bad)); const sc = new T.Scene(); sc.background = new T.Color('#eef1f6'); sc.environment = env; sc.add(g.scene);
    const b = new T.Box3().setFromObject(g.scene), c = b.getCenter(new T.Vector3()), r = b.getSize(new T.Vector3()).length() / 2; const cam = new T.PerspectiveCamera(32, 1, r / 50, r * 50); cam.position.copy(c).add(new T.Vector3(r * 1.6, r * 1.1, r * 2.2)); cam.lookAt(c);
    R.render(sc, cam); return R.domElement.toDataURL('image/jpeg', 0.85); };
  document.body.innerHTML = ''; document.body.style.cssText = 'margin:0;font:12px system-ui;background:#fff;color:#111';
  const head = document.createElement('div'); head.style.cssText = 'padding:6px 10px;font-weight:700'; head.textContent = `NEXORA live benchmark — ${S.engine}, seed 0, started ${S.started} — picture | as it is | after NEXORA preparation`; document.body.appendChild(head);
  const wrap = document.createElement('div'); wrap.style.cssText = 'display:grid;grid-template-columns:repeat(3,230px) 1fr;gap:4px;padding:4px 10px'; document.body.appendChild(wrap);
  for (const row of S.results) {
    const cell = h => { const d = document.createElement('div'); d.innerHTML = h; wrap.appendChild(d); return d; };
    cell(`<img src="${BASE}tests/ai-creative-benchmark/images/${row.file}" style="width:220px;height:220px;object-fit:contain;background:#eee"><div>${row.file}</div>`);
    for (const v of ['original', 'prepared']) { const r = row.runs[v]; let im = ''; if (r?.ok) { try { im = `<img src="${await shot(r.url)}" style="width:220px;height:220px">`; } catch { im = 'render failed'; } } cell(`${im || '<div style="width:220px;height:220px;background:#fdd">' + (r ? 'failed' : 'not run') + '</div>'}<div>${r?.ok ? `${r.tris} tris · ${r.pieces} pcs · prop ${r.proportionErrPct}% · ${r.missingWarn ? '⚠ missing ' + r.missingPct + '% ' + r.missingWhere : 'outline ' + r.outlineOverlap + '%'}` : (r?.error || '').slice(0, 60)}</div>`); }
    cell(`<div style="padding-top:8px">${row.description}<br>true size ${row.trueSize.join(' × ')}<br>${row.prepDone.join('; ')}</div>`);
  }
  return S.results.length;
}
export const summary = () => ({ engine: S.engine, started: S.started, done: S.done, stopped: S.stopped, log: S.log.slice(-8), results: S.results.map(r => ({ file: r.file, warnings: r.pictureWarnings, runs: Object.fromEntries(Object.entries(r.runs).map(([k, v]) => [k, v.ok ? { s: v.seconds, tris: v.tris, pcs: v.pieces, open: v.openEdges, nm: v.nonManifoldEdges, prop: v.proportionErrPct, out: v.outlineOverlap, miss: v.missingPct, where: v.missingWarn ? v.missingWhere : null, tex: v.textures } : { err: v.error }])) })) });
