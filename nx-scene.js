// NEXORA 3D STUDIO: project model, transforms, templates, prompt understanding, history.
// Pure JavaScript (no DOM, no WebGL) so every piece here can be tested in Node.

import { cleanRig } from './nx-rig.js';
import { cleanMatGraph } from './nx-mat.js';
import { cleanEmitters } from './nx-particles.js';
import { cleanRecipe, adjustHex } from './nx-tex.js';
import { cleanAssets } from './ai/assets/asset-store.js';
const adjustCol = (h, d) => (/^#[0-9a-f]{6}$/i.test(h || '') ? adjustHex(h, { light: d }) : h);

export const FORMAT = 'nexora3d-project';
export const FORMAT_VERSION = 8; // version 1 to 7 files still open

// ---------- small helpers ----------
let idSeq = 0;
export const newId = (p = 'o') => p + Date.now().toString(36) + (idSeq++).toString(36) + Math.random().toString(36).slice(2, 6);
export const clone = o => JSON.parse(JSON.stringify(o));
// v17h: a copy that shares the big text pieces (meshes, pictures) instead of copying them, for saved versions
export function cloneShared(v) { if (Array.isArray(v)) return v.map(cloneShared); if (v && typeof v === 'object') { if (ArrayBuffer.isView(v)) return v.slice(); const o = {}; for (const k of Object.keys(v)) { const x = v[k]; if (x !== undefined && typeof x !== 'function') o[k] = cloneShared(x); } return o; } return typeof v === 'number' && !Number.isFinite(v) ? null : v; }
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const num = (v, d) => (typeof v === 'number' && isFinite(v) ? v : d);
const deg = Math.PI / 180;

// ---------- materials ----------
export const MATERIALS = {
  plush: { label: 'Plush (soft matte)', metal: 0, rough: 0.95 },
  matte: { label: 'Matte plastic (PLA)', metal: 0, rough: 0.7 },
  satin: { label: 'Satin plastic', metal: 0, rough: 0.45 },
  gloss: { label: 'Glossy plastic', metal: 0, rough: 0.18 },
  ceramic: { label: 'Glazed ceramic', metal: 0, rough: 0.08 },
  rubber: { label: 'Rubber', metal: 0, rough: 1 },
  wood: { label: 'Wood (colour and finish)', metal: 0, rough: 0.75, color: '#a8754a' },
  stone: { label: 'Stone (colour and finish)', metal: 0, rough: 0.9, color: '#9a9590' },
  gold: { label: 'Gold', metal: 1, rough: 0.25, color: '#d4af37' },
  silver: { label: 'Silver', metal: 1, rough: 0.22, color: '#c9ccd1' },
  copper: { label: 'Copper', metal: 1, rough: 0.3, color: '#b87333' },
  glass: { label: 'Glass (see-through)', metal: 0, rough: 0.05, opacity: 0.35 },
  glow: { label: 'Glow (emissive)', metal: 0, rough: 0.5, emissive: 0.8 },
  eye: { label: 'Glossy eye', metal: 0, rough: 0.12 },
  // version 11: bright finishes like the filaments and resins top sellers show (each one sets its own shine)
  silk: { label: 'Silk PLA (shiny, rich)', metal: 0.35, rough: 0.28, clearcoat: 0.6, sheen: 0.3 },
  candy: { label: 'Candy gloss', metal: 0, rough: 0.1, clearcoat: 1 },
  pastel: { label: 'Pastel matte', metal: 0, rough: 0.82, sheen: 0.25 },
  pearl: { label: 'Pearl', metal: 0.15, rough: 0.22, clearcoat: 0.8, sheen: 0.6 },
  velvet: { label: 'Velvet', metal: 0, rough: 0.9, sheen: 1 },
  neon: { label: 'Neon glow', metal: 0, rough: 0.35, emissive: 0.55 },
  chrome: { label: 'Mirror chrome', metal: 1, rough: 0.05, color: '#e8eaee' },
  rosegold: { label: 'Rose gold', metal: 1, rough: 0.2, color: '#e8a898' },
  jelly: { label: 'Jelly (see-through colour)', metal: 0, rough: 0.08, opacity: 1, transmission: 0.75, ior: 1.45, clearcoat: 0.5 },
};
const PRESET_EXTRAS = ['clearcoat', 'sheen', 'transmission', 'ior'];
// bright colours that look good printed in silk and matte filaments (the swatch row in the Materials panel)
export const VIVID_SWATCHES = ['#ff3d9a', '#ff7eb6', '#ffc4dc', '#e0262f', '#ff8a1f', '#ffd21f', '#9ee82a', '#2fbf5a', '#1ed6c8', '#21e0ff', '#2f7bff', '#7a3cff', '#c49cff', '#e3b23c', '#c9ccd2', '#f7f6f2', '#1d1d22', '#8b5a3c'];
export function material(preset = 'matte', color = '#cccccc', extra = {}) {
  const p = MATERIALS[preset] || MATERIALS.matte;
  const m = { preset, color: p.color && !extra.keepColor ? (extra.color || color || p.color) : color, metal: p.metal, rough: p.rough, opacity: p.opacity ?? 1, emissive: p.emissive ?? 0 };
  for (const k of PRESET_EXTRAS) if (p[k] != null) m[k] = p[k];
  return m;
}
export function applyPreset(mat, preset) {
  const p = MATERIALS[preset]; if (!p) return mat;
  const out = { ...mat, preset, metal: p.metal, rough: p.rough, opacity: p.opacity ?? 1, emissive: p.emissive ?? 0, color: p.color || mat.color };
  // the shine of the old finish goes with it; a shine the user set by hand on a plain finish stays
  const old = MATERIALS[mat?.preset]; for (const k of PRESET_EXTRAS) { if (p[k] != null) out[k] = p[k]; else if (old && old[k] != null) delete out[k]; }
  return out;
}
export const COLOR_WORDS = {
  red: '#d62839', crimson: '#b0102c', pink: '#f4a7c0', 'hot pink': '#ff4f9a', 'baby pink': '#f8c8d8', blush: '#f2b5c4', rose: '#e8758f',
  white: '#f5f2ee', cream: '#f3e6cf', ivory: '#f6f0de', beige: '#dcc7a3', tan: '#c99b6d', honey: '#d39b4c', golden: '#d9a441', gold: '#d4af37',
  brown: '#8b5a3c', 'light brown': '#b07a4f', 'dark brown': '#5a3622', chocolate: '#4e2c1d', caramel: '#b4753c', grey: '#9a9a9e', gray: '#9a9a9e',
  silver: '#c9ccd1', black: '#262628', blue: '#3a6fd8', 'light blue': '#9cc7f0', 'baby blue': '#a9d2f3', navy: '#1f2f5c', teal: '#2a9d8f',
  green: '#4f9d58', mint: '#a8e6cf', sage: '#9fbf98', olive: '#7a7d3a', yellow: '#f2c84b', orange: '#f08a3c', peach: '#f6b89a', coral: '#f47c6b',
  purple: '#8a5cc7', lilac: '#b99be0', lavender: '#c7b5e8', violet: '#7c4ddb', maroon: '#7a1c2c', burgundy: '#6d1a2a', rainbow: '#f4a7c0',
};

// ---------- transforms (Three.js compatible: Euler order XYZ, matrix = T * Rx*Ry*Rz * S, column major) ----------
export function compose(p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) {
  const [a, b, c] = r.map(v => v * deg);
  const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cc = Math.cos(c), sc = Math.sin(c);
  // Rotation for order XYZ (same as THREE.Matrix4.makeRotationFromEuler)
  const m11 = cb * cc, m12 = -cb * sc, m13 = sb;
  const m21 = ca * sc + sa * sb * cc, m22 = ca * cc - sa * sb * sc, m23 = -sa * cb;
  const m31 = sa * sc - ca * sb * cc, m32 = sa * cc + ca * sb * sc, m33 = ca * cb;
  const [x, y, z] = s;
  return [m11 * x, m21 * x, m31 * x, 0, m12 * y, m22 * y, m32 * y, 0, m13 * z, m23 * z, m33 * z, 0, p[0], p[1], p[2], 1];
}
export function mul(A, B) {
  const o = new Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += A[k * 4 + r] * B[c * 4 + k]; o[c * 4 + r] = s; }
  return o;
}
export const apply = (M, v) => [M[0] * v[0] + M[4] * v[1] + M[8] * v[2] + M[12], M[1] * v[0] + M[5] * v[1] + M[9] * v[2] + M[13], M[2] * v[0] + M[6] * v[1] + M[10] * v[2] + M[14]];
// Euler XYZ (degrees) that turns +Y to point along dir
export function eulerFromY(dir) {
  const l = Math.hypot(...dir) || 1; const d = dir.map(v => v / l);
  // quaternion from (0,1,0) to d
  let qx = d[2], qy = 0, qz = -d[0], qw = 1 + d[1];
  if (qw < 1e-6) { qx = 1; qy = 0; qz = 0; qw = 0; }
  const ql = Math.hypot(qx, qy, qz, qw); qx /= ql; qy /= ql; qz /= ql; qw /= ql;
  // rotation matrix from quaternion, then Euler XYZ like THREE.Euler.setFromRotationMatrix
  const m11 = 1 - 2 * (qy * qy + qz * qz), m12 = 2 * (qx * qy - qz * qw), m13 = 2 * (qx * qz + qy * qw);
  const m22 = 1 - 2 * (qx * qx + qz * qz), m23 = 2 * (qy * qz - qx * qw), m32 = 2 * (qy * qz + qx * qw), m33 = 1 - 2 * (qx * qx + qy * qy);
  const y = Math.asin(clamp(m13, -1, 1)); let x, z;
  if (Math.abs(m13) < 0.9999999) { x = Math.atan2(-m23, m33); z = Math.atan2(-m12, m11); } else { x = Math.atan2(m32, m22); z = 0; }
  return [x / deg, y / deg, z / deg];
}

// ---------- primitive catalogue (local geometry is centred on the origin, Y is up, sizes in mm) ----------
export const PRIMS = {
  sphere: { label: 'Sphere', geo: { r: 20, seg: 48 }, fields: [['r', 'Radius', 1, 200, 0.5], ['seg', 'Smoothness', 8, 128, 1]] },
  icosphere: { label: 'Icosphere (faceted)', geo: { r: 20, detail: 1 }, fields: [['r', 'Radius', 1, 200, 0.5], ['detail', 'Detail', 0, 3, 1]] },
  box: { label: 'Box', geo: { x: 30, y: 30, z: 30, round: 0 }, fields: [['x', 'Width', 0.4, 400, 0.5], ['y', 'Height', 0.4, 400, 0.5], ['z', 'Depth', 0.4, 400, 0.5], ['round', 'Corner radius', 0, 40, 0.5]] },
  cylinder: { label: 'Cylinder', geo: { r: 15, rTop: 15, h: 30, seg: 64 }, fields: [['r', 'Bottom radius', 0.2, 200, 0.5], ['rTop', 'Top radius', 0, 200, 0.5], ['h', 'Height', 0.4, 400, 0.5], ['seg', 'Sides', 3, 128, 1]] },
  cone: { label: 'Cone', geo: { r: 15, rTop: 0, h: 30, seg: 64 }, fields: [['r', 'Bottom radius', 0.2, 200, 0.5], ['rTop', 'Top radius', 0, 200, 0.5], ['h', 'Height', 0.4, 400, 0.5], ['seg', 'Sides', 3, 128, 1]] },
  torus: { label: 'Torus (ring)', geo: { R: 20, r: 5, seg: 64 }, fields: [['R', 'Ring radius', 1, 200, 0.5], ['r', 'Tube radius', 0.3, 60, 0.25], ['seg', 'Smoothness', 8, 128, 1]] },
  capsule: { label: 'Capsule', geo: { r: 10, h: 30, seg: 40 }, fields: [['r', 'Radius', 0.5, 100, 0.5], ['h', 'Straight length', 0, 300, 0.5], ['seg', 'Smoothness', 8, 96, 1]] },
  heart: { label: 'Puffy heart', geo: { w: 40, d: 16 }, fields: [['w', 'Width', 4, 300, 0.5], ['d', 'Thickness', 1, 120, 0.5]] },
  star: { label: 'Star', geo: { outer: 25, inner: 11, n: 5, d: 8 }, fields: [['outer', 'Outer radius', 2, 200, 0.5], ['inner', 'Inner radius', 1, 200, 0.5], ['n', 'Points', 3, 16, 1], ['d', 'Thickness', 0.6, 100, 0.5]] },
  text: { label: '3D text', geo: { text: 'LOVE', size: 20, d: 5, font: 'Fredoka' }, fields: [['size', 'Letter height', 4, 200, 0.5], ['d', 'Thickness', 0.6, 60, 0.5]] },
};
export const SHAPE_TYPES = [...Object.keys(PRIMS), 'design', 'mesh', 'curve', 'nodes'];

// ---------- curves (version 2) ----------
// tube: a round tube along 3D points; lathe: a profile (x = radius, y = height) spun around the up axis;
// outline: a flat closed outline (x, y on the ground) pushed up to a thickness.
export const CURVES = {
  tube: { label: 'Curve tube', geo: { kind: 'tube', pts: [[-30, 10, 0], [-12, 32, 0], [10, 12, 0], [30, 34, 0]], closed: false, smooth: true, r: 4, seg: 10 }, fields: [['r', 'Tube radius', 0.4, 60, 0.1], ['seg', 'Smoothness', 2, 24, 1]] },
  lathe: { label: 'Lathe (spun profile)', geo: { kind: 'lathe', pts: [[20, 0], [28, 30], [17, 70], [24, 100]], closed: false, smooth: true, seg: 64 }, fields: [['seg', 'Sides', 6, 128, 1]] },
  outline: { label: 'Outline shape', geo: { kind: 'outline', pts: [[0, -26], [26, 4], [13, 23], [0, 11], [-13, 23], [-26, 4]], closed: true, smooth: true, h: 6, seg: 8 }, fields: [['h', 'Thickness', 0.4, 200, 0.2], ['seg', 'Smoothness', 1, 24, 1]] },
};
export function makeCurve(kind, o = {}) {
  const def = CURVES[kind] || CURVES.tube;
  return { id: o.id || newId(), name: o.name || def.label, type: 'curve', parent: o.parent ?? null, visible: true, transform: { p: o.p || [0, 0, 0], r: o.r || [0, 0, 0], s: o.s || [1, 1, 1] }, material: o.material ? clone(o.material) : material('matte', '#f4a7c0'), geo: clone({ ...def.geo, ...(o.geo || {}) }) };
}
// Catmull-Rom through the points; n samples per segment
export function curvePoints(pts, closed, smooth, n = 8) {
  if (!smooth || pts.length < 3) return closed ? pts.concat([pts[0]]) : pts.slice();
  const P = i => closed ? pts[(i + pts.length) % pts.length] : pts[Math.max(0, Math.min(pts.length - 1, i))];
  const segs = closed ? pts.length : pts.length - 1; const out = [];
  for (let i = 0; i < segs; i++) {
    const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
    for (let k = 0; k < n; k++) { const t = k / n, t2 = t * t, t3 = t2 * t; out.push(p1.map((_, d) => 0.5 * (2 * p1[d] + (-p0[d] + p2[d]) * t + (2 * p0[d] - 5 * p1[d] + 4 * p2[d] - p3[d]) * t2 + (-p0[d] + 3 * p1[d] - 3 * p2[d] + p3[d]) * t3))); }
  }
  out.push(closed ? pts[0] : pts[pts.length - 1]);
  return out;
}
// where a curve's points sit in the object's own (Y up) space, for the point handles
export function curveHandle(geo, p) { return geo.kind === 'tube' ? [p[0], p[1], p[2]] : geo.kind === 'lathe' ? [p[0], p[1], 0] : [p[0], (geo.h || 0) / 2, -p[1]]; }
export function curveFromHandle(geo, v) { return geo.kind === 'tube' ? [v[0], v[1], v[2]] : geo.kind === 'lathe' ? [Math.max(0, v[0]), v[1]] : [v[0], -v[2]]; }

// ---------- modifiers (version 2), applied in order, non-destructive ----------
// scatter (version 5): copies of a small shape spread over a surface, joined into one printable solid
export const SCATTER_FIELDS = [['count', 'How many', 1, 400, 1], ['size', 'Size of each (mm)', 0.5, 80, 0.5], ['vary', 'Size variety', 0, 0.9, 0.05], ['seed', 'Random seed', 1, 9999, 1], ['sink', 'Sink into the surface (mm)', 0, 10, 0.1], ['up', 'Only on surfaces facing up', 'bool'], ['align', 'Stand along the surface', 'bool'], ['spin', 'Random spin', 'bool'], ['keep', 'Keep the surface', 'bool']];
export const SCATTER_DEF = { count: 40, size: 4, vary: 0.3, seed: 1, sink: 0.6, up: true, align: true, spin: true, keep: true };
export const MODS = {
  mirror: { label: 'Mirror', fields: [['axis', 'Axis', ['x', 'y', 'z']], ['bisect', 'Cut the other half first', 'bool']], def: { axis: 'x', bisect: true } },
  array: { label: 'Array (copies)', fields: [['mode', 'Layout', ['linear', 'radial']], ['count', 'Copies', 1, 60, 1], ['dx', 'Step X (mm)', -300, 300, 0.5], ['dy', 'Step Y (mm)', -300, 300, 0.5], ['dz', 'Step Z (mm)', -300, 300, 0.5], ['radius', 'Radial distance (mm)', 0, 300, 0.5]], def: { mode: 'linear', count: 3, dx: 40, dy: 0, dz: 0, radius: 40 } },
  subdivide: { label: 'Subdivide (smooth)', fields: [['levels', 'Levels', 1, 3, 1], ['sharp', 'Keep edges sharper than (deg)', 0, 180, 5]], def: { levels: 2, sharp: 60 } },
  round: { label: 'Round edges (bevel)', fields: [['r', 'Radius (mm)', 0.2, 10, 0.1]], def: { r: 1.5 }, heavy: true },
  shell: { label: 'Hollow shell', fields: [['t', 'Wall (mm)', 0.8, 10, 0.1], ['open', 'Open top', 'bool']], def: { t: 2, open: true }, heavy: true },
  boolean: { label: 'Boolean', fields: [['op', 'Operation', ['subtract', 'union', 'intersect']]], def: { op: 'subtract', target: null } },
  twist: { label: 'Twist', fields: [['deg', 'Turn (deg)', -720, 720, 5]], def: { deg: 90 } },
  taper: { label: 'Taper', fields: [['k', 'Top size (x)', 0.05, 3, 0.01]], def: { k: 0.6 } },
  decimate: { label: 'Decimate (fewer triangles)', fields: [['tol', 'Tolerance (mm)', 0.01, 3, 0.01]], def: { tol: 0.2 } },
  scatter: { label: 'Scatter copies (particles)', fields: [['item', 'Copies of', ['sphere', 'star', 'heart', 'cone', 'box', 'part']], ...SCATTER_FIELDS], def: { item: 'sphere', target: null, ...SCATTER_DEF }, heavy: true },
};
export function makeMod(type, o = {}) { const d = MODS[type]; return { id: newId('m'), type, on: true, ...clone(d.def), ...o }; }
function cleanMod(x) {
  const d = x && MODS[x.type]; if (!d) return null;
  const m = { id: typeof x.id === 'string' ? x.id.slice(0, 64) : newId('m'), type: x.type, on: x.on !== false };
  for (const [k, , a, lo, hi] of d.fields) {
    if (Array.isArray(a)) m[k] = a.includes(x[k]) ? x[k] : d.def[k];
    else if (a === 'bool') m[k] = typeof x[k] === 'boolean' ? x[k] : d.def[k];
    else m[k] = clamp(num(x[k], d.def[k]), a, lo);
  }
  if (x.type === 'boolean' || x.type === 'scatter') m.target = typeof x.target === 'string' ? x.target.slice(0, 64) : null;
  return m;
}
// ---------- node shapes (version 5): a part built by connecting nodes; every node is real geometry ----------
const SHAPE_NODES = ['box', 'sphere', 'cylinder', 'cone', 'torus', 'capsule', 'heart', 'star'];
const XYZ = (lab, lo, hi, st) => ['x', 'y', 'z'].map(a => [a, lab + ' ' + a.toUpperCase(), lo, hi, st]);
export const NODE_KINDS = {
  ...Object.fromEntries(SHAPE_NODES.map(k => [k, { label: PRIMS[k].label, cat: 'Shape', ins: [], fields: PRIMS[k].fields, def: { ...PRIMS[k].geo } }])),
  part: { label: 'Copy of a part', cat: 'Shape', ins: [], fields: [['ref', 'Part', 'part']], def: { ref: null } },
  move: { label: 'Move', cat: 'Change', ins: ['Shape'], fields: XYZ('Move (mm)', -500, 500, 0.5), def: { x: 0, y: 0, z: 0 } },
  rotate: { label: 'Turn', cat: 'Change', ins: ['Shape'], fields: XYZ('Turn (deg)', -360, 360, 1), def: { x: 0, y: 0, z: 0 } },
  scale: { label: 'Scale', cat: 'Change', ins: ['Shape'], fields: XYZ('Scale', 0.01, 20, 0.01), def: { x: 1, y: 1, z: 1 } },
  mirror: { label: 'Mirror', cat: 'Change', ins: ['Shape'], fields: MODS.mirror.fields, def: { ...MODS.mirror.def } },
  array: { label: 'Array (copies)', cat: 'Change', ins: ['Shape'], fields: MODS.array.fields, def: { ...MODS.array.def } },
  twist: { label: 'Twist', cat: 'Change', ins: ['Shape'], fields: MODS.twist.fields, def: { ...MODS.twist.def } },
  taper: { label: 'Taper', cat: 'Change', ins: ['Shape'], fields: MODS.taper.fields, def: { ...MODS.taper.def } },
  smooth: { label: 'Smooth (subdivide)', cat: 'Change', ins: ['Shape'], fields: MODS.subdivide.fields, def: { ...MODS.subdivide.def } },
  union: { label: 'Join (union)', cat: 'Combine', ins: ['A', 'B'], fields: [], def: {} },
  subtract: { label: 'Cut B out of A', cat: 'Combine', ins: ['A', 'B'], fields: [], def: {} },
  intersect: { label: 'Keep the overlap', cat: 'Combine', ins: ['A', 'B'], fields: [], def: {} },
  hull: { label: 'Wrap (hull)', cat: 'Combine', ins: ['A', 'B'], fields: [], def: {} },
  scatter: { label: 'Scatter copies (particles)', cat: 'Combine', ins: ['Copies of', 'On surface'], fields: SCATTER_FIELDS, def: { ...SCATTER_DEF } },
  output: { label: 'Output', cat: 'Output', ins: ['Shape'], fields: [], def: {} },
};
export const MAX_NODES = 64;
const nodeId = () => 'n' + Math.random().toString(36).slice(2, 8);
export function makeNode(k, x = 0, y = 0, p = {}) { const D = NODE_KINDS[k]; return { id: nodeId(), k, x, y, p: { ...clone(D.def), ...p }, in: D.ins.map(() => null) }; }
// a small working example: a disc with a ring of eight balls on top
export function defaultGraph() {
  const disc = makeNode('cylinder', 20, 20, { r: 30, rTop: 30, h: 4 });
  const ball = makeNode('sphere', 20, 200, { r: 4, seg: 32 });
  const up = makeNode('move', 230, 200, { y: 3 }); up.in[0] = ball.id;
  const ring = makeNode('array', 440, 200, { mode: 'radial', count: 8, radius: 22 }); ring.in[0] = up.id;
  const join = makeNode('union', 650, 60); join.in = [disc.id, ring.id];
  const out = makeNode('output', 860, 60); out.in[0] = join.id;
  return { nodes: [disc, ball, up, ring, join, out] };
}
export function makeNodesObject(o = {}) {
  return { id: o.id || newId(), name: o.name || 'Node shape', type: 'nodes', parent: o.parent ?? null, visible: true, transform: { p: o.p || [0, 0, 0], r: o.r || [0, 0, 0], s: o.s || [1, 1, 1] }, material: o.material ? clone(o.material) : material('matte', '#9cc7f0'), geo: { graph: o.graph || defaultGraph() } };
}
function cleanFieldVals(fields, src, def) {
  const p = {};
  for (const [k, , a, lo] of fields) {
    if (Array.isArray(a)) p[k] = a.includes(src?.[k]) ? src[k] : def[k];
    else if (a === 'bool') p[k] = typeof src?.[k] === 'boolean' ? src[k] : def[k];
    else if (a === 'part') p[k] = typeof src?.[k] === 'string' ? src[k].slice(0, 64) : null;
    else p[k] = clamp(num(src?.[k], def[k]), a, lo);
  }
  return p;
}
// validates a node graph from a file: known kinds only, numbers in range, links only to nodes that exist, one output
export function cleanGraph(g) {
  if (!g || !Array.isArray(g.nodes)) return null;
  const nodes = []; const ids = new Set(); let outputs = 0;
  for (const x of g.nodes.slice(0, MAX_NODES)) {
    const D = x && NODE_KINDS[x.k]; if (!D) continue;
    if (x.k === 'output' && outputs++) continue;
    let id = typeof x.id === 'string' && /^[A-Za-z0-9_-]{1,24}$/.test(x.id) ? x.id : nodeId(); while (ids.has(id)) id = nodeId(); ids.add(id);
    nodes.push({ id, k: x.k, x: clamp(num(x.x, 0), -5000, 5000), y: clamp(num(x.y, 0), -5000, 5000), p: cleanFieldVals(D.fields, x.p, D.def), in: D.ins.map((_, i) => (Array.isArray(x.in) && typeof x.in[i] === 'string' ? x.in[i] : null)) });
  }
  for (const n of nodes) n.in = n.in.map(s => (s && s !== n.id && ids.has(s) ? s : null));
  if (!outputs) nodes.push({ ...makeNode('output', 600, 40) });
  return { nodes };
}
// would linking from -> to make a loop?
export function graphReaches(graph, fromId, targetId) {
  const by = new Map(graph.nodes.map(n => [n.id, n])); const seen = new Set(); const stack = [fromId];
  while (stack.length) { const id = stack.pop(); if (id === targetId) return true; if (seen.has(id)) continue; seen.add(id); const n = by.get(id); if (n) for (const s of n.in) if (s) stack.push(s); }
  return false;
}
export function graphLayoutKey(graph) { return JSON.stringify(graph.nodes.map(n => [n.id, n.k, n.p, n.in])); }

export const UV_MODES = ['box', 'planar', 'cylinder', 'sphere', 'smart'];
// 4x4 inverse (column-major, affine)
export function invert4(M) {
  const [a, b, c, , d, e, f, , g, h, i, , x, y, z] = M;
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, det = a * A + b * B + c * C;
  if (!det) return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const r = [A, -(b * i - c * h), b * f - c * e, B, a * i - c * g, -(a * f - c * d), C, -(a * h - b * g), a * e - b * d].map(v => v / det);
  const R = [r[0], r[1], r[2], 0, r[3], r[4], r[5], 0, r[6], r[7], r[8], 0, 0, 0, 0, 1];
  const t = apply(R, [x, y, z]); R[12] = -t[0]; R[13] = -t[1]; R[14] = -t[2]; return R;
}

export function makeObject(type, o = {}) {
  const def = PRIMS[type];
  return {
    id: o.id || newId(), name: o.name || def?.label || type, type, parent: o.parent ?? null, visible: o.visible ?? true,
    key: o.key, transform: { p: o.p || [0, 0, 0], r: o.r || [0, 0, 0], s: o.s || [1, 1, 1] },
    material: o.material ? clone(o.material) : material('matte', '#c9a0dc'), geo: { ...(def ? def.geo : {}), ...(o.geo || {}) },
  };
}
export function makeGroup(name, o = {}) {
  return { id: o.id || newId('g'), name, type: 'group', parent: o.parent ?? null, visible: true, transform: { p: o.p || [0, 0, 0], r: o.r || [0, 0, 0], s: o.s || [1, 1, 1] }, gen: o.gen };
}

// ---------- character template (bear, bunny, cat, panda) ----------
export const CHARACTER_PARAMS = [
  { id: 'species', label: 'Animal', type: 'select', options: [['bear', 'Teddy bear'], ['bunny', 'Bunny'], ['cat', 'Cat'], ['panda', 'Panda'], ['dog', 'Puppy'], ['fox', 'Fox'], ['pig', 'Piglet'], ['mouse', 'Mouse'], ['lion', 'Lion'], ['koala', 'Koala'], ['monkey', 'Monkey'], ['elephant', 'Elephant'], ['unicorn', 'Unicorn'], ['frog', 'Frog']], value: 'bear' },
  { id: 'height', label: 'Total height', min: 30, max: 250, step: 1, value: 100, unit: 'mm' },
  { id: 'head', label: 'Head size', min: 0.7, max: 1.45, step: 0.01, value: 1, unit: '×' },
  { id: 'body', label: 'Body size', min: 0.7, max: 1.4, step: 0.01, value: 1, unit: '×' },
  { id: 'chubby', label: 'Chubbiness', min: 0.8, max: 1.35, step: 0.01, value: 1.05, unit: '×' },
  { id: 'ears', label: 'Ear size', min: 0.5, max: 1.6, step: 0.01, value: 1, unit: '×' },
  { id: 'arms', label: 'Arm length', min: 0.6, max: 1.4, step: 0.01, value: 1, unit: '×' },
  { id: 'legs', label: 'Leg length', min: 0.6, max: 1.4, step: 0.01, value: 1, unit: '×' },
  { id: 'muzzle', label: 'Muzzle size', min: 0.5, max: 1.5, step: 0.01, value: 1, unit: '×' },
  { id: 'eyes', label: 'Eye size', min: 0.6, max: 1.7, step: 0.01, value: 1, unit: '×' },
  { id: 'heart', label: 'Holding a heart', type: 'bool', value: true },
  { id: 'heartSize', label: 'Heart size', min: 0.5, max: 1.6, step: 0.01, value: 1, unit: '×' },
  { id: 'clover', label: 'Holding a four-leaf clover (lucky)', type: 'bool', value: false },
  { id: 'ribbon', label: 'Ribbon round the neck', type: 'bool', value: true },
  { id: 'bow', label: 'Bow on the ribbon', type: 'bool', value: true },
  { id: 'tail', label: 'Tail', type: 'bool', value: true },
  { id: 'style', label: 'Style', type: 'select', options: [['smooth', 'Smooth collectible'], ['lowpoly', 'Low-poly']], value: 'smooth' },
  { id: 'fur', label: 'Main colour', type: 'color', value: '#b07a4f' },
  { id: 'accent', label: 'Muzzle, belly and paw colour', type: 'color', value: '#ecd2b2' },
  { id: 'eyeColor', label: 'Eye colour', type: 'color', value: '#1c1717' },
  { id: 'noseColor', label: 'Nose colour', type: 'color', value: '#3a2219' },
  { id: 'heartColor', label: 'Heart colour', type: 'color', value: '#d62839' },
  { id: 'cloverColor', label: 'Clover colour', type: 'color', value: '#2e9e4f' },
  { id: 'ribbonColor', label: 'Ribbon colour', type: 'color', value: '#e8597e' },
  { id: 'finish', label: 'Body finish', type: 'select', options: Object.entries(MATERIALS).filter(([k]) => !['eye', 'glass', 'glow'].includes(k)).map(([k, v]) => [k, v.label]), value: 'plush' },
];
export const SPECIES_COLORS = {
  bear: { fur: '#b07a4f', accent: '#ecd2b2', noseColor: '#3a2219' },
  bunny: { fur: '#f3ece6', accent: '#f6c3d2', noseColor: '#e98aa6' },
  cat: { fur: '#9a9a9e', accent: '#f1eeea', noseColor: '#e98aa6' },
  panda: { fur: '#f5f3ef', accent: '#262628', noseColor: '#1c1c1e' },
  // version 13: ten more animals, each with its own ears, face and tail
  dog: { fur: '#c98b4f', accent: '#f3e2c7', noseColor: '#2a1a14' },
  fox: { fur: '#ec7a2e', accent: '#fff6ec', noseColor: '#1c1414' },
  pig: { fur: '#f8b4c2', accent: '#f28aa3', noseColor: '#c95f7c' },
  mouse: { fur: '#b9b3ae', accent: '#f8bccb', noseColor: '#e6788f' },
  lion: { fur: '#e6ad45', accent: '#f8e3b4', noseColor: '#4a2c1e' },
  koala: { fur: '#a3a5aa', accent: '#f2f0ec', noseColor: '#2a2a2e' },
  monkey: { fur: '#8c5a3a', accent: '#f1d3b0', noseColor: '#3a2219' },
  elephant: { fur: '#a9b0c4', accent: '#f6c9d6', noseColor: '#7b8299' },
  unicorn: { fur: '#fbf8ff', accent: '#f9c8e2', noseColor: '#e9a0c2' },
  frog: { fur: '#72c74e', accent: '#d9f2b8', noseColor: '#2d5a1e' },
};
export const SPECIES = Object.keys(SPECIES_COLORS);
export const SPECIES_NAME = { bear: 'Teddy bear', bunny: 'Bunny', cat: 'Cat', panda: 'Panda', dog: 'Puppy', fox: 'Fox', pig: 'Piglet', mouse: 'Mouse', lion: 'Lion', koala: 'Koala', monkey: 'Monkey', elephant: 'Elephant', unicorn: 'Unicorn', frog: 'Frog' };
export function defaultParams(list) { const o = {}; for (const p of list) o[p.id] = p.value; return o; }

// Build the parts of a cute sitting character. Returns plain part specs (local to the character group).
export function characterParts(P0) {
  const P = { ...defaultParams(CHARACTER_PARAMS), ...P0 };
  const sp = SPECIES.includes(P.species) ? P.species : 'bear';
  const low = P.style === 'lowpoly';
  const ball = low ? 'icosphere' : 'sphere';
  const ballGeo = r => (low ? { r, detail: 1 } : { r, seg: 56 });
  const parts = [];
  const finish = MATERIALS[P.finish] ? P.finish : 'plush';
  const fur = material(finish, P.fur), acc = material(finish, P.accent), dark = material('eye', P.eyeColor), nose = material('gloss', P.noseColor);
  const pandaDark = material(finish, '#262628');
  const earDark = material(finish, adjustCol(P.fur, -0.28)), mane = material(finish, sp === 'lion' ? adjustHex(adjustCol(P.fur, -0.12), { hue: -0.04, sat: 1.2 }) : '#f2c94c');
  const pastel = ['#ffb3d9', '#c9a8ff', '#9fd8ff', '#a8f0c6'].map(c => material('gloss', c));
  const add = (key, name, type, geo, p, extra = {}) => parts.push({ key, name, type, geo, p, r: extra.r || [0, 0, 0], s: extra.s || [1, 1, 1], material: extra.m || fur });
  // an ellipsoid: radius = largest semi-axis, scale stretches the other axes
  const sphere = (key, name, c, r, s, m, rot) => { const rad = s ? Math.max(...s) : r; add(key, name, ball, ballGeo(rad), c, { s: s ? s.map(v => v / rad) : [1, 1, 1], m, r: rot }); };
  const limb = (key, name, a, b, r, m) => {
    const mid = a.map((v, i) => (v + b[i]) / 2), dir = b.map((v, i) => v - a[i]), len = Math.hypot(...dir);
    add(key, name, low ? 'cylinder' : 'capsule', low ? { r, rTop: r * 0.92, h: len + r, seg: 7 } : { r, h: len, seg: 40 }, mid, { r: eulerFromY(dir), m });
  };
  const B = P.body, H = P.head, ch = P.chubby;
  // body (seated), origin at the floor
  const bodyR = [27 * B * ch, 32 * B, 24 * B * ch];
  const bodyC = [0, 4 + bodyR[1], 0];
  sphere('body', 'Body', bodyC, 1, bodyR, fur);
  sphere('belly', 'Belly patch', [0, bodyC[1] - 3 * B, bodyR[2] * 0.62], 1, [bodyR[0] * 0.62, bodyR[1] * 0.66, bodyR[2] * 0.42], acc);
  // head
  const headR = 25 * H;
  const headC = [0, bodyC[1] + bodyR[1] * 0.78 + headR * 0.78, 2 * H];
  sphere('head', 'Head', headC, 1, [headR * 1.04, headR * 0.96, headR * 0.95]);
  // ears
  const E = P.ears;
  for (const sgn of [-1, 1]) {
    const side = sgn < 0 ? 'left' : 'right';
    if (sp === 'bunny') {
      const base = [sgn * headR * 0.38, headC[1] + headR * 0.72, headC[2] - headR * 0.1];
      const tip = [sgn * headR * 0.62, base[1] + 34 * E * H, base[2] - 4 * H];
      sphere('ear' + side, 'Ear ' + side, [(base[0] + tip[0]) / 2, (base[1] + tip[1]) / 2, (base[2] + tip[2]) / 2], 1, [7 * E * H, Math.hypot(tip[1] - base[1], tip[0] - base[0]) / 2 + 6 * H, 4.4 * E * H], fur, [0, 0, -sgn * 14]);
      sphere('inner' + side, 'Inner ear ' + side, [(base[0] + tip[0]) / 2, (base[1] + tip[1]) / 2 + 2 * H, (base[2] + tip[2]) / 2 + 2.6 * E * H], 1, [3.8 * E * H, Math.hypot(tip[1] - base[1], tip[0] - base[0]) / 2 - 1 * H, 2.2 * E * H], acc, [0, 0, -sgn * 14]);
    } else if (sp === 'cat') {
      const c = [sgn * headR * 0.6, headC[1] + headR * 0.82, headC[2] + 1 * H];
      add('ear' + side, 'Ear ' + side, 'cone', { r: 11 * E * H, rTop: 1 * E * H, h: 19 * E * H, seg: low ? 5 : 48 }, c, { r: [0, 0, -sgn * 22], s: [1, 1, 0.6] });
      add('inner' + side, 'Inner ear ' + side, 'cone', { r: 7 * E * H, rTop: 0.6 * E * H, h: 13 * E * H, seg: low ? 5 : 48 }, [c[0], c[1] - 1 * H, c[2] + 4 * E * H], { r: [0, 0, -sgn * 22], s: [1, 1, 0.4], m: acc });
    } else if (sp === 'fox' || sp === 'pig' || sp === 'unicorn') {
      const k = sp === 'fox' ? 1.25 : sp === 'pig' ? 0.75 : 0.6; const c = [sgn * headR * (sp === 'pig' ? 0.62 : 0.56), headC[1] + headR * 0.84, headC[2] + (sp === 'pig' ? 4 : 0) * H];
      add('ear' + side, 'Ear ' + side, 'cone', { r: 11 * k * E * H, rTop: 1 * k * E * H, h: 19 * k * E * H, seg: low ? 5 : 48 }, c, { r: [sp === 'pig' ? 28 : 0, 0, -sgn * 20], s: [1, 1, 0.6] });
      if (sp !== 'pig') add('inner' + side, 'Inner ear ' + side, 'cone', { r: 7 * k * E * H, rTop: 0.6 * k * E * H, h: 13 * k * E * H, seg: low ? 5 : 48 }, [c[0], c[1] - 1 * H, c[2] + 4 * k * E * H], { r: [0, 0, -sgn * 20], s: [1, 1, 0.4], m: acc });
    } else if (sp === 'dog') {
      sphere('ear' + side, 'Ear ' + side, [sgn * headR * 0.92, headC[1] + headR * 0.12, headC[2] - 2 * H], 1, [5.5 * E * H, 15 * E * H, 9 * E * H], earDark, [0, 0, sgn * 14]);
    } else if (sp === 'mouse' || sp === 'koala') {
      const big = sp === 'mouse' ? 16 : 13; const c = [sgn * headR * (sp === 'mouse' ? 0.74 : 0.92), headC[1] + headR * (sp === 'mouse' ? 0.8 : 0.55), headC[2] - 3 * H];
      sphere('ear' + side, 'Ear ' + side, c, 1, [big * E * H, big * E * H, (sp === 'mouse' ? 3.6 : 7) * E * H], fur);
      sphere('inner' + side, 'Inner ear ' + side, [c[0], c[1] - 0.5 * H, c[2] + (sp === 'mouse' ? 2.4 : 4) * E * H], 1, [big * 0.64 * E * H, big * 0.64 * E * H, 2 * E * H], acc);
    } else if (sp === 'monkey') {
      const c = [sgn * headR * 1.02, headC[1] + headR * 0.05, headC[2] - 1 * H];
      sphere('ear' + side, 'Ear ' + side, c, 1, [4 * E * H, 9 * E * H, 9 * E * H], fur);
      sphere('inner' + side, 'Inner ear ' + side, [c[0] + sgn * 1.6 * H, c[1], c[2] + 0.5 * H], 1, [2.4 * E * H, 6 * E * H, 6 * E * H], acc);
    } else if (sp === 'elephant') {
      const c = [sgn * headR * 1.02, headC[1] - headR * 0.02, headC[2] - headR * 0.25];
      sphere('ear' + side, 'Ear ' + side, c, 1, [16 * E * H, 21 * E * H, 4 * E * H], fur, [0, sgn * 38, sgn * -8]);
      sphere('inner' + side, 'Inner ear ' + side, [c[0] + sgn * 0.8 * H, c[1], c[2] + 2.6 * H], 1, [11 * E * H, 15 * E * H, 2 * E * H], acc, [0, sgn * 38, sgn * -8]);
    } else if (sp === 'frog') {
      // no ears: eye bumps on top of the head
      sphere('bump' + side, 'Eye bump ' + side, [sgn * headR * 0.42, headC[1] + headR * 0.7, headC[2] + headR * 0.3], 1, [10 * H, 9 * H, 9 * H], fur);
    } else {
      const c = [sgn * headR * 0.74, headC[1] + headR * 0.7, headC[2] - 3 * H];
      sphere('ear' + side, 'Ear ' + side, c, 1, [10 * E * H, 10 * E * H, 6 * E * H], sp === 'panda' ? pandaDark : fur);
      sphere('inner' + side, 'Inner ear ' + side, [c[0] * 0.98, c[1] - 0.5 * E * H, c[2] + 3.6 * E * H], 1, [6 * E * H, 6 * E * H, 3 * E * H], sp === 'panda' ? fur : acc);
    }
  }
  // face
  const M = P.muzzle, Ey = P.eyes;
  const front = headC[2] + headR * 0.95;
  const muzC = [0, headC[1] - headR * 0.3, front - 5 * M * H];
  if (sp === 'fox') {
    add('muzzle', 'Muzzle', 'cone', { r: 10 * M * H, rTop: 2.2 * M * H, h: 17 * M * H, seg: low ? 6 : 48 }, [0, muzC[1], muzC[2] + 4 * M * H], { r: [90, 0, 0], s: [1.15, 1, 0.8], m: acc });
    sphere('nose', 'Nose', [0, muzC[1] + 0.6 * M * H, muzC[2] + 13 * M * H], 1, [3 * M * H, 2.4 * M * H, 2.2 * M * H], nose);
  } else if (sp === 'pig') {
    add('snout', 'Snout', 'cylinder', { r: 9 * M * H, rTop: 9 * M * H, h: 8 * M * H, seg: low ? 8 : 48 }, [0, muzC[1] + 1 * H, muzC[2] + 3 * M * H], { r: [90, 0, 0], s: [1, 1, 0.8], m: acc });
    for (const sgn of [-1, 1]) sphere('nostril' + (sgn < 0 ? 'left' : 'right'), 'Nostril ' + (sgn < 0 ? 'left' : 'right'), [sgn * 3 * M * H, muzC[1] + 1 * H, muzC[2] + 7.3 * M * H], 1, [1.6 * M * H, 2.2 * M * H, 1.2 * M * H], nose);
  } else if (sp === 'elephant') {
    // a trunk in two pieces that curls forward instead of a muzzle
    const a = [0, headC[1] - headR * 0.18, front - 3 * H], b = [0, headC[1] - headR * 0.72, front + 6 * H], c2 = [0, headC[1] - headR * 0.86, front + 14 * H];
    limb('trunk', 'Trunk', a, b, 6.5 * M * H, fur); limb('trunktip', 'Trunk tip', b, c2, 5 * M * H, fur);
  } else if (sp === 'koala') {
    sphere('nose', 'Nose', [0, headC[1] - headR * 0.12, front + 1.5 * H], 1, [5.5 * M * H, 7.5 * M * H, 4 * M * H], nose);
  } else if (sp === 'frog') {
    for (const sgn of [-1, 1]) sphere('nostril' + (sgn < 0 ? 'left' : 'right'), 'Nostril ' + (sgn < 0 ? 'left' : 'right'), [sgn * 3.5 * H, headC[1] - headR * 0.05, front + 0.6 * H], 1, [1.2 * H, 1.2 * H, 1 * H], nose);
    add('mouth', 'Mouth', 'torus', { R: headR * 0.42, r: 1.1 * H, seg: low ? 10 : 48 }, [0, headC[1] - headR * 0.32, front - headR * 0.12], { r: [-62, 0, 0], s: [1, 1, 0.5], m: nose });
  } else {
    const long = sp === 'dog' ? 1.45 : 1;
    if (sp === 'monkey') sphere('face', 'Face', [0, headC[1] - headR * 0.05, front - 7 * H], 1, [headR * 0.72, headR * 0.68, 7 * H], acc);
    sphere('muzzle', 'Muzzle', [0, muzC[1], muzC[2] + (long - 1) * 6 * M * H], 1, [11 * M * H, 8.5 * M * H, 8 * long * M * H], sp === 'panda' ? fur : acc);
    sphere('nose', 'Nose', [0, muzC[1] + 3.5 * M * H, muzC[2] + 7.2 * M * H + (long - 1) * 13 * M * H], 1, [4.2 * M * H * (sp === 'dog' ? 1.2 : sp === 'mouse' || sp === 'unicorn' ? 0.7 : 1), 3 * M * H, 2.6 * M * H], nose);
  }
  if (sp === 'lion') add('mane', 'Mane', 'torus', { R: headR * 0.98, r: headR * 0.4, seg: low ? 12 : 64 }, [0, headC[1] - headR * 0.04, headC[2] - headR * 0.28], { m: mane });
  if (sp === 'unicorn') {
    add('horn', 'Horn', 'cone', { r: 4.6 * H, rTop: 0.5 * H, h: 24 * H, seg: low ? 6 : 48 }, [0, headC[1] + headR * 0.98, headC[2] + headR * 0.42], { r: [24, 0, 0], m: mane });
    for (let i = 0; i < 4; i++) sphere('mane' + i, 'Mane ' + (i + 1), [0, headC[1] + headR * (0.92 - i * 0.4), headC[2] - headR * (0.5 + i * 0.16)], 1, [8 * H, 8.5 * H, 8 * H], pastel[i]);
  }
  for (const sgn of [-1, 1]) {
    const side = sgn < 0 ? 'left' : 'right';
    const ec = sp === 'frog' ? [sgn * headR * 0.42, headC[1] + headR * 0.74, headC[2] + headR * 0.3 + 8 * H] : [sgn * headR * 0.38, headC[1] + headR * 0.12, front - 3.4 * H];
    if (sp === 'panda') sphere('patch' + side, 'Eye patch ' + side, [ec[0] * 1.05, ec[1] - 0.6 * H, ec[2] - 0.8 * H], 1, [6.5 * H * Ey, 8 * H * Ey, 3.4 * H], pandaDark, [0, 0, sgn * 28]);
    sphere('eye' + side, 'Eye ' + side, [ec[0], ec[1], ec[2] + (sp === 'panda' ? 1 : 0)], 1, [3.4 * Ey * H, 3.9 * Ey * H, 2.8 * Ey * H], dark);
    sphere('shine' + side, 'Eye sparkle ' + side, [ec[0] + sgn * 0.9 * Ey * H, ec[1] + 1.4 * Ey * H, ec[2] + 2.2 * Ey * H + (sp === 'panda' ? 1 : 0)], 1, [1 * Ey * H, 1 * Ey * H, 0.9 * Ey * H], material('gloss', '#ffffff'));
  }
  // arms reach forward to the heart
  const A = P.arms;
  const heartOn = !!P.heart || !!P.clover, hs = P.heartSize; // v17k.1: the clover is held where the heart would be
  const heartC = [0, bodyC[1] + 2 * B, bodyR[2] + 6 * hs];
  for (const sgn of [-1, 1]) {
    const side = sgn < 0 ? 'left' : 'right';
    const sh = [sgn * bodyR[0] * 0.78, bodyC[1] + bodyR[1] * 0.45, 4 * B];
    const reach = heartOn ? [sgn * 11 * hs, heartC[1] + 1, heartC[2] - 2] : [sgn * bodyR[0] * 0.75, bodyC[1] - bodyR[1] * 0.1, bodyR[2] * 0.8];
    const dir = reach.map((v, i) => v - sh[i]); const L0 = Math.hypot(...dir); const L = Math.max(L0 * A, 6);
    const end = sh.map((v, i) => v + dir[i] / L0 * L);
    limb('arm' + side, 'Arm ' + side, sh, end, 8.5 * B, sp === 'panda' ? pandaDark : fur);
  }
  // legs stick forward, sitting
  const Lg = P.legs;
  for (const sgn of [-1, 1]) {
    const side = sgn < 0 ? 'left' : 'right';
    const hip = [sgn * bodyR[0] * 0.55, 13 * B, 6 * B];
    const foot = [sgn * bodyR[0] * 0.72, 11 * B, 6 * B + 30 * Lg * B];
    limb('leg' + side, 'Leg ' + side, hip, foot, 10.5 * B, sp === 'panda' ? pandaDark : fur);
    sphere('pad' + side, 'Foot pad ' + side, [foot[0], foot[1] + 0.6 * B, foot[2] + 8.6 * B], 1, [7.2 * B, 7.8 * B, 2.6 * B], sp === 'panda' ? fur : acc);
  }
  if (P.tail) {
    if (sp === 'cat') limb('tail', 'Tail', [0, 10 * B, -bodyR[2] * 0.8], [bodyR[0] * 0.9, 6 * B, -bodyR[2] * 1.35], 4.5 * B);
    else if (sp === 'dog') limb('tail', 'Tail', [0, 12 * B, -bodyR[2] * 0.85], [0, 28 * B, -bodyR[2] * 1.25], 4 * B);
    else if (sp === 'fox') { sphere('tail', 'Tail', [bodyR[0] * 1.0, 13 * B, -bodyR[2] * 0.55], 1, [11 * B, 10 * B, 22 * B], fur, [0, 58, 0]); sphere('tailtip', 'Tail tip', [bodyR[0] * 1.62, 13 * B, -bodyR[2] * 0.05], 1, [7 * B, 7 * B, 8 * B], acc, [0, 58, 0]); }
    else if (sp === 'pig') add('tail', 'Tail', 'torus', { R: 4.5 * B, r: 1.7 * B, seg: low ? 10 : 48 }, [0, 18 * B, -bodyR[2] * 0.86], {});
    else if (sp === 'mouse') limb('tail', 'Tail', [0, 16 * B, -bodyR[2] * 0.72], [bodyR[0] * 1.4, 4 * B, -bodyR[2] * 1.25], 2.2 * B, acc);
    else if (sp === 'monkey') limb('tail', 'Tail', [0, 16 * B, -bodyR[2] * 0.72], [bodyR[0] * 0.9, 34 * B, -bodyR[2] * 1.3], 3.5 * B);
    else if (sp === 'lion' || sp === 'elephant') { const e = [bodyR[0] * 0.9, 5 * B, -bodyR[2] * 1.3]; limb('tail', 'Tail', [0, 16 * B, -bodyR[2] * 0.72], e, 2.6 * B); sphere('tailtip', 'Tail tip', e, 1, [5 * B, 5 * B, 5 * B], sp === 'lion' ? mane : earDark); }
    else if (sp === 'unicorn') for (let i = 0; i < 3; i++) sphere('tail' + (i || ''), i ? 'Tail ' + (i + 1) : 'Tail', [bodyR[0] * 0.25 * i, (16 - i * 4) * B, -bodyR[2] * (0.95 + i * 0.22)], 1, [7 * B, 7 * B, 7 * B], pastel[(i + 1) % 4]);
    else if (sp === 'koala' || sp === 'frog') { /* no tail */ }
    else sphere('tail', 'Tail', [0, 14 * B, -bodyR[2] * 0.95], 1, sp === 'bunny' ? [9 * B, 9 * B, 8 * B] : [6.5 * B, 6.5 * B, 6 * B], sp === 'panda' ? pandaDark : fur);
  }
  if (P.clover) {
    // four heart-shaped leaves round a centre, tips inwards, and a short stem: the lucky four-leaf clover
    const cm = material('gloss', P.cloverColor || '#2e9e4f'); const w = 14 * hs, off = w * 0.5; const cz = heartC[2] + 3 * hs; // leaves apart and in front of the paws, so the four hearts read as a clover
    for (let i = 0; i < 4; i++) { const a = 45 + i * 90, rad = a * Math.PI / 180; add('clover' + (i || ''), i ? 'Clover leaf ' + (i + 1) : 'Clover leaf', 'heart', { w, d: 5 * hs }, [heartC[0] - Math.sin(rad) * off, heartC[1] + Math.cos(rad) * off, cz], { r: [-8, 0, a], m: cm }); }
    add('cloverstem', 'Clover stem', 'capsule', { r: 1.6 * hs, h: 12 * hs, seg: 24 }, [heartC[0] + 2.5 * hs, heartC[1] - 9 * hs, cz - 1], { r: [0, 0, -20], m: cm });
  } else if (heartOn) add('heart', 'Heart', 'heart', { w: 30 * hs, d: 12 * hs }, heartC, { r: [-8, 0, 0], m: material('gloss', P.heartColor) });
  if (P.ribbon) {
    const neckY = bodyC[1] + bodyR[1] * 0.78; const nr = Math.max(bodyR[0], bodyR[2]) * 0.62;
    add('ribbon', 'Ribbon', 'torus', { R: nr, r: 2.6 * B, seg: low ? 10 : 64 }, [0, neckY, 1.4 * B], { r: [90, 0, 0], s: [bodyR[0] * 0.62 / nr * 1.02, bodyR[2] * 0.62 / nr * 1.08, 1], m: material('satin', P.ribbonColor) });
    if (P.bow) {
      const fz = 1.4 * B + bodyR[2] * 0.62 * 1.08 + 1.5 * B;
      const bc = [0, neckY + 0.5 * B, fz];
      for (const sgn of [-1, 1]) sphere('bow' + (sgn < 0 ? 'left' : 'right'), 'Bow loop ' + (sgn < 0 ? 'left' : 'right'), [sgn * 8 * B, bc[1], bc[2] - 0.6 * B], 1, [7.5 * B, 5 * B, 3.2 * B], material('satin', P.ribbonColor), [0, 0, sgn * 18]);
      sphere('knot', 'Bow knot', [0, bc[1], bc[2] + 0.4 * B], 1, [3.4 * B, 3.8 * B, 3.2 * B], material('satin', P.ribbonColor));
    }
  }
  // scale everything so the whole figure is P.height tall
  let top = -Infinity, bot = Infinity;
  for (const p of parts) { top = Math.max(top, partTop(p)); bot = Math.min(bot, partBottom(p)); }
  const k = P.height / (top - bot); // the whole figure, feet to ears, is P.height tall
  for (const p of parts) { p.p = p.p.map(v => v * k); p.p[1] -= bot * k; p.geo = scaleGeo(p.geo, k); }
  return parts;
}
// scale the length fields of a shape (not its smoothness or counts)
export function scaleGeo(geo, k) {
  const g = { ...geo };
  for (const f of ['r', 'rTop', 'h', 'R', 'w', 'd', 'outer', 'inner', 'x', 'y', 'z', 'round', 'size']) if (typeof g[f] === 'number') g[f] = Math.round(g[f] * k * 1000) / 1000;
  return g;
}
function partTop(p) { return partExtent(p, 1); }
function partBottom(p) { return partExtent(p, -1); }
// v17k.1: exact for round parts (sphere, capsule), so "60 mm tall" really is 60 mm; other shapes use their box corners
function partExtent(p, dir) {
  const M = compose(p.p, p.r, p.s); const o = apply(M, [0, 0, 0]);
  const col = v => apply(M, v)[1] - o[1]; const row = [col([1, 0, 0]), col([0, 1, 0]), col([0, 0, 1])]; const len = Math.hypot(...row);
  if (p.type === 'sphere' || p.type === 'icosphere') return o[1] + dir * p.geo.r * len;
  if (p.type === 'capsule') { const h = (p.geo.h || 0) / 2; const e1 = o[1] + row[1] * h, e2 = o[1] - row[1] * h; return dir > 0 ? Math.max(e1, e2) + p.geo.r * len : Math.min(e1, e2) - p.geo.r * len; } // straight part along local y
  if (p.type === 'cylinder' || p.type === 'cone') {
    // two circles (bottom radius r at y = -h/2, top radius rTop at y = +h/2, in the local x-z plane)
    const h = (p.geo.h || 0) / 2, ring = Math.hypot(row[0], row[2]); const ends = [[-h, p.geo.r ?? 0], [h, p.geo.rTop ?? p.geo.r ?? 0]];
    const vals = ends.map(([y, r]) => o[1] + row[1] * y + dir * r * ring); return dir > 0 ? Math.max(...vals) : Math.min(...vals);
  }
  const b = localBounds(p.type, p.geo); let e = dir > 0 ? -Infinity : Infinity;
  for (const x of [b[0][0], b[1][0]]) for (const y of [b[0][1], b[1][1]]) for (const z of [b[0][2], b[1][2]]) { const v = apply(M, [x, y, z])[1]; e = dir > 0 ? Math.max(e, v) : Math.min(e, v); }
  return e;
}
export function localBounds(type, g) {
  switch (type) {
    case 'sphere': case 'icosphere': return [[-g.r, -g.r, -g.r], [g.r, g.r, g.r]];
    case 'box': return [[-g.x / 2, -g.y / 2, -g.z / 2], [g.x / 2, g.y / 2, g.z / 2]];
    case 'cylinder': case 'cone': { const r = Math.max(g.r, g.rTop); return [[-r, -g.h / 2, -r], [r, g.h / 2, r]]; }
    case 'torus': return [[-g.R - g.r, -g.R - g.r, -g.r], [g.R + g.r, g.R + g.r, g.r]];
    case 'capsule': return [[-g.r, -g.h / 2 - g.r, -g.r], [g.r, g.h / 2 + g.r, g.r]];
    case 'heart': return [[-g.w / 2, -g.w / 2, -g.d / 2], [g.w / 2, g.w / 2, g.d / 2]];
    case 'star': return [[-g.outer, -g.outer, -g.d / 2], [g.outer, g.outer, g.d / 2]];
    default: return [[-10, -10, -10], [10, 10, 10]];
  }
}

// ---------- templates ----------
export const TEMPLATES = {
  character: { label: 'Cute character', params: CHARACTER_PARAMS, build: characterParts },
};
// Create (or rebuild) a template group with its parts. Keeps the group's transform and any part material the user changed.
export function buildTemplate(project, tpl, params, existingGroupId) {
  const T = TEMPLATES[tpl]; if (!T) throw new Error('Unknown template ' + tpl);
  const P = { ...defaultParams(T.params), ...params };
  let g = existingGroupId && project.objects.find(o => o.id === existingGroupId);
  const old = g ? project.objects.filter(o => o.parent === g.id) : [];
  const keepMat = new Map(old.filter(o => o.matEdited).map(o => [o.key, o.material]));
  if (!g) { g = makeGroup(nameFor(P), { gen: { template: tpl, params: P, method: 'Procedural character template' } }); project.objects.push(g); }
  else { g.gen = { ...g.gen, template: tpl, params: P }; project.objects = project.objects.filter(o => o.parent !== g.id); }
  for (const s of T.build(P)) {
    const o = makeObject(s.type, { name: s.name, key: s.key, parent: g.id, p: s.p, r: s.r, s: s.s, geo: s.geo, material: keepMat.get(s.key) || s.material });
    if (keepMat.has(s.key)) o.matEdited = true;
    project.objects.push(o);
  }
  return g;
}
function nameFor(P) { return SPECIES_NAME[P.species] || 'Character'; }
// Detach the parts from the template so each can be edited freely (sliders no longer rebuild them).
export function detachTemplate(project, gid) { const g = project.objects.find(o => o.id === gid); if (g?.gen) { g.gen = { ...g.gen, detached: true, template: null }; } return g; }

// ---------- prompt understanding (local, no AI) ----------
const SPECIES_WORDS = [[/\b(unicorn|unicorns)\b/, 'unicorn'], [/\b(teddy|bear|bears)\b/, 'bear'], [/\b(bunny|rabbit|bunnies|khargosh)\b/, 'bunny'], [/\b(cat|kitten|kitty|cats|billi)\b/, 'cat'], [/\bpanda\b/, 'panda'], [/\b(dog|puppy|doggy|doggo|pup|kutta)\b/, 'dog'], [/\b(fox|foxes|lomri)\b/, 'fox'], [/\b(pig|piggy|piglet)\b/, 'pig'], [/\b(mouse|mice|chuha)\b/, 'mouse'], [/\b(lion|lioness|sher)\b/, 'lion'], [/\bkoala\b/, 'koala'], [/\b(monkey|bandar)\b/, 'monkey'], [/\b(elephant|haathi|hathi)\b/, 'elephant'], [/\b(frog|froggy|toad|maindak)\b/, 'frog']];
export const PRODUCT_WORDS = [
  // v17k.1: the four benchmark products (checked before the general words below, so "moon lantern" is not the diamond one)
  [/\b(lady ?bugs?|ladybirds?)( glass| drink| wine)? (markers?|charms?)\b|\b(glass|drink|wine) (markers?|charms?)\b/, 'ladybug-glass-marker'],
  [/\bmoon( phases?)? lanterns?\b/, 'moon-lantern'], [/\baxolotls?\b/, 'flexi-axolotl'],
  [/\b(plant|garden|herb|seedling) (labels?|markers?|stakes?|tags?)\b/, 'plant-label'],
  [/\bphone (stand|holder)\b/, 'heart-phone-stand'], [/\bvase\b/, 'twisted-heart-vase'], [/\b(tea ?light|candle holder)\b/, 'heart-tealight'],
  [/\b(ring dish|trinket dish|jewel(le)?ry dish|dish)\b/, 'heart-dish'], [/\bcookie cutter\b/, 'heart-cookie-cutter'], [/\b(planter|plant pot|flower pot)\b/, 'ribbed-planter'],
  [/\b(pen (cup|holder)|pencil (cup|holder))\b/, 'bear-pen-cup'], [/\bcoaster\b/, 'love-coaster'], [/\b(ornament|bow)\b/, 'bow-ornament'],
  [/\b(name )?(keychain|key chain|keyring|key ring|name tag)\b/, 'name-keychain'], [/\bfridge magnet\b/, 'star-fridge-magnet'], [/\blantern\b/, 'diamond-lantern'],
  [/\bkeycap\b/, 'mx-keycap'], [/\bfidget spinner\b/, 'fidget-spinner'], [/\b(display base|figure base|figure stand)\b/, 'figure-stand'],
];
// the shape each product template has built in: a template is only used when the request asks for that shape (or for no other shape)
export const PRESET_SHAPE = { 'moon-lantern': 'moon', 'ladybug-glass-marker': 'ladybug', 'heart-phone-stand': 'heart', 'twisted-heart-vase': 'heart', 'heart-tealight': 'heart', 'heart-dish': 'heart', 'heart-cookie-cutter': 'heart', 'bear-pen-cup': 'bear', 'love-coaster': 'heart', 'bow-ornament': 'bow', 'star-fridge-magnet': 'star', 'diamond-lantern': 'diamond', 'mx-keycap': 'heart', 'fidget-spinner': 'flower' };
const SHAPE_WORDS = ['heart', 'star', 'house', 'flower', 'moon', 'cloud', 'circle', 'round', 'square', 'hexagon', 'triangle', 'diamond', 'tree', 'christmas', 'snowflake', 'pumpkin', 'ghost', 'bat', 'skull', 'cat', 'dog', 'fox', 'bear', 'bunny', 'rabbit', 'frog', 'unicorn', 'dinosaur', 'dino', 'dragon', 'ladybug', 'bee', 'butterfly', 'shell', 'fish', 'whale', 'car', 'rocket', 'letter', 'number', 'bow', 'mushroom', 'cactus', 'leaf', 'paw', 'egg', 'crown', 'castle', 'owl', 'penguin', 'turtle', 'lion', 'elephant', 'panda', 'koala', 'monkey', 'pig', 'mouse'];
// words the free templates understand; anything else in a request means a template would leave something out
const KNOWN_WORDS = new Set(('a an the this that these my me i we you please make create build design generate give want need would like can could some one two three four five six seven eight nine ten of to for in on at by with and or but it its his her their its is are be very really super so too also just new small little tiny big large huge cute kawaii adorable sweet lovely pretty beautiful nice cool simple sitting standing tall high wide long short mm cm inch inches in size sized about around holding holds hold carrying eyes eye expressive head ears ear ribbon ribbons bow bows tie bowtie scarf neck heart hearts chubby round fat plump low poly lowpoly low-poly glossy shiny matte soft collectible vinyl toy finish no without tail figure figurine model 3d printable print printing printed stl file files gift valentine valentines valentine\'s day mothers mother\'s mother baby plush stuffed animal character style colour color colours colors coloured colored ' +
  'teddy bear bears bunny rabbit bunnies khargosh cat kitten kitty cats billi panda dog puppy doggy doggo pup kutta fox foxes lomri pig piggy piglet mouse mice chuha lion lioness sher koala monkey bandar elephant haathi hathi unicorn unicorns frog froggy toad maindak ' +
  'lucky clover shamrock luck ladybug ladybird bug glass marker charm drink wine moon flexi articulated axolotl label labels stake marker markers garden herb herbs plant phone stand holder vase tea tealight light candle ring dish trinket jewelry jewellery cookie cutter planter plant pot flower pen cup pencil coaster ornament name keychain key chain keyring tag fridge magnet lantern keycap fidget spinner display base says say saying reads text word written with shaped like ribbed that which twisted coquette love mx diamond star flower figure lamp cub cubs cheeky happy smiling smile funny chibi kid kids mini sleepy playful friendly fluffy fuzzy furry fur hair cuddly hug hugging loving waving wave realistic photoreal animated animate rigged rig bones skeleton texture textured uv joints legs arms body').split(/\s+/));
const STOP_LEFT = /^\d|^(x|×)$/;
export function unknownWords(text, extraKnown = []) {
  const known = new Set([...KNOWN_WORDS, ...Object.keys(COLOR_WORDS).flatMap(c => c.split(' ')), ...extraKnown]);
  return [...new Set(String(text || '').toLowerCase().replace(/["“”‘’'][^"“”‘’']*["“”‘’']/g, ' ').replace(/[^a-z0-9\s-]/g, ' ').split(/\s+/).filter(Boolean))].filter(w => !known.has(w) && !STOP_LEFT.test(w) && !/^\d+(mm|cm)$/.test(w));
}
const colorRe = new RegExp('\\b(' + Object.keys(COLOR_WORDS).sort((a, b) => b.length - a.length).join('|') + ')\\b', 'g');
function colorBefore(t, nounRe) {
  const m = t.match(new RegExp('\\b(' + Object.keys(COLOR_WORDS).sort((a, b) => b.length - a.length).join('|') + ')(?:[\\s-]+(?:and\\s+\\w+\\s+)?\\w+)?\\s+(?:' + nounRe + ')'));
  return m ? COLOR_WORDS[m[1]] : null;
}
export const LATER_FEATURES = [
  [/\b(fur|hair|fuzzy|fluffy)\b/, 'Real fur strands need the sculpt and hair tools (a later milestone), so the surface is smooth.'],
  [/\b(animat|wave|wav(e|ing)|blink|walk|dance|move its)\w*/, 'The model comes out standing still. Add bones in Model (Rig) and keys in the Animate tab to make it move.'],
  [/\b(realistic|photo ?real)\w*/, 'Parts built from shapes give a smooth collectible-toy look. For a realistic animal or character, add a photo and choose Photo to 3D: the AI in your browser builds the shape from it.'],
  [/\b(rig|skeleton|bones?)\b/, 'Bones are not added from the prompt. Add them in Model, Rig (bone chain or character rig).'],
  [/\b(texture|uv)\w*/, 'Textures are not made from the prompt. Add a picture, pattern nodes or paint in the Materials tab.'],
];
export function understand(text) {
  const t = ' ' + String(text || '').toLowerCase().replace(/[^a-z0-9.\s'-]/g, ' ').replace(/\s+/g, ' ') + ' ';
  const out = { kind: null, params: {}, notes: [], understood: [] };
  // a non-Latin script (Urdu, Hindi, Arabic…) or another language: leave it to the AI brain
  if (/[^\x00-\x7f“”‘’–—×]/.test(String(text || '').replace(/[äöüß]/gi, 'x')) || /[äöüß]/i.test(text)) { out.foreign = true; return out; }
  let product = null; for (const [re, id] of PRODUCT_WORDS) if (re.test(t)) { product = id; break; }
  if (product === 'bow-ornament' && !/\bornament\b/.test(t) && SPECIES_WORDS.some(([re]) => re.test(t))) product = null; // a bow on an animal is an accessory
  if (!product) for (const [re, sp] of SPECIES_WORDS) if (re.test(t)) { out.kind = 'character'; out.params.species = sp; break; }
  if (product) {
    // never swap the shape: a template with a heart is not a star cookie cutter or a house tealight holder
    const own = PRESET_SHAPE[product]; const asked = SHAPE_WORDS.filter(w => new RegExp('\\b' + w + 's?\\b').test(t) && w !== own);
    const speciesAsked = SPECIES_WORDS.some(([re]) => re.test(t)) && !(own === 'bear' && /\b(bear|teddy)\b/.test(t));
    if (asked.length || speciesAsked) { out.mismatch = { preset: product, own, asked: asked.length ? asked : ['a different animal'] }; return out; }
    if (own && !new RegExp('\\b' + own).test(t)) { out.mismatch = { preset: product, own, asked: [], unasked: own }; return out; }
    out.kind = 'product'; out.preset = product;
    const said = String(text || '').match(/(?:says|saying|reads|with the (?:name|word|text)|name)\s*[:"“']?\s*["“']?([A-Za-z0-9 &!'.-]{1,16}?)["”']?\s*$/i) || String(text || '').match(/["“]([^"”]{1,16})["”]/);
    if (said) out.word = said[1].trim();
  }
  out.unknown = unknownWords(text, out.word ? out.word.toLowerCase().split(/\s+/) : []);
  if (!out.kind) return out;
  if (out.kind === 'character') {
    const P = out.params; const sp = P.species;
    Object.assign(P, SPECIES_COLORS[sp]);
    out.understood.push(SPECIES_NAME[sp].toLowerCase());
    const fur = colorBefore(t, 'teddy|bear|bunny|rabbit|cat|kitten|kitty|panda|dog|puppy|fox|pig|piggy|piglet|mouse|lion|koala|monkey|elephant|unicorn|frog|fur'); if (fur && sp !== 'panda') { P.fur = fur; out.understood.push('main colour'); }
    P.heart = /\bheart/.test(t); if (P.heart) { out.understood.push('holding a heart'); const hc = colorBefore(t, 'hearts?'); if (hc) P.heartColor = hc; }
    if (/\b(lucky|clover|shamrock|good luck)\b/.test(t)) { P.clover = true; out.understood.push('holding a four-leaf clover (lucky)'); }
    P.ribbon = /\b(ribbon|bow|bowtie|bow tie|scarf)\b/.test(t); P.bow = /\b(bow|bowtie|bow tie)\b/.test(t) || /\bribbon\b/.test(t);
    if (P.ribbon) { out.understood.push('ribbon' + (P.bow ? ' with a bow' : '')); const rc = colorBefore(t, 'ribbon|bow|bowtie|scarf'); if (rc) P.ribbonColor = rc; }
    const size = t.match(/(\d+(?:\.\d+)?)\s?(mm|cm|inch|inches|in)\b/);
    if (size) { const v = +size[1] * (size[2] === 'cm' ? 10 : size[2].startsWith('in') ? 25.4 : 1); if (v >= 30 && v <= 250) { P.height = Math.round(v); out.understood.push(P.height + ' mm tall'); } }
    if (/\b(big|large|huge|oversized) head\b/.test(t) || /\bchibi\b/.test(t)) { P.head = 1.25; out.understood.push('big head'); }
    if (/\b(small|tiny) head\b/.test(t)) P.head = 0.85;
    if (/\b(chubby|fat|round|plump)\b/.test(t)) { P.chubby = 1.22; out.understood.push('chubby'); }
    if (/\b(big|large|floppy|long) ears\b/.test(t)) { P.ears = 1.3; out.understood.push('big ears'); }
    if (/\b(small|tiny) ears\b/.test(t)) P.ears = 0.75;
    if (/\b(expressive|big|large|cute) eyes\b/.test(t)) { P.eyes = 1.25; out.understood.push('big expressive eyes'); }
    if (/\blow[\s-]?poly\b/.test(t)) { P.style = 'lowpoly'; out.understood.push('low-poly style'); }
    if (/\b(glossy|shiny|collectible|vinyl|toy finish)\b/.test(t)) { P.finish = 'gloss'; out.understood.push('glossy toy finish'); }
    if (/\b(matte|soft)\b/.test(t)) P.finish = 'plush';
    if (/\bno tail\b/.test(t)) P.tail = false;
    for (const [re, note] of LATER_FEATURES) if (re.test(t)) out.notes.push(note);
  }
  return out;
}

// Quick edit commands understood without AI. Returns {changes:[{param,value,label}], groupId} or null.
export function understandEdit(text, P) {
  const t = ' ' + String(text || '').toLowerCase() + ' ';
  const ch = [];
  const bigger = /\b(bigger|larger|longer|more|increase|wider|taller)\b/.test(t), smaller = /\b(smaller|shorter|less|reduce|decrease|thinner|tiny|smaller)\b/.test(t);
  const step = bigger ? 1.15 : smaller ? 1 / 1.15 : null;
  const scaleParam = (id, re, label) => { if (re.test(t) && step) { const def = CHARACTER_PARAMS.find(p => p.id === id); const v = clamp(+(P[id] * step).toFixed(2), def.min, def.max); ch.push({ param: id, value: v, label: `${label} ${bigger ? 'bigger' : 'smaller'}` }); } };
  scaleParam('head', /\bhead\b/, 'Head'); scaleParam('ears', /\bears?\b/, 'Ears'); scaleParam('eyes', /\beyes?\b/, 'Eyes'); scaleParam('arms', /\barms?\b/, 'Arms');
  scaleParam('legs', /\blegs?\b/, 'Legs'); scaleParam('muzzle', /\b(muzzle|snout|nose)\b/, 'Muzzle'); scaleParam('heartSize', /\bheart\b/, 'Heart'); scaleParam('body', /\bbody\b/, 'Body');
  if (/\b(chubbier|fatter|rounder)\b/.test(t)) ch.push({ param: 'chubby', value: clamp(+(P.chubby * 1.12).toFixed(2), 0.8, 1.35), label: 'Chubbier' });
  const cm = [...t.matchAll(colorRe)].map(m => m[1]);
  if (cm.length) {
    const c = COLOR_WORDS[cm[0]];
    if (/\bheart\b/.test(t)) ch.push({ param: 'heartColor', value: c, label: 'Heart colour ' + cm[0] });
    else if (/\b(ribbon|bow)\b/.test(t)) ch.push({ param: 'ribbonColor', value: c, label: 'Ribbon colour ' + cm[0] });
    else if (/\beyes?\b/.test(t)) ch.push({ param: 'eyeColor', value: c, label: 'Eye colour ' + cm[0] });
    else if (/\b(muzzle|belly|paws?|pads?|accent)\b/.test(t)) ch.push({ param: 'accent', value: c, label: 'Accent colour ' + cm[0] });
    else if (/\bnose\b/.test(t)) ch.push({ param: 'noseColor', value: c, label: 'Nose colour ' + cm[0] });
    else ch.push({ param: 'fur', value: c, label: 'Main colour ' + cm[0] });
  }
  if (/\b(remove|no|without|delete)\b.*\bheart\b/.test(t)) ch.push({ param: 'heart', value: false, label: 'No heart' });
  else if (/\b(add|give|with|hold)\w*\b.*\bheart\b/.test(t)) ch.push({ param: 'heart', value: true, label: 'Holding a heart' });
  if (/\b(remove|no|without|delete)\b.*\b(ribbon|bow)\b/.test(t)) { ch.push({ param: 'ribbon', value: false, label: 'No ribbon' }); }
  else if (/\b(add|give|with)\b.*\b(ribbon|bow)\b/.test(t)) { ch.push({ param: 'ribbon', value: true, label: 'Ribbon' }); if (/\bbow\b/.test(t)) ch.push({ param: 'bow', value: true, label: 'Bow' }); }
  if (/\b(remove|no|without)\b.*\btail\b/.test(t)) ch.push({ param: 'tail', value: false, label: 'No tail' });
  if (/\blow[\s-]?poly\b/.test(t)) ch.push({ param: 'style', value: 'lowpoly', label: 'Low-poly style' });
  if (/\b(smooth|high[\s-]?poly|more detail|increase detail)\b/.test(t)) ch.push({ param: 'style', value: 'smooth', label: 'Smooth style' });
  if (/\b(glossy|shiny)\b/.test(t)) ch.push({ param: 'finish', value: 'gloss', label: 'Glossy finish' });
  if (/\bmatte\b/.test(t)) ch.push({ param: 'finish', value: 'matte', label: 'Matte finish' });
  for (const [re, sp] of SPECIES_WORDS) if (re.test(t) && /\b(turn|make|change)\b/.test(t) && sp !== P.species) { ch.push({ param: 'species', value: sp, label: 'Animal: ' + sp }); break; }
  const size = t.match(/(\d+(?:\.\d+)?)\s?(mm|cm)\b/);
  if (size) { const v = +size[1] * (size[2] === 'cm' ? 10 : 1); if (v >= 30 && v <= 250) ch.push({ param: 'height', value: Math.round(v), label: Math.round(v) + ' mm tall' }); }
  return ch.length ? ch : null;
}

// ---------- project ----------
export function newProject(name = 'Untitled project') {
  const now = new Date().toISOString();
  return { format: FORMAT, version: FORMAT_VERSION, name, created: now, modified: now, units: 'mm', upAxis: 'Y', objects: [], history: [], versions: [], refs: [], chat: [], assets: {}, settings: { printer: '256,256,256', flatCut: 1.5, printHeight: 0, units: 'mm', pegD: 5, pegGap: 0.2, remeshCell: 1 }, anim: newAnim() };
}
export function serialize(project) { return JSON.stringify({ ...project, version: FORMAT_VERSION, modified: new Date().toISOString() }); }
// Read a project file. Checks every object so a damaged or hand-edited file cannot break the app.
// ---------- version 7: reference photos, chat, comparing versions ----------
export const MAX_REFS = 12;
export const REF_VIEWS = ['front', 'side', 'back', 'top', 'detail', 'other'];
export function cleanRefs(a) {
  if (!Array.isArray(a)) return [];
  return a.filter(r => r && typeof r === 'object' && typeof r.thumb === 'string' && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(r.thumb) && r.thumb.length < 400000).slice(-MAX_REFS).map(r => {
    const o = { id: typeof r.id === 'string' && r.id ? r.id.slice(0, 64) : newId('ref'), name: String(r.name || 'Photo').slice(0, 80), view: REF_VIEWS.includes(r.view) ? r.view : 'other', thumb: r.thumb, w: clamp(num(r.w, 0), 0, 20000), h: clamp(num(r.h, 0), 0, 20000), at: typeof r.at === 'string' ? r.at.slice(0, 40) : new Date().toISOString(), seen: null };
    if (r.seen && typeof r.seen === 'object') { try { const t = JSON.stringify(r.seen); if (t.length < 8000) o.seen = JSON.parse(t); } catch { } }
    return o;
  });
}
export function cleanChat(a) {
  if (!Array.isArray(a)) return [];
  return a.filter(m => m && (m.role === 'user' || m.role === 'nexora') && typeof m.text === 'string').slice(-60).map(m => ({ role: m.role, text: m.text.slice(0, 1200), at: typeof m.at === 'string' ? m.at.slice(0, 40) : '' }));
}
// what changed between two lists of objects, by name: added, removed, changed (same name, different content), same (count)
export function diffObjects(a, b) {
  const key = o => o.name + (o.parent ? '' : ' (top)');
  const A = new Map(), B = new Map();
  for (const o of a || []) A.set(key(o), (A.get(key(o)) || []).concat(JSON.stringify({ ...o, id: 0, parent: !!o.parent })));
  for (const o of b || []) B.set(key(o), (B.get(key(o)) || []).concat(JSON.stringify({ ...o, id: 0, parent: !!o.parent })));
  const out = { added: [], removed: [], changed: [], same: 0 };
  for (const [k, v] of B) { const w = A.get(k); if (!w) out.added.push(k.replace(' (top)', '')); else { const ws = new Set(w); const diff = v.length !== w.length || v.some(x => !ws.has(x)); if (diff) out.changed.push(k.replace(' (top)', '')); else out.same += v.length; } }
  for (const k of A.keys()) if (!B.has(k)) out.removed.push(k.replace(' (top)', ''));
  return out;
}

// ---------- keyframe animation (version 3) ----------
export const newAnim = () => ({ fps: 24, len: 4, ease: true, keys: {} });
export function cleanAnim(a, ids) {
  const out = newAnim(); if (!a || typeof a !== 'object') return out;
  if ([12, 24, 25, 30, 60].includes(a.fps)) out.fps = a.fps;
  if (typeof a.len === 'number' && isFinite(a.len)) out.len = Math.min(120, Math.max(0.5, a.len));
  out.ease = a.ease !== false;
  for (const [id, list] of Object.entries(a.keys && typeof a.keys === 'object' ? a.keys : {})) {
    if (ids && !ids.has(id)) continue; if (!Array.isArray(list)) continue;
    const ks = list.filter(k => k && typeof k.t === 'number' && isFinite(k.t)).slice(0, 500).map(k => { const o = { t: Math.min(out.len, Math.max(0, k.t)), p: vec(k.p, [0, 0, 0]), r: vec(k.r, [0, 0, 0]), s: vec(k.s, [1, 1, 1]) }; if (k.m) o.m = 1; if (Array.isArray(k.b)) o.b = k.b.slice(0, 64).map(v => vec(v, [0, 0, 0])); return o; });
    ks.sort((x, y) => x.t - y.t); const uniq = []; for (const k of ks) if (!uniq.length || Math.abs(uniq.at(-1).t - k.t) > 1e-6) uniq.push(k);
    if (uniq.length) out.keys[id] = uniq;
  }
  const em = cleanEmitters(a.emitters, ids); if (em.length) out.emitters = em;
  return out;
}
const smooth01 = t => t * t * (3 - 2 * t);
// pose of one part at time t from its keys (null when it has none)
export function poseAt(keys, t, ease = true) {
  if (!keys?.length) return null;
  const cp = k => { const o = { p: k.p.slice(), r: k.r.slice(), s: k.s.slice() }; if (k.b) o.b = k.b.map(v => v.slice()); return o; };
  if (t <= keys[0].t) return cp(keys[0]);
  const last = keys.at(-1); if (t >= last.t) return cp(last);
  let i = 0; while (keys[i + 1].t < t) i++;
  const a = keys[i], b = keys[i + 1]; let u = (t - a.t) / Math.max(1e-9, b.t - a.t);
  // keys made by the motion library (m) flow through each other on a smooth curve; hand-made keys ease in and out
  const flow = a.m && b.m; if (ease && !flow) u = smooth01(u);
  const a0 = flow ? keys[i - 1] || a : null, b1 = flow ? keys[i + 2] || b : null;
  const cr = (p0, p1, p2, p3) => { const u2 = u * u, u3 = u2 * u; return 0.5 * (2 * p1 + (p2 - p0) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u2 + (3 * p1 - p0 - 3 * p2 + p3) * u3); };
  const L = flow ? (x, y, x0, y1) => x.map((v, k) => cr(x0?.[k] ?? v, v, y[k], y1?.[k] ?? y[k])) : (x, y) => x.map((v, k) => v + (y[k] - v) * u);
  const out = { p: L(a.p, b.p, a0?.p, b1?.p), r: L(a.r, b.r, a0?.r, b1?.r), s: L(a.s, b.s, a0?.s, b1?.s) };
  // bone turns (rigged parts): a key without bones counts as the rest pose
  if (a.b || b.b) { const n = Math.max(a.b?.length || 0, b.b?.length || 0); out.b = []; for (let j = 0; j < n; j++) out.b.push(L(a.b?.[j] || [0, 0, 0], b.b?.[j] || [0, 0, 0], a0?.b?.[j], b1?.b?.[j])); }
  return out;
}
export function setKey(anim, id, t, transform, bones) {
  const list = anim.keys[id] || (anim.keys[id] = []); const k = { t, p: transform.p.slice(), r: transform.r.slice(), s: transform.s.slice() };
  if (bones) k.b = bones.map(v => v.slice());
  const i = list.findIndex(x => Math.abs(x.t - t) < 1e-4); if (i >= 0) list[i] = k; else { list.push(k); list.sort((x, y) => x.t - y.t); }
  return k;
}
export function deleteKey(anim, id, t) { const list = anim.keys[id]; if (!list) return false; const i = list.findIndex(x => Math.abs(x.t - t) < 1e-4); if (i < 0) return false; list.splice(i, 1); if (!list.length) delete anim.keys[id]; return true; }

export function parseProject(text) {
  let o;
  try { o = typeof text === 'string' ? JSON.parse(text) : text; } catch (e) { throw new Error('This file is not a NEXORA project (it is not valid JSON).'); }
  if (!o || o.format !== FORMAT) throw new Error('This file is not a NEXORA 3D STUDIO project.');
  if (typeof o.version !== 'number' || o.version > FORMAT_VERSION) throw new Error(`This project was saved by a newer version (format ${o.version}).`);
  const p = newProject(String(o.name || 'Untitled project').slice(0, 80));
  p.created = o.created || p.created; p.history = Array.isArray(o.history) ? o.history.slice(-200) : [];
  // print results the buyer recorded (plain values only)
  p.printLog = Array.isArray(o.printLog) ? o.printLog.filter(x => x && (x.result === 'worked' || x.result === 'failed')).slice(-20).map(x => ({ at: String(x.at || '').slice(0, 40), result: x.result, note: String(x.note || '').slice(0, 200) })) : [];
  p.versions = Array.isArray(o.versions) ? o.versions.filter(v => v && Array.isArray(v.objects)).slice(-20).map(v => ({ name: String(v.name || 'Version'), at: v.at, objects: v.objects.map(cleanObject).filter(Boolean) })) : [];
  p.settings = { ...p.settings, ...(o.settings && typeof o.settings === 'object' ? o.settings : {}) };
  // milestone 9 print settings: units, pegs between split pieces, remesh detail
  { const st = p.settings; const n = (v, d, lo, hi) => (typeof v === 'number' && isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d);
    st.units = ['mm', 'cm', 'in'].includes(st.units) ? st.units : 'mm'; st.pegD = n(st.pegD, 5, 0, 12); st.pegGap = n(st.pegGap, 0.2, 0.05, 0.8); st.remeshCell = n(st.remeshCell, 1, 0.2, 5); st.remeshFaces = [0, 3000, 10000, 30000, 100000].includes(+st.remeshFaces) ? +st.remeshFaces : 0; }
  const objs = Array.isArray(o.objects) ? o.objects.map(cleanObject).filter(Boolean) : [];
  const ids = new Set(objs.map(x => x.id));
  for (const x of objs) if (x.parent && !ids.has(x.parent)) x.parent = null;
  p.objects = objs; p.skipped = (o.objects?.length || 0) - objs.length;
  p.anim = cleanAnim(o.anim, new Set(objs.map(x => x.id)));
  p.refs = cleanRefs(o.refs); p.chat = cleanChat(o.chat);
  p.assets = cleanAssets(o.assets); // G1: exact original AI files (checked against their checksums when used)
  p.versions.forEach((v, i) => { const src = o.versions.filter(x => x && Array.isArray(x.objects)).slice(-20)[i]; if (src?.auto) v.auto = true; if (typeof src?.note === 'string') v.note = src.note.slice(0, 200); });
  return p;
}
const vec = (v, d) => (Array.isArray(v) && v.length === 3 && v.every(n => typeof n === 'number' && isFinite(n)) ? v.slice() : d.slice());
// v17h: settings from files and brains become plain values: names are simple words, sizes are numbers
const PARAM_ID = /^[A-Za-z_][A-Za-z0-9_-]{0,40}$/;
const fin = (v, d) => { const n = +v; return Number.isFinite(n) ? n : d; };
export function cleanParamList(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const p of list.slice(0, 60)) {
    if (!p || typeof p !== 'object' || !PARAM_ID.test(String(p.id || ''))) continue;
    const q = { id: String(p.id), label: String(p.label ?? p.id).slice(0, 80) };
    if (p.unit != null) q.unit = String(p.unit).slice(0, 12);
    if (p.type === 'text') { q.type = 'text'; q.value = String(p.value ?? '').slice(0, 200); }
    else if (p.type === 'bool') { q.type = 'bool'; q.value = p.value === true || p.value === 'true' || p.value === 1; }
    else if (p.type === 'color') { q.type = 'color'; q.value = /^#[0-9a-f]{6}$/i.test(p.value) ? p.value : '#cccccc'; }
    else if (p.type === 'select') { q.type = 'select'; q.options = (Array.isArray(p.options) ? p.options : []).slice(0, 40).filter(Array.isArray).map(([v, l]) => [String(v ?? '').slice(0, 60), String(l ?? v ?? '').slice(0, 80)]); q.value = String(p.value ?? q.options[0]?.[0] ?? '').slice(0, 60); }
    else { q.min = fin(p.min, 0); q.max = fin(p.max, Math.max(q.min + 1, 1)); q.step = fin(p.step, 1) || 1; q.value = fin(p.value, q.min); }
    out.push(q);
  }
  return out;
}
export function cleanParamValues(obj) {
  const out = {};
  if (!obj || typeof obj !== 'object') return out;
  for (const [k, v] of Object.entries(obj).slice(0, 80)) {
    if (!PARAM_ID.test(k)) continue;
    if (typeof v === 'number') { if (Number.isFinite(v)) out[k] = v; }
    else if (typeof v === 'boolean') out[k] = v;
    else if (typeof v === 'string') out[k] = v.slice(0, 200);
  }
  return out;
}
export function cleanObject(x) {
  if (!x || typeof x !== 'object') return null;
  const type = String(x.type);
  if (type !== 'group' && !SHAPE_TYPES.includes(type)) return null;
  const o = { id: typeof x.id === 'string' && x.id ? x.id.slice(0, 64) : newId(), name: String(x.name || type).slice(0, 80), type, parent: typeof x.parent === 'string' ? x.parent : null, visible: x.visible !== false };
  if (x.key) o.key = String(x.key).slice(0, 40);
  if (x.matEdited) o.matEdited = true;
  if (x.guessed) o.guessed = true;
  if (type !== 'group' && x.gen && typeof x.gen === 'object' && x.gen.kind === 'cloth') { const st = {}; for (const [k, v] of Object.entries(x.gen.settings || {}).slice(0, 20)) if ((typeof v === 'number' && isFinite(v)) || (typeof v === 'string' && v.length < 40)) st[k] = v; o.gen = { kind: 'cloth', method: 'Cloth drape (simulated)', settings: st, over: Array.isArray(x.gen.over) ? x.gen.over.slice(0, 8).map(v => String(v).slice(0, 80)) : [] }; }
  o.transform = { p: vec(x.transform?.p, [0, 0, 0]), r: vec(x.transform?.r, [0, 0, 0]), s: vec(x.transform?.s, [1, 1, 1]) };
  if (type === 'group') { if (x.gen && typeof x.gen === 'object') { o.gen = clone(x.gen); if (o.gen.params) o.gen.params = cleanParamValues(o.gen.params); } if (x.charRig === true) o.charRig = true; if (x.charSkin === true) { const sr = cleanRig(x.skinRig); if (sr) { o.charSkin = true; o.skinRig = { bones: sr.bones }; } }
    if (x.charRest && typeof x.charRest === 'object') { const ok = t => t && [t.p, t.r, t.s].every(a => Array.isArray(a) && a.length === 3 && a.every(Number.isFinite)); const k = {}; for (const [id, t] of Object.entries(x.charRest.kids || {}).slice(0, 2000)) if (ok(t)) k[String(id)] = { p: t.p.slice(), r: t.r.slice(), s: t.s.slice() }; if (ok(x.charRest.root)) o.charRest = { root: { p: x.charRest.root.p.slice(), r: x.charRest.root.r.slice(), s: x.charRest.root.s.slice() }, kids: k }; }
    return o; }
  const m = x.material || {};
  o.material = { preset: MATERIALS[m.preset] ? m.preset : 'matte', color: /^#[0-9a-f]{6}$/i.test(m.color) ? m.color : '#cccccc', metal: clamp(num(m.metal, 0), 0, 1), rough: clamp(num(m.rough, 0.6), 0, 1), opacity: clamp(num(m.opacity, 1), 0.05, 1), emissive: clamp(num(m.emissive, 0), 0, 2) };
  for (const [k, lo, hi] of [['clearcoat', 0, 1], ['sheen', 0, 1], ['transmission', 0, 1], ['ior', 1, 2.4]]) if (typeof m[k] === 'number') o.material[k] = clamp(num(m[k], lo), lo, hi);
  if (/^#[0-9a-f]{6}$/i.test(m.glowColor)) o.material.glowColor = m.glowColor;
  if (typeof m.tex === 'string' && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(m.tex) && m.tex.length < 4e6) o.material.tex = m.tex;
  if (m.checker === true) o.material.checker = true;
  if (m.graph) { const g = cleanMatGraph(m.graph); if (g) o.material.graph = g; }
  if (m.surf) { const r = cleanRecipe(m.surf); if (r) o.material.surf = r; }
  if (x.uv && typeof x.uv === 'object') o.uv = { mode: UV_MODES.includes(x.uv.mode) ? x.uv.mode : 'box', scale: clamp(num(x.uv.scale, 40), 1, 2000), rot: clamp(num(x.uv.rot, 0), -360, 360), ox: clamp(num(x.uv.ox, 0), -10, 10), oy: clamp(num(x.uv.oy, 0), -10, 10) };
  if (o.uv && x.uv.mode === 'smart') { o.uv.angle = clamp(num(x.uv.angle, 66), 10, 89); if (Array.isArray(x.uv.seams)) { const sm = x.uv.seams.slice(0, 120000).filter(v => typeof v === 'number' && isFinite(v)); sm.length -= sm.length % 6; if (sm.length) o.uv.seams = sm; } }
  if (x.rig) { const rg = cleanRig(x.rig); if (rg) o.rig = rg; }
  if (typeof x.skinOf === 'string' && o.rig) o.skinOf = x.skinOf.slice(0, 64);
  if (Array.isArray(x.mods)) { const ms = x.mods.slice(0, 20).map(cleanMod).filter(Boolean); if (ms.length) o.mods = ms; }
  if (PRIMS[type]) {
    const g = { ...PRIMS[type].geo };
    for (const [k, , lo, hi] of PRIMS[type].fields) g[k] = clamp(num(x.geo?.[k], g[k]), lo, hi);
    if (type === 'text') { g.text = String(x.geo?.text ?? 'LOVE').slice(0, 40); g.font = ['Fredoka', 'Pacifico', 'Bebas Neue', 'Lobster'].includes(x.geo?.font) ? x.geo.font : 'Fredoka'; }
    o.geo = g;
  } else if (type === 'design') {
    const g = x.geo || {};
    o.geo = { presetId: typeof g.presetId === 'string' ? g.presetId : null, code: typeof g.code === 'string' ? g.code : '', params: cleanParamList(g.params), summary: String(g.summary || ''), print: g.print && typeof g.print === 'object' ? clone(g.print) : {}, source: String(g.source || 'template') };
  } else if (type === 'mesh') {
    const g = x.geo || {};
    if (typeof g.pos !== 'string' || typeof g.idx !== 'string') return null;
    o.geo = { pos: g.pos, idx: g.idx, file: String(g.file || ''), rev: Math.max(0, Math.floor(num(g.rev, 0))) };
    if (typeof g.mask === 'string' && g.mask.length < 6e6 && /^[A-Za-z0-9+/=]*$/.test(g.mask)) o.geo.mask = g.mask;
  } else if (type === 'curve') {
    const g = x.geo || {}; const kind = CURVES[g.kind] ? g.kind : 'tube'; const def = CURVES[kind].geo; const dim = kind === 'tube' ? 3 : 2;
    const pts = Array.isArray(g.pts) ? g.pts.slice(0, 200).filter(p => Array.isArray(p) && p.length >= dim && p.slice(0, dim).every(v => typeof v === 'number' && isFinite(v))).map(p => p.slice(0, dim).map(v => clamp(v, -2000, 2000))) : [];
    if (pts.length < 2) return null;
    o.geo = { kind, pts, closed: kind === 'outline' ? true : kind === 'lathe' ? false : !!g.closed, smooth: g.smooth !== false };
    for (const [k, , lo, hi] of CURVES[kind].fields) o.geo[k] = clamp(num(g[k], def[k]), lo, hi);
    if (kind === 'lathe') o.geo.pts = o.geo.pts.map(p => [Math.max(0, p[0]), p[1]]);
  } else if (type === 'nodes') {
    const gr = cleanGraph(x.geo?.graph); if (!gr) return null;
    o.geo = { graph: gr };
  }
  return o;
}

// ---------- scene queries ----------
export const childrenOf = (project, id) => project.objects.filter(o => o.parent === id);
export function worldMatrix(project, obj) {
  let M = compose(obj.transform.p, obj.transform.r, obj.transform.s); let p = obj.parent; let guard = 0;
  while (p && guard++ < 50) { const par = project.objects.find(o => o.id === p); if (!par) break; M = mul(compose(par.transform.p, par.transform.r, par.transform.s), M); p = par.parent; }
  return M;
}
export function isVisible(project, obj) { let o = obj, g = 0; while (o && g++ < 50) { if (!o.visible) return false; o = o.parent && project.objects.find(x => x.id === o.parent); } return true; }
export function removeObject(project, id) {
  const kill = new Set([id]); let grew = true;
  while (grew) { grew = false; for (const o of project.objects) if (o.parent && kill.has(o.parent) && !kill.has(o.id)) { kill.add(o.id); grew = true; } }
  project.objects = project.objects.filter(o => !kill.has(o.id));
  return kill.size;
}
export function duplicateObject(project, id) {
  const src = project.objects.find(o => o.id === id); if (!src) return null;
  const map = new Map(); const list = [src]; for (let i = 0; i < list.length; i++) list.push(...childrenOf(project, list[i].id));
  for (const o of list) map.set(o.id, newId(o.type === 'group' ? 'g' : 'o'));
  const copies = list.map(o => ({ ...clone(o), id: map.get(o.id), parent: o === src ? o.parent : map.get(o.parent) }));
  copies[0].name = src.name + ' copy'; copies[0].transform.p = [src.transform.p[0] + 20, src.transform.p[1], src.transform.p[2]];
  project.objects.push(...copies);
  return copies[0];
}

// ---------- undo / redo ----------
// v17h: big pieces of a project (meshes, painted pictures) are kept once and shared by every undo step,
// instead of a full copy per step, and the whole history has a size limit.
const BIG = 2048, REF = '\u0001NXR';
export class History {
  constructor(limit = 80, maxBytes = 256 * 1048576) { this.limit = limit; this.maxBytes = maxBytes; this.undoStack = []; this.redoStack = []; this.pool = new Map(); this.ids = new Map(); this.seq = 0; }
  ref(v, refs) { let id = this.ids.get(v); if (id == null) { id = ++this.seq; this.ids.set(v, id); this.pool.set(id, v); } refs.add(id); return REF + id; }
  snap(project) {
    const refs = new Set();
    const state = JSON.stringify({ name: project.name, objects: project.objects, settings: project.settings, anim: project.anim || newAnim() }, (k, v) => (typeof v === 'string' && v.length > BIG ? this.ref(v, refs) : v));
    return { state, refs: [...refs] };
  }
  load(project, e) { Object.assign(project, JSON.parse(e.state, (k, v) => (typeof v === 'string' && v.startsWith(REF) && this.pool.has(+v.slice(REF.length)) ? this.pool.get(+v.slice(REF.length)) : v))); }
  entry(label, project) { const s = this.snap(project); return { label, state: s.state, refs: s.refs }; }
  push(project, label) { this.undoStack.push(this.entry(label, project)); if (this.undoStack.length > this.limit) this.undoStack.shift(); this.redoStack = []; this.trim(); }
  undo(project) { const e = this.undoStack.pop(); if (!e) return null; this.redoStack.push(this.entry(e.label, project)); this.load(project, e); this.trim(); return e.label; }
  redo(project) { const e = this.redoStack.pop(); if (!e) return null; this.undoStack.push(this.entry(e.label, project)); this.load(project, e); this.trim(); return e.label; }
  clear() { this.undoStack = []; this.redoStack = []; this.pool.clear(); this.ids.clear(); }
  // forget shared pieces nobody uses any more, then drop the oldest steps while the history is too big
  trim() {
    for (;;) {
      const live = new Set(); let bytes = 0;
      for (const e of [...this.undoStack, ...this.redoStack]) { bytes += e.state.length * 2; for (const id of e.refs || []) live.add(id); }
      for (const [id, v] of this.pool) { if (!live.has(id)) { this.pool.delete(id); this.ids.delete(v); } else bytes += v.length * 2; }
      this.bytes = bytes;
      if (bytes <= this.maxBytes || this.undoStack.length <= 1) return;
      this.undoStack.shift();
    }
  }
}

// ---------- AI plans (Claude replies with data, never code; the user reviews and applies) ----------
export const AI_OPS_DOC = `Reply with ONLY one JSON object: {"summary": "one sentence", "ops": [ ... ]}
Each op is one of:
{"op":"add","ref":"a short name you can use as parent in later ops","object":{"name":"Head","type":"sphere","parent":"<ref or existing id or null>","geo":{...},"transform":{"p":[x,y,z],"r":[degX,degY,degZ],"s":[sx,sy,sz]},"material":{"preset":"plush","color":"#b07a4f"}}}
{"op":"addGroup","ref":"bear","name":"Teddy bear","parent":null,"transform":{"p":[0,0,0],"r":[0,0,0],"s":[1,1,1]}}
{"op":"setTransform","id":"<id>","transform":{"p":[...],"r":[...],"s":[...]}}   (give only the keys you change)
{"op":"setMaterial","id":"<id>","material":{"preset":"gloss","color":"#d62839","metal":0,"rough":0.2,"opacity":1}}   (only keys you change)
{"op":"setGeo","id":"<id>","geo":{...}}   (only keys you change)
{"op":"setParam","id":"<template group id>","param":"head","value":1.2}   (for groups that have template params)
{"op":"rename","id":"<id>","name":"New name"}
{"op":"remove","id":"<id>"}
Shape types and geo (local shape is centred on its own origin, Y is up, mm):
sphere {r} | icosphere {r, detail 0-3} | box {x,y,z,round} | cylinder {r, rTop, h} (along Y) | cone {r, rTop:0, h} | torus {R, r} (ring in the XY plane; rotate [90,0,0] to lie flat) | capsule {r, h} (along Y, h = straight part) | heart {w, d} (puffy heart facing +Z, point down) | star {outer, inner, n, d} (facing +Z) | text {text, size, d}
Scale s stretches a shape (a sphere with s [1,1.4,0.8] is an ellipsoid). Groups move their children together.
Material presets: ${Object.keys(MATERIALS).join(', ')}. Colours are #rrggbb.
World: millimetres, Y is up, the floor is y=0, the front faces +Z. Keep everything above y=0 and resting on it.
Optional on any added object: "guessed": true when its shape is not visible in the reference pictures (a hidden back, an inside part) so the app can label it.
For a whole scene, one more op is allowed: {"op":"camera","p":[x,y,z],"target":[x,y,z]} to point the view camera.`;

export function validatePlan(o, project) {
  if (!o || !Array.isArray(o.ops)) throw new Error('The plan had no list of steps.');
  const ids = new Set(project.objects.map(x => x.id)); const refs = new Set();
  const ops = [];
  for (const op of o.ops.slice(0, 200)) {
    if (!op || typeof op !== 'object') continue;
    switch (op.op) {
      case 'add': {
        const ob = op.object || {}; if (!PRIMS[ob.type]) continue;
        const parent = ob.parent && (refs.has(ob.parent) || ids.has(ob.parent)) ? ob.parent : null;
        ops.push({ op: 'add', ref: op.ref ? String(op.ref).slice(0, 40) : null, object: { ...ob, parent } }); if (op.ref) refs.add(String(op.ref).slice(0, 40)); break;
      }
      case 'addGroup': { const parent = op.parent && (refs.has(op.parent) || ids.has(op.parent)) ? op.parent : null; ops.push({ op: 'addGroup', ref: op.ref ? String(op.ref).slice(0, 40) : null, name: String(op.name || 'Group').slice(0, 80), parent, transform: op.transform }); if (op.ref) refs.add(String(op.ref).slice(0, 40)); break; }
      case 'camera': if ([op.p, op.target].every(v => Array.isArray(v) && v.length === 3 && v.every(n => typeof n === 'number' && isFinite(n)))) ops.push({ op: 'camera', p: op.p.slice(), target: op.target.slice() }); break;
      case 'setTransform': case 'setMaterial': case 'setGeo': case 'rename': case 'remove': case 'setParam':
        if (ids.has(op.id) || refs.has(op.id)) ops.push(op); break;
      default: break;
    }
  }
  if (!ops.length) throw new Error('The plan had no steps this app can carry out.');
  return { summary: String(o.summary || '').slice(0, 300), ops };
}
export function describeOp(op, project) {
  const nm = id => project.objects.find(o => o.id === id)?.name || id;
  switch (op.op) {
    case 'add': return `Add ${PRIMS[op.object.type].label.toLowerCase()} “${op.object.name || op.object.type}”`;
    case 'addGroup': return `Add group “${op.name}”`;
    case 'setTransform': return `Move/rotate/scale “${nm(op.id)}”`;
    case 'setMaterial': return `Change material of “${nm(op.id)}”${op.material?.color ? ' to ' + op.material.color : ''}`;
    case 'setGeo': return `Change shape of “${nm(op.id)}”`;
    case 'setParam': return `Set ${op.param} of “${nm(op.id)}” to ${op.value}`;
    case 'rename': return `Rename “${nm(op.id)}” to “${op.name}”`;
    case 'remove': return `Remove “${nm(op.id)}”`;
    case 'camera': return 'Point the view camera at the scene';
  }
  return op.op;
}
export function applyPlan(project, plan) {
  const refMap = new Map(); const res = id => refMap.get(id) || id; let n = 0; let firstGroup = null, camera = null; const groups = [];
  for (const op of plan.ops) {
    if (op.op === 'add') {
      const ob = op.object; const o = cleanObject({ ...ob, id: newId(), type: ob.type, parent: ob.parent ? res(ob.parent) : null, material: { ...material(ob.material?.preset || 'matte', ob.material?.color || '#cccccc'), ...(ob.material || {}) } });
      if (!o) continue; project.objects.push(o); if (op.ref) refMap.set(op.ref, o.id); n++;
    } else if (op.op === 'addGroup') {
      const g = cleanObject({ type: 'group', id: newId('g'), name: op.name, parent: op.parent ? res(op.parent) : null, transform: op.transform });
      g.gen = { method: 'Claude component plan' }; project.objects.push(g); if (op.ref) refMap.set(op.ref, g.id); if (!firstGroup) firstGroup = g; if (!g.parent) groups.push(g); n++;
    } else if (op.op === 'camera') { camera = { p: op.p, target: op.target };
    } else {
      const o = project.objects.find(x => x.id === res(op.id)); if (!o) continue;
      if (op.op === 'remove') { removeObject(project, o.id); n++; }
      else if (op.op === 'rename') { o.name = String(op.name || o.name).slice(0, 80); n++; }
      else if (op.op === 'setTransform' && op.transform) { const c = cleanObject({ ...o, transform: { ...o.transform, ...op.transform } }); o.transform = c.transform; n++; }
      else if (op.op === 'setMaterial' && op.material && o.material) { let m = { ...o.material }; if (op.material.preset && MATERIALS[op.material.preset]) m = applyPreset(m, op.material.preset); m = { ...m, ...op.material }; o.material = cleanObject({ ...o, material: m }).material; o.matEdited = true; n++; }
      else if (op.op === 'setGeo' && op.geo && o.geo) { const c = cleanObject({ ...o, geo: { ...o.geo, ...op.geo } }); if (c) { o.geo = c.geo; n++; } }
      else if (op.op === 'setParam' && o.gen?.template && PARAM_ID.test(String(op.param || ''))) { const v = cleanParamValues({ [op.param]: op.value }); if (op.param in v) { buildTemplate(project, o.gen.template, { ...o.gen.params, ...v }, o.id); n++; } }
    }
  }
  return { count: n, group: firstGroup, groups, camera };
}
// Compact scene description for Claude
export function sceneForAI(project) {
  return project.objects.map(o => {
    const r = { id: o.id, name: o.name, type: o.type, parent: o.parent, transform: o.transform };
    if (o.type === 'group') { if (o.gen?.template) r.templateParams = o.gen.params; }
    else { r.material = { preset: o.material.preset, color: o.material.color }; if (PRIMS[o.type]) r.geo = o.geo; }
    return r;
  });
}
// Explicit part list of a template group, used as a worked example for Claude
export function exampleOps(P) {
  const parts = characterParts(P);
  const ops = [{ op: 'addGroup', ref: 'bear', name: 'Teddy bear', parent: null, transform: { p: [0, 0, 0], r: [0, 0, 0], s: [1, 1, 1] } }];
  const r1 = v => v.map(x => Math.round(x * 10) / 10);
  for (const s of parts) {
    const geo = {}; for (const [k, v] of Object.entries(s.geo)) if (k !== 'seg') geo[k] = typeof v === 'number' ? Math.round(v * 10) / 10 : v;
    ops.push({ op: 'add', object: { name: s.name, type: s.type === 'capsule' ? 'capsule' : s.type, parent: 'bear', geo, transform: { p: r1(s.p), r: r1(s.r), s: s.s.map(v => Math.round(v * 100) / 100) }, material: { preset: s.material.preset, color: s.material.color } } });
  }
  return { summary: 'A cute sitting teddy bear holding a red heart, with a pink ribbon and bow.', ops };
}
