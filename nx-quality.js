// NEXORA 3D STUDIO G3 — geometry quality control (report only). It never changes a model.
// It measures what it can and says how: local wall thickness is MEASURED by casting rays inward from sample points on
// the surface (3 rays per point, the median is kept); walls between sample points can be missed, so the report says how
// many points were measured. Separate pieces are counted exactly. Flatness/thickness of the whole object is measured
// from its own principal directions. Things it cannot measure reliably are reported as NOT CHECKED, never as PASS.
// Statuses: PASS · WARNING · FAIL · NOT CHECKED.  Levels for thin areas: "below recommended thickness" (warning),
// "likely fragile" (warning, thin and sticking out), "too thin to print" (fail). Sizes are in millimetres.
import { buildBVH, makeTracer } from './nx-trace.js';

export const QUALITY_DEFAULTS = { minWall: 1.2, failWall: 0.8, nozzle: 0.4, samples: 2500, tinyPiece: 2 };

function weld(pos, idx, tol) {
  const map = new Map(), out = new Uint32Array(idx.length), q = 1 / tol; const vid = new Int32Array(pos.length / 3).fill(-1); let n = 0;
  for (let i = 0; i < pos.length / 3; i++) { const k = Math.round(pos[3 * i] * q) + ',' + Math.round(pos[3 * i + 1] * q) + ',' + Math.round(pos[3 * i + 2] * q); let v = map.get(k); if (v === undefined) { v = n++; map.set(k, v); } vid[i] = v; }
  for (let i = 0; i < idx.length; i++) out[i] = vid[idx[i]];
  return { idx: out, nv: n };
}
function components(widx, nv) {
  const p = new Int32Array(nv); for (let i = 0; i < nv; i++) p[i] = i;
  const f = x => { while (p[x] !== x) { p[x] = p[p[x]]; x = p[x]; } return x; };
  for (let t = 0; t < widx.length; t += 3) { const a = f(widx[t]), b = f(widx[t + 1]), c = f(widx[t + 2]); p[b] = a; p[f(c)] = a; }
  const comp = new Int32Array(widx.length / 3); const ids = new Map();
  for (let t = 0; t < comp.length; t++) { const r = f(widx[3 * t]); let k = ids.get(r); if (k === undefined) { k = ids.size; ids.set(r, k); } comp[t] = k; }
  return { comp, count: ids.size };
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => Math.hypot(a[0], a[1], a[2]);

// principal directions of a point set (power iteration on the 3×3 covariance) → axes sorted long → short
function principal(pts, w) {
  let W = 0; const m = [0, 0, 0]; for (let i = 0; i < w.length; i++) { W += w[i]; for (let k = 0; k < 3; k++) m[k] += pts[3 * i + k] * w[i]; } for (let k = 0; k < 3; k++) m[k] /= W || 1;
  const C = [0, 0, 0, 0, 0, 0, 0, 0, 0]; for (let i = 0; i < w.length; i++) { const d = [pts[3 * i] - m[0], pts[3 * i + 1] - m[1], pts[3 * i + 2] - m[2]]; for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) C[a * 3 + b] += w[i] * d[a] * d[b]; }
  const mul = (M, v) => [M[0] * v[0] + M[1] * v[1] + M[2] * v[2], M[3] * v[0] + M[4] * v[1] + M[5] * v[2], M[6] * v[0] + M[7] * v[1] + M[8] * v[2]];
  const axes = []; let M = C.slice();
  for (let r = 0; r < 3; r++) {
    let v = r === 0 ? [1, 0.3, 0.2] : r === 1 ? [0.2, 1, 0.3] : [0.3, 0.2, 1]; for (const a of axes) { const d = v[0] * a[0] + v[1] * a[1] + v[2] * a[2]; v = [v[0] - d * a[0], v[1] - d * a[1], v[2] - d * a[2]]; }
    let lam = 0; for (let it = 0; it < 60; it++) { let u = mul(M, v); for (const a of axes) { const d = u[0] * a[0] + u[1] * a[1] + u[2] * a[2]; u = [u[0] - d * a[0], u[1] - d * a[1], u[2] - d * a[2]]; } lam = len(u); if (lam < 1e-12) break; v = u.map(x => x / lam); }
    if (len(v) < 0.5) v = r === 2 ? cross(axes[0], axes[1]) : [r === 0 ? 1 : 0, r === 1 ? 1 : 0, r === 2 ? 1 : 0];
    axes.push(v.map(x => x / len(v)));
  }
  return { mean: m, axes };
}

export function analyzeQuality(mesh, opt = {}) {
  const o = { ...QUALITY_DEFAULTS, ...opt }; const t0 = (globalThis.performance || Date).now();
  const { pos, idx } = mesh; const nt = idx.length / 3; const items = []; const add = (id, status, title, detail, extra = {}) => items.push({ id, status, title, detail, ...extra });
  if (!nt) return { overall: 'FAIL', items: [{ id: 'empty', status: 'FAIL', title: 'No geometry', detail: 'There are no triangles to check.' }], ms: 0 };
  let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], pos[i + k]); hi[k] = Math.max(hi[k], pos[i + k]); }
  const diag = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) || 1;
  const W = weld(pos, idx, Math.max(1e-5, diag * 1e-6)); const C = components(W.idx, W.nv);
  // per-triangle area, normal and per-piece volume (sign says whether its normals point out)
  const area = new Float64Array(nt), nrm = new Float32Array(nt * 3), cen = new Float32Array(nt * 3); const vol = new Float64Array(C.count), parea = new Float64Array(C.count), plo = [], phi = [];
  for (let c = 0; c < C.count; c++) { plo.push([Infinity, Infinity, Infinity]); phi.push([-Infinity, -Infinity, -Infinity]); }
  let total = 0;
  for (let t = 0; t < nt; t++) {
    const a = [pos[3 * idx[3 * t]], pos[3 * idx[3 * t] + 1], pos[3 * idx[3 * t] + 2]], b = [pos[3 * idx[3 * t + 1]], pos[3 * idx[3 * t + 1] + 1], pos[3 * idx[3 * t + 1] + 2]], c = [pos[3 * idx[3 * t + 2]], pos[3 * idx[3 * t + 2] + 1], pos[3 * idx[3 * t + 2] + 2]];
    const n = cross(sub(b, a), sub(c, a)); const l = len(n); area[t] = l / 2; total += l / 2; if (l > 0) for (let k = 0; k < 3; k++) nrm[3 * t + k] = n[k] / l;
    for (let k = 0; k < 3; k++) cen[3 * t + k] = (a[k] + b[k] + c[k]) / 3;
    const p = C.comp[t]; vol[p] += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6; parea[p] += l / 2;
    for (const v of [a, b, c]) for (let k = 0; k < 3; k++) { plo[p][k] = Math.min(plo[p][k], v[k]); phi[p][k] = Math.max(phi[p][k], v[k]); }
  }
  // ---- 1. separate pieces (exact) ----
  const pieces = [...Array(C.count).keys()].map(p => ({ p, vol: Math.abs(vol[p]), area: parea[p], size: Math.max(...[0, 1, 2].map(k => phi[p][k] - plo[p][k])) })).sort((a, b) => b.vol - a.vol);
  const big = pieces[0]; const tiny = pieces.filter(q => q !== big && (q.size < o.tinyPiece || q.vol < 1 || q.vol < big.vol * 0.002));
  if (tiny.length) add('pieces', 'WARNING', `${tiny.length} tiny separate piece${tiny.length > 1 ? 's' : ''}`, `Smallest: ${tiny.at(-1).size.toFixed(2)} mm across, ${tiny.at(-1).vol.toFixed(2)} mm³. Tiny loose pieces may not print or may break off. Remove them on the printable copy if they are crumbs.`, { measured: true, count: tiny.length });
  else add('pieces', 'PASS', pieces.length === 1 ? 'One connected piece' : `${pieces.length} separate parts, none tiny`, pieces.length === 1 ? 'Counted exactly.' : `Counted exactly. Smallest part ${pieces.at(-1).size.toFixed(1)} mm across. Keep multi-part objects as separate parts and check where they touch.`, { measured: true, count: pieces.length });
  // ---- sample points spread evenly over the surface (area-weighted), used for shape and thickness ----
  const cum = new Float64Array(nt); let s = 0; for (let t = 0; t < nt; t++) { s += area[t]; cum[t] = s; }
  let seed = 12345; const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
  const N = Math.max(200, Math.min(o.samples, nt * 4)); const per = total / N; const SP = [];
  for (let i = 0; i < N; i++) {
    const r = rnd() * total; let a = 0, b = nt - 1; while (a < b) { const m = (a + b) >> 1; if (cum[m] < r) a = m + 1; else b = m; } const t = a;
    let u = rnd(), v = rnd(); if (u + v > 1) { u = 1 - u; v = 1 - v; } SP.push({ t, P: [0, 1, 2].map(k => pos[3 * idx[3 * t] + k] * (1 - u - v) + pos[3 * idx[3 * t + 1] + k] * u + pos[3 * idx[3 * t + 2] + k] * v) });
  }
  // ---- 2. whole-object shape: flat / thin / thick for a flat product (measured along its own principal directions) ----
  const ptsW = new Float32Array(SP.length * 3); SP.forEach((x, i) => { ptsW[3 * i] = x.P[0]; ptsW[3 * i + 1] = x.P[1]; ptsW[3 * i + 2] = x.P[2]; }); const pr = principal(ptsW, new Float32Array(SP.length).fill(1));
  const ext = pr.axes.map(ax => { let mn = Infinity, mx = -Infinity; for (let i = 0; i < pos.length; i += 3) { const d = pos[i] * ax[0] + pos[i + 1] * ax[1] + pos[i + 2] * ax[2]; mn = Math.min(mn, d); mx = Math.max(mx, d); } return mx - mn; });
  const [L1, L2, L3] = ext.slice().sort((a, b) => b - a); const ratio = L3 / (L1 || 1);
  let faceArea = 0; const thin = pr.axes[ext.indexOf(L3)]; for (let t = 0; t < nt; t++) if (Math.abs(nrm[3 * t] * thin[0] + nrm[3 * t + 1] * thin[1] + nrm[3 * t + 2] * thin[2]) > 0.9) faceArea += area[t];
  const plate = faceArea / total > 0.6 && L3 / (L2 || 1) < 0.35;
  const sizeTxt = `${L1.toFixed(1)} × ${L2.toFixed(1)} × ${L3.toFixed(1)} mm along its own axes`;
  if (o.expectFlat && L3 / (L2 || 1) > 0.25) add('shape', 'WARNING', 'Unusually thick for a flat product', `Your words describe a flat product, but this model is ${sizeTxt} (thinnest side ${Math.round(100 * L3 / L2)} % of the middle side). Single-picture AI often guesses depth wrongly. NEXORA's Precision Maker builds flat products to exact sizes.`, { measured: true, recommend: 'precision' });
  else if (plate) add('shape', 'PASS', 'Plate-like product', `${sizeTxt}, ${Math.round(100 * faceArea / total)} % of the surface is flat top and bottom. For keychains, coasters, tags and nameplates, the Precision Maker gives exact sizes and holes.`, { measured: true, recommend: 'precision' });
  else if (ratio < 0.04) add('shape', 'WARNING', 'Very flat for a 3D model', `${sizeTxt}: the depth may be missing (a relief rather than a full shape). Check it from the side.`, { measured: true });
  else add('shape', 'PASS', 'Overall proportions', sizeTxt, { measured: true });
  // ---- 3. local wall thickness (measured by ray sampling) ----
  const tri = new Float32Array(nt * 9); for (let t = 0; t < nt; t++) for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) tri[t * 9 + c * 3 + k] = pos[3 * idx[3 * t + c] + k];
  const B = buildBVH(tri), tr = makeTracer(B), hit = { t: 0, tri: 0, u: 0, v: 0, d: 0, x: 0, y: 0, z: 0 };
  const eps = diag * 1e-5; const S = []; let miss = 0;
  const cast = (p, d) => { const dd = d.map(x => (Math.abs(x) < 1e-12 ? 1e-12 : x)); return tr.intersect(p[0] + dd[0] * eps, p[1] + dd[1] * eps, p[2] + dd[2] * eps, dd[0], dd[1], dd[2], diag * 2, hit) ? hit.t + eps : Infinity; };
  for (const { t, P } of SP) {
    const sg = vol[C.comp[t]] >= 0 ? -1 : 1; const n = [nrm[3 * t] * sg, nrm[3 * t + 1] * sg, nrm[3 * t + 2] * sg];
    if (!(n[0] || n[1] || n[2])) continue;
    const q = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]; let e1 = cross(n, q); e1 = e1.map(x => x / len(e1)); const e2 = cross(n, e1); const tilt = Math.tan(Math.PI / 9);
    const ds = [n, n.map((x, k) => x + tilt * e1[k]), n.map((x, k) => x - tilt * (e1[k] + e2[k]) * 0.7071)].map(d => d.map(x => x / len(d)));
    const hits = ds.map(d => cast(P, d)); if (!isFinite(hits[0])) { miss++; continue; }
    // the straight-in ray measures the wall; the two tilted rays (20°) only matter when they agree it is thicker: near a
    // corner a tilted ray leaves through the side face early, which is not a thin wall. So the largest is kept, with the
    // tilted ones corrected for their slant; a real thin wall makes all three short.
    const th = Math.max(hits[0], isFinite(hits[1]) ? hits[1] * Math.cos(Math.PI / 9) : 0, isFinite(hits[2]) ? hits[2] * Math.cos(Math.PI / 9) : 0);
    if (!isFinite(th)) { miss++; continue; }
    S.push({ p: P, t: th, piece: C.comp[t] });
  }
  const measured = S.length; const tol = 0.02; const thinA = S.filter(x => x.t < o.minWall - tol);
  if (measured < N * 0.7) add('thickness', 'NOT CHECKED', 'Wall thickness', `Only ${measured} of ${N} sample points could be measured (the surface is open or turned inside out), so thickness is not reported. Repair the model first.`, { measured: false });
  else {
    const sorted = S.map(x => x.t).sort((a, b) => a - b); const p5 = sorted[Math.floor(sorted.length * 0.05)], med = sorted[Math.floor(sorted.length / 2)];
    // thin areas grouped into regions on a 3D grid, so one ear and one fin are reported separately
    const cell = Math.max(o.minWall * 2.5, diag / 40); const key = p => p.map(x => Math.floor(x / cell)).join(','); const g = new Map();
    for (const x of thinA) { const k = key(x.p); if (!g.has(k)) g.set(k, []); g.get(k).push(x); }
    const seen = new Set(); const regions = [];
    for (const k of g.keys()) { if (seen.has(k)) continue; const st = [k]; seen.add(k); const pts = [];
      while (st.length) { const c = st.pop(); pts.push(...g.get(c)); const [i, j, l] = c.split(',').map(Number); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let d = -1; d <= 1; d++) { const n = `${i + a},${j + b},${l + d}`; if (g.has(n) && !seen.has(n)) { seen.add(n); st.push(n); } } }
      const c = [0, 1, 2].map(k2 => pts.reduce((s2, x) => s2 + x.p[k2], 0) / pts.length); const minT = Math.min(...pts.map(x => x.t));
      const piece = pts[0].piece; const pc = [0, 1, 2].map(k2 => (plo[piece][k2] + phi[piece][k2]) / 2); const prad = len([0, 1, 2].map(k2 => (phi[piece][k2] - plo[piece][k2]) / 2)) || 1;
      const out = len(sub(c, pc)) / prad; const areaEst = pts.length * per;
      regions.push({ at: c.map(x => +x.toFixed(1)), minT: +minT.toFixed(2), area: +areaEst.toFixed(1), points: pts.length, outward: +out.toFixed(2), kind: minT < o.failWall ? 'too thin to print' : out > 0.55 ? 'likely fragile (thin and sticking out)' : 'below recommended thickness' }); }
    // a lone point or two under the nozzle width is a sliver or a knife edge (pixel-traced letters, sharp notches):
    // real geometry, but it prints as nothing. It is listed, and not counted as a failing wall.
    for (const r of regions) if (r.points <= 2 && r.minT < o.nozzle) r.kind = 'tiny sliver or sharp edge (prints as nothing)';
    const sliver = new Set(regions.filter(r => /sliver/.test(r.kind)).map(r => r.at.join(',')));
    regions.sort((a, b) => (/sliver/.test(a.kind) ? 1 : 0) - (/sliver/.test(b.kind) ? 1 : 0) || a.minT - b.minT);
    const slivers = regions.filter(r => /sliver/.test(r.kind)).reduce((n, r) => n + r.points, 0);
    const failArea = Math.max(0, thinA.filter(x => x.t < o.failWall - tol).length - slivers) * per, thinArea = Math.max(0, thinA.length - slivers) * per; const minor = Math.max(2, total * 0.002);
    const head = `Measured at ${measured} points (3 rays each). Thinnest ${sorted[0].toFixed(2)} mm${slivers ? ` (at ${slivers} sliver point${slivers > 1 ? 's' : ''})` : ''}, 5 % of the surface under ${p5.toFixed(2)} mm, typical ${med.toFixed(1)} mm.`;
    if (failArea > minor) add('thickness', 'FAIL', `Walls thinner than ${o.failWall} mm`, `${head} About ${failArea.toFixed(0)} mm² is under ${o.failWall} mm (two nozzle lines): it will print broken or not at all.${thinArea > failArea + minor ? ` Another ${(thinArea - failArea).toFixed(0)} mm² is under ${o.minWall} mm.` : ''}`, { measured: true, regions: regions.slice(0, 8) });
    else if (thinArea > minor) add('thickness', 'WARNING', `Walls under ${o.minWall} mm`, `${head} About ${thinArea.toFixed(0)} mm² is under ${o.minWall} mm.`, { measured: true, regions: regions.slice(0, 6) });
    else add('thickness', 'PASS', `Walls at least ${o.minWall} mm`, `${head}${thinArea > 0 ? ` Only ${thinArea.toFixed(1)} mm² near points or edges is thinner, which is normal for tips.` : ''}`, { measured: true });
    if (sorted[0] < o.nozzle && failArea <= minor && !slivers) add('nozzle', 'WARNING', `Some spots thinner than the ${o.nozzle} mm nozzle`, `The thinnest measured spot is ${sorted[0].toFixed(2)} mm; details that thin disappear in printing.`, { measured: true });
  }
  add('details', 'NOT CHECKED', 'Small raised or engraved surface details', 'The height of small surface details (lettering, fur, texture) is not measured yet; check them in the print preview.', { measured: false });
  // overall = the worst measured result; NOT CHECKED items are listed but do not hide a PASS (unless nothing was measured)
  const rank = { FAIL: 3, WARNING: 2, PASS: 0 }; const measuredItems = items.filter(x => x.status !== 'NOT CHECKED');
  const overall = measuredItems.length ? measuredItems.reduce((m, x) => (rank[x.status] > rank[m] ? x.status : m), 'PASS') : 'NOT CHECKED';
  return { overall, items, size: [L1, L2, L3], pieces: pieces.length, samples: { asked: N, measured, missed: miss }, triangles: nt, ms: Math.round((globalThis.performance || Date).now() - t0), options: o };
}

// context-aware advice from the report (never applied automatically)
export function qualityAdvice(rep, ctx = {}) {
  const a = []; const th = rep.items.find(x => x.id === 'thickness'); const sh = rep.items.find(x => x.id === 'shape'); const pc = rep.items.find(x => x.id === 'pieces');
  if (sh?.recommend === 'precision') a.push('Flat product: use the Precision Maker (exact mm sizes, holes and text) instead of AI.');
  if (th?.regions?.some(r => /fragile/.test(r.kind))) a.push(ctx.kind === 'character' ? 'Thin ears, tails or legs: review the printable copy and thicken or support them there; the original stays as it is.' : 'Thin parts sticking out: inspect them and redesign them thicker on the printable copy.');
  if (th?.status === 'FAIL' && !th.regions?.some(r => /fragile/.test(r.kind))) a.push('Thin walls: rebuild the printable copy with thicker walls, or scale the model up.');
  if (pc && pc.count > 1 && pc.status === 'PASS') a.push('Several parts: keep them as separate parts and check the places where they should connect.');
  if (pc?.status === 'WARNING') a.push('Tiny loose pieces: remove them on the printable copy if they are crumbs, keep them if they are real details.');
  return a;
}
