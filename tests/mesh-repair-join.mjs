// NEXORA repair stage R: closed parts pushed into each other are joined into one solid (with the 3D engine), and
// nothing else is ever joined.  node tests/mesh-repair-join.mjs
import path from 'node:path'; import fs from 'node:fs'; import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url)); const ROOT = path.resolve(HERE, '..'); const imp = f => import(path.join(ROOT, f));
const core = await imp('core.js'); const { safeRepair, repairSummary } = await imp('nx-repair.js'); const { detectSelfIntersections } = await imp('nx-intersect.js');
const { default: Module } = await imp('manifold.js'); const { default: b64 } = await imp('manifold-wasm.js');
const w = await Module({ wasmBinary: Uint8Array.from(atob(b64), c => c.charCodeAt(0)).buffer }); w.setup(); const M = w.Manifold;
let pass = 0, fail = 0; const rows = [];
const t = (n, ok, d = '') => { (ok ? pass++ : fail++); rows.push({ name: n, ok: !!ok, detail: String(d) }); console.log((ok ? 'PASS ' : 'FAIL ') + n + (d !== '' ? ': ' + d : '')); };
// the app's joiner: each piece becomes a Manifold solid, then they are added together
const union = parts => { const sols = parts.map(p => { const me = new w.Mesh({ numProp: 3, vertProperties: p.pos, triVerts: p.idx }); me.merge(); return new M(me); }); let u = sols[0]; for (let i = 1; i < sols.length; i++) u = u.add(sols[i]); return core.meshArrays(u); };
// several solids in ONE mesh, NOT joined (like an AI or kit-bashed file)
const concat = (...ms) => { const pos = [], idx = []; for (const m of ms) { const a = core.meshArrays(m); const o = pos.length / 3; pos.push(...a.pos); for (const i of a.idx) idx.push(i + o); } return { pos: Float32Array.from(pos), idx: Uint32Array.from(idx) }; };
const vol = m => { let v = 0; for (let i = 0; i < m.idx.length; i += 3) { const p = k => [m.pos[m.idx[i + k] * 3], m.pos[m.idx[i + k] * 3 + 1], m.pos[m.idx[i + k] * 3 + 2]]; const [a, b, c] = [p(0), p(1), p(2)]; v += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6; } return Math.abs(v); };
const cube = (s, x = 0, y = 0, z = 0) => M.cube([s, s, s], true).translate([x, y, z]);
const kept = r => r.ops.filter(o => o.kept && o.op === 'join overlapping closed parts');
const refused = r => r.ops.filter(o => !o.kept && o.op === 'join overlapping closed parts');

// 1. two 10 mm cubes overlapping by half: the printed solid is 1500 mm³
{ const m = concat(cube(10), cube(10, 5)); const r = safeRepair(m, { union });
  t('overlapping cubes: joined into one solid', kept(r).length === 1 && r.status === 'repaired' && r.printable, repairSummary(r));
  t('overlapping cubes: volume is the union (1500 mm³), overlap counted once', Math.abs(vol(r.mesh) - 1500) < 1, vol(r.mesh).toFixed(2));
  t('overlapping cubes: no crossings left', detectSelfIntersections(r.mesh).status === 'NONE');
  t('overlapping cubes: size unchanged (15 × 10 × 10)', r.sizeAfter.map(v => +v.toFixed(3)).join() === '15,10,10', r.sizeAfter);
  t('overlapping cubes: input mesh untouched', vol(m) > 1999);
  const again = safeRepair(r.mesh, { union }); t('overlapping cubes: a second repair changes nothing', again.ops.filter(o => o.kept).length === 0); }
// 2. a character-like body: sphere body, sphere head and two arm cylinders all pushed into each other
{ const m = concat(M.sphere(10, 48), M.sphere(6, 40).translate([0, 0, 13]), M.cylinder(14, 2.5, 2.5, 24, true).rotate([0, 90, 0]).translate([10, 0, 2]), M.cylinder(14, 2.5, 2.5, 24, true).rotate([0, 90, 0]).translate([-10, 0, 2]));
  const si = detectSelfIntersections(m); const r = safeRepair(m, { union });
  t('character (body, head, two arms): crossings found before', si.status === 'FOUND' && si.betweenShells > 0, si.count);
  t('character: joined into one closed solid with no crossings', kept(r).length === 1 && r.printable && detectSelfIntersections(r.mesh).status === 'NONE', repairSummary(r).slice(0, 160));
  const exp = core.meshArrays(M.sphere(10, 48).add(M.sphere(6, 40).translate([0, 0, 13])).add(M.cylinder(14, 2.5, 2.5, 24, true).rotate([0, 90, 0]).translate([10, 0, 2])).add(M.cylinder(14, 2.5, 2.5, 24, true).rotate([0, 90, 0]).translate([-10, 0, 2])));
  t('character: volume equals the engine\'s own union', Math.abs(vol(r.mesh) - vol(exp)) < vol(exp) * 0.001, `${vol(r.mesh).toFixed(1)} vs ${vol(exp).toFixed(1)}`); }
// 3. not joined: a piece is open (has a hole), so the "solid" is not known
{ const a = core.meshArrays(cube(10)); const keepT = []; for (let i = 0; i < a.idx.length; i += 3) { const top = [0, 1, 2].every(k => a.pos[a.idx[i + k] * 3 + 2] > 4.99); if (!top) keepT.push(a.idx[i], a.idx[i + 1], a.idx[i + 2]); }
  const open = { pos: a.pos, idx: Uint32Array.from(keepT) }; const b = core.meshArrays(cube(10, 5)); // the whole top face is missing: an open box
  const pos = Float32Array.from([...open.pos, ...b.pos]); const idx = Uint32Array.from([...open.idx, ...[...b.idx].map(i => i + open.pos.length / 3)]);
  const r = safeRepair({ pos, idx }, { union });
  t('overlap with an open box (whole top missing): NOT joined, still reported', kept(r).length === 0 && r.unresolved.some(p => p.kind === 'open'), repairSummary(r).slice(0, 160)); }
// 4. not joined: cubes only touching face to face (no crossing) stay two pieces
{ const r = safeRepair(concat(cube(10), cube(10, 10)), { union });
  t('cubes touching face to face: nothing joined', kept(r).length === 0 && refused(r).length === 0, r.status); }
// 5. not joined: one piece folded through itself (crossing inside ONE piece)
{ const a = core.meshArrays(cube(10)); const pos = Float32Array.from(a.pos); for (let i = 0; i < pos.length; i += 3) if (pos[i] > 4 && pos[i + 1] > 4) pos[i] -= 14;
  const r = safeRepair({ pos, idx: a.idx }, { union }); const si = r.intersections;
  t('a piece folded through itself: NOT joined (no single right answer)', kept(r).length === 0, si?.status + ' sameShell=' + si?.sameShell); }
// 6. the engine fails: nothing changed, reason given
{ const m = concat(cube(10), cube(10, 5)); const r = safeRepair(m, { union: () => { throw new Error('test engine failure'); } });
  t('engine failure: nothing changed, reason recorded, crossing still reported', kept(r).length === 0 && refused(r)[0]?.why.includes('test engine failure') && r.unresolved.some(p => p.kind === 'self-intersection')); }
// 7. a wrong result is refused (grew the model)
{ const m = concat(cube(10), cube(10, 5)); const r = safeRepair(m, { union: () => core.meshArrays(cube(30)) });
  t('a joined shape that grows the model is refused', kept(r).length === 0 && /size/.test(refused(r)[0]?.why || ''), refused(r)[0]?.why); }
// 8. a wrong result is refused (lost volume)
{ const m = concat(cube(10), cube(10, 5)); const r = safeRepair(m, { union: parts => core.meshArrays(cube(8, 2.5)) });
  t('a joined shape with too little volume is refused', kept(r).length === 0 && /volume/.test(refused(r)[0]?.why || ''), refused(r)[0]?.why); }
// 9. without the engine: the old behaviour (reported only)
{ const r = safeRepair(concat(cube(10), cube(10, 5))); t('without the engine: crossing reported, nothing joined', kept(r).length === 0 && r.unresolved.some(p => p.kind === 'self-intersection')); }
// 10. speed on a bigger model (two 20k-triangle spheres)
{ const m = concat(M.sphere(10, 100), M.sphere(10, 100).translate([8, 0, 0])); const t0 = Date.now(); const r = safeRepair(m, { union, intersectionTimeMs: 4000 }); const ms = Date.now() - t0;
  t(`two ${m.idx.length / 6 | 0}-triangle spheres joined`, kept(r).length === 1 && r.printable, `${ms} ms`); t('joined in under 10 s', ms < 10000, ms + ' ms'); }

fs.writeFileSync(path.join(HERE, 'mesh-repair-join-report.json'), JSON.stringify({ when: new Date().toISOString(), pass, fail, rows }, null, 1));
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
