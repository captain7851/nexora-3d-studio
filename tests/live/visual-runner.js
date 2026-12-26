// NEXORA AI visual benchmark, run in a real browser on the buyer's own free Hugging Face quota ($0, no server).
// For each benchmark picture it asks Stable Fast 3D for a model with a 1024 texture and with a 2048 texture (same
// prepared picture, same seed), then, with ONE fixed studio setup (same camera lens, lights, exposure, 512 px):
//  - reads the texture itself: size, mean gradient (detail), and which PBR maps and factors the file carries;
//  - finds the "front" (the turn whose outline best matches the picture) and renders front, side, back,
//    three-quarter and a close-up;
//  - measures: outline match with the picture (IoU), colour difference with the picture (mean CIE76 Delta E over
//    pixels both cover), and close-up sharpness (mean gradient of the rendered close-up).
// Results stay in window.__nxVis (small JSON only). grid() draws everything for screenshots.
import * as GEN from '../../nx-gen.js';
import * as I from '../../nx-image.js';
import * as PREP from '../../nx-prep.js';
const BASE = new URL('../../', import.meta.url).href;
const V = (window.__nxVis = window.__nxVis || { log: [], rows: [], done: false, stopped: null });
const say = m => { V.log.push(new Date().toISOString().slice(11, 19) + ' ' + m); if (V.log.length > 300) V.log.shift(); };
const load = src => new Promise((ok, bad) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = bad; document.head.appendChild(s); });
async function three() { if (!window.THREE) { await load(BASE + 'vendor/three.min.js'); await load(BASE + 'vendor/GLTFLoader.js'); await load(BASE + 'vendor/RoomEnvironment.js'); } return window.THREE; }
async function imageData(url) {
  const b = await (await fetch(url)).blob(); const bmp = await createImageBitmap(b);
  const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height; const g = c.getContext('2d'); g.drawImage(bmp, 0, 0);
  return { w: c.width, h: c.height, data: g.getImageData(0, 0, c.width, c.height).data };
}
function pngBlob(img) { const c = document.createElement('canvas'); c.width = img.w; c.height = img.h; c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(img.data), img.w, img.h), 0, 0); return new Promise(ok => c.toBlob(ok, 'image/png')); }
// mean gradient magnitude of the grey image over pixels where keep() is true: a plain measure of visible detail
function detail(px, w, h, keep) {
  let s = 0, n = 0; const L = i => 0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2];
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; if (!keep(i)) continue; const gx = L(i + 1) - L(i - 1), gy = L(i + w) - L(i - w); s += Math.hypot(gx, gy); n++; }
  return n ? +(s / n).toFixed(2) : 0;
}
// the texture images inside a GLB: size, detail, and the material's PBR slots
async function textureStats(buf) {
  const dv = new DataView(buf); const jl = dv.getUint32(12, true); const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jl))); const binOff = 20 + jl + 8;
  const imgs = [];
  for (const im of json.images || []) {
    const bv = json.bufferViews[im.bufferView]; const bytes = new Uint8Array(buf, binOff + (bv.byteOffset || 0), bv.byteLength);
    const bmp = await createImageBitmap(new Blob([bytes], { type: im.mimeType || 'image/png' }));
    const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height; const g = c.getContext('2d'); g.drawImage(bmp, 0, 0); const px = g.getImageData(0, 0, c.width, c.height).data;
    // used texels: not pure black/transparent filler between UV islands
    const used = i => px[i * 4 + 3] > 8 && (px[i * 4] + px[i * 4 + 1] + px[i * 4 + 2]) > 6; let u = 0; for (let i = 0; i < c.width * c.height; i++) if (used(i)) u++;
    imgs.push({ w: bmp.width, h: bmp.height, kb: Math.round(bv.byteLength / 1024), mime: im.mimeType, usedPct: +(100 * u / (c.width * c.height)).toFixed(1), detail: detail(px, c.width, c.height, used) });
  }
  const m = (json.materials || [])[0] || {}; const pb = m.pbrMetallicRoughness || {}; const texOf = t => t == null ? null : imgs[json.textures?.[t.index]?.source] || null;
  return { images: imgs.length, base: texOf(pb.baseColorTexture), normal: texOf(m.normalTexture), mr: texOf(pb.metallicRoughnessTexture), metallic: pb.metallicFactor ?? 1, roughness: pb.roughnessFactor ?? 1, baseFactor: pb.baseColorFactor || null, doubleSided: !!m.doubleSided };
}
// ---- one fixed studio: same for every model, every view ----
let R = null;
async function studio() {
  if (R) return R; const T = await three();
  const r = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: true }); r.setPixelRatio(1); r.setSize(512, 512); r.outputEncoding = T.sRGBEncoding; r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = 1.0;
  const pm = new T.PMREMGenerator(r); const env = pm.fromScene(new T.RoomEnvironment(), 0.04).texture;
  const scene = new T.Scene(); scene.environment = env; const key = new T.DirectionalLight(0xffffff, 0.8); key.position.set(2, 4, 3); scene.add(key);
  const cam = new T.PerspectiveCamera(30, 1, 0.01, 1000);
  const cv = document.createElement('canvas'); cv.width = cv.height = 512; const ctx = cv.getContext('2d', { willReadFrequently: true });
  R = { T, r, scene, cam, ctx, cv }; return R;
}
async function loadModel(url) { const { T } = await studio(); const g = await new Promise((ok, bad) => new T.GLTFLoader().load(url, ok, null, bad)); return g.scene; }
// render the model from azimuth/elevation (degrees); zoom 1 fits the whole model; bg null = transparent
function shot(model, az, el, { zoom = 1, bg = '#eef0f3', target = null } = {}) {
  const { T, r, scene, cam, ctx } = R; scene.background = bg ? new T.Color(bg) : null; r.setClearColor(0x000000, bg ? 1 : 0);
  if (!scene.children.includes(model)) { scene.children.filter(c => c.userData.model).forEach(c => scene.remove(c)); model.userData.model = true; scene.add(model); }
  const b = new T.Box3().setFromObject(model), c = target || b.getCenter(new T.Vector3()), rad = b.getSize(new T.Vector3()).length() / 2;
  const d = rad / Math.sin(cam.fov * Math.PI / 360) / zoom; const a = az * Math.PI / 180, e = el * Math.PI / 180;
  cam.position.set(c.x + d * Math.cos(e) * Math.sin(a), c.y + d * Math.sin(e), c.z + d * Math.cos(e) * Math.cos(a)); cam.near = d / 100; cam.far = d * 10; cam.updateProjectionMatrix(); cam.lookAt(c);
  r.render(scene, cam); ctx.clearRect(0, 0, 512, 512); ctx.drawImage(r.domElement, 0, 0); return ctx.getImageData(0, 0, 512, 512).data;
}
const bboxOf = (m, w, h) => { let x0 = w, y0 = h, x1 = -1, y1 = -1; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (m(y * w + x)) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } return x1 < 0 ? null : { x0, y0, x1, y1 }; };
// resample a masked crop to S x S: returns {m: Uint8Array, rgb: Float32Array}
function crop(px, w, h, m, S = 64) {
  const b = bboxOf(m, w, h); if (!b) return null; const bw = b.x1 - b.x0 + 1, bh = b.y1 - b.y0 + 1, side = Math.max(bw, bh); const ox = b.x0 - (side - bw) / 2, oy = b.y0 - (side - bh) / 2;
  const M = new Uint8Array(S * S), C = new Float32Array(S * S * 3);
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const x = Math.floor(ox + (i + 0.5) * side / S), y = Math.floor(oy + (j + 0.5) * side / S); if (x < 0 || y < 0 || x >= w || y >= h) continue; const k = y * w + x; if (!m(k)) continue; M[j * S + i] = 1; C.set([px[k * 4], px[k * 4 + 1], px[k * 4 + 2]], (j * S + i) * 3); }
  return { M, C };
}
const lab = (r, g, b) => { const f = v => { v /= 255; return v > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92; }; const R_ = f(r), G = f(g), B = f(b);
  let X = (0.4124 * R_ + 0.3576 * G + 0.1805 * B) / 0.95047, Y = 0.2126 * R_ + 0.7152 * G + 0.0722 * B, Z = (0.0193 * R_ + 0.1192 * G + 0.9505 * B) / 1.08883; const q = t => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
  X = q(X); Y = q(Y); Z = q(Z); return [116 * Y - 16, 500 * (X - Y), 200 * (Y - Z)]; };
function compare(a, b) { let inter = 0, uni = 0, de = 0; for (let i = 0; i < a.M.length; i++) { if (a.M[i] || b.M[i]) uni++; if (a.M[i] && b.M[i]) { inter++; const p = lab(...a.C.slice(i * 3, i * 3 + 3)), q = lab(...b.C.slice(i * 3, i * 3 + 3)); de += Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); } } return { iou: uni ? +(100 * inter / uni).toFixed(1) : 0, dE: inter ? +(de / inter).toFixed(1) : null }; }
async function analyse(url, pic, picMask) {
  const buf = await (await fetch(url)).arrayBuffer(); const tex = await textureStats(buf); await studio(); const model = await loadModel(url);
  const P = crop(pic.data, pic.w, pic.h, i => picMask[i]); let best = { az: 0, iou: -1 };
  for (let az = 0; az < 360; az += 30) for (const el of [0, 15, 30]) { const px = shot(model, az, el, { bg: null }); const c = crop(px, 512, 512, i => px[i * 4 + 3] > 128); if (!c) continue; const s = compare(P, c); if (s.iou > best.iou) best = { az, el, ...s }; }
  // colour against the picture, from the best-matching (front) view with the studio background off
  const front = shot(model, best.az, best.el, { bg: null }); const fc = crop(front, 512, 512, i => front[i * 4 + 3] > 128); const col = compare(P, fc);
  const close = shot(model, best.az, best.el, { zoom: 2.6 }); const sharp = detail(close, 512, 512, i => !(Math.abs(close[i * 4] - 238) < 3 && Math.abs(close[i * 4 + 1] - 240) < 3 && Math.abs(close[i * 4 + 2] - 243) < 3));
  return { kb: Math.round(buf.byteLength / 1024), tex, front: { az: best.az, el: best.el }, outlineIoU: best.iou, colourDeltaE: col.dE, closeDetail: sharp, model };
}
export async function start({ only = null, qualities = ['normal', 'best'], seed = 0, cutouts = [false] } = {}) {
  if (V.started && !V.done) return 'already running';
  Object.assign(V, { log: [], rows: [], done: false, stopped: null, started: new Date().toISOString() });
  const index = await (await fetch(BASE + 'tests/ai-creative-benchmark/images/index.json')).json();
  for (const it of index.images.filter(x => !only || only.includes(x.file))) {
    if (V.stopped) break;
    const img = await imageData(BASE + 'tests/ai-creative-benchmark/images/' + it.file); const an = I.analyseImage(img); const pan0 = I.analyseImage(PREP.preparePicture(img, an).img);
    const row = { file: it.file, runs: {} }; V.rows.push(row);
    for (const cut of cutouts) for (const q0 of qualities) {
      const q = cut ? q0 + '+cutout' : q0; const prep = PREP.preparePicture(img, an, { cutout: cut }); const pan = pan0;
      if (V.stopped) break; const t0 = performance.now(); say(`${it.file} ${q}: sending`);
      try {
        const r = await GEN.imageTo3D({ blob: await pngBlob(prep.img) }, { kind: 'hf', fetch: (...a) => fetch(...a) }, { engine: 'sf3d', seed, quality: q0 });
        const sec = +((performance.now() - t0) / 1000).toFixed(1); const a = await analyse(r.url, prep.img, pan.mask);
        row.runs[q] = { ok: true, seconds: sec, url: r.url, ...a }; say(`${it.file} ${q}: OK ${sec}s tex ${a.tex.base?.w}px detail ${a.tex.base?.detail} close ${a.closeDetail} dE ${a.colourDeltaE} IoU ${a.outlineIoU}`);
      } catch (e) { const msg = String(e?.message || e).slice(0, 200); row.runs[q] = { ok: false, error: msg }; say(`${it.file} ${q}: FAILED ${msg}`); if (/quota/i.test(msg)) { V.stopped = 'quota: ' + msg; } }
    }
  }
  V.done = true; say('done'); return 'finished';
}
export const summary = () => V.rows.map(r => ({ file: r.file, runs: Object.fromEntries(Object.entries(r.runs).map(([q, x]) => [q, x.ok ? { s: x.seconds, kb: x.kb, tex: x.tex.base ? `${x.tex.base.w}x${x.tex.base.h} ${x.tex.base.kb}KB used${x.tex.base.usedPct}% d${x.tex.base.detail}` : 'none', normal: x.tex.normal ? `${x.tex.normal.w}px d${x.tex.normal.detail}` : 'none', mr: x.tex.mr ? `${x.tex.mr.w}px` : 'none', met: x.tex.metallic, rough: x.tex.roughness, iou: x.outlineIoU, dE: x.colourDeltaE, close: x.closeDetail, front: x.front } : { err: x.error }])) }));
// picture | for each quality: front, side, back, three-quarter, close-up — one row per model, same studio
export async function grid(q = 'normal', from = 0, n = 4) {
  await studio(); document.body.innerHTML = ''; document.body.style.cssText = 'margin:0;font:11px system-ui;background:#fff;color:#111';
  const head = document.createElement('div'); head.style.cssText = 'padding:4px 8px;font-weight:700'; head.textContent = `NEXORA visual benchmark — SF3D ${q === 'best' ? '2048' : '1024'} texture, seed 0, one studio (ACES, exposure 1, room light + key light, 512 px) — picture | front | side | back | ¾ | close-up`; document.body.appendChild(head);
  const wrap = document.createElement('div'); wrap.style.cssText = 'display:grid;grid-template-columns:repeat(6,150px) 1fr;gap:3px;padding:3px 8px'; document.body.appendChild(wrap);
  const cell = h => { const d = document.createElement('div'); d.innerHTML = h; wrap.appendChild(d); };
  for (const row of V.rows.slice(from, from + n)) {
    const x = row.runs[q]; cell(`<img src="${BASE}tests/ai-creative-benchmark/images/${row.file}" style="width:150px;height:150px;object-fit:contain;background:#eee">`);
    if (!x?.ok) { for (let k = 0; k < 5; k++) cell('<div style="width:150px;height:150px;background:#fdd">' + (k ? '' : (x?.error || 'not run').slice(0, 60)) + '</div>'); cell(row.file); continue; }
    const f = x.front; const img = px => { const c = document.createElement('canvas'); c.width = c.height = 512; c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(px), 512, 512), 0, 0); return `<img src="${c.toDataURL('image/jpeg', 0.85)}" style="width:150px;height:150px">`; };
    for (const [az, el, zoom] of [[f.az, 10, 1], [f.az + 90, 10, 1], [f.az + 180, 10, 1], [f.az + 45, 25, 1], [f.az, f.el, 2.6]]) cell(img(shot(x.model, az, el, { zoom })));
    cell(`<b>${row.file}</b><br>texture ${x.tex.base?.w ?? '-'} px, ${x.tex.base?.kb ?? '-'} KB, detail ${x.tex.base?.detail ?? '-'}<br>normal map ${x.tex.normal ? x.tex.normal.w + ' px' : 'none'}; metal ${x.tex.metallic}, rough ${x.tex.roughness}<br>outline ${x.outlineIoU}% · colour ΔE ${x.colourDeltaE} · close-up detail ${x.closeDetail}`);
  }
  return Math.min(n, V.rows.length - from);
}
// one studio view of a model already analysed (for side-by-side tests such as normal-map strength)
export async function view(model, az, el, zoom = 1) { await studio(); return shot(model, az, el, { zoom }); }
