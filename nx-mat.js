// NEXORA 3D STUDIO version 6 (roughness and bump outputs in version 8): material (pattern) nodes. A small node graph that makes a colour picture
// for a part's surface. Every pattern repeats seamlessly, so it tiles on the model like any picture texture.
// Pure module: no browser APIs, so it can be tested on its own.
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const num = (v, d) => (typeof v === 'number' && isFinite(v) ? v : d);
const HEX = /^#[0-9a-f]{6}$/i;
const SEED = ['seed', 'Seed', 0, 999, 1];
export const MAT_KINDS = {
  color: { label: 'Colour', cat: 'Pattern', ins: [], fields: [['c', 'Colour', 'color']], def: { c: '#d62839' } },
  noise: { label: 'Noise (marble, stone)', cat: 'Pattern', ins: [], fields: [['scale', 'Size (blobs across)', 1, 32, 1], ['detail', 'Detail', 1, 6, 1], ['rough', 'Roughness', 0.2, 0.9, 0.05], SEED], def: { scale: 4, detail: 4, rough: 0.5, seed: 1 } },
  cells: { label: 'Cells (scales, tiles)', cat: 'Pattern', ins: [], fields: [['scale', 'Cells across', 1, 32, 1], ['look', 'Look', ['soft', 'edges', 'flat']], SEED], def: { scale: 6, look: 'soft', seed: 1 } },
  checker: { label: 'Checker', cat: 'Pattern', ins: [], fields: [['scale', 'Squares across', 1, 64, 1]], def: { scale: 8 } },
  stripes: { label: 'Stripes', cat: 'Pattern', ins: [], fields: [['scale', 'Stripes', 1, 64, 1], ['dir', 'Direction', ['across', 'down', 'diagonal']], ['soft', 'Softness', 0, 1, 0.05]], def: { scale: 6, dir: 'across', soft: 0.1 } },
  dots: { label: 'Dots (polka)', cat: 'Pattern', ins: [], fields: [['scale', 'Dots across', 1, 64, 1], ['size', 'Dot size', 0.05, 0.95, 0.05]], def: { scale: 8, size: 0.5 } },
  gradient: { label: 'Gradient', cat: 'Pattern', ins: [], fields: [['dir', 'Direction', ['down', 'across', 'round']]], def: { dir: 'down' } },
  ramp: { label: 'Colour ramp', cat: 'Colour', ins: ['Factor'], fields: [['a', 'Dark end', 'color'], ['b', 'Light end', 'color'], ['lo', 'Start', 0, 1, 0.05], ['hi', 'End', 0, 1, 0.05]], def: { a: '#2b2d42', b: '#f4f1de', lo: 0, hi: 1 } },
  mix: { label: 'Mix', cat: 'Colour', ins: ['A', 'B', 'Factor'], fields: [['op', 'Mode', ['mix', 'multiply', 'add', 'screen']], ['f', 'Amount', 0, 1, 0.05]], def: { op: 'mix', f: 0.5 } },
  invert: { label: 'Invert', cat: 'Colour', ins: ['In'], fields: [], def: {} },
  adjust: { label: 'Brightness / contrast', cat: 'Colour', ins: ['In'], fields: [['bright', 'Brightness', -1, 1, 0.05], ['contrast', 'Contrast', 0, 3, 0.05]], def: { bright: 0, contrast: 1 } },
  output: { label: 'Output (surface)', cat: 'Output', ins: ['Colour', 'Roughness', 'Bump'], fields: [['bump', 'Bump height', 0, 1, 0.05]], def: { bump: 0.3 } },
};
export const MAX_MAT_NODES = 48;
const nodeId = () => 'm' + Math.random().toString(36).slice(2, 8);
export function makeMatNode(k, x = 0, y = 0, p = {}) { const D = MAT_KINDS[k]; return { id: nodeId(), k, x, y, p: { ...JSON.parse(JSON.stringify(D.def)), ...p }, in: D.ins.map(() => null) }; }
// a working example: soft noise through a colour ramp, as a marble look
export function defaultMatGraph(base = '#c9a0dc') {
  const nz = makeMatNode('noise', 20, 20);
  const rp = makeMatNode('ramp', 260, 20, { a: shade(base, -0.35), b: shade(base, 0.35), lo: 0.3, hi: 0.7 }); rp.in[0] = nz.id;
  const out = makeMatNode('output', 500, 20); out.in[0] = rp.id;
  return { nodes: [nz, rp, out] };
}
function shade(hex, t) { const c = hexRGB(HEX.test(hex) ? hex : '#cccccc'); return rgbHex(c.map(v => (t < 0 ? v * (1 + t) : v + (1 - v) * t))); }
export const hexRGB = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
const rgbHex = c => '#' + c.map(v => Math.round(clamp(v, 0, 1) * 255).toString(16).padStart(2, '0')).join('');
// validates a material graph from a file
export function cleanMatGraph(g) {
  if (!g || !Array.isArray(g.nodes)) return null;
  const nodes = []; const ids = new Set(); let outputs = 0;
  for (const x of g.nodes.slice(0, MAX_MAT_NODES)) {
    const D = x && MAT_KINDS[x.k]; if (!D) continue;
    if (x.k === 'output' && outputs++) continue;
    let id = typeof x.id === 'string' && /^[A-Za-z0-9_-]{1,24}$/.test(x.id) ? x.id : nodeId(); while (ids.has(id)) id = nodeId(); ids.add(id);
    const p = {};
    for (const [k, , a, hi] of D.fields) {
      const v = x.p?.[k];
      if (Array.isArray(a)) p[k] = a.includes(v) ? v : D.def[k];
      else if (a === 'color') p[k] = typeof v === 'string' && HEX.test(v) ? v.toLowerCase() : D.def[k];
      else p[k] = clamp(num(v, D.def[k]), a, hi);
    }
    nodes.push({ id, k: x.k, x: clamp(num(x.x, 0), -5000, 5000), y: clamp(num(x.y, 0), -5000, 5000), p, in: D.ins.map((_, i) => (Array.isArray(x.in) && typeof x.in[i] === 'string' ? x.in[i] : null)) });
  }
  for (const n of nodes) n.in = n.in.map(s => (s && s !== n.id && ids.has(s) ? s : null));
  if (!outputs) nodes.push(makeMatNode('output', 600, 40));
  // drop links that make loops
  const by = new Map(nodes.map(n => [n.id, n]));
  const reaches = (from, target) => { const seen = new Set(), st = [from]; while (st.length) { const id = st.pop(); if (id === target) return true; if (seen.has(id)) continue; seen.add(id); const n = by.get(id); if (n) for (const s of n.in) if (s) st.push(s); } return false; };
  for (const n of nodes) n.in = n.in.map(s => (s && reaches(s, n.id) ? null : s));
  return { nodes };
}

// ---------- seamless (periodic) patterns ----------
function hash(x, y, s) { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s + 1, 2147483647); h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; }
const mod = (a, n) => ((a % n) + n) % n;
const fade = t => t * t * t * (t * (t * 6 - 15) + 10);
function valueNoise(u, v, period, seed) {
  const x = u * period, y = v * period; const x0 = Math.floor(x), y0 = Math.floor(y); const fx = fade(x - x0), fy = fade(y - y0);
  const a = hash(mod(x0, period), mod(y0, period), seed), b = hash(mod(x0 + 1, period), mod(y0, period), seed), c = hash(mod(x0, period), mod(y0 + 1, period), seed), d = hash(mod(x0 + 1, period), mod(y0 + 1, period), seed);
  return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
}
function fbm(u, v, p) { let sum = 0, amp = 1, tot = 0, per = Math.round(p.scale); for (let o = 0; o < Math.round(p.detail); o++) { sum += amp * valueNoise(u, v, per, p.seed * 7 + o); tot += amp; amp *= p.rough; per *= 2; } return sum / tot; }
function cellsAt(u, v, p) {
  const n = Math.round(p.scale), x = u * n, y = v * n, cx = Math.floor(x), cy = Math.floor(y); let d1 = 9, d2 = 9, id = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const gx = cx + i, gy = cy + j, wx = mod(gx, n), wy = mod(gy, n);
    const px = gx + hash(wx, wy, p.seed * 13 + 1), py = gy + hash(wx, wy, p.seed * 13 + 2); const d = Math.hypot(px - x, py - y);
    if (d < d1) { d2 = d1; d1 = d; id = hash(wx, wy, p.seed * 13 + 3); } else if (d < d2) d2 = d;
  }
  return p.look === 'flat' ? id : p.look === 'edges' ? clamp((d2 - d1) * 4, 0, 1) : clamp(d1, 0, 1);
}
function patternAt(k, p, u, v, aa) {
  switch (k) {
    case 'noise': return fbm(u, v, p);
    case 'cells': return cellsAt(u, v, p);
    case 'checker': { const s = Math.round(p.scale); return (Math.floor(u * s) + Math.floor(v * s)) % 2 ? 1 : 0; }
    case 'stripes': { const s = Math.round(p.scale); const t = p.dir === 'down' ? v : p.dir === 'diagonal' ? u + v : u; const w = 0.5 + 0.5 * Math.cos(2 * Math.PI * s * t); const e = Math.max(p.soft * 0.5, aa * s * 2); return clamp((w - 0.5) / Math.max(1e-6, e) * 0.5 + 0.5, 0, 1); }
    case 'dots': { const s = Math.round(p.scale); const x = u * s - Math.floor(u * s) - 0.5, y = v * s - Math.floor(v * s) - 0.5; const d = Math.hypot(x, y); const r = p.size / 2; return clamp((r - d) / Math.max(1e-6, aa * s * 1.5) + 0.5, 0, 1); }
    case 'gradient': return p.dir === 'across' ? u : p.dir === 'round' ? clamp(1 - Math.hypot(u - 0.5, v - 0.5) * 2, 0, 1) : 1 - v;
  }
  return 0;
}
export class MatGraphError extends Error { constructor(msg, nodeId) { super(msg); this.nodeId = nodeId; } }
// makes the picture: returns RGBA bytes (size x size), row 0 at the top
function makeEval(graph, size) {
  const N = size * size; const by = new Map(graph.nodes.map(n => [n.id, n])); const memo = new Map();
  const out = graph.nodes.find(n => n.k === 'output'); if (!out) throw new MatGraphError('There is no Output node.');
  if (!out.in[0]) throw new MatGraphError('Link a colour or pattern into the Output node.', out.id);
  const grey = buf => buf; const aa = 1 / size;
  const evalNode = (id, depth) => {
    if (memo.has(id)) return memo.get(id);
    if (depth > MAX_MAT_NODES) throw new MatGraphError('The nodes go round in a loop.', id);
    const n = by.get(id); if (!n) return null; const D = MAT_KINDS[n.k]; const p = n.p; const ins = n.in.map(s => (s ? evalNode(s, depth + 1) : null));
    const r = new Float32Array(N * 3);
    if (n.k === 'color') { const c = hexRGB(p.c); for (let i = 0; i < N; i++) { r[i * 3] = c[0]; r[i * 3 + 1] = c[1]; r[i * 3 + 2] = c[2]; } }
    else if (D.cat === 'Pattern') { for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const g = patternAt(n.k, p, (x + 0.5) / size, (y + 0.5) / size, aa); const i = (y * size + x) * 3; r[i] = r[i + 1] = r[i + 2] = g; } }
    else if (n.k === 'ramp') { const A = hexRGB(p.a), B = hexRGB(p.b); const f = ins[0]; const lo = Math.min(p.lo, p.hi), hi = Math.max(p.lo, p.hi);
      for (let i = 0; i < N; i++) { const l = f ? f[i * 3] * 0.2126 + f[i * 3 + 1] * 0.7152 + f[i * 3 + 2] * 0.0722 : (Math.floor(i / size) + 0.5) / size; const t = hi - lo < 1e-6 ? (l >= lo ? 1 : 0) : clamp((l - lo) / (hi - lo), 0, 1); for (let c = 0; c < 3; c++) r[i * 3 + c] = A[c] + (B[c] - A[c]) * t; } }
    else if (n.k === 'mix') { const [A, B, F] = ins;
      for (let i = 0; i < N; i++) { const t = F ? clamp(F[i * 3] * 0.2126 + F[i * 3 + 1] * 0.7152 + F[i * 3 + 2] * 0.0722, 0, 1) * p.f * 2 : p.f; const tt = clamp(t, 0, 1);
        for (let c = 0; c < 3; c++) { const a = A ? A[i * 3 + c] : 0, b = B ? B[i * 3 + c] : 0; const m = p.op === 'multiply' ? a * b : p.op === 'add' ? a + b : p.op === 'screen' ? 1 - (1 - a) * (1 - b) : b; r[i * 3 + c] = clamp(a + (m - a) * tt, 0, 1); } } }
    else if (n.k === 'invert') { const A = ins[0]; for (let i = 0; i < N * 3; i++) r[i] = 1 - (A ? A[i] : 0); }
    else if (n.k === 'adjust') { const A = ins[0]; for (let i = 0; i < N * 3; i++) r[i] = clamp(((A ? A[i] : 0) - 0.5) * p.contrast + 0.5 + p.bright, 0, 1); }
    else if (n.k === 'output') { const A = ins[0]; if (A) r.set(A); }
    memo.set(id, grey(r)); return r;
  };
  return { out, evalNode, N };
}
export function evalMatGraph(graph, size = 512) {
  const { out, evalNode, N } = makeEval(graph, size);
  const rgb = evalNode(out.id, 0); const rgba = new Uint8ClampedArray(N * 4);
  for (let i = 0; i < N; i++) { rgba[i * 4] = Math.round(rgb[i * 3] * 255); rgba[i * 4 + 1] = Math.round(rgb[i * 3 + 1] * 255); rgba[i * 4 + 2] = Math.round(rgb[i * 3 + 2] * 255); rgba[i * 4 + 3] = 255; }
  return rgba;
}
// version 8: the Output node's Roughness and Bump inputs as grey pictures (brightness = roughness / height).
// Returns { rough, bump, bumpAmt } with { w, h, data: RGBA } pictures, or null for an input with nothing linked.
export function evalMatMaps(graph, size = 512) {
  const out = graph.nodes.find(n => n.k === 'output'); if (!out || (!out.in[1] && !out.in[2])) return null;
  const grey = id => {
    if (!id) return null; const { evalNode, N } = makeEval(graph, size); const r = evalNode(id, 0); if (!r) return null; const d = new Uint8ClampedArray(N * 4);
    for (let i = 0; i < N; i++) { const l = Math.round(clamp(r[i * 3] * 0.2126 + r[i * 3 + 1] * 0.7152 + r[i * 3 + 2] * 0.0722, 0, 1) * 255); d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = l; d[i * 4 + 3] = 255; }
    return { w: size, h: size, data: d };
  };
  return { rough: grey(out.in[1]), bump: grey(out.in[2]), bumpAmt: clamp(num(out.p?.bump, 0.3), 0, 1) };
}
export function matGraphKey(graph) { return JSON.stringify(graph.nodes.map(n => [n.id, n.k, n.p, n.in])); }
