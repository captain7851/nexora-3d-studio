// NEXORA milestone 9: measuring and units, quality modes, best print orientation,
// splitting a model to fit the printer bed (with pegs and holes), voxel remesh, and CAD (STEP, IGES, BREP) results.
// Pure functions: nothing here touches the page, so every one is tested on its own.
import { buildBVH, makeTracer } from './nx-trace.js';

// ---------- units ----------
export const UNITS = { mm: { k: 1, label: 'mm', dp: 1 }, cm: { k: 10, label: 'cm', dp: 2 }, in: { k: 25.4, label: 'in', dp: 3 } };
export const unitOf = u => (UNITS[u] ? u : 'mm');
export const toUnit = (mm, u) => mm / UNITS[unitOf(u)].k;
export const fromUnit = (v, u) => v * UNITS[unitOf(u)].k;
export function fmtLen(mm, u, dp) { const U = UNITS[unitOf(u)]; return (mm / U.k).toFixed(dp ?? U.dp) + ' ' + U.label; }
// "2.5", "2.5 in", '2.5"', "63.5mm", "6.35 cm" -> millimetres; a bare number is in the unit u
export function parseLen(s, u) {
  const m = String(s ?? '').trim().toLowerCase().match(/^(-?(?:\d+(?:\.\d*)?|\.\d+))\s*(mm|millimet(?:er|re)s?|cm|centimet(?:er|re)s?|in|inch|inches|")?$/);
  if (!m) return NaN;
  const w = m[2] || ''; const unit = !w ? unitOf(u) : w.startsWith('m') ? 'mm' : w.startsWith('c') ? 'cm' : 'in';
  return fromUnit(parseFloat(m[1]), unit);
}
export function measure(a, b) { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; return { d: Math.hypot(d[0], d[1], d[2]), dx: Math.abs(d[0]), dy: Math.abs(d[1]), dz: Math.abs(d[2]) }; }

// ---------- quality modes for the computer it runs on ----------
// Browsers report memory only up to 8 GB (Chrome) or not at all (Firefox, Safari), so cores count too.
export const QUALITY = {
  performance: { label: 'Performance', pixelRatio: 1, shadow: 1024, traceCores: 2, maxRemeshCells: 6e5, note: 'Sharpness 1×, small shadows, 2 render helpers. For 4 GB computers and older laptops.' },
  balanced: { label: 'Balanced', pixelRatio: 1.5, shadow: 2048, traceCores: 4, maxRemeshCells: 1.5e6, note: 'Sharpness 1.5×, normal shadows, 4 render helpers. For 8 GB computers.' },
  high: { label: 'High', pixelRatio: 2, shadow: 4096, traceCores: 6, maxRemeshCells: 3e6, note: 'Sharpness 2×, big shadows, 6 render helpers. For 16 GB computers with 8 or more cores.' },
};
export function pickQuality({ memory, cores } = {}) {
  const m = +memory || 0, c = +cores || 0;
  if ((m && m <= 4) || (c && c <= 2)) return 'performance';
  if (m > 8 || (m >= 8 && c >= 8)) return 'high';
  return 'balanced';
}

// ---------- small vector helpers ----------
const qMul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
export { qMul };
// the shortest rotation that turns unit vector a onto unit vector b, as [x, y, z, w]
export function quatFromTo(a, b) {
  const d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  if (d < -0.999999) { let ax = [0, -a[2], a[1]]; if (Math.hypot(...ax) < 1e-6) ax = [a[2], 0, -a[0]]; const l = Math.hypot(...ax); return [ax[0] / l, ax[1] / l, ax[2] / l, 0]; }
  const c = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const q = [c[0], c[1], c[2], 1 + d]; const l = Math.hypot(...q); return q.map(v => v / l);
}
export function rotateVec(q, v) {
  const [x, y, z, w] = q; const ix = w * v[0] + y * v[2] - z * v[1], iy = w * v[1] + z * v[0] - x * v[2], iz = w * v[2] + x * v[1] - y * v[0], iw = -x * v[0] - y * v[1] - z * v[2];
  return [ix * w + iw * -x + iy * -z - iz * -y, iy * w + iw * -y + iz * -x - ix * -z, iz * w + iw * -z + ix * -y - iy * -x];
}
// quaternion <-> Euler XYZ in degrees (the order NEXORA and three.js use)
export function quatFromEuler(r) {
  const [a, b, c] = r.map(v => v * Math.PI / 360); const c1 = Math.cos(a), c2 = Math.cos(b), c3 = Math.cos(c), s1 = Math.sin(a), s2 = Math.sin(b), s3 = Math.sin(c);
  return [s1 * c2 * c3 + c1 * s2 * s3, c1 * s2 * c3 - s1 * c2 * s3, c1 * c2 * s3 + s1 * s2 * c3, c1 * c2 * c3 - s1 * s2 * s3];
}
export function eulerFromQuat(q) {
  const [x, y, z, w] = q; const m11 = 1 - 2 * (y * y + z * z), m12 = 2 * (x * y - z * w), m13 = 2 * (x * z + y * w), m22 = 1 - 2 * (x * x + z * z), m23 = 2 * (y * z - x * w), m32 = 2 * (y * z + x * w), m33 = 1 - 2 * (x * x + y * y), m21 = 2 * (x * y + z * w);
  const b = Math.asin(Math.max(-1, Math.min(1, m13))); let a, c;
  if (Math.abs(m13) < 0.9999999) { a = Math.atan2(-m23, m33); c = Math.atan2(-m12, m11); } else { a = Math.atan2(m32, m22); c = 0; }
  return [a, b, c].map(v => Math.round(v * 180 / Math.PI * 1e4) / 1e4);
}

// ---------- best print orientation ----------
// Works in a frame where +Y is up (NEXORA's scene). For each direction that could face the bed it scores:
// overhangs that need supports (faces tilted past the limit, not lying on the bed), the flat area touching the bed,
// and the height (taller prints take longer and wobble more). Lower cost is better.
function triData(pos, idx) {
  const nt = idx.length / 3, N = new Float32Array(nt * 3), A = new Float32Array(nt); let total = 0;
  for (let t = 0; t < nt; t++) {
    const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const l = Math.hypot(x, y, z);
    A[t] = l / 2; total += l / 2; if (l > 0) { N[t * 3] = x / l; N[t * 3 + 1] = y / l; N[t * 3 + 2] = z / l; }
  }
  return { N, A, total, nt };
}
export function scoreOrientation(pos, idx, q, opt = {}, td) {
  const { N, A, total, nt } = td || triData(pos, idx);
  const lim = -Math.sin((opt.angle ?? 45) * Math.PI / 180), eps = opt.eps ?? 0.3;
  // only the up component matters: the second row of the rotation
  const [x, y, z, w] = q; const r0 = 2 * (x * y + z * w), r1 = 1 - 2 * (x * x + z * z), r2 = 2 * (y * z - x * w);
  const nv = pos.length / 3; const Y = new Float32Array(nv); let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < nv; i++) { const v = r0 * pos[i * 3] + r1 * pos[i * 3 + 1] + r2 * pos[i * 3 + 2]; Y[i] = v; if (v < lo) lo = v; if (v > hi) hi = v; }
  let overhang = 0, base = 0;
  for (let t = 0; t < nt; t++) {
    if (!A[t]) continue; const ny = r0 * N[t * 3] + r1 * N[t * 3 + 1] + r2 * N[t * 3 + 2];
    if (ny >= lim) continue;
    const onBed = Y[idx[t * 3]] - lo < eps && Y[idx[t * 3 + 1]] - lo < eps && Y[idx[t * 3 + 2]] - lo < eps;
    if (onBed) { if (ny < -0.95) base += A[t] * -ny; } else overhang += A[t];
  }
  const height = hi - lo; const k = Math.sqrt(total) || 1;
  const cost = overhang - 0.5 * Math.min(base, 0.25 * total) + 0.05 * height * k + (base < total * 0.002 ? total * 0.05 : 0);
  return { overhang, base, height, total, cost };
}
export function orientationCandidates(pos, idx, td, max = 60) {
  const out = []; const add = d => { const l = Math.hypot(...d); if (l < 1e-9) return; const u = d.map(v => v / l); if (!out.some(o => o[0] * u[0] + o[1] * u[1] + o[2] * u[2] > 0.9995)) out.push(u); };
  for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) for (const z of [-1, 0, 1]) if (x || y || z) add([x, y, z]);
  // the biggest flat directions of the model itself (normals binned, weighted by area)
  const { N, A, nt } = td || triData(pos, idx); const bins = new Map();
  for (let t = 0; t < nt; t++) { if (!A[t]) continue; const k = Math.round(N[t * 3] * 20) + ',' + Math.round(N[t * 3 + 1] * 20) + ',' + Math.round(N[t * 3 + 2] * 20); const b = bins.get(k); if (b) { b.a += A[t]; b.n[0] += N[t * 3] * A[t]; b.n[1] += N[t * 3 + 1] * A[t]; b.n[2] += N[t * 3 + 2] * A[t]; } else bins.set(k, { a: A[t], n: [N[t * 3] * A[t], N[t * 3 + 1] * A[t], N[t * 3 + 2] * A[t]] }); }
  [...bins.values()].sort((a, b) => b.a - a.a).slice(0, max).forEach(b => add(b.n));
  return out;
}
// returns { q, before, after, improved, tried }: q turns the model (about its own origin) into the best orientation
export function bestOrientation(pos, idx, opt = {}) {
  const td = triData(pos, idx); const I = [0, 0, 0, 1];
  const before = scoreOrientation(pos, idx, I, opt, td);
  let best = { q: I, s: before };
  const cands = orientationCandidates(pos, idx, td, opt.candidates ?? 60);
  for (const d of cands) {
    const q = quatFromTo(d, [0, -1, 0]); const s = scoreOrientation(pos, idx, q, opt, td);
    if (s.cost < best.s.cost - Math.max(1e-6, Math.abs(best.s.cost) * 0.01, td.total * (opt.minGain ?? 0.02))) best = { q, s };
  }
  return { q: best.q, before, after: best.s, improved: best.q !== I, tried: cands.length };
}

// ---------- split a solid to fit the printer bed ----------
// solid is a Manifold in print space (Z up, mm). Cuts are spread evenly so every piece fits with a margin.
// The lower or left piece at each cut gets pegs; the other gets matching holes with a gap for a push fit.
const ROT = { 0: [[0, -90, 0], [0, 90, 0]], 1: [[90, 0, 0], [-90, 0, 0]], 2: [[0, 0, 0], [0, 0, 0]] };
function pointInPolys(polys, x, y) { let c = false; for (const p of polys) for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [xi, yi] = p[i], [xj, yj] = p[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; }
export function pegSpots(cs, r, wall = 2, maxPerIsland = 2) {
  const spots = []; let inner;
  try { inner = cs.offset(-(r + wall), 'Round'); } catch { return spots; }
  if (!inner || inner.isEmpty?.() || inner.area() <= 0) return spots;
  for (const isl of inner.decompose()) {
    if (isl.area() <= 0) continue;
    const polys = isl.toPolygons(); const b = isl.bounds(); const pts = [];
    for (let i = 0; i <= 12; i++) for (let j = 0; j <= 12; j++) { const x = b.min[0] + (b.max[0] - b.min[0]) * i / 12, y = b.min[1] + (b.max[1] - b.min[1]) * j / 12; if (pointInPolys(polys, x, y)) pts.push([x, y]); }
    if (!pts.length) { const p = polys[0]?.[0]; if (p && pointInPolys(polys, p[0], p[1])) pts.push(p); else continue; }
    if (maxPerIsland < 2 || pts.length < 2) { const c = pts.reduce((a, p) => [a[0] + p[0] / pts.length, a[1] + p[1] / pts.length], [0, 0]); let bi = 0, bd = Infinity; pts.forEach((p, i) => { const d = Math.hypot(p[0] - c[0], p[1] - c[1]); if (d < bd) { bd = d; bi = i; } }); spots.push(pts[bi]); continue; }
    let pa = 0, pb = 0, bd = -1;
    for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) { const d = Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]); if (d > bd) { bd = d; pa = i; pb = j; } }
    if (bd < 4 * r) spots.push([(pts[pa][0] + pts[pb][0]) / 2, (pts[pa][1] + pts[pb][1]) / 2]); else spots.push(pts[pa], pts[pb]);
  }
  return spots.slice(0, 8);
}
function addPegs(wasm, lo, hi, ax, at, peg) {
  const { Manifold } = wasm; const [fwd, back] = ROT[ax];
  const L = lo.rotate(fwd); const cs = L.slice(at - 0.05); const spots = pegSpots(cs, peg.r, peg.wall ?? 2);
  try { cs.delete?.(); } catch { }
  if (!spots.length) { L.delete?.(); return { lo, hi, count: 0 }; }
  const pins = [], holes = [];
  for (const [x, y] of spots) {
    const body = Manifold.cylinder(peg.h - 0.8 + 1, peg.r, peg.r, 32).translate([x, y, at - 1]);
    const tip = Manifold.cylinder(0.8, peg.r, peg.r * 0.7, 32).translate([x, y, at + peg.h - 0.8]);
    pins.push(body.add(tip));
    holes.push(Manifold.cylinder(peg.h + peg.gap * 2 + 0.4 + 0.05, peg.r + peg.gap, peg.r + peg.gap, 32).translate([x, y, at - 0.05]));
  }
  const H = hi.rotate(fwd);
  const lo2 = Manifold.union([L, ...pins]).rotate(back), hi2 = H.subtract(Manifold.union(holes)).rotate(back);
  return { lo: lo2, hi: hi2, count: spots.length };
}
export function splitForBed(wasm, solid, bed, opt = {}) {
  const margin = opt.margin ?? 4; const peg = { r: 2.5, h: 6, gap: 0.2, wall: 2, ...(opt.peg || {}) }; const usePegs = opt.pegs !== false;
  const lim = bed.map(v => v - margin - (usePegs ? peg.h : 0));
  if (lim.some(v => v <= 5)) throw new Error('the printer bed is too small for pieces with pegs');
  let pieces = [solid]; const cuts = [];
  for (const ax of [2, 0, 1]) {
    const next = [];
    for (const p of pieces) {
      const b = p.boundingBox(); const size = b.max[ax] - b.min[ax]; const n = Math.ceil(size / lim[ax] - 1e-9);
      if (n <= 1) { next.push(p); continue; }
      let rest = p;
      for (let i = 1; i < n; i++) {
        const at = b.min[ax] + size * i / n; const normal = [0, 0, 0]; normal[ax] = 1;
        const [above, below] = rest.splitByPlane(normal, at);
        let lo = below, hi = above, count = 0;
        if (usePegs && !lo.isEmpty() && !hi.isEmpty()) ({ lo, hi, count } = addPegs(wasm, lo, hi, ax, at, peg));
        cuts.push({ axis: 'XYZ'[ax], at, pegs: count });
        if (!lo.isEmpty()) next.push(lo);
        rest = hi;
      }
      if (!rest.isEmpty()) next.push(rest);
    }
    pieces = next;
  }
  const out = pieces.map(m => { const b = m.boundingBox(); const size = [0, 1, 2].map(k => b.max[k] - b.min[k]); return { m, size, fits: size.every((v, k) => v <= bed[k] + 1e-6), ok: m.status() === 'NoError' && !m.isEmpty(), volume: m.volume() }; });
  return { pieces: out, cuts, peg };
}

// ---------- voxel remesh ----------
// Rebuilds any triangle soup (holes, flipped or doubled faces, separate shells) as one even, closed solid.
// Inside is decided by casting rays along all three axes and taking the majority, so a small hole cannot flip it.
// thicken: for an open sheet with no inside at all, keep everything closer than thicken/2 to the surface instead.
// v17j.2: how much the remesh changed the shape. Size and volume before and after, and how far the new surface
// strays from the old one (sampled on up to 20,000 new corners). Details thinner than about one cell can vanish.
function remeshCheck(pos, idx, lo, hi, P, volOut, cell, tr, hit, idxOut, insideVol) {
  // v17k: "before" volume = the cells the remesher itself found inside the old surface, so parts that overlap are
  // counted once (adding up each part's own volume counted every overlap twice and showed a false loss)
  const vin = insideVol;
  const lo2 = [Infinity, Infinity, Infinity], hi2 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { lo2[k] = Math.min(lo2[k], P[i + k]); hi2[k] = Math.max(hi2[k], P[i + k]); }
  const sizeIn = hi.map((v, k) => v - lo[k]), sizeOut = hi2.map((v, k) => v - lo2[k]);
  const nv = P.length / 3, step = Math.max(1, Math.floor(nv / 20000)), cap = cell * 20; let maxDev = 0, sum = 0, n = 0;
  for (let i = 0; i < nv; i += step) { const d = tr.closest(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], cap, hit) ? hit.d : cap; maxDev = Math.max(maxDev, d); sum += d; n++; }
  // and the other way: how far the old corners are from the new surface. A spike or thin fin that vanished shows here.
  let lost = 0;
  if (idxOut) {
    const nt2 = idxOut.length / 3, T2 = new Float32Array(nt2 * 9);
    for (let t = 0; t < nt2; t++) for (let c = 0; c < 3; c++) { const v = idxOut[t * 3 + c] * 3; T2[t * 9 + c * 3] = P[v]; T2[t * 9 + c * 3 + 1] = P[v + 1]; T2[t * 9 + c * 3 + 2] = P[v + 2]; }
    const tr2 = makeTracer(buildBVH(T2)), h2 = { t: 0, tri: 0, u: 0, v: 0, d: 0, x: 0, y: 0, z: 0 }; const nvi = pos.length / 3, st2 = Math.max(1, Math.floor(nvi / 20000));
    for (let i = 0; i < nvi; i += st2) { const d = tr2.closest(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], cap, h2) ? h2.d : cap; lost = Math.max(lost, d); }
  }
  const pct = (a, b) => (b > 0 ? Math.round(((a - b) / b) * 1000) / 10 : 0);
  return {
    sizeIn, sizeOut, sizeChangePct: sizeOut.map((v, k) => pct(v, sizeIn[k])), volumeIn: vin || null, volumeOut: volOut, volumeChangePct: vin ? pct(volOut, vin) : null,
    maxDeviation: Math.max(maxDev, lost), meanDeviation: n ? sum / n : 0, lostDepth: lost, detailLimit: cell, lostDetail: Math.max(maxDev, lost) > cell * 1.5,
  };
}
export function remeshSummary(c) {
  if (!c) return '';
  const f = v => (Math.round(v * 100) / 100).toString();
  return `Shape check: size ${c.sizeOut.map(f).join(' × ')} mm (was ${c.sizeIn.map(f).join(' × ')}), ${c.volumeChangePct == null ? 'volume not compared (open sheet)' : 'volume ' + (c.volumeChangePct > 0 ? '+' : '') + c.volumeChangePct + '%'}, surface moved ${f(c.meanDeviation)} mm on average and ${f(c.maxDeviation)} mm at most.` + (c.lostDetail ? ' Some details were smoothed away: use a smaller detail size if they matter.' : '');
}
export function voxelRemesh(wasm, pos, idx, opt = {}) {
  const nt = idx.length / 3; if (nt < 1) throw new Error('there are no triangles to remesh');
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) { const v = pos[i + k]; if (!isFinite(v)) throw new Error('the mesh holds broken numbers'); lo[k] = Math.min(lo[k], v); hi[k] = Math.max(hi[k], v); }
  const span = Math.max(...hi.map((v, k) => v - lo[k])); if (!(span > 0)) throw new Error('the mesh is flat or empty');
  const maxCells = opt.maxCells ?? 1.5e6; let cell = opt.cell ?? span / 100; let coarse = false;
  const padOf = c => 2 * c + (opt.thicken ? opt.thicken / 2 : 0);
  const dimsFor = c => hi.map((v, k) => Math.ceil((v - lo[k] + 2 * padOf(c)) / c) + 2);
  let D = dimsFor(cell);
  if (D[0] * D[1] * D[2] > maxCells) { cell = Math.cbrt(((hi[0] - lo[0] + 2 * padOf(cell)) * (hi[1] - lo[1] + 2 * padOf(cell)) * (hi[2] - lo[2] + 2 * padOf(cell))) / maxCells); coarse = true; D = dimsFor(cell); while (D[0] * D[1] * D[2] > maxCells) { cell *= 1.03; D = dimsFor(cell); } }
  const pad = padOf(cell); const o = lo.map(v => v - pad); const [nx, ny, nz] = D; const N = nx * ny * nz; const id = (i, j, k) => (k * ny + j) * nx + i;
  const tri = new Float32Array(nt * 9);
  for (let t = 0; t < nt; t++) for (let c = 0; c < 3; c++) { const v = idx[t * 3 + c] * 3; tri[t * 9 + c * 3] = pos[v]; tri[t * 9 + c * 3 + 1] = pos[v + 1]; tri[t * 9 + c * 3 + 2] = pos[v + 2]; }
  const B = buildBVH(tri), tr = makeTracer(B), hit = { t: 0, tri: 0, u: 0, v: 0, d: 0, x: 0, y: 0, z: 0 };
  // inside votes along X, Y and Z
  const votes = new Uint8Array(N); const n3 = [nx, ny, nz];
  for (let a = 0; a < 3; a++) {
    const b = (a + 1) % 3, c = (a + 2) % 3; const dir = [0, 0, 0]; dir[a] = 1;
    for (let jb = 0; jb < n3[b]; jb++) for (let jc = 0; jc < n3[c]; jc++) {
      const org = [0, 0, 0]; org[a] = o[a] - cell; org[b] = o[b] + jb * cell + cell * 1.3e-4 * (1 + (jc % 7)); org[c] = o[c] + jc * cell + cell * 2.1e-4 * (1 + (jb % 5));
      const ts = [], sg = []; let t0 = 0, guard = 0;
      while (guard++ < 4096) {
        const ox = org[0] + dir[0] * t0, oy = org[1] + dir[1] * t0, oz = org[2] + dir[2] * t0;
        if (!tr.intersect(ox, oy, oz, dir[0] || 1e-30, dir[1] || 1e-30, dir[2] || 1e-30, 1e9, hit)) break;
        t0 += hit.t; ts.push(t0); t0 += cell * 1e-4;
        // entering (face turned against the ray) or leaving: the normal's component along this axis
        const T = B.T, q = hit.tri * 9; const e1 = [T[q + 3], T[q + 4], T[q + 5]], e2 = [T[q + 6], T[q + 7], T[q + 8]];
        const nn = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
        sg.push(nn[a] < 0 ? 1 : -1);
      }
      if (!ts.length) continue;
      // inside = an odd number of crossings (works with flipped faces) or a positive winding (works with overlapping shells)
      let h = 0, wind = 0;
      for (let ia = 0; ia < n3[a]; ia++) {
        const at = (o[a] + ia * cell) - org[a]; while (h < ts.length && ts[h] < at) { wind += sg[h]; h++; }
        if ((h & 1) || wind > 0) { const g = [0, 0, 0]; g[a] = ia; g[b] = jb; g[c] = jc; votes[id(g[0], g[1], g[2])]++; }
      }
    }
  }
  let inside = 0; for (let i = 0; i < N; i++) if (votes[i] >= 2) inside++;
  const sheet = inside === 0; const thick = opt.thicken ?? cell * 2;
  if (sheet && !opt.thicken && !opt.allowSheet) throw new Error('this surface has no inside (it is an open sheet). Give it a thickness to remesh it');
  // signed distance on the grid: positive inside (Manifold keeps the positive side)
  const cap = cell * 3; const F = new Float32Array(N);
  // version 13: colour labels per triangle (opt.labels = { tri, count, main }) are carried onto the grid, near the surface only
  const L = opt.labels; const lab = L ? new Uint8Array(N).fill(L.main || 0) : null;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const x = o[0] + i * cell, y = o[1] + j * cell, z = o[2] + k * cell; const found = tr.closest(x, y, z, cap, hit); const d = found ? hit.d : cap; const n = id(i, j, k);
    if (lab && found) lab[n] = L.tri[B.order[hit.tri]];
    F[n] = sheet ? thick / 2 - d : votes[n] >= 2 ? d : -d;
  }
  const sample = (v, G = F) => {
    let fx = (v[0] - o[0]) / cell, fy = (v[1] - o[1]) / cell, fz = (v[2] - o[2]) / cell;
    fx = Math.max(0, Math.min(nx - 1.001, fx)); fy = Math.max(0, Math.min(ny - 1.001, fy)); fz = Math.max(0, Math.min(nz - 1.001, fz));
    const i = Math.floor(fx), j = Math.floor(fy), k = Math.floor(fz), u = fx - i, w = fy - j, s = fz - k;
    const c00 = G[id(i, j, k)] * (1 - u) + G[id(i + 1, j, k)] * u, c10 = G[id(i, j + 1, k)] * (1 - u) + G[id(i + 1, j + 1, k)] * u;
    const c01 = G[id(i, j, k + 1)] * (1 - u) + G[id(i + 1, j, k + 1)] * u, c11 = G[id(i, j + 1, k + 1)] * (1 - u) + G[id(i + 1, j + 1, k + 1)] * u;
    return (c00 * (1 - w) + c10 * w) * (1 - s) + (c01 * (1 - w) + c11 * w) * s;
  };
  const box = { min: o.map(v => v + cell * 0.5), max: o.map((v, k) => v + (D[k] - 1.5) * cell) };
  let m = null;
  try {
    m = wasm.Manifold.levelSet(v => sample(v), box, cell);
    if (!m || m.isEmpty()) throw new Error('nothing solid was left after remeshing');
    const minVol = cell * cell * cell * 4; const parts = m.decompose(); let kept = parts;
    // v17j.2: the pieces are freed even when the union fails, and a rejected simplified copy is freed too
    try { if (parts.length > 1) { kept = parts.filter(p => p.volume() >= minVol); if (!kept.length) kept = [parts.reduce((a, p) => (p.volume() > a.volume() ? p : a))]; const u = wasm.Manifold.union(kept); m.delete(); m = u; } }
    finally { for (const p of parts) { try { p.delete(); } catch { } } }
    if (opt.simplify && m.simplify) { let s2 = null; try { s2 = m.simplify(opt.simplify); if (s2 && !s2.isEmpty() && s2.status() === 'NoError') { m.delete(); m = s2; s2 = null; } } catch { } finally { try { s2?.delete(); } catch { } } }
    if (m.status() !== 'NoError') throw new Error('the remeshed solid is not valid (' + m.status() + ')');
    const g = m.getMesh(); const np = g.numProp, nv = g.vertProperties.length / np, P = new Float32Array(nv * 3);
    for (let i = 0; i < nv; i++) { P[i * 3] = g.vertProperties[i * np]; P[i * 3 + 1] = g.vertProperties[i * np + 1]; P[i * 3 + 2] = g.vertProperties[i * np + 2]; }
    const out = { pos: P, idx: Uint32Array.from(g.triVerts), cell, coarse, sheet, parts: kept.length, volume: m.volume(), dims: D };
    out.check = remeshCheck(pos, idx, lo, hi, P, out.volume, cell, tr, hit, out.idx, sheet ? 0 : inside * cell * cell * cell);
    // one closed solid per colour: the shape cut along the borders between colours, so the pieces fit together exactly
    if (lab) {
      out.labelled = [];
      for (let c = 0; c < L.count; c++) {
        let any = false; for (let n = 0; n < N; n++) if (lab[n] === c && F[n] > -cell) { any = true; break; } if (!any) continue;
        const S = new Float32Array(N); for (let n = 0; n < N; n++) S[n] = lab[n] === c ? cell * 0.75 : -cell * 0.75;
        let mc = null;
        try {
          mc = wasm.Manifold.levelSet(v => Math.min(sample(v), sample(v, S)), box, cell);
          if (!mc || mc.isEmpty() || mc.volume() < cell * cell * cell) continue;
          if (opt.simplify && mc.simplify) { try { const s2 = mc.simplify(opt.simplify); if (s2 && !s2.isEmpty()) { mc.delete(); mc = s2; } } catch { } }
          const gm = mc.getMesh(); const np2 = gm.numProp, nv2 = gm.vertProperties.length / np2, P2 = new Float32Array(nv2 * 3);
          for (let i = 0; i < nv2; i++) { P2[i * 3] = gm.vertProperties[i * np2]; P2[i * 3 + 1] = gm.vertProperties[i * np2 + 1]; P2[i * 3 + 2] = gm.vertProperties[i * np2 + 2]; }
          out.labelled.push({ label: c, pos: P2, idx: Uint32Array.from(gm.triVerts), volume: mc.volume() });
        } finally { try { mc?.delete(); } catch { } }
      }
    }
    return out;
  } finally { try { m?.delete(); } catch { } }
}

// ---------- version 17e: clean up a multi-colour AI model ----------
// parts: [{pos, idx}] in one shared frame (Y up). Drops loose crumbs (bits floating beside the model or specks on
// the floor) and makes each part lighter (fewer triangles, shape kept within `tol` mm). Pieces inside the model stay.
export function cleanPieces(wasm, parts, opt = {}) {
  const tol = opt.tol ?? 0.15; const all = []; const out = [];
  try {
    parts.forEach((pt, k) => {
      const mesh = new wasm.Mesh({ numProp: 3, vertProperties: pt.pos instanceof Float32Array ? pt.pos : Float32Array.from(pt.pos), triVerts: pt.idx instanceof Uint32Array ? pt.idx : Uint32Array.from(pt.idx) }); mesh.merge?.();
      const m = new wasm.Manifold(mesh); const ps = m.isEmpty() ? [] : m.decompose(); m.delete();
      for (const q of ps) { const b = q.boundingBox(); all.push({ k, m: q, vol: Math.abs(q.volume()), lo: [b.min[0], b.min[1], b.min[2]], hi: [b.max[0], b.max[1], b.max[2]] }); }
    });
    if (!all.length) return parts.map(() => null);
    const big = Math.max(...all.map(a => a.vol)); const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const a of all) if (a.vol >= big * (opt.minShare ?? 0.02)) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], a.lo[i]); hi[i] = Math.max(hi[i], a.hi[i]); }
    const H = (hi[1] - lo[1]) || 1; let dropped = 0;
    for (const a of all) {
      if (a.vol >= big * (opt.minShare ?? 0.02)) continue;
      const mid = a.lo.map((v, i) => (v + a.hi[i]) / 2);
      const outside = mid.some((v, i) => v < lo[i] - 1e-6 || v > hi[i] + 1e-6);
      const speck = a.hi[1] < lo[1] + H * 0.04 && (a.hi[1] - a.lo[1]) < H * 0.015;
      const crumb = a.vol < big * 1e-4 && (a.hi[1] - a.lo[1]) < H * 0.02 && a.lo[1] < lo[1] + H * 0.04;
      if ((outside && opt.floating === false) || speck || crumb) { a.drop = true; dropped++; }
    }
    // second pass: join every colour into one model; a small piece of it that touches nothing is floating, so it goes
    if (opt.floating !== false) {
      let U = null, F = [];
      try {
        const live = all.filter(a => !a.drop); U = wasm.Manifold.union(live.map(a => a.m));
        const ups = U.decompose(); const ub = Math.max(...ups.map(q => Math.abs(q.volume())));
        for (const q of ups) { if (Math.abs(q.volume()) < ub * (opt.floatShare ?? 0.005)) F.push(q); else q.delete(); }
        if (F.length) {
          const fl = F.map(q => { const b = q.boundingBox(); return { lo: b.min, hi: b.max }; });
          for (const a of live) {
            const b = a.m.boundingBox(); const inside = fl.some(f => b.min[0] >= f.lo[0] - 1e-4 && b.min[1] >= f.lo[1] - 1e-4 && b.min[2] >= f.lo[2] - 1e-4 && b.max[0] <= f.hi[0] + 1e-4 && b.max[1] <= f.hi[1] + 1e-4 && b.max[2] <= f.hi[2] + 1e-4);
            if (inside && a.vol < ub * (opt.floatShare ?? 0.005)) { a.drop = true; dropped++; }
          }
        }
      } catch { } finally { try { U?.delete(); } catch { } for (const q of F) { try { q.delete(); } catch { } } }
    }
    for (let k = 0; k < parts.length; k++) {
      const keep = all.filter(a => a.k === k && !a.drop).map(a => a.m);
      if (!keep.length) { out.push(null); continue; }
      let u = keep.length === 1 ? keep[0] : wasm.Manifold.compose ? wasm.Manifold.compose(keep) : wasm.Manifold.union(keep);
      const before = u.numTri(); let s = u;
      if (tol > 0 && u.simplify) { try { const s2 = u.simplify(tol); if (s2 && !s2.isEmpty() && s2.status() === 'NoError') s = s2; } catch { } }
      const g = s.getMesh(); const np = g.numProp, nv = g.vertProperties.length / np, P = new Float32Array(nv * 3);
      for (let i = 0; i < nv; i++) { P[i * 3] = g.vertProperties[i * np]; P[i * 3 + 1] = g.vertProperties[i * np + 1]; P[i * 3 + 2] = g.vertProperties[i * np + 2]; }
      out.push({ pos: P, idx: Uint32Array.from(g.triVerts), trisBefore: parts[k].idx.length / 3, tris: g.triVerts.length / 3, volume: s.volume() });
      if (s !== u) s.delete(); if (u !== keep[0] || keep.length > 1) { try { u.delete(); } catch { } }
    }
    out.dropped = dropped; return out;
  } finally { for (const a of all) { try { a.m.delete(); } catch { } } }
}

// ---------- CAD files (STEP, IGES, BREP) through OpenCascade (occt-import-js, LGPL-2.1) ----------
export const CAD_KINDS = { step: 'ReadStepFile', iges: 'ReadIgesFile', brep: 'ReadBrepFile' };
export const CAD_PARAMS = { linearUnit: 'millimeter', linearDeflectionType: 'bounding_box_ratio', linearDeflection: 0.001, angularDeflection: 0.35 };
// occt's result (Z up, mm) -> NEXORA mesh parts (Y up), each with its name and colour
export function cadToMeshes(result) {
  if (!result || !result.success) throw new Error('OpenCascade could not read this file. It may be damaged, or a kind of CAD file it does not support');
  const hex = c => '#' + c.map(v => Math.max(0, Math.min(255, Math.round(v * 255))).toString(16).padStart(2, '0')).join('');
  const out = [];
  for (const [i, m] of (result.meshes || []).entries()) {
    const src = m.attributes?.position?.array; if (!src || src.length < 9) continue;
    const pos = new Float32Array(src.length); for (let v = 0; v < src.length; v += 3) { pos[v] = src[v]; pos[v + 1] = src[v + 2]; pos[v + 2] = -src[v + 1]; }
    let ix = m.index?.array; if (!ix) { ix = new Uint32Array(pos.length / 3); for (let v = 0; v < ix.length; v++) ix[v] = v; }
    const w = weld(pos, ix);
    out.push({ name: String(m.name || 'CAD part ' + (i + 1)).slice(0, 80), pos: w.pos, idx: w.idx, color: Array.isArray(m.color) && m.color.length >= 3 ? hex(m.color) : '#c9ccd1', faces: Array.isArray(m.brep_faces) ? m.brep_faces.length : 0 });
  }
  return out;
}
// CAD faces arrive as separate patches; corners at the same spot are joined so the part is one closed solid
export function weld(pos, idx, tol = 1e-4) {
  const map = new Map(), remap = new Uint32Array(pos.length / 3), P = [];
  for (let i = 0; i < remap.length; i++) { const k = Math.round(pos[i * 3] / tol) + ',' + Math.round(pos[i * 3 + 1] / tol) + ',' + Math.round(pos[i * 3 + 2] / tol); let v = map.get(k); if (v === undefined) { v = P.length / 3; map.set(k, v); P.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); } remap[i] = v; }
  const I = []; for (let t = 0; t < idx.length; t += 3) { const a = remap[idx[t]], b = remap[idx[t + 1]], c = remap[idx[t + 2]]; if (a !== b && b !== c && a !== c) I.push(a, b, c); }
  return { pos: new Float32Array(P), idx: new Uint32Array(I) };
}
export function cadKind(name, head) {
  const ext = (String(name).toLowerCase().match(/\.([a-z0-9]+)$/) || [])[1] || '';
  const t = head || '';
  if (/ISO-10303-21/.test(t) || ext === 'step' || ext === 'stp') return 'step';
  if (ext === 'iges' || ext === 'igs') return 'iges';
  if (ext === 'brep' || ext === 'brp' || /^DBRep_DrawableShape/.test(t.trimStart())) return 'brep';
  return null;
}
