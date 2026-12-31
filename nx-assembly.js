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
// sample points of a mesh near the other piece: vertices, and a grid on every nearby triangle with points no more than
// `spacing` mm apart (a gap can sit in the middle of a big triangle, or where two edges cross). The result is a sampled
// minimum: the true minimum can be smaller by at most about half the spacing for flat faces, so it is labelled as sampled.
export const MAX_SAMPLES = 60000; // per side of a pair; spacing grows if a big contact area would need more (NX-BUG-015)
function samples(m, box, reach, spacing = 0.6, cap = MAX_SAMPLES) {
  const { pos, idx } = m; const out = []; const inBox = (x, y, z) => x >= box.lo[0] - reach && x <= box.hi[0] + reach && y >= box.lo[1] - reach && y <= box.hi[1] + reach && z >= box.lo[2] - reach && z <= box.hi[2] + reach;
  for (let i = 0; i < pos.length; i += 3) if (inBox(pos[i], pos[i + 1], pos[i + 2])) out.push(pos[i], pos[i + 1], pos[i + 2]);
  if (out.length / 3 > cap / 2) { const k = Math.ceil(out.length / 3 / (cap / 2)); const kept = []; for (let i = 0; i < out.length; i += 3 * k) kept.push(out[i], out[i + 1], out[i + 2]); out.length = 0; out.push(...kept); }
  const near = [], edge = [];
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const lo = [0, 1, 2].map(k => Math.min(pos[a + k], pos[b + k], pos[c + k])), hi = [0, 1, 2].map(k => Math.max(pos[a + k], pos[b + k], pos[c + k]));
    if (![0, 1, 2].every(k => hi[k] >= box.lo[k] - reach && lo[k] <= box.hi[k] + reach)) continue;
    near.push(t); edge.push(Math.max(Math.hypot(pos[a] - pos[b], pos[a + 1] - pos[b + 1], pos[a + 2] - pos[b + 2]), Math.hypot(pos[b] - pos[c], pos[b + 1] - pos[c + 1], pos[b + 2] - pos[c + 2]), Math.hypot(pos[c] - pos[a], pos[c + 1] - pos[a + 1], pos[c + 2] - pos[a + 2])));
  }
  const count = sp => near.reduce((s2, _, i) => { const n = Math.max(2, Math.min(40, Math.ceil(edge[i] / sp))); return s2 + (n + 1) * (n + 2) / 2 - 3; }, 0);
  const room = Math.max(0, cap - out.length / 3); const maxEdge = near.length ? Math.max(...edge) : 0;
  if (near.length * 3 > room) { // too many triangles even at the coarsest grid: centres of every k-th triangle
    const k = Math.max(1, Math.ceil(near.length / Math.max(1, room)));
    const med = near.length ? edge.slice().sort((u, v) => u - v)[edge.length >> 1] : 0; out.spacing = Math.max(spacing, med * Math.sqrt(k));
    for (let i = 0; i < near.length; i += k) { const t = near[i], a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3; out.push((pos[a] + pos[b] + pos[c]) / 3, (pos[a + 1] + pos[b + 1] + pos[c + 1]) / 3, (pos[a + 2] + pos[b + 2] + pos[c + 2]) / 3); }
    return out;
  }
  while (count(spacing) > room && spacing < maxEdge) spacing *= 1.5;
  out.spacing = spacing;
  for (const t of near) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const e = Math.max(Math.hypot(pos[a] - pos[b], pos[a + 1] - pos[b + 1], pos[a + 2] - pos[b + 2]), Math.hypot(pos[b] - pos[c], pos[b + 1] - pos[c + 1], pos[b + 2] - pos[c + 2]), Math.hypot(pos[c] - pos[a], pos[c + 1] - pos[a + 1], pos[c + 2] - pos[a + 2]));
    const n = Math.max(2, Math.min(40, Math.ceil(e / spacing)));
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) {
      if ((i === 0 && j === 0) || (i === n && j === 0) || (i === 0 && j === n)) continue; // corners are the vertices
      const u = i / n, v = j / n, w = 1 - u - v; const x = w * pos[a] + u * pos[b] + v * pos[c], y = w * pos[a + 1] + u * pos[b + 1] + v * pos[c + 1], z = w * pos[a + 2] + u * pos[b + 2] + v * pos[c + 2];
      if (inBox(x, y, z)) out.push(x, y, z);
    }
  }
  return out;
}

// gaps between two pieces that come within `reach` mm. Returns the distances seen, bucketed: touching (< 0.02 mm) and
// the smallest real gap above that. Each mesh: { pos: Float32Array, idx: Uint32Array } in assembled position, mm.
// planes: known cut planes [{ axis: 0|1|2, at }] of split pieces. Points on a cut face are part of the flat seam (the two
// cut faces touch, or sit a hair apart from the cut), so they count as touching, not as a fit gap.
export function gapBetween(A, B, { reach = 2, cell = 1.5, planes = [], seamTol = 0.15, spacing = 0.6 } = {}) {
  const ba = bbox(A.pos), bb = bbox(B.pos);
  if (!boxesNear(ba, bb, reach)) return { near: false };
  const gB = grid(B, cell), gA = grid(A, cell); let touch = 0, minGap = Infinity, n = 0; let used = spacing;
  const planeDist = (x, y, z) => planes.reduce((m, p) => Math.min(m, Math.abs([x, y, z][p.axis] - p.at)), Infinity);
  const run = (pts, g) => { for (let i = 0; i < pts.length; i += 3) {
    const d = nearest(g, pts[i], pts[i + 1], pts[i + 2], reach); if (d > reach) continue; n++;
    const dp = planes.length ? planeDist(pts[i], pts[i + 1], pts[i + 2]) : Infinity;
    if (d < 0.02 || (dp <= seamTol && d < seamTol * 2)) { touch++; continue; }
    // an outer wall next to a cut: the nearest thing is the other piece just across the cut, not a fit
    if (dp <= reach && d >= dp - 0.02) continue;
    if (d < minGap) minGap = d; } };
  const sA = samples(A, bb, reach, spacing), sB = samples(B, ba, reach, spacing); used = Math.max(sA.spacing, sB.spacing); run(sA, gB); run(sB, gA);
  return { near: n > 0, touching: touch, minGap: isFinite(minGap) ? minGap : null, samples: n, spacing: used };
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
  let detail = parts.length < 2 ? 'One piece: nothing to assemble.' : !pairs.length ? `${parts.length} pieces, but none come within ${reach} mm of each other in the assembled position: check they are placed as assembled.` : `${parts.length} pieces, ${pairs.length} joint${pairs.length > 1 ? 's' : ''} measured. Gaps are sampled minimums (points at most ${Math.max(0.6, ...pairs.map(p => p.spacing || 0.6)).toFixed(1)} mm apart), not a guaranteed exact minimum.`;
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

// ---------- moving parts: judge a sweep along the whole motion path ----------
// steps: [{ t, collisions: [{ a, b, volume }], gaps: [{ a, b, minGap }] }] measured by the caller at many moments of the
// animation (not only the start and the end). test: a recorded real movement test or null.
export function motionQA(names, steps, { profile, test = null, moving = [] } = {}) {
  const hits = []; let tight = null;
  for (const st of steps) {
    for (const c of st.collisions) if (c.volume > 0.5) hits.push({ t: st.t, ...c });
    for (const g of st.gaps) if (g.minGap !== null && (!tight || g.minGap < tight.minGap)) tight = { t: st.t, ...g };
  }
  const T = v => v.toFixed(2) + ' s'; const nm = (a, b) => `${names[a]} and ${names[b]}`;
  const span = steps.length ? `${steps.length} moments from ${T(steps[0].t)} to ${T(steps[steps.length - 1].t)}` : 'no moments';
  let status, detail, fix = '';
  if (!steps.length) { status = 'HOLD'; detail = 'No motion to check.'; }
  else if (hits.length) {
    const first = hits[0], worst = hits.reduce((m, h) => (h.volume > m.volume ? h : m), hits[0]);
    status = 'FAIL'; detail = `${nm(first.a, first.b)} hit each other at ${T(first.t)} (worst ${worst.volume.toFixed(1)} mm³ at ${T(worst.t)}); checked ${span}.`;
    fix = 'Give the moving part more room along its path, or change the motion.';
  } else if (tight && tight.minGap < profile.gap * 0.75) {
    status = 'FIX'; detail = `No collision over ${span}, but ${nm(tight.a, tight.b)} come within ${tight.minGap.toFixed(2)} mm at ${T(tight.t)} (about ${profile.gap} mm needed for ${profile.material}): they may rub or fuse.`;
    fix = `Make the gap along the path at least ${profile.gap} mm.`;
  } else {
    status = 'HOLD'; detail = `No collision over ${span}${tight ? `; tightest ${tight.minGap.toFixed(2)} mm between ${nm(tight.a, tight.b)} at ${T(tight.t)} (sampled)` : ''}. Only moving the real print proves it moves freely.`;
    fix = 'Print it, move it through its whole range, and record the result.';
  }
  if (steps.length) detail += ' This is a sampled check of those moments, not a guarantee against every possible collision (a very fast or very short contact can fall between them).';
  if (test && status === 'HOLD') {
    if (test.result === 'free') { status = 'PASS'; detail += ` Real movement test on ${String(test.at).slice(0, 10)}: moves freely${test.note ? ' (' + test.note + ')' : ''}.`; fix = ''; }
    else { status = 'FIX'; detail += ` Real movement test on ${String(test.at).slice(0, 10)}: ${test.result === 'stuck' ? 'it sticks' : 'parts hit'}${test.note ? ' (' + test.note + ')' : ''}.`; fix = 'Add clearance where it sticks, then test again.'; }
  }
  return { status, detail, fix, hits, tight, steps: steps.length, moving };
}

// ---------- hardware (screws, nuts, magnets, bearings…) the buyer must buy ----------
const HW_WORDS = /\b(magnet|magnetic|screw|bolt|nut|bearing|hinge pin|spring|insert|led|battery|keyring|key ring|chain|cord|string|elastic)s?\b/i;
export function hardwareQA(list, words, test = null) {
  const L = (list || []).filter(h => h && h.name);
  const hint = String(words || '').match(HW_WORDS);
  if (!L.length) return hint ? { status: 'FIX', detail: `The product mentions "${hint[0]}" but no hardware is listed, so buyers would not know what to buy.`, fix: 'Add the hardware (name, size, how many) in the production check.' } : null;
  const txt = L.map(h => `${h.qty || 1} × ${h.name}${h.size ? ' ' + h.size : ''}`).join(', ');
  const bad = L.filter(h => !h.size);
  if (bad.length) return { status: 'FIX', detail: `Hardware: ${txt}. No size given for ${bad.map(h => h.name).join(', ')}.`, fix: 'Give every item a size (for example M3 x 10 mm, or 6 x 3 mm magnet).' };
  // a size needs a unit or a standard (M3 x 10, 6 x 3 mm, 1/4 in, 608 bearing); a bare number is not enough to buy the right part
  const noUnit = L.filter(h => !/(mm|cm|in\b|inch|"|\bM\d|#\d|\b\d{3}(zz|rs|2rs)?\b|awg|gauge)/i.test(h.size));
  if (noUnit.length) return { status: 'FIX', detail: `Hardware: ${txt}. The size of ${noUnit.map(h => h.name).join(', ')} has no unit or standard.`, fix: 'Write the unit or standard, for example "M3 x 10 mm", "6 x 3 mm", "608 bearing".' };
  const screws = L.filter(h => /screw|bolt/i.test(h.name) && !/\bM\d+(\.\d+)?\s*[x×]\s*\d+/i.test(h.size) && !/\d+(\.\d+)?\s*mm\s*[x×]\s*\d+/i.test(h.size));
  if (screws.length) return { status: 'FIX', detail: `Hardware: ${txt}. A screw needs diameter and length (for example M3 x 10 mm).`, fix: 'Give diameter and length for every screw or bolt.' };
  if (test && test.result === 'fits') return { status: 'PASS', detail: `Hardware: ${txt}. Real fit with the hardware recorded on ${String(test.at).slice(0, 10)}.`, fix: '' };
  return { status: 'HOLD', detail: `Hardware: ${txt}. Only a real print with the real hardware proves it fits.`, fix: 'Print the part, fit the hardware, and record it with "It fits".' };
}
export function hardwareText(list) {
  const L = (list || []).filter(h => h && h.name); if (!L.length) return '';
  return ['HARDWARE YOU NEED (not included)', ...L.map(h => `- ${h.qty || 1} × ${h.name}${h.size ? ', ' + h.size : ''}`)].join('\n');
}

// a product that sounds like it moves (gear, hinge, spinner…) but has no motion keys: say it was NOT checked, never PASS
const MOVE_WORDS = /\b(gear|gears|hinge|hinged|spinner|fidget|rotat\w*|slid\w*|articulat\w*|flexi|joint(ed)?|crank|lever|wheel|box with lid)\b/i;
export function unkeyedMotionQA(words, hasKeys) {
  if (hasKeys) return null; const m = String(words || '').match(MOVE_WORDS); if (!m) return null;
  return { status: 'HOLD', detail: `This sounds like it has moving parts ("${m[0]}"), but it has no motion keys, so movement was not checked.`, fix: 'Add animation keys for the moving part (Animate tab) so NEXORA can sweep its path, or test the real print by hand and record it.', hits: [], tight: null, steps: 0, moving: [] };
}

// which products are printed as separate pieces that must go together (NX-BUG-015): pieces made by "Split to fit the bed",
// or a product marked as several pieces. A model made of several meshes that is printed as one solid is NOT an assembly.
export function printsAsPieces(gen) { return !!gen && (/Split to fit the bed/.test(gen.method || '') || gen.pieces === true); }
