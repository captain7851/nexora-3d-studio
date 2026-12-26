// NEXORA: preparing a picture with NEXORA's own outline as transparency (nx-prep.js cutout). node tests/picture-cutout.mjs
// A white pot on a light grey background must keep the pot fully opaque and the background fully transparent.
import { analyseImage } from '../nx-image.js'; import { preparePicture } from '../nx-prep.js';
let pass = 0, fail = 0; const t = (n, ok, d = '') => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (d !== '' ? ': ' + d : '')); };
const W = 256, H = 256, data = new Uint8ClampedArray(W * H * 4);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const o = (y * W + x) * 4; let c = [197, 197, 197];
  if (x >= 80 && x < 176 && y >= 110 && y < 200) c = [248, 248, 248]; // white pot
  if ((x - 128) ** 2 + (y - 95) ** 2 < 30 * 30) c = [140, 230, 170]; // green plant on top
  data.set([...c, 255], o); }
const img = { w: W, h: H, data }; const an = analyseImage(img);
t('the outline found the pot and the plant', an.found && an.bbox.y1 >= 195 && an.bbox.y0 <= 70, JSON.stringify(an.bbox));
const plain = preparePicture(img, an, { size: 512 }); const cut = preparePicture(img, an, { size: 512, cutout: true });
const at = (im, fx, fy) => { const x = Math.round(fx * im.w), y = Math.round(fy * im.h); return im.data[(y * im.w + x) * 4 + 3]; };
// find picture positions of the pot centre and a background corner in the prepared image (same mapping for both)
const k = 512 / Math.round(Math.max(an.bbox.x1 - an.bbox.x0 + 1, an.bbox.y1 - an.bbox.y0 + 1) * 1.24); const cx = (an.bbox.x0 + an.bbox.x1) / 2, cy = (an.bbox.y0 + an.bbox.y1) / 2;
const to = (x, y) => [(x - cx) * k / 512 + 0.5, (y - cy) * k / 512 + 0.5];
t('without cutout the picture stays fully opaque (old behaviour unchanged)', at(plain.img, ...to(128, 150)) === 255 && at(plain.img, 0.01, 0.01) === 255);
t('with cutout the white pot stays fully opaque', at(cut.img, ...to(128, 150)) === 255 && at(cut.img, ...to(90, 190)) === 255);
t('with cutout the plant stays fully opaque', at(cut.img, ...to(128, 95)) === 255);
t('with cutout the grey background is transparent', at(cut.img, 0.01, 0.01) === 0 && at(cut.img, ...to(60, 150)) === 0);
let soft = 0; for (let i = 3; i < cut.img.data.length; i += 4) if (cut.img.data[i] > 0 && cut.img.data[i] < 255) soft++;
t('edges get a soft border, not a jagged one', soft > 100, soft + ' soft pixels');
t('the step is reported to the buyer', cut.done.some(d => /background removed/.test(d)) && !plain.done.some(d => /background removed/.test(d)));
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
