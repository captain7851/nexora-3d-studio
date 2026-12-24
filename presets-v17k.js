// NEXORA 3D STUDIO v17k.1: four product templates built for the 5-product benchmark (tests/product-benchmarks).
// Each is designed for FDM printing first: flat bases, domes instead of undersides, real clearances, sizes in mm.
// Each code string is the body of function (P, lib) and returns a Manifold (lib.paint for colours). `colours` lists the
// lib.paint parts in the same order, so the app makes one coloured part per entry (see addPreset in app.js).
export const PRESETS_V17K = [
  {
    id: 'ladybug-glass-marker', name: 'Ladybug glass marker', tag: 'Party',
    colours: [['Shell', '#d62839'], ['Head and spots', '#1c1717'], ['Eyes', '#f7f5f0'], ['Pupils', '#151111']],
    summary: 'Lucky ladybug that sits on the rim of a glass: domed red shell with 7 raised spots and a wing line, black head, white eyes and antennae. A slot underneath slides onto the glass rim.',
    params: [
      { id: 'length', label: 'Length', min: 28, max: 50, step: 0.5, value: 35, unit: 'mm' },
      { id: 'slot', label: 'Rim slot width', min: 2, max: 5, step: 0.1, value: 3.4, unit: 'mm' },
      { id: 'slotDepth', label: 'Rim slot depth (to the roof point)', min: 4, max: 10, step: 0.5, value: 7, unit: 'mm' },
    ],
    print: { orientation: 'Flat side down, as shown', supports: 'None', layer: '0.12 to 0.2 mm', infill: '15%', notes: 'Colours: red shell, black head and spots, white eyes (painted 3MF or filament swaps). Fits glass rims up to the slot width.' },
    code: `
const k = P.length / 35, red = '#d62839', black = '#1c1717', white = '#f7f5f0';
const bx = -2.5 * k, rx = 15 * k, ry = 15.1 * k, rz = 16 * k; // 15.1: the faceted dome still measures 30 mm across
const half = m => m.trimByPlane([0, 0, 1], 0);
const shell = half(lib.ellipsoid(rx, ry, rz, 128).translate([bx, 0, 0]));
// wing line: 0.9 mm wide, 0.8 mm deep along the top of the shell
const inner = lib.ellipsoid(rx - 0.8, ry - 0.8, rz - 0.8, 128).translate([bx, 0, 0]);
const groove = lib.box(2 * rx + 2, 0.9, rz + 2, false).translate([bx - rx - 1, -0.45, 0]).subtract(inner);
// 7 raised spots, each standing 0.8 mm proud of the shell
const sp = (u, v, r) => { const x = bx + u * rx, y = v * ry; const zz = rz * Math.sqrt(Math.max(0, 1 - u * u - v * v));
  const n = [u / rx, v / ry, (zz / rz) / rz]; const l = Math.hypot(...n); const d = r - 0.8;
  return lib.sphere(r, 48).translate([x - n[0] / l * d, y - n[1] / l * d, zz - n[2] / l * d]); };
const spots = lib.union(sp(0.42, 0, 3.4 * k), sp(0.05, 0.45, 3.2 * k), sp(0.05, -0.45, 3.2 * k), sp(-0.35, 0.32, 3 * k), sp(-0.35, -0.32, 3 * k), sp(-0.68, 0.18, 2.6 * k), sp(-0.68, -0.18, 2.6 * k));
const head = half(lib.ellipsoid(6.8 * k, 8.5 * k, 10.5 * k, 96).translate([10.7 * k, 0, 0]));
const eye = s => lib.sphere(2.4 * k, 40).translate([14.7 * k, s * 3.6 * k, 6 * k]);
const pupil = s => lib.sphere(1.2 * k, 32).translate([16.2 * k, s * 3.9 * k, 6.2 * k]);
// antennae: thin stems with teardrop tips (no ball overhang)
const ant = s => lib.union(lib.hull(lib.sphere(0.75 * k, 16).translate([13.5 * k, s * 2.5 * k, 9 * k]), lib.sphere(0.75 * k, 16).translate([15.2 * k, s * 5.2 * k, 21.4 * k])),
  lib.hull(lib.sphere(0.75 * k, 16).translate([15.2 * k, s * 5.2 * k, 21.4 * k]), lib.sphere(1.8 * k, 24).translate([15.5 * k, s * 5.5 * k, 25 * k - 1.8 * k])));
// rim slot with a 51° pointed roof (like a teardrop hole), so its ceiling prints without supports
const hw = P.slot / 2, straight = Math.max(1, P.slotDepth - hw);
const slot = lib.sideExtrude(lib.poly([[-hw, -1], [hw, -1], [hw, straight], [0, straight + hw * 1.25], [-hw, straight]]), 4 * ry).rotate([0, 0, 90]).translate([bx, 0, 0]);
const cut = m => m.subtract(slot);
return lib.paint([
  [cut(shell.subtract(groove)), red, 'Shell'],
  [cut(lib.union(head, spots, ant(1), ant(-1))), black, 'Head and spots'],
  [cut(lib.union(eye(1), eye(-1))), white, 'Eyes'],
  [lib.union(pupil(1), pupil(-1)), '#151111', 'Pupils'], // own group: the smallest part keeps the space where it overlaps the eye
]);`
  },
  {
    id: 'moon-lantern', name: 'Moon phase lantern', tag: 'Home',
    summary: 'Round lantern with 9 moon phases pressed into the wall (they glow brighter with the light on) and a sky of sparkle-star windows. Every surface is 45° or steeper, so it prints without supports. For an LED tealight only.',
    params: [
      { id: 'dia', label: 'Diameter', min: 70, max: 140, step: 1, value: 100, unit: 'mm' },
      { id: 'height', label: 'Height', min: 80, max: 170, step: 1, value: 120, unit: 'mm' },
      { id: 'wall', label: 'Wall', min: 1.6, max: 3, step: 0.1, value: 2, unit: 'mm' },
      { id: 'stars', label: 'Stars', min: 0, max: 40, step: 1, value: 30 },
    ],
    print: { orientation: 'Upright', supports: 'None (star windows have 45° tops)', layer: '0.2 mm', infill: '15%', notes: 'Use an LED tealight only, never a real flame. Light colours (white, ivory) glow best.' },
    code: `
const R = P.dia / 2, H = P.height, w = P.wall;
// straight sides with soft 2 mm shoulders at the base and the rim
const shell = lib.lathe([[R - 2, 0], [R, H * 0.12], [R, H * 0.88], [R - 2, H]], { wall: w, base: 2.4, segs: 160 });
const through = (shape, a, z) => lib.extrude(shape, 18, { center: true }).rotate([90, 0, 0]).translate([0, -R, z]).rotate([0, 0, a]);
// pressed into the outside of the wall, 0.8 mm deep in four 0.2 mm steps, each 0.16 mm smaller (51° sides, no overhang). The wall left there
// is 1.2 mm, so with the LED on the pressed shapes glow brighter than the rest of the lantern.
const press = (shape, a, z) => lib.union(...[0, 1, 2, 3].map(i => lib.extrude(shape.offset(-0.16 * i, 'Round', 2, 16), 3 + 0.2 * (i + 1)).rotate([90, 0, 0]).translate([0, -(R - 0.2 * (i + 1)), z]).rotate([0, 0, a])));
const cutters = [], pressed = [];
// moon phases: 9 shapes 10 mm across on the front, from new crescent to full to old crescent
const d = 10, ph = [0.25, 0.45, 0.65, 0.85, 1, 0.85, 0.65, 0.45, 0.25];
ph.forEach((f, i) => { const a = -64 + i * 16; const full = lib.circle(d / 2, 64);
  const shape = f >= 1 ? full : full.subtract(lib.circle(d / 2, 64).translate([(i < 4 ? -1 : 1) * d * f, 0]));
  pressed.push(press(shape, a, H * 0.5)); });
// stars: tall 4-point sparkles cut through the wall. Their top edges all slope 45° or more, so every window prints without supports.
const star = lib.poly([[0, 6], [1.8, 1.8], [3, 0], [1.8, -1.8], [0, -6], [-1.8, -1.8], [-3, 0], [-1.8, 1.8]]); // top edges 56° and 67°
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
// placed one by one, each at least 18 mm (centre to centre) from the others, so no two windows merge into one hole
const placed = []; const arc = (a1, a2) => { const d = Math.abs(((a1 - a2) % 360 + 540) % 360 - 180); return d * Math.PI / 180 * R; };
for (let tries = 0; placed.length < P.stars && tries < P.stars * 40; tries++) { const a = rnd() * 360, z = H * (0.2 + 0.6 * rnd()); // only where the wall is straight
  if (Math.abs(((a + 540) % 360) - 180) < 75 && Math.abs(z - H * 0.5) < 13) continue; // keep the moon row clear
  if (placed.some(q => Math.hypot(arc(a, q.a), z - q.z) < 18)) continue;
  const k = 1 + 0.25 * rnd(); placed.push({ a, z }); cutters.push(through(star.scale([k, k]), a, z)); }
return shell.subtract(lib.union(...cutters, ...pressed));`
  },
  {
    id: 'flexi-axolotl', name: 'Flexi axolotl', tag: 'Toys',
    colours: [['Tail', '#f4a3b5'], ['Body 1', '#f4a3b5'], ['Body 2', '#f4a3b5'], ['Body 3', '#f4a3b5'], ['Head', '#f4a3b5'], ['Gills', '#e0567f'], ['Eyes', '#1c1717']],
    summary: 'Print-in-place articulated axolotl: 5 pieces joined by captured ball joints with 0.5 mm clearance, frilly gills, little legs and a long tail. Wiggles straight off the bed.',
    params: [
      { id: 'length', label: 'Length', min: 100, max: 180, step: 1, value: 120, unit: 'mm' },
      { id: 'thick', label: 'Thickness', min: 6, max: 12, step: 0.5, value: 8, unit: 'mm' },
      { id: 'gap', label: 'Joint clearance', min: 0.3, max: 0.7, step: 0.05, value: 0.5, unit: 'mm' },
    ],
    print: { orientation: 'Flat', supports: 'None', layer: '0.2 mm', infill: '20%', notes: 'Print in place, then flex each joint gently to free it. Clearance 0.5 mm; lower it to 0.4 for a very well tuned printer.' },
    code: `
const k = P.length / 120, H = P.thick, c = P.gap, pink = '#f4a3b5', gill = '#e0567f', dark = '#1c1717';
const rb = 3 * k, neck = 2.4 * k, sweep = 15;
// outline (top view), x from tail tip (0) to snout (length)
const half = x => x < 40 * k ? (1.5 + (x / (40 * k)) * 5) * k : x < 88 * k ? (6.5 + Math.sin(Math.PI * (x - 40 * k) / (48 * k)) * 2.8) * k : 7.5 * k;
const pts = []; for (let i = 0; i <= 88; i++) { const x = i * k; pts.push([x, half(x)]); } for (let i = 88; i >= 0; i--) { const x = i * k; pts.push([x, -half(x)]); }
let body = lib.poly(pts).add(lib.ellipse(17 * k, 13.5 * k, 96).translate([103 * k, 0]));
// tail fin and legs
body = body.add(lib.ellipse(26 * k, 4.2 * k, 64).translate([26 * k, 0]));
const leg = (x, s) => lib.roundRect(5.5 * k, 9 * k, 2.4 * k).rotate(s * 28).translate([x, s * (half(x) + 3.4 * k)]);
body = body.add(leg(45 * k, 1)).add(leg(45 * k, -1)).add(leg(81 * k, 1)).add(leg(81 * k, -1));
// gills: three frilly fronds each side
const frond = (a, s) => lib.ellipse(8 * k, 2.3 * k, 48).translate([7.5 * k, 0]).rotate(s * a).translate([97 * k, s * 9.5 * k]);
let gills = lib.circle(0.01); for (const a of [45, 75, 105]) for (const s of [1, -1]) gills = gills.add(frond(a, s));
gills = gills.subtract(body);
const all2d = body.add(gills);
const J = [36, 54, 72, 90].map(x => x * k); // 18 mm segments: room for the front arc, the socket and a wall
const Rf = x => half(x) + 0.6 * k;
const BIG = 1e4;
const right = x => lib.rect(BIG, BIG, false).translate([x, -BIG / 2]);
const left = x => lib.rect(BIG, BIG, false).translate([x - BIG, -BIG / 2]);
const fan = (j, w) => { let f = lib.circle(0.01); for (let a = -sweep; a <= sweep; a += 3) f = f.add(lib.rect(Rf(j) + 2, w, false).translate([-(Rf(j) + 2), -w / 2]).rotate(a)); return f.translate([j, 0]); };
const pieces = [];
for (let s = 0; s <= J.length; s++) {
  const jr = J[s - 1], jf = J[s];
  let r = all2d;
  if (jr !== undefined) r = r.intersect(right(jr).add(lib.circle(Rf(jr), 96).translate([jr, 0])));
  if (jf !== undefined) r = r.intersect(left(jf)).subtract(lib.circle(Rf(jf) + c, 96).translate([jf, 0]));
  if (jf !== undefined) r = r.add(lib.rect(Rf(jf) + c + 1.5 * k, neck, false).translate([jf - Rf(jf) - c - 1.5 * k, -neck / 2])).add(lib.circle(rb, 64).translate([jf, 0]));
  if (jr !== undefined) r = r.subtract(lib.circle(rb + c, 64).translate([jr, 0])).subtract(fan(jr, neck + 2 * c));
  pieces.push(r);
}
const out = [];
pieces.forEach((p, i) => { const solid = lib.extrude(p, H);
  if (i === pieces.length - 1) { const g = lib.extrude(p.intersect(gills), H); out.push([solid.subtract(g), pink, 'Head']); out.push([g, gill, 'Gills']); }
  else out.push([solid, pink, i === 0 ? 'Tail' : 'Body ' + i]); });
// eyes: small domes on top of the head; a smile line pressed in
const eye = s => lib.sphere(2.1 * k, 32).trimByPlane([0, 0, 1], 0).translate([110 * k, s * 7.5 * k, H]);
out.push([lib.union(eye(1), eye(-1)), dark, 'Eyes']);
return lib.paint(out);`
  },
  {
    id: 'plant-label', name: 'Plant label stake', tag: 'Garden',
    colours: [['Label', '#3f8f4a'], ['Letters', '#f4efe2']],
    summary: 'Garden plant label: a 100 mm stake with a rounded label and the plant name inlaid flush in a second colour, so it stays readable and wipes clean.',
    needsText: true,
    params: [
      { id: 'length', label: 'Length', min: 70, max: 160, step: 1, value: 100, unit: 'mm' },
      { id: 'width', label: 'Label height', min: 14, max: 30, step: 0.5, value: 20, unit: 'mm' },
      { id: 'thick', label: 'Thickness', min: 2, max: 3.2, step: 0.1, value: 2, unit: 'mm' },
      { id: 'word', label: 'Plant name', type: 'text', value: 'Basil' },
    ],
    print: { orientation: 'Flat', supports: 'None', layer: '0.2 mm', infill: '100%', notes: 'Swap filament at 1.2 mm (or use the painted 3MF) for coloured letters. PETG lasts longest outdoors.' },
    code: `
const L = P.length, W = P.width, T = P.thick, inlay = 0.8, green = '#3f8f4a', cream = '#f4efe2';
const labelL = L * 0.62;
const label = lib.roundRect(labelL, W, Math.min(4, W * 0.2)).translate([labelL / 2, 0]);
const stake = lib.poly([[labelL - 4, W * 0.3], [L - 1.5, 0.9], [L, 0], [L - 1.5, -0.9], [labelL - 4, -W * 0.3]]);
const plate = label.add(stake);
let word = lib.text(String(P.word || 'Basil').trim().slice(0, 14) || 'Basil', W * 0.58, { font: 'Fredoka', weight: 700 });
let b = word.bounds(); const room = labelL - W * 0.5, kx = Math.min(1, room / Math.max(1, b.max[0] - b.min[0]), (W - 5) / Math.max(1, b.max[1] - b.min[1]));
word = word.scale([kx, kx]); b = word.bounds(); word = word.translate([labelL / 2 - (b.min[0] + b.max[0]) / 2, -(b.min[1] + b.max[1]) / 2]);
const letters = lib.extrude(word.intersect(plate), inlay).translate([0, 0, T - inlay]);
const base = lib.extrude(plate, T).subtract(letters);
return lib.paint([[base, green, 'Label'], [letters, cream, 'Letters']]);`
  },
];
