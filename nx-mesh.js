// NEXORA 3D STUDIO: triangle mesh editing (pure JavaScript, no DOM).
// A mesh is { pos: Float32Array (x,y,z per vertex), idx: Uint32Array (3 vertex numbers per triangle) }.
// Triangles wind counter-clockwise seen from outside.

export const cloneMesh = m => ({ pos: Float32Array.from(m.pos), idx: Uint32Array.from(m.idx) });
export const nv = m => m.pos.length / 3;
export const nf = m => m.idx.length / 3;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => Math.hypot(a[0], a[1], a[2]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const vtx = (m, i) => [m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]];
export const ekey = (a, b) => (a < b ? a * 4194304 + b : b * 4194304 + a);
export const ekeyVerts = k => [Math.floor(k / 4194304), k % 4194304];

export function faceNormal(m, f) {
  const a = vtx(m, m.idx[f * 3]), b = vtx(m, m.idx[f * 3 + 1]), c = vtx(m, m.idx[f * 3 + 2]);
  return cross(sub(b, a), sub(c, a));
}
export const faceArea = (m, f) => len(faceNormal(m, f)) / 2;
export function faceCenter(m, f) {
  const c = [0, 0, 0]; for (let k = 0; k < 3; k++) { const v = m.idx[f * 3 + k]; c[0] += m.pos[v * 3] / 3; c[1] += m.pos[v * 3 + 1] / 3; c[2] += m.pos[v * 3 + 2] / 3; } return c;
}
export function centroid(m, verts) {
  const c = [0, 0, 0]; let n = 0; for (const v of verts) { c[0] += m.pos[v * 3]; c[1] += m.pos[v * 3 + 1]; c[2] += m.pos[v * 3 + 2]; n++; }
  return n ? c.map(x => x / n) : c;
}
export function vertsOfFaces(m, faces) { const s = new Set(); for (const f of faces) for (let k = 0; k < 3; k++) s.add(m.idx[f * 3 + k]); return s; }
export function edgesOfFaces(m, faces) { const s = new Set(); for (const f of faces) for (let k = 0; k < 3; k++) s.add(ekey(m.idx[f * 3 + k], m.idx[f * 3 + (k + 1) % 3])); return s; }
export function facesOfVerts(m, verts, all = true) {
  const out = new Set();
  for (let f = 0; f < nf(m); f++) { let c = 0; for (let k = 0; k < 3; k++) if (verts.has(m.idx[f * 3 + k])) c++; if (all ? c === 3 : c > 0) out.add(f); }
  return out;
}
// edge -> faces that use it
export function edgeFaces(m) {
  const map = new Map();
  for (let f = 0; f < nf(m); f++) for (let k = 0; k < 3; k++) { const e = ekey(m.idx[f * 3 + k], m.idx[f * 3 + (k + 1) % 3]); const l = map.get(e); if (l) l.push(f); else map.set(e, [f]); }
  return map;
}
// vertex -> neighbouring vertices, as compact arrays
export function neighbours(m) {
  const n = nv(m); const sets = Array.from({ length: n }, () => new Set());
  for (let t = 0; t < m.idx.length; t += 3) for (let k = 0; k < 3; k++) { const a = m.idx[t + k], b = m.idx[t + (k + 1) % 3]; sets[a].add(b); sets[b].add(a); }
  const start = new Uint32Array(n + 1); let total = 0; for (let i = 0; i < n; i++) { start[i] = total; total += sets[i].size; } start[n] = total;
  const list = new Uint32Array(total); for (let i = 0; i < n; i++) { let j = start[i]; for (const b of sets[i]) list[j++] = b; }
  return { start, list };
}
export function vertexNormals(m) {
  const N = new Float32Array(m.pos.length);
  for (let f = 0; f < nf(m); f++) { const n = faceNormal(m, f); for (let k = 0; k < 3; k++) { const v = m.idx[f * 3 + k]; N[v * 3] += n[0]; N[v * 3 + 1] += n[1]; N[v * 3 + 2] += n[2]; } }
  for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; N[i] /= l; N[i + 1] /= l; N[i + 2] /= l; }
  return N;
}
export function bounds(m) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < m.pos.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], m.pos[i + k]); hi[k] = Math.max(hi[k], m.pos[i + k]); }
  return { min: lo, max: hi };
}

// ---------- clean-up ----------
// drop vertices no triangle uses; returns the old->new map too
export function compact(m) {
  const map = new Int32Array(nv(m)).fill(-1); let n = 0;
  for (const v of m.idx) if (map[v] < 0) map[v] = n++;
  const pos = new Float32Array(n * 3);
  for (let i = 0; i < map.length; i++) if (map[i] >= 0) pos.set(m.pos.subarray(i * 3, i * 3 + 3), map[i] * 3);
  return { mesh: { pos, idx: m.idx.map(v => map[v]) }, map };
}
// merge corners closer than eps, drop triangles that collapse
export function weld(m, eps = 1e-5) {
  // corners are bucketed in a grid of eps-sized cells (number keys: much faster than text keys on big meshes)
  const inv = 1 / eps, n = nv(m), grid = new Map(), map = new Uint32Array(n);
  const out = new Float32Array(m.pos.length); let cnt = 0; const next = new Int32Array(n).fill(-1);
  const key = (x, y, z) => (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791));
  for (let i = 0; i < n; i++) {
    const x = m.pos[i * 3], y = m.pos[i * 3 + 1], z = m.pos[i * 3 + 2];
    const gx = Math.round(x * inv), gy = Math.round(y * inv), gz = Math.round(z * inv);
    let found = -1;
    for (let dx = -1; dx <= 1 && found < 0; dx++) for (let dy = -1; dy <= 1 && found < 0; dy++) for (let dz = -1; dz <= 1 && found < 0; dz++) {
      let j = grid.get(key(gx + dx, gy + dy, gz + dz)); if (j === undefined) continue;
      for (; j >= 0; j = next[j]) if (Math.abs(out[j * 3] - x) <= eps && Math.abs(out[j * 3 + 1] - y) <= eps && Math.abs(out[j * 3 + 2] - z) <= eps) { found = j; break; }
    }
    if (found < 0) { found = cnt++; out[found * 3] = x; out[found * 3 + 1] = y; out[found * 3 + 2] = z; const k = key(gx, gy, gz); const h = grid.get(k); next[found] = h === undefined ? -1 : h; grid.set(k, found); }
    map[i] = found;
  }
  const idx = new Uint32Array(m.idx.length); let ni = 0, dropped = 0;
  for (let t = 0; t < m.idx.length; t += 3) { const a = map[m.idx[t]], b = map[m.idx[t + 1]], c = map[m.idx[t + 2]]; if (a === b || b === c || a === c) { dropped++; continue; } idx[ni++] = a; idx[ni++] = b; idx[ni++] = c; }
  return { mesh: { pos: out.slice(0, cnt * 3), idx: idx.slice(0, ni) }, merged: n - cnt, dropped };
}
// directed edges grouped by their first corner (compressed rows): out[start[a]..start[a+1]) are the b of edges a->b
function directedEdges(m) {
  const n = nv(m), start = new Uint32Array(n + 1), I = m.idx;
  for (let t = 0; t < I.length; t++) start[I[t] + 1]++;
  for (let i = 0; i < n; i++) start[i + 1] += start[i];
  const fill = start.slice(0, n), list = new Uint32Array(I.length);
  for (let t = 0; t < I.length; t += 3) for (let k = 0; k < 3; k++) list[fill[I[t + k]]++] = I[t + (k + 1) % 3];
  return { start, list };
}
// open edges (used by one triangle) and tangled edges (used by more than two), counted without building an edge map
export function edgeUse(m) {
  const n = nv(m), I = m.idx, deg = new Uint32Array(n + 1);
  for (let t = 0; t < I.length; t += 3) for (let k = 0; k < 3; k++) { const a = I[t + k], b = I[t + (k + 1) % 3]; deg[(a < b ? a : b) + 1]++; }
  for (let i = 0; i < n; i++) deg[i + 1] += deg[i];
  const fill = deg.slice(0, n), list = new Uint32Array(I.length);
  for (let t = 0; t < I.length; t += 3) for (let k = 0; k < 3; k++) { const a = I[t + k], b = I[t + (k + 1) % 3]; if (a < b) list[fill[a]++] = b; else list[fill[b]++] = a; }
  let open = 0, over = 0;
  for (let v = 0; v < n; v++) { const s = list.subarray(deg[v], deg[v + 1]).sort(); for (let i = 0; i < s.length;) { let j = i + 1; while (j < s.length && s[j] === s[i]) j++; const c = j - i; if (c === 1) open++; else if (c > 2) over++; i = j; } }
  return { open, over };
}
function concat(a, b) {
  const pos = new Float32Array(a.pos.length + b.pos.length); pos.set(a.pos); pos.set(b.pos, a.pos.length);
  const off = nv(a); const idx = new Uint32Array(a.idx.length + b.idx.length); idx.set(a.idx); for (let i = 0; i < b.idx.length; i++) idx[a.idx.length + i] = b.idx[i] + off;
  return { pos, idx };
}

// ---------- selection helpers ----------
export function linkedFaces(m, faces) {
  const ef = edgeFaces(m); const out = new Set(faces); const stack = [...faces];
  while (stack.length) { const f = stack.pop(); for (let k = 0; k < 3; k++) for (const g of ef.get(ekey(m.idx[f * 3 + k], m.idx[f * 3 + (k + 1) % 3]))) if (!out.has(g)) { out.add(g); stack.push(g); } }
  return out;
}
export function growFaces(m, faces) { const vs = vertsOfFaces(m, faces); return facesOfVerts(m, vs, false); }
export function facesFacing(m, dir, minDot = 0.9) { const d = norm(dir); const out = new Set(); for (let f = 0; f < nf(m); f++) { const n = norm(faceNormal(m, f)); if (n[0] * d[0] + n[1] * d[1] + n[2] * d[2] >= minDot) out.add(f); } return out; }

// ---------- editing operations (each returns a new mesh) ----------
export function moveVerts(m, verts, M) {
  const out = cloneMesh(m);
  for (const v of verts) { const x = m.pos[v * 3], y = m.pos[v * 3 + 1], z = m.pos[v * 3 + 2]; out.pos[v * 3] = M[0] * x + M[4] * y + M[8] * z + M[12]; out.pos[v * 3 + 1] = M[1] * x + M[5] * y + M[9] * z + M[13]; out.pos[v * 3 + 2] = M[2] * x + M[6] * y + M[10] * z + M[14]; }
  return out;
}
// Extrude and inset a region of faces. dist pushes it along its normal, inset (0 to 0.95) shrinks its rim inward.
// individual: every face is its own region. Returns {mesh, faces} with the moved faces selected.
export function extrudeInset(m, faceSet, { dist = 0, inset = 0, individual = false } = {}) {
  if (!faceSet.size) return { mesh: m, faces: faceSet };
  if (individual) { let cur = m; for (const f of faceSet) cur = extrudeInset(cur, new Set([f]), { dist, inset }).mesh; return { mesh: compact(cur).mesh, faces: faceSet }; }
  const sel = [...faceSet];
  // directed edges of the region; an edge whose twin is not in the region is on the rim
  const dir = new Set(); for (const f of sel) for (let k = 0; k < 3; k++) dir.add(m.idx[f * 3 + k] * 4194304 + m.idx[f * 3 + (k + 1) % 3]);
  const rim = []; for (const f of sel) for (let k = 0; k < 3; k++) { const a = m.idx[f * 3 + k], b = m.idx[f * 3 + (k + 1) % 3]; if (!dir.has(b * 4194304 + a)) rim.push([a, b]); }
  const rimVerts = new Set(rim.flat());
  // average normal and neighbouring face centres per region vertex
  const nrm = new Map(), cen = new Map();
  for (const f of sel) { const n = faceNormal(m, f), c = faceCenter(m, f); for (let k = 0; k < 3; k++) { const v = m.idx[f * 3 + k]; const a = nrm.get(v) || [0, 0, 0]; nrm.set(v, [a[0] + n[0], a[1] + n[1], a[2] + n[2]]); const s = cen.get(v) || [0, 0, 0, 0]; cen.set(v, [s[0] + c[0], s[1] + c[1], s[2] + c[2], s[3] + 1]); } }
  const pos = Array.from(m.pos); const map = new Map();
  for (const v of nrm.keys()) {
    let p = vtx(m, v);
    if (inset > 0 && rimVerts.has(v)) { const s = cen.get(v); const c = [s[0] / s[3], s[1] / s[3], s[2] / s[3]]; p = p.map((x, i) => x + (c[i] - x) * Math.min(0.95, inset)); }
    if (dist) { const n = norm(nrm.get(v)); p = p.map((x, i) => x + n[i] * dist); }
    map.set(v, pos.length / 3); pos.push(...p);
  }
  const idx = Array.from(m.idx);
  for (const f of sel) for (let k = 0; k < 3; k++) idx[f * 3 + k] = map.get(m.idx[f * 3 + k]);
  for (const [a, b] of rim) { const a2 = map.get(a), b2 = map.get(b); idx.push(a, b, b2, a, b2, a2); }
  return { mesh: compact({ pos: Float32Array.from(pos), idx: Uint32Array.from(idx) }).mesh, faces: faceSet };
}
// Bevel faces: a chamfered step (inset the rim, then push the face out a little)
export const bevelFaces = (m, faces, width = 0.25, depth = 1) => extrudeInset(m, faces, { inset: width, dist: depth });
// Split edges at their middle. edgeSet: keys from ekey(); null splits every edge. Neighbouring triangles are split too, so no cracks.
export function splitEdges(m, edgeSet, tOf) {
  const pos = Array.from(m.pos); const mid = new Map();
  // tOf(a, b) gives where along a->b to split (default the middle)
  const midOf = (a, b) => { const k = ekey(a, b); if (edgeSet && !edgeSet.has(k)) return -1; let v = mid.get(k); if (v === undefined) { const t = tOf ? tOf(a, b) : 0.5; v = pos.length / 3; pos.push(m.pos[a * 3] + (m.pos[b * 3] - m.pos[a * 3]) * t, m.pos[a * 3 + 1] + (m.pos[b * 3 + 1] - m.pos[a * 3 + 1]) * t, m.pos[a * 3 + 2] + (m.pos[b * 3 + 2] - m.pos[a * 3 + 2]) * t); mid.set(k, v); } return v; };
  const idx = [];
  for (let t = 0; t < m.idx.length; t += 3) {
    const v = [m.idx[t], m.idx[t + 1], m.idx[t + 2]]; const mm = [midOf(v[0], v[1]), midOf(v[1], v[2]), midOf(v[2], v[0])];
    const c = mm.filter(x => x >= 0).length;
    if (c === 0) idx.push(...v);
    else if (c === 3) idx.push(v[0], mm[0], mm[2], v[1], mm[1], mm[0], v[2], mm[2], mm[1], mm[0], mm[1], mm[2]);
    else if (c === 1) { const k = mm.findIndex(x => x >= 0); const a = v[k], b = v[(k + 1) % 3], cc = v[(k + 2) % 3], x = mm[k]; idx.push(a, x, cc, x, b, cc); }
    else { const k = mm.findIndex(x => x < 0); // edge k not split; the other two are
      const a = v[k], b = v[(k + 1) % 3], cc = v[(k + 2) % 3], y = mm[(k + 1) % 3], z = mm[(k + 2) % 3];
      idx.push(cc, z, y, a, b, y, a, y, z); }
  }
  return { mesh: { pos: Float32Array.from(pos), idx: Uint32Array.from(idx) }, newVerts: new Set(mid.values()) };
}
export const subdivideFaces = (m, faces) => splitEdges(m, faces ? edgesOfFaces(m, faces) : null);
// Loop subdivision of the whole mesh (smooth, rounder result)
export function subdivideSmooth(m) {
  const ef = edgeFaces(m); const nb = neighbours(m); const n0 = nv(m);
  const { mesh, newVerts } = splitEdges(m, null);
  const P = mesh.pos;
  // new edge points: 3/8 ends + 1/8 opposite corners (boundary edges stay at the middle)
  // rebuild the edge -> midpoint map the same way splitEdges numbers them
  let next = n0; const seen = new Map();
  for (let t = 0; t < m.idx.length; t += 3) for (const [a, b] of [[m.idx[t], m.idx[t + 1]], [m.idx[t + 1], m.idx[t + 2]], [m.idx[t + 2], m.idx[t]]]) { const key = ekey(a, b); if (!seen.has(key)) seen.set(key, next++); }
  for (const [key, mv] of seen) {
    const fs = ef.get(key); const [a, b] = ekeyVerts(key);
    if (fs.length !== 2) continue;
    const opp = fs.map(f => { for (let k = 0; k < 3; k++) { const v = m.idx[f * 3 + k]; if (v !== a && v !== b) return v; } return a; });
    for (let i = 0; i < 3; i++) P[mv * 3 + i] = 0.375 * (m.pos[a * 3 + i] + m.pos[b * 3 + i]) + 0.125 * (m.pos[opp[0] * 3 + i] + m.pos[opp[1] * 3 + i]);
  }
  // old vertices move toward their neighbours (Loop weights); vertices on an open rim stay put
  const rimV = new Set(); for (const [key, fs] of ef) if (fs.length !== 2) ekeyVerts(key).forEach(v => rimV.add(v));
  for (let v = 0; v < n0; v++) {
    if (rimV.has(v)) continue;
    const s = nb.start[v], e = nb.start[v + 1], k = e - s; if (!k) continue;
    const beta = k === 3 ? 3 / 16 : 3 / (8 * k);
    for (let i = 0; i < 3; i++) { let sum = 0; for (let j = s; j < e; j++) sum += m.pos[nb.list[j] * 3 + i]; P[v * 3 + i] = m.pos[v * 3 + i] * (1 - k * beta) + sum * beta; }
  }
  return { mesh, newVerts };
}
// Mirror across a plane through the origin of the object: copy, flip, and join corners that sit on the plane
export function mirrorMesh(m, axis = 0, weldEps = 0.01) {
  const b = { pos: Float32Array.from(m.pos), idx: Uint32Array.from(m.idx) };
  for (let i = axis; i < b.pos.length; i += 3) b.pos[i] = -b.pos[i];
  for (let t = 0; t < b.idx.length; t += 3) { const x = b.idx[t + 1]; b.idx[t + 1] = b.idx[t + 2]; b.idx[t + 2] = x; }
  // snap near-plane corners onto the plane so the halves join
  const all = concat(m, b); for (let i = axis; i < all.pos.length; i += 3) if (Math.abs(all.pos[i]) < weldEps) all.pos[i] = 0;
  const w = weld(all, weldEps / 10);
  return removeDuplicateFaces(w.mesh).mesh;
}
// Cut away the half on the negative side of an axis (for mirror modelling)
export function bisectKeep(m, axis = 0) {
  // cut the mesh along the plane (axis = 0) and keep the plus side; crossing triangles are clipped so the cut edge lies on the plane
  const n = nv(m); const pos = Array.from(m.pos); const d = new Float64Array(n);
  let span = 0; for (let v = 0; v < n; v++) span = Math.max(span, Math.abs(m.pos[v * 3 + axis]));
  const eps = Math.max(1e-6, span * 1e-6);
  for (let v = 0; v < n; v++) { let x = m.pos[v * 3 + axis]; if (Math.abs(x) < eps) { x = 0; pos[v * 3 + axis] = 0; } d[v] = x; }
  const cut = new Map();
  const mid = (a, b) => { const k = a < b ? a * 4194304 + b : b * 4194304 + a; let i = cut.get(k); if (i !== undefined) return i; const t = d[a] / (d[a] - d[b]); i = pos.length / 3; for (let c = 0; c < 3; c++) pos.push(pos[a * 3 + c] + (pos[b * 3 + c] - pos[a * 3 + c]) * t); pos[i * 3 + axis] = 0; cut.set(k, i); return i; };
  const keep = [];
  for (let t = 0; t < m.idx.length; t += 3) {
    const tri = [m.idx[t], m.idx[t + 1], m.idx[t + 2]];
    if (tri.every(v => d[v] >= 0)) { keep.push(...tri); continue; }
    if (tri.every(v => d[v] <= 0)) continue;
    const poly = [];
    for (let k = 0; k < 3; k++) { const a = tri[k], b = tri[(k + 1) % 3]; if (d[a] >= 0) poly.push(a); if ((d[a] > 0 && d[b] < 0) || (d[a] < 0 && d[b] > 0)) poly.push(mid(a, b)); }
    for (let k = 1; k + 1 < poly.length; k++) keep.push(poly[0], poly[k], poly[k + 1]);
  }
  return compact({ pos: Float32Array.from(pos), idx: Uint32Array.from(keep) }).mesh;
}
export function mergeVerts(m, verts, at) {
  const c = at || centroid(m, verts); const out = cloneMesh(m);
  for (const v of verts) out.pos.set(c, v * 3);
  const w = weld(out, 1e-6); return { mesh: compact(w.mesh).mesh, merged: w.merged };
}
export function mergeByDistance(m, eps = 0.01) { const w = weld(m, eps); return { mesh: compact(w.mesh).mesh, merged: w.merged, dropped: w.dropped }; }
export function deleteFaces(m, faces) { const keep = []; for (let f = 0; f < nf(m); f++) if (!faces.has(f)) keep.push(m.idx[f * 3], m.idx[f * 3 + 1], m.idx[f * 3 + 2]); return compact({ pos: m.pos, idx: Uint32Array.from(keep) }).mesh; }
export function flipFaces(m, faces) { const out = cloneMesh(m); for (let f = 0; f < nf(m); f++) if (!faces || faces.has(f)) { const x = out.idx[f * 3 + 1]; out.idx[f * 3 + 1] = out.idx[f * 3 + 2]; out.idx[f * 3 + 2] = x; } return out; }
export function smoothVerts(m, verts, strength = 0.5, iterations = 1) {
  const nb = neighbours(m); let pos = Float32Array.from(m.pos);
  for (let it = 0; it < iterations; it++) {
    const next = Float32Array.from(pos);
    for (const v of (verts || range(nv(m)))) { const s = nb.start[v], e = nb.start[v + 1]; if (e === s) continue; for (let i = 0; i < 3; i++) { let sum = 0; for (let j = s; j < e; j++) sum += pos[nb.list[j] * 3 + i]; next[v * 3 + i] = pos[v * 3 + i] + (sum / (e - s) - pos[v * 3 + i]) * strength; } }
    pos = next;
  }
  return { pos, idx: m.idx };
}
function* range(n) { for (let i = 0; i < n; i++) yield i; }

// ---------- checks and repair for printing ----------
export function boundaryLoops(m) {
  const D = directedEdges(m); const dir = { has: k => { const a = Math.floor(k / 4194304), b = k % 4194304; for (let j = D.start[a]; j < D.start[a + 1]; j++) if (D.list[j] === b) return true; return false; } };
  // hole edges, walked backwards (b -> a) so a fill made from the loop faces outward
  const out = new Map(); let count = 0;
  for (let t = 0; t < m.idx.length; t += 3) for (let k = 0; k < 3; k++) { const a = m.idx[t + k], b = m.idx[t + (k + 1) % 3]; if (!dir.has(b * 4194304 + a)) { if (!out.has(b)) out.set(b, []); out.get(b).push(a); count++; } }
  const loops = [];
  for (const s of [...out.keys()]) {
    while ((out.get(s) || []).length) {
      const path = [s]; const at = new Map([[s, 0]]); let cur = s, guard = 0;
      while (guard++ <= count) {
        const l = out.get(cur); if (!l || !l.length) break;
        const n = l.pop();
        if (at.has(n)) { const i = at.get(n); const loop = path.splice(i); for (const v of loop) at.delete(v); if (loop.length >= 3) loops.push(loop); if (n === s && !path.length) break; path.push(n); at.set(n, path.length - 1); cur = n; continue; }
        path.push(n); at.set(n, path.length - 1); cur = n;
      }
      if (guard > count) break;
    }
  }
  return loops;
}
export function fillHoles(m, maxEdges = 5000) {
  const loops = boundaryLoops(m).filter(l => l.length <= maxEdges); if (!loops.length) return { mesh: m, filled: 0 };
  const pos = Array.from(m.pos), idx = Array.from(m.idx);
  for (const l of loops) {
    if (l.length === 3) { idx.push(l[0], l[1], l[2]); continue; }
    const c = centroid(m, l); const ci = pos.length / 3; pos.push(...c);
    for (let i = 0; i < l.length; i++) idx.push(l[i], l[(i + 1) % l.length], ci);
  }
  return { mesh: { pos: Float32Array.from(pos), idx: Uint32Array.from(idx) }, filled: loops.length };
}
export function removeDegenerate(m, minArea = 1e-9) { const keep = []; let n = 0; for (let f = 0; f < nf(m); f++) { if (faceArea(m, f) > minArea) keep.push(m.idx[f * 3], m.idx[f * 3 + 1], m.idx[f * 3 + 2]); else n++; } return { mesh: { pos: m.pos, idx: Uint32Array.from(keep) }, removed: n }; }
export function removeDuplicateFaces(m) { const seen = new Set(); const keep = []; let n = 0; for (let t = 0; t < m.idx.length; t += 3) { const s = [m.idx[t], m.idx[t + 1], m.idx[t + 2]].sort((a, b) => a - b).join(','); if (seen.has(s)) { n++; continue; } seen.add(s); keep.push(m.idx[t], m.idx[t + 1], m.idx[t + 2]); } return { mesh: { pos: m.pos, idx: Uint32Array.from(keep) }, removed: n }; }
// Remove extra faces on edges shared by more than two (keeps the two largest)
export function fixOverusedEdges(m) {
  const ef = edgeFaces(m); const drop = new Set();
  for (const fs of ef.values()) if (fs.length > 2) { const live = fs.filter(f => !drop.has(f)).sort((a, b) => faceArea(m, b) - faceArea(m, a)); for (const f of live.slice(2)) drop.add(f); }
  return { mesh: drop.size ? deleteFaces(m, drop) : m, removed: drop.size };
}
// Make every triangle in a connected piece wind the same way, then turn pieces inside out where their volume is negative
export function fixWinding(m) {
  const out = cloneMesh(m); const ef = edgeFaces(out); const n = nf(out); const seen = new Uint8Array(n); let flipped = 0; let pieces = 0;
  const has = (f, a, b) => { for (let k = 0; k < 3; k++) if (out.idx[f * 3 + k] === a && out.idx[f * 3 + (k + 1) % 3] === b) return true; return false; };
  for (let s = 0; s < n; s++) {
    if (seen[s]) continue; pieces++; const comp = [s]; seen[s] = 1;
    for (let q = 0; q < comp.length; q++) {
      const f = comp[q];
      for (let k = 0; k < 3; k++) {
        const a = out.idx[f * 3 + k], b = out.idx[f * 3 + (k + 1) % 3];
        for (const g of ef.get(ekey(a, b))) {
          if (g === f || seen[g]) continue;
          if (has(g, a, b)) { const x = out.idx[g * 3 + 1]; out.idx[g * 3 + 1] = out.idx[g * 3 + 2]; out.idx[g * 3 + 2] = x; flipped++; }
          seen[g] = 1; comp.push(g);
        }
      }
    }
    let vol = 0; for (const f of comp) { const a = vtx(out, out.idx[f * 3]), b = vtx(out, out.idx[f * 3 + 1]), c = vtx(out, out.idx[f * 3 + 2]); vol += a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]); }
    if (vol < 0) for (const f of comp) { const x = out.idx[f * 3 + 1]; out.idx[f * 3 + 1] = out.idx[f * 3 + 2]; out.idx[f * 3 + 2] = x; flipped++; }
  }
  return { mesh: out, flipped, pieces };
}
export function meshStats(m) {
  const { open, over } = edgeUse(m);
  let vol = 0; for (let f = 0; f < nf(m); f++) { const a = vtx(m, m.idx[f * 3]), b = vtx(m, m.idx[f * 3 + 1]), c = vtx(m, m.idx[f * 3 + 2]); vol += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6; }
  return { verts: nv(m), faces: nf(m), openEdges: open, overusedEdges: over, holes: open ? boundaryLoops(m).length : 0, volume: vol, watertight: open === 0 && over === 0 };
}
// The whole repair in one go, with a plain list of what changed
export function repair(m, { weldEps = 0.001 } = {}) {
  const notes = []; let cur = m;
  const w = weld(cur, weldEps); cur = w.mesh; if (w.merged) notes.push(`Joined ${w.merged} loose corners`);
  const d = removeDegenerate(cur); cur = d.mesh; if (d.removed + w.dropped) notes.push(`Removed ${d.removed + w.dropped} zero-size triangles`);
  const u = removeDuplicateFaces(cur); cur = u.mesh; if (u.removed) notes.push(`Removed ${u.removed} doubled triangles`);
  const o = fixOverusedEdges(cur); cur = o.mesh; if (o.removed) notes.push(`Removed ${o.removed} triangles that made an edge shared by more than two faces`);
  const fw = fixWinding(cur); cur = fw.mesh; if (fw.flipped) notes.push(`Turned ${fw.flipped} triangles the right way out`);
  const h = fillHoles(cur); cur = h.mesh; if (h.filled) notes.push(`Closed ${h.filled} hole${h.filled > 1 ? 's' : ''}`);
  cur = compact(cur).mesh;
  const st = meshStats(cur);
  if (!notes.length) notes.push('Nothing needed fixing');
  return { mesh: cur, notes, stats: st };
}

// ---------- UV projection (per triangle corner, for display and export) ----------
// pos is a non-indexed list of corners (9 numbers per triangle). mode: box, planar, cylinder, sphere. scale: mm per texture tile.
export function projectUV(pos, mode = 'box', { scale = 50, rot = 0, offset = [0, 0], seams = null, angle = 66 } = {}) {
  if (mode === 'smart') return smartUV(pos, { scale, rot, offset, seams, angle });
  const n = pos.length / 3, uv = new Float32Array(n * 2); const cr = Math.cos(rot * Math.PI / 180), sr = Math.sin(rot * Math.PI / 180);
  let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], pos[i + k]); hi[k] = Math.max(hi[k], pos[i + k]); }
  const c = lo.map((v, k) => (v + hi[k]) / 2), h = Math.max(1e-6, hi[1] - lo[1]);
  for (let t = 0; t < n; t += 3) {
    const a = [pos[t * 3], pos[t * 3 + 1], pos[t * 3 + 2]], b = [pos[t * 3 + 3], pos[t * 3 + 4], pos[t * 3 + 5]], cc = [pos[t * 3 + 6], pos[t * 3 + 7], pos[t * 3 + 8]];
    const fn = cross(sub(b, a), sub(cc, a)); const ax = [Math.abs(fn[0]), Math.abs(fn[1]), Math.abs(fn[2])];
    const dom = ax[0] >= ax[1] && ax[0] >= ax[2] ? 0 : ax[1] >= ax[2] ? 1 : 2;
    let seamFix = 0;
    if (mode === 'cylinder' || mode === 'sphere') { const angs = [a, b, cc].map(p => Math.atan2(p[0] - c[0], p[2] - c[2])); if (Math.max(...angs) - Math.min(...angs) > Math.PI) seamFix = 1; }
    for (let k = 0; k < 3; k++) {
      const i = t + k; const p = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]]; let u, v;
      if (mode === 'planar') { u = p[0] / scale; v = p[1] / scale; }
      else if (mode === 'cylinder' || mode === 'sphere') {
        let ang = Math.atan2(p[0] - c[0], p[2] - c[2]); if (seamFix && ang < 0) ang += Math.PI * 2;
        const circ = 2 * Math.PI * Math.max(hi[0] - lo[0], hi[2] - lo[2]) / 2;
        u = ang / (2 * Math.PI) * circ / scale;
        v = mode === 'cylinder' ? (p[1] - lo[1]) / scale : (Math.asin(Math.max(-1, Math.min(1, (p[1] - c[1]) / (h / 2)))) / Math.PI + 0.5) * (h * Math.PI / 2) / scale;
      } else { // box: pick the plane the triangle faces most
        const s = fn[dom] >= 0 ? 1 : -1;
        if (dom === 0) { u = -s * p[2] / scale; v = p[1] / scale; } else if (dom === 1) { u = p[0] / scale; v = -s * p[2] / scale; } else { u = s * p[0] / scale; v = p[1] / scale; }
      }
      uv[i * 2] = u * cr - v * sr + offset[0]; uv[i * 2 + 1] = u * sr + v * cr + offset[1];
    }
  }
  return uv;
}

// ---------- smart unwrap with seams (version 4) ----------
// Splits the surface into islands: an island never crosses a marked seam, and stays within `angle` degrees of the
// direction of its first triangle. Each island is laid flat on its own plane, then all islands are packed into one square.
// pos: corner soup (9 numbers per triangle). seams: flat list [x1,y1,z1,x2,y2,z2, ...] of edge ends.
export const seamKey = v => Math.round(v * 1000);
export function smartUV(pos, { scale = 40, rot = 0, offset = [0, 0], seams = null, angle = 66 } = {}) {
  const nT = pos.length / 9, uv = new Float32Array(nT * 6);
  if (!nT) return uv;
  const ids = new Map(); const vid = new Int32Array(nT * 3);
  for (let i = 0; i < nT * 3; i++) { const k = seamKey(pos[i * 3]) + ',' + seamKey(pos[i * 3 + 1]) + ',' + seamKey(pos[i * 3 + 2]); let id = ids.get(k); if (id === undefined) { id = ids.size; ids.set(k, id); } vid[i] = id; }
  const ek = (a, b) => (a < b ? a * 4194304 + b : b * 4194304 + a);
  const edgeTris = new Map();
  for (let t = 0; t < nT; t++) for (let k = 0; k < 3; k++) { const key = ek(vid[t * 3 + k], vid[t * 3 + (k + 1) % 3]); const l = edgeTris.get(key); if (l) l.push(t); else edgeTris.set(key, [t]); }
  const seamSet = new Set();
  if (seams) for (let i = 0; i + 5 < seams.length; i += 6) { const a = ids.get(seamKey(seams[i]) + ',' + seamKey(seams[i + 1]) + ',' + seamKey(seams[i + 2])), b = ids.get(seamKey(seams[i + 3]) + ',' + seamKey(seams[i + 4]) + ',' + seamKey(seams[i + 5])); if (a !== undefined && b !== undefined) seamSet.add(ek(a, b)); }
  const tn = new Float64Array(nT * 3), area = new Float64Array(nT);
  for (let t = 0; t < nT; t++) { const o = t * 9; const ab = [pos[o + 3] - pos[o], pos[o + 4] - pos[o + 1], pos[o + 5] - pos[o + 2]], ac = [pos[o + 6] - pos[o], pos[o + 7] - pos[o + 1], pos[o + 8] - pos[o + 2]]; const c = cross(ab, ac); const l = Math.hypot(c[0], c[1], c[2]); area[t] = l / 2; if (l > 0) { tn[t * 3] = c[0] / l; tn[t * 3 + 1] = c[1] / l; tn[t * 3 + 2] = c[2] / l; } }
  const lim = Math.cos(angle * Math.PI / 180); const chart = new Int32Array(nT).fill(-1); const charts = [];
  for (let s = 0; s < nT; s++) {
    if (chart[s] >= 0) continue; const id = charts.length; const N = [tn[s * 3], tn[s * 3 + 1], tn[s * 3 + 2]]; const list = [s]; chart[s] = id;
    for (let q = 0; q < list.length; q++) { const t = list[q]; for (let k = 0; k < 3; k++) { const key = ek(vid[t * 3 + k], vid[t * 3 + (k + 1) % 3]); if (seamSet.has(key)) continue; for (const u of edgeTris.get(key)) { if (chart[u] >= 0) continue; if (tn[u * 3] * N[0] + tn[u * 3 + 1] * N[1] + tn[u * 3 + 2] * N[2] < lim) continue; chart[u] = id; list.push(u); } } }
    charts.push({ tris: list });
  }
  // lay each island flat on the plane of its average direction
  let total = 0;
  for (const c of charts) {
    const N = [0, 0, 0]; for (const t of c.tris) for (let k = 0; k < 3; k++) N[k] += tn[t * 3 + k] * area[t];
    if (Math.hypot(...N) < 1e-12) { N[0] = tn[c.tris[0] * 3]; N[1] = tn[c.tris[0] * 3 + 1]; N[2] = tn[c.tris[0] * 3 + 2]; if (Math.hypot(...N) < 1e-12) N[2] = 1; }
    const n = N.map(v => v / (Math.hypot(...N) || 1)); const helper = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    let U = cross(helper, n); const lu = Math.hypot(...U) || 1; U = U.map(v => v / lu); const V = cross(n, U);
    let lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
    for (const t of c.tris) for (let k = 0; k < 3; k++) { const i = t * 3 + k; const p = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]]; const u = dot(p, U), v = dot(p, V); uv[i * 2] = u; uv[i * 2 + 1] = v; lo = [Math.min(lo[0], u), Math.min(lo[1], v)]; hi = [Math.max(hi[0], u), Math.max(hi[1], v)]; }
    c.lo = lo; c.w = Math.max(1e-6, hi[0] - lo[0]); c.h = Math.max(1e-6, hi[1] - lo[1]); total += c.w * c.h;
  }
  // shelf packing: tallest islands first, rows about as wide as the whole is tall
  const gap = Math.sqrt(total) * 0.02; const rowW = Math.max(Math.sqrt(total) * 1.15, ...charts.map(c => c.w)); const order = charts.slice().sort((a, b) => b.h - a.h);
  let x = 0, y = 0, rowH = 0, W = 0;
  for (const c of order) { if (x > 0 && x + c.w > rowW) { y += rowH + gap; x = 0; rowH = 0; } c.x = x; c.y = y; x += c.w + gap; rowH = Math.max(rowH, c.h); W = Math.max(W, x - gap); }
  const H = y + rowH; const fit = 1 / Math.max(W, H, 1e-9); const rep = 40 / Math.max(1, scale);
  const cr = Math.cos(rot * Math.PI / 180), sr = Math.sin(rot * Math.PI / 180);
  for (const c of charts) for (const t of c.tris) for (let k = 0; k < 3; k++) { const i = t * 3 + k; const u = (uv[i * 2] - c.lo[0] + c.x) * fit * rep, v = (uv[i * 2 + 1] - c.lo[1] + c.y) * fit * rep; uv[i * 2] = u * cr - v * sr + offset[0]; uv[i * 2 + 1] = u * sr + v * cr + offset[1]; }
  smartUV.last = { islands: charts.length, seams: seamSet.size };
  return uv;
}

// ---------- sculpt brushes (change pos in place; return how many corners moved) ----------
// hit: brush centre (local coords), n: surface normal there, r: radius, s: strength (mm per dab), sym: mirror across x = 0
// ---------- speed-ups for big meshes ----------
// a hash grid of corners, so a brush looks only at corners near it instead of every corner of the mesh
export function vertexGrid(mesh, cell) {
  const P = mesh.pos, n = P.length / 3, inv = 1 / cell; const map = new Map(); const key = new Float64Array(n);
  const q = t => Math.min(131071, Math.max(0, Math.floor(t * inv) + 65536)); const kc = (x, y, z) => x * 17179869184 + y * 131072 + z;
  const k = (x, y, z) => kc(q(x), q(y), q(z));
  for (let v = 0; v < n; v++) { const kk = k(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); key[v] = kk; const l = map.get(kk); if (l) l.push(v); else map.set(kk, [v]); }
  return {
    cell, inv,
    near(c, r, out) {
      const x0 = q(c[0] - r), x1 = q(c[0] + r), y0 = q(c[1] - r), y1 = q(c[1] + r), z0 = q(c[2] - r), z1 = q(c[2] + r);
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) { const l = map.get(kc(x, y, z)); if (l) for (const v of l) out.push(v); }
      return out;
    },
    moved(v) { const kk = k(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); if (kk === key[v]) return; const l = map.get(key[v]); if (l) { const i = l.indexOf(v); if (i >= 0) { l[i] = l[l.length - 1]; l.pop(); } } const m = map.get(kk); if (m) m.push(v); else map.set(kk, [v]); key[v] = kk; },
  };
}
// for each corner, the triangles that use it (start/list arrays)
export function vertexFaces(mesh) {
  const n = mesh.pos.length / 3, I = mesh.idx; const count = new Uint32Array(n + 1);
  for (let i = 0; i < I.length; i++) count[I[i] + 1]++;
  for (let i = 0; i < n; i++) count[i + 1] += count[i];
  const start = count.slice(), fill = count.slice(0, n), list = new Uint32Array(I.length);
  for (let i = 0; i < I.length; i++) list[fill[I[i]]++] = (i / 3) | 0;
  return { start, list };
}
// recompute the shading normals only around the corners that moved (same maths as a full recompute)
export function updateNormalsNear(mesh, vf, verts, N) {
  const P = mesh.pos, I = mesh.idx; const near = new Set();
  for (const v of verts) for (let j = vf.start[v]; j < vf.start[v + 1]; j++) { const f = vf.list[j]; near.add(I[f * 3]); near.add(I[f * 3 + 1]); near.add(I[f * 3 + 2]); }
  for (const v of near) {
    let x = 0, y = 0, z = 0;
    for (let j = vf.start[v]; j < vf.start[v + 1]; j++) {
      const f = vf.list[j], a = I[f * 3] * 3, b = I[f * 3 + 1] * 3, c = I[f * 3 + 2] * 3;
      const ux = P[c] - P[b], uy = P[c + 1] - P[b + 1], uz = P[c + 2] - P[b + 2], wx = P[a] - P[b], wy = P[a + 1] - P[b + 1], wz = P[a + 2] - P[b + 2];
      x += uy * wz - uz * wy; y += uz * wx - ux * wz; z += ux * wy - uy * wx;
    }
    const l = Math.hypot(x, y, z) || 1; N[v * 3] = x / l; N[v * 3 + 1] = y / l; N[v * 3 + 2] = z / l;
  }
  return near.size;
}

export function sculptDab(mesh, ctx, brush, hit, n, r, s, opt = {}) {
  const centres = [[hit, n]]; if (opt.sym) centres.push([[-hit[0], hit[1], hit[2]], [-n[0], n[1], n[2]]]);
  let moved = 0; const P = mesh.pos; const G = ctx.grid, T = ctx.touched;
  for (const [c, nn] of centres) {
    const r2 = r * r; const list = [];
    if (G) { for (const v of G.near(c, r, [])) { const dx = P[v * 3] - c[0], dy = P[v * 3 + 1] - c[1], dz = P[v * 3 + 2] - c[2]; const d2 = dx * dx + dy * dy + dz * dz; if (d2 < r2) list.push(v, d2); } }
    else for (let v = 0; v < P.length / 3; v++) { const dx = P[v * 3] - c[0], dy = P[v * 3 + 1] - c[1], dz = P[v * 3 + 2] - c[2]; const d2 = dx * dx + dy * dy + dz * dz; if (d2 < r2) list.push(v, d2); }
    if (!list.length) continue;
    const fall = d2 => { const t = 1 - Math.sqrt(d2) / r; return t * t * (3 - 2 * t); };
    if (brush === 'smooth') {
      const nb = ctx.nb; const next = new Map();
      for (let i = 0; i < list.length; i += 2) { const v = list[i]; const st = nb.start[v], e = nb.start[v + 1]; if (e === st) continue; const avg = [0, 0, 0]; for (let j = st; j < e; j++) for (let k = 0; k < 3; k++) avg[k] += P[nb.list[j] * 3 + k] / (e - st); const w = Math.min(1, fall(list[i + 1]) * Math.min(1, s)) * (opt.mask ? 1 - opt.mask[v] : 1); next.set(v, [0, 1, 2].map(k => P[v * 3 + k] + (avg[k] - P[v * 3 + k]) * w)); }
      for (const [v, p] of next) { P.set(p, v * 3); moved++; if (G) G.moved(v); if (T) T.add(v); }
      continue;
    }
    let plane = null;
    if (brush === 'clay' || brush === 'flatten') { const avg = [0, 0, 0]; let wsum = 0; for (let i = 0; i < list.length; i += 2) { const w = fall(list[i + 1]); wsum += w; for (let k = 0; k < 3; k++) avg[k] += P[list[i] * 3 + k] * w; } plane = avg.map(x => x / (wsum || 1)); }
    const VN = ctx.normals;
    for (let i = 0; i < list.length; i += 2) {
      const v = list[i], w = fall(list[i + 1]) * s * (opt.mask ? 1 - opt.mask[v] : 1); if (w === 0) continue;
      let d;
      if (brush === 'inflate') d = [VN[v * 3] * w, VN[v * 3 + 1] * w, VN[v * 3 + 2] * w];
      else if (brush === 'clay') { const h = (P[v * 3] - plane[0]) * nn[0] + (P[v * 3 + 1] - plane[1]) * nn[1] + (P[v * 3 + 2] - plane[2]) * nn[2]; const push = Math.max(0, w - Math.max(0, h) * 0.5); d = nn.map(x => x * push); }
      else if (brush === 'flatten') { const h = (P[v * 3] - plane[0]) * nn[0] + (P[v * 3 + 1] - plane[1]) * nn[1] + (P[v * 3 + 2] - plane[2]) * nn[2]; d = nn.map(x => -x * h * Math.min(1, w)); }
      else d = nn.map(x => x * w); // draw
      if (opt.invert) d = d.map(x => -x);
      P[v * 3] += d[0]; P[v * 3 + 1] += d[1]; P[v * 3 + 2] += d[2]; moved++; if (G) G.moved(v); if (T) T.add(v);
    }
  }
  return moved;
}
// grab: remember the corners near the start, then move them with the pointer
export function grabStart(mesh, hit, r, sym, mask) {
  const P = mesh.pos; const out = [];
  const add = (c, sx) => { for (let v = 0; v < P.length / 3; v++) { const d = Math.hypot(P[v * 3] - c[0], P[v * 3 + 1] - c[1], P[v * 3 + 2] - c[2]); if (d < r) { const t = 1 - d / r; out.push({ v, w: t * t * (3 - 2 * t) * (mask ? 1 - mask[v] : 1), sx, base: [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]] }); } } };
  add(hit, 1); if (sym) add([-hit[0], hit[1], hit[2]], -1);
  const seen = new Map(); for (const g of out) { const e = seen.get(g.v); if (!e || e.w < g.w) seen.set(g.v, g); }
  return [...seen.values()];
}
export function grabMove(mesh, grabbed, delta) { for (const g of grabbed) { mesh.pos[g.v * 3] = g.base[0] + delta[0] * g.w * g.sx; mesh.pos[g.v * 3 + 1] = g.base[1] + delta[1] * g.w; mesh.pos[g.v * 3 + 2] = g.base[2] + delta[2] * g.w; } }
// split long edges until the mesh has enough detail for sculpting (each pass splits edges longer than maxLen)
export function refineToLength(m, maxLen, maxFaces = 400000) {
  let cur = m;
  for (let pass = 0; pass < 8; pass++) {
    const long = new Set(); for (let t = 0; t < cur.idx.length; t += 3) for (let k = 0; k < 3; k++) { const a = cur.idx[t + k], b = cur.idx[t + (k + 1) % 3]; if (len(sub(vtx(cur, a), vtx(cur, b))) > maxLen) long.add(ekey(a, b)); }
    if (!long.size || nf(cur) * 2 > maxFaces) break;
    cur = splitEdges(cur, long).mesh;
  }
  return cur;
}

// ---------- version 3: plane cuts, ring cuts, knife, dynamic detail, masks ----------
// Cut every triangle of the chosen faces that crosses the plane n·p = d (both sides kept). Faces next to a cut edge
// are split too, so the mesh stays closed. Returns the new mesh and the corners that now lie on the cut.
export function splitByPlane(m, n, d, faceSet) {
  const N = norm(n); const dist = new Float64Array(nv(m)); let span = 0;
  for (let v = 0; v < nv(m); v++) { dist[v] = m.pos[v * 3] * N[0] + m.pos[v * 3 + 1] * N[1] + m.pos[v * 3 + 2] * N[2] - d; span = Math.max(span, Math.abs(dist[v])); }
  const eps = Math.max(1e-7, span * 1e-7);
  const edges = new Set(); const onPlane = new Set();
  for (let f = 0; f < nf(m); f++) {
    if (faceSet && !faceSet.has(f)) continue;
    for (let k = 0; k < 3; k++) { const a = m.idx[f * 3 + k], b = m.idx[f * 3 + (k + 1) % 3]; if (Math.abs(dist[a]) <= eps) onPlane.add(a); if ((dist[a] > eps && dist[b] < -eps) || (dist[a] < -eps && dist[b] > eps)) edges.add(ekey(a, b)); }
  }
  if (!edges.size) return { mesh: m, cutVerts: onPlane, cut: 0 };
  const r = splitEdges(m, edges, (a, b) => dist[a] / (dist[a] - dist[b]));
  const cutVerts = new Set([...r.newVerts, ...onPlane]);
  return { mesh: r.mesh, cutVerts, cut: edges.size };
}
// edges whose two corners are both in the set (to select a cut ring)
export function edgesAmong(m, verts) { const s = new Set(); for (let t = 0; t < m.idx.length; t += 3) for (let k = 0; k < 3; k++) { const a = m.idx[t + k], b = m.idx[t + (k + 1) % 3]; if (verts.has(a) && verts.has(b)) s.add(ekey(a, b)); } return s; }
// Ring cut: new edge rings across an edge, like a loop cut. The cut follows the band of faces that the plane
// (square to the edge) meets next to that edge, so another part of the shape at the same height is left alone.
export function ringCut(m, a, b, count = 1) {
  let cur = m; const pa = vtx(m, a), pb = vtx(m, b); const dir = norm(sub(pb, pa)); const all = [];
  if (!(len(sub(pb, pa)) > 0)) throw new Error('That edge has no length.');
  for (let i = 1; i <= count; i++) {
    const p = pa.map((x, k) => x + (pb[k] - x) * i / (count + 1)); const d = dot(dir, p);
    const sd = v => dot(dir, vtx(cur, v)) - d;
    const straddle = f => { let pos = false, neg = false; for (let k = 0; k < 3; k++) { const x = sd(cur.idx[f * 3 + k]); if (x > 1e-9) pos = true; else if (x < -1e-9) neg = true; } return pos && neg; };
    // seed: the crossing face nearest the cut point
    let seed = -1, best = Infinity;
    for (let f = 0; f < nf(cur); f++) { if (!straddle(f)) continue; const c = faceCenter(cur, f); const dd = len(sub(c, p)); if (dd < best) { best = dd; seed = f; } }
    if (seed < 0) continue;
    const ef = edgeFaces(cur); const band = new Set([seed]); const stack = [seed];
    while (stack.length) { const f = stack.pop(); for (let k = 0; k < 3; k++) { const x = cur.idx[f * 3 + k], y = cur.idx[f * 3 + (k + 1) % 3]; const sx = sd(x), sy = sd(y); if (!((sx > 1e-9 && sy < -1e-9) || (sx < -1e-9 && sy > 1e-9))) continue; for (const g of ef.get(ekey(x, y)) || []) if (!band.has(g) && straddle(g)) { band.add(g); stack.push(g); } } }
    const r = splitByPlane(cur, dir, d, band); cur = r.mesh; all.push(r.cutVerts);
  }
  if (cur === m) throw new Error('Nothing to cut across that edge.');
  const edges = new Set(); for (const ring of all) for (const k of edgesAmong(cur, ring)) edges.add(k);
  return { mesh: cur, cutVerts: new Set(all.flatMap(x => [...x])), edges };
}
// add detail where the brush is: split edges longer than maxLen near the centre (dynamic detail for sculpting)
export function localRefine(m, c, r, maxLen, { sym = false, maxFaces = 600000, passes = 3 } = {}) {
  let cur = m; let changed = false; const centres = sym ? [c, [-c[0], c[1], c[2]]] : [c];
  for (let pass = 0; pass < passes; pass++) {
    if (nf(cur) * 2 > maxFaces) break;
    const near = v => { const p = vtx(cur, v); return centres.some(q => len(sub(p, q)) < r); };
    const long = new Set();
    for (let t = 0; t < cur.idx.length; t += 3) for (let k = 0; k < 3; k++) { const a = cur.idx[t + k], b = cur.idx[t + (k + 1) % 3]; if ((near(a) || near(b)) && len(sub(vtx(cur, a), vtx(cur, b))) > maxLen) long.add(ekey(a, b)); }
    if (!long.size) break;
    cur = splitEdges(cur, long).mesh; changed = true;
  }
  return { mesh: cur, changed };
}
