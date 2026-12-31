// NEXORA: depth from a side photo (nx-depth.js) and the production check PASS/FIX/FAIL/HOLD (nx-qa.js). node tests/depth-qa.mjs
import { analyseImage } from '../nx-image.js';
import { depthPlan, depthSource } from '../nx-depth.js';
import { productionQA, qaReportText } from '../nx-qa.js';
let pass = 0, fail = 0; const t = (n, ok, d = '') => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (d !== '' ? ': ' + d : '')); };

// a photo: plain light background with one dark object (rectangle, or ellipse for a round side), slight noise and shading
function photo(W, H, shape, seed = 3) {
  let s = seed; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647 - 0.5);
  const data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4; const inside = shape(x, y); const shade = 1 - 0.08 * y / H;
    const v = inside ? [150 * shade, 60 * shade, 40 * shade] : [232, 230, 226];
    for (let k = 0; k < 3; k++) data[i + k] = v[k] + rnd() * 6; data[i + 3] = 255;
  }
  return { w: W, h: H, data };
}
const rect = (x0, y0, w, h) => (x, y) => x >= x0 && x < x0 + w && y >= y0 && y < y0 + h;
const ell = (cx, cy, rx, ry) => (x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;

// 1. flat keychain: AI made it 50 x 30 x 20 mm, the real one is 4 mm thick. Side photo: 180 px tall, 24 px deep.
{ const side = analyseImage(photo(320, 260, rect(150, 40, 24, 180)));
  const p = depthPlan({ size: [50, 30, 20], side }); const want = 30 * 24 / 180;
  t('flat keychain 20 mm thick by AI: side photo gives the real 4 mm', p.ok && Math.abs(p.target - want) / want < 0.05, p.ok ? `target ${p.target.toFixed(2)} mm (true ${want.toFixed(2)}), change ${p.changePct} %` : p.msg); }
// 2. mug seen from the side, depth about the width: 90 mm tall, 80 deep; AI guessed 55 deep
{ const side = analyseImage(photo(400, 360, ell(200, 180, 80, 90)));
  const p = depthPlan({ size: [80, 90, 55], side }); const want = 90 * 161 / 181;
  t('round mug, AI depth 55 mm: side photo gives about 80 mm', p.ok && Math.abs(p.target - want) / want < 0.05, p.ok ? `target ${p.target.toFixed(1)} mm` : p.msg); }
// 3. busy background: refused, nothing guessed
{ let s = 9; const rnd = () => (s = (s * 16807) % 2147483647) % 256; const W = 200, H = 200, data = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i++) { data[4 * i] = rnd(); data[4 * i + 1] = rnd(); data[4 * i + 2] = rnd(); data[4 * i + 3] = 255; }
  const p = depthPlan({ size: [50, 30, 20], side: analyseImage({ w: W, h: H, data }) });
  t('busy or noisy side photo: refused with advice', !p.ok && /plain|background|outline|stands out/i.test(p.msg), p.msg.slice(0, 90)); }
// 4. object cut off at the edge: refused
{ const p = depthPlan({ size: [50, 30, 20], side: analyseImage(photo(300, 200, rect(0, 30, 80, 140))) });
  t('object touching the photo edge: refused (part may be cut off)', !p.ok && /edge/.test(p.msg), p.msg.slice(0, 80)); }
// 5. absurd change (a different object, or the wrong photo): refused
{ const p = depthPlan({ size: [50, 300, 1], side: analyseImage(photo(400, 300, rect(60, 60, 280, 120))) });
  t('more than 20 times deeper: refused, not applied', !p.ok && /20 times/.test(p.msg || ''), String(p.msg || 'accepted: target ' + p.target).slice(0, 80)); }
// 6. the front photo given again as the side photo: a warning note
{ const pic = photo(300, 300, rect(100, 60, 100, 160)); const an = analyseImage(pic);
  const p = depthPlan({ size: [62.5, 100, 40], side: an, front: an });
  t('same photo as the front: applied but flagged', p.ok && p.notes.some(n => /same outline/.test(n))); }
// 7. it always says what it assumes
{ const p = depthPlan({ size: [50, 30, 20], side: analyseImage(photo(320, 260, rect(150, 40, 24, 180))) });
  t('result states its assumption (level camera, straight side)', p.ok && p.notes.some(n => /level and straight/.test(n))); }
t('depth source: new AI model = AI guess; side photo kept; non-AI = design', depthSource({}, true) === 'ai' && depthSource({ depth: { source: 'side-photo' } }, true) === 'side-photo' && depthSource({ depth: { source: 'side-photo' } }, false) === 'design');

// production check
const ok = { ok: true, detail: 'ok' };
const base = { name: 'Heart keychain', isAI: true, hasOriginal: true, depth: 'side-photo', water: ok, bed: ok, quality: 'PASS', flat: false, exported: true, printed: null, slicer: { result: 'ok', at: '2026-12-30', slicer: 'PrusaSlicer' }, pkg: { ok: true, version: 1, mb: '0.40' }, mockups: { at: '2026-12-31', files: [1, 2, 3, 4, 5, 6, 7], pkgVersion: 1 } };
{ const r = productionQA({ name: 'x', isAI: true, water: null, bed: null, quality: null, exported: false });
  t('nothing checked: HOLD, never PASS', r.digital === 'HOLD' && r.listing === 'HOLD' && !r.items.some(i => i.status === 'PASS' && i.id !== 'original')); }
{ const r = productionQA(base);
  t('all digital checks pass, no real print: digital PASS, ready to list HOLD, says not print-tested', r.digital === 'PASS' && r.print.status === 'HOLD' && r.listing === 'HOLD' && /not print-tested/.test(r.summary), r.summary); }
{ const r = productionQA({ ...base, printed: { result: 'worked', at: '2026-12-30T10:00:00Z', note: 'PLA, Ender 3' } });
  t('recorded good print: ready to list PASS', r.listing === 'PASS' && /2026-12-30/.test(r.print.detail)); }
{ const r = productionQA({ ...base, printed: { result: 'failed', at: '2026-12-30T10:00:00Z' } }); t('recorded failed print: FAIL', r.listing === 'FAIL' && /FAIL/.test(r.summary)); }
{ const r = productionQA({ ...base, depth: 'ai' }); t('AI-guessed depth: HOLD with the side-photo fix', r.digital === 'HOLD' && r.items.find(i => i.id === 'size').fix.includes('side photo')); }
{ const r = productionQA({ ...base, quality: 'WARNING' }); t('thin parts warning: FIX', r.digital === 'FIX'); }
{ const r = productionQA({ ...base, quality: 'FAIL' }); t('too thin to print: FAIL (do not sell as it is)', r.digital === 'FAIL' && /do not sell/.test(r.summary)); }
{ const r = productionQA({ ...base, water: { ok: false, detail: '3 open edges' } }); t('not a closed solid: FIX with repair advice', r.digital === 'FIX' && /Repair/.test(r.items.find(i => i.id === 'solid').fix)); }
{ const r = productionQA({ ...base, flat: true }); t('flat product made by AI: FIX, use Precision Maker', r.items.some(i => i.id === 'method' && i.status === 'FIX' && /Precision/.test(i.fix))); }
{ const r = productionQA({ ...base, isAI: false, depth: 'design', hasOriginal: false }); t('non-AI design: no AI-only items, sizes from design pass', !r.items.some(i => i.id === 'original') && r.items.find(i => i.id === 'size').status === 'PASS'); }
{ const txt = qaReportText(productionQA(base), { size: [50, 30, 4], date: '2026-12-30' });
  t('report text lists every status, size and limits', /\[PASS\] One closed solid/.test(txt) && /50\.0 x 30\.0 x 4\.0 mm/.test(txt) && /Print test: HOLD/.test(txt) && /Limits:/.test(txt)); }
{ const r = productionQA({ ...base, mockups: null }); t('no listing pictures from this version: HOLD (old pictures may show another model)', r.items.find(i => i.id === 'mockups').status === 'HOLD' && r.digital === 'HOLD'); }
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
