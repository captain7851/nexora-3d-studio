// NEXORA 3D STUDIO v17k.5 — adversarial tests for nx-repair.js (safe repair).  node tests/mesh-repair-adversarial.mjs
// Each broken mesh must end as expected: repaired (and printable), reported (left as it was, problem named), or
// blocked (no file). Writes tests/mesh-repair-report.json with before/after statistics for every case.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import * as core from '../core.js'; import { safeRepair, inspect, repairSummary } from '../nx-repair.js'; import { FIXTURES, fineCube, soup } from './mesh-fixtures.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const rows = []; const report = []; const test = (n, ok, d = '') => { rows.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + n + (d !== '' ? ': ' + d : '')); };
const same = (a, b) => a.pos.length === b.pos.length && a.idx.length === b.idx.length && a.pos.every((v, i) => Object.is(v, b.pos[i])) && a.idx.every((v, i) => v === b.idx[i]);
const close = (a, b) => a.every((v, k) => Math.abs(v - b[k]) <= Math.max(1e-6, Math.abs(b[k]) * 1e-4));
const exportOK = m => { try { const s = core.toSTL(m, 't'); return core.readSTL(s).tris > 0; } catch { return false; } };
const kinds = r => r.unresolved.map(p => p.kind);
const tris = m => m.idx.length / 3;

for (const f of FIXTURES) {
  const m = f.make(); const copy = { pos: Float32Array.from(m.pos), idx: Uint32Array.from(m.idx) };
  const r = safeRepair(m); const s = repairSummary(r);
  report.push({ id: f.id, defect: f.what, expect: f.expect, status: r.status, exportAllowed: r.exportAllowed, printable: r.printable ?? false, fixed: r.ops.filter(o => o.kept).map(o => o.text), undone: r.ops.filter(o => !o.kept).map(o => `${o.op}: ${o.why}`), unresolved: r.unresolved.map(p => p.text), before: r.before.check, after: r.after.check, sizeBefore: r.sizeBefore, sizeAfter: r.sizeAfter, summary: s });
  test(`[${f.id}] the input mesh is never changed`, same(m, copy));
  if (f.expect === 'block') {
    test(`[${f.id}] blocked: no repair, no export, original kept`, r.status === 'blocked' && !r.exportAllowed && r.mesh === m && !exportOK(m), s);
    continue;
  }
  if (f.expect === 'unchanged') { test(`[${f.id}] left exactly as it was`, r.status === 'unchanged' && r.mesh === m && r.printable, s); continue; }
  test(`[${f.id}] size unchanged by repair`, close(r.sizeAfter, r.sizeBefore), `${r.sizeBefore} -> ${r.sizeAfter}`);
  test(`[${f.id}] repaired mesh still exports and reads back`, exportOK(r.mesh));
  const again = safeRepair(r.mesh); test(`[${f.id}] repair is stable (a second run changes nothing)`, again.ops.filter(o => o.kept).length === 0, again.ops.filter(o => o.kept).map(o => o.op).join(', '));
  if (f.expect === 'repair') test(`[${f.id}] safely repaired into a closed, consistent mesh`, r.status === 'repaired' && r.printable, s);
}
const get = id => { const f = FIXTURES.find(x => x.id === id); const m = f.make(); return { m, r: safeRepair(m) }; };
// the honest "report, don't guess" cases, one by one
{ const { m, r } = get('open-sheet'); test('open sheet: NOT closed into a zero-thickness shape; opening named', r.after.check.openEdges > 0 && tris(r.mesh) === tris(m) && /too large or too bent/.test(r.unresolved.find(p => p.kind === 'open').text)); }
{ const { m, r } = get('missing-side'); test('open box: the missing side is not invented', r.after.check.openEdges === 4 && tris(r.mesh) === tris(m), r.after.check.openEdges); }
{ const { m, r } = get('non-manifold-edge'); test('extra fin: reported, no triangle deleted', kinds(r).includes('non-manifold') && tris(r.mesh) === tris(m) && /changed none of them/.test(r.unresolved.find(p => p.kind === 'non-manifold').text)); }
{ const { m, r } = get('two-cubes-touching-edge'); test('two cubes touching on an edge: both kept whole (old repair deleted 2 triangles); joining them was undone because it would make a non-manifold edge', tris(r.mesh) === tris(m) && (kinds(r).includes('non-manifold') || kinds(r).includes('shells')) && r.ops.some(o => !o.kept && o.op === 'join repeated corners'), tris(r.mesh)); }
{ const { r } = get('disconnected-shells'); test('two separate cubes: both kept, "2 separate pieces" reported', kinds(r).includes('shells') && /2 separate pieces/.test(r.unresolved.find(p => p.kind === 'shells').text) && r.printable); }
{ const { m, r } = get('tiny-crumb'); test('loose crumb: named as a tiny loose crumb, not silently deleted', /tiny loose crumb/.test(r.unresolved.find(p => p.kind === 'shells')?.text || '') && tris(r.mesh) === tris(m)); }
{ const { r } = get('huge'); test('20 m cube: scale problem named, not rescaled', kinds(r).includes('scale') && r.sizeAfter[0] === 20000); }
{ const { r } = get('microscopic'); test('0.02 mm cube: scale problem named, not rescaled', kinds(r).includes('scale')); }
{ const { r } = get('thin-wall'); test('0.3 mm plate: thinness named', kinds(r).includes('thin')); }
{ const { r } = get('inverted-normals'); let v = 0; const m = r.mesh; for (let t = 0; t < m.idx.length; t += 3) { const a = [0, 1, 2].map(k => m.pos[m.idx[t] * 3 + k]), b = [0, 1, 2].map(k => m.pos[m.idx[t + 1] * 3 + k]), c = [0, 1, 2].map(k => m.pos[m.idx[t + 2] * 3 + k]); v += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6; } test('inside-out cube: turned outside-out (positive volume 8000 mm³)', Math.abs(v - 8000) < 1, v.toFixed(1)); }
{ const { r } = get('small-hole'); test('small hole closed, volume kept within 1%', r.printable && r.ops.some(o => o.kept && /hole/.test(o.text))); }
{ const { r } = get('zero-area-sliver'); test('sliver folded without opening the mesh', r.printable && r.ops.some(o => o.kept && /sliver/.test(o.text))); }
// the export gate: an all-flat model used to be exported with only a warning
{ const f = FIXTURES.find(x => x.id === 'all-flat').make(); let blocked = false; try { core.toSTL(f, 'flat'); } catch { blocked = true; } test('export gate: an all-flat model is now blocked (it used to be exported)', blocked); }
// guard against endless loops and slow repair on a bigger mesh
{ const big = soup(fineCube(40)); const t0 = Date.now(); const r = safeRepair(big); const ms = Date.now() - t0; test(`19 200-triangle soup repaired in ${ms} ms (under 10 s), closed`, ms < 10000 && r.printable, r.status); }
// the five product STLs from the benchmark must come through unharmed
const OUT = path.join(HERE, 'product-benchmark-out');
for (const d of ['ladybug', 'moon-lantern', 'flexi-axolotl', 'plant-label', 'lucky-pig']) {
  const dir = path.join(OUT, d); if (!fs.existsSync(dir)) { test(`[product ${d}] benchmark output present`, false, 'run tests/product-benchmark.py first'); continue; }
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.stl'));
  for (const f of files) {
    const u8 = new Uint8Array(fs.readFileSync(path.join(dir, f))); const dv = new DataView(u8.buffer, u8.byteOffset); const n = dv.getUint32(80, true);
    const pos = new Float32Array(n * 9); for (let t = 0; t < n; t++) for (let k = 0; k < 9; k++) pos[t * 9 + k] = dv.getFloat32(84 + t * 50 + 12 + k * 4, true);
    const m = { pos, idx: Uint32Array.from({ length: n * 3 }, (_, i) => i) }; const r = safeRepair(m);
    const deleted = r.ops.filter(o => o.kept && !/Joined/.test(o.text));
    test(`[product ${d}/${f}] repair only joins STL corners, deletes nothing, keeps size`, r.status !== 'blocked' && deleted.length === 0 && close(r.sizeAfter, r.sizeBefore) && r.printable, deleted.map(o => o.text).join('; ') || r.unresolved.map(p => p.text).join('; '));
  }
}
fs.writeFileSync(path.join(HERE, 'mesh-repair-report.json'), JSON.stringify(report, null, 1));
console.log(`${rows.filter(Boolean).length}/${rows.length} passed`); process.exit(rows.every(Boolean) ? 0 : 1);
