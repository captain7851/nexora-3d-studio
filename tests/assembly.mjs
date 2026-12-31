// NEXORA: assembly and clearance check (nx-assembly.js) on meshes with known gaps. node tests/assembly.mjs
import { gapBetween, assemblyQA, pointTri, assemblyText, motionQA, hardwareQA, hardwareText, unkeyedMotionQA, printsAsPieces, MAX_SAMPLES } from '../nx-assembly.js';
import { profileOf } from '../nx-profile.js';
let pass = 0, fail = 0; const t = (n, ok, d = '') => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (d !== '' ? ': ' + d : '')); };
function box(x0, y0, z0, w, h, d) {
  const v = [[0,0,0],[w,0,0],[w,h,0],[0,h,0],[0,0,d],[w,0,d],[w,h,d],[0,h,d]].map(([a,b,c]) => [x0 + a, y0 + b, z0 + c]);
  const f = [0,2,1, 0,3,2, 4,5,6, 4,6,7, 0,1,5, 0,5,4, 1,2,6, 1,6,5, 2,3,7, 2,7,6, 3,0,4, 3,4,7];
  return { pos: Float32Array.from(v.flat()), idx: Uint32Array.from(f) };
}
// a peg (square, 4 x 4 x 6 mm) standing in a hole of a block; the hole is a box with an inner cavity: model the hole
// walls as four boxes around the peg so the gap is exact
function pegInHole(gap) {
  const peg = box(0, 0, 0, 4, 6, 4); const g = gap, wall = 3;
  const walls = [box(-g - wall, 0, -g - wall, wall, 6, 4 + 2 * g + 2 * wall), box(4 + g, 0, -g - wall, wall, 6, 4 + 2 * g + 2 * wall), box(-g, 0, -g - wall, 4 + 2 * g, 6, wall), box(-g, 0, 4 + g, 4 + 2 * g, 6, wall)];
  const pos = [], idx = []; for (const w of walls) { const b = pos.length / 3; pos.push(...w.pos); idx.push(...w.idx.map(i => i + b)); }
  return { peg, hole: { pos: Float32Array.from(pos), idx: Uint32Array.from(idx) } };
}
const pla = profileOf({ material: 'PLA' }), tpu = profileOf({ material: 'TPU' });
t('point-triangle distance: centre above a triangle = height', Math.abs(pointTri(0.3, 0.3, 2, 0, 0, 0, 1, 0, 0, 0, 1, 0) - 2) < 1e-9);
t('point-triangle distance: beyond a corner = distance to that corner', Math.abs(pointTri(2, 2, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0) - Math.hypot(1.5, 1.5)) < 1e-9 && Math.abs(pointTri(-1, -1, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0) - Math.SQRT2) < 1e-9);
for (const g of [0.1, 0.2, 0.35]) {
  const { peg, hole } = pegInHole(g); const r = gapBetween(peg, hole);
  t(`peg in a hole with a ${g} mm gap: measured ${r.minGap?.toFixed(3)} mm`, r.near && Math.abs(r.minGap - g) < 0.01);
}
{ const { peg, hole } = pegInHole(0.1); const r = assemblyQA([{ name: 'Peg', mesh: peg }, { name: 'Block', mesh: hole }], { profile: pla });
  t('0.1 mm gap for PLA (needs about 0.2): FIX, too tight', r.status === 'FIX' && /tighter/.test(r.items[0].detail), r.items[0]?.detail); }
{ const { peg, hole } = pegInHole(0.2); const r = assemblyQA([{ name: 'Peg', mesh: peg }, { name: 'Block', mesh: hole }], { profile: pla });
  t('0.2 mm gap for PLA: HOLD, never PASS from numbers alone', r.status === 'HOLD' && /Only a real print proves/.test(r.items[0].detail));
  const r2 = assemblyQA([{ name: 'Peg', mesh: peg }, { name: 'Block', mesh: hole }], { profile: pla, test: { result: 'fits', at: '2026-12-30T10:00:00Z', note: 'snug' } });
  t('same with a recorded real fit test "fits": PASS', r2.status === 'PASS' && /it fits/.test(r2.detail));
  const r3 = assemblyQA([{ name: 'Peg', mesh: peg }, { name: 'Block', mesh: hole }], { profile: pla, test: { result: 'tight', at: '2026-12-30T10:00:00Z' } });
  t('recorded fit test "too tight": FIX', r3.status === 'FIX' && /too tight/.test(r3.detail));
  const r4 = assemblyQA([{ name: 'Peg', mesh: peg }, { name: 'Block', mesh: hole }], { profile: tpu });
  t('0.2 mm gap is too tight for TPU (needs 0.4): FIX', r4.status === 'FIX'); }
{ const a = box(0, 0, 0, 10, 10, 10), b = box(5, 0, 0, 10, 10, 10);
  const r = assemblyQA([{ name: 'A', mesh: a }, { name: 'B', mesh: b }], { profile: pla, overlaps: [{ a: 0, b: 1, volume: 500 }] });
  t('overlapping pieces (500 mm³): FAIL, cannot go together', r.status === 'FAIL' && /overlap/.test(r.items[0].detail)); }
{ const a = box(0, 0, 0, 10, 10, 10), b = box(10, 0, 0, 10, 10, 10); const r = assemblyQA([{ name: 'Left', mesh: a }, { name: 'Right', mesh: b }], { profile: pla });
  t('two halves meeting flat (split cut): flat joint, HOLD', r.status === 'HOLD' && r.pairs[0].touching > 0 && /flat/.test(r.items[0].detail), r.items[0]?.detail); }
{ const a = box(0, 0, 0, 10, 10, 10), b = box(30, 0, 0, 10, 10, 10); const r = assemblyQA([{ name: 'A', mesh: a }, { name: 'B', mesh: b }], { profile: pla });
  t('pieces far apart: HOLD with "check they are placed as assembled"', r.status === 'HOLD' && /placed as assembled/.test(r.detail)); }
{ const r = assemblyQA([{ name: 'Only', mesh: box(0, 0, 0, 5, 5, 5) }], { profile: pla }); t('one piece: nothing to assemble, PASS', r.status === 'PASS' && /One piece/.test(r.detail)); }
{ const r = assemblyQA([{ name: 'Lid', mesh: box(0, 20, 0, 10, 2, 10) }, { name: 'Base', mesh: box(0, 0, 0, 10, 20, 10) }], { profile: pla });
  const txt = assemblyText(r); t('assembly order starts at the bottom; text lists pieces with sizes', r.order[0] === 'Base' && /1\. Lid - 10\.0 x 2\.0 x 10\.0 mm/.test(txt) && /start with Base/.test(txt)); }
{ // split halves whose cut faces sit 0.05 mm apart, with a peg: the seam must not be read as a 0.05 mm fit gap
  const L = box(0, 0, 0, 10, 10, 10), R = box(10.05, 0, 0, 10, 10, 10);
  const r0 = gapBetween(L, R), r1 = gapBetween(L, R, { planes: [{ axis: 0, at: 10 }] });
  t('cut faces 0.05 mm apart: read as a 0.05 mm gap without the cut plane, as a touching seam with it', Math.abs(r0.minGap - 0.05) < 0.005 && r1.minGap === null && r1.touching > 0, `${r0.minGap} / ${r1.minGap}`); }
// ---- sampling review: curved surfaces, crossing edges, small contact spots ----
function tube(r, len, seg, inward = false, x0 = 0) { // open-ended cylinder surface along y
  const pos = [], idx = []; for (let i = 0; i < seg; i++) { const a = 2 * Math.PI * i / seg; pos.push(x0 + r * Math.cos(a), 0, r * Math.sin(a), x0 + r * Math.cos(a), len, r * Math.sin(a)); }
  for (let i = 0; i < seg; i++) { const a = 2 * i, b = 2 * ((i + 1) % seg); inward ? idx.push(a, a + 1, b, b, a + 1, b + 1) : idx.push(a, b, a + 1, b, b + 1, a + 1); }
  return { pos: Float32Array.from(pos), idx: Uint32Array.from(idx) };
}
{ const seg = 96, g = 0.25; const peg = tube(2.5, 8, seg), hole = tube(2.5 + g, 8, seg, true); const r = gapBetween(peg, hole);
  const lo = (2.5 + g) * Math.cos(Math.PI / seg) - 2.5; // the true minimum for same-phase polygons is between vertex and flat
  t('curved: round peg in a round hole (96 sides), 0.25 mm gap: sampled minimum within 0.01 mm of the true polygon minimum', Math.abs(r.minGap - lo) < 0.01, `${r.minGap.toFixed(4)} vs ${lo.toFixed(4)}`); }
{ const A = box(0, 0, 0, 40, 2, 4), B = box(18, 2.3, -18, 4, 2, 40); // bars crossing at right angles, 0.3 mm apart, big triangles
  const r = gapBetween(A, B); t('crossing bars with big triangles (gap 0.3 mm, closest points inside faces): found within 0.02 mm', Math.abs(r.minGap - 0.3) < 0.02, r.minGap.toFixed(4)); }
{ const plate = box(0, 0, 0, 60, 2, 60), bump = box(30, 2.15, 30, 0.4, 0.4, 0.4); const r = gapBetween(plate, bump);
  t('small contact spot: a 0.4 mm bump 0.15 mm above a 60 mm plate (2 triangles per face) is found', r.near && Math.abs(r.minGap - 0.15) < 0.02, r.minGap?.toFixed(4)); }
{ const r = assemblyQA([{ name: 'A', mesh: box(0, 0, 0, 10, 10, 10) }, { name: 'B', mesh: box(10.5, 0, 0, 10, 10, 10) }], { profile: pla });
  t('the card calls it a sampled minimum, not a guaranteed exact one', /sampled minimums/.test(r.detail) && /not a guaranteed exact minimum/.test(r.detail)); }
// ---- moving parts ----
const nms = ['Lid', 'Box'];
{ const steps = Array.from({ length: 30 }, (_, i) => ({ t: i / 10, collisions: i === 14 ? [{ a: 0, b: 1, volume: 12 }] : [], gaps: [{ a: 0, b: 1, minGap: 0.5 }] }));
  const r = motionQA(nms, steps, { profile: pla }); t('a collision in the middle of the motion (not at start or end) is FAIL with its time', r.status === 'FAIL' && /1\.40 s/.test(r.detail), r.detail); }
{ const steps = Array.from({ length: 30 }, (_, i) => ({ t: i / 10, collisions: [], gaps: [{ a: 0, b: 1, minGap: i === 20 ? 0.08 : 0.6 }] }));
  const r = motionQA(nms, steps, { profile: pla }); t('rubbing: 0.08 mm at 2.00 s for PLA is FIX', r.status === 'FIX' && /2\.00 s/.test(r.detail)); }
{ const steps = Array.from({ length: 30 }, (_, i) => ({ t: i / 10, collisions: [], gaps: [{ a: 0, b: 1, minGap: 0.6 }] }));
  const r = motionQA(nms, steps, { profile: pla }); const r2 = motionQA(nms, steps, { profile: pla, test: { result: 'free', at: '2026-12-31T08:00:00Z' } }); const r3 = motionQA(nms, steps, { profile: pla, test: { result: 'stuck', at: '2026-12-31T08:00:00Z' } });
  t('clear path: HOLD until moved by hand; "moves freely" record: PASS; "sticks": FIX', r.status === 'HOLD' && r2.status === 'PASS' && r3.status === 'FIX'); }
// ---- hardware ----
t('name says magnet but no hardware listed: FIX', hardwareQA([], 'Magnetic fridge box')?.status === 'FIX');
t('no hardware words and none listed: no item', hardwareQA([], 'Heart keychain tag') === null || hardwareQA([], 'Heart tag') === null);
t('hardware without size: FIX', hardwareQA([{ name: 'Magnet', qty: 4 }], '')?.status === 'FIX');
t('hardware with sizes: HOLD until fitted for real; fit recorded: PASS', hardwareQA([{ name: 'Magnet', size: '6 x 3 mm', qty: 4 }], '').status === 'HOLD' && hardwareQA([{ name: 'Magnet', size: '6 x 3 mm', qty: 4 }], '', { result: 'fits', at: '2026-12-31' }).status === 'PASS');
t('README hardware list says "not included" with sizes and quantities', /not included/.test(hardwareText([{ name: 'Magnet', size: '6 x 3 mm', qty: 4 }])) && /4 × Magnet, 6 x 3 mm/.test(hardwareText([{ name: 'Magnet', size: '6 x 3 mm', qty: 4 }])));
t('motion detail says it is a sampled check, not a guarantee', /sampled check/.test(motionQA(['A', 'B'], [{ t: 0, collisions: [], gaps: [] }], { profile: pla }).detail));
t('hardware size without a unit ("6") is FIX', hardwareQA([{ name: 'Magnet', size: '6', qty: 2 }], '').status === 'FIX');
t('screw without length ("M3") is FIX; "M3 x 10 mm" is fine', hardwareQA([{ name: 'Screw', size: 'M3', qty: 2 }], '').status === 'FIX' && hardwareQA([{ name: 'Screw', size: 'M3 x 10 mm', qty: 2 }], '').status === 'HOLD');
t('608 bearing is accepted as a standard', hardwareQA([{ name: 'Bearing', size: '608', qty: 1 }], '').status === 'HOLD');
t('gear toy with no motion keys: HOLD "not checked", never PASS', unkeyedMotionQA('Fidget gear spinner', false)?.status === 'HOLD' && /not checked/.test(unkeyedMotionQA('gear', false).detail) && unkeyedMotionQA('Heart tag', false) === null);
// NX-BUG-015: an AI model made of two meshes is printed as one solid, so it is not an assembly; and a big contact area
// must not explode the number of sample points (CI timed out on the AI source test).
t('NX-BUG-015: only split or marked products are assemblies; a two-mesh AI model is not', printsAsPieces({ method: 'Split to fit the bed' }) && printsAsPieces({ pieces: true }) && !printsAsPieces({ method: 'AI Studio' }) && !printsAsPieces(null));
function sheet(y, size, n, up) { const pos = [], idx = []; for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) pos.push(size * i / n, y, size * j / n);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const a = i * (n + 1) + j, b = a + 1, c = a + n + 1, d = c + 1; up ? idx.push(a, b, c, b, d, c) : idx.push(a, c, b, b, c, d); } return { pos: Float32Array.from(pos), idx: Uint32Array.from(idx) }; }
{ const A = sheet(10, 200, 120, true), B = sheet(10.3, 200, 120, false); const t0 = Date.now(); const r = gapBetween(A, B);
  t('NX-BUG-015: a 200 x 200 mm contact stays within the sample cap and still measures the 0.3 mm gap', r.samples <= 120100 /* fixed here on purpose, not read from the code under test (rule 3) */ && Math.abs(r.minGap - 0.3) < 0.02, `${r.samples} samples, spacing ${r.spacing.toFixed(2)} mm, ${Date.now() - t0} ms`); }
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
