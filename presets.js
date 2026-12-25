import { PRESETS_V17K } from './presets-v17k.js';
import { PRESETS_FLAT } from './presets-flat.js';
import { PRESETS_PRECISION } from './presets-precision.js';
// Ready-made designs. Each code string is the body of function (P, lib) and must return a Manifold.
export const PRESETS = [
  {
    id: 'heart-phone-stand', name: 'Heart phone stand', tag: 'Valentine',
    summary: 'Desk phone stand whose back brace is an open heart, with a front lip and a cable slot.',
    params: [
      { id: 'width', label: 'Width', min: 50, max: 110, step: 1, value: 72, unit: 'mm' },
      { id: 'angle', label: 'Lean angle', min: 55, max: 75, step: 1, value: 64, unit: '°' },
      { id: 'gap', label: 'Phone + case thickness', min: 8, max: 20, step: 0.5, value: 13, unit: 'mm' },
      { id: 'height', label: 'Back height', min: 60, max: 120, step: 1, value: 88, unit: 'mm' },
      { id: 'thick', label: 'Wall thickness', min: 3, max: 8, step: 0.5, value: 5, unit: 'mm' },
    ],
    print: { orientation: 'Print lying on its side (the heart window faces up) or standing as exported', supports: 'None', layer: '0.2 mm', infill: '15% gyroid', notes: '3 walls for strength.' },
    code: `
const T = P.thick, a = P.angle * Math.PI / 180, lip = 14;
const y0 = T + P.gap;                       // where the back rises from the base
const L = P.height / Math.sin(a);           // slab length
const D = y0 + Math.cos(a) * L + T * 1.6;   // base depth
const base = lib.rect(D, T, false);
const front = lib.rect(T, lip, false);
const slab = lib.rect(L, T, false).rotate(P.angle).translate([y0 + T / Math.sin(a), 0]);
// solid brace behind the slab
const topBack = [y0 + T / Math.sin(a) + Math.cos(a) * L, Math.sin(a) * L];
const brace = lib.poly([[y0 + T / Math.sin(a), 0], [D, 0], [D, T], topBack]);
const profile = lib.CS.union([base, front, slab, brace]);
// open heart window in the brace, shrunk until it keeps a solid frame around it
const hb = brace.bounds();
const frame = brace.offset(-P.thick * 0.8);
let hw = Math.min(hb.max[0] - hb.min[0], hb.max[1] - hb.min[1]) * 0.7, heart = null;
for (let i = 0; i < 30 && hw > 8; i++, hw *= 0.94) {
  const fb = frame.bounds();
  const c = [fb.min[0] + (fb.max[0] - fb.min[0]) * 0.62, fb.min[1] + (fb.max[1] - fb.min[1]) * 0.36];
  const h = lib.heart(hw).offset(2, 'Round').offset(-2, 'Round').translate(c);
  if (h.subtract(frame).area() < 0.01) { heart = h; break; }
}
let m = lib.sideExtrude(heart ? profile.subtract(heart) : profile, P.width);
// charging-cable slot through the lip
m = lib.sub(m, lib.box(14, T * 3, lip * 2).translate([0, 0, lip / 2 + T]));
return m;`
  },
  {
    id: 'twisted-heart-vase', name: 'Twisted heart vase', tag: 'Valentine',
    summary: 'A heart-shaped bud vase that twists and widens as it rises. Holds dried or faux flowers.',
    params: [
      { id: 'width', label: 'Base width', min: 40, max: 110, step: 1, value: 66, unit: 'mm' },
      { id: 'height', label: 'Height', min: 60, max: 220, step: 1, value: 140, unit: 'mm' },
      { id: 'twist', label: 'Twist', min: 0, max: 180, step: 5, value: 90, unit: '°' },
      { id: 'flare', label: 'Top flare', min: 0.8, max: 1.5, step: 0.05, value: 1.2, unit: '×' },
      { id: 'wall', label: 'Wall', min: 1.2, max: 4, step: 0.1, value: 2, unit: 'mm' },
    ],
    print: { orientation: 'Upright, as exported', supports: 'None', layer: '0.2 mm', infill: '15%', notes: 'Also prints in vase mode if you set 0 top layers and a thick line width.' },
    code: `
const outer = lib.heart(P.width);
const inner = outer.offset(-P.wall, 'Round');
const base = 2.4, k = 1.15;
const shell = lib.extrude(outer, P.height, { twist: P.twist, scaleTop: P.flare });
const hole = lib.extrude(inner, P.height * k, { twist: P.twist * k, scaleTop: 1 + (P.flare - 1) * k })
  .trimByPlane([0, 0, 1], base);
return lib.sub(shell, hole);`
  },
  {
    id: 'heart-tealight', name: 'Heart tealight holder', tag: 'Valentine',
    summary: 'Chunky heart with a pocket for a standard 38 mm tealight and small hearts pressed into the top.',
    params: [
      { id: 'width', label: 'Width', min: 70, max: 140, step: 1, value: 96, unit: 'mm' },
      { id: 'height', label: 'Height', min: 20, max: 45, step: 1, value: 28, unit: 'mm' },
      { id: 'pocket', label: 'Tealight diameter', min: 38, max: 42, step: 0.5, value: 39.5, unit: 'mm' },
      { id: 'hearts', label: 'Small hearts', min: 0, max: 10, step: 1, value: 6, unit: '' },
    ],
    print: { orientation: 'Upright, as exported', supports: 'None', layer: '0.2 mm', infill: '15%', notes: 'Use LED tealights with PLA. A real flame needs a metal cup tealight and an adult nearby.' },
    code: `
const h = lib.heart(P.width);
let m = lib.extrude(h, P.height, { scaleTop: 0.93, divisions: 8 });
const cy = -P.width * 0.04;
m = lib.sub(m, lib.cyl(30, P.pocket / 2, P.pocket / 2, 128).translate([0, cy, P.height - 17]));
const small = [];
for (let i = 0; i < P.hearts; i++) {
  const ang = Math.PI * (0.15 + 0.7 * (P.hearts === 1 ? 0.5 : i / (P.hearts - 1)));
  const r = P.pocket / 2 + 7;
  const x = Math.cos(ang) * r * 1.25, y = cy + Math.sin(ang) * r * 0.95;
  small.push(lib.extrude(lib.heart(7), 2).translate([x, y, P.height - 1.2]));
}
return lib.sub(m, small);`
  },
  {
    id: 'heart-dish', name: 'Heart ring dish', tag: 'Valentine',
    summary: 'Shallow heart trinket dish for rings and earrings, with a rounded rim.',
    params: [
      { id: 'width', label: 'Width', min: 60, max: 150, step: 1, value: 100, unit: 'mm' },
      { id: 'depth', label: 'Height', min: 10, max: 30, step: 1, value: 16, unit: 'mm' },
      { id: 'rim', label: 'Rim', min: 2, max: 6, step: 0.5, value: 3, unit: 'mm' },
    ],
    print: { orientation: 'Upright', supports: 'None', layer: '0.16 mm', infill: '15%', notes: '' },
    code: `
const h = lib.heart(P.width);
const outer = lib.extrude(h, P.depth, { scaleTop: 1.08, divisions: 6 });
const cavity = lib.extrude(h.offset(-P.rim, 'Round'), P.depth * 2, { scaleTop: 1 + 0.08 * 2, divisions: 6 })
  .trimByPlane([0, 0, 1], 2.4);
return lib.sub(outer, cavity);`
  },
  {
    id: 'heart-cookie-cutter', name: 'Heart cookie cutter', tag: 'Valentine',
    summary: 'Heart cookie cutter with a thin cutting edge and a wide comfortable rim.',
    params: [
      { id: 'width', label: 'Width', min: 40, max: 120, step: 1, value: 75, unit: 'mm' },
      { id: 'depth', label: 'Cutting depth', min: 10, max: 25, step: 1, value: 14, unit: 'mm' },
    ],
    print: { orientation: 'Rim down', supports: 'None', layer: '0.2 mm', infill: '100%', notes: 'Use food-safe filament and wash by hand. Say so honestly in the listing.' },
    code: `
const h = lib.heart(P.width);
const blade = lib.extrude(h.offset(1.6).subtract(h), P.depth);
const rim = lib.extrude(h.offset(5, 'Round').subtract(h), 2.4);
return lib.union(blade, rim);`
  },
  {
    id: 'ribbed-planter', name: 'Ribbed planter', tag: 'Home',
    summary: 'Round ribbed planter with a drainage hole. Swap the rib count for different looks.',
    params: [
      { id: 'dia', label: 'Diameter', min: 60, max: 180, step: 1, value: 100, unit: 'mm' },
      { id: 'height', label: 'Height', min: 50, max: 180, step: 1, value: 90, unit: 'mm' },
      { id: 'ribs', label: 'Ribs', min: 0, max: 48, step: 1, value: 24, unit: '' },
    ],
    print: { orientation: 'Upright', supports: 'None', layer: '0.2 mm', infill: '15%', notes: '' },
    code: `
const R = P.dia / 2;
let m = lib.lathe([[R * 0.78, 0], [R * 0.9, P.height * 0.4], [R, P.height]], { wall: 2.4, base: 3 });
if (P.ribs > 0) {
  const rib = lib.cyl(P.height - 3, 2.2, 2.2, 24).translate([R * 0.82, 0, 0]);
  const ribs = lib.around(rib, P.ribs).warp(v => { const r = Math.hypot(v[0], v[1]); const want = R * (0.78 + 0.22 * Math.min(1, v[2] / P.height)) - 0.6; const s = want / r; v[0] *= s; v[1] *= s; });
  m = lib.union(m, ribs);
}
return lib.sub(m, lib.cyl(10, 6, 6, 48).translate([0, 0, -1]));`
  },
  {
    id: 'bear-pen-cup', name: 'Bear pen cup', tag: 'Cute',
    summary: 'Round bear pen holder with ears and a little snout, made with smooth blended shapes.',
    params: [
      { id: 'dia', label: 'Diameter', min: 50, max: 90, step: 1, value: 66, unit: 'mm' },
      { id: 'height', label: 'Height', min: 60, max: 120, step: 1, value: 90, unit: 'mm' },
    ],
    print: { orientation: 'Upright', supports: 'None', layer: '0.2 mm', infill: '15%', notes: 'The ears may need a brim on small sizes.' },
    code: `
const r = P.dia / 2, H = P.height;
const parts = [
  { type: 'cylinder', c: [0, 0, H / 2], r: r, h: H, k: 0 },
  { type: 'ellipsoid', c: [r - 5, 0, H + 1], r: [r * 0.3, r * 0.2, r * 0.28] },
  { type: 'ellipsoid', c: [-(r - 5), 0, H + 1], r: [r * 0.3, r * 0.2, r * 0.28] },
  { type: 'ellipsoid', c: [0, -r * 0.92, H * 0.42], r: [r * 0.36, r * 0.2, r * 0.28], k: 3 },
  { type: 'cylinder', c: [0, 0, H / 2 + 2.8], r: r - 2.4, h: H, op: 'sub', k: 0 },
  { type: 'ellipsoid', c: [r * 0.34, -r * 0.97, H * 0.63], r: [r * 0.11, r * 0.08, r * 0.14], k: 1.2 },
  { type: 'ellipsoid', c: [-r * 0.34, -r * 0.97, H * 0.63], r: [r * 0.11, r * 0.08, r * 0.14], k: 1.2 },
  { type: 'ellipsoid', c: [0, -r * 1.1, H * 0.5], r: [r * 0.14, r * 0.09, r * 0.1], k: 1.2 },
  { type: 'sphere', c: [r - 5, -r * 0.16, H + 1.5], r: r * 0.15, op: 'sub', k: 1.5 },
  { type: 'sphere', c: [-(r - 5), -r * 0.16, H + 1.5], r: r * 0.15, op: 'sub', k: 1.5 },
  { type: 'sphere', c: [0, -r * 1.12, H * 0.36], r: r * 0.05, op: 'sub', k: 0.8 },
];
return lib.flatBottom(lib.blob(parts, { k: 4, res: 0.9 }), 0.4);`
  },
  {
    id: 'love-coaster', name: 'LOVE heart coaster', tag: 'Valentine',
    summary: 'Heart coaster with a raised rim and raised lettering. Change the word to anything short.',
    needsText: true,
    params: [
      { id: 'width', label: 'Width', min: 80, max: 130, step: 1, value: 104, unit: 'mm' },
      { id: 'word', label: 'Word', type: 'text', value: 'LOVE' },
    ],
    print: { orientation: 'Flat', supports: 'None', layer: '0.2 mm', infill: '20%', notes: 'Swap filament at the letter height for two colours.' },
    code: `
const h = lib.heart(P.width);
const plate = lib.extrude(h, 3.2);
const rim = lib.extrude(h.subtract(h.offset(-3, 'Round')), 5.6);
let word = lib.text(P.word, P.width * 0.17, { font: 'Fredoka', weight: 700 });
const b = word.bounds();
word = word.translate([-(b.min[0] + b.max[0]) / 2, -(b.min[1] + b.max[1]) / 2 + P.width * 0.06]);
return lib.union(plate, rim, lib.extrude(word, 1.6).translate([0, 0, 3.2]));`
  },
  {
    id: 'bow-ornament', name: 'Coquette bow ornament', tag: 'Valentine',
    summary: 'Flat coquette bow with a hanging hole. Works as a gift tag, ornament or keychain.',
    params: [
      { id: 'width', label: 'Width', min: 40, max: 140, step: 1, value: 80, unit: 'mm' },
      { id: 'thick', label: 'Thickness', min: 2.4, max: 8, step: 0.2, value: 4, unit: 'mm' },
    ],
    print: { orientation: 'Flat', supports: 'None', layer: '0.2 mm', infill: '100%', notes: 'Iron the top surface for a glossy finish.' },
    code: `
const bow = lib.bow(P.width);
const knotHole = lib.circle(Math.max(1.6, P.width * 0.025)).translate([0, P.width * 0.02]);
const body = lib.extrude(bow.subtract(knotHole), P.thick);
const relief = lib.extrude(bow.offset(-P.width * 0.03, 'Round').subtract(bow.offset(-P.width * 0.045, 'Round')), 0.8).translate([0, 0, P.thick]);
return lib.union(body, relief);`
  },
  {
    id: 'name-keychain', name: 'Name keychain', tag: 'Creative Lab',
    summary: 'Rounded name tag with a strong ring hole and raised letters. Change the name to anything short.',
    needsText: true,
    params: [
      { id: 'width', label: 'Width', min: 40, max: 90, step: 1, value: 62, unit: 'mm' },
      { id: 'thick', label: 'Thickness', min: 2.4, max: 5, step: 0.2, value: 3.2, unit: 'mm' },
      { id: 'word', label: 'Name', type: 'text', value: 'NEXORA' },
    ],
    print: { orientation: 'Flat', supports: 'None', layer: '0.2 mm', infill: '100%', notes: 'Swap filament at the letter height for two colours. 100% infill keeps the ring strong.' },
    code: `
const H = P.width * 0.36, hole = 3.2;
const tag = lib.roundRect(P.width, H, H * 0.32);
const lug = lib.circle(H * 0.3).translate([-P.width / 2, 0]);
let plate = tag.add(lug).subtract(lib.circle(hole).translate([-P.width / 2 - H * 0.04, 0]));
const body = lib.extrude(plate, P.thick);
const rim = lib.extrude(tag.subtract(tag.offset(-1.4, 'Round')), 0.8).translate([0, 0, P.thick]);
const parts = [body, rim];
if (String(P.word || '').trim()) {
  let word = lib.text(String(P.word).trim().slice(0, 12), H * 0.42, { font: 'Fredoka', weight: 700 });
  let b = word.bounds(); const room = P.width - 2 * H * 0.22;
  const k = Math.min(1, room / Math.max(1, b.max[0] - b.min[0])); word = word.scale([k, k]); b = word.bounds();
  word = word.translate([-(b.min[0] + b.max[0]) / 2 + H * 0.06, -(b.min[1] + b.max[1]) / 2]);
  parts.push(lib.extrude(word, 1.2).translate([0, 0, P.thick]));
}
return lib.union(...parts);`
  },
  {
    id: 'star-fridge-magnet', name: 'Star fridge magnet', tag: 'Creative Lab',
    summary: 'Puffy star with a heart in the middle and a round pocket underneath for a small disc magnet.',
    params: [
      { id: 'width', label: 'Width', min: 35, max: 80, step: 1, value: 50, unit: 'mm' },
      { id: 'magnet', label: 'Magnet diameter', min: 6, max: 15, step: 0.5, value: 10, unit: 'mm' },
      { id: 'mdepth', label: 'Magnet thickness', min: 1, max: 5, step: 0.5, value: 3, unit: 'mm' },
    ],
    print: { orientation: 'Flat, pocket on the bed', supports: 'None', layer: '0.16 mm', infill: '20%', notes: 'Glue the magnet into the pocket after printing (pocket is 0.2 mm wider than the magnet).' },
    code: `
const r = P.width / 2;
const star = lib.star(r, r * 0.52, 5).offset(r * 0.08, 'Round').offset(-r * 0.04, 'Round');
const base = lib.extrude(star, P.mdepth + 1.6, { scaleTop: 0.94 });
const puff = lib.extrude(star.offset(-r * 0.1, 'Round'), 1.4, { scaleTop: 0.9 }).translate([0, 0, P.mdepth + 1.6]);
const heart = lib.extrude(lib.heart(r * 0.55).translate([0, -r * 0.02]), 1.2).translate([0, 0, P.mdepth + 3.0]);
const pocket = lib.cyl(P.mdepth + 0.01, P.magnet / 2 + 0.1, P.magnet / 2 + 0.1, 64).translate([0, 0, -0.01]);
return lib.union(base, puff, heart).subtract(pocket);`
  },
  {
    id: 'diamond-lantern', name: 'Diamond lantern lamp', tag: 'Creative Lab',
    summary: 'Round lantern with rows of diamond windows that print without supports. For an LED tealight only.',
    params: [
      { id: 'dia', label: 'Diameter', min: 60, max: 130, step: 1, value: 84, unit: 'mm' },
      { id: 'height', label: 'Height', min: 70, max: 180, step: 1, value: 110, unit: 'mm' },
      { id: 'rows', label: 'Window rows', min: 2, max: 7, step: 1, value: 4 },
      { id: 'count', label: 'Windows per row', min: 6, max: 18, step: 1, value: 10 },
    ],
    print: { orientation: 'Upright', supports: 'None (diamond windows are 45°)', layer: '0.2 mm', infill: '15%', notes: 'Use an LED tealight only. Never a real flame.' },
    code: `
const R = P.dia / 2, wall = 2.4, base = 3;
const shell = lib.lathe([[R, 0], [R, P.height * 0.12], [R * 0.96, P.height * 0.88], [R * 0.9, P.height]], { wall, base, segs: 128 });
const band0 = P.height * 0.2, band1 = P.height * 0.84, rowH = (band1 - band0) / P.rows;
const s = Math.min(rowH * 0.42, (2 * Math.PI * R / P.count) * 0.38);
const cutters = [];
for (let j = 0; j < P.rows; j++) {
  const z = band0 + rowH * (j + 0.5), off = (j % 2) * 0.5;
  for (let i = 0; i < P.count; i++) {
    const a = (i + off) / P.count * 360;
    cutters.push(lib.box(s, R, s).rotate([0, 45, 0]).translate([0, R, z]).rotate([0, 0, a]));
  }
}
return shell.subtract(lib.union(...cutters));`
  },
  {
    id: 'mx-keycap', name: 'Heart keycap (MX)', tag: 'Creative Lab',
    summary: 'Keycap for Cherry MX style switches with a cross stem and a heart engraved in the top.',
    params: [
      { id: 'units', label: 'Width (keys)', min: 1, max: 2.25, step: 0.25, value: 1, unit: 'u' },
      { id: 'height', label: 'Height', min: 6, max: 11, step: 0.5, value: 8, unit: 'mm' },
      { id: 'fit', label: 'Stem fit (bigger is looser)', min: 0, max: 0.3, step: 0.05, value: 0.1, unit: 'mm' },
    ],
    print: { orientation: 'Upside down (top on the bed, as built)', supports: 'None', layer: '0.12 mm', infill: '100%', notes: 'The cross stem has thin walls by its standard design (about 0.7 mm), so the print check warns about them. Use a 0.2 mm nozzle or a resin printer, and test the stem fit with one cap first.' },
    code: `
const w = 18.2 * P.units - 0.8, d = 17.4, top = 1.4;
const outer = lib.extrude(lib.roundRect(w - 5, d - 5, 2.2), P.height, { scaleTop: [w / (w - 5), d / (d - 5)] });
const inner = lib.extrude(lib.roundRect(w - 7.4, d - 7.4, 1.4), P.height - top + 0.01, { scaleTop: [(w - 2.4) / (w - 7.4), (d - 2.4) / (d - 7.4)] }).translate([0, 0, top]);
let cap = outer.subtract(inner);
const stem = lib.cyl(P.height - 0.6, 2.75, 2.75, 48).subtract(lib.union(lib.box(4.1 + P.fit, 1.25 + P.fit, 20), lib.box(1.25 + P.fit, 4.1 + P.fit, 20)).translate([0, 0, P.height - 4.2 + 10]));
cap = lib.union(cap, stem);
const heart = lib.extrude(lib.heart(8).mirror([0, 1]), 0.61).translate([0, 0, -0.01]);
return cap.subtract(heart);`
  },
  {
    id: 'fidget-spinner', name: 'Flower fidget spinner', tag: 'Creative Lab',
    summary: 'Three-petal spinner with a smooth round outline. Takes a standard 608 skateboard bearing (22 mm) in the middle.',
    params: [
      { id: 'reach', label: 'Petal reach', min: 24, max: 40, step: 1, value: 30, unit: 'mm' },
      { id: 'thick', label: 'Thickness', min: 7, max: 9, step: 0.5, value: 7, unit: 'mm' },
      { id: 'bore', label: 'Bearing hole', min: 21.8, max: 22.4, step: 0.05, value: 22.1, unit: 'mm' },
    ],
    print: { orientation: 'Flat', supports: 'None', layer: '0.2 mm', infill: '30%', notes: 'Press in one 608 bearing (not included). The petal holes take more bearings or coins for extra spin.' },
    code: `
const hub = lib.circle(P.bore / 2 + 4.5, 128);
const petals = [0, 120, 240].map(a => lib.circle(13.5, 96).translate([P.reach * Math.cos(a * Math.PI / 180), P.reach * Math.sin(a * Math.PI / 180)]));
let shape = hub; for (const p of petals) shape = shape.add(p);
for (const a of [0, 120, 240]) shape = shape.add(lib.rect(P.reach, 16).translate([P.reach / 2, 0]).rotate(a));
shape = shape.offset(5, 'Round').offset(-5, 'Round');
let cut = lib.circle(P.bore / 2, 128);
for (const a of [0, 120, 240]) cut = cut.add(lib.circle(P.bore / 2, 128).translate([P.reach * Math.cos(a * Math.PI / 180), P.reach * Math.sin(a * Math.PI / 180)]));
const body = lib.extrude(shape.subtract(cut), P.thick);
return body;`
  },
  {
    id: 'figure-stand', name: 'Figure display base', tag: 'Creative Lab',
    summary: 'Round stepped base with a name plate front edge for showing off a printed figure.',
    needsText: true,
    params: [
      { id: 'dia', label: 'Diameter', min: 40, max: 120, step: 1, value: 70, unit: 'mm' },
      { id: 'height', label: 'Height', min: 6, max: 20, step: 1, value: 10, unit: 'mm' },
      { id: 'word', label: 'Name on the front', type: 'text', value: 'HERO' },
    ],
    print: { orientation: 'Flat', supports: 'None', layer: '0.2 mm', infill: '15%', notes: 'Glue the figure on top, or place it in the shallow ring.' },
    code: `
const R = P.dia / 2, h = P.height, flatY = -R * 0.8;
const step1 = lib.cyl(h * 0.55, R, R * 0.97, 128);
const step2 = lib.cyl(h * 0.45, R * 0.86, R * 0.82, 128).translate([0, 0, h * 0.55]);
const ring = lib.cyl(0.8, R * 0.62, R * 0.62, 96).subtract(lib.cyl(1, R * 0.56, R * 0.56, 96).translate([0, 0, -0.1])).translate([0, 0, h]);
const keep = lib.box(4 * R, 4 * R, 4 * h, false).translate([-2 * R, flatY, -h]);
const parts = [lib.union(step1, step2).intersect(keep), ring];
if (String(P.word || '').trim()) {
  let word = lib.text(String(P.word).trim().slice(0, 10), h * 0.34, { font: 'Fredoka', weight: 700 });
  let b = word.bounds(); const k = Math.min(1, R * 1.0 / Math.max(1, b.max[0] - b.min[0])); word = word.scale([k, k]); b = word.bounds();
  word = word.translate([-(b.min[0] + b.max[0]) / 2, -(b.min[1] + b.max[1]) / 2]);
  parts.push(lib.extrude(word, 1.0).rotate([90, 0, 0]).translate([0, flatY + 0.01, h * 0.275]));
}
return lib.union(...parts);`
  },
  ...PRESETS_V17K,
  ...PRESETS_FLAT,
  ...PRESETS_PRECISION,
];
