// NEXORA AI stage: the missing-feature warning (nx-silhouette.js).  node tests/missing-feature.mjs
// The benchmark mug picture (a real render of a mug WITH a handle) is compared with a model with the handle and with
// one where the AI "forgot" it, plus clean shapes; the warning must fire only when a part is really missing.
import path from 'node:path'; import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url)); const ROOT = path.resolve(HERE, '..'); const imp = f => import(path.join(ROOT, f));
const core = await imp('core.js'); const SIL = await imp('nx-silhouette.js'); const I = await imp('nx-image.js');
const { default: Module } = await imp('manifold.js'); const { default: b64 } = await imp('manifold-wasm.js');
const w = await Module({ wasmBinary: Uint8Array.from(atob(b64), c => c.charCodeAt(0)).buffer }); w.setup(); const M = w.Manifold, CS = w.CrossSection;
let pass = 0, fail = 0; const rows = []; const t = (n, ok, d = '') => { (ok ? pass++ : fail++); rows.push({ name: n, ok: !!ok, detail: String(d) }); console.log((ok ? 'PASS ' : 'FAIL ') + n + (d !== '' ? ': ' + d : '')); };
// the picture: decode the PNG with Python (Pillow), then NEXORA's own object finder makes the mask
const raw = path.join(fs.mkdtempSync('/tmp/nxsil-'), 'p.rgba');
execFileSync('python3', ['-c', `from PIL import Image; im=Image.open(${JSON.stringify(path.join(HERE, 'ai-creative-benchmark/images/mug.png'))}).convert('RGBA').resize((256,256)); open(${JSON.stringify(raw)},'wb').write(im.tobytes())`]);
const img = { w: 256, h: 256, data: new Uint8ClampedArray(fs.readFileSync(raw)) }; const an = I.analyseImage(img);
t('the mug is found in the picture', an.found, an.confidence);
// the mug as in the benchmark scene (mm): body r55 h110, handle ring major 30 minor 6 at x 62, z 60, in the x–z plane
const body = M.cylinder(110, 55, 55, 96).subtract(M.cylinder(110, 49, 49, 96).translate([0, 0, 6]));
const ring = M.revolve(CS.circle(6, 32).translate([30, 0]), 64).rotate([90, 0, 0]).translate([62, 0, 60]);
const withHandle = core.meshArrays(body.add(ring)), noHandle = core.meshArrays(body);
const a = SIL.compareOutline(an.mask, img.w, img.h, withHandle.pos, withHandle.idx);
t('mug WITH handle: no missing-part warning', a.ok && !a.warn, `${a.overlap} % overlap, missing ${a.missingPct} %, view ${a.view}`);
const b = SIL.compareOutline(an.mask, img.w, img.h, noHandle.pos, noHandle.idx);
t('mug WITHOUT handle (what SF3D made): warning fires', b.ok && b.warn, b.text);
t('…and says where: on the right, like the handle in the picture', /right/.test(b.missingWhere || ''), b.missingWhere);
// clean cases: a model compared with its own outline never warns, whatever the shape
for (const [name, m] of [['sphere', M.sphere(40, 64)], ['tall box', M.cube([30, 30, 90], true)], ['L-shape', M.cube([60, 20, 10]).add(M.cube([10, 20, 60]))]]) {
  const mm = core.meshArrays(m); const mk = SIL.modelMask(mm.pos, mm.idx, 0, 200); const r = SIL.compareOutline(mk.mask, mk.w, mk.h, mm.pos, mm.idx);
  t(`${name} vs its own outline: no warning`, r.ok && !r.warn && r.overlap >= 95, `${r.overlap} %`); }
// an L-shape whose upright arm the "AI" dropped: warned, at the top
{ const L = core.meshArrays(M.cube([60, 20, 10]).add(M.cube([10, 20, 60]))), bar = core.meshArrays(M.cube([60, 20, 10]));
  const mk = SIL.modelMask(L.pos, L.idx, 0, 200); const r = SIL.compareOutline(mk.mask, mk.w, mk.h, bar.pos, bar.idx);
  t('L-shape picture, model without the upright arm: warned', r.warn, r.text); }
t('empty picture mask: no claim either way', SIL.compareOutline(new Uint8Array(100), 10, 10, withHandle.pos, withHandle.idx).ok === false);
fs.writeFileSync(path.join(HERE, 'missing-feature-report.json'), JSON.stringify({ when: new Date().toISOString(), pass, fail, rows }, null, 1));
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
