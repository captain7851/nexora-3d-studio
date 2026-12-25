// NEXORA 3D STUDIO G2-K/P1: precision maker for flat products — keychains, coasters, plant labels, nameplates and
// flat tags. These are built from exact 2D outlines and a set thickness, so sizes are what you type in mm. They are
// NOT AI: every one is labelled "Procedural / precision-generated". Single-picture AI guesses depth, and on the
// benchmark it made flat objects far too thick (docs/G2K-BENCHMARK-SF3D.md), so flat products are made here instead.
//
// One generator serves all five. It returns two colour parts: the plate ("Base") and the text + border ("Detail").
// `flatWarnings(P)` lists the size problems a printer would hit (thin plate, tiny hole, small letters…). It is plain
// arithmetic on the settings; the app's print check still checks the real geometry afterwards.

export const FLAT_SHAPES = [['rounded', 'Rounded rectangle'], ['pill', 'Pill (round ends)'], ['round', 'Circle / oval'], ['hex', 'Hexagon'], ['heart', 'Heart'], ['stake', 'Garden stake']];
export const FLAT_HOLES = [['none', 'No hole'], ['left', 'Ring hole on a tab, left'], ['top', 'Ring hole on a tab, top'], ['inside-left', 'Hole inside the plate, left'], ['corners', 'Two screw holes (left and right)']];
export const FLAT_CUTOUTS = [['none', 'None'], ['heart', 'Heart window'], ['star', 'Star window'], ['circle', 'Round window']];

const FLAT_CODE = `
const W = P.width, H = P.height, T = P.thick, D = P.detailH, B = P.border;
if (!(W > 0 && H > 0 && T > 0)) throw new Error('Width, height and thickness must be above 0 mm.');
const centre = s => { const b = s.bounds(); return s.translate([-(b.min[0] + b.max[0]) / 2, -(b.min[1] + b.max[1]) / 2]); };
const open2D = (cs, r) => cs.offset(-r, 'Round', 2, 24).offset(r, 'Round', 2, 24);
const fitBox = (s, w, h) => { s = centre(s); const b = s.bounds(); return s.scale([w / (b.max[0] - b.min[0]), h / (b.max[1] - b.min[1])]); };
// 1. the outline
let plate, textBox = { x: 0, y: 0, w: W, h: H };
const shape = P.shape;
if (shape === 'round') { plate = lib.ellipse(W / 2, H / 2, 128); textBox = { x: 0, y: 0, w: W * 0.72, h: H * 0.62 }; }
else if (shape === 'pill') { plate = lib.roundRect(W, H, H / 2 - 0.01); textBox = { x: 0, y: 0, w: W - H * 0.7, h: H }; }
else if (shape === 'hex') { plate = fitBox(lib.circle(1, 6), W, H); textBox = { x: 0, y: 0, w: W * 0.66, h: H * 0.7 }; }
else if (shape === 'heart') { plate = fitBox(lib.heart(W), W, H); textBox = { x: 0, y: H * 0.12, w: W * 0.6, h: H * 0.4 }; }
else if (shape === 'stake') {
  const head = Math.min(W * 0.62, W - 20); const label = lib.roundRect(head, H, Math.min(P.corner, H / 2 - 0.01)).translate([-(W - head) / 2, 0]);
  const x0 = -W / 2 + head - 4, sw = Math.max(3, H * 0.3);
  const stake = lib.poly([[x0, sw], [W / 2 - 1.5, 0.9], [W / 2, 0], [W / 2 - 1.5, -0.9], [x0, -sw]]);
  plate = label.add(stake); textBox = { x: -(W - head) / 2, y: 0, w: head, h: H };
} else { plate = lib.roundRect(W, H, Math.max(0.01, Math.min(P.corner, Math.min(W, H) / 2 - 0.01))); }
// 2. holes
const hr = P.holeD / 2, ringWall = Math.max(2.4, P.holeD * 0.45);
if (P.hole === 'left' && shape !== 'stake') { const cx = -W / 2 - hr * 0.2; plate = plate.add(lib.circle(hr + ringWall, 64).translate([cx, 0])).subtract(lib.circle(hr, 64).translate([cx, 0])); }
else if (P.hole === 'top' && shape !== 'stake') { const cy = H / 2 + hr * 0.2; plate = plate.add(lib.circle(hr + ringWall, 64).translate([0, cy])).subtract(lib.circle(hr, 64).translate([0, cy])); }
else if (P.hole === 'inside-left' && shape !== 'stake') { const cx = textBox.x - textBox.w / 2 + hr + Math.max(2.5, B + 1.5); plate = plate.subtract(lib.circle(hr, 64).translate([cx, 0])); textBox = Object.assign({}, textBox, { x: textBox.x + (hr * 2 + 3) / 2, w: textBox.w - (hr * 2 + 3) }); }
else if (P.hole === 'corners' && shape !== 'stake') { const cx = textBox.w / 2 - hr - Math.max(3, B + 2); for (const s of [-1, 1]) plate = plate.subtract(lib.circle(hr, 64).translate([textBox.x + s * cx, 0])); textBox = Object.assign({}, textBox, { w: textBox.w - 2 * (hr * 2 + 4) }); }
// 3. a decorative window cut through the plate (right side when there is text, centre when there is none)
const words = [String(P.word || '').trim().slice(0, 24), String(P.word2 || '').trim().slice(0, 24)].filter(Boolean);
if (P.cutout && P.cutout !== 'none') {
  const cs = Math.min(textBox.h * 0.55, textBox.w * 0.3); const cx = words.length ? textBox.x + textBox.w / 2 - cs * 0.65 - Math.max(2, B + 1.5) : textBox.x;
  const win = P.cutout === 'heart' ? lib.heart(cs) : P.cutout === 'star' ? lib.star(cs * 0.55, cs * 0.25, 5) : lib.circle(cs * 0.42, 64);
  plate = plate.subtract(win.translate([cx, textBox.y])); if (words.length) textBox = Object.assign({}, textBox, { x: textBox.x - (cs * 1.3) / 2, w: textBox.w - cs * 1.3 });
}
const margin = Math.max(2.5, B + 1.5); const inner = plate.offset(-margin, 'Round');
// 4. text: fitted inside the text box, one or two lines, never bigger than the chosen letter height
let letters = null;
if (words.length) {
  // the setting is the height of a capital letter (font size is not the same thing), so scale by a measured 'H'
  const hb = lib.text('H', P.textH, { font: P.font || 'Fredoka', weight: 700 }).bounds(); const capK = P.textH / Math.max(0.01, hb.max[1] - hb.min[1]);
  const lines = words.map(w => lib.text(w, P.textH, { font: P.font || 'Fredoka', weight: 700 }).scale([capK, capK]));
  const gap = P.textH * 0.25; const sizes = lines.map(l => { const b = l.bounds(); return [b.max[0] - b.min[0], b.max[1] - b.min[1]]; });
  const totalH = sizes.reduce((s, z) => s + z[1], 0) + gap * (lines.length - 1), maxW = Math.max(...sizes.map(z => z[0]));
  const k = Math.min(1, (textBox.w - 2 * margin) / Math.max(1, maxW), (textBox.h - 2 * margin) / Math.max(1, totalH));
  if (!(k > 0)) throw new Error('There is no room for text: make the plate bigger, the hole smaller or remove the window.');
  let y = textBox.y + (totalH * k) / 2; const placed = [];
  lines.forEach((l, i) => { const b = l.bounds(); const h = sizes[i][1] * k; y -= h; placed.push(l.scale([k, k]).translate([textBox.x - ((b.min[0] + b.max[0]) / 2) * k, y - b.min[1] * k])); y -= gap * k; });
  letters = open2D(placed.reduce((a, b) => a.add(b)).intersect(inner), 0.2); // drops pixel slivers thinner than 0.4 mm
}
// 5. solids: raised detail sits on top; inlaid detail is flush and fills a matching pocket
// opening (shrink then grow back) removes knife-thin wedges: where a ring tab meets the plate the border would
// otherwise end in a 0.05 mm sliver that prints as a broken spike (found by the G3 quality check)
const rim = B > 0 ? open2D(plate.subtract(plate.offset(-B, 'Round')), Math.min(0.4, B * 0.45)) : null;
const detail2D = [letters, rim].filter(Boolean);
if (!detail2D.length) throw new Error('Add some text or a border: the second colour needs something to show.');
const d2 = detail2D.reduce((a, b) => a.add(b));
let base, detail;
if (P.textMode === 'inlay') { const depth = Math.min(D, T - 0.6); detail = lib.extrude(d2, depth).translate([0, 0, T - depth]); base = lib.extrude(plate, T).subtract(detail); }
else { base = lib.extrude(plate, T); detail = lib.extrude(d2, D).translate([0, 0, T]); }
return lib.paint([[base, P.baseColor || '#f2f2f2', 'Base'], [detail, P.detailColor || '#222222', 'Text and border']]);`;

const common = (o) => [
  { id: 'shape', label: 'Shape', type: 'select', options: FLAT_SHAPES, value: o.shape },
  { id: 'width', label: 'Width', min: 15, max: 250, step: 0.5, value: o.width, unit: 'mm' },
  { id: 'height', label: 'Height', min: 8, max: 200, step: 0.5, value: o.height, unit: 'mm' },
  { id: 'thick', label: 'Plate thickness', min: 1, max: 10, step: 0.1, value: o.thick, unit: 'mm' },
  { id: 'corner', label: 'Corner radius', min: 0, max: 50, step: 0.5, value: o.corner, unit: 'mm' },
  { id: 'hole', label: 'Hole', type: 'select', options: FLAT_HOLES, value: o.hole },
  { id: 'holeD', label: 'Hole diameter', min: 2, max: 12, step: 0.1, value: o.holeD, unit: 'mm' },
  { id: 'border', label: 'Border width (0 = none)', min: 0, max: 6, step: 0.1, value: o.border, unit: 'mm' },
  { id: 'cutout', label: 'Window cut through', type: 'select', options: FLAT_CUTOUTS, value: o.cutout || 'none' },
  { id: 'word', label: 'Text', type: 'text', value: o.word },
  { id: 'word2', label: 'Second line (optional)', type: 'text', value: o.word2 || '' },
  { id: 'textH', label: 'Capital letter height (shrinks to fit)', min: 3, max: 40, step: 0.5, value: o.textH, unit: 'mm' },
  { id: 'textMode', label: 'Text style', type: 'select', options: [['raised', 'Raised (on top)'], ['inlay', 'Inlaid flush (second colour)']], value: o.textMode },
  { id: 'detailH', label: 'Raised height / inlay depth', min: 0.4, max: 3, step: 0.1, value: o.detailH, unit: 'mm' },
];

const make = (id, name, summary, defaults, colours, notes) => ({
  id, name, tag: 'Flat products', flat: true, method: 'Procedural / precision-generated',
  summary: summary + ' Made from exact outlines and sizes in mm — precision-generated, not AI.',
  needsText: true, colours, params: common(defaults),
  print: { orientation: 'Flat', supports: 'None', layer: '0.2 mm', infill: '100%', notes },
  code: FLAT_CODE.replace("P.baseColor || '#f2f2f2'", `'${colours[0][1]}'`).replace("P.detailColor || '#222222'", `'${colours[1][1]}'`),
});

export const PRESETS_FLAT = [
  make('flat-keychain', 'Keychain (precision)', 'Name keychain with a strong ring tab.',
    { shape: 'rounded', width: 60, height: 22, thick: 3, corner: 6, hole: 'left', holeD: 4.5, border: 1.2, word: 'NEXORA', textH: 11, textMode: 'raised', detailH: 1 },
    [['Base', '#e8508a'], ['Text and border', '#fff4f8']], 'Print flat. Swap filament at the plate thickness (or use the painted 3MF) for two colours. 100% infill keeps the ring tab strong.'),
  make('flat-coaster', 'Coaster (precision)', 'Round drink coaster with a flush inlaid word and rim, so glasses stand level.',
    { shape: 'round', width: 95, height: 95, thick: 4, corner: 0, hole: 'none', holeD: 4, border: 2.5, word: 'HOME', textH: 16, textMode: 'inlay', detailH: 0.8 },
    [['Base', '#2f6f73'], ['Text and border', '#f4efe2']], 'Inlaid detail is flush: change colour at the layer listed in the slicer, or print the painted 3MF on a multi-colour printer.'),
  make('flat-plant-label', 'Plant label (precision)', 'Garden stake with the plant name inlaid flush.',
    { shape: 'stake', width: 110, height: 22, thick: 2.4, corner: 4, hole: 'none', holeD: 4, border: 0, word: 'Basil', textH: 12, textMode: 'inlay', detailH: 0.8 },
    [['Base', '#3f8f4a'], ['Text and border', '#f4efe2']], 'PETG lasts longest outdoors. The pointed end goes into the soil.'),
  make('flat-nameplate', 'Nameplate (precision)', 'Door or desk nameplate with two screw holes and two lines of text.',
    { shape: 'rounded', width: 150, height: 50, thick: 4, corner: 5, hole: 'corners', holeD: 4, border: 1.5, word: 'Dr. Shahid', word2: 'Room 12', textH: 14, textMode: 'raised', detailH: 1.2 },
    [['Base', '#1f2a44'], ['Text and border', '#d9b45a']], 'Countersunk screws up to the hole size. Raised text: swap filament at the plate thickness.'),
  make('flat-tag', 'Flat gift tag (precision)', 'Heart-shaped gift tag with a ring hole and a window.',
    { shape: 'heart', width: 55, height: 50, thick: 2.4, corner: 0, hole: 'top', holeD: 3.5, border: 1.2, word: 'Love', textH: 9, textMode: 'raised', detailH: 0.8, cutout: 'none' },
    [['Base', '#c9302c'], ['Text and border', '#fff1e6']], 'Thread ribbon through the ring hole.'),
];

// size problems a typical 0.4 mm nozzle FDM printer would hit. level: 'error' = will very likely fail, 'warn' = risky
export function flatWarnings(P) {
  const w = []; const add = (level, text) => w.push({ level, text });
  const minSide = Math.min(P.width, P.height);
  if (P.thick < 1.2) add('error', `Plate ${P.thick} mm is too thin to hold together; use at least 1.6 mm.`);
  else if (P.thick < 2) add('warn', `Plate ${P.thick} mm bends easily; 2–3 mm is stronger for tags and keychains.`);
  if (P.border > 0 && P.border < 0.8) add('error', `Border ${P.border} mm is thinner than two nozzle lines (0.8 mm) and will not print.`);
  else if (P.border > 0 && P.border < 1.2) add('warn', `Border ${P.border} mm is only 2 nozzle lines; 1.2 mm or more prints cleaner.`);
  if (P.hole !== 'none' && P.shape !== 'stake') {
    if (P.holeD < 3) add('warn', `A ${P.holeD} mm hole is too small for most key rings (use 4–5 mm).`);
    if ((P.hole === 'inside-left' || P.hole === 'corners') && P.holeD + 5 > minSide) add('error', `The ${P.holeD} mm hole leaves less than 2.5 mm of plate around it.`);
  }
  if (P.textMode === 'inlay' && P.detailH > P.thick - 0.6) add('warn', `Inlay depth is limited to ${(P.thick - 0.6).toFixed(1)} mm so at least 0.6 mm of plate stays under the letters.`);
  if (P.textMode === 'raised' && P.detailH < 0.6) add('warn', `Raised detail ${P.detailH} mm is only 2–3 layers high and may be hard to see.`);
  const words = [P.word, P.word2].map(s => String(s || '').trim()).filter(Boolean);
  if (words.length) {
    // measured with the Fredoka font: a capital is about as wide as it is tall, a small letter about 0.65 of that
    const widthOf = s => [...s].reduce((a, c) => a + (c === ' ' ? 0.35 : /[A-Z0-9]/.test(c) ? 1.0 : 0.65), 0);
    const widest = Math.max(...words.map(widthOf)); const room = P.width * (P.shape === 'round' ? 0.72 : P.shape === 'stake' ? 0.55 : 0.8) - 2 * Math.max(2.5, (P.border || 0) + 1.5);
    const est = Math.min(P.textH, room / Math.max(0.5, widest), (minSide * 0.8 - 2 * Math.max(2.5, (P.border || 0) + 1.5)) / words.length);
    if (est < 3) add('error', `Letters will be about ${est.toFixed(1)} mm tall: too small to print readably. Shorten the text or enlarge the plate.`);
    else if (est < 5) add('warn', `Letters will be about ${est.toFixed(1)} mm tall; under 5 mm the thin strokes may blur with a 0.4 mm nozzle.`);
  } else if (!(P.border > 0)) add('error', 'Add text or a border: the second colour needs something to show.');
  if (P.shape === 'stake' && P.width < 60) add('warn', 'A stake under 60 mm long will not stand firmly in soil.');
  return w;
}

// words that mean a flat product, for routing a typed request to this maker instead of single-picture AI
export const FLAT_RE = /\b(key ?chains?|key ?rings?|key ?tags?|coasters?|plant (?:labels?|tags?|markers?|stakes?)|garden (?:labels?|markers?)|name ?plates?|name ?tags?|door (?:signs?|plates?)|desk (?:signs?|plates?)|gift tags?|luggage tags?|bag tags?|pet tags?|dog tags?|bookmarks?|badges?|flat (?:tags?|signs?|labels?))\b/i;
export function flatPresetFor(text) {
  const t = String(text || '').toLowerCase();
  if (/coaster/.test(t)) return 'flat-coaster';
  if (/plant|garden/.test(t)) return 'flat-plant-label';
  if (/name ?plate|door|desk/.test(t)) return 'flat-nameplate';
  if (/gift|luggage|bag|pet|dog|bookmark|badge|flat/.test(t)) return 'flat-tag';
  return 'flat-keychain';
}
