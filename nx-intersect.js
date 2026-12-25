// NEXORA 3D STUDIO v17k.5 — self-intersection detection. Reports triangles that pass through each other.
// It never changes the mesh and never repairs. Touching is not intersecting: two solids that meet only at a corner,
// an edge or a shared face are not flagged. When the mesh is too big for the time or pair budget, the answer is
// INCONCLUSIVE (what was checked found nothing, but not everything was checked), never PASS.
//
// status: 'NONE' (fully checked, no intersections), 'FOUND', 'INCONCLUSIVE' (budget reached before finishing),
//         'NOT_CHECKED' (input unusable: empty, NaN, bad indices)
// Method: triangle bounding boxes are put in a uniform grid; only pairs sharing a cell are tested. Two triangles
// intersect when each reaches strictly to both sides of the other's plane and their pieces along the planes' meeting
// line overlap (both by more than a tolerance: 5 microns, or 0.1% of a smaller model), or, for triangles in the same
// plane facing the same way, when their insides overlap. Pairs sharing an edge are neighbours and skipped.
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = a => Math.hypot(a[0], a[1], a[2]);

function components(idx, nv) {
  const par = new Int32Array(nv).map((_, i) => i); const f = x => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
  for (let t = 0; t < idx.length; t += 3) { const r = f(idx[t]); par[f(idx[t + 1])] = r; par[f(idx[t + 2])] = r; }
  const out = new Int32Array(idx.length / 3); for (let t = 0; t < out.length; t++) out[t] = f(idx[t * 3]); return out;
}

export function detectSelfIntersections(mesh, { timeMs = 2000, maxPairs = 2e7, maxReport = 50, now = () => (globalThis.performance?.now?.() ?? Date.now()) } = {}) {
  const t0 = now(); const pos = mesh?.pos, idx = mesh?.idx;
  if (!pos || !idx || !idx.length || idx.length % 3 || pos.length % 3) return { status: 'NOT_CHECKED', reason: 'no usable triangles', pairs: [], tested: 0 };
  const nv = pos.length / 3, nt = idx.length / 3;
  for (let i = 0; i < pos.length; i++) if (!Number.isFinite(pos[i])) return { status: 'NOT_CHECKED', reason: 'some corners are not real numbers', pairs: [], tested: 0 };
  for (let i = 0; i < idx.length; i++) if (!(idx[i] < nv)) return { status: 'NOT_CHECKED', reason: 'some triangles point to missing corners', pairs: [], tested: 0 };
  const V = i => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
  // size of the model sets the tolerance: contacts within it count as touching
  let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i++) { const k = i % 3; if (pos[i] < lo[k]) lo[k] = pos[i]; if (pos[i] > hi[k]) hi[k] = pos[i]; }
  const diag = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) || 1; const eps = diag * 1e-7;
  // overlaps shallower than this are rounding, not a real crossing: 5 microns (float32 STL precision at print sizes),
  // never more than 0.1% of the model's size
  const tol = Math.max(eps, Math.min(0.005, diag * 1e-3));
  // per-triangle data
  const A = new Float64Array(nt * 9), N = new Float64Array(nt * 3), D = new Float64Array(nt), bb = new Float64Array(nt * 6); let sumExt = 0;
  for (let t = 0; t < nt; t++) {
    const a = V(idx[t * 3]), b = V(idx[t * 3 + 1]), c = V(idx[t * 3 + 2]);
    A.set(a, t * 9); A.set(b, t * 9 + 3); A.set(c, t * 9 + 6);
    const n = cross(sub(b, a), sub(c, a)); const l = len(n) || 1; N[t * 3] = n[0] / l; N[t * 3 + 1] = n[1] / l; N[t * 3 + 2] = n[2] / l; D[t] = (n[0] * a[0] + n[1] * a[1] + n[2] * a[2]) / l;
    for (let k = 0; k < 3; k++) { bb[t * 6 + k] = Math.min(a[k], b[k], c[k]) - eps; bb[t * 6 + 3 + k] = Math.max(a[k], b[k], c[k]) + eps; sumExt += bb[t * 6 + 3 + k] - bb[t * 6 + k]; }
  }
  const cell = Math.max(sumExt / (nt * 3) * 1.5, diag / 512); const inv = 1 / cell;
  const grid = new Map(); const ck = (x, y, z) => (x * 73856093) ^ (y * 19349663) ^ (z * 83492791);
  for (let t = 0; t < nt; t++) {
    const x0 = Math.floor(bb[t * 6] * inv), y0 = Math.floor(bb[t * 6 + 1] * inv), z0 = Math.floor(bb[t * 6 + 2] * inv), x1 = Math.floor(bb[t * 6 + 3] * inv), y1 = Math.floor(bb[t * 6 + 4] * inv), z1 = Math.floor(bb[t * 6 + 5] * inv);
    if ((x1 - x0 + 1) * (y1 - y0 + 1) * (z1 - z0 + 1) > 4096) continue; // a huge triangle in a fine grid: handled by the 'big' list below
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) { const k = ck(x, y, z); let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(t); }
  }
  const big = []; for (let t = 0; t < nt; t++) { const e = Math.max(bb[t * 6 + 3] - bb[t * 6], bb[t * 6 + 4] - bb[t * 6 + 1], bb[t * 6 + 5] - bb[t * 6 + 2]); if (e * inv > 15) big.push(t); }
  const comp = components(idx, nv); let contact = 0;
  const P = (t, k) => [A[t * 9 + k * 3], A[t * 9 + k * 3 + 1], A[t * 9 + k * 3 + 2]];
  const sd = (t, p) => N[t * 3] * p[0] + N[t * 3 + 1] * p[1] + N[t * 3 + 2] * p[2] - D[t];
  // same plane: 2D overlap of insides (proper edge crossings or a corner strictly inside)
  function coplanarOverlap(t, u) {
    const n = [N[t * 3], N[t * 3 + 1], N[t * 3 + 2]]; const ax = Math.abs(n[0]) > Math.abs(n[1]) ? (Math.abs(n[0]) > Math.abs(n[2]) ? 0 : 2) : (Math.abs(n[1]) > Math.abs(n[2]) ? 1 : 2);
    const i0 = (ax + 1) % 3, i1 = (ax + 2) % 3; const q = (tt, k) => [A[tt * 9 + k * 3 + i0], A[tt * 9 + k * 3 + i1]];
    const o = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const e2 = eps * diag; // area-scale tolerance
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { const a = q(t, i), b = q(t, (i + 1) % 3), c = q(u, j), d = q(u, (j + 1) % 3); const o1 = o(a, b, c), o2 = o(a, b, d), o3 = o(c, d, a), o4 = o(c, d, b); if ((o1 > e2 && o2 < -e2 || o1 < -e2 && o2 > e2) && (o3 > e2 && o4 < -e2 || o3 < -e2 && o4 > e2)) return true; }
    const inside2 = (p, tt) => { const a = q(tt, 0), b = q(tt, 1), c = q(tt, 2); const s = Math.sign(o(a, b, c)); return s * o(a, b, p) > e2 && s * o(b, c, p) > e2 && s * o(c, a, p) > e2; };
    for (let k = 0; k < 3; k++) { if (inside2(q(t, k), u) || inside2(q(u, k), t)) return true; }
    // identical triangles (doubled faces) also overlap
    const cen = tt => { const a = q(tt, 0), b = q(tt, 1), c = q(tt, 2); return [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3]; };
    return inside2(cen(t), u) && inside2(cen(u), t);
  }
  function intersects(t, u) {
    const va = [idx[t * 3], idx[t * 3 + 1], idx[t * 3 + 2]], vb = [idx[u * 3], idx[u * 3 + 1], idx[u * 3 + 2]];
    const shared = va.filter(v => vb.includes(v));
    if (shared.length >= 2) return false; // neighbours along an edge
    const coplanar = Math.abs(dot([N[t * 3], N[t * 3 + 1], N[t * 3 + 2]], [N[u * 3], N[u * 3 + 1], N[u * 3 + 2]])) > 1 - 1e-9 && Math.abs(sd(t, P(u, 0))) < eps * 10;
    if (coplanar) {
      if (shared.length || !coplanarOverlap(t, u)) return false;
      // faces pressed together from opposite sides are contact between solids, not one passing through the other
      if (dot([N[t * 3], N[t * 3 + 1], N[t * 3 + 2]], [N[u * 3], N[u * 3 + 1], N[u * 3 + 2]]) < 0) { contact++; return false; }
      return true; // the same surface twice, overlapping
    }
    // plane-interval test (Moller): each triangle must reach strictly to both sides of the other's plane (deeper than
    // the tolerance), and their pieces along the planes' meeting line must overlap by more than the tolerance.
    // Touching at a corner or along an edge, and a corner resting on a face (T-junction), never pass this.
    const da = [0, 1, 2].map(k => sd(u, P(t, k))), db = [0, 1, 2].map(k => sd(t, P(u, k)));
    const straddle = d => Math.max(...d) > tol && Math.min(...d) < -tol;
    if (!straddle(da) || !straddle(db)) return false;
    const dir = cross([N[t * 3], N[t * 3 + 1], N[t * 3 + 2]], [N[u * 3], N[u * 3 + 1], N[u * 3 + 2]]);
    const span = (tt, d) => { const pr = [0, 1, 2].map(k => dot(P(tt, k), dir)); let lo2 = Infinity, hi2 = -Infinity;
      for (let k = 0; k < 3; k++) { const m = (k + 1) % 3; if (Math.abs(d[k]) <= tol) { lo2 = Math.min(lo2, pr[k]); hi2 = Math.max(hi2, pr[k]); }
        if (d[k] > tol && d[m] < -tol || d[k] < -tol && d[m] > tol) { const x = pr[k] + (pr[m] - pr[k]) * d[k] / (d[k] - d[m]); lo2 = Math.min(lo2, x); hi2 = Math.max(hi2, x); } }
      return [lo2, hi2]; };
    const dl = len(dir) || 1; const [a0, a1] = span(t, da), [b0, b1] = span(u, db);
    return (Math.min(a1, b1) - Math.max(a0, b0)) / dl > tol;
    return false;
  }
  const seen = new Set(); const pairs = []; let found = 0, tested = 0, stopped = null; let sameShell = 0, betweenShells = 0;
  const overlap = (t, u) => !(bb[t * 6] > bb[u * 6 + 3] || bb[u * 6] > bb[t * 6 + 3] || bb[t * 6 + 1] > bb[u * 6 + 4] || bb[u * 6 + 1] > bb[t * 6 + 4] || bb[t * 6 + 2] > bb[u * 6 + 5] || bb[u * 6 + 2] > bb[t * 6 + 5]);
  const tryPair = (t, u) => {
    if (t === u) return; const a = t < u ? t : u, b = t < u ? u : t; const k = a * nt + b; if (seen.has(k)) return; seen.add(k);
    if (!overlap(a, b)) return; tested++;
    if (intersects(a, b)) { found++; if (comp[a] === comp[b]) sameShell++; else betweenShells++; if (pairs.length < maxReport) pairs.push([a, b]); }
  };
  outer: {
    let n = 0;
    for (const l of grid.values()) {
      for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) { tryPair(l[i], l[j]); if (tested > maxPairs || ++n % 4096 === 0 && now() - t0 > timeMs) { stopped = tested > maxPairs ? 'pairs' : 'time'; break outer; } }
    }
    for (const t of big) for (let u = 0; u < nt; u++) { tryPair(t, u); if (tested > maxPairs || ++n % 4096 === 0 && now() - t0 > timeMs) { stopped = tested > maxPairs ? 'pairs' : 'time'; break outer; } }
  }
  const ms = Math.round(now() - t0);
  if (found) return { status: 'FOUND', count: found, sameShell, betweenShells, contactFaces: contact, pairs, tested, ms, complete: !stopped };
  if (stopped) return { status: 'INCONCLUSIVE', reason: `stopped at the ${stopped === 'time' ? timeMs + ' ms time' : maxPairs + ' pair'} limit before every triangle was checked`, pairs: [], tested, ms };
  return { status: 'NONE', count: 0, contactFaces: contact, pairs: [], tested, ms, complete: true };
}

export function intersectionText(r) {
  if (!r) return 'Self-intersections: not checked.';
  if (r.status === 'NONE') return 'Self-intersections: none found (every triangle checked).';
  if (r.status === 'FOUND') return `Self-intersections: ${r.count}${r.complete ? '' : '+'} pairs of triangles pass through each other` + (r.sameShell && r.betweenShells ? ` (${r.sameShell} within one piece, ${r.betweenShells} between separate pieces)` : r.betweenShells ? ' (between separate pieces: they overlap)' : ' (within one piece: the surface folds through itself)') + '. Not repaired: rebuild it as a solid or fix it in the source program.';
  if (r.status === 'INCONCLUSIVE') return `Self-intersections: inconclusive — ${r.reason}. None found in what was checked; this is not a pass.`;
  return `Self-intersections: not checked (${r.reason}).`;
}
