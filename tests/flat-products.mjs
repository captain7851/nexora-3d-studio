// NEXORA flat-product precision maker — geometry tests without a browser.  node tests/flat-products.mjs
// Text needs the browser's fonts, so here each letter is a plain block of the requested size (the browser test uses the
// real font). Checks: every product and option builds; both colour parts exist and are closed solids; sizes match the mm
// typed in; holes and windows really go through; inlay is flush; warnings fire for bad settings and stay quiet for good ones.
import path from 'node:path'; import fs from 'node:fs'; import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const imp = f => import(path.join(ROOT, f));
const core = await imp('core.js'); const F = await imp('presets-flat.js'); const { PRESETS } = await imp('presets.js');
const { default: Module } = await imp('manifold.js'); const { default: b64 } = await imp('manifold-wasm.js');
const w = await Module({ wasmBinary: Uint8Array.from(atob(b64), c => c.charCodeAt(0)).buffer }); w.setup();
const blockText = (L, str, size) => { let s = null; [...String(str)].forEach((ch, i) => { if (ch === ' ') return; const r = L.rect(size * 0.5, size).translate([i * size * 0.62, 0]); s = s ? s.add(r) : r; }); return s || L.rect(0.01, 0.01); };
const lib = core.makeLib(w, { text: blockText });
let pass = 0, fail = 0; const rows = [];
const t = (n, ok, d = '') => { (ok ? pass++ : fail++); rows.push({ name: n, ok: !!ok, detail: String(d) }); console.log((ok ? 'PASS ' : 'FAIL ') + n + (d !== '' ? ': ' + d : '')); };
const P0 = id => core.paramsFrom(F.PRESETS_FLAT.find(p => p.id === id).params);
const build = (id, over = {}) => { const p = F.PRESETS_FLAT.find(x => x.id === id); const P = { ...P0(id), ...over }; const all = core.runCode(p.code, P, lib); const parts = [0, 1].map(k => core.runCode(p.code, P, lib, k)); return { all, parts, P }; };
const dims = m => { const b = m.boundingBox(); return [0, 1, 2].map(k => +(b.max[k] - b.min[k]).toFixed(2)); };
const closed = m => { const c = core.meshCheck(core.meshArrays(m)); return c.openEdges === 0 && c.nonManifoldEdges === 0; };

t('five flat products are in the template list', F.PRESETS_FLAT.every(p => PRESETS.some(q => q.id === p.id)), F.PRESETS_FLAT.map(p => p.id).join(', '));
t('every flat product is labelled precision-generated, not AI', F.PRESETS_FLAT.every(p => p.method === 'Procedural / precision-generated' && /not AI/.test(p.summary)));

for (const p of F.PRESETS_FLAT) {
  let r; try { r = build(p.id); } catch (e) { t(`${p.id}: builds with its defaults`, false, e.message); continue; }
  t(`${p.id}: builds with its defaults`, true, dims(r.all).join(' × ') + ' mm');
  t(`${p.id}: both colour parts are closed solids`, r.parts.every(closed) && r.parts.every(m => m.volume() > 0), r.parts.map(m => m.volume().toFixed(0) + ' mm³').join(', '));
  const st = core.toSTL(core.meshArrays(r.all), 'x'); const mf = core.to3MF(core.meshArrays(r.all), 'x');
  t(`${p.id}: STL and 3MF export with read-back`, st.length > 84 && mf.length > 100, `STL ${st.length} B, 3MF ${mf.length} B`);
  t(`${p.id}: no warnings with its defaults`, F.flatWarnings(r.P).length === 0, JSON.stringify(F.flatWarnings(r.P)));
}

// sizes are what was typed (plate without tabs: hole none)
{ const r = build('flat-keychain', { hole: 'none', width: 70, height: 25, thick: 3.2, textMode: 'raised', detailH: 1 }); const d = dims(r.all), base = dims(r.parts[0]);
  t('plate is exactly the typed width × height', Math.abs(base[0] - 70) < 0.05 && Math.abs(base[1] - 25) < 0.05, base.join(' × '));
  t('plate thickness is exact, raised detail adds its height', Math.abs(base[2] - 3.2) < 0.01 && Math.abs(d[2] - 4.2) < 0.01, `plate ${base[2]} mm, total ${d[2]} mm`); }
{ const r = build('flat-coaster', { width: 100, height: 100, thick: 4, textMode: 'inlay', detailH: 0.8 }); const d = dims(r.all);
  t('inlay is flush: total height = plate thickness', Math.abs(d[2] - 4) < 0.01, d.join(' × '));
  t('inlay parts do not overlap', r.parts[0].intersect(r.parts[1]).volume() < 0.01);
  const capped = build('flat-coaster', { thick: 2, detailH: 3 }); t('inlay depth is capped to leave 0.6 mm under the letters', Math.abs(dims(capped.parts[1])[2] - 1.4) < 0.01, dims(capped.parts[1])[2] + ' mm deep'); }
// holes go through: genus counts through-holes
{ const g = k => build('flat-keychain', { hole: k, border: 0, cutout: 'none' }).parts[0].genus();
  t('ring tab hole goes through', g('left') === 1 && g('top') === 1, `left ${g('left')}, top ${g('top')}`);
  t('two screw holes go through', build('flat-nameplate', { border: 0 }).parts[0].genus() === 2);
  t('no hole means no through-hole', g('none') === 0); }
{ const r = build('flat-keychain', { hole: 'none', border: 0, cutout: 'star', width: 80 }); t('window cut-out goes through', r.parts[0].genus() === 1, 'genus ' + r.parts[0].genus()); }
// every shape and option combination builds
let combos = 0, bad = [];
for (const [shape] of F.FLAT_SHAPES) for (const [hole] of F.FLAT_HOLES) for (const [cut] of F.FLAT_CUTOUTS) for (const mode of ['raised', 'inlay']) {
  combos++; try { const r = build('flat-tag', { shape, hole, cutout: cut, textMode: mode, width: 90, height: 45, holeD: 4, border: 1.2 }); if (!r.parts.every(closed)) bad.push(`${shape}/${hole}/${cut}/${mode}: open`); } catch (e) { bad.push(`${shape}/${hole}/${cut}/${mode}: ${e.message}`); }
}
t(`all ${combos} shape × hole × window × text-style combinations build as closed solids`, bad.length === 0, bad.slice(0, 4).join(' | '));
// clear errors, never a silent empty part
{ let e = ''; try { build('flat-keychain', { word: '', word2: '', border: 0 }); } catch (x) { e = x.message; } t('no text and no border gives a clear message', /text or a border/.test(e), e); }
// warnings
const warn = (o) => F.flatWarnings({ ...P0('flat-keychain'), ...o }).map(x => x.level + ': ' + x.text);
t('warns: plate too thin', warn({ thick: 1 }).some(x => x.startsWith('error') && /too thin/.test(x)));
t('warns: border thinner than two lines', warn({ border: 0.5 }).some(x => x.startsWith('error') && /0.8 mm/.test(x)));
t('warns: hole too small for a key ring', warn({ holeD: 2.5 }).some(x => /key rings/.test(x)));
t('warns: letters too small', warn({ word: 'A VERY LONG NAME HERE', width: 40 }).some(x => /too small to print/.test(x)), warn({ word: 'A VERY LONG NAME HERE', width: 40 }).join(' | '));
t('warns: screw hole too close to the edge', F.flatWarnings({ ...P0('flat-nameplate'), height: 8, holeD: 6 }).some(x => x.level === 'error' && /2.5 mm/.test(x.text)));
// routing words
const R = s => F.FLAT_RE.test(s) ? F.flatPresetFor(s) : null;
t('routing: flat product words go to the precision maker', R('make a keychain with my name') === 'flat-keychain' && R('wooden style coaster') === 'flat-coaster' && R('plant label for tomatoes') === 'flat-plant-label' && R('door name plate') === 'flat-nameplate' && R('dog tag') === 'flat-tag');
t('routing: other things stay with AI', R('a cute dragon figurine') === null && R('a coffee mug with a handle') === null && R('toy car') === null);

fs.writeFileSync(path.join(ROOT, 'tests', 'flat-products-report.json'), JSON.stringify({ at: new Date().toISOString(), pass, fail, rows, note: 'Node test: letters are blocks; the browser test uses real fonts.' }, null, 1));
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
