// NEXORA print estimate calibration: slices real products and simple shapes with PrusaSlicer (0.2 mm layers, 2 walls,
// 15 % gyroid infill, PLA; tests/prusa-estimate.ini) and fits NEXORA's filament and time estimate to the slicer.
// Objects alternate between a fitting set and a held-out test set; accuracy is reported on the held-out set only.
//   node tests/print-estimate-calibrate.mjs      (needs prusa-slicer on the PATH; writes tests/print-estimate-data.json)
import path from 'node:path'; import fs from 'node:fs'; import os from 'node:os'; import { execFileSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url)); const ROOT = path.resolve(HERE, '..'); const imp = f => import(path.join(ROOT, f));
const core = await imp('core.js'); const { PRESETS } = await imp('presets.js'); const { features } = await imp('nx-estimate.js');
const { default: Module } = await imp('manifold.js'); const { default: b64 } = await imp('manifold-wasm.js');
const w = await Module({ wasmBinary: Uint8Array.from(atob(b64), c => c.charCodeAt(0)).buffer }); w.setup(); const M = w.Manifold;
const blockText = (L, str, size) => { let s = null; [...String(str)].forEach((ch, i) => { if (ch === ' ') return; const r = L.rect(size * 0.5, size).translate([i * size * 0.62, 0]); s = s ? s.add(r) : r; }); return s || L.rect(0.01, 0.01); };
const lib = core.makeLib(w, { text: blockText });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'nxest-'));
const onBed = m => { const b = m.boundingBox(); return m.translate([-(b.min[0] + b.max[0]) / 2, -(b.min[1] + b.max[1]) / 2, -b.min[2]]); };
const objs = [];
for (const p of PRESETS) { try { const r = core.runCodeAll(p.code, core.paramsFrom(p.params), lib); objs.push({ id: 'product:' + p.id, solid: onBed(r.whole) }); } catch (e) { console.log('skip', p.id, e.message); } }
const prim = {
  'cube 10': M.cube([10, 10, 10]), 'cube 20': M.cube([20, 20, 20]), 'cube 40': M.cube([40, 40, 40]), 'cylinder r5 h40': M.cylinder(40, 5, 5, 64), 'cylinder r25 h8': M.cylinder(8, 25, 25, 96),
  'sphere r12': M.sphere(12, 64), 'sphere r25': M.sphere(25, 96), 'plate 80x50x2': M.cube([80, 50, 2]), 'hollow box 40': M.cube([40, 40, 40]).subtract(M.cube([36, 36, 38]).translate([2, 2, 2])),
  'torus-like ring': M.cylinder(10, 20, 20, 96).subtract(M.cylinder(12, 14, 14, 96).translate([0, 0, -1])), 'L bracket': M.cube([40, 10, 4]).add(M.cube([4, 10, 30])), 'tall pin r3 h60': M.cylinder(60, 3, 3, 32),
};
for (const [id, s] of Object.entries(prim)) objs.push({ id: 'shape:' + id, solid: onBed(s) });
const rows = [];
for (const [i, o] of objs.entries()) {
  const mesh = core.meshArrays(o.solid); const f = features(mesh); const stl = path.join(TMP, 'o' + i + '.stl'); fs.writeFileSync(stl, core.toSTL(mesh, 'o'));
  const g = path.join(TMP, 'o' + i + '.gcode');
  try { execFileSync('prusa-slicer', ['--load', path.join(HERE, 'prusa-estimate.ini'), '--export-gcode', '--output', g, stl], { stdio: 'ignore', timeout: 180000 }); }
  catch (e) { console.log('slicer refused', o.id); continue; }
  const t = fs.readFileSync(g, 'utf8'); const grams = +/filament used \[g\] = ([\d.]+)/.exec(t)?.[1]; const tm = /estimated printing time \(normal mode\) = ([^\n]+)/.exec(t)?.[1] || '';
  const sec = [...tm.matchAll(/(\d+)([dhms])/g)].reduce((s, [, v, u]) => s + v * { d: 86400, h: 3600, m: 60, s: 1 }[u], 0);
  rows.push({ id: o.id, set: i % 2 ? 'test' : 'fit', ...f, slicerGrams: grams, slicerSeconds: sec });
  console.log(o.id.padEnd(34), 'g', grams, 'time', tm);
}
fs.writeFileSync(path.join(HERE, 'print-estimate-data.json'), JSON.stringify({ when: new Date().toISOString(), profile: 'tests/prusa-estimate.ini', slicer: execFileSync('prusa-slicer', ['--help']).toString().split('\n')[0], rows }, null, 1));
console.log(rows.length, 'objects sliced');
