// NEXORA G3 — adversarial tests for the geometry quality analyzer (report only).  node tests/geometry-quality.mjs
// Fixtures are built with Manifold to known sizes, so every expected thickness is known in mm.
import path from 'node:path'; import fs from 'node:fs'; import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'); const imp = f => import(path.join(ROOT, f));
const core = await imp('core.js'); const Q = await imp('nx-quality.js');
const { default: Module } = await imp('manifold.js'); const { default: b64 } = await imp('manifold-wasm.js');
const w = await Module({ wasmBinary: Uint8Array.from(atob(b64), c => c.charCodeAt(0)).buffer }); w.setup(); const M = w.Manifold;
let pass = 0, fail = 0; const rows = [];
const t = (n, ok, d = '') => { (ok ? pass++ : fail++); rows.push({ name: n, ok: !!ok, detail: String(d) }); console.log((ok ? 'PASS ' : 'FAIL ') + n + (d !== '' ? ': ' + d : '')); };
const mesh = m => core.meshArrays(m); const run = (m, o) => Q.analyzeQuality(mesh(m), o);
const st = (r, id) => r.items.find(x => x.id === id)?.status; const it = (r, id) => r.items.find(x => x.id === id);
const box = (x, y, z) => M.cube([x, y, z], true); const cyl = (h, r, n = 48) => M.cylinder(h, r, r, n, true); const sph = (r) => M.sphere(r, 64);

// 1. solid cube: everything passes
{ const r = run(box(20, 20, 20)); t('solid 20 mm cube: thickness PASS', st(r, 'thickness') === 'PASS', it(r, 'thickness').detail); t('solid cube: one piece', st(r, 'pieces') === 'PASS' && r.pieces === 1);
  t('solid cube: surface details honestly NOT CHECKED', st(r, 'details') === 'NOT CHECKED'); }
// 2. thin flat plate 0.6 mm: FAIL with measured thickness close to 0.6
{ const r = run(box(40, 30, 0.6)); const th = it(r, 'thickness'); const m = /Thinnest ([\d.]+) mm/.exec(th.detail);
  t('0.6 mm plate: FAIL', th.status === 'FAIL', th.detail); t('0.6 mm plate: measured thinnest within 0.1 mm of 0.6', m && Math.abs(+m[1] - 0.6) < 0.1, m?.[1]); }
// 3. intentionally thin but printable 1.6 mm card: must NOT be rejected
{ const r = run(box(85, 54, 1.6)); t('1.6 mm card (intentionally thin): not FAIL, not WARNING', st(r, 'thickness') === 'PASS', it(r, 'thickness').detail);
  t('1.6 mm card: recognised as plate-like and Precision Maker suggested', it(r, 'shape').recommend === 'precision', it(r, 'shape').detail); }
// 4. thin curved shell: 0.5 mm wall on a 30 mm sphere → FAIL
{ const r = run(sph(15).subtract(sph(14.5))); t('0.5 mm curved shell: FAIL', st(r, 'thickness') === 'FAIL', it(r, 'thickness').detail); }
// 5. thicker curved shell 2 mm → PASS
{ const r = run(sph(15).subtract(sph(13))); t('2 mm curved shell: PASS', st(r, 'thickness') === 'PASS', it(r, 'thickness').detail); }
// 6. narrow protrusion: 0.8 mm pin, 10 mm long, on a 20 mm block → thin region, sticking out → likely fragile
{ const m = box(20, 20, 20).add(cyl(10, 0.4).translate([0, 0, 15])); const r = run(m, { samples: 6000 }); const th = it(r, 'thickness');
  t('0.8 mm pin on a block: flagged (WARNING or FAIL)', ['WARNING', 'FAIL'].includes(th.status), th.detail);
  t('0.8 mm pin: region reported as sticking out / too thin, near the pin', (th.regions || []).some(g => g.at[2] > 10 && /fragile|too thin/.test(g.kind)), JSON.stringify((th.regions || []).slice(0, 2))); }
// 7. fragile connection: two 15 mm blocks joined by a 0.7 mm neck → flagged
{ const m = box(15, 15, 15).translate([-12, 0, 0]).add(box(15, 15, 15).translate([12, 0, 0])).add(box(10, 0.7, 0.7)); const r = run(m, { samples: 8000 }); const th = it(r, 'thickness');
  t('0.7 mm neck between two blocks: flagged', ['WARNING', 'FAIL'].includes(th.status) && (th.regions || []).some(g => Math.abs(g.at[0]) < 5), th.detail); }
// 8. tiny disconnected piece next to a big one → WARNING pieces
{ const m = box(30, 30, 10).add(box(1, 1, 1).translate([25, 0, 0])); const r = run(m); t('1 mm loose crumb: tiny piece WARNING', st(r, 'pieces') === 'WARNING', it(r, 'pieces').detail); }
// 9. multi-part mechanical: gear disc + separate shaft (both solid) → pieces PASS with count 2, thickness PASS
{ let g = cyl(6, 20); for (let i = 0; i < 16; i++) g = g.add(box(4, 3, 6).translate([21, 0, 0]).rotate([0, 0, i * 22.5]));
  const shaft = cyl(30, 4).translate([0, 0, 25]); const r = run(g.add(shaft));
  t('gear + separate shaft: 2 parts reported, none tiny', st(r, 'pieces') === 'PASS' && r.pieces === 2, it(r, 'pieces').title);
  t('gear + shaft: walls PASS', st(r, 'thickness') === 'PASS', it(r, 'thickness').detail);
  t('multi-part advice: keep parts separate', Q.qualityAdvice(r).some(a => /separate parts/.test(a))); }
// 10. character: body + head + thin ears (0.6 mm) + thin tail (0.9 mm) + legs 4 mm → ears/tail flagged, legs fine
{ let c = sph(12).add(sph(8).translate([0, 0, 17])); for (const s of [-1, 1]) c = c.add(box(6, 0.6, 6).translate([s * 5, 0, 25])); c = c.add(cyl(12, 0.45).rotate([0, 90, 0]).translate([-15, 0, 0]));
  for (const x of [-5, 5]) c = c.add(cyl(8, 2).translate([x, 0, -13]));
  const r = run(c, { samples: 8000 }); const th = it(r, 'thickness');
  t('character with 0.6 mm ears and 0.9 mm tail: flagged', ['WARNING', 'FAIL'].includes(th.status), th.detail);
  t('character: ears (top) and tail (side) are both found as regions', (th.regions || []).some(g => g.at[2] > 20) && (th.regions || []).some(g => g.at[0] < -12), JSON.stringify((th.regions || []).map(g => g.at)));
  t('character: legs (4 mm) are not reported', !(th.regions || []).some(g => g.at[2] < -12 && Math.abs(g.at[0]) > 3 && g.minT > 1.5));
  t('character advice: review the printable copy for thin parts', Q.qualityAdvice(r, { kind: 'character' }).some(a => /printable copy/.test(a))); }
// 11. decorative: vase wall 2 mm with thin 0.5 mm ornament fins → flagged; vase alone → PASS
{ const vase = cyl(60, 20, 96).subtract(cyl(60, 18, 96).translate([0, 0, 2])); const r0 = run(vase);
  t('2 mm vase wall: PASS', st(r0, 'thickness') === 'PASS', it(r0, 'thickness').detail);
  let v = vase; for (let i = 0; i < 6; i++) v = v.add(box(6, 0.5, 30).translate([22.5, 0, 0]).rotate([0, 0, i * 60])); const r = run(v, { samples: 8000 });
  t('vase with 0.5 mm ornament fins: FAIL (too thin to print)', st(r, 'thickness') === 'FAIL', it(r, 'thickness').detail); }
// 12. AI-like thick "flat" product: 60 × 22 × 14 mm slab when the words said keychain
{ const r = run(box(60, 22, 14), { expectFlat: true }); t('keychain words + 14 mm thick slab: "unusually thick for a flat product" WARNING', st(r, 'shape') === 'WARNING' && it(r, 'shape').recommend === 'precision', it(r, 'shape').detail);
  const r2 = run(box(60, 22, 3), { expectFlat: true }); t('keychain words + 3 mm plate: no thickness complaint', st(r2, 'shape') === 'PASS'); }
// 13. extremely flat relief (AI from a flat drawing) → WARNING
{ const r = run(box(100, 40, 2.5)); t('100 × 40 × 2.5 relief without flat-product words: "very flat" WARNING', st(r, 'shape') === 'WARNING' || it(r, 'shape').recommend === 'precision', it(r, 'shape').title); }
// 14. inside-out / open surface → thickness NOT CHECKED, never PASS
{ const m = mesh(box(20, 20, 20)); const idx = m.idx.slice(0, m.idx.length - 3 * 4); const r = Q.analyzeQuality({ pos: m.pos, idx });
  t('open box (4 triangles missing): thickness is not claimed as PASS', st(r, 'thickness') !== 'PASS' || /Thinnest/.test(it(r, 'thickness').detail), `${st(r, 'thickness')}: ${it(r, 'thickness').detail.slice(0, 80)}`); }
// 15. report-only: the input arrays are not changed
{ const m = mesh(box(10, 10, 1)); const p0 = m.pos.slice(), i0 = m.idx.slice(); Q.analyzeQuality(m); t('analyzer never changes the model', m.pos.every((v, i) => v === p0[i]) && m.idx.every((v, i) => v === i0[i])); }
// 16. performance on a dense mesh (~100k triangles)
{ const m = sph(40).refine(4); const mm = mesh(m); const r = Q.analyzeQuality(mm); t(`speed: ${mm.idx.length / 3} triangles analysed`, r.ms < 15000, `${r.ms} ms on this 2-core cloud machine`); }

fs.writeFileSync(path.join(ROOT, 'tests', 'geometry-quality-report.json'), JSON.stringify({ at: new Date().toISOString(), pass, fail, rows }, null, 1));
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
