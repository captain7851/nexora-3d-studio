// NEXORA: thin-part recovery for the own-outline cut-out (nx-image.js recoverThinParts). node tests/thin-parts.mjs
// Synthetic cases + the 12 real benchmark pictures (decoded by Python/Pillow into raw RGBA).
import { analyseImage, recoverThinParts } from '../nx-image.js'; import { preparePicture } from '../nx-prep.js';
import { execFileSync } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';
let pass = 0, fail = 0; const t = (n, ok, d = '') => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (d !== '' ? ': ' + d : '')); };
const W = 300, H = 300; const BG = [197, 197, 197];
function scene(draw) { const data = new Uint8ClampedArray(W * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const c = draw(x, y) || BG; data.set([...c, 255], (y * W + x) * 4); } return { w: W, h: H, data }; }
const heart = (x, y) => (x - 150) ** 2 / 70 ** 2 + (y - 180) ** 2 / 60 ** 2 < 1 ? [250, 200, 235] : null;
// a silver ring above it, 6 px wide, with a bright highlight and a darker rim, 8 px gap from the body
const ring = (x, y) => { const r = Math.hypot(x - 200, y - 95); if (r > 22 && r < 28) return r < 24 ? [255, 255, 255] : [178, 178, 180]; return null; };
const shadow = (x, y) => (x - 150) ** 2 / 85 ** 2 + (y - 245) ** 2 / 14 ** 2 < 1 ? [181, 181, 181] : null; // soft darker shadow under it, too faint for the outline
{
  const img = scene((x, y) => heart(x, y) || ring(x, y)); const an = analyseImage(img); let ringIn = 0, ringPx = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (ring(x, y)) { ringPx++; if (an.mask[y * W + x]) ringIn++; }
  t('the plain outline misses the silver ring (the problem seen on 27 Dec)', ringIn / ringPx < 0.5, `${ringIn}/${ringPx} ring pixels in the outline`);
  const r = recoverThinParts(img, an); let ringNow = 0; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (ring(x, y) && r.mask[y * W + x]) ringNow++;
  t('recovery brings the ring back', ringNow / ringPx > 0.8, `${ringNow}/${ringPx}, ${r.pieces} piece(s)`);
  const cut = preparePicture(img, an, { size: 300, cutout: true, recovered: r });
  t(r.unsure ? 'a big missed part makes the outline unsure: the AI service removes the background itself' : 'the cut-out says a thin part was kept', r.unsure ? cut.done.some(d => /outline unsure/.test(d)) && cut.img.data[3] === 255 : cut.done.some(d => /thin part/.test(d)), `${(r.addedShare * 100).toFixed(1)} % added`);
}
{
  const img = scene((x, y) => heart(x, y) || shadow(x, y)); const an = analyseImage(img); const r = recoverThinParts(img, an);
  let shIn = 0, sh = 0; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (shadow(x, y) && !heart(x, y) && !an.mask[y * W + x]) { sh++; if (r.mask[y * W + x]) shIn++; }
  t('a soft darker shadow is not added (shadows have no highlights)', shIn / Math.max(1, sh) < 0.05, `${shIn}/${sh}`);
}
{
  const grey = (x, y) => Math.abs(x - 150) < 90 && Math.abs(y - 150) < 12 ? [228, 228, 232] : null; // light grey wrench-like bar on grey
  const img = scene(grey); const an = analyseImage(img); const r = recoverThinParts(img, an);
  t('an object close to the background colour is flagged as low contrast', r.lowContrast === true, `${(r.lowShare * 100).toFixed(0)} % near background colour`);
  const cut = preparePicture(img, an, { size: 300, cutout: true, recovered: r });
  t('… and then the AI service removes the background itself (no NEXORA cut-out)', cut.img.data[3] === 255 && cut.done.some(d => /removes the background itself/.test(d)));
}
{ const img = scene(heart); const an = analyseImage(img); const r = recoverThinParts(img, an); t('nothing to recover on a clean object: nothing added', r.added === 0 && !r.lowContrast); }
// the 12 real benchmark pictures
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nx-thin-')); const here = path.dirname(new URL(import.meta.url).pathname); const imgs = path.join(here, 'ai-creative-benchmark', 'images');
const files = JSON.parse(fs.readFileSync(path.join(imgs, 'index.json'))).images.map(x => x.file);
const rows = [];
for (const f of files) {
  const out = path.join(dir, f + '.rgba'); execFileSync('python3', ['-I', '-c', 'import sys\nfrom PIL import Image\nim=Image.open(sys.argv[1]).convert("RGBA"); open(sys.argv[2],"wb").write(im.tobytes()); print(im.size[0], im.size[1])', path.join(imgs, f), out]);
  const [w, h] = execFileSync('python3', ['-I', '-c', 'import sys\nfrom PIL import Image\nprint(*Image.open(sys.argv[1]).size)', path.join(imgs, f)]).toString().trim().split(' ').map(Number);
  const img = { w, h, data: new Uint8ClampedArray(fs.readFileSync(out)) }; const an = analyseImage(img); const r = recoverThinParts(img, an);
  rows.push({ file: f, added: r.added, pieces: r.pieces, lowContrast: r.lowContrast, lowShare: +(r.lowShare * 100).toFixed(1), unsure: r.unsure, addedShare: +(r.addedShare * 100).toFixed(2) });
}
console.log(JSON.stringify(rows));
const by = f => rows.find(r => r.file === f);
t('real keychain: the ring area is recovered (hundreds of pixels)', by('keychain.png').added > 300, by('keychain.png').added + ' px');
t('real keychain, desk lamp and gear: outline unsure (thin silver parts), so no NEXORA cut-out', ['keychain.png', 'desk-lamp.png', 'gear.png'].every(f => by(f).unsure), rows.filter(r => r.unsure).map(r => r.file).join(', '));
t('real planter keeps the cut-out (the case that fixed the missing pot)', !by('planter.png').unsure && !by('planter.png').lowContrast);
t('real wrench (grey on grey): flagged low contrast, so the AI service cuts it out itself', by('wrench.png').lowContrast);
t('clean colourful objects untouched (mug, duck, bottle, car): nothing added, not low contrast', ['mug.png', 'duck.png', 'water-bottle.png', 'toy-car.png'].every(f => by(f).added === 0 && !by(f).lowContrast));
fs.writeFileSync(path.join(here, 'thin-parts-report.json'), JSON.stringify({ pass, fail, rows }, null, 1));
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
