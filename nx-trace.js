// NEXORA 3D STUDIO version 8: ray traced (path traced) studio renders, worked out on the computer's processor.
// Light really bounces: reflections between parts, see-through glass that bends light, soft shadows and light
// spilling from one part onto another. Also a fast "closest point" search used by the cloth drape.
// Pure module: no browser APIs, so it runs inside a worker and can be tested on its own.
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const srgbToLin = c => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const linToSrgb = c => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
export const SRGB_LUT = (() => { const t = new Float32Array(256); for (let i = 0; i < 256; i++) t[i] = srgbToLin(i / 255); return t; })();
export const hexLin = h => [1, 3, 5].map(i => srgbToLin(parseInt(h.slice(i, i + 2), 16) / 255));

// ---------- bounding volume tree (binned surface-area split) ----------
// tri: 9 floats per triangle (world space). Returns the tree and the triangles in tree order.
export function buildBVH(tri) {
  const n = Math.floor(tri.length / 9);
  const cen = new Float32Array(n * 3), lo = new Float32Array(n * 3), hi = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) {
    const v0 = tri[i * 9 + a], v1 = tri[i * 9 + 3 + a], v2 = tri[i * 9 + 6 + a];
    const l = Math.min(v0, v1, v2), h = Math.max(v0, v1, v2); lo[i * 3 + a] = l; hi[i * 3 + a] = h; cen[i * 3 + a] = (l + h) / 2;
  }
  const ord = new Uint32Array(n); for (let i = 0; i < n; i++) ord[i] = i;
  const cap = Math.max(2, 2 * n); const box = new Float32Array(cap * 6), first = new Int32Array(cap), count = new Int32Array(cap);
  let used = 1; const BINS = 12; const bc = new Int32Array(BINS), bb = new Float32Array(BINS * 6), lA = new Float32Array(BINS), rA = new Float32Array(BINS);
  const area = (x0, y0, z0, x1, y1, z1) => { const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0; return dx < 0 ? 0 : 2 * (dx * dy + dy * dz + dz * dx); };
  const stack = [[0, 0, n]];
  while (stack.length) {
    const [node, s, e] = stack.pop();
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity, c0 = [Infinity, Infinity, Infinity], c1 = [-Infinity, -Infinity, -Infinity];
    for (let k = s; k < e; k++) { const t = ord[k];
      if (lo[t * 3] < x0) x0 = lo[t * 3]; if (lo[t * 3 + 1] < y0) y0 = lo[t * 3 + 1]; if (lo[t * 3 + 2] < z0) z0 = lo[t * 3 + 2];
      if (hi[t * 3] > x1) x1 = hi[t * 3]; if (hi[t * 3 + 1] > y1) y1 = hi[t * 3 + 1]; if (hi[t * 3 + 2] > z1) z1 = hi[t * 3 + 2];
      for (let a = 0; a < 3; a++) { const c = cen[t * 3 + a]; if (c < c0[a]) c0[a] = c; if (c > c1[a]) c1[a] = c; } }
    box.set([x0, y0, z0, x1, y1, z1], node * 6);
    const cnt = e - s;
    if (cnt <= 4) { first[node] = s; count[node] = cnt; continue; }
    // best split over the three axes
    let bestCost = Infinity, bestAxis = -1, bestBin = 0;
    for (let a = 0; a < 3; a++) {
      const ext = c1[a] - c0[a]; if (ext < 1e-9) continue;
      bc.fill(0); for (let b = 0; b < BINS; b++) { bb[b * 6] = bb[b * 6 + 1] = bb[b * 6 + 2] = Infinity; bb[b * 6 + 3] = bb[b * 6 + 4] = bb[b * 6 + 5] = -Infinity; }
      const k2 = BINS / ext;
      for (let k = s; k < e; k++) { const t = ord[k]; const b = Math.min(BINS - 1, ((cen[t * 3 + a] - c0[a]) * k2) | 0); bc[b]++;
        for (let q = 0; q < 3; q++) { if (lo[t * 3 + q] < bb[b * 6 + q]) bb[b * 6 + q] = lo[t * 3 + q]; if (hi[t * 3 + q] > bb[b * 6 + 3 + q]) bb[b * 6 + 3 + q] = hi[t * 3 + q]; } }
      let ax0 = Infinity, ay0 = Infinity, az0 = Infinity, ax1 = -Infinity, ay1 = -Infinity, az1 = -Infinity, ac = 0; const lc = new Int32Array(BINS);
      for (let b = 0; b < BINS - 1; b++) { if (bc[b]) { ax0 = Math.min(ax0, bb[b * 6]); ay0 = Math.min(ay0, bb[b * 6 + 1]); az0 = Math.min(az0, bb[b * 6 + 2]); ax1 = Math.max(ax1, bb[b * 6 + 3]); ay1 = Math.max(ay1, bb[b * 6 + 4]); az1 = Math.max(az1, bb[b * 6 + 5]); } ac += bc[b]; lc[b] = ac; lA[b] = area(ax0, ay0, az0, ax1, ay1, az1); }
      ax0 = ay0 = az0 = Infinity; ax1 = ay1 = az1 = -Infinity;
      for (let b = BINS - 1; b > 0; b--) { if (bc[b]) { ax0 = Math.min(ax0, bb[b * 6]); ay0 = Math.min(ay0, bb[b * 6 + 1]); az0 = Math.min(az0, bb[b * 6 + 2]); ax1 = Math.max(ax1, bb[b * 6 + 3]); ay1 = Math.max(ay1, bb[b * 6 + 4]); az1 = Math.max(az1, bb[b * 6 + 5]); } rA[b - 1] = area(ax0, ay0, az0, ax1, ay1, az1); }
      for (let b = 0; b < BINS - 1; b++) { const L = lc[b], R = cnt - L; if (!L || !R) continue; const cost = L * lA[b] + R * rA[b]; if (cost < bestCost) { bestCost = cost; bestAxis = a; bestBin = b; } }
    }
    let mid;
    if (bestAxis < 0 || bestCost >= cnt * area(x0, y0, z0, x1, y1, z1)) {
      if (cnt <= 12 || bestAxis < 0) {
        if (bestAxis < 0 && cnt > 12) { mid = s + (cnt >> 1); } else { first[node] = s; count[node] = cnt; continue; }
      }
    }
    if (mid === undefined) {
      const a = bestAxis, k2 = BINS / (c1[a] - c0[a]); let i = s, j = e - 1;
      while (i <= j) { const t = ord[i]; const b = Math.min(BINS - 1, ((cen[t * 3 + a] - c0[a]) * k2) | 0); if (b <= bestBin) i++; else { ord[i] = ord[j]; ord[j] = t; j--; } }
      mid = i; if (mid === s || mid === e) mid = s + (cnt >> 1);
    }
    const L = used++, R = used++; first[node] = L; count[node] = 0;
    stack.push([R, mid, e], [L, s, mid]);
  }
  // triangles in tree order, stored as corner + two edges for the hit test
  const T = new Float32Array(n * 9);
  for (let k = 0; k < n; k++) { const t = ord[k] * 9, o = k * 9;
    T[o] = tri[t]; T[o + 1] = tri[t + 1]; T[o + 2] = tri[t + 2];
    T[o + 3] = tri[t + 3] - tri[t]; T[o + 4] = tri[t + 4] - tri[t + 1]; T[o + 5] = tri[t + 5] - tri[t + 2];
    T[o + 6] = tri[t + 6] - tri[t]; T[o + 7] = tri[t + 7] - tri[t + 1]; T[o + 8] = tri[t + 8] - tri[t + 2]; }
  return { n, nodes: used, box: box.slice(0, used * 6), first: first.slice(0, used), count: count.slice(0, used), order: ord, T };
}

// closest hit along a ray; fills hit = {t, tri, u, v}; returns true if something was hit before tmax
export function makeTracer(B) {
  const { box, first, count, T } = B; const stack = new Int32Array(128);
  function slab(nd, ox, oy, oz, ix, iy, iz) {
    const b = nd * 6; let t0 = (box[b] - ox) * ix, t1 = (box[b + 3] - ox) * ix; let tn = t0 < t1 ? t0 : t1, tf = t0 < t1 ? t1 : t0;
    t0 = (box[b + 1] - oy) * iy; t1 = (box[b + 4] - oy) * iy; if (t0 > t1) { const s = t0; t0 = t1; t1 = s; } if (t0 > tn) tn = t0; if (t1 < tf) tf = t1;
    t0 = (box[b + 2] - oz) * iz; t1 = (box[b + 5] - oz) * iz; if (t0 > t1) { const s = t0; t0 = t1; t1 = s; } if (t0 > tn) tn = t0; if (t1 < tf) tf = t1;
    return tf >= tn && tf > 0 ? (tn > 0 ? tn : 0) : Infinity;
  }
  function intersect(ox, oy, oz, dx, dy, dz, tmax, hit) {
    const ix = 1 / dx, iy = 1 / dy, iz = 1 / dz; let sp = 0, node = 0, best = tmax, bt = -1, bu = 0, bv = 0;
    if (!B.n) return false;
    for (;;) {
      const c = count[node];
      if (c > 0) {
        const f = first[node];
        for (let k = f; k < f + c; k++) {
          const o = k * 9; const e1x = T[o + 3], e1y = T[o + 4], e1z = T[o + 5], e2x = T[o + 6], e2y = T[o + 7], e2z = T[o + 8];
          const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x; const det = e1x * px + e1y * py + e1z * pz;
          if (det > -1e-12 && det < 1e-12) continue; const inv = 1 / det;
          const tx = ox - T[o], ty = oy - T[o + 1], tz = oz - T[o + 2]; const u = (tx * px + ty * py + tz * pz) * inv; if (u < 0 || u > 1) continue;
          const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x; const v = (dx * qx + dy * qy + dz * qz) * inv; if (v < 0 || u + v > 1) continue;
          const t = (e2x * qx + e2y * qy + e2z * qz) * inv; if (t > 1e-4 && t < best) { best = t; bt = k; bu = u; bv = v; }
        }
        if (!sp) break; node = stack[--sp]; continue;
      }
      const L = first[node], R = L + 1;
      const tl = slab(L, ox, oy, oz, ix, iy, iz), tr = slab(R, ox, oy, oz, ix, iy, iz);
      if (tl < best) { if (tr < best) { if (tl < tr) { stack[sp++] = R; node = L; } else { stack[sp++] = L; node = R; } } else node = L; }
      else if (tr < best) node = R;
      else { if (!sp) break; node = stack[--sp]; }
    }
    if (bt < 0) return false;
    hit.t = best; hit.tri = bt; hit.u = bu; hit.v = bv; return true;
  }
  // closest point on the surface to p, within maxD; out = {d, x, y, z, tri}
  const cs = new Int32Array(128);
  function closest(px, py, pz, maxD, out) {
    let best2 = maxD * maxD, found = false, sp = 0, node = 0;
    if (!B.n) return false;
    const boxD2 = nd => { const b = nd * 6; let d = 0, q;
      q = px < box[b] ? box[b] - px : px > box[b + 3] ? px - box[b + 3] : 0; d += q * q;
      q = py < box[b + 1] ? box[b + 1] - py : py > box[b + 4] ? py - box[b + 4] : 0; d += q * q;
      q = pz < box[b + 2] ? box[b + 2] - pz : pz > box[b + 5] ? pz - box[b + 5] : 0; return d + q * q; };
    const r = [0, 0, 0];
    for (;;) {
      const c = count[node];
      if (c > 0) {
        for (let k = first[node]; k < first[node] + c; k++) { closestOnTri(T, k, px, py, pz, r); const dx = r[0] - px, dy = r[1] - py, dz = r[2] - pz; const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 < best2) { best2 = d2; found = true; out.x = r[0]; out.y = r[1]; out.z = r[2]; out.tri = k; } }
        if (!sp) break; node = cs[--sp]; continue;
      }
      const L = first[node], R = L + 1, dl = boxD2(L), dr = boxD2(R);
      if (dl < best2) { if (dr < best2) { if (dl < dr) { cs[sp++] = R; node = L; } else { cs[sp++] = L; node = R; } } else node = L; }
      else if (dr < best2) node = R;
      else { if (!sp) break; node = cs[--sp]; }
    }
    if (found) out.d = Math.sqrt(best2);
    return found;
  }
  return { intersect, closest };
}
// closest point on triangle k (corner + edges layout) to p (Ericson, Real-Time Collision Detection 5.1.5)
function closestOnTri(T, k, px, py, pz, r) {
  const o = k * 9; const ax = T[o], ay = T[o + 1], az = T[o + 2]; const abx = T[o + 3], aby = T[o + 4], abz = T[o + 5], acx = T[o + 6], acy = T[o + 7], acz = T[o + 8];
  const apx = px - ax, apy = py - ay, apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) { r[0] = ax; r[1] = ay; r[2] = az; return; }
  const bpx = apx - abx, bpy = apy - aby, bpz = apz - abz; const d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) { r[0] = ax + abx; r[1] = ay + aby; r[2] = az + abz; return; }
  const vc = d1 * d4 - d3 * d2; if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); r[0] = ax + abx * v; r[1] = ay + aby * v; r[2] = az + abz * v; return; }
  const cpx = apx - acx, cpy = apy - acy, cpz = apz - acz; const d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) { r[0] = ax + acx; r[1] = ay + acy; r[2] = az + acz; return; }
  const vb = d5 * d2 - d1 * d6; if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); r[0] = ax + acx * w; r[1] = ay + acy * w; r[2] = az + acz * w; return; }
  const va = d3 * d6 - d5 * d4; if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / (d4 - d3 + (d5 - d6)); r[0] = ax + abx + (acx - abx) * w; r[1] = ay + aby + (acy - aby) * w; r[2] = az + abz + (acz - abz) * w; return; }
  const den = 1 / (va + vb + vc); const v = vb * den, w = vc * den; r[0] = ax + abx * v + acx * w; r[1] = ay + aby * v + acy * w; r[2] = az + abz * v + acz * w;
}
// unit face normal of tree triangle k
export function triNormal(T, k, out) { const o = k * 9; let x = T[o + 4] * T[o + 8] - T[o + 5] * T[o + 7], y = T[o + 5] * T[o + 6] - T[o + 3] * T[o + 8], z = T[o + 3] * T[o + 7] - T[o + 4] * T[o + 6]; const l = Math.hypot(x, y, z) || 1; out[0] = x / l; out[1] = y / l; out[2] = z / l; return out; }

// ---------- scene ----------
// parts: [{ pos: Float32Array (world, 3 per corner, 3 corners per triangle), nrm, uv (2 per corner) | null, mat }]
// a material: { color: '#hex', metal, rough, trans, ior, clear, opacity, emit: [r,g,b] linear, map, rmap, bmap, bump }
// map: { w, h, data: RGBA bytes } colour picture (sRGB); rmap: roughness picture (grey); bmap: bump height picture (grey)
export const MAX_TRACE_TRIS = 3000000;
export function prepareScene(input) {
  let n = 0; for (const p of input.parts) n += p.pos.length / 9;
  if (n > MAX_TRACE_TRIS) throw new Error(`The scene has ${n.toLocaleString()} triangles; ray tracing takes up to ${MAX_TRACE_TRIS.toLocaleString()}.`);
  const tri = new Float32Array(n * 9), nrm = new Float32Array(n * 9), uv = new Float32Array(n * 6), mat = new Uint16Array(n), hasUV = new Uint8Array(n);
  let k = 0;
  input.parts.forEach((p, pi) => { const m = p.pos.length / 9; tri.set(p.pos, k * 9); if (p.nrm) nrm.set(p.nrm, k * 9); else faceNormals(p.pos, nrm, k); if (p.uv) { uv.set(p.uv, k * 6); hasUV.fill(1, k, k + m); } mat.fill(p.mat ?? pi, k, k + m); k += m; });
  const B = buildBVH(tri);
  const o = B.order; const N2 = new Float32Array(n * 9), U2 = new Float32Array(n * 6), M2 = new Uint16Array(n), H2 = new Uint8Array(n);
  for (let i = 0; i < n; i++) { const t = o[i]; N2.set(nrm.subarray(t * 9, t * 9 + 9), i * 9); U2.set(uv.subarray(t * 6, t * 6 + 6), i * 6); M2[i] = mat[t]; H2[i] = hasUV[t]; }
  const mats = input.mats.map(normMat);
  return { bvh: B, nrm: N2, uv: U2, mat: M2, hasUV: H2, mats, tan: tangents(B.T, U2, H2, n) };
}
function faceNormals(pos, out, k0) { const t = [0, 0, 0]; for (let i = 0; i < pos.length / 9; i++) { const o = i * 9; const e1 = [pos[o + 3] - pos[o], pos[o + 4] - pos[o + 1], pos[o + 5] - pos[o + 2]], e2 = [pos[o + 6] - pos[o], pos[o + 7] - pos[o + 1], pos[o + 8] - pos[o + 2]]; t[0] = e1[1] * e2[2] - e1[2] * e2[1]; t[1] = e1[2] * e2[0] - e1[0] * e2[2]; t[2] = e1[0] * e2[1] - e1[1] * e2[0]; const l = Math.hypot(...t) || 1; for (let c = 0; c < 3; c++) out.set([t[0] / l, t[1] / l, t[2] / l], (k0 + i) * 9 + c * 3); } }
// per-triangle surface directions for bump maps (the way the picture's x and y run on the surface)
function tangents(T, U, H, n) { const out = new Float32Array(n * 6);
  for (let i = 0; i < n; i++) { if (!H[i]) continue; const o = i * 9, u = i * 6; const du1 = U[u + 2] - U[u], dv1 = U[u + 3] - U[u + 1], du2 = U[u + 4] - U[u], dv2 = U[u + 5] - U[u + 1]; const det = du1 * dv2 - du2 * dv1; if (Math.abs(det) < 1e-12) continue; const r = 1 / det;
    for (let c = 0; c < 3; c++) { out[i * 6 + c] = (T[o + 3 + c] * dv2 - T[o + 6 + c] * dv1) * r; out[i * 6 + 3 + c] = (T[o + 6 + c] * du1 - T[o + 3 + c] * du2) * r; } }
  return out; }
function normMat(m) {
  const hex = typeof m.color === 'string' && /^#[0-9a-f]{6}$/i.test(m.color) ? m.color : '#cccccc';
  return { c: hexLin(hex), metal: clamp(+m.metal || 0, 0, 1), rough: clamp(m.rough ?? 0.5, 0.02, 1), trans: clamp(+m.trans || 0, 0, 1), ior: clamp(m.ior || 1.5, 1, 2.5), clear: clamp(+m.clear || 0, 0, 1), opacity: clamp(m.opacity ?? 1, 0, 1), emit: m.emit || null, sheen: clamp(+m.sheen || 0, 0, 1),
    map: m.map || null, rmap: m.rmap || null, bmap: m.bmap || null, bump: clamp(+m.bump || 0, 0, 1), texWhite: !!m.texWhite };
}
function tex(t, u, v, c) { // bilinear, repeating; c = channel offset, returns 0..1
  const x = (u - Math.floor(u)) * t.w - 0.5, y = (1 - (v - Math.floor(v))) * t.h - 0.5; const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const X0 = ((x0 % t.w) + t.w) % t.w, X1 = (X0 + 1) % t.w, Y0 = ((y0 % t.h) + t.h) % t.h, Y1 = (Y0 + 1) % t.h, d = t.data;
  const a = d[(Y0 * t.w + X0) * 4 + c], b = d[(Y0 * t.w + X1) * 4 + c], e = d[(Y1 * t.w + X0) * 4 + c], f = d[(Y1 * t.w + X1) * 4 + c];
  return ((a + (b - a) * fx) * (1 - fy) + (e + (f - e) * fx) * fy) / 255;
}
function texRGB(t, u, v, out) { const x = (u - Math.floor(u)) * t.w, y = (1 - (v - Math.floor(v))) * t.h; const X = Math.min(t.w - 1, x | 0), Y = Math.min(t.h - 1, y | 0); const i = (Y * t.w + X) * 4; out[0] = SRGB_LUT[t.data[i]]; out[1] = SRGB_LUT[t.data[i + 1]]; out[2] = SRGB_LUT[t.data[i + 2]]; }

// ---------- light ----------
// the built-in studio: a soft sky plus three round soft boxes (key, fill, rim) that show up in reflections
export const STUDIO_LIGHTS = [
  { dir: [-0.55, 0.72, 0.55], rad: 0.30, L: 9.0 },
  { dir: [0.8, 0.35, 0.55], rad: 0.42, L: 2.2 },
  { dir: [0.25, 0.55, -0.85], rad: 0.22, L: 7.0 },
];
export function makeEnv(spec = {}) {
  const ex = spec.exposure ?? 1;
  if (spec.hdr) return hdrEnv(spec.hdr, ex * (spec.hdrScale ?? 1));
  const lights = STUDIO_LIGHTS.map(l => { const d = l.dir, n = Math.hypot(...d); const cr = Math.cos(l.rad); const dd = d.map(v => v / n); return { d: dd, b: onb(dd[0], dd[1], dd[2]), cr, L: l.L * ex, sa: 2 * Math.PI * (1 - cr) }; });
  const pw = lights.map(l => l.L * l.sa); const tot = pw.reduce((a, b) => a + b, 0); const cdf = []; let acc = 0; for (const p of pw) { acc += p / tot; cdf.push(acc); }
  const sky = (dy, out) => { const t = clamp((dy + 0.08) / 1.08, 0, 1); const s = t * t * (3 - 2 * t); const g = (0.05 + 0.5 * s) * ex; out[0] = g; out[1] = g * 0.99; out[2] = g * 1.02; };
  return {
    kind: 'studio',
    // radiance seen along a direction; lights=false leaves out the soft boxes (they were already sampled)
    radiance(dx, dy, dz, lightsToo, out) { sky(dy, out); if (lightsToo) for (const l of lights) if (dx * l.d[0] + dy * l.d[1] + dz * l.d[2] > l.cr) { out[0] += l.L; out[1] += l.L; out[2] += l.L * 0.98; } },
    // picks a direction toward a soft box: returns pdf (per solid angle) and its radiance in out
    sample(r1, r2, r3, dir, out) {
      let i = 0; while (i < lights.length - 1 && r1 > cdf[i]) i++; const l = lights[i];
      const cosT = 1 - r2 * (1 - l.cr), sinT = Math.sqrt(Math.max(0, 1 - cosT * cosT)), ph = 2 * Math.PI * r3;
      const tx = l.b[0], ty = l.b[1], tz = l.b[2], bx = l.b[3], by = l.b[4], bz = l.b[5];
      dir[0] = tx * sinT * Math.cos(ph) + bx * sinT * Math.sin(ph) + l.d[0] * cosT; dir[1] = ty * sinT * Math.cos(ph) + by * sinT * Math.sin(ph) + l.d[1] * cosT; dir[2] = tz * sinT * Math.cos(ph) + bz * sinT * Math.sin(ph) + l.d[2] * cosT;
      let pdf = 0; for (let j = 0; j < lights.length; j++) { const q = lights[j]; if (dir[0] * q.d[0] + dir[1] * q.d[1] + dir[2] * q.d[2] > q.cr) { pdf += (cdf[j] - (j ? cdf[j - 1] : 0)) / q.sa; } }
      let L = 0; for (const q of lights) if (dir[0] * q.d[0] + dir[1] * q.d[1] + dir[2] * q.d[2] > q.cr) L += q.L;
      out[0] = L; out[1] = L; out[2] = L * 0.98; return pdf;
    },
  };
}
// hdr: { w, h, data: Float32Array RGB (3 per pixel, row 0 at the top) } in the same layout three.js uses for equirectangular maps
// shrink big maps (averaging), so sampling stays quick and the map is small to hand to the helpers
export function shrinkHDR(h, maxW = 1024) {
  let { w, h: H, data } = h; const k = Math.max(1, Math.ceil(w / maxW)); if (k === 1) return h;
  const w2 = Math.floor(w / k), h2 = Math.floor(H / k); const d2 = new Float32Array(w2 * h2 * 3); for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) for (let c = 0; c < 3; c++) { let s = 0; for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) s += data[((y * k + j) * w + x * k + i) * 3 + c]; d2[(y * w2 + x) * 3 + c] = s / (k * k); }
  return { w: w2, h: h2, data: d2 };
}
function hdrEnv(h0, ex) {
  const h = shrinkHDR(h0); let { w, h: H, data } = h;
  const pdfPix = new Float64Array(w * H), row = new Float64Array(H), cdfRow = new Float64Array(H), cdfCol = new Float64Array(w * H); let tot = 0;
  for (let y = 0; y < H; y++) { const el = (0.5 - (y + 0.5) / H) * Math.PI; const cw = Math.cos(el); let rs = 0; for (let x = 0; x < w; x++) { const i = y * w + x; const l = (data[i * 3] * 0.2126 + data[i * 3 + 1] * 0.7152 + data[i * 3 + 2] * 0.0722) * cw + 1e-6; pdfPix[i] = l; rs += l; cdfCol[i] = rs; } for (let x = 0; x < w; x++) cdfCol[y * w + x] /= rs; row[y] = rs; tot += rs; }
  let acc = 0; for (let y = 0; y < H; y++) { acc += row[y]; cdfRow[y] = acc / tot; }
  const find = (arr, off, len, r) => { let lo = 0, hi = len - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (arr[off + m] < r) lo = m + 1; else hi = m; } return lo; };
  const look = (dx, dy, dz) => { const u = Math.atan2(dz, dx) / (2 * Math.PI) + 0.5, v = Math.asin(clamp(dy, -1, 1)) / Math.PI + 0.5; const x = Math.min(w - 1, Math.max(0, Math.floor(u * w))), y = Math.min(H - 1, Math.max(0, Math.floor((1 - v) * H))); return y * w + x; };
  const pdfOf = (i) => { const y = (i / w) | 0; const el = (0.5 - (y + 0.5) / H) * Math.PI; const cw = Math.max(1e-4, Math.cos(el)); return (pdfPix[i] / tot) * w * H / (2 * Math.PI * Math.PI * cw); };
  return {
    kind: 'hdr', w, h: H,
    radiance(dx, dy, dz, lightsToo, out) { const i = look(dx, dy, dz); out[0] = data[i * 3] * ex; out[1] = data[i * 3 + 1] * ex; out[2] = data[i * 3 + 2] * ex; },
    sample(r1, r2, r3, dir, out) {
      const y = find(cdfRow, 0, H, r1), x = find(cdfCol, y * w, w, r2); const u = (x + r3) / w, v = 1 - (y + ((r3 * 7.13) % 1)) / H;
      const ph = (u - 0.5) * 2 * Math.PI, el = (v - 0.5) * Math.PI; dir[0] = Math.cos(el) * Math.cos(ph); dir[1] = Math.sin(el); dir[2] = Math.cos(el) * Math.sin(ph);
      const i = y * w + x; out[0] = data[i * 3] * ex; out[1] = data[i * 3 + 1] * ex; out[2] = data[i * 3 + 2] * ex; return pdfOf(i);
    },
  };
}
function onb(nx, ny, nz, o = new Float64Array(6)) { const s = nz >= 0 ? 1 : -1, a = -1 / (s + nz), b = nx * ny * a; o[0] = 1 + s * nx * nx * a; o[1] = s * b; o[2] = -s * nx; o[3] = b; o[4] = s + ny * ny * a; o[5] = -ny; return o; }

// ---------- the renderer ----------
// cam: { pos, fwd, right, up (unit vectors), tanY (tan of half the vertical view angle), aspect, lens (radius, mm), focus (mm) }
// floor: { y, albedo: [r,g,b] linear } (a shadow catcher under the model) or null
// Renders rows y0..y1 (exclusive) of a W x H picture with spp samples per pixel. Returns sums for finish().
export function renderRows(S, env, cam, floor, W, H, y0, y1, spp, opt = {}, onRow) {
  const { intersect } = makeTracer(S.bvh); const T = S.bvh.T; const maxDepth = opt.depth ?? 7; const clampL = opt.clamp ?? 24;
  const rows = y1 - y0, np = rows * W;
  const gcnt = new Float32Array(np), col = new Float32Array(np * 3), lum2 = new Float32Array(np), alpha = new Float32Array(np), alb = new Float32Array(np * 3), nor = new Float32Array(np * 3), dep = new Float32Array(np), shA = new Float32Array(np), shB = new Float32Array(np);
  const hit = { t: 0, tri: 0, u: 0, v: 0 }, sh = { t: 0, tri: 0, u: 0, v: 0 };
  const E = new Float64Array(3), dir = new Float64Array(3), tc = new Float64Array(3), OB = new Float64Array(6), VH = new Float64Array(3);
  const seed0 = (opt.seed ?? 1) >>> 0;
  let state = 1;
  const rnd = () => { state ^= state << 13; state ^= state >>> 17; state ^= state << 5; return (state >>> 0) / 4294967296; };
  // how much light gets through to a point along dir (glass lets some through, tinted)
  function transmit(ox, oy, oz, dx, dy, dz, tmax, out) {
    out[0] = out[1] = out[2] = 1;
    for (let k = 0; k < 8; k++) {
      if (!intersect(ox, oy, oz, dx, dy, dz, tmax, sh)) return true;
      const m = S.mats[S.mat[sh.tri]]; const pass = m.trans > 0 ? m.trans * 0.92 : 1 - m.opacity;
      if (pass <= 0.01) return false;
      if (m.trans > 0) { out[0] *= pass * Math.sqrt(m.c[0]); out[1] *= pass * Math.sqrt(m.c[1]); out[2] *= pass * Math.sqrt(m.c[2]); } else { out[0] *= pass; out[1] *= pass; out[2] *= pass; }
      ox += dx * sh.t; oy += dy * sh.t; oz += dz * sh.t; tmax -= sh.t; if (tmax <= 1e-3) return true;
      ox += dx * 1e-3; oy += dy * 1e-3; oz += dz * 1e-3;
    }
    return true;
  }
  const fy = floor ? floor.y : -1e30;
  for (let py = y0; py < y1; py++) {
    for (let px = 0; px < W; px++) {
      const pi = (py - y0) * W + px;
      state = (Math.imul(py * 9781 + px * 6271 + 1, 2654435761) ^ Math.imul(seed0 + 7, 40503)) >>> 0 || 1; for (let w = 0; w < 4; w++) rnd();
      for (let s = 0; s < spp; s++) {
        // a ray from the camera through a random spot of this pixel (and of the lens, for depth of field)
        const sx = ((px + rnd()) / W * 2 - 1) * cam.tanY * cam.aspect, sy = (1 - (py + rnd()) / H * 2) * cam.tanY;
        let dx = cam.fwd[0] + cam.right[0] * sx + cam.up[0] * sy, dy = cam.fwd[1] + cam.right[1] * sx + cam.up[1] * sy, dz = cam.fwd[2] + cam.right[2] * sx + cam.up[2] * sy;
        let ox = cam.pos[0], oy = cam.pos[1], oz = cam.pos[2];
        if (cam.lens > 0) {
          const fx = ox + dx * cam.focus, fyy = oy + dy * cam.focus, fz = oz + dz * cam.focus; const r = Math.sqrt(rnd()) * cam.lens, a = 2 * Math.PI * rnd();
          ox += cam.right[0] * r * Math.cos(a) + cam.up[0] * r * Math.sin(a); oy += cam.right[1] * r * Math.cos(a) + cam.up[1] * r * Math.sin(a); oz += cam.right[2] * r * Math.cos(a) + cam.up[2] * r * Math.sin(a);
          dx = fx - ox; dy = fyy - oy; dz = fz - oz;
        }
        let l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l;
        let tr = 1, tg = 1, tb = 1, rr = 0, rg = 0, rb = 0; let lastDiffuse = false; let primary = true; let gotAlpha = 0; let gOpen = true, gDist = 0;
        for (let depth = 0; depth < maxDepth; depth++) {
          const hitModel = intersect(ox, oy, oz, dx, dy, dz, 1e9, hit);
          const tFloor = floor && dy < -1e-6 ? (fy - oy) / dy : Infinity;
          if (floor && tFloor > 1e-4 && (!hitModel || tFloor < hit.t)) {
            // the floor: on the first ray it only records how much shadow falls here; later it is a plain matte surface
            const hx = ox + dx * tFloor, hy = fy + 1e-3, hz = oz + dz * tFloor;
            if (primary) {
              // shadow catcher: compare light that reaches this spot with and without the model in the way
              for (let k = 0; k < 1; k++) {
                const pdf = env.sample(rnd(), rnd(), rnd(), dir, E); let cw;
                if (dir[1] > 0 && pdf > 0) { cw = dir[1] * (E[0] + E[1] + E[2]) / pdf; const ok = transmit(hx, hy, hz, dir[0], dir[1], dir[2], 1e9, tc); shA[pi] += cw; shB[pi] += ok ? cw * (tc[0] + tc[1] + tc[2]) / 3 : 0; }
                // sky part too, by cosine sampling (soft contact shadows)
                const u1 = rnd(), u2 = rnd(), r = Math.sqrt(u1), ph = 2 * Math.PI * u2; const ddx = r * Math.cos(ph), ddz = r * Math.sin(ph), ddy = Math.sqrt(Math.max(0, 1 - u1));
                env.radiance(ddx, ddy, ddz, false, E); cw = (E[0] + E[1] + E[2]) * Math.PI; const ok2 = transmit(hx, hy, hz, ddx, ddy, ddz, 1e9, tc); shA[pi] += cw; shB[pi] += ok2 ? cw * (tc[0] + tc[1] + tc[2]) / 3 : 0;
              }
              dep[pi] += tFloor; nor[pi * 3 + 1] += 1;
              break;
            }
            const al = floor.albedo;
            if (gOpen) { gOpen = false; gcnt[pi]++; alb[pi * 3] += al[0] * tr; alb[pi * 3 + 1] += al[1] * tg; alb[pi * 3 + 2] += al[2] * tb; nor[pi * 3 + 1] += 1; dep[pi] += gDist + tFloor; }
            // direct light on the floor
            const pdf = env.sample(rnd(), rnd(), rnd(), dir, E);
            if (dir[1] > 0 && pdf > 0 && transmit(hx, hy, hz, dir[0], dir[1], dir[2], 1e9, tc)) { const k = dir[1] / (Math.PI * pdf); rr += tr * al[0] * E[0] * tc[0] * k; rg += tg * al[1] * E[1] * tc[1] * k; rb += tb * al[2] * E[2] * tc[2] * k; }
            tr *= al[0]; tg *= al[1]; tb *= al[2];
            const u1 = rnd(), u2 = rnd(), r = Math.sqrt(u1), ph = 2 * Math.PI * u2; dx = r * Math.cos(ph); dz = r * Math.sin(ph); dy = Math.sqrt(Math.max(0, 1 - u1));
            ox = hx; oy = hy; oz = hz; lastDiffuse = true;
          } else if (!hitModel) {
            env.radiance(dx, dy, dz, !lastDiffuse, E);
            if (gOpen && !primary) { gOpen = false; gcnt[pi]++; alb[pi * 3] += tr; alb[pi * 3 + 1] += tg; alb[pi * 3 + 2] += tb; nor[pi * 3] += dx; nor[pi * 3 + 1] += dy; nor[pi * 3 + 2] += dz; dep[pi] += 1e4; }
            if (!primary) { rr += tr * E[0]; rg += tg * E[1]; rb += tb * E[2]; }
            break;
          } else {
            const k = hit.tri, m = S.mats[S.mat[k]]; const u = hit.u, v = hit.v, w0 = 1 - u - v;
            const hx = ox + dx * hit.t, hy = oy + dy * hit.t, hz = oz + dz * hit.t;
            const o9 = k * 9; let gx = T[o9 + 4] * T[o9 + 8] - T[o9 + 5] * T[o9 + 7], gy = T[o9 + 5] * T[o9 + 6] - T[o9 + 3] * T[o9 + 8], gz = T[o9 + 3] * T[o9 + 7] - T[o9 + 4] * T[o9 + 6]; l = Math.hypot(gx, gy, gz) || 1; gx /= l; gy /= l; gz /= l;
            const N = S.nrm; let nx = N[o9] * w0 + N[o9 + 3] * u + N[o9 + 6] * v, ny = N[o9 + 1] * w0 + N[o9 + 4] * u + N[o9 + 7] * v, nz = N[o9 + 2] * w0 + N[o9 + 5] * u + N[o9 + 8] * v; l = Math.hypot(nx, ny, nz); if (l > 0) { nx /= l; ny /= l; nz /= l; } else { nx = gx; ny = gy; nz = gz; }
            const front = dx * gx + dy * gy + dz * gz < 0;
            if (nx * gx + ny * gy + nz * gz < 0) { nx = -nx; ny = -ny; nz = -nz; }
            if (!front) { gx = -gx; gy = -gy; gz = -gz; nx = -nx; ny = -ny; nz = -nz; }
            // picture colour, roughness picture and bumps
            let cr = m.c[0], cg = m.c[1], cb = m.c[2], rough = m.rough;
            if (S.hasUV[k] && (m.map || m.rmap || m.bmap)) {
              const U = S.uv, q = k * 6; const tu = U[q] * w0 + U[q + 2] * u + U[q + 4] * v, tv = U[q + 1] * w0 + U[q + 3] * u + U[q + 5] * v;
              if (m.map) { texRGB(m.map, tu, tv, tc); if (m.texWhite) { cr = tc[0]; cg = tc[1]; cb = tc[2]; } else { cr *= tc[0]; cg *= tc[1]; cb *= tc[2]; } }
              if (m.rmap) rough = clamp(rough * 2 * tex(m.rmap, tu, tv, 0), 0.02, 1);
              if (m.bmap && m.bump > 0) {
                const e = 1 / Math.max(m.bmap.w, m.bmap.h); const h0 = tex(m.bmap, tu, tv, 0), hu = tex(m.bmap, tu + e, tv, 0), hv = tex(m.bmap, tu, tv + e, 0);
                const ta = S.tan; const s = (front ? 1 : -1);
                // turn the slope of the height picture into a tilt of the normal (scaled to roughly 1 mm of height)
                const su = (hu - h0) / e, sv = (hv - h0) / e; let txx = ta[k * 6], tyy = ta[k * 6 + 1], tzz = ta[k * 6 + 2], bxx = ta[k * 6 + 3], byy = ta[k * 6 + 4], bzz = ta[k * 6 + 5];
                const lt = txx * txx + tyy * tyy + tzz * tzz, lb = bxx * bxx + byy * byy + bzz * bzz;
                if (lt > 1e-12 && lb > 1e-12) { const amp = m.bump * 1.2; const a1 = amp * su / lt, a2 = amp * sv / lb;
                  nx -= s * (txx * a1 + bxx * a2); ny -= s * (tyy * a1 + byy * a2); nz -= s * (tzz * a1 + bzz * a2); l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
                  if (nx * gx + ny * gy + nz * gz < 0.05) { nx = gx; ny = gy; nz = gz; } }
              }
            }
            if (primary) gotAlpha = 1;
            gDist += hit.t;
            // guides for the speckle filter: shiny glass and mirror metal pass them on to what they show
            if (gOpen && !((m.trans > 0.5 || (m.metal > 0.5 && rough < 0.35)) && depth < 4)) { gOpen = false; gcnt[pi]++; alb[pi * 3] += cr * tr; alb[pi * 3 + 1] += cg * tg; alb[pi * 3 + 2] += cb * tb; nor[pi * 3] += nx; nor[pi * 3 + 1] += ny; nor[pi * 3 + 2] += nz; dep[pi] += gDist; }
            if (m.emit) { rr += tr * m.emit[0]; rg += tg * m.emit[1]; rb += tb * m.emit[2]; }
            // see-through (opacity below 1): the ray carries on through
            if (m.opacity < 1 && rnd() > m.opacity) { ox = hx + dx * 1e-3; oy = hy + dy * 1e-3; oz = hz + dz * 1e-3; primary = false; continue; }
            const vx = -dx, vy = -dy, vz = -dz; const cosV = Math.max(1e-4, nx * vx + ny * vy + nz * vz);
            onb(nx, ny, nz, OB); const ax = OB[0], ay = OB[1], az = OB[2], bx = OB[3], by = OB[4], bz = OB[5];
            const lvx = vx * ax + vy * ay + vz * az, lvy = vx * bx + vy * by + vz * bz, lvz = vx * nx + vy * ny + vz * nz;
            const r1 = rnd();
            let pdone = false;
            if (m.trans > 0 && r1 < m.trans) {
              // glass: reflect or bend through, chosen by the Fresnel amount
              let hnx = nx, hny = ny, hnz = nz;
              if (rough > 0.08) { const a2 = rough * rough; const h = vndf(lvx, lvy, lvz, a2, rnd(), rnd(), VH); hnx = ax * h[0] + bx * h[1] + nx * h[2]; hny = ay * h[0] + by * h[1] + ny * h[2]; hnz = az * h[0] + bz * h[1] + nz * h[2]; }
              const eta = front ? 1 / m.ior : m.ior; const ci = clamp(vx * hnx + vy * hny + vz * hnz, 0, 1); const s2 = eta * eta * (1 - ci * ci);
              const F = s2 >= 1 ? 1 : fresnelD(ci, Math.sqrt(1 - s2), eta);
              const refl = rnd() < F; if (gOpen && (refl ? F < 0.5 : F >= 0.5)) gOpen = false;
              if (refl) { const d2 = 2 * ci; dx = d2 * hnx - vx; dy = d2 * hny - vy; dz = d2 * hnz - vz; ox = hx + gx * 1e-3; oy = hy + gy * 1e-3; oz = hz + gz * 1e-3; }
              else { const ct = Math.sqrt(1 - s2); dx = -vx * eta + (eta * ci - ct) * hnx; dy = -vy * eta + (eta * ci - ct) * hny; dz = -vz * eta + (eta * ci - ct) * hnz; ox = hx - gx * 1e-3; oy = hy - gy * 1e-3; oz = hz - gz * 1e-3; const t3 = Math.sqrt; tr *= t3(cr); tg *= t3(cg); tb *= t3(cb); }
              l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l; lastDiffuse = false; pdone = true;
            }
            if (!pdone) {
              // clear coat: a thin shiny layer on top
              const Fc = m.clear * schlick(cosV, 0.04);
              if (m.clear > 0 && rnd() < Fc * 2.5) {
                const d2 = 2 * cosV; let rx = d2 * nx - vx, ry = d2 * ny - vy, rz = d2 * nz - vz; const h = vndf(lvx, lvy, lvz, 0.004, rnd(), rnd(), VH);
                const hx2 = ax * h[0] + bx * h[1] + nx * h[2], hy2 = ay * h[0] + by * h[1] + ny * h[2], hz2 = az * h[0] + bz * h[1] + nz * h[2]; const vh = vx * hx2 + vy * hy2 + vz * hz2; rx = 2 * vh * hx2 - vx; ry = 2 * vh * hy2 - vy; rz = 2 * vh * hz2 - vz;
                { const rg2 = rx * gx + ry * gy + rz * gz; if (rg2 <= 0) { rx -= 2 * rg2 * gx; ry -= 2 * rg2 * gy; rz -= 2 * rg2 * gz; } }
                const pc = Math.min(1, Fc * 2.5); const wgt = Fc / pc; tr *= wgt; tg *= wgt; tb *= wgt; dx = rx; dy = ry; dz = rz; ox = hx + gx * 1e-3; oy = hy + gy * 1e-3; oz = hz + gz * 1e-3; lastDiffuse = false;
              } else {
                const pcl = m.clear > 0 ? 1 - Math.min(1, Fc * 2.5) : 1; const cw = m.clear > 0 ? (1 - Fc) / pcl : 1; tr *= cw; tg *= cw; tb *= cw;
                // base: metal or a dielectric (plastic, PLA, paint) with a GGX shine on top of a matte layer
                const F0r = 0.04 + (cr - 0.04) * m.metal, F0g = 0.04 + (cg - 0.04) * m.metal, F0b = 0.04 + (cb - 0.04) * m.metal;
                const Fv = schlick(cosV, 0.04); const ps = m.metal + (1 - m.metal) * clamp(Fv * (rough < 0.3 ? 2.2 : 1.4) + 0.06, 0.06, 0.6);
                if (rnd() < ps) {
                  const a2 = Math.max(0.0005, rough * rough); const h = vndf(lvx, lvy, lvz, a2, rnd(), rnd(), VH);
                  const hx2 = ax * h[0] + bx * h[1] + nx * h[2], hy2 = ay * h[0] + by * h[1] + ny * h[2], hz2 = az * h[0] + bz * h[1] + nz * h[2]; const vh = clamp(vx * hx2 + vy * hy2 + vz * hz2, 0, 1);
                  let rx = 2 * vh * hx2 - vx, ry = 2 * vh * hy2 - vy, rz = 2 * vh * hz2 - vz;
                  // a bounce that would go into the surface (smoothed normals near sharp edges) is mirrored back out
                  const rg2 = rx * gx + ry * gy + rz * gz; if (rg2 <= 0) { rx -= 2 * rg2 * gx; ry -= 2 * rg2 * gy; rz -= 2 * rg2 * gz; }
                  const nl = Math.max(1e-3, rx * nx + ry * ny + rz * nz);
                  const g1 = 2 * nl / (nl + Math.sqrt(a2 + (1 - a2) * nl * nl)); const f5 = Math.pow(1 - vh, 5);
                  tr *= (F0r + (1 - F0r) * f5) * g1 / ps; tg *= (F0g + (1 - F0g) * f5) * g1 / ps; tb *= (F0b + (1 - F0b) * f5) * g1 / ps;
                  dx = rx; dy = ry; dz = rz; ox = hx + gx * 1e-3; oy = hy + gy * 1e-3; oz = hz + gz * 1e-3; lastDiffuse = false;
                } else {
                  const kd = (1 - m.metal) / (1 - ps) * (1 - Fv * 0.5); const sh2 = m.sheen * 0.25 * Math.pow(1 - cosV, 4);
                  tr *= cr * kd + sh2; tg *= cg * kd + sh2; tb *= cb * kd + sh2;
                  ox = hx + gx * 1e-3; oy = hy + gy * 1e-3; oz = hz + gz * 1e-3;
                  // light straight from the soft boxes / bright parts of the map
                  const pdf = env.sample(rnd(), rnd(), rnd(), dir, E); const nd = dir[0] * nx + dir[1] * ny + dir[2] * nz;
                  if (pdf > 0 && nd > 0 && dir[0] * gx + dir[1] * gy + dir[2] * gz > 0 && transmit(ox, oy, oz, dir[0], dir[1], dir[2], 1e9, tc)) {
                    const kk = nd / (Math.PI * pdf); let a = tr * E[0] * tc[0] * kk, b = tg * E[1] * tc[1] * kk, c = tb * E[2] * tc[2] * kk;
                    if (depth > 0) { const mx = Math.max(a, b, c); if (mx > clampL) { a *= clampL / mx; b *= clampL / mx; c *= clampL / mx; } }
                    rr += a; rg += b; rb += c;
                  }
                  const u1 = rnd(), u2 = rnd(), r = Math.sqrt(u1), ph = 2 * Math.PI * u2; const lx = r * Math.cos(ph), ly = r * Math.sin(ph), lz = Math.sqrt(Math.max(0, 1 - u1));
                  dx = ax * lx + bx * ly + nx * lz; dy = ay * lx + by * ly + ny * lz; dz = az * lx + bz * ly + nz * lz;
                  { const dg = dx * gx + dy * gy + dz * gz; if (dg <= 0) { dx -= 2 * dg * gx; dy -= 2 * dg * gy; dz -= 2 * dg * gz; } }
                  lastDiffuse = true;
                }
              }
            }
          }
          primary = false;
          // stop paths that carry almost nothing (Russian roulette)
          if (depth >= 3) { const p = Math.min(0.95, Math.max(tr, tg, tb)); if (rnd() > p) break; tr /= p; tg /= p; tb /= p; }
        }
        // keep stray bright specks down
        const mx = Math.max(rr, rg, rb); if (mx > clampL * 2) { const s2 = clampL * 2 / mx; rr *= s2; rg *= s2; rb *= s2; }
        col[pi * 3] += rr; col[pi * 3 + 1] += rg; col[pi * 3 + 2] += rb; const lu = rr * 0.2126 + rg * 0.7152 + rb * 0.0722; lum2[pi] += lu * lu; alpha[pi] += gotAlpha;
        if (s === 7 && spp > 12 && alpha[pi] === 0 && (shA[pi] === 0 || shB[pi] >= shA[pi] * 0.9995)) break;
      }
    }
    if (onRow) onRow(py);
  }
  return { y0, y1, W, spp, gcnt, col, lum2, alpha, alb, nor, dep, shA, shB };
}
function schlick(c, f0) { const m = 1 - c; return f0 + (1 - f0) * m * m * m * m * m; }
function fresnelD(ci, ct, eta) { const rs = (eta * ci - ct) / (eta * ci + ct), rp = (ci - eta * ct) / (ci + eta * ct); return 0.5 * (rs * rs + rp * rp); }
// visible-normal GGX sampling (Heitz 2018); view direction in the local frame (z = normal), al = alpha (roughness squared)
function vndf(vx, vy, vz, al, u1, u2, o) {
  let hx = al * vx, hy = al * vy, hz = vz; let l = Math.hypot(hx, hy, hz); hx /= l; hy /= l; hz /= l;
  const lsq = hx * hx + hy * hy; let t1x = 1, t1y = 0; if (lsq > 0) { const il = 1 / Math.sqrt(lsq); t1x = -hy * il; t1y = hx * il; }
  const t2x = -hz * t1y, t2y = hz * t1x, t2z = hx * t1y - hy * t1x; // cross(Vh, T1), T1 has no z
  const r = Math.sqrt(u1), ph = 2 * Math.PI * u2; const a = r * Math.cos(ph); let b = r * Math.sin(ph); const s = 0.5 * (1 + hz); b = (1 - s) * Math.sqrt(Math.max(0, 1 - a * a)) + s * b;
  const c = Math.sqrt(Math.max(0, 1 - a * a - b * b));
  let nx = a * t1x + b * t2x + c * hx, ny = a * t1y + b * t2y + c * hy, nz = b * t2z + c * hz;
  nx *= al; ny *= al; nz = Math.max(1e-6, nz); l = Math.hypot(nx, ny, nz);
  o[0] = nx / l; o[1] = ny / l; o[2] = nz / l; return o;
}

// ---------- after the samples: join the strips, clean the speckle, tone map, put it on the background ----------
export function joinRows(parts, W, H) {
  const np = W * H; const out = { W, H, spp: parts[0]?.spp || 1, gcnt: new Float32Array(np), col: new Float32Array(np * 3), lum2: new Float32Array(np), alpha: new Float32Array(np), alb: new Float32Array(np * 3), nor: new Float32Array(np * 3), dep: new Float32Array(np), shA: new Float32Array(np), shB: new Float32Array(np) };
  for (const p of parts) { const o = p.y0 * W; out.gcnt.set(p.gcnt, o); out.col.set(p.col, o * 3); out.lum2.set(p.lum2, o); out.alpha.set(p.alpha, o); out.alb.set(p.alb, o * 3); out.nor.set(p.nor, o * 3); out.dep.set(p.dep, o); out.shA.set(p.shA, o); out.shB.set(p.shB, o); }
  return out;
}
// edge-aware smoothing (a-trous wavelet filter guided by surface direction, distance and colour)
export function denoise(R, passes = 5) {
  const { W, H, spp } = R; const np = W * H;
  const a = R.alpha; const illum = new Float32Array(np * 3), albN = new Float32Array(np * 3), nrm = new Float32Array(np * 3), dep = new Float32Array(np), varL = new Float32Array(np);
  for (let i = 0; i < np; i++) {
    const hits = a[i]; const ns = Math.max(1, hits); const gc = R.gcnt[i];
    for (let c = 0; c < 3; c++) albN[i * 3 + c] = hits && gc ? Math.max(0.02, R.alb[i * 3 + c] / gc) : 1;
    const ln = Math.hypot(R.nor[i * 3], R.nor[i * 3 + 1], R.nor[i * 3 + 2]) || 1; for (let c = 0; c < 3; c++) nrm[i * 3 + c] = R.nor[i * 3 + c] / ln;
    dep[i] = hits ? (gc ? R.dep[i] / gc : 1e4) : R.dep[i] / spp;
    for (let c = 0; c < 3; c++) illum[i * 3 + c] = R.col[i * 3 + c] / ns / albN[i * 3 + c];
    const m = (R.col[i * 3] * 0.2126 + R.col[i * 3 + 1] * 0.7152 + R.col[i * 3 + 2] * 0.0722) / spp; varL[i] = Math.max(0, R.lum2[i] / spp - m * m) / spp;
  }
  { const v2 = new Float32Array(np); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0, w = 0; for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) { const xx = x + k, yy = y + j; if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue; s += varL[yy * W + xx]; w++; } v2[y * W + x] = s / w; } varL.set(v2); }
  let src = illum, dst = new Float32Array(np * 3); const K = [1 / 16, 1 / 4, 3 / 8, 1 / 4, 1 / 16];
  for (let it = 0; it < passes; it++) {
    const step = 1 << it;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x; if (!a[i]) { dst[i * 3] = src[i * 3]; dst[i * 3 + 1] = src[i * 3 + 1]; dst[i * 3 + 2] = src[i * 3 + 2]; continue; }
      const li = src[i * 3] * 0.2126 + src[i * 3 + 1] * 0.7152 + src[i * 3 + 2] * 0.0722; const sl = 4 * Math.sqrt(varL[i]) / Math.max(0.05, (albN[i * 3] + albN[i * 3 + 1] + albN[i * 3 + 2]) / 3) + 0.02 / (it + 1); const di = dep[i];
      let sr = 0, sg = 0, sb = 0, sw = 0;
      for (let j = -2; j <= 2; j++) { const yy = y + j * step; if (yy < 0 || yy >= H) continue;
        for (let k = -2; k <= 2; k++) { const xx = x + k * step; if (xx < 0 || xx >= W) continue; const q = yy * W + xx; if (!a[q]) continue;
          const nd = nrm[i * 3] * nrm[q * 3] + nrm[i * 3 + 1] * nrm[q * 3 + 1] + nrm[i * 3 + 2] * nrm[q * 3 + 2]; if (nd < 0.5) continue;
          const wn = Math.pow(nd, 64); const wd = Math.exp(-Math.abs(dep[q] - di) / (0.01 * di * step + 1e-3));
          const lq = src[q * 3] * 0.2126 + src[q * 3 + 1] * 0.7152 + src[q * 3 + 2] * 0.0722; const wl = Math.exp(-Math.abs(lq - li) / (sl * (1 + li)));
          const w = K[j + 2] * K[k + 2] * wn * wd * wl; sr += src[q * 3] * w; sg += src[q * 3 + 1] * w; sb += src[q * 3 + 2] * w; sw += w; }
      }
      if (sw > 0) { dst[i * 3] = sr / sw; dst[i * 3 + 1] = sg / sw; dst[i * 3 + 2] = sb / sw; } else { dst[i * 3] = src[i * 3]; dst[i * 3 + 1] = src[i * 3 + 1]; dst[i * 3 + 2] = src[i * 3 + 2]; }
    }
    const t = src; src = dst; dst = t === illum ? new Float32Array(np * 3) : t;
  }
  const col = new Float32Array(np * 3); for (let i = 0; i < np; i++) for (let c = 0; c < 3; c++) col[i * 3 + c] = src[i * 3 + c] * albN[i * 3 + c] * Math.max(1, a[i]);
  // the floor shadow: blur a little where neighbours sit at a similar distance
  const sh = new Float32Array(np); for (let i = 0; i < np; i++) sh[i] = R.shA[i] > 0 ? 1 - R.shB[i] / R.shA[i] : 0;
  const rad = Math.max(2, Math.round(W / 220)); const sh2 = new Float32Array(np), tmp = new Float32Array(np);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (R.shA[i] <= 0) continue; let s = 0, w = 0; for (let k = -rad; k <= rad; k++) { const xx = x + k; if (xx < 0 || xx >= W) continue; const q = y * W + xx; if (R.shA[q] <= 0) continue; s += sh[q]; w++; } tmp[i] = s / w; }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (R.shA[i] <= 0) continue; let s = 0, w = 0; for (let j = -rad; j <= rad; j++) { const yy = y + j; if (yy < 0 || yy >= H) continue; const q = yy * W + x; if (R.shA[q] <= 0) continue; s += tmp[q]; w++; } sh2[i] = s / w; }
  return { ...R, col, shadow: sh2 };
}
// Khronos PBR Neutral tone curve (the same maths the viewport uses in version 11), then a saturation lift
export function neutralTone(rgb, ex = 1, sat = 1) {
  let [r, g, b] = rgb.map(v => Math.max(0, v * ex)); const x = Math.min(r, g, b); const off = x < 0.08 ? x - 6.25 * x * x : 0.04; r -= off; g -= off; b -= off;
  const peak = Math.max(r, g, b); const S = 0.76;
  if (peak >= S) { const d = 1 - S; const np = 1 - d * d / (peak + d - S); const k = np / peak; r *= k; g *= k; b *= k; const t = 1 - 1 / (0.15 * (peak - np) + 1); r += (np - r) * t; g += (np - g) * t; b += (np - b) * t; }
  if (sat !== 1) { const L = 0.2126 * r + 0.7152 * g + 0.0722 * b; r = L + (r - L) * sat; g = L + (g - L) * sat; b = L + (b - L) * sat; }
  return [clamp(r, 0, 1), clamp(g, 0, 1), clamp(b, 0, 1)];
}
// ACES filmic tone curve (the same fit three.js uses) or the neutral curve, then sRGB; composites over the background
// bg: [inner '#hex', outer '#hex'] (radial gradient like the studio render) or null for a transparent picture
export function finish(R, opt = {}) {
  const { W, H, spp } = R; const np = W * H; const out = new Uint8ClampedArray(np * 4); const ex = opt.exposure ?? 1; const sk = opt.shadow ?? 0.75;
  const FH = opt.fullH || H, yOff = opt.yOff || 0;
  const bg = opt.bg ? [opt.bg[0], opt.bg[1]].map(h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16))) : null; const cx = W / 2, cy = FH * 0.42 - yOff, rr = Math.hypot(W, FH) * 0.62;
  const aces = x => { x *= ex * 0.6; return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0, 1); };
  // version 11: the "Vivid" and "Natural" looks use the Khronos PBR Neutral curve, which keeps colours true
  // (ACES greys bright colours out), plus an optional saturation lift. opt.tone: 'aces' (old look) or 'neutral'.
  const tm = opt.tone === 'neutral' ? (rgb => neutralTone(rgb, ex, opt.sat ?? 1)) : (rgb => rgb.map(aces));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x; const al = R.alpha[i] / spp; const shd = (R.shadow ? R.shadow[i] : (R.shA[i] > 0 ? 1 - R.shB[i] / R.shA[i] : 0)) * sk;
    let br = 0, bgc = 0, bb = 0;
    if (bg) { const t = clamp(Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / rr, 0, 1); br = bg[0][0] + (bg[1][0] - bg[0][0]) * t; bgc = bg[0][1] + (bg[1][1] - bg[0][1]) * t; bb = bg[0][2] + (bg[1][2] - bg[0][2]) * t; const k = 1 - shd; br *= k; bgc *= k; bb *= k; }
    const hits = R.alpha[i]; const n = Math.max(1, hits);
    // model colour averaged over the samples that hit the model
    const tc = hits ? tm([R.col[i * 3] / n, R.col[i * 3 + 1] / n, R.col[i * 3 + 2] / n]) : null;
    const mr = hits ? linToSrgb(tc[0]) * 255 : 0, mg = hits ? linToSrgb(tc[1]) * 255 : 0, mb = hits ? linToSrgb(tc[2]) * 255 : 0;
    if (bg) { out[i * 4] = mr * al + br * (1 - al); out[i * 4 + 1] = mg * al + bgc * (1 - al); out[i * 4 + 2] = mb * al + bb * (1 - al); out[i * 4 + 3] = 255; }
    else { const sa = shd * (1 - al); const A = al + sa; out[i * 4 + 3] = Math.round(A * 255); if (A > 0) { out[i * 4] = mr * al / A; out[i * 4 + 1] = mg * al / A; out[i * 4 + 2] = mb * al / A; } }
  }
  return out;
}

// one finished strip of the picture: renders rows y0..y1 plus a margin above and below (so the speckle filter
// sees past the strip's edge), cleans it, tone maps it and returns just the strip as RGBA bytes
export const BAND_MARGIN = 24;
export function renderBand(S, env, cam, floor, W, H, y0, y1, spp, opt = {}, onRow) {
  const m = opt.denoise === false ? 0 : BAND_MARGIN; const ry0 = Math.max(0, y0 - m), ry1 = Math.min(H, y1 + m);
  const R = renderRows(S, env, cam, floor, W, H, ry0, ry1, spp, opt, onRow);
  return finishBand([R], W, H, y0, y1, ry0, ry1, spp, opt);
}
// the rows the band needs (its own plus the margins)
export function bandRange(H, y0, y1, opt = {}) { const m = opt.denoise === false ? 0 : BAND_MARGIN; return [Math.max(0, y0 - m), Math.min(H, y1 + m)]; }
// parts: renderRows results covering rows ry0..ry1 in order
export function finishBand(parts, W, H, y0, y1, ry0, ry1, spp, opt = {}) {
  const J = joinRows(parts.map(p => ({ ...p, y0: p.y0 - ry0 })), W, ry1 - ry0);
  const D = opt.denoise === false ? J : denoise(J, 4);
  const rgba = finish(D, { ...opt, fullH: H, yOff: ry0 });
  let alpha = 0; for (let i = (y0 - ry0) * W; i < (y1 - ry0) * W; i++) alpha += J.alpha[i];
  return { y0, y1, rgba: rgba.slice((y0 - ry0) * W * 4, (y1 - ry0) * W * 4), cover: alpha / spp };
}

// an .hdr picture as three.js holds it (RGBA, half or full floats, row 0 at the top) -> RGB floats for makeEnv
export function hdrFromRGBA(data, w, h) {
  const n = w * h; const out = new Float32Array(n * 3); const half = data instanceof Uint16Array;
  const f16 = v => { const s = v & 0x8000 ? -1 : 1, e = (v >> 10) & 0x1f, m = v & 0x3ff; return e === 0 ? s * m * 5.960464477539063e-8 : e === 31 ? (m ? 0 : s * 65504) : s * Math.pow(2, e - 15) * (1 + m / 1024); };
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) { const v = half ? f16(data[i * 4 + c]) : data[i * 4 + c]; out[i * 3 + c] = isFinite(v) && v > 0 ? Math.min(v, 65504) : 0; }
  return { w, h, data: out };
}
// average brightness an .hdr gives to an upward-facing surface; used to scale very dark or very bright maps to a studio level
export function hdrLevel(hdr) {
  let s = 0, wsum = 0; const { w, h, data } = hdr;
  for (let y = 0; y < h; y++) { const el = (0.5 - (y + 0.5) / h) * Math.PI; if (el <= 0) continue; const k = Math.sin(el) * Math.cos(el); for (let x = 0; x < w; x += 2) { const i = (y * w + x) * 3; s += (data[i] * 0.2126 + data[i + 1] * 0.7152 + data[i + 2] * 0.0722) * k; wsum += k; } }
  return wsum ? s / wsum : 0;
}
// the same brightness measure for the built-in studio light, so an .hdr can be scaled to match it
export function envLevel(env) { const w = 256, h = 128, d = new Float32Array(w * h * 3), o = [0, 0, 0];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const u = (x + 0.5) / w, v = 1 - (y + 0.5) / h; const ph = (u - 0.5) * 2 * Math.PI, el = (v - 0.5) * Math.PI; env.radiance(Math.cos(el) * Math.cos(ph), Math.sin(el), Math.cos(el) * Math.sin(ph), true, o); d.set(o, (y * w + x) * 3); }
  return hdrLevel({ w, h, data: d }); }
