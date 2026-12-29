// NEXORA 3D STUDIO version 7: reading pictures (pure functions, no DOM).
// An image here is { w, h, data } with RGBA bytes, row by row from the top.

// ---------- what a file is, from its first bytes (never from its name alone) ----------
export function sniffImage(b) {
  if (!b || b.length < 12) return null;
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'webp';
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38) return 'gif';
  if (b[0] === 0x42 && b[1] === 0x4d) return 'bmp';
  return null;
}
const ascii = (b, n) => { let s = ''; for (let i = 0; i < Math.min(n, b.length); i++) s += String.fromCharCode(b[i]); return s; };
// kind of a dropped file: image, stl, obj, glb, gltf, ply, hdr, project, or null with a reason
export function sniffFile(name, b) {
  const ext = (String(name).toLowerCase().match(/\.([a-z0-9]+)$/) || [])[1] || '';
  const img = sniffImage(b);
  if (img) return { kind: 'image', format: img };
  const head = ascii(b, 64);
  if (head.startsWith('glTF')) return { kind: 'glb' };
  if (head.startsWith('ply')) return { kind: 'ply' };
  if (head.startsWith('#?RADIANCE') || head.startsWith('#?RGBE')) return { kind: 'hdr' };
  const t = head.trimStart();
  if (ext === 'gltf' && t.startsWith('{')) return { kind: 'gltf' };
  if (ext === 'json' && t.startsWith('{')) return { kind: 'project' };
  if (ext === 'stl') return { kind: 'stl' };
  if (ext === 'obj') return { kind: 'obj' };
  if (head.startsWith('ISO-10303-21') || ext === 'step' || ext === 'stp') return { kind: 'step' };
  if (ext === 'iges' || ext === 'igs') return { kind: 'iges' };
  if (ext === 'brep' || ext === 'brp') return { kind: 'brep' };
  if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'].includes(ext)) return { kind: null, why: `${name} is named like a picture but its contents are not a PNG, JPG, WebP, GIF or BMP picture.` };
  if (['glb', 'ply', 'hdr'].includes(ext)) return { kind: null, why: `${name} is named .${ext} but its contents do not look like one.` };
  if (['fbx', 'blend', 'max', 'ma', 'mb', 'c4d', 'usdz', 'usd', '3ds', 'dae', 'f3d', 'sldprt', 'ipt', 'catpart'].includes(ext)) return { kind: null, why: `.${ext} files cannot be read in the browser. Export GLB, OBJ, STL, PLY or STEP from the program that made it.` };
  if (['heic', 'heif', 'avif', 'tif', 'tiff', 'psd', 'svg'].includes(ext)) return { kind: null, why: `.${ext} pictures are not supported here. Save it as PNG, JPG or WebP first.` };
  return { kind: null, why: `${name} is not a file NEXORA can use. It takes pictures (PNG, JPG, WebP), 3D models (GLB, OBJ, STL, PLY), CAD files (STEP, IGES, BREP), HDR environment pictures and NEXORA project files.` };
}

// ---------- colours ----------
export const hex = (r, g, b) => '#' + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
// a small seeded random, so the same picture always gives the same answer
export function rng(seed = 1) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; }

// main colours of the pixels inside mask (or the whole picture): k-means, biggest share first
export function palette(img, k = 5, mask = null) {
  const { w, h, data } = img; const pts = [];
  const n = w * h; const step = Math.max(1, Math.floor(n / 6000));
  for (let i = 0; i < n; i += step) { if (mask && !mask[i]) continue; if (data[i * 4 + 3] < 128) continue; pts.push([data[i * 4], data[i * 4 + 1], data[i * 4 + 2]]); }
  if (!pts.length) return [];
  const R = rng(7); const cs = [pts[Math.floor(R() * pts.length)].slice()];
  while (cs.length < Math.min(k, pts.length)) { // k-means++ start
    const ds = pts.map(p => Math.min(...cs.map(c => d2(p, c)))); const tot = ds.reduce((a, b) => a + b, 0); if (!tot) break;
    let r = R() * tot, j = 0; while (j < ds.length - 1 && (r -= ds[j]) > 0) j++; cs.push(pts[j].slice());
  }
  const lab = new Int32Array(pts.length);
  for (let it = 0; it < 12; it++) {
    const sum = cs.map(() => [0, 0, 0, 0]);
    pts.forEach((p, i) => { let b = 0, bd = Infinity; cs.forEach((c, j) => { const d = d2(p, c); if (d < bd) { bd = d; b = j; } }); lab[i] = b; const s = sum[b]; s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; s[3]++; });
    cs.forEach((c, j) => { const s = sum[j]; if (s[3]) { c[0] = s[0] / s[3]; c[1] = s[1] / s[3]; c[2] = s[2] / s[3]; } });
  }
  const cnt = cs.map(() => 0); lab.forEach(l => cnt[l]++);
  let out = cs.map((c, j) => ({ rgb: c, n: cnt[j] })).filter(x => x.n);
  // merge colours that look the same
  out.sort((a, b) => b.n - a.n);
  const merged = [];
  for (const x of out) { const m = merged.find(y => d2(y.rgb, x.rgb) < 26 * 26); if (m) m.n += x.n; else merged.push({ ...x }); }
  return merged.sort((a, b) => b.n - a.n).map(x => ({ hex: hex(...x.rgb), share: Math.round(x.n / pts.length * 1000) / 1000 }));
}
export function hexRGB(h) { const v = parseInt(String(h).slice(1), 16); return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; }
// plain colour name, for the "what I see" summary
export function colourName(h) {
  const [r, g, b] = hexRGB(h); const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 510, s = mx === mn ? 0 : (mx - mn) / (255 - Math.abs(mx + mn - 255));
  if (s < 0.12 || mx - mn < 18) return l > 0.9 ? 'white' : l > 0.7 ? 'light grey' : l > 0.35 ? 'grey' : l > 0.12 ? 'dark grey' : 'black';
  let hue = mx === r ? ((g - b) / (mx - mn)) % 6 : mx === g ? (b - r) / (mx - mn) + 2 : (r - g) / (mx - mn) + 4; hue = (hue * 60 + 360) % 360;
  const base = hue < 15 ? 'red' : hue < 40 ? 'orange' : hue < 65 ? 'yellow' : hue < 160 ? 'green' : hue < 195 ? 'teal' : hue < 255 ? 'blue' : hue < 290 ? 'purple' : hue < 335 ? 'pink' : 'red';
  if ((base === 'orange' || base === 'red') && l < 0.42 && s < 0.75) return l < 0.25 ? 'dark brown' : 'brown';
  if (base === 'orange' && l > 0.7) return 'cream';
  return (l > 0.78 ? 'pale ' : l < 0.25 ? 'dark ' : '') + base;
}

// ---------- finding the subject ----------
// the background colour from the picture's border, and how even that border is
function borderStats(img) {
  const { w, h, data } = img; const px = [];
  const push = (x, y) => { const i = (y * w + x) * 4; px.push([data[i], data[i + 1], data[i + 2], data[i + 3]]); };
  for (let x = 0; x < w; x++) { push(x, 0); push(x, h - 1); }
  for (let y = 1; y < h - 1; y++) { push(0, y); push(w - 1, y); }
  const med = k => { const v = px.map(p => p[k]).sort((a, b) => a - b); return v[v.length >> 1]; };
  const bg = [med(0), med(1), med(2)]; const alpha = med(3);
  const dev = px.map(p => Math.sqrt(d2(p, bg))).sort((a, b) => a - b);
  const mad = dev[dev.length >> 1];
  return { bg, alpha, px, mad, transparent: px.filter(p => p[3] < 200).length / px.length };
}
// largest 4-connected island of mask; also fills the holes inside it when fill is true
export function largestIsland(mask, w, h, fill = true) {
  const lab = new Int32Array(w * h); let best = 0, bestN = 0, cur = 0; const st = [];
  for (let s = 0; s < w * h; s++) {
    if (!mask[s] || lab[s]) continue; cur++; let n = 0; st.push(s); lab[s] = cur;
    while (st.length) { const i = st.pop(); n++; const x = i % w, y = (i / w) | 0;
      if (x > 0 && mask[i - 1] && !lab[i - 1]) { lab[i - 1] = cur; st.push(i - 1); } if (x < w - 1 && mask[i + 1] && !lab[i + 1]) { lab[i + 1] = cur; st.push(i + 1); }
      if (y > 0 && mask[i - w] && !lab[i - w]) { lab[i - w] = cur; st.push(i - w); } if (y < h - 1 && mask[i + w] && !lab[i + w]) { lab[i + w] = cur; st.push(i + w); } }
    if (n > bestN) { bestN = n; best = cur; }
  }
  const out = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) out[i] = lab[i] === best && best ? 1 : 0;
  if (fill) { // everything outside that the border can reach stays out; the rest is inside
    const seen = new Uint8Array(w * h);
    for (let x = 0; x < w; x++) for (const y of [0, h - 1]) { const i = y * w + x; if (!out[i] && !seen[i]) { seen[i] = 1; st.push(i); } }
    for (let y = 0; y < h; y++) for (const x of [0, w - 1]) { const i = y * w + x; if (!out[i] && !seen[i]) { seen[i] = 1; st.push(i); } }
    while (st.length) { const i = st.pop(); const x = i % w, y = (i / w) | 0;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) if (j >= 0 && !out[j] && !seen[j]) { seen[j] = 1; st.push(j); } }
    for (let i = 0; i < w * h; i++) if (!out[i] && !seen[i]) out[i] = 1;
  }
  return { mask: out, n: out.reduce((a, b) => a + b, 0) };
}
// one cleaning pass: a pixel takes the majority of its 3x3 block (smooths jagged and speckled edges)
function majority(mask, w, h) {
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0, n = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= w || Y >= h) { n++; continue; } s += mask[Y * w + X]; n++; } out[y * w + x] = s * 2 > n ? 1 : 0; }
  return out;
}
// Separates the subject from a plain or transparent background. Honest about how sure it is.
export function analyseImage(img, { fillHoles = true, whole = false, prob = null } = {}) {
  const { w, h, data } = img; const N = w * h; const notes = [];
  let mask = new Uint8Array(N), method; let unsure = 0;
  const B = borderStats(img);
  if (whole) { mask.fill(1); method = 'whole picture'; }
  else if (prob) { for (let i = 0; i < N; i++) { mask[i] = prob[i] >= 0.5 ? 1 : 0; if (prob[i] > 0.15 && prob[i] < 0.85) unsure++; } method = 'AI cut-out (U-2-Net, in your browser)'; }
  else if (B.transparent > 0.5) { for (let i = 0; i < N; i++) mask[i] = data[i * 4 + 3] >= 128 ? 1 : 0; method = 'transparent background'; }
  else {
    const tol = Math.max(38, B.mad * 3 + 22);
    for (let i = 0; i < N; i++) mask[i] = data[i * 4 + 3] < 128 ? 0 : Math.sqrt(d2([data[i * 4], data[i * 4 + 1], data[i * 4 + 2]], B.bg)) > tol ? 1 : 0;
    method = 'plain background (' + hex(...B.bg) + ')';
  }
  mask = majority(mask, w, h);
  let isl = largestIsland(mask, w, h, fillHoles); mask = isl.mask;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (mask[y * w + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const found = x1 >= x0;
  const even = B.px.filter(p => Math.sqrt(d2(p, B.bg)) < Math.max(38, B.mad * 3 + 22)).length / B.px.length;
  let confidence = 'good';
  if (!found) { confidence = 'poor'; notes.push('I could not find a subject that stands out from the background.'); }
  else if (!whole) {
    const share = isl.n / N;
    if (prob) { const u = unsure / Math.max(1, isl.n); if (u > 0.35) { confidence = 'poor'; notes.push('The AI cut-out is unsure about much of the outline. Check it, or try a photo where the subject stands out more.'); } else if (u > 0.15) { confidence = 'fair'; notes.push('The AI cut-out is unsure about parts of the outline (often thin parts or shadows).'); } }
    else if (B.transparent <= 0.5 && even < 0.6) { confidence = 'poor'; notes.push('The background is busy, so the outline may be wrong. A photo on a plain wall, table or white sheet works best.'); }
    else if (B.transparent <= 0.5 && even < 0.85) { confidence = 'fair'; notes.push('The background is not fully even, so check the outline.'); }
    if (share > 0.92) { confidence = 'poor'; notes.push('The subject seems to fill the whole picture, so the outline is just the picture frame.'); }
    if (share < 0.01) { confidence = 'poor'; notes.push('The subject is very small in the picture. Crop closer.'); }
    const touches = [x0 === 0, y0 === 0, x1 === w - 1, y1 === h - 1].filter(Boolean).length;
    if (touches >= 2 && share <= 0.92) { if (confidence === 'good') confidence = 'fair'; notes.push('The subject is cut off at the picture edge, so that side of the outline is guessed.'); }
  }
  const pal = found ? palette(img, 5, mask) : [];
  return { w, h, mask, method, found, bbox: found ? { x0, y0, x1, y1 } : null, aspect: found ? (x1 - x0 + 1) / (y1 - y0 + 1) : 1, fill: found ? isl.n / ((x1 - x0 + 1) * (y1 - y0 + 1)) : 0, area: isl.n, bg: hex(...B.bg), palette: pal, confidence, notes };
}

// ---------- distance from the outline ----------
// 1D squared distance transform (Felzenszwalb and Huttenlocher)
function edt1(f, n) {
  const d = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1); let k = 0; v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
  for (let q = 1; q < n; q++) { let s; do { const p = v[k]; s = ((f[q] + q * q) - (f[p] + p * p)) / (2 * q - 2 * p); if (s <= z[k]) k--; else break; } while (k >= 0); k++; v[k] = q; z[k] = s; z[k + 1] = Infinity; }
  k = 0; for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; const p = v[k]; d[q] = (q - p) * (q - p) + f[p]; }
  return d;
}
function edt(on, w, h) { // distance (px) of every pixel to the nearest pixel where on is 1
  const INF = 1e20, g = new Float64Array(w * h);
  for (let i = 0; i < w * h; i++) g[i] = on[i] ? 0 : INF;
  const col = new Float64Array(h);
  for (let x = 0; x < w; x++) { for (let y = 0; y < h; y++) col[y] = g[y * w + x]; const d = edt1(col, h); for (let y = 0; y < h; y++) g[y * w + x] = d[y]; }
  const row = new Float64Array(w);
  for (let y = 0; y < h; y++) { for (let x = 0; x < w; x++) row[x] = g[y * w + x]; const d = edt1(row, w); for (let x = 0; x < w; x++) g[y * w + x] = Math.sqrt(d[x]); }
  return g;
}
// signed distance in pixels: positive inside the mask, negative outside, about 0 on the outline
export function signedDistance(mask, w, h) {
  const out = new Float32Array(w * h); const inv = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) inv[i] = mask[i] ? 0 : 1;
  const dIn = edt(inv, w, h), dOut = edt(mask, w, h);
  for (let i = 0; i < w * h; i++) out[i] = mask[i] ? dIn[i] - 0.5 : -(dOut[i] - 0.5);
  return out;
}
// bilinear sample of a w*h field at pixel position (x, y); outside the field gives `outside`
export function sample2(f, w, h, x, y, outside) {
  if (x < 0 || y < 0 || x > w - 1 || y > h - 1) { if (outside !== undefined) return outside; x = Math.max(0, Math.min(w - 1, x)); y = Math.max(0, Math.min(h - 1, y)); }
  const x0 = Math.floor(x), y0 = Math.floor(y), x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1), fx = x - x0, fy = y - y0;
  const a = f[y0 * w + x0], b = f[y0 * w + x1], c = f[y1 * w + x0], d = f[y1 * w + x1];
  return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
}

// ---------- turning a picture into a solid ----------
// Crops the analysed picture to the subject with a margin, at most `maxSide` px, ready for building.
export function cropForBuild(img, an, maxSide = 256, margin = 4) {
  const b = an.bbox; const bw = b.x1 - b.x0 + 1, bh = b.y1 - b.y0 + 1;
  const k = Math.min(1, maxSide / Math.max(bw, bh)); const W = Math.max(4, Math.round(bw * k)) + margin * 2, H = Math.max(4, Math.round(bh * k)) + margin * 2;
  const mask = new Uint8Array(W * H), lum = new Float32Array(W * H), rgba = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const sx = b.x0 + (x - margin + 0.5) / k - 0.5, sy = b.y0 + (y - margin + 0.5) / k - 0.5;
    const ix = Math.round(sx), iy = Math.round(sy); const i = y * W + x;
    if (ix < 0 || iy < 0 || ix >= an.w || iy >= an.h) continue;
    const j = iy * an.w + ix; mask[i] = an.mask[j];
    const r = img.data[j * 4], g = img.data[j * 4 + 1], bl = img.data[j * 4 + 2]; lum[i] = (0.2126 * r + 0.7152 * g + 0.0722 * bl) / 255;
    rgba[i * 4] = r; rgba[i * 4 + 1] = g; rgba[i * 4 + 2] = bl; rgba[i * 4 + 3] = 255;
  }
  return { W, H, mask, lum, rgba, pxPerSrc: k, margin };
}
// lightly blurs a field (box blur, r passes), used to smooth the relief heights
export function blur(f, w, h, r = 1) {
  let a = Float32Array.from(f); const b = new Float32Array(w * h);
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0, n = 0; for (let d = -r; d <= r; d++) { const X = x + d; if (X >= 0 && X < w) { s += a[y * w + X]; n++; } } b[y * w + x] = s / n; }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0, n = 0; for (let d = -r; d <= r; d++) { const Y = y + d; if (Y >= 0 && Y < h) { s += b[Y * w + x]; n++; } } a[y * w + x] = s / n; }
  }
  return a;
}
// The solid as a signed distance function (positive inside) in millimetres, X right, Y up, Z towards the viewer.
// kind: 'puff' (rounded like a soft toy, back guessed), 'cutout' (flat shape of even thickness), 'relief' (heights from brightness)
export function solidFromPicture(c, kind, o = {}) {
  const height = o.height || 100; const pxH = c.H - c.margin * 2; const mm = height / pxH; // mm per pixel
  const sd = signedDistance(c.mask, c.W, c.H); let maxIn = 0; for (let i = 0; i < sd.length; i++) if (sd[i] > maxIn) maxIn = sd[i];
  const cx = c.W / 2, cy = c.H / 2;
  const toPx = (x, y) => [x / mm + cx - 0.5, cy - y / mm - 0.5];
  const D = (x, y) => { const [px, py] = toPx(x, y); return sample2(sd, c.W, c.H, px, py, -c.margin) * mm; };
  const halfW = c.W / 2 * mm, halfH = c.H / 2 * mm; let zlo, zhi, f, info;
  if (kind === 'cutout') {
    const T = Math.max(1.2, o.thickness || 6), R = Math.min(T / 2, Math.max(0, o.round || 0));
    // rounded edge: distance to a slab, then shrink by R
    f = p => { const d2 = D(p[0], p[1]); const dz = T / 2 - Math.abs(p[2]); if (R <= 0) return Math.min(d2, dz); const a = d2 - R, b = dz - R; const outside = Math.hypot(Math.min(a, 0), Math.min(b, 0)); return (a > 0 && b > 0 ? Math.min(a, b) : -outside) + R; };
    zlo = -T / 2; zhi = T / 2; info = { thickness: T };
  } else if (kind === 'relief') {
    const base = Math.max(0.6, o.base ?? 2), depth = Math.max(0.2, o.depth ?? 4); const inv = !!o.invert;
    let L = blur(c.lum, c.W, c.H, Math.max(0, Math.round(o.smooth ?? 1)));
    const H = (x, y) => { const [px, py] = toPx(x, y); const l = sample2(L, c.W, c.H, px, py); return base + depth * (inv ? 1 - l : l); };
    f = p => Math.min(D(p[0], p[1]), H(p[0], p[1]) - p[2], p[2]);
    zlo = 0; zhi = base + depth; info = { base, depth, invert: inv };
  } else if (kind === 'depth') {
    // Front surface from an AI depth map (Depth Anything V2), sides rounded from the outline, back guessed.
    // o.depthField: Float32Array W*H aligned with the crop (bigger = nearer). o.side / o.top: optional extra views (visual hull).
    const W = c.W, Hh = c.H; const dn = normaliseInside(o.depthField, c.mask, W, Hh); const S = blur(dn, W, Hh, 1);
    const big = Math.max(c.W - c.margin * 2, pxH) * mm; const Z = Math.max(2, (o.thick ?? 0.6) * big); // front-to-back size
    const front = Math.max(0.2, Math.min(0.8, o.frontShare ?? 0.55)); const relief = Math.max(0, Math.min(1, o.relief ?? 0.7));
    const R = Math.max(mm * 2, Math.min(maxIn * mm, (o.edgeRound ?? 0.75) * maxIn * mm)); const e = Math.max(0.6, o.edge ?? 0.8);
    const prof = d => { const s = Math.max(0, Math.min(1, d / R)); return Math.sqrt(s * (2 - s)); };
    const Dp = (x, y) => { const [px, py] = toPx(x, y); return [sample2(sd, W, Hh, px, py, -c.margin) * mm, sample2(S, W, Hh, px, py, 0)]; };
    const back = o.back || 'rounded'; // 'rounded' (guessed, rounder than the front), 'mirror' (same as the front), 'flat'
    const Zf = Z * front, Zb = Z * (1 - front);
    const fz = (d, v) => e + Zf * prof(d) * ((1 - relief) + relief * v);
    const bz = (d, v) => back === 'flat' ? 0 : back === 'mirror' ? fz(d, v) * (Zb / Zf) : e + Zb * prof(d) * (0.85 + 0.15 * v);
    let hull = null; const hv = [];
    if (o.side) { const sm = viewSampler(o.side, height); hv.push('side'); hull = p => sm(o.side.flip ? -p[2] : p[2], p[1]); }
    if (o.top) { const tm = viewSampler(o.top, null, (c.W - c.margin * 2) * mm); hv.push('top'); const h0 = hull; hull = p => { const t = tm(p[0], -p[2]); return h0 ? Math.min(h0(p), t) : t; }; }
    f = p => { const [d, v] = Dp(p[0], p[1]); let r = Math.min(d, fz(d, v) - p[2], (back === 'flat' ? p[2] : bz(d, v) + p[2])); if (hull) r = Math.min(r, hull(p)); return r; };
    zhi = e + Zf; zlo = back === 'flat' ? 0 : -(e + Zb);
    if (o.side) { const ext = o.side.extent(height); zhi = Math.max(zhi, ext[1]); zlo = Math.min(zlo, ext[0]); }
    info = { thick: Z, front, relief, back, views: ['front', ...hv] };
  } else { // puff
    const R = maxIn * mm; const depth = Math.max(1, (o.depth ?? R * 0.9)); const back = Math.max(0, Math.min(1, o.back ?? 1)); const e = Math.max(0.6, o.edge ?? 1);
    const round = Math.max(0.15, Math.min(1, o.round ?? 0.8));
    const t = d => { const s = Math.max(0, Math.min(1, d / (R * round))); return depth * Math.sqrt(s * (2 - s)); };
    f = p => { const d = D(p[0], p[1]); const tt = t(d); return Math.min(d, e + tt - p[2], e + tt * back + p[2]); };
    zlo = -(e + depth * back); zhi = e + depth; info = { depth, back, edge: e };
  }
  const pad = Math.max(1, mm * 2);
  const box = { min: [-halfW - pad, -halfH - pad, zlo - pad], max: [halfW + pad, halfH + pad, zhi + pad] };
  return { sdf: f, box, mm, info, size: [ (c.W - c.margin * 2) * mm, height ], maxIn: maxIn * mm };
}
// depth values inside the subject, spread to 0..1 (2nd to 98th percentile), 0 outside
export function normaliseInside(f, mask, w, h) {
  const v = []; for (let i = 0; i < w * h; i++) if (mask[i]) v.push(f[i]);
  const out = new Float32Array(w * h); if (!v.length) return out; v.sort((a, b) => a - b);
  const lo = v[Math.floor(v.length * 0.02)], hi = v[Math.min(v.length - 1, Math.floor(v.length * 0.98))]; const span = hi - lo || 1;
  for (let i = 0; i < w * h; i++) out[i] = mask[i] ? Math.max(0, Math.min(1, (f[i] - lo) / span)) : 0;
  return out;
}
// A second photo (side or top) as a 2D outline, scaled so its height (side) or width (top) matches the front.
// Returns signed distance in mm (positive inside) at (u, v): u across the photo from its centre, v up.
export function makeView(img, an, maxSide = 256) {
  const c = cropForBuild(img, an, maxSide, 4); const sd = signedDistance(c.mask, c.W, c.H);
  return { c, sd, extent(height) { const mm = height / (c.H - c.margin * 2); return [-(c.W / 2) * mm, (c.W / 2) * mm]; } };
}
function viewSampler(view, height, width) {
  const c = view.c; const mm = height ? height / (c.H - c.margin * 2) : width / (c.W - c.margin * 2);
  const cx = c.W / 2, cy = c.H / 2;
  return (u, v) => sample2(view.sd, c.W, c.H, u / mm + cx - 0.5, cy - v / mm - 0.5, -c.margin) * mm;
}

// ---------- in-browser AI model inputs ----------
// picture -> n x n float tensor in channel-first order, ImageNet mean and spread (what U-2-Net and Depth Anything expect)
export const IMAGENET = { mean: [0.485, 0.456, 0.406], std: [0.229, 0.224, 0.225] };
export function toTensor(img, n, { mean, std } = IMAGENET) {
  const out = new Float32Array(3 * n * n); const { w, h, data } = img;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const sx = Math.min(w - 1, Math.max(0, (x + 0.5) * w / n - 0.5)), sy = Math.min(h - 1, Math.max(0, (y + 0.5) * h / n - 0.5));
    const x0 = Math.floor(sx), y0 = Math.floor(sy), x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1), fx = sx - x0, fy = sy - y0;
    for (let k = 0; k < 3; k++) {
      const a = data[(y0 * w + x0) * 4 + k], b = data[(y0 * w + x1) * 4 + k], c = data[(y1 * w + x0) * 4 + k], d = data[(y1 * w + x1) * 4 + k];
      const v = ((a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy) / 255;
      out[k * n * n + y * n + x] = (v - mean[k]) / std[k];
    }
  }
  return out;
}
// bilinear resize of a single-channel field
export function resizeField(f, sw, sh, dw, dh) {
  const out = new Float32Array(dw * dh);
  for (let y = 0; y < dh; y++) for (let x = 0; x < dw; x++) out[y * dw + x] = sample2(f, sw, sh, (x + 0.5) * sw / dw - 0.5, (y + 0.5) * sh / dh - 0.5);
  return out;
}
// min..max to 0..1
export function unitRange(f) { let lo = Infinity, hi = -Infinity; for (const v of f) { if (v < lo) lo = v; if (v > hi) hi = v; } const o = new Float32Array(f.length); const s = hi - lo || 1; for (let i = 0; i < f.length; i++) o[i] = (f[i] - lo) / s; return o; }
// the depth field for a crop: picks the crop's area out of a full-picture depth map
export function cropField(field, fw, fh, an, c) {
  const b = an.bbox; const k = c.pxPerSrc; const out = new Float32Array(c.W * c.H); const sx = fw / an.w, sy = fh / an.h;
  for (let y = 0; y < c.H; y++) for (let x = 0; x < c.W; x++) { const X = b.x0 + (x - c.margin + 0.5) / k - 0.5, Y = b.y0 + (y - c.margin + 0.5) / k - 0.5; out[y * c.W + x] = sample2(field, fw, fh, X * sx, Y * sy); }
  return out;
}

// Taubin smoothing (shrink-free): takes the grid steps off a built surface. Moves points only, so the solid stays closed.
export function smoothMesh(pos, tri, iters = 4, lam = 0.5, mu = -0.53) {
  const n = pos.length / 3; const nb = Array.from({ length: n }, () => new Set());
  for (let i = 0; i < tri.length; i += 3) { const a = tri[i], b = tri[i + 1], c = tri[i + 2]; nb[a].add(b).add(c); nb[b].add(a).add(c); nb[c].add(a).add(b); }
  const adj = nb.map(x => Int32Array.from(x)); let p = Float32Array.from(pos); const q = new Float32Array(p.length);
  const step = f => { for (let v = 0; v < n; v++) { const A = adj[v]; if (!A.length) { q[v * 3] = p[v * 3]; q[v * 3 + 1] = p[v * 3 + 1]; q[v * 3 + 2] = p[v * 3 + 2]; continue; } let x = 0, y = 0, z = 0; for (const j of A) { x += p[j * 3]; y += p[j * 3 + 1]; z += p[j * 3 + 2]; } const k = 1 / A.length; q[v * 3] = p[v * 3] + f * (x * k - p[v * 3]); q[v * 3 + 1] = p[v * 3 + 1] + f * (y * k - p[v * 3 + 1]); q[v * 3 + 2] = p[v * 3 + 2] + f * (z * k - p[v * 3 + 2]); } p.set(q); };
  for (let i = 0; i < iters; i++) { step(lam); step(mu); }
  return p;
}

// edge length for the solid so that about `budget` grid points are sampled
export function cellFor(box, budget) { const v = (box.max[0] - box.min[0]) * (box.max[1] - box.min[1]) * (box.max[2] - box.min[2]); return Math.max(0.2, Math.cbrt(v / budget)); }

// the subject, cropped to a square with the outside filled with its own edge colour, for a front texture
export function textureSquare(c) {
  const S = Math.max(c.W, c.H); const out = new Uint8ClampedArray(S * S * 4); const ox = (S - c.W) >> 1, oy = (S - c.H) >> 1;
  // average colour of the subject, used for the area round it
  let r = 0, g = 0, b = 0, n = 0; for (let i = 0; i < c.W * c.H; i++) if (c.mask[i]) { r += c.rgba[i * 4]; g += c.rgba[i * 4 + 1]; b += c.rgba[i * 4 + 2]; n++; }
  const avg = n ? [r / n, g / n, b / n] : [200, 200, 200];
  // pixels just outside the outline take the colour of the nearest inside pixel, so edges do not show the background
  const W = c.W, H = c.H; const col = new Float32Array(W * H * 3); const has = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) if (c.mask[i]) { has[i] = 1; col[i * 3] = c.rgba[i * 4]; col[i * 3 + 1] = c.rgba[i * 4 + 1]; col[i * 3 + 2] = c.rgba[i * 4 + 2]; }
  for (let it = 0; it < 6; it++) { const nh = has.slice(); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (has[i]) continue; let s0 = 0, s1 = 0, s2 = 0, k = 0; for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1]) if (j >= 0 && has[j]) { s0 += col[j * 3]; s1 += col[j * 3 + 1]; s2 += col[j * 3 + 2]; k++; } if (k) { col[i * 3] = s0 / k; col[i * 3 + 1] = s1 / k; col[i * 3 + 2] = s2 / k; nh[i] = 1; } } has.set(nh); }
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const o = (y * S + x) * 4; const X = x - ox, Y = y - oy; let p = avg;
    if (X >= 0 && Y >= 0 && X < W && Y < H && has[Y * W + X]) { const i = Y * W + X; p = [col[i * 3], col[i * 3 + 1], col[i * 3 + 2]]; }
    out[o] = p[0]; out[o + 1] = p[1]; out[o + 2] = p[2]; out[o + 3] = 255;
  }
  return { S, data: out, avg: hex(...avg) };
}

// ---------- creation settings ----------
export const QUALITY = {
  draft: { label: 'Draft geometry', parts: [6, 14], seg: 24, budget: 120000, crop: 128, tex: 512 },
  standard: { label: 'Standard', parts: [10, 30], seg: 48, budget: 400000, crop: 192, tex: 1024 },
  high: { label: 'High detail', parts: [20, 60], seg: 72, budget: 1000000, crop: 256, tex: 1024 },
  ultra: { label: 'Ultra detail', parts: [40, 90], seg: 96, budget: 2000000, crop: 320, tex: 2048 },
  production: { label: 'Professional production', parts: [60, 120], seg: 128, budget: 3500000, crop: 400, tex: 2048 },
};
export const CONTROLS = [
  ['similarity', 'Reference similarity', 'How closely the model follows the pictures'],
  ['freedom', 'Creative freedom', 'How much Claude may add or change beyond what you asked'],
  ['proportion', 'Proportion preservation', 'How strictly width and height follow the picture (checked and corrected after building)'],
  ['materials', 'Material matching', 'How closely colours and materials follow the picture'],
  ['style', 'Style transformation', 'How strongly your written style changes the look'],
  ['surface', 'Surface detailing', 'How many small details (seams, buttons, bolts, grooves) to add'],
];
export const CONTROL_DEF = { similarity: 0.75, freedom: 0.3, proportion: 0.7, materials: 0.7, style: 0.5, surface: 0.5 };
export const word = v => v >= 0.85 ? 'very high' : v >= 0.6 ? 'high' : v >= 0.4 ? 'medium' : v >= 0.15 ? 'low' : 'very low';

// how much the width:height of a built model should change to match the picture (1 = no change)
export function proportionFix(built, target, strength) {
  if (!(built > 0) || !(target > 0)) return 1;
  const want = 1 + Math.max(0, Math.min(1, strength)) * (target / built - 1);
  return Math.max(0.5, Math.min(2, want));
}

// the ways NEXORA can make a model; none of them sends a picture to an outside service
export const PROVIDERS = [
  { id: 'nexora-plan', name: 'NEXORA: Claude part plan', where: 'In this page; with photos, only when you choose it, the photo goes to Claude in your own Claude account', licence: 'Your model is yours', commercial: true, kind: 'built-in' },
  { id: 'nexora-depth', name: 'NEXORA: photo to 3D with in-browser AI (U-2-Net cut-out + Depth Anything V2 small depth)', where: 'In this page; the AI runs on your computer and the photo never leaves your browser', licence: 'Apache-2.0 models: you may sell what you make', commercial: true, kind: 'built-in' },
  { id: 'nexora-picture', name: 'NEXORA: picture to solid (puffed, cut-out, relief)', where: 'In this page, no AI, nothing leaves your browser', licence: 'Your model is yours', commercial: true, kind: 'built-in' },
  { id: 'import', name: 'Any other 3D file (GLB, glTF, OBJ, STL, PLY)', where: 'Drop it in; it becomes editable parts here', licence: 'Check the licence of where the file came from before selling', commercial: null, kind: 'import' },
];

// ---------- thin-part recovery (for NEXORA's own cut-out) ----------
// The plain-background outline misses thin parts that are close to the background colour, such as a silver key ring
// or a lamp's metal arm on a grey background (live A/B, 27 Dec 2026: the cut-out keychain lost its ring). This adds
// back pieces that (1) are not plain background (colour differs by > 10), (2) have strong local contrast (edges or
// highlights: max - min brightness > 22 in a 5 x 5 window), (3) have highlights brighter than the background (soft
// shadows are only darker, so they are not added), (4) lie within 12 pixels of the object and are at least 60 pixels.
// It never removes anything. It also says when the object itself is close to the background colour (lowContrast),
// where a cut-out is not safe and the AI service should remove the background itself.
export function recoverThinParts(img, an, { gap = 12, minPx = 60, contrast = 22 } = {}) {
  const { w, h, data } = img, N = w * h; const res = { mask: an.mask, added: 0, pieces: 0, lowContrast: false, lowShare: 0 };
  if (!an?.found || !an.mask || !/plain background/.test(an.method || '')) return res;
  const bg = hexRGB6(an.bg); const Lbg = 0.299 * bg[0] + 0.587 * bg[1] + 0.114 * bg[2];
  const L = new Float32Array(N), dist = new Float32Array(N);
  for (let i = 0; i < N; i++) { const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2]; L[i] = 0.299 * r + 0.587 * g + 0.114 * b; dist[i] = Math.hypot(r - bg[0], g - bg[1], b - bg[2]); }
  let objN = 0, objLow = 0; for (let i = 0; i < N; i++) if (an.mask[i]) { objN++; if (dist[i] < 60) objLow++; }
  res.lowShare = objN ? objLow / objN : 0; res.lowContrast = res.lowShare > 0.5;
  // near the object: dilate the mask by `gap` (separable max filter)
  const tmp = new Uint8Array(N), near = new Uint8Array(N);
  for (let y = 0; y < h; y++) { let last = -1e9; for (let x = 0; x < w; x++) { if (an.mask[y * w + x]) last = x; if (x - last <= gap) tmp[y * w + x] = 1; } last = 1e9; for (let x = w - 1; x >= 0; x--) { if (an.mask[y * w + x]) last = x; if (last - x <= gap) tmp[y * w + x] = 1; } }
  for (let x = 0; x < w; x++) { let last = -1e9; for (let y = 0; y < h; y++) { if (tmp[y * w + x]) last = y; if (y - last <= gap) near[y * w + x] = 1; } last = 1e9; for (let y = h - 1; y >= 0; y--) { if (tmp[y * w + x]) last = y; if (last - y <= gap) near[y * w + x] = 1; } }
  const cand = new Uint8Array(N);
  for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) { const i = y * w + x; if (an.mask[i] || dist[i] <= 10 || data[i * 4 + 3] < 128) continue; let mn = 1e9, mx = -1e9; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const v = L[(y + dy) * w + x + dx]; if (v < mn) mn = v; if (v > mx) mx = v; } if (mx - mn > contrast) cand[i] = 1; }
  const seen = new Uint8Array(N); const out = Uint8Array.from(an.mask);
  for (let s = 0; s < N; s++) {
    if (!cand[s] || seen[s]) continue; const st = [s], px = []; seen[s] = 1; let touch = false, bright = 0;
    while (st.length) { const i = st.pop(); px.push(i); if (near[i]) touch = true; if (L[i] > Lbg + 8) bright++; const x = i % w, y = (i / w) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const j = Y * w + X; if (cand[j] && !seen[j]) { seen[j] = 1; st.push(j); } } }
    if (!touch || px.length < minPx || bright < 0.15 * px.length) continue;
    res.pieces++; for (const i of px) { if (!out[i]) { out[i] = 1; res.added++; } }
    // the piece's own soft edge: neighbours up to 2 px away that are also not plain background
    for (const i of px) { const x = i % w, y = (i / w) | 0; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const j = Y * w + X; if (!out[j] && dist[j] > 10) { out[j] = 1; res.added++; } } }
  }
  res.mask = out; res.objectPx = objN; res.addedShare = objN ? res.added / objN : 0;
  // a lot had to be recovered: the outline itself is unsure, so a cut-out could still drop parts
  res.unsure = res.addedShare > 0.015;
  return res;
}
function hexRGB6(hx) { return [1, 3, 5].map(i => parseInt(String(hx).slice(i, i + 2), 16) || 0); }
