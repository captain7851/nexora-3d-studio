// NEXORA 3D STUDIO v17k.5 — tests for nx-intersect.js.  node tests/mesh-self-intersection.mjs
// Real intersections must be FOUND; touching, adjacent and hollow-but-valid shapes must NOT be flagged (false positives);
// a check that runs out of budget must say INCONCLUSIVE, never NONE. Writes tests/mesh-self-intersection-report.json.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { detectSelfIntersections as D, intersectionText } from '../nx-intersect.js'; import { fineCube, soup } from './mesh-fixtures.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const rows = []; const rep = []; const test = (n, ok, d = '') => { rows.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + n + (d !== '' ? ': ' + d : '')); };
const C = [[0, 0, 0], [20, 0, 0], [20, 20, 0], [0, 20, 0], [0, 0, 20], [20, 0, 20], [20, 20, 20], [0, 20, 20]];
const F = [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]];
const mk = (v, f) => ({ pos: Float32Array.from(v.flat()), idx: Uint32Array.from(f.flat()) });
const cubeAt = (d = [0, 0, 0], s = 1, flip = false) => ({ v: C.map(p => p.map((x, k) => x * s + d[k])), f: flip ? F.map(([a, b, c]) => [a, c, b]) : F });
const join = (...parts) => { const v = [], f = []; for (const p of parts) { const o = v.length; v.push(...p.v); f.push(...p.f.map(t => t.map(i => i + o))); } return mk(v, f); };
const CASES = [
  ['two triangles crossing (X)', mk([[0, 0, 0], [10, 0, 0], [5, 10, 0], [5, 5, -5], [5, 5, 5], [5, -5, 0]], [[0, 1, 2], [3, 4, 5]]), 'FOUND'],
  ['one closed surface folded through itself (a corner pushed through the opposite side)', (() => { const v = C.map(p => p.slice()); v[6] = [-6, -6, -6]; return mk(v, F); })(), 'FOUND'],
  ['two cubes overlapping by 10 mm', join(cubeAt(), cubeAt([10, 10, 10])), 'FOUND'],
  ['two cubes touching only at a corner', join(cubeAt(), cubeAt([20, 20, 20])), 'NONE'],
  ['two cubes touching only along an edge', join(cubeAt(), cubeAt([20, 20, 0])), 'NONE'],
  ['two cubes pressed face to face (stacked)', join(cubeAt(), cubeAt([0, 0, 20])), 'NONE'],
  ['two separate cubes', join(cubeAt(), cubeAt([40, 0, 0])), 'NONE'],
  ['adjacent triangles in one plane (a square of 2 triangles)', mk([[0, 0, 0], [10, 0, 0], [10, 10, 0], [0, 10, 0]], [[0, 1, 2], [0, 2, 3]]), 'NONE'],
  ['a closed cube', join(cubeAt()), 'NONE'],
  ['a hollow cube (inner cube turned inward, wall 5 mm)', join(cubeAt(), cubeAt([5, 5, 5], 0.5, true)), 'NONE'],
  ['a finer closed cube (768 triangles)', fineCube(8), 'NONE'],
  ['the same finer cube as STL soup (no shared corners)', soup(fineCube(8)), 'NONE'],
  ['a small cube fully inside a big one (both facing out: overlapping solids, no surface crossing)', join(cubeAt(), cubeAt([5, 5, 5], 0.5)), 'NONE'],
  ['two cubes overlapping by only 0.05 mm (still a real crossing)', join(cubeAt(), cubeAt([19.95, 5, 5], 0.5)), 'FOUND'],
  ['a corner 0.002 mm through a face (float rounding: counted as touching)', mk([...C, [10, 10, -0.002], [5, 5, -8], [15, 5, -8]], [...F, [8, 9, 10]]), 'NONE'],
  ['a corner 0.1 mm through a face (real)', mk([...C, [10, 10, 0.1], [5, 5, -8], [15, 5, -8]], [...F, [8, 9, 10]]), 'FOUND'],
  ['a T-junction: a triangle whose edge lies on a face, touching only', mk([...C, [5, 5, 0], [15, 5, 0], [10, 5, -8]], [...F, [8, 9, 10]]), 'NONE'],
  ['a thin fin poking through a face', mk([...C, [10, 10, -5], [12, 10, 15], [8, 10, 15]], [...F, [8, 9, 10]]), 'FOUND'],
];
for (const [name, m, want] of CASES) {
  const copy = Float32Array.from(m.pos); const r = D(m); const ok = r.status === want;
  rep.push({ case: name, expected: want, got: r.status, count: r.count ?? 0, sameShell: r.sameShell ?? 0, betweenShells: r.betweenShells ?? 0, tested: r.tested, ms: r.ms, text: intersectionText(r) });
  test(`${name}: ${want}`, ok, `${r.status}${r.count ? ' ' + r.count + ' pairs' : ''}`);
  test(`${name}: mesh not changed`, m.pos.every((v, i) => Object.is(v, copy[i])));
}
{ const r = D(join(cubeAt(), cubeAt([10, 10, 10]))); test('overlap between two pieces is labelled "between separate pieces"', r.betweenShells > 0 && r.sameShell === 0 && /between separate pieces/.test(intersectionText(r))); }
{ const v = C.map(p => p.slice()); v[6] = [-6, -6, -6]; const r = D(mk(v, F)); test('fold within one surface is labelled "within one piece"', r.sameShell > 0 && /within one piece/.test(intersectionText(r))); }
for (const [name, m] of [['NaN corner', (() => { const m = join(cubeAt()); m.pos[3] = NaN; return m; })()], ['bad index', mk(C, [[0, 1, 99]])], ['empty', mk([], [])]])
  { const r = D(m); test(`${name}: NOT_CHECKED, never a pass`, r.status === 'NOT_CHECKED', r.status); }
// performance and the budget
{ const big = soup(fineCube(60)); const r = D(big, { timeMs: 20000 }); test(`43 200-triangle soup fully checked in ${r.ms} ms: NONE`, r.status === 'NONE' && r.ms < 20000, r.status); rep.push({ case: '43 200-triangle soup', got: r.status, tested: r.tested, ms: r.ms }); }
{ const big = soup(fineCube(60)); const r = D(big, { timeMs: 1 }); test('same mesh with a 1 ms budget: INCONCLUSIVE, not NONE', r.status === 'INCONCLUSIVE' && /not a pass/.test(intersectionText(r)), r.status); }
{ const r = D(join(cubeAt(), cubeAt([10, 10, 10])), { maxPairs: 3 }); test('pair limit reached: INCONCLUSIVE or FOUND (never NONE)', r.status !== 'NONE', r.status); }
// the five products' exported colour STLs (made by the Manifold engine): expected clean
const OUT = path.join(HERE, 'product-benchmark-out');
for (const d of ['ladybug', 'moon-lantern', 'flexi-axolotl', 'plant-label', 'lucky-pig']) {
  const dir = path.join(OUT, d); if (!fs.existsSync(dir)) continue;
  for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.stl'))) {
    const u8 = new Uint8Array(fs.readFileSync(path.join(dir, f))); const dv = new DataView(u8.buffer, u8.byteOffset); const n = dv.getUint32(80, true);
    const pos = new Float32Array(n * 9); for (let t = 0; t < n; t++) for (let k = 0; k < 9; k++) pos[t * 9 + k] = dv.getFloat32(84 + t * 50 + 12 + k * 4, true);
    const r = D({ pos, idx: Uint32Array.from({ length: n * 3 }, (_, i) => i) }, { timeMs: 20000 });
    rep.push({ case: `product ${d}/${f}`, triangles: n, got: r.status, count: r.count ?? 0, tested: r.tested, ms: r.ms });
    test(`[product ${d}/${f}] ${n} triangles: not FOUND (${r.ms} ms)`, r.status !== 'FOUND' && r.status !== 'NOT_CHECKED', `${r.status}${r.count ? ' ' + r.count : ''}`);
  }
}
fs.writeFileSync(path.join(HERE, 'mesh-self-intersection-report.json'), JSON.stringify(rep, null, 1));
console.log(`${rows.filter(Boolean).length}/${rows.length} passed`); process.exit(rows.every(Boolean) ? 0 : 1);
