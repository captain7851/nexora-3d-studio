// NEXORA 3D STUDIO — depth from a side photo (pure functions, no DOM).
// One front photo cannot show how deep or thick a thing is, so picture-AI models guess it (26 Dec benchmark: median
// proportion error about 35 %, flat things 4-5 times too thick). A second photo taken straight from the side shows
// depth against height. NEXORA measures the outline of that photo and stretches ONLY the depth of the printable copy so
// that depth : height matches the photo. The original AI file is never changed.
// What it assumes, and says so: the camera is level and straight to the side, far enough away that near parts do not
// look bigger, and the whole object is in the picture. It cannot check these, so the result is labelled "measured from
// your side photo", never "exact". A typed real size always wins over the photo.

export const DEPTH_SOURCES = {
  ai: 'AI guess (not measured)',
  'side-photo': 'measured from your side photo',
  typed: 'typed by you',
  design: 'from your design (not AI)',
};

// depth : height of the subject in a side photo, from analyseImage's outline box
export function sideRatio(an) {
  if (!an || !an.found || !an.bbox) return null;
  const w = an.bbox.x1 - an.bbox.x0 + 1, h = an.bbox.y1 - an.bbox.y0 + 1;
  return h > 0 ? w / h : null;
}

// size = [width, height, depth] of the printable copy now (mm). side = analyseImage of the side photo.
// front (optional) = analyseImage of the front photo the AI used, to notice the same photo given twice.
export function depthPlan({ size, side, front = null, minPx = 40 }) {
  const notes = [];
  if (!Array.isArray(size) || size.length !== 3 || !size.every(v => v > 0)) return { ok: false, msg: 'Nothing visible to measure.' };
  if (!side || !side.found) return { ok: false, msg: 'No object stands out in the side photo. Use a plain wall, table or white sheet behind it.' };
  if (side.confidence === 'poor') return { ok: false, msg: 'The outline in the side photo is unsure: ' + (side.notes || []).join(' ') + ' Take it again on a plain background, or type the real depth.' };
  const bw = side.bbox.x1 - side.bbox.x0 + 1, bh = side.bbox.y1 - side.bbox.y0 + 1;
  // the long side must be big enough to measure; the thin side may be small (a flat keychain is thin from the side)
  if (Math.max(bw, bh) < 2 * minPx) return { ok: false, msg: 'The object is too small in the side photo to measure. Move closer or crop the picture.' };
  if (bw < 12) notes.push(`From the side the object is only ${bw} px deep in the photo, so one pixel changes the depth by about ${Math.round(100 / bw)} %. A closer photo, or the depth measured with a ruler, is more exact.`);
  const touches = [side.bbox.x0 === 0, side.bbox.y0 === 0, side.bbox.x1 === side.w - 1, side.bbox.y1 === side.h - 1].filter(Boolean).length;
  if (touches) return { ok: false, msg: 'The object touches the edge of the side photo, so part of it may be cut off. Step back so the whole object fits with a little space around it.' };
  const ratio = bw / bh; const [W, H, D] = size;
  if (front && front.found) {
    const fa = sideRatio(front);
    if (fa && Math.abs(fa - ratio) / fa < 0.03 && Math.abs(W / H - ratio) / ratio < 0.06) notes.push('The side photo has almost the same outline as the front photo. Check it really shows the side.');
  }
  const target = H * ratio; const k = target / D;
  if (!(k > 0.05 && k < 20)) return { ok: false, msg: `The side photo would change the depth ${k > 1 ? 'more than 20 times' : 'to less than a twentieth'}. That looks wrong: check the photo is from the side, or type the real depth.` };
  if (side.confidence === 'fair') notes.push('The outline was only fairly clear (' + (side.notes || []).join(' ') + ').');
  notes.push('This assumes the camera was level and straight to the side; a tilted or close-up photo makes the depth less accurate. Type the real depth if you can measure it.');
  return { ok: true, ratio, target, current: D, k, changePct: Math.round((k - 1) * 100), notes };
}

// which source the depth of an object now has, for the label and the production check
export function depthSource(gen, isAI) {
  if (!isAI) return 'design';
  const s = gen && gen.depth && gen.depth.source; return DEPTH_SOURCES[s] ? s : 'ai';
}
