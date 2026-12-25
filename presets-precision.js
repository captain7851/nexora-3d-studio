// NEXORA workflow stage: precision generators for useful printed products — a storage box with a lid that really
// fits, a wall/shelf L-bracket with screw holes, and a compartment organiser tray. Every size is what you type in mm;
// they are NOT AI (labelled "Procedural / precision-generated"). `precisionWarnings(id, P)` lists what a 0.4 mm
// nozzle FDM printer would struggle with; the print check and the measured quality check still look at the geometry.

const BOX_CODE = `
const iw = P.innerW, id = P.innerD, ih = P.innerH, w = P.wall, f = P.floor, c = P.clearance;
if (!(iw > 0 && id > 0 && ih > 0 && w > 0 && f > 0)) throw new Error('Every size must be above 0 mm.');
const ow = iw + 2 * w, od = id + 2 * w, r = Math.max(0.01, Math.min(P.corner, ow / 2 - 0.5, od / 2 - 0.5)), ri = Math.max(0.01, r - w);
const outer = lib.extrude(lib.roundRect(ow, od, r), f + ih);
let box = outer.subtract(lib.extrude(lib.roundRect(iw, id, ri), ih + 1).translate([0, 0, f]));
// dividers across the width, as thick as the wall, full inside height
const n = Math.max(0, Math.min(8, Math.round(P.dividers || 0)));
for (let k = 1; k <= n; k++) { const x = -iw / 2 + (iw * k) / (n + 1); box = box.add(lib.box(w, id + 0.02, ih, false).translate([x - w / 2, -id / 2 - 0.01, f])); }
// lid: a plate the size of the box, with a lip that slides inside the walls (the clearance on every side)
const lipW = iw - 2 * c, lipD = id - 2 * c, lipH = Math.min(P.lipH, ih);
const plate = lib.extrude(lib.roundRect(ow, od, r), f);
const lipRing = lib.extrude(lib.roundRect(lipW, lipD, Math.max(0.01, ri - c)), lipH).subtract(lib.extrude(lib.roundRect(lipW - 2 * w, lipD - 2 * w, Math.max(0.01, ri - c - w)), lipH + 1).translate([0, 0, -0.5]));
let lid = plate.add(lipRing.translate([0, 0, f]));
lid = lid.translate([ow + 8, 0, 0]);
return lib.paint([[box, '#4f7cac', 'Box'], [lid, '#f2c14e', 'Lid']]);`;

const BRACKET_CODE = `
const A = P.legA, B = P.legB, W = P.width, T = P.thick, d = P.screwD, n = Math.max(1, Math.min(3, Math.round(P.holes)));
if (!(A > T && B > T && W > 0 && T > 0)) throw new Error('Each leg must be longer than the thickness.');
let br = lib.box(B, W, T, false).add(lib.box(T, W, A, false));
if (P.gusset !== 'none') { const g = Math.min(A, B) * 0.3, gt = Math.min(W * 0.3, T * 1.5); const tri = lib.poly([[T, T], [T + g, T], [T, T + g]]); br = br.add(lib.extrude(tri, gt).rotate([90, 0, 0]).translate([0, W / 2 + gt / 2, 0])); }
const head = P.countersink === 'yes' ? d * 2 : 0;
const hole = (len) => { let h = lib.cyl(len + 2, d / 2, d / 2, 48).translate([0, 0, -1]); if (head) h = h.add(lib.cyl(d / 2 + 0.01, d / 2, head / 2, 48).translate([0, 0, len - d / 2])); return h; };
// holes in the flat leg (vertical, countersunk from the top) and in the upright leg (horizontal, countersunk from the inside face)
const gfree = P.gusset !== 'none' ? Math.min(A, B) * 0.3 : 0;
// holes (or their countersinks) never run into each other or the leg end: at least 2 mm of material between them;
// if fewer fit than asked, only those are made (precisionWarnings says so)
const span = Math.max(head, d) + 2, edge = Math.max(head, d) / 2 + 2;
const spots = len => { const a = T + gfree + edge, b = len - edge; if (b < a) return []; const k = Math.min(n, 1 + Math.floor((b - a) / span)); return k === 1 ? [(a + b) / 2] : Array.from({ length: k }, (_, i) => a + (b - a) * i / (k - 1)); };
const xs = spots(B), zs = spots(A);
for (const x of xs) br = br.subtract(hole(T).translate([x, W / 2, 0]));
for (const z of zs) br = br.subtract(hole(T).rotate([0, 90, 0]).translate([0, W / 2, z]));
return lib.paint([[br, '#5d6d7e', 'Bracket']]);`;

const TRAY_CODE = `
const W = P.width, D = P.depth, H = P.height, w = P.wall, f = P.floor, nx = Math.max(1, Math.min(8, Math.round(P.cols))), ny = Math.max(1, Math.min(8, Math.round(P.rows)));
if (!(W > 0 && D > 0 && H > f && w > 0)) throw new Error('Every size must be above 0 mm and taller than the floor.');
const r = Math.max(0.01, Math.min(P.corner, W / 2 - 0.5, D / 2 - 0.5));
let tray = lib.extrude(lib.roundRect(W, D, r), H);
const cw = (W - (nx + 1) * w) / nx, cd = (D - (ny + 1) * w) / ny;
if (!(cw > 2 && cd > 2)) throw new Error('The compartments would be under 2 mm: fewer rows or columns, or a bigger tray.');
const cr = Math.max(0.01, Math.min(P.innerR, cw / 2 - 0.01, cd / 2 - 0.01));
for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
  const x = -W / 2 + w + cw / 2 + i * (cw + w), y = -D / 2 + w + cd / 2 + j * (cd + w);
  tray = tray.subtract(lib.extrude(lib.roundRect(cw, cd, cr), H).translate([x, y, f]));
}
return lib.paint([[tray, '#7fb069', 'Tray']]);`;

const P = (id, label, min, max, step, value, unit = 'mm', extra = {}) => ({ id, label, min, max, step, value, unit, ...extra });
const S = (id, label, options, value) => ({ id, label, type: 'select', options, value });
const make = (id, name, summary, code, params, colours, print) => ({ id, name, tag: 'Precision products', precision: true, method: 'Procedural / precision-generated', summary: summary + ' Every size is what you type in mm — precision-generated, not AI.', colours, params, print, code });

export const PRESETS_PRECISION = [
  make('box-with-lid', 'Storage box with lid (precision)', 'Box with a slide-in lid; the inside size is exact and the lid lip has a set gap so it fits.', BOX_CODE, [
    P('innerW', 'Inside width', 10, 240, 0.5, 80), P('innerD', 'Inside depth', 10, 240, 0.5, 60), P('innerH', 'Inside height', 5, 200, 0.5, 40),
    P('wall', 'Wall thickness', 0.8, 5, 0.1, 2), P('floor', 'Floor and lid thickness', 0.8, 5, 0.1, 1.6), P('corner', 'Corner radius (outside)', 0, 30, 0.5, 4),
    P('clearance', 'Lid gap on each side', 0.05, 1, 0.05, 0.25), P('lipH', 'Lid lip height', 2, 15, 0.5, 5), P('dividers', 'Dividers (0 = none)', 0, 8, 1, 0, ''),
  ], [['Box', '#4f7cac'], ['Lid', '#f2c14e']], { orientation: 'Box open side up; lid flat side down (both as placed)', supports: 'None', layer: '0.2 mm', infill: '15%', notes: 'The lid lip has the gap you set on every side. 0.2–0.3 mm fits most printers; tighter if your printer is very accurate.' }),
  make('l-bracket', 'L-bracket with screw holes (precision)', 'Shelf or corner bracket with countersunk screw holes in both legs and an optional gusset.', BRACKET_CODE, [
    P('legA', 'Upright leg length', 15, 200, 0.5, 50), P('legB', 'Flat leg length', 15, 200, 0.5, 50), P('width', 'Width', 8, 100, 0.5, 20), P('thick', 'Thickness', 2, 12, 0.1, 5),
    P('screwD', 'Screw hole diameter', 2, 8, 0.1, 4.5), P('holes', 'Holes per leg', 1, 3, 1, 2, ''), S('countersink', 'Countersunk holes', [['yes', 'Yes'], ['no', 'No']], 'yes'), S('gusset', 'Gusset (stiffening rib)', [['centre', 'Yes'], ['none', 'No']], 'centre'),
  ], [['Bracket', '#5d6d7e']], { orientation: 'On its side for strength across the bend (lay the outside face of a leg on the bed), or as placed', supports: 'None', layer: '0.2 mm', infill: '40% or more, 4 walls', notes: 'Holes are the size you set: 4.5 mm suits #8 / M4 wood screws.' }),
  make('organiser-tray', 'Organiser tray (precision)', 'Drawer or desk tray with a grid of equal compartments.', TRAY_CODE, [
    P('width', 'Outside width', 30, 250, 0.5, 150), P('depth', 'Outside depth', 30, 250, 0.5, 100), P('height', 'Height', 8, 120, 0.5, 30),
    P('cols', 'Columns', 1, 8, 1, 3, ''), P('rows', 'Rows', 1, 8, 1, 2, ''), P('wall', 'Wall thickness', 0.8, 5, 0.1, 1.6), P('floor', 'Floor thickness', 0.8, 5, 0.1, 1.2),
    P('corner', 'Outside corner radius', 0, 30, 0.5, 6), P('innerR', 'Compartment corner radius', 0, 20, 0.5, 4),
  ], [['Tray', '#7fb069']], { orientation: 'Open side up', supports: 'None', layer: '0.2 mm', infill: '15%', notes: 'Round compartment corners make coins and small parts easy to scoop out.' }),
];

export const PRECISION_RE = /\b(box with (a )?lid|storage box|lidded box|container with lid|l[- ]?bracket|shelf bracket|corner bracket|angle bracket|organi[sz]er tray|drawer organi[sz]er|desk organi[sz]er|compartment tray|divider tray)\b/i;
export function precisionPresetFor(text) {
  const t = String(text || '').toLowerCase();
  if (/bracket/.test(t)) return 'l-bracket';
  if (/organi[sz]er|compartment|divider tray|tray/.test(t)) return 'organiser-tray';
  if (/box|container/.test(t)) return 'box-with-lid';
  return null;
}
// sizes typed in words: "80 x 60 x 40", "80x60x40 mm", "inside 100 by 50 by 30"
export function sizesFrom(text) { const m = /(\d+(?:\.\d+)?)\s*(?:mm)?\s*(?:x|×|by)\s*(\d+(?:\.\d+)?)\s*(?:mm)?(?:\s*(?:x|×|by)\s*(\d+(?:\.\d+)?))?\s*(mm|cm)?/i.exec(String(text || '')); if (!m) return null; const k = /cm/i.test(m[4] || '') ? 10 : 1; return [m[1], m[2], m[3]].filter(Boolean).map(v => +v * k); }

export function precisionWarnings(id, P) {
  const w = []; const add = (level, text) => w.push({ level, text });
  if (P.wall != null && P.wall < 0.8) add('error', `Wall ${P.wall} mm is thinner than two nozzle lines (0.8 mm) and will not print.`);
  else if (P.wall != null && P.wall < 1.2) add('warn', `Wall ${P.wall} mm is only two nozzle lines; 1.6 mm or more is sturdier.`);
  if (P.floor != null && P.floor < 0.8) add('error', `Floor ${P.floor} mm is under 4 layers and will be see-through.`);
  if (id === 'box-with-lid') {
    if (P.clearance < 0.15) add('warn', `A ${P.clearance} mm lid gap is very tight; most printers need 0.2–0.3 mm or the lid will not go on.`);
    if (P.clearance > 0.5) add('warn', `A ${P.clearance} mm lid gap is loose; the lid will wobble.`);
    if (P.lipH > P.innerH) add('warn', 'The lid lip is taller than the inside height; it is shortened to fit.');
  }
  if (id === 'l-bracket') {
    if (P.thick < 3) add('warn', `${P.thick} mm is thin for a load-bearing bracket; 4–6 mm is stronger.`);
    if (P.screwD + 4 > P.width) add('error', `The ${P.screwD} mm hole leaves under 2 mm of material at each side of a ${P.width} mm wide bracket.`);
    if (P.countersink === 'yes' && P.screwD * 2 > P.width - 1) add('warn', 'The countersink is almost as wide as the bracket.');
    const head = P.countersink === 'yes' ? P.screwD * 2 : 0, span = Math.max(head, P.screwD) + 2, edge = Math.max(head, P.screwD) / 2 + 2, gfree = P.gusset !== 'none' ? Math.min(P.legA, P.legB) * 0.3 : 0;
    for (const [len, name] of [[P.legA, 'upright'], [P.legB, 'flat']]) { const room = len - P.thick - gfree - 2 * edge; const fit = room < 0 ? 0 : Math.min(P.holes, 1 + Math.floor(room / span)); if (fit < P.holes) add(fit ? 'warn' : 'error', `Only ${fit} of ${P.holes} holes fit on the ${name} leg (${len} mm) with 2 mm between them${P.gusset !== 'none' ? ' and the gusset' : ''}; make the leg longer or use fewer holes.`); }
  }
  if (id === 'organiser-tray') {
    const cw = (P.width - (P.cols + 1) * P.wall) / P.cols, cd = (P.depth - (P.rows + 1) * P.wall) / P.rows;
    if (cw < 8 || cd < 8) add(cw > 2 && cd > 2 ? 'warn' : 'error', `Compartments would be about ${cw.toFixed(1)} × ${cd.toFixed(1)} mm: hard to reach into.`);
  }
  return w;
}
