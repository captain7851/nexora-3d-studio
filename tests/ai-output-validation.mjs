// NEXORA 3D STUDIO v17k.4 — tests for ai/validate-output.js.  node tests/ai-output-validation.mjs
// Feeds good, broken, empty and corrupted "AI outputs" through the checks and expects honest, separate verdicts.
import * as V from '../ai/validate-output.js';
import * as core from '../core.js';
const rows = []; const test = (n, ok, d = '') => { rows.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + n + (d !== '' ? ': ' + d : '')); };

// a closed cube as triangle soup (every corner repeated, as AI GLB/STL files usually are)
const C = [[0, 0, 0], [10, 0, 0], [10, 10, 0], [0, 10, 0], [0, 0, 10], [10, 0, 10], [10, 10, 10], [0, 10, 10]];
const F = [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]];
const soup = (faces, verts = C) => { const P = []; for (const f of faces) for (const i of f) P.push(...verts[i]); return { pos: new Float32Array(P), idx: Uint32Array.from({ length: P.length / 3 }, (_, i) => i) }; };
const cube = soup(F);

let r = V.analyseOutput(cube, { units: 'mm' });
test('closed cube soup: mesh ok, watertight after welding, printable', r.mesh.ok && r.stats.watertight && r.printable.ok && r.stats.shells === 1, JSON.stringify(r.stats));
test('welding is logged as a repair', r.repairs.some(x => /joined \d+ repeated corners/.test(x)), r.repairs.join('; '));
test('physical print is never decided here', r.physical.status === 'NOT_TESTED');

r = V.analyseOutput(soup(F.slice(0, 11)), { units: 'mm' });
test('open box: mesh ok but not watertight, not printable, says why', r.mesh.ok && !r.stats.watertight && !r.printable.ok && r.printable.problems.some(p => /open edges/.test(p)), r.printable.problems.join('; '));

const two = soup([...F, ...F.map(f => f.map(i => i + 8))], [...C, ...C.map(([x, y, z]) => [x + 30, y, z])]);
r = V.analyseOutput(two, { units: 'mm' }); test('two separate pieces are reported as 2 shells', r.stats.shells === 2 && r.printable.problems.some(p => /2 separate shells/.test(p)), r.stats.shells);

const nm = soup([...F, [1, 2, 6]]); r = V.analyseOutput(nm, { units: 'mm' });
test('a third triangle on one edge is reported (non-manifold or duplicate)', !r.printable.ok && (r.stats.nonManifoldEdges > 0 || r.stats.duplicateFaces > 0), JSON.stringify({ nm: r.stats.nonManifoldEdges, dup: r.stats.duplicateFaces }));

const nan = soup(F); nan.pos[5] = NaN; r = V.analyseOutput(nan); test('NaN coordinate: mesh refused with the reason', !r.mesh.ok && /not finite/.test(r.mesh.problems[0]), r.mesh.problems[0]);
const inf = soup(F); inf.pos[0] = Infinity; r = V.analyseOutput(inf); test('Infinity coordinate refused', !r.mesh.ok);
const badI = { pos: cube.pos, idx: Uint32Array.from([0, 1, 999]) }; r = V.analyseOutput(badI); test('triangle index out of range refused', !r.mesh.ok && /outside/.test(r.mesh.problems[0]));
r = V.analyseOutput({ pos: new Float32Array(0), idx: new Uint32Array(0) }); test('empty model refused', !r.mesh.ok && /empty/.test(r.mesh.problems[0]));
r = V.analyseOutput(null); test('missing model refused, no crash', !r.mesh.ok);
r = V.analyseOutput({ pos: new Float32Array(9).fill(1), idx: Uint32Array.from([0, 1, 2]) }); test('model with no size refused', !r.mesh.ok && /no size/.test(r.mesh.problems[0]));
r = V.analyseOutput({ pos: new Float32Array(8), idx: Uint32Array.from([0, 1, 2]) }); test('broken corner list refused', !r.mesh.ok);

const huge = soup(F, C.map(v => v.map(x => x * 1000))); r = V.analyseOutput(huge, { units: 'mm' });
test('10 000 mm model: scale flagged honestly', !r.printable.ok && r.printable.problems.some(p => /scale is probably wrong/.test(p)), r.printable.problems.join('; '));
r = V.analyseOutput(huge); test('file without units: no fake mm size, says NEXORA will scale it', !!r.scaleNote && r.stats.units === 'unknown');

// file readers: STL binary, STL text, OBJ, and corrupted files
const stl = core.toSTL({ pos: V.weld(cube, 1e-6).mesh.pos, idx: V.weld(cube, 1e-6).mesh.idx }, 'c');
const back = V.readModel(stl, 'stl'); r = V.analyseOutput(back, { units: 'mm' }); test('binary STL read back: 12 triangles, watertight', r.stats.triangles === 12 && r.stats.watertight, r.stats.triangles);
const txt = 'solid t\n' + F.map(f => 'facet normal 0 0 0\nouter loop\n' + f.map(i => `vertex ${C[i].join(' ')}`).join('\n') + '\nendloop\nendfacet').join('\n') + '\nendsolid t';
r = V.analyseOutput(V.readModel(new TextEncoder().encode(txt), 'stl'), { units: 'mm' }); test('text STL read', r.stats.triangles === 12 && r.stats.watertight);
const obj = C.map(v => 'v ' + v.join(' ')).join('\n') + '\n' + F.map(f => 'f ' + f.map(i => i + 1).join(' ')).join('\n');
r = V.analyseOutput(V.readModel(new TextEncoder().encode(obj), 'obj')); test('OBJ read (shared corners)', r.stats.triangles === 12 && r.stats.watertight);
const quadObj = 'v 0 0 0\nv 1 0 0\nv 1 1 0\nv 0 1 0\nf 1 2 3 4\n'; r = V.analyseOutput(V.readModel(new TextEncoder().encode(quadObj), 'obj')); test('OBJ quads split into triangles', r.stats.triangles === 2);
let threw = 0; for (const [b, f] of [[stl.slice(0, stl.length - 7), 'stl'], [new Uint8Array(3), 'stl'], [new TextEncoder().encode('hello'), 'obj'], [stl, 'xyz']]) { try { V.readModel(b, f); } catch { threw++; } }
test('corrupted or unknown files are refused with an error, never a fake model', threw === 4, threw + ' of 4');
test('summary keeps the results apart and never claims a physical print', /Mesh check passed/.test(V.summary(V.analyseOutput(cube, { units: 'mm' }))) && /Not physically printed/.test(V.summary(V.analyseOutput(cube, { units: 'mm' }))));
test('summary of a refused model says why', /cannot use/.test(V.summary(V.analyseOutput(nan))));
// the welded mesh goes through NEXORA's own export path and reads back
const wm = V.analyseOutput(cube, { units: 'mm' }).welded; const s2 = core.toSTL(wm, 'ai'); const rb = core.readSTL(s2); const z = core.readZip(core.to3MF(wm, 'ai'));
test('validated AI mesh exports to STL and 3MF and reads back', rb.tris === 12 && !!z['3D/3dmodel.model']);
console.log(`${rows.filter(Boolean).length}/${rows.length} passed`); process.exit(rows.every(Boolean) ? 0 : 1);
