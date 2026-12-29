// NEXORA 3D STUDIO — Stage 1: check and prepare a picture before it is sent to a free image-to-3D service.
// Free GPU quota is small (about 19 Stable Fast 3D models, then hours of waiting), so problems that make a bad model
// are reported BEFORE sending: blur, too dark / washed out, subject cut off, subject tiny, low resolution, several
// objects, busy background. Nothing is blocked: the person sees the warnings and decides.
// Preparation (only when the subject was found clearly): crop around the subject with a margin, centre it on a square
// of the background colour, and scale so the subject has enough pixels. The original picture is never changed.
// Whether this preparation improves the 3D result is NOT proven yet; it is measured in the benchmark (before/after).
import { analyseImage } from './nx-image.js';

const lum = (d, i) => 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
const hexRGB = h => { const v = parseInt(String(h).replace('#', ''), 16); return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; };

// sharpness: how steep the strongest edges are compared with how strong they are. For an edge blurred over σ pixels
// the Laplacian falls like 1/σ² but the gradient like 1/σ, so the ratio of their 95th percentiles is about 1/σ and does
// not depend on how much detail or contrast the object has (a smooth white planter is not "blurred").
export function sharpness(img, box) {
  const { w, data } = img; const bx = box || { x0: 0, y0: 0, x1: img.w - 1, y1: img.h - 1 };
  const bw = bx.x1 - bx.x0 + 1, bh = bx.y1 - bx.y0 + 1; const k = Math.min(1, 384 / Math.max(bw, bh)); const W = Math.max(8, Math.round(bw * k)), H = Math.max(8, Math.round(bh * k));
  const g = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const sx = Math.min(img.w - 1, bx.x0 + Math.floor(x / k)), sy = Math.min(img.h - 1, bx.y0 + Math.floor(y / k)); g[y * W + x] = lum(data, (sy * w + sx) * 4); }
  const L = [], G = [];
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; L.push(Math.abs(g[i - 1] + g[i + 1] + g[i - W] + g[i + W] - 4 * g[i])); G.push(Math.hypot(g[i + 1] - g[i - 1], g[i + W] - g[i - W]) / 2); }
  if (!L.length) return 0; L.sort((a, b) => a - b); G.sort((a, b) => a - b);
  const pl = L[Math.floor(L.length * 0.99)], pg = G[Math.floor(G.length * 0.99)];
  return pg < 4 ? 0 : (100 * pl) / pg; // percent; on the benchmark, crisp pictures scored 128–154 and the same pictures blurred by 6 px scored 0–92
}

// separate objects: connected regions of "not background" on a small grid; regions over 15 % of the largest count
function objectCount(img, bgHex) {
  const bg = hexRGB(bgHex); const G = 128; const k = G / Math.max(img.w, img.h); const W = Math.max(4, Math.round(img.w * k)), H = Math.max(4, Math.round(img.h * k));
  const m = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const sx = Math.min(img.w - 1, Math.floor(x / k)), sy = Math.min(img.h - 1, Math.floor(y / k)); const i = (sy * img.w + sx) * 4; const d = img.data;
    m[y * W + x] = d[i + 3] < 128 ? 0 : Math.hypot(d[i] - bg[0], d[i + 1] - bg[1], d[i + 2] - bg[2]) > 45 ? 1 : 0; }
  // grow the mask by one cell so thin connections (a lamp arm, a wrench handle) do not split one object in two
  const m2 = m.slice(); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (m[y * W + x]) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const xx = x + a, yy = y + b; if (xx >= 0 && yy >= 0 && xx < W && yy < H) m2[yy * W + xx] = 1; }
  m.set(m2);
  const lab = new Int32Array(W * H); const sizes = []; let id = 0;
  for (let s = 0; s < W * H; s++) { if (!m[s] || lab[s]) continue; id++; let n = 0; const st = [s]; lab[s] = id;
    while (st.length) { const p = st.pop(); n++; const x = p % W, y = (p / W) | 0; for (const q of [x > 0 ? p - 1 : -1, x < W - 1 ? p + 1 : -1, y > 0 ? p - W : -1, y < H - 1 ? p + W : -1]) if (q >= 0 && m[q] && !lab[q]) { lab[q] = id; st.push(q); } }
    sizes.push(n); }
  const big = Math.max(0, ...sizes); return sizes.filter(n => n >= big * 0.08 && n >= 6).length;
}

export function checkPicture(img, an0) {
  const an = an0 || analyseImage(img); const items = []; const add = (level, id, text) => items.push({ level, id, text });
  let all = 0, all2 = 0, cnt = 0; for (let i = 0; i < img.w * img.h; i += 5) { const v = lum(img.data, i * 4); all += v; all2 += v * v; cnt++; } const whole = all / Math.max(1, cnt), spread = Math.sqrt(Math.max(0, all2 / Math.max(1, cnt) - whole * whole));
  if (!an.found) {
    add('warn', 'subject', 'No clear subject found against the background. A single object on a plain background works best.');
    if (whole < 45) add('warn', 'dark', `The picture is very dark (brightness ${whole.toFixed(0)} of 255). Shapes in dark areas are guessed.`);
    else if (whole > 225) add('warn', 'bright', `The picture is washed out (brightness ${whole.toFixed(0)} of 255): the object hardly stands out.`);
    return { an, items, sharp: null, brightness: +whole.toFixed(0) };
  }
  for (const n of an.notes || []) add(/cut off|small|busy|whole picture/i.test(n) ? 'warn' : 'info', /cut off/i.test(n) ? 'cutoff' : /small/i.test(n) ? 'small' : /busy|even/i.test(n) ? 'background' : 'subject', n);
  const b = an.bbox; const side = Math.max(b.x1 - b.x0 + 1, b.y1 - b.y0 + 1);
  if (!items.some(t => t.id === 'cutoff') && (b.x0 === 0 || b.y0 === 0 || b.x1 === img.w - 1 || b.y1 === img.h - 1) && an.area / (img.w * img.h) <= 0.92) add('warn', 'cutoff', 'The object touches the edge of the picture, so part of it may be missing. Leave a little space around it.');
  if (side < 200) add('warn', 'resolution', `The object is only ${side} pixels across. Use a picture where it is at least 400 pixels across for detail.`);
  const sharp = sharpness(img, b);
  if (sharp < 110) add('warn', 'blur', `The picture looks blurred (edge sharpness ${sharp.toFixed(0)} %). Blurry pictures lose small parts such as handles and ears.`);
  let L = 0, n = 0; for (let i = 0; i < img.w * img.h; i += 3) if (an.mask[i]) { L += lum(img.data, i * 4); n++; } L = n ? L / n : 128;
  const bgL = (([r, g2, b2]) => 0.299 * r + 0.587 * g2 + 0.114 * b2)(hexRGB(an.bg));
  if (L < 45) add('warn', 'dark', `The object is very dark (brightness ${L.toFixed(0)} of 255). Shapes in dark areas are guessed.`);
  else if (L > 222 && Math.abs(L - bgL) < 25) add('warn', 'bright', `The object is washed out (brightness ${L.toFixed(0)} of 255) and hardly differs from the background. Light it less or use a darker background.`);
  if (!items.some(t => t.id === 'bright') && whole > 225 && spread < 18) add('warn', 'bright', `The whole picture is washed out (brightness ${whole.toFixed(0)}, contrast ${spread.toFixed(0)}): details will be lost.`);
  const objs = objectCount(img, an.bg); if (objs > 1) add('warn', 'objects', `About ${objs} separate objects are in the picture. Image-to-3D makes one object; crop to the one you want.`);
  return { an, items, sharp: +sharp.toFixed(1), brightness: +L.toFixed(0), objects: objs };
}

// crop + centre + square + scale; returns a canvas-ready {w,h,data} and what was done
// cutout: send the picture with NEXORA's own object mask as transparency, so the AI service does not remove the
// background itself. Seen 26 Dec 2026: Stable Fast 3D's own background removal cut the white pot off a white planter on
// a light grey background, although NEXORA's mask had the whole pot. Edges get a 1-pixel soft border.
export function preparePicture(img, an, { size = 1024, margin = 0.12, cutout = false, recovered = null } = {}) {
  if (!an?.found) return { img, done: [] };
  // cut-out with thin parts recovered (recoverThinParts in nx-image.js); a low-contrast object is left to the AI service
  if (cutout && recovered) { if (recovered.lowContrast || recovered.unsure) cutout = false; else an = { ...an, mask: recovered.mask }; }
  const b = an.bbox; const bw = b.x1 - b.x0 + 1, bh = b.y1 - b.y0 + 1; const side = Math.round(Math.max(bw, bh) * (1 + 2 * margin));
  const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2; const k = size / side; const bg = hexRGB(an.bg); const transparent = img.data[3] < 128;
  const out = new Uint8ClampedArray(size * size * 4);
  // mask averaged over the 3 x 3 neighbourhood: 255 inside, 0 outside, in between on the edge
  const soft = (x, y) => { let n = 0, t = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= img.w || Y >= img.h) continue; t++; n += an.mask[Y * img.w + X] ? 1 : 0; } return Math.round(255 * n / t); };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const sx = Math.floor(cx - side / 2 + x / k), sy = Math.floor(cy - side / 2 + y / k); const o = (y * size + x) * 4;
    if (sx >= 0 && sy >= 0 && sx < img.w && sy < img.h) { const i = (sy * img.w + sx) * 4; out[o] = img.data[i]; out[o + 1] = img.data[i + 1]; out[o + 2] = img.data[i + 2]; out[o + 3] = cutout && an.mask ? Math.min(img.data[i + 3], soft(sx, sy)) : img.data[i + 3]; }
    else { out[o] = bg[0]; out[o + 1] = bg[1]; out[o + 2] = bg[2]; out[o + 3] = transparent || (cutout && an.mask) ? 0 : 255; }
  }
  const done = [`cropped around the object with a ${Math.round(margin * 100)} % margin`, `centred on a ${size} × ${size} square`];
  if (k > 1.05) done.push(`enlarged ${k.toFixed(1)}×`); else if (k < 0.95) done.push(`reduced to ${size} pixels`);
  if (side > Math.max(img.w, img.h)) done.push('background colour added around the edges');
  if (cutout && an.mask) done.push('background removed with NEXORA\'s own object outline (the AI service does not cut it again)');
  if (recovered?.added && cutout) done.push(`${recovered.pieces} thin part${recovered.pieces > 1 ? 's' : ''} kept that the outline first missed`);
  if (recovered?.lowContrast) done.push('the object is close to the background colour, so the AI service removes the background itself');
  else if (recovered?.unsure) done.push('thin parts close to the background colour make the outline unsure, so the AI service removes the background itself');
  return { img: { w: size, h: size, data: out }, done, scale: k };
}
