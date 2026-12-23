// NEXORA 3D STUDIO: bones and skinning (version 4). Pure maths, no three.js, so it runs in tests and in the geometry code.
// A rig lives on one part, in that part's own (local, Y-up) space:
//   rig = { bones: [{ name, head: [x,y,z], tail: [x,y,z], parent: index or -1 }], pose: [[rx,ry,rz] degrees per bone] }
// Posing turns a bone around its head, in the part's axes, after its parent has moved it (like a GLB joint with no rest turn).
// Skin weights are made automatically from each corner's distance to the bones (up to 4 bones per corner).

export const MAX_BONES = 64;
const DEG = Math.PI / 180;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const finite3 = v => Array.isArray(v) && v.length === 3 && v.every(n => typeof n === 'number' && isFinite(n));

// rotation matrix (row-major 3x3) for Euler angles in degrees, X then Y then Z order like three.js 'XYZ' (M = Rx * Ry * Rz)
export function eulerMatrix(r) {
  const [x, y, z] = r.map(v => v * DEG); const a = Math.cos(x), b = Math.sin(x), c = Math.cos(y), d = Math.sin(y), e = Math.cos(z), f = Math.sin(z);
  const ae = a * e, af = a * f, be = b * e, bf = b * f;
  return [c * e, -c * f, d, af + be * d, ae - bf * d, -b * c, bf - ae * d, be + af * d, a * c];
}
// 3x4 affine matrices as [r00,r01,r02,t0, r10,r11,r12,t1, r20,r21,r22,t2]
const ident = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
function mulA(A, B) {
  const o = new Array(12);
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) o[i * 4 + j] = A[i * 4] * B[j] + A[i * 4 + 1] * B[4 + j] + A[i * 4 + 2] * B[8 + j];
    o[i * 4 + 3] = A[i * 4] * B[3] + A[i * 4 + 1] * B[7] + A[i * 4 + 2] * B[11] + A[i * 4 + 3];
  }
  return o;
}
// turning by R about point h: T(h) R T(-h)
function aboutPoint(R, h) { const t = [h[0] - (R[0] * h[0] + R[1] * h[1] + R[2] * h[2]), h[1] - (R[3] * h[0] + R[4] * h[1] + R[5] * h[2]), h[2] - (R[6] * h[0] + R[7] * h[1] + R[8] * h[2])]; return [R[0], R[1], R[2], t[0], R[3], R[4], R[5], t[1], R[6], R[7], R[8], t[2]]; }
export const applyA = (M, p) => [M[0] * p[0] + M[1] * p[1] + M[2] * p[2] + M[3], M[4] * p[0] + M[5] * p[1] + M[6] * p[2] + M[7], M[8] * p[0] + M[9] * p[1] + M[10] * p[2] + M[11]];

// skinning matrix of every bone for a pose (parents always come before children)
export function boneMatrices(rig, pose = rig.pose) {
  const out = [];
  rig.bones.forEach((b, i) => { const r = pose?.[i] || [0, 0, 0]; const local = aboutPoint(eulerMatrix(r), b.head); out.push(b.parent >= 0 ? mulA(out[b.parent], local) : local); });
  return out;
}
export const isPosed = rig => !!rig?.bones?.length && (rig.pose || []).some(r => r && (r[0] || r[1] || r[2]));
export const zeroPose = rig => rig.bones.map(() => [0, 0, 0]);

// where a bone is after posing (head and tail), for drawing
export function posedBone(rig, i, mats = boneMatrices(rig)) { const b = rig.bones[i]; const M = b.parent >= 0 ? mats[b.parent] : ident(); const L = mulA(M, aboutPoint(eulerMatrix(rig.pose?.[i] || [0, 0, 0]), b.head)); return { head: applyA(L, b.head), tail: applyA(L, b.tail) }; }

function segDist2(p, a, b) { const ab = sub(b, a), ap = sub(p, a); const t = Math.max(0, Math.min(1, dot(ap, ab) / (dot(ab, ab) || 1))); const q = [a[0] + ab[0] * t - p[0], a[1] + ab[1] * t - p[1], a[2] + ab[2] * t - p[2]]; return dot(q, q); }
// automatic skin weights: each corner follows its nearest bones (inverse distance, 4 bones at most, weights add up to 1)
export function autoWeights(pos, rig) {
  const n = pos.length / 3, B = rig.bones.length; const joints = new Uint16Array(n * 4), weights = new Float32Array(n * 4);
  let span = 0; for (const b of rig.bones) span = Math.max(span, Math.sqrt(dot(sub(b.tail, b.head), sub(b.tail, b.head))));
  const eps = Math.max(1e-6, (span * 0.05) ** 2);
  const d = new Float64Array(B);
  // a part of a many-part character may follow only some bones (version 13): a hand never follows the other arm
  const allow = Array.isArray(rig.only) && rig.only.length ? rig.only.filter(j => Number.isInteger(j) && j >= 0 && j < B) : null;
  for (let v = 0; v < n; v++) {
    const p = [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]];
    for (let j = 0; j < B; j++) d[j] = segDist2(p, rig.bones[j].head, rig.bones[j].tail);
    const order = (allow || Array.from({ length: B }, (_, j) => j)).slice().sort((x, y) => d[x] - d[y]).slice(0, 4);
    let ws = order.map(j => 1 / (d[j] + eps) ** 2); const sum = ws.reduce((s, x) => s + x, 0) || 1; ws = ws.map(x => x / sum);
    // drop tiny shares so far bones do not drag the shape
    const kept = ws.map(x => (x < 0.02 ? 0 : x)); const s2 = kept.reduce((s, x) => s + x, 0) || 1;
    for (let k = 0; k < 4; k++) { joints[v * 4 + k] = order[k] ?? 0; weights[v * 4 + k] = (kept[k] || 0) / s2; }
  }
  return { joints, weights };
}
// move corners by their bones (linear blend skinning)
export function deform(pos, skin, mats) {
  const n = pos.length / 3, out = new Float32Array(pos.length);
  for (let v = 0; v < n; v++) {
    const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2]; let ox = 0, oy = 0, oz = 0;
    for (let k = 0; k < 4; k++) { const w = skin.weights[v * 4 + k]; if (!w) continue; const M = mats[skin.joints[v * 4 + k]]; ox += w * (M[0] * x + M[1] * y + M[2] * z + M[3]); oy += w * (M[4] * x + M[5] * y + M[6] * z + M[7]); oz += w * (M[8] * x + M[9] * y + M[10] * z + M[11]); }
    out[v * 3] = ox; out[v * 3 + 1] = oy; out[v * 3 + 2] = oz;
  }
  return out;
}
export function posedPositions(pos, rig, pose = rig.pose) { return deform(pos, skinWeights(pos, rig), boneMatrices(rig, pose)); }

// ---------- weight painting (version 6) ----------
// A painted stroke is a soft ball in the part's own space: { b: bone, c: [x,y,z], r: radius mm, s: strength 0-1, m: 1 add or -1 remove }.
// Strokes are kept (not per-corner numbers), so the paint still fits after the shape is changed or rebuilt finer.
export const MAX_PAINT = 4000;
const smoothFall = t => (t >= 1 ? 0 : 1 - t * t * (3 - 2 * t));
// the bone that takes the weight that is painted away from bone b
function fallbackBone(rig, b) { const p = rig.bones[b]?.parent; if (p >= 0) return p; const c = rig.bones.findIndex(x => x.parent === b); return c; }
// one corner, one stroke: change bone b's share by f, keep the total at 1, keep the 4 biggest
function paintCorner(skin, v, rig, b, f, m) {
  const J = [], W = [];
  for (let k = 0; k < 4; k++) { const w = skin.weights[v * 4 + k]; if (w > 0) { J.push(skin.joints[v * 4 + k]); W.push(w); } }
  let i = J.indexOf(b); if (i < 0) { J.push(b); W.push(0); i = J.length - 1; }
  const wb = W[i];
  if (m > 0) {
    const nb = wb + (1 - wb) * f; const rest = 1 - wb; const k2 = rest > 1e-9 ? (1 - nb) / rest : 0;
    for (let k = 0; k < W.length; k++) if (k !== i) W[k] *= k2; W[i] = nb;
  } else {
    const nb = wb * (1 - f); const give = wb - nb; if (give <= 0) return;
    let others = 0; for (let k = 0; k < W.length; k++) if (k !== i) others += W[k];
    if (others > 1e-9) { for (let k = 0; k < W.length; k++) if (k !== i) W[k] += give * W[k] / others; }
    else { const t = fallbackBone(rig, b); if (t < 0) return; let j = J.indexOf(t); if (j < 0) { J.push(t); W.push(0); j = J.length - 1; } W[j] += give; }
    W[i] = nb;
  }
  const ord = J.map((_, k) => k).sort((x, y) => W[y] - W[x]).slice(0, 4); let sum = 0; for (const k of ord) sum += W[k];
  for (let k = 0; k < 4; k++) { const o = ord[k]; skin.joints[v * 4 + k] = o === undefined ? 0 : J[o]; skin.weights[v * 4 + k] = o === undefined || !(sum > 0) ? 0 : W[o] / sum; }
}
// corners grouped in a grid so a stroke only looks at corners near it
export function cornerGrid(pos, cell) {
  const g = new Map(); const n = pos.length / 3;
  for (let v = 0; v < n; v++) { const key = Math.floor(pos[v * 3] / cell) + ',' + Math.floor(pos[v * 3 + 1] / cell) + ',' + Math.floor(pos[v * 3 + 2] / cell); let a = g.get(key); if (!a) g.set(key, a = []); a.push(v); }
  return { g, cell };
}
// apply strokes (in order) to skin weights, in place; returns the corners that changed
export function applyStrokes(pos, skin, rig, strokes, grid) {
  if (!strokes?.length) return 0;
  const maxR = Math.max(...strokes.map(s => s.r)); if (!grid || grid.cell < maxR) grid = cornerGrid(pos, Math.max(1e-3, maxR));
  let changed = 0; const { g, cell } = grid;
  for (const s of strokes) {
    if (!(s.b >= 0 && s.b < rig.bones.length) || !(s.r > 0) || !(s.s > 0)) continue;
    const lo = s.c.map(x => Math.floor((x - s.r) / cell)), hi = s.c.map(x => Math.floor((x + s.r) / cell)); const r2 = s.r * s.r;
    for (let a = lo[0]; a <= hi[0]; a++) for (let b = lo[1]; b <= hi[1]; b++) for (let c = lo[2]; c <= hi[2]; c++) {
      const list = g.get(a + ',' + b + ',' + c); if (!list) continue;
      for (const v of list) {
        const dx = pos[v * 3] - s.c[0], dy = pos[v * 3 + 1] - s.c[1], dz = pos[v * 3 + 2] - s.c[2]; const d2 = dx * dx + dy * dy + dz * dz; if (d2 >= r2) continue;
        const f = Math.min(1, s.s) * smoothFall(Math.sqrt(d2) / s.r); if (f <= 1e-4) continue;
        paintCorner(skin, v, rig, s.b, f, s.m < 0 ? -1 : 1); changed++;
      }
    }
  }
  return changed;
}
// the weights the bones use: automatic, then the painted strokes on top
export function skinWeights(pos, rig) { const skin = autoWeights(pos, rig); if (rig.paint?.length) applyStrokes(pos, skin, rig, rig.paint); return skin; }
// how much bone b moves each corner (0 to 1), for showing the paint
export function boneWeight(skin, b, n) { const out = new Float32Array(n); for (let v = 0; v < n; v++) for (let k = 0; k < 4; k++) if (skin.joints[v * 4 + k] === b) out[v] += skin.weights[v * 4 + k]; return out; }
export function cleanPaint(arr, nb) {
  if (!Array.isArray(arr)) return null; const out = [];
  for (const s of arr.slice(0, MAX_PAINT)) {
    if (!s || !Number.isInteger(s.b) || s.b < 0 || s.b >= nb || !finite3(s.c)) continue;
    const r = +s.r, st = +s.s; if (!(r > 0) || !isFinite(r) || !(st > 0) || !isFinite(st)) continue;
    out.push({ b: s.b, c: s.c.map(v => Math.max(-5000, Math.min(5000, Math.round(v * 1000) / 1000))), r: Math.max(0.1, Math.min(500, r)), s: Math.max(0.01, Math.min(1, st)), m: s.m < 0 ? -1 : 1 });
  }
  return out.length ? out : null;
}

// ---------- IK (version 6): turn a chain of bones so the end of the last one reaches a point ----------
// Euler angles (degrees, XYZ like eulerMatrix) of a row-major 3x3 rotation
export function matToEuler(R) {
  const y = Math.asin(Math.max(-1, Math.min(1, R[2]))); let x, z;
  if (Math.abs(R[2]) < 0.9999999) { x = Math.atan2(-R[5], R[8]); z = Math.atan2(-R[1], R[0]); } else { x = Math.atan2(R[7], R[4]); z = 0; }
  return [x, y, z].map(v => Math.round(v / DEG * 100) / 100);
}
const rot3 = M => [M[0], M[1], M[2], M[4], M[5], M[6], M[8], M[9], M[10]];
const mul3 = (A, B) => { const o = new Array(9); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o[i * 3 + j] = A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j]; return o; };
const tr3 = A => [A[0], A[3], A[6], A[1], A[4], A[7], A[2], A[5], A[8]];
// rotation that turns direction u onto direction v (both unit)
function turnOnto(u, v) {
  const c = Math.max(-1, Math.min(1, dot(u, v))); let ax = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; let s = Math.hypot(...ax);
  if (s < 1e-9) { if (c > 0) return null; ax = Math.abs(u[0]) < 0.9 ? [0, -u[2], u[1]] : [-u[2], 0, u[0]]; s = Math.hypot(...ax); }
  const [x, y, z] = ax.map(a => a / s); const a = Math.atan2(s < 1e-9 ? 0 : Math.hypot(...[u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]), c); const C = Math.cos(a), S = Math.sin(a), t = 1 - C;
  return [t * x * x + C, t * x * y - S * z, t * x * z + S * y, t * x * y + S * z, t * y * y + C, t * y * z - S * x, t * x * z - S * y, t * y * z + S * x, t * z * z + C];
}
export function chainOf(rig, end, length) { const out = []; let b = end; while (b >= 0 && out.length < length) { out.push(b); b = rig.bones[b].parent; } return out; }
export function boneTip(rig, i, pose = rig.pose) { return applyA(boneMatrices(rig, pose)[i], rig.bones[i].tail); }
// cyclic coordinate descent: returns { pose, dist } and does not change the rig
export function solveIK(rig, end, target, length = 2, iters = 40, tol = 0.05) {
  const pose = rig.bones.map((_, i) => (rig.pose?.[i] || [0, 0, 0]).slice()); const chain = chainOf(rig, end, length);
  let dist = Infinity;
  for (let it = 0; it < iters; it++) {
    for (const j of chain) {
      const mats = boneMatrices(rig, pose); const E = applyA(mats[end], rig.bones[end].tail); const H = applyA(mats[j], rig.bones[j].head);
      const a = sub(E, H), b = sub(target, H); const la = Math.hypot(...a), lb = Math.hypot(...b); if (la < 1e-6 || lb < 1e-6) continue;
      const Q = turnOnto(a.map(x => x / la), b.map(x => x / lb)); if (!Q) continue;
      const p = rig.bones[j].parent; const Rp = p >= 0 ? rot3(mats[p]) : [1, 0, 0, 0, 1, 0, 0, 0, 1];
      pose[j] = matToEuler(mul3(mul3(tr3(Rp), mul3(Q, Rp)), eulerMatrix(pose[j])));
    }
    const E = boneTip(rig, end, pose); dist = Math.hypot(...sub(E, target)); if (dist < tol) break;
  }
  return { pose, dist };
}

// ---------- ready-made bone sets, fitted to the part's size ----------
const bone = (name, head, tail, parent) => ({ name, head: head.map(v => Math.round(v * 100) / 100), tail: tail.map(v => Math.round(v * 100) / 100), parent });
export function chainRig(min, max, count = 4) {
  const ext = sub(max, min); const ax = ext[0] >= ext[1] && ext[0] >= ext[2] ? 0 : ext[1] >= ext[2] ? 1 : 2; const c = min.map((v, k) => (v + max[k]) / 2);
  const bones = []; for (let i = 0; i < count; i++) { const a = c.slice(), b = c.slice(); a[ax] = min[ax] + ext[ax] * i / count; b[ax] = min[ax] + ext[ax] * (i + 1) / count; bones.push(bone('Bone ' + (i + 1), a, b, i - 1)); }
  return { bones, pose: zeroPose({ bones }) };
}
// standing character, Y up, facing +Z: hips, chest, head, two arms (2 bones each), two legs (2 bones each)
export function bipedRig(min, max) {
  const W = max[0] - min[0], H = max[1] - min[1]; const cx = (min[0] + max[0]) / 2, cz = (min[2] + max[2]) / 2; const y = f => min[1] + H * f;
  const bones = [
    bone('Hips', [cx, y(0.42), cz], [cx, y(0.58), cz], -1),
    bone('Chest', [cx, y(0.58), cz], [cx, y(0.74), cz], 0),
    bone('Head', [cx, y(0.74), cz], [cx, max[1], cz], 1),
    bone('Upper arm L', [cx + W * 0.14, y(0.68), cz], [cx + W * 0.32, y(0.6), cz], 1),
    bone('Lower arm L', [cx + W * 0.32, y(0.6), cz], [cx + W * 0.5, y(0.5), cz], 3),
    bone('Upper arm R', [cx - W * 0.14, y(0.68), cz], [cx - W * 0.32, y(0.6), cz], 1),
    bone('Lower arm R', [cx - W * 0.32, y(0.6), cz], [cx - W * 0.5, y(0.5), cz], 5),
    bone('Upper leg L', [cx + W * 0.14, y(0.42), cz], [cx + W * 0.14, y(0.2), cz], 0),
    bone('Lower leg L', [cx + W * 0.14, y(0.2), cz], [cx + W * 0.14, min[1], cz], 7),
    bone('Upper leg R', [cx - W * 0.14, y(0.42), cz], [cx - W * 0.14, y(0.2), cz], 0),
    bone('Lower leg R', [cx - W * 0.14, y(0.2), cz], [cx - W * 0.14, min[1], cz], 9),
  ];
  return { bones, pose: zeroPose({ bones }) };
}
// add a bone that continues bone i (same direction, same length)
export function extendBone(rig, i) {
  const b = rig.bones[i]; const d = sub(b.tail, b.head);
  if (rig.bones.length >= MAX_BONES) throw new Error(`A part can have at most ${MAX_BONES} bones.`);
  rig.bones.push(bone(b.name + ' end', b.tail, [b.tail[0] + d[0], b.tail[1] + d[1], b.tail[2] + d[2]], i)); rig.pose.push([0, 0, 0]);
  return rig.bones.length - 1;
}
// remove bone i; its children move up to its parent
export function removeBone(rig, i) {
  const gone = rig.bones[i]; const map = []; let j = 0;
  rig.bones.forEach((_, k) => { map[k] = k === i ? -1 : j++; });
  rig.bones = rig.bones.filter((_, k) => k !== i).map(b => ({ ...b, parent: b.parent === i ? (gone.parent >= 0 ? map[gone.parent] : -1) : b.parent >= 0 ? map[b.parent] : -1 }));
  rig.pose = (rig.pose || []).filter((_, k) => k !== i);
  if (rig.paint) { rig.paint = rig.paint.filter(s => s.b !== i).map(s => ({ ...s, b: map[s.b] })); if (!rig.paint.length) delete rig.paint; }
  return map;
}
// check a rig from a file: bad parts are dropped so a damaged file cannot break the app
export function cleanRig(x) {
  if (!x || typeof x !== 'object' || !Array.isArray(x.bones)) return null;
  const bones = [];
  for (const b of x.bones.slice(0, MAX_BONES)) {
    if (!b || !finite3(b.head) || !finite3(b.tail)) break;
    const p = Number.isInteger(b.parent) && b.parent >= 0 && b.parent < bones.length ? b.parent : -1;
    bones.push({ name: String(b.name || 'Bone ' + (bones.length + 1)).slice(0, 40), head: b.head.map(v => Math.max(-5000, Math.min(5000, v))), tail: b.tail.map(v => Math.max(-5000, Math.min(5000, v))), parent: p });
  }
  if (!bones.length) return null;
  const pose = bones.map((_, i) => (finite3(x.pose?.[i]) ? x.pose[i].map(v => Math.max(-360, Math.min(360, v))) : [0, 0, 0]));
  const paint = cleanPaint(x.paint, bones.length);
  const out = paint ? { bones, pose, paint } : { bones, pose };
  if (Array.isArray(x.only)) { const only = [...new Set(x.only.filter(j => Number.isInteger(j) && j >= 0 && j < bones.length))].slice(0, 8); if (only.length) out.only = only; }
  return out;
}
