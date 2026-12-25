// NEXORA print estimate accuracy guard (no slicer needed): rebuilds every object of the calibration set and compares
// nx-estimate.js with the PrusaSlicer numbers stored in tests/print-estimate-data.json.  node tests/print-estimate.mjs
// The held-out objects (never used for fitting) must stay within the published accuracy.
import path from 'node:path'; import fs from 'node:fs'; import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url)); const ROOT = path.resolve(HERE, '..'); const imp = f => import(path.join(ROOT, f));
const core = await imp('core.js'); const { PRESETS } = await imp('presets.js'); const E = await imp('nx-estimate.js');
const { default: Module } = await imp('manifold.js'); const { default: b64 } = await imp('manifold-wasm.js');
const w = await Module({ wasmBinary: Uint8Array.from(atob(b64), c => c.charCodeAt(0)).buffer }); w.setup();
const blockText = (L, str, size) => { let s = null; [...String(str)].forEach((ch, i) => { if (ch === ' ') return; const r = L.rect(size * 0.5, size).translate([i * size * 0.62, 0]); s = s ? s.add(r) : r; }); return s || L.rect(0.01, 0.01); };
const lib = core.makeLib(w, { text: blockText });
const data = JSON.parse(fs.readFileSync(path.join(HERE, 'print-estimate-data.json'), 'utf8')).rows;
let pass = 0, fail = 0; const t = (n, ok, d = '') => { (ok ? pass++ : fail++); console.log((ok ? 'PASS ' : 'FAIL ') + n + (d !== '' ? ': ' + d : '')); };
const med = a => { const s = [...a].sort((x, y) => x - y), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };
const eg = [], et = [];
for (const r of data.filter(r => r.set === 'test' && r.id.startsWith('product:'))) {
  const p = PRESETS.find(x => 'product:' + x.id === r.id); const m = core.meshArrays(core.runCodeAll(p.code, core.paramsFrom(p.params), lib).whole);
  const e = E.estimate(m); eg.push(Math.abs(e.grams - r.slicerGrams) / r.slicerGrams * 100); et.push(Math.abs(e.seconds - r.slicerSeconds) / r.slicerSeconds * 100);
}
t(`held-out products (${eg.length}): filament median within ${E.ACCURACY.gramsTypicalPct} %`, med(eg) <= E.ACCURACY.gramsTypicalPct, med(eg).toFixed(1) + ' %');
t(`held-out products: time median within ${E.ACCURACY.timeTypicalPct} %`, med(et) <= E.ACCURACY.timeTypicalPct, med(et).toFixed(1) + ' %');
t('held-out products: no filament estimate off by more than 15 %', Math.max(...eg) <= 15, Math.max(...eg).toFixed(1) + ' %');
t('held-out products: no time estimate off by more than 30 %', Math.max(...et) <= 30, Math.max(...et).toFixed(1) + ' %');
const old = r => (Math.min(r.volume, r.area * 0.8) + Math.max(0, r.volume - Math.min(r.volume, r.area * 0.8)) * 0.15) / 1000 * 1.24;
const oe = data.filter(r => r.set === 'test').map(r => Math.abs(old(r) - r.slicerGrams) / r.slicerGrams * 100);
const ne = data.filter(r => r.set === 'test').map(r => { const g = (E.COEF.g[0] * r.shell + E.COEF.g[1] * r.inner) * 1.24 / 1000; return Math.abs(g - r.slicerGrams) / r.slicerGrams * 100; });
t('new filament estimate is better than the old formula on the held-out set', med(ne) < med(oe), `median ${med(ne).toFixed(1)} % vs old ${med(oe).toFixed(1)} %`);
t('timeText is readable', E.timeText(1989) === '33 min' && E.timeText(28873) === '8 h 1 min', E.timeText(28873));
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
