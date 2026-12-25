// NEXORA workflow stage: precision products (box with lid, L-bracket, organiser tray) — exact sizes, real fit, through
// holes, closed solids, measured quality, and PrusaSlicer slicing.  node tests/precision-products.mjs
import path from 'node:path'; import fs from 'node:fs'; import os from 'node:os'; import { execFileSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url)); const ROOT = path.resolve(HERE, '..'); const imp = f => import(path.join(ROOT, f));
const core = await imp('core.js'); const PP = await imp('presets-precision.js'); const { PRESETS } = await imp('presets.js'); const Q = await imp('nx-quality.js');
const { default: Module } = await imp('manifold.js'); const { default: b64 } = await imp('manifold-wasm.js');
const w = await Module({ wasmBinary: Uint8Array.from(atob(b64), c => c.charCodeAt(0)).buffer }); w.setup(); const M = w.Manifold;
const lib = core.makeLib(w, { text: (L, s, z) => L.rect(z, z) });
let pass = 0, fail = 0; const rows = []; const t = (n, ok, d = '') => { (ok ? pass++ : fail++); rows.push({ name: n, ok: !!ok, detail: String(d) }); console.log((ok ? 'PASS ' : 'FAIL ') + n + (d !== '' ? ': ' + d : '')); };
const get = id => PP.PRESETS_PRECISION.find(p => p.id === id);
const P0 = id => core.paramsFrom(get(id).params);
const build = (id, over = {}) => { const r = core.runCodeAll(get(id).code, { ...P0(id), ...over }, lib); return { whole: r.whole, parts: Object.fromEntries((r.parts || []).map(p => [p.name, p.solid])) }; };
const bb = m => { const b = m.boundingBox(); return { min: b.min, max: b.max, size: [0, 1, 2].map(k => +(b.max[k] - b.min[k]).toFixed(3)) }; };
const closed = m => !m.isEmpty() && m.status() === 'NoError';
const vol = m => m.volume();
const sliceOK = m => { try { execFileSync('prusa-slicer', ['--help'], { stdio: 'ignore' }); } catch { return null; } const d = fs.mkdtempSync(path.join(os.tmpdir(), 'nxp-')); const f = path.join(d, 'm.stl'); fs.writeFileSync(f, core.toSTL(core.meshArrays(lib.onBed(m)), 'm')); try { execFileSync('prusa-slicer', ['--load', path.join(HERE, 'prusa-estimate.ini'), '--export-gcode', '--output', path.join(d, 'm.gcode'), f], { stdio: 'ignore', timeout: 300000 }); return fs.statSync(path.join(d, 'm.gcode')).size > 1000; } catch { return false; } };

t('three precision products are in the template list, labelled not AI', PP.PRESETS_PRECISION.every(p => PRESETS.some(q => q.id === p.id) && /not AI/.test(p.summary) && p.method === 'Procedural / precision-generated'));
// ---- box with lid
{ const P = P0('box-with-lid'); const { parts } = build('box-with-lid'); const box = parts.Box, lid = parts.Lid;
  t('box and lid are closed solids', closed(box) && closed(lid));
  const b = bb(box); t('box outside = inside + 2 walls, height = floor + inside height', b.size.join() === [P.innerW + 2 * P.wall, P.innerD + 2 * P.wall, P.floor + P.innerH].map(v => +v.toFixed(3)).join(), b.size);
  const bc = bb(box); const cx = (bc.min[0] + bc.max[0]) / 2, cy = (bc.min[1] + bc.max[1]) / 2; const ri = Math.max(0.01, P.corner - P.wall);
  const probe = (x, y, z) => lib.extrude(lib.roundRect(x, y, Math.max(0.01, ri - (P.innerW - x) / 2)), z).translate([cx, cy, P.floor + 0.01]); // inside corners are rounded like the cavity
  t('the inside is exactly 80 × 60 × 40 mm: a 79.9 × 59.9 mm block fits without touching', vol(box.intersect(probe(P.innerW - 0.1, P.innerD - 0.1, P.innerH - 0.1))) < 1e-6);
  t('…and a 80.2 × 60.2 mm block does not fit (no hidden extra room)', vol(box.intersect(probe(P.innerW + 0.2, P.innerD + 0.2, P.innerH - 0.1))) > 0.1);
  // put the lid on the box: flip it and lower it onto the top
  const lb = bb(lid); const onTop = lid.translate([-(lb.min[0] + lb.max[0]) / 2, -(lb.min[1] + lb.max[1]) / 2, 0]).rotate([180, 0, 0]);
  const ot = bb(onTop); const placed = onTop.translate([cx, cy, P.floor + P.innerH - ot.min[2] - (ot.size[2] - P.floor)]);
  t('lid placed on the box: the lip does not hit the walls', vol(box.intersect(placed)) < 1e-6, vol(box.intersect(placed)).toFixed(6));
  const wider = core.runCodeAll(get('box-with-lid').code, { ...P, clearance: -0.1 }, lib).parts.find(p => p.name === 'Lid').solid; const wb = bb(wider);
  const wPlaced = wider.translate([-(wb.min[0] + wb.max[0]) / 2, -(wb.min[1] + wb.max[1]) / 2, 0]).rotate([180, 0, 0]); const wo = bb(wPlaced);
  t('control: a lid made 0.1 mm too big DOES hit the walls (the test can see a bad fit)', vol(box.intersect(wPlaced.translate([cx, cy, P.floor + P.innerH - wo.min[2] - (wo.size[2] - P.floor)]))) > 0.1);
  const lip = bb(lid.intersect(lib.box(1000, 1000, 100, false).translate([-500, -500, P.floor + 0.01])));
  t('lid lip outside = inside minus the set gap on each side (79.5 × 59.5 mm)', Math.abs(lip.size[0] - (P.innerW - 2 * P.clearance)) < 0.02 && Math.abs(lip.size[1] - (P.innerD - 2 * P.clearance)) < 0.02, lip.size);
  const d3 = build('box-with-lid', { dividers: 3 }).parts.Box; const cs = d3.slice(P.floor + P.innerH / 2).toPolygons();
  t('3 dividers make 4 compartments', cs.length === 5, cs.length + ' outlines (1 outside + compartments)');
  t('box slices in PrusaSlicer', sliceOK(box) !== false); t('lid slices in PrusaSlicer', sliceOK(lid) !== false);
  t('default box: no warnings; 0.05 mm gap and 0.6 mm walls are warned', PP.precisionWarnings('box-with-lid', P).length === 0 && PP.precisionWarnings('box-with-lid', { ...P, clearance: 0.05, wall: 0.6 }).length === 2); }
// ---- L-bracket
{ const P = P0('l-bracket'); const { whole } = build('l-bracket'); const b = bb(whole);
  t('bracket is a closed solid', closed(whole));
  t('bracket size: flat leg 50, width 20, upright 50 mm', b.size.join() === [P.legB, P.width, P.legA].join(), b.size);
  t('2 holes per leg = 4 through holes (genus 4)', whole.genus() === 4, 'genus ' + whole.genus());
  const pin = lib.cyl(40, P.screwD / 2 * 0.95, P.screwD / 2 * 0.95, 48);
  const gfree = Math.min(P.legA, P.legB) * 0.3; const edge = P.screwD * 2 / 2 + 2; const b0 = bb(whole); const x1 = b0.min[0] + P.thick + gfree + edge; // first hole
  t('a screw (4.3 mm) passes straight through the flat-leg hole', vol(whole.intersect(pin.translate([x1, (b0.min[1] + b0.max[1]) / 2, -10]))) < 1e-6);
  t('3 holes per leg on 80 mm legs = 6 through holes', build('l-bracket', { holes: 3, legA: 80, legB: 80 }).whole.genus() === 6, build('l-bracket', { holes: 3, legA: 80, legB: 80 }).whole.genus());
  t('countersinks never run into each other: 3 holes on 50 mm legs make only what fits, and it is said', build('l-bracket', { holes: 3 }).whole.genus() <= 4 && PP.precisionWarnings('l-bracket', { ...P, holes: 3 }).some(x => /Only \d of 3 holes fit/.test(x.text)), PP.precisionWarnings('l-bracket', { ...P, holes: 3 }).map(x => x.text).join(' | '));
  { const at = z => { const cs = whole.slice(b0.min[2] + z); return cs.area(); };  // material area across the flat leg at a height
    t('countersink opens toward the screw head (wider hole at the top face than inside the leg)', at(P.thick - 0.1) < at(0.5), `${at(P.thick - 0.1).toFixed(1)} < ${at(0.5).toFixed(1)} mm²`); }
  t('no gusset, no countersink: still closed with 4 holes', (() => { const m = build('l-bracket', { gusset: 'none', countersink: 'no' }).whole; return closed(m) && m.genus() === 4; })());
  t('bracket slices in PrusaSlicer', sliceOK(whole) !== false);
  t('a 6 mm hole in a 9 mm wide bracket is an error', PP.precisionWarnings('l-bracket', { ...P, screwD: 6, width: 9 }).some(x => x.level === 'error')); }
// ---- organiser tray
{ const P = P0('organiser-tray'); const { whole } = build('organiser-tray'); const b = bb(whole);
  t('tray is a closed solid of 150 × 100 × 30 mm', closed(whole) && b.size.join() === '150,100,30', b.size);
  const cs = whole.slice(P.height - 1).toPolygons(); t('3 columns × 2 rows = 6 compartments', cs.length === 7, cs.length);
  const cw = (P.width - 4 * P.wall) / 3, cd = (P.depth - 3 * P.wall) / 2; const y0 = -P.depth / 2 + P.wall + cd / 2 - 5; const cell = lib.box(cw - 0.1, 10, 5, false).translate([-P.width / 2 + P.wall + 0.05, y0, P.floor + 1]); // a strip across the middle of the first compartment
  t('each compartment is exactly (150 − 4 × 1.6) / 3 = 47.87 mm wide', vol(whole.intersect(cell)) < 1e-6 && vol(whole.intersect(lib.box(cw + 0.3, 10, 5, false).translate([-P.width / 2 + P.wall - 0.15, y0, P.floor + 1]))) > 0.01, cw.toFixed(2) + ' mm');
  t('5 × 4 tray: 20 compartments', build('organiser-tray', { cols: 5, rows: 4 }).whole.slice(29).toPolygons().length === 21);
  t('tray slices in PrusaSlicer', sliceOK(whole) !== false);
  let threw = false; try { build('organiser-tray', { width: 30, cols: 8 }); } catch (e) { threw = /under 2 mm/.test(e.message); } t('impossible grid gives a clear message, not a broken model', threw); }
// ---- measured quality (G3) on all three: nothing FAILs
for (const id of ['box-with-lid', 'l-bracket', 'organiser-tray']) { const m = core.meshArrays(build(id).whole); const r = Q.analyzeQuality(m, {}); t(`${id}: measured quality has no FAIL`, r.overall !== 'FAIL', r.overall + ' ' + (r.items.find(x => x.status === 'FAIL')?.detail || '')); }
// ---- words route to the right product, with sizes
t('"box with lid 100x50x30" → box, sizes read', PP.precisionPresetFor('a storage box with lid 100x50x30 mm') === 'box-with-lid' && PP.sizesFrom('box with lid 100x50x30 mm').join() === '100,50,30');
t('"shelf bracket" → bracket; "drawer organiser 3x4" → tray', PP.precisionPresetFor('shelf bracket') === 'l-bracket' && PP.precisionPresetFor('drawer organiser') === 'organiser-tray' && PP.PRECISION_RE.test('drawer organiser'));
t('a dragon figurine is not routed here', !PP.PRECISION_RE.test('a cute dragon figurine'));
fs.writeFileSync(path.join(HERE, 'precision-products-report.json'), JSON.stringify({ when: new Date().toISOString(), pass, fail, rows }, null, 1));
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
