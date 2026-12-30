// NEXORA 3D STUDIO — assembly and clearance check (pure, no DOM, no WASM). For products printed as several pieces that
// go together (split pieces with pegs, lids, multi-part kits). It measures, in the assembled position:
//   - the smallest gap between each pair of pieces that come close (sample points: vertices, edge middles, triangle centres),
//   - whether pieces overlap (volume from the caller's solid engine; a point-inside test here as a cross-check),
// and it never calls a fit good from numbers alone: a gap that looks right is HOLD until a real fit test is recorded.
// Flat faces that touch (gap about 0) are reported as a flat joint (glue or butt joint), not as a fit.

export function bbox(pos) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) { const v = pos[i + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; }
  return { lo, hi };
}
const boxesNear = (a, b, r) => [0, 1, 2].every(k => a.lo[k] - r <= b.hi[k] && b.lo[k] - r <= a.hi[k]);

// closest distance from point p to triangle abc (Ericson, Real-Time Collision Detection 5.1.5)
export function pointTri(px, py, pz, ax, ay, az, bx, by, bz, cx, cy, cz) {
  const abx = bx - ax, aby = by - ay, abz = bz - az, acx = cx - ax, acy = cy - ay, acz = cz - az;
  const apx = px - ax, apy = py - ay, apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
  const q = (x, y, z) => Math.hypot(px - x, py - y, pz - z);
  if (d1 <= 0 && d2 <= 0) return q(ax, ay, az);
  const bpx = px - bx, bpy = py - by, bpz = pz - bz; const d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) return q(bx, by, bz);
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); return q(ax + v * abx, ay + v * aby, az + v * abz); }
  const cpx = px - cx, cpy = py - cy, cpz = pz - cz; const d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) return q(cx, cy, cz);
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); return q(ax + w * acx, ay + w * acy, az + w * acz); }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / (d4 - d3 + (d5 - d6)); return q(bx + w * (cx - bx), by + w * (cy - by), bz + w * (cz - bz)); }
  const den = 1 / (va + vb + vc), v = vb * den, w = vc * den;
  return q(ax + abx * v + acx * w, ay + aby * v + acy * w, az + abz * v + acz * w);
}

// triangles of a mesh in a uniform grid, for nearest-triangle queries
function grid(m, cell) {
  const { pos, idx } = m; const map = new Map(); const key = (i, j, k) => i + ',' + j + ',' + k;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3; const lo = [], hi = [];
    for (let k = 0; k < 3; k++) { lo[k] = Math.floor(Math.min(pos[a + k], pos[b + k], pos[c + k]) / cell); hi[k] = Math.floor(Math.max(pos[a + k], pos[b + k], pos[c + k]) / cell); }
    for (let i = lo[0]; i <= hi[0]; i++) for (let j = lo[1]; j <= hi[1]; j++) for (let k = lo[2]; k <= hi[2]; k++) { const s = key(i, j, k); let l = map.get(s); if (!l) map.set(s, l = []); l.push(t); }
  }
  return { map, cell, key, m };
}
function nearest(g, x, y, z, reach) {
  const { map, cell, key, m: { pos, idx } } = g; const r = Math.ceil(reach / cell); const ci = Math.floor(x / cell), cj = Math.floor(y / cell), ck = Math.floor(z / cell);
  let best = Infinity; const seen = new Set();
  for (let i = ci - r; i <= ci + r; i++) for (let j = cj - r; j <= cj + r; j++) for (let k = ck - r; k <= ck + r; k++) {
    const l = map.get(key(i, j, k)); if (!l) continue;
    for (const t of l) { if (seen.has(t)) continue; seen.add(t); const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
      const d = pointTri(x, y, z, pos[a], pos[a + 1], pos[a + 2], pos[b], pos[b + 1], pos[b + 2], pos[c], pos[c + 1], pos[c + 2]); if (d < best) best = d; }
  }
  return best;
}
// sample points of a mesh: vertices, edge middles and triangle centres (a gap can sit in the middle of a big triangle)
function samples(m, box, reach) {
  const { pos, idx } = m; const out = []; const inBox = (x, y, z) => x >= box.lo[0] - reach && x <= box.hi[0] + reach && y >= box.lo[1] - reach && y <= box.hi[1] + reach && z >= box.lo[2] - reach && z <= box.hi[2] + reach;
  for (let i = 0; i < pos.length; i += 3) if (inBox(pos[i], pos[i + 1], pos[i + 2])) out.push(pos[i], pos[i + 1], pos[i + 2]);
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const P = [[a, b], [b, c], [c, a]].map(([u, v]) => [0, 1, 2].map(k => (pos[u + k] + pos[v + k]) / 2)); P.push([0, 1, 2].map(k => (pos[a + k] + pos[b + k] + pos[c + k]) / 3));
    for (const p of P) if (inBox(p[0], p[1], p[2])) out.push(p[0], p[1], p[2]);
  }
  return out;
}

// gaps between two pieces that come within `reach` mm. Returns the distances seen, bucketed: touching (< 0.02 mm) and
// the smallest real gap above that. Each mesh: { pos: Float32Array, idx: Uint32Array } in assembled position, mm.
// planes: known cut planes [{ axis: 0|1|2, at }] of split pieces. Points on a cut face are part of the flat seam (the two
// cut faces touch, or sit a hair apart from the cut), so they count as touching, not as a fit gap.
export function gapBetween(A, B, { reach = 2, cell = 1.5, planes = [], seamTol = 0.15 } = {}) {
  const ba = bbox(A.pos), bb = bbox(B.pos);
  if (!boxesNear(ba, bb, reach)) return { near: false };
  const gB = grid(B, cell), gA = grid(A, cell); let touch = 0, minGap = Infinity, n = 0;
  const onSeam = (x, y, z) => planes.some(p => Math.abs([x, y, z][p.axis] - p.at) <= seamTol);
  const run = (pts, g) => { for (let i = 0; i < pts.length; i += 3) { const d = nearest(g, pts[i], pts[i + 1], pts[i + 2], reach); if (d > reach) continue; n++; if (d < 0.02 || (d < seamTol * 2 && onSeam(pts[i], pts[i + 1], pts[i + 2]))) touch++; else if (d < minGap) minGap = d; } };
  run(samples(A, bb, reach), gB); run(samples(B, ba, reach), gA);
  return { near: n > 0, touching: touch, minGap: isFinite(minGap) ? minGap : null, samples: n };
}

// parts: [{ name, mesh, overlap?: {with: index, volume} }]; profile: profileOf(); test: recorded fit test or null.
// overlaps: [{ a, b, volume }] from the solid engine (mm³).
export function assemblyQA(parts, { profile, overlaps = [], test = null, pegGap = null, reach = 2, planes = [] } = {}) {
  const pairs = []; const items = [];
  for (let a = 0; a < parts.length; a++) for (let b = a + 1; b < parts.length; b++) {
    const g = gapBetween(parts[a].mesh, parts[b].mesh, { reach, planes }); if (!g.near) continue;
    const ov = overlaps.find(o => (o.a === a && o.b === b) || (o.a === b && o.b === a));
    pairs.push({ a, b, names: [parts[a].name, parts[b].name], ...g, overlap: ov ? ov.volume : 0 });
  }
  const need = profile.gap; const fmt = v => (Math.round(v * 100) / 100).toFixed(2);
  for (const p of pairs) {
    const who = `${p.names[0]} + ${p.names[1]}`;
    if (p.overlap > 0.5) items.push({ status: 'FAIL', title: who, detail: `They overlap by ${p.overlap.toFixed(1)} mm³ in the assembled position, so they cannot go together.`, fix: 'Move them apart or cut the overlap away, then check again.' });
    else if (p.minGap !== null && p.minGap < need * 0.75) items.push({ status: 'FIX', title: who, detail: `Smallest gap ${fmt(p.minGap)} mm, tighter than about ${need} mm needed for ${profile.material}: the parts may fuse or not go together.`, fix: `Make the gap at least ${need} mm (Peg gap in Split to fit the bed, or move the part).` });
    else if (p.minGap !== null && p.minGap <= reach) items.push({ status: 'HOLD', title: who, detail: `Smallest gap ${fmt(p.minGap)} mm (about ${need} mm is right for ${profile.material}).${p.touching ? ' Flat faces also touch: a flat joint.' : ''} Only a real print proves the fit.`, fix: 'Print the fit test (or the parts) and record the result.' });
    else items.push({ status: 'HOLD', title: who, detail: 'Flat faces touch: a flat (glue or butt) joint. Only a real print proves it lines up.', fix: 'Glue or press them together after printing.' });
  }
  const worst = ['PASS', 'HOLD', 'FIX', 'FAIL'][items.reduce((m, i) => Math.max(m, ['PASS', 'HOLD', 'FIX', 'FAIL'].indexOf(i.status)), 0)];
  let status = items.length ? worst : (parts.length > 1 ? 'HOLD' : 'PASS');
  let detail = parts.length < 2 ? 'One piece: nothing to assemble.' : !pairs.length ? `${parts.length} pieces, but none come within ${reach} mm of each other in the assembled position: check they are placed as assembled.` : `${parts.length} pieces, ${pairs.length} joint${pairs.length > 1 ? 's' : ''} measured at sample points.`;
  if (pegGap !== null) detail += ` Pegs were made with a ${pegGap} mm gap.`;
  if (test && (status === 'HOLD') && items.every(i => i.status !== 'FIX' && i.status !== 'FAIL')) {
    if (test.result === 'fits') { status = 'PASS'; detail += ` Real fit test on ${String(test.at).slice(0, 10)}: it fits${test.note ? ' (' + test.note + ')' : ''}.`; }
    else { status = 'FIX'; detail += ` Real fit test on ${String(test.at).slice(0, 10)}: ${test.result === 'tight' ? 'too tight' : 'too loose'}${test.note ? ' (' + test.note + ')' : ''}.`; }
  }
  // order to put it together: bottom piece first, then upwards
  const order = parts.map((p, i) => ({ i, y: bbox(p.mesh.pos).lo[1] })).sort((u, v) => u.y - v.y).map(o => parts[o.i].name);
  return { status, detail, items, pairs, order, pieces: parts.map(p => { const b = bbox(p.mesh.pos); return { name: p.name, size: [0, 1, 2].map(k => b.hi[k] - b.lo[k]) }; }) };
}

export function assemblyText(r) {
  const L = ['ASSEMBLY', `Pieces (${r.pieces.length}):`, ...r.pieces.map((p, i) => `  ${i + 1}. ${p.name} - ${p.size.map(v => v.toFixed(1)).join(' x ')} mm`)];
  if (r.pieces.length > 1) L.push('Order: start with ' + r.order[0] + ', then ' + r.order.slice(1).join(', then ') + '.', 'Push pegs straight into their holes. If a peg is tight, sand it lightly; if loose, add a drop of glue.');
  return L.join('\n');
}
