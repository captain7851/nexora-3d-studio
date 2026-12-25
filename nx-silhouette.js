// NEXORA AI stage: missing-feature warning. Single-picture AI sometimes drops a part that is clearly in the picture
// (a mug's handle, a thin arm, an ear). The outline of the made model, seen from the side that matches the picture
// best, is compared with the object's outline in the picture; a clear piece of the picture that the model does not
// cover is reported with where it is. Plain JS (no WebGL): works in the browser and in Node tests.
export const N = 96;
// crop a w×h mask to its object and fit it, keeping proportions, centred in an N×N grid
export function normalise(mask, w, h, n = N) {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (mask[y * w + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const out = new Uint8Array(n * n); if (x1 < 0) return { grid: out, empty: true };
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1, k = (n - 2) / Math.max(bw, bh), ox = (n - bw * k) / 2, oy = (n - bh * k) / 2;
  for (let gy = 0; gy < n; gy++) for (let gx = 0; gx < n; gx++) {
    const sx = Math.floor(x0 + (gx + 0.5 - ox) / k), sy = Math.floor(y0 + (gy + 0.5 - oy) / k);
    if (sx >= x0 && sx <= x1 && sy >= y0 && sy <= y1 && mask[sy * w + sx]) out[gy * n + gx] = 1;
  }
  return { grid: out, aspect: bw / bh };
}
// the model's outline seen along one horizontal direction (Z is up): view 0 front (x, z), 1 back (−x, z), 2 side (y, z), 3 other side (−y, z)
export function modelMask(pos, idx, view, res = 192) {
  // view: 0..3 as above, or an angle in degrees around the up axis ({ deg })
  const ang = typeof view === 'object' ? view.deg * Math.PI / 180 : [0, Math.PI, Math.PI / 2, -Math.PI / 2][view]; const c = Math.cos(ang), sn = Math.sin(ang);
  // a camera above the object (elevation, like most product photos) sees the top: far points appear higher
  const el = (typeof view === 'object' ? view.elev || 0 : 0) * Math.PI / 180, ce = Math.cos(el), se = Math.sin(el);
  const u = i => pos[i * 3] * c + pos[i * 3 + 1] * sn;
  const v = i => -(pos[i * 3 + 2] * ce + (-pos[i * 3] * sn + pos[i * 3 + 1] * c) * se); // picture rows go down
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (let i = 0; i < pos.length / 3; i++) { const a = u(i), b = v(i); if (a < u0) u0 = a; if (a > u1) u1 = a; if (b < v0) v0 = b; if (b > v1) v1 = b; }
  const s = (res - 1) / Math.max(u1 - u0, v1 - v0, 1e-9), w = Math.max(1, Math.ceil((u1 - u0) * s) + 1), h = Math.max(1, Math.ceil((v1 - v0) * s) + 1);
  const m = new Uint8Array(w * h);
  for (let t = 0; t < idx.length; t += 3) {
    const P = [0, 1, 2].map(k => [(u(idx[t + k]) - u0) * s, (v(idx[t + k]) - v0) * s]);
    const minx = Math.max(0, Math.floor(Math.min(P[0][0], P[1][0], P[2][0]))), maxx = Math.min(w - 1, Math.ceil(Math.max(P[0][0], P[1][0], P[2][0])));
    const miny = Math.max(0, Math.floor(Math.min(P[0][1], P[1][1], P[2][1]))), maxy = Math.min(h - 1, Math.ceil(Math.max(P[0][1], P[1][1], P[2][1])));
    const d = (P[1][1] - P[2][1]) * (P[0][0] - P[2][0]) + (P[2][0] - P[1][0]) * (P[0][1] - P[2][1]); if (Math.abs(d) < 1e-12) continue;
    for (let y = miny; y <= maxy; y++) for (let x = minx; x <= maxx; x++) {
      const px = x + 0.5, py = y + 0.5;
      const a = ((P[1][1] - P[2][1]) * (px - P[2][0]) + (P[2][0] - P[1][0]) * (py - P[2][1])) / d, b = ((P[2][1] - P[0][1]) * (px - P[2][0]) + (P[0][0] - P[2][0]) * (py - P[2][1])) / d;
      if (a >= -1e-6 && b >= -1e-6 && a + b <= 1 + 1e-6) m[y * w + x] = 1;
    }
  }
  return { mask: m, w, h };
}
const erode = (g, n) => { const o = new Uint8Array(n * n); for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) { const i = y * n + x; o[i] = g[i] && g[i - 1] && g[i + 1] && g[i - n] && g[i + n] ? 1 : 0; } return o; };
function biggestBlob(g, n) {
  const seen = new Uint8Array(n * n); let best = null;
  for (let s = 0; s < n * n; s++) {
    if (!g[s] || seen[s]) continue; const q = [s]; seen[s] = 1; let cnt = 0, sx = 0, sy = 0;
    while (q.length) { const i = q.pop(); cnt++; sx += i % n; sy += (i / n) | 0; for (const j of [i - 1, i + 1, i - n, i + n]) if (j >= 0 && j < n * n && g[j] && !seen[j] && Math.abs((j % n) - (i % n)) <= 1) { seen[j] = 1; q.push(j); } }
    if (!best || cnt > best.cnt) best = { cnt, cx: sx / cnt / n, cy: sy / cnt / n };
  }
  return best;
}
const where = (cx, cy) => { const h = cx < 0.36 ? 'left' : cx > 0.64 ? 'right' : ''; const v = cy < 0.36 ? 'top' : cy > 0.64 ? 'bottom' : ''; return [v, h].filter(Boolean).join(' ') || 'middle'; };
// picMask: w×h (1 = object). The model is turned around its up axis in 15° steps and placed into the picture's
// outline three ways (same height, same width, fit both) at nine anchor points, because a model that lacks a part has a
// smaller outline: stretching it to the picture would hide exactly the gap we look for. The best overlap wins; the
// biggest piece of the picture the model does not cover is reported with where it is.
function crop(mask, w, h) { let x0 = w, y0 = h, x1 = -1, y1 = -1; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (mask[y * w + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } return x1 < 0 ? null : { x0, y0, w: x1 - x0 + 1, h: y1 - y0 + 1 }; }
export function compareOutline(picMask, w, h, pos, idx, { warnPct = 6, steps = 24, erodeSteps = 1 } = {}) {
  const pb = crop(picMask, w, h); if (!pb) return { ok: false, reason: 'no object outline in the picture' };
  // picture outline in an N×N grid (letterboxed, keeps proportions)
  const kp = (N - 2) / Math.max(pb.w, pb.h), gw = pb.w * kp, gh = pb.h * kp, gx0 = (N - gw) / 2, gy0 = (N - gh) / 2;
  const pic = new Uint8Array(N * N); for (let gy = 0; gy < N; gy++) for (let gx = 0; gx < N; gx++) { const sx = Math.floor(pb.x0 + (gx + 0.5 - gx0) / kp), sy = Math.floor(pb.y0 + (gy + 0.5 - gy0) / kp); if (sx >= pb.x0 && sx < pb.x0 + pb.w && sy >= pb.y0 && sy < pb.y0 + pb.h && picMask[sy * w + sx]) pic[gy * N + gx] = 1; }
  const area = pic.reduce((a, b) => a + b, 0);
  let best = null; const mod = new Uint8Array(N * N);
  for (const elev of [0, 20, 35]) for (let st = 0; st < steps; st++) {
    const mm = modelMask(pos, idx, { deg: st * 360 / steps, elev }, 160); const mb = crop(mm.mask, mm.w, mm.h); if (!mb) continue;
    for (const k of [gh / mb.h, gw / mb.w, Math.min(gh / mb.h, gw / mb.w)]) for (const ax of [0, 0.5, 1]) for (const ay of [0, 0.5, 1]) {
      const ox = gx0 + ax * (gw - mb.w * k), oy = gy0 + ay * (gh - mb.h * k); let inter = 0, uni = 0;
      for (let gy = 0; gy < N; gy++) for (let gx = 0; gx < N; gx++) {
        const sx = Math.floor((gx + 0.5 - ox) / k), sy = Math.floor((gy + 0.5 - oy) / k);
        const v = sx >= 0 && sx < mb.w && sy >= 0 && sy < mb.h && mm.mask[(mb.y0 + sy) * mm.w + mb.x0 + sx] ? 1 : 0; mod[gy * N + gx] = v;
        const p = pic[gy * N + gx]; inter += p & v; uni += p | v;
      }
      const iou = uni ? inter / uni : 0; if (!best || iou > best.iou) best = { iou, deg: st * 360 / steps, elev, mod: mod.slice() };
    }
  }
  const miss = new Uint8Array(N * N); for (let i = 0; i < N * N; i++) miss[i] = pic[i] && !best.mod[i] ? 1 : 0;
  let em = miss; for (let e = 0; e < erodeSteps; e++) em = erode(em, N); // erosion: outline wobble is not a missing part
  const blob = biggestBlob(em, N);
  const missingPct = blob ? +(blob.cnt / area * 100).toFixed(1) : 0;
  const out = { ok: true, view: Math.round(best.deg) + '° around, ' + best.elev + '° from above', overlap: +(best.iou * 100).toFixed(0), missingPct, missingWhere: blob ? where((blob.cx * N - gx0) / gw, (blob.cy * N - gy0) / gh) : null };
  out.warn = missingPct >= warnPct;
  out.text = out.warn ? `Part of the object in the picture seems to be missing from the model (about ${missingPct} % of its outline, at the ${out.missingWhere}). Compare the model with the picture; another photo angle or another engine may get it.` : `The model's outline matches the picture (${out.overlap} % overlap, nothing big missing).`;
  return out;
}
