// NEXORA core: modelling helpers + printability checks + exporters.
// Shared by the web page and the Node test harness.
import { estimate as estimatePrint } from './nx-estimate.js';

export function makeLib(wasm, extra = {}) {
  const { Manifold: M, CrossSection: CS } = wasm;
  const TAU = Math.PI * 2;
  const L = { M, CS, PI: Math.PI, TAU };

  // ---------- 2D shapes (CrossSection, mm, centred on origin) ----------
  L.poly = (pts, fill = 'Positive') => {
    // accept either clockwise or counter-clockwise rings
    let a = 0;
    for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; }
    const ring = a < 0 ? pts.slice().reverse() : pts;
    return CS.ofPolygons([ring], fill);
  };
  L.rect = (w, h, center = true) => CS.square([w, h], center);
  L.circle = (r, segs = 96) => CS.circle(r, segs);
  L.ellipse = (rx, ry, segs = 96) => CS.circle(1, segs).scale([rx, ry]);
  L.roundRect = (w, h, r) => {
    r = Math.min(r, w / 2 - 0.01, h / 2 - 0.01);
    return CS.square([w - 2 * r, h - 2 * r], true).offset(r, 'Round', 2, 48);
  };
  L.ring2D = (ro, ri, segs = 96) => CS.circle(ro, segs).subtract(CS.circle(ri, segs));
  L.heart = (w, segs = 160) => {
    // classic heart curve, scaled so its width is w; point at the bottom
    const pts = [];
    for (let i = 0; i < segs; i++) {
      const t = (i / segs) * TAU;
      const x = 16 * Math.sin(t) ** 3;
      const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
      pts.push([x, y]);
    }
    const s = w / 32.5;
    const cs = L.poly(pts.map(([x, y]) => [x * s, y * s]));
    const b = cs.bounds();
    return cs.translate([-(b.min[0] + b.max[0]) / 2, -(b.min[1] + b.max[1]) / 2]);
  };
  L.star = (ro, ri, n = 5) => {
    const pts = [];
    for (let i = 0; i < n * 2; i++) {
      const r = i % 2 ? ri : ro, a = Math.PI / 2 + (i * Math.PI) / n;
      pts.push([r * Math.cos(a), r * Math.sin(a)]);
    }
    return L.poly(pts);
  };
  L.bow = (w) => {
    // coquette bow: two lobes, a knot and two tails; width w
    const lobe = L.ellipse(w * 0.27, w * 0.17);
    const left = lobe.rotate(18).translate([-w * 0.24, w * 0.05]);
    const right = lobe.rotate(-18).translate([w * 0.24, w * 0.05]);
    const holeL = L.ellipse(w * 0.12, w * 0.06).rotate(18).translate([-w * 0.26, w * 0.06]);
    const holeR = L.ellipse(w * 0.12, w * 0.06).rotate(-18).translate([w * 0.26, w * 0.06]);
    const knot = L.ellipse(w * 0.09, w * 0.11);
    const tail = L.poly([[-w * 0.05, 0], [w * 0.05, 0], [w * 0.2, -w * 0.48], [w * 0.13, -w * 0.44], [w * 0.08, -w * 0.5]]);
    const tl = tail.mirror([1, 0]);
    return CS.union([left.subtract(holeL), right.subtract(holeR), knot, tail.translate([w * 0.02, 0]), tl.translate([-w * 0.02, 0])]);
  };
  L.text = (str, size, opts = {}) => {
    if (!extra.text) throw new Error('text() needs the web page (canvas)');
    return extra.text(L, str, size, opts);
  };

  // ---------- 3D solids (Manifold, mm, Z is up) ----------
  L.cube = (s, center = true) => M.cube(typeof s === 'number' ? [s, s, s] : s, center);
  L.box = (x, y, z, center = true) => M.cube([x, y, z], center);
  L.cyl = (h, r1, r2 = r1, segs = 96, center = false) => M.cylinder(h, r1, r2, segs, center);
  L.sphere = (r, segs = 64) => M.sphere(r, segs);
  L.ellipsoid = (rx, ry, rz, segs = 64) => M.sphere(1, segs).scale([rx, ry, rz]);
  L.roundBox = (x, y, z, r) => {
    r = Math.min(r, x / 2 - 0.01, y / 2 - 0.01, z / 2 - 0.01);
    const pts = [];
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1])
      pts.push(M.sphere(r, 32).translate([sx * (x / 2 - r), sy * (y / 2 - r), sz * (z / 2 - r)]));
    return M.hull(pts);
  };
  L.extrude = (cs, h, o = {}) => M.extrude(cs, h, o.divisions || (o.twist ? Math.max(8, Math.ceil(h / 1.5)) : 0), o.twist || 0, Array.isArray(o.scaleTop) ? o.scaleTop : [o.scaleTop ?? 1, o.scaleTop ?? 1], !!o.center);
  L.revolve = (cs, segs = 128, deg = 360) => M.revolve(cs, segs, deg);
  // draw a side profile in the (y, z) plane, then extrude it across X (width w, centred)
  L.sideExtrude = (cs, w) => M.extrude(cs, w).rotate([90, 0, 0]).rotate([0, 0, 90]).translate([-w / 2, 0, 0]);
  // profile = [[radius, z], ...] from bottom to top (outer surface). Builds a vessel with a closed base.
  L.lathe = (profile, o = {}) => {
    const wall = o.wall ?? 2, base = o.base ?? 2.4, segs = o.segs ?? 128;
    const outer = profile.map(([r, z]) => [Math.max(r, 0), z]);
    const z0 = outer[0][1], zTop = outer[outer.length - 1][1];
    const half = L.poly([[0, z0], ...outer, [0, zTop]]);
    if (o.solid) return M.revolve(half, segs);
    const solid = L.poly([...outer, ...outer.slice().reverse().map(([r, z]) => [-r, z])]);
    // v17k.1: the cavity is the inside of a profile carried on past the rim along its last direction, so the inner
    // wall runs straight out of the top. The old straight cut left a 0.3 mm ledge inside the rim of vessels that
    // narrow at the top, and slicers put a ring of supports from the floor up to it.
    const [ra, za] = outer[outer.length - 2], [rb, zb] = outer[outer.length - 1];
    const dl = Math.hypot(rb - ra, zb - za) || 1, ext = wall * 3 + 2;
    const rx = rb + (rb - ra) / dl * ext, zx = zb + (zb - za) / dl * ext;
    const longer = [...outer, [Math.max(rx, wall + 0.5), zx], [Math.max(rx, wall + 0.5), zx + ext]];
    const solidX = L.poly([...longer, ...longer.slice().reverse().map(([r, z]) => [-r, z])]);
    const inner = solidX.offset(-wall, 'Round', 2, 24);
    const cut = inner.intersect(CS.square([1e4, 1e4], false).translate([-5e3, z0 + base]));
    const ring = solid.subtract(cut).intersect(CS.square([1e4, 1e4], false).translate([0, -5e3]));
    return M.revolve(ring, segs);
  };
  L.shell = (solid, wall) => {
    // hollow a convex-ish solid by subtracting a scaled copy (open nothing)
    const b = solid.boundingBox();
    const s = [0, 1, 2].map(i => Math.max(0.05, (b.max[i] - b.min[i] - 2 * wall) / (b.max[i] - b.min[i])));
    const c = [0, 1, 2].map(i => (b.max[i] + b.min[i]) / 2);
    return solid.subtract(solid.translate(c.map(v => -v)).scale(s).translate(c));
  };
  // smooth organic shapes: parts = [{type:'sphere',c:[x,y,z],r}, {type:'ellipsoid',c,r:[rx,ry,rz]},
  //   {type:'capsule',a:[x,y,z],b:[x,y,z],r}, {type:'box',c,s:[x,y,z],round}, {type:'torus',c,R,r}, ... , op:'sub' to carve]
  L.blob = (parts, o = {}) => {
    const k = o.k ?? 4, res = o.res ?? 1.0;
    const len = (x, y, z) => Math.sqrt(x * x + y * y + z * z);
    const fns = parts.map(p => {
      const c = p.c || [0, 0, 0];
      if (p.type === 'sphere') return q => len(q[0] - c[0], q[1] - c[1], q[2] - c[2]) - p.r;
      if (p.type === 'ellipsoid') return q => {
        const [rx, ry, rz] = p.r; const x = (q[0] - c[0]) / rx, y = (q[1] - c[1]) / ry, z = (q[2] - c[2]) / rz;
        const k0 = len(x, y, z); const k1 = len(x / rx, y / ry, z / rz); return k1 === 0 ? -Math.min(rx, ry, rz) : k0 * (k0 - 1) / k1;
      };
      if (p.type === 'capsule') return q => {
        const [ax, ay, az] = p.a, [bx, by, bz] = p.b; const px = q[0] - ax, py = q[1] - ay, pz = q[2] - az;
        const dx = bx - ax, dy = by - ay, dz = bz - az; const h = Math.max(0, Math.min(1, (px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz)));
        return len(px - dx * h, py - dy * h, pz - dz * h) - p.r;
      };
      if (p.type === 'box') return q => {
        const r = p.round || 0; const dx = Math.abs(q[0] - c[0]) - p.s[0] / 2 + r, dy = Math.abs(q[1] - c[1]) - p.s[1] / 2 + r, dz = Math.abs(q[2] - c[2]) - p.s[2] / 2 + r;
        return len(Math.max(dx, 0), Math.max(dy, 0), Math.max(dz, 0)) + Math.min(Math.max(dx, dy, dz), 0) - r;
      };
      if (p.type === 'torus') return q => { const x = q[0] - c[0], y = q[1] - c[1], z = q[2] - c[2]; return len(Math.hypot(x, y) - p.R, z, 0) - p.r; };
      if (p.type === 'cylinder') return q => { const d1 = Math.hypot(q[0] - c[0], q[1] - c[1]) - p.r, d2 = Math.abs(q[2] - c[2]) - p.h / 2; return Math.min(Math.max(d1, d2), 0) + len(Math.max(d1, 0), Math.max(d2, 0), 0); };
      throw new Error('blob: unknown part type ' + p.type);
    });
    const smin = (a, b, kk) => { if (kk <= 0) return Math.min(a, b); const h = Math.max(kk - Math.abs(a - b), 0) / kk; return Math.min(a, b) - h * h * kk * 0.25; };
    const smax = (a, b, kk) => -smin(-a, -b, kk);
    const sdf = q => {
      let d = 1e9;
      for (let i = 0; i < fns.length; i++) {
        const v = fns[i](q), kk = parts[i].k ?? k;
        d = parts[i].op === 'sub' ? smax(d, -v, kk) : smin(d, v, kk);
      }
      return -d;
    };
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (const p of parts) {
      if (p.op === 'sub') continue;
      const pts = p.type === 'capsule' ? [p.a, p.b] : [p.c || [0, 0, 0]];
      const r = p.type === 'ellipsoid' ? Math.max(...p.r) : p.type === 'box' ? Math.hypot(...p.s) / 2 : p.type === 'torus' ? p.R + p.r : p.type === 'cylinder' ? Math.hypot(p.r, p.h / 2) : p.r;
      for (const c of pts) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], c[i] - r); hi[i] = Math.max(hi[i], c[i] + r); }
    }
    const pad = k + res * 2;
    const box = { min: lo.map(v => v - pad), max: hi.map(v => v + pad) };
    const vol = (box.max[0] - box.min[0]) * (box.max[1] - box.min[1]) * (box.max[2] - box.min[2]);
    const step = Math.max(res, Math.cbrt(vol / 1.5e6)); // keep it fast
    return M.levelSet(sdf, box, step);
  };

  // ---------- booleans & patterns ----------
  const flat = a => a.flat(Infinity).filter(Boolean);
  L.union = (...ms) => { const a = flat(ms); return a.length === 1 ? a[0] : M.union(a); };
  L.sub = (a, ...bs) => { const b = flat(bs); return b.length ? M.difference([a, ...b]) : a; };
  L.inter = (...ms) => M.intersection(flat(ms));
  L.hull = (...ms) => M.hull(flat(ms));
  L.mirrorX = m => M.union([m, m.mirror([1, 0, 0])]);
  // paint: several solids, each with its own colour, built in one script (v16 B). Returns the fused solid; NEXORA keeps the colour parts.
  L.paint = list => {
    const ps = (Array.isArray(list) ? list : []).filter(e => e && (e.solid || e[0])).map((e, i) => Array.isArray(e) ? { solid: e[0], color: String(e[1] || '#cccccc'), name: String(e[2] || 'Colour ' + (i + 1)) } : { solid: e.solid, color: String(e.color || '#cccccc'), name: String(e.name || 'Colour ' + (i + 1)) });
    if (!ps.length) throw new Error('lib.paint needs a list like [[solid, "#e53935", "Shell"], …]');
    const u = ps.length === 1 ? ps[0].solid : M.union(ps.map(p => p.solid)); u.__parts = ps; return u;
  };
  L.around = (m, n, radius = 0) => L.union(Array.from({ length: n }, (_, i) => m.translate([radius, 0, 0]).rotate([0, 0, (360 * i) / n])));
  L.grid = (m, nx, ny, dx, dy) => L.union(Array.from({ length: nx * ny }, (_, i) => m.translate([((i % nx) - (nx - 1) / 2) * dx, (Math.floor(i / nx) - (ny - 1) / 2) * dy, 0])));
  L.onBed = m => { const b = m.boundingBox(); return m.translate([-(b.min[0] + b.max[0]) / 2, -(b.min[1] + b.max[1]) / 2, -b.min[2]]); };
  L.flatBottom = (m, cut = 0.6) => { const b = m.boundingBox(); return m.trimByPlane([0, 0, 1], b.min[2] + cut); };
  L.smooth = (m, n = 3) => m.smoothOut(60, 0).refine(n);

  // ---------- version 16: functional features (exact, measured, each with its own test) ----------
  // Every feature sits at the origin and works along +Z unless it says otherwise. "cut" features are subtracted
  // from your part (lib.sub(part, cut.translate(...))); "add" features are added (lib.union(part, add)).
  // Sizes come from real-world standards; fits use print clearances (tight 0.2, sliding 0.35).
  const C = (h, r, z0 = 0, segs = 64) => M.cylinder(h, r, r, segs).translate([0, 0, z0]);
  L.f = {
    // cut: a screw hole through a wall of thickness t (the head side at z = t), with a 90° countersink for flat-head screws
    screwHole: ({ d = 4, t = 5, head = 8, countersink = true } = {}) => {
      const hole = C(t + 2, (d + 0.3) / 2, -1);
      if (!countersink) return hole;
      const hr = (head + 0.4) / 2, depth = hr - (d + 0.3) / 2;
      return M.union([hole, M.cylinder(depth + 0.01, (d + 0.3) / 2, hr, 64).translate([0, 0, t - depth]), C(1, hr, t)]);
    },
    // cut: a keyhole for hanging on a screw head (head Ø, shaft Ø, slot length), into a back of thickness t from z = 0 upwards
    keyholeHanger: ({ head = 8, shaft = 4, slot = 10, t = 4 } = {}) => {
      const big = C(t + 1, (head + 0.6) / 2, -0.5), track = M.cube([shaft + 0.6, slot, t + 1], false).translate([-(shaft + 0.6) / 2, 0, -0.5]);
      const under = M.cube([head + 0.6, slot, t * 0.45], false).translate([-(head + 0.6) / 2, 0, t * 0.25]);
      return M.union([big, track, C(t + 1, (shaft + 0.6) / 2, -0.5).translate([0, slot, 0]), under, C(t * 0.45, (head + 0.6) / 2, t * 0.25).translate([0, slot, 0])]);
    },
    // add: a loop to hang an ornament or tag (stands upright in the XZ plane, bottom at z = 0)
    hangerLoop: ({ outer = 10, inner = 5, thick = 3 } = {}) => M.cylinder(thick, outer / 2, outer / 2, 64).subtract(C(thick + 2, inner / 2, -1)).translate([0, 0, -thick / 2]).rotate([90, 0, 0]).translate([0, 0, outer / 2]),
    // cut: a through hole for a key ring (Ø4-5 mm), any length
    keychainHole: ({ d = 5, len = 40 } = {}) => C(len, d / 2, -len / 2),
    // cut: a pocket for a round magnet (press fit), opening at z = 0 going down
    magnetPocket: ({ d = 10, h = 3, fit = 0.2 } = {}) => C(h + 0.2, (d + fit) / 2, -(h + 0.2)),
    // cut: a seat for a ball (disco ball, marble, bearing ball): a sphere sunk depth mm below z = 0
    ballSeat: ({ d = 20, depth = 4, clearance = 0.15 } = {}) => M.sphere(d / 2 + clearance, 96).translate([0, 0, d / 2 + clearance - depth]),
    // cut: a cavity for an LED tealight (Ø38 × 16 mm → Ø39.5 × 17), opening at z = 0 going down
    ledCavity: ({ d = 39.5, h = 17 } = {}) => C(h, d / 2, -h, 96),
    // cut: a slot for a glass rim: width = glass + clearance, depth going down from z = 0, length along X
    rimSlot: ({ glass = 2.5, clearance = 0.5, depth = 7.5, length = 30 } = {}) => M.cube([length, glass + clearance, depth + 0.01], false).translate([-length / 2, -(glass + clearance) / 2, -depth]),
    // cut: a cable or phone slot (rounded bottom) going down from z = 0
    cableSlot: ({ w = 12, depth = 10, length = 40 } = {}) => M.union([M.cube([w, length, Math.max(0.01, depth - w / 2) + 0.01], false).translate([-w / 2, -length / 2, -depth + w / 2]), M.cylinder(length, w / 2, w / 2, 48).rotate([90, 0, 0]).translate([0, length / 2, -depth + w / 2]).trimByPlane([0, 0, -1], depth - w / 2)]),
    // cut: drain holes in a pot floor: n holes of Ø d on a ring of radius r (one in the middle when r = 0)
    drainHoles: ({ n = 5, d = 7, r = 20, floor = 3 } = {}) => M.union(r ? Array.from({ length: n }, (_, i) => C(floor + 2, d / 2, -1).translate([r * Math.cos(i * TAU / n), r * Math.sin(i * TAU / n), 0])) : [C(floor + 2, d / 2, -1)]),
    // cut: a socket for a wooden dowel or stick (Ø6/8/10), opening at z = 0 going down
    dowelSocket: ({ d = 8, depth = 10, fit = 0.25 } = {}) => C(depth, (d + fit) / 2, -depth),
    // add: raised text (bottom at z = 0); cut: engraved text going down from z = 0
    textEmboss: (str, size = 8, h = 1, font) => L.extrude(L.text(str, size, { font }), h),
    textEngrave: (str, size = 8, depth = 0.8, font) => L.extrude(L.text(str, size, { font }), depth + 0.01).translate([0, 0, -depth]),
    // add: a wall hook arm: a bar reaching out from a wall (along -Y from y = 0) with an upturned lip, bottom at z = 0
    hookArm: ({ width = 10, reach = 25, thick = 5, lip = 10 } = {}) => M.union([M.cube([width, reach, thick], false).translate([-width / 2, -reach, 0]), M.cube([width, thick, lip], false).translate([-width / 2, -reach, 0])]).add(M.cylinder(width, thick / 2, thick / 2, 32).rotate([0, 90, 0]).translate([-width / 2, -reach + thick / 2, lip])),
    // add: a cookie cutter from any 2D outline: thin cutting edge, thicker grip lip at the bottom
    cookieCutter: (outline, { height = 14, edge = 1, lip = 3, lipH = 2.4 } = {}) => {
      const wall = outline.offset(edge, 'Round').subtract(outline), grip = outline.offset(lip, 'Round').subtract(outline);
      return M.union([L.extrude(wall, height), L.extrude(grip, lipH)]);
    },
    // add: a flat base plate (rounded corners), top at z = h
    basePlate: ({ w = 100, d = 100, h = 3, r = 6 } = {}) => L.extrude(L.roundRect(w, d, r), h),
    // add: a box and its snap-fit lid, side by side on the bed (inner sizes x, y, z)
    snapBox: ({ x = 80, y = 80, z = 50, wall = 2, floor = 2, clearance = 0.3, bump = 0.5 } = {}) => {
      const outer = L.extrude(L.roundRect(x + 2 * wall, y + 2 * wall, 4), z + floor);
      const box = outer.subtract(L.extrude(L.roundRect(x, y, 2.5), z + 1).translate([0, 0, floor]));
      const lip = 6, lw = x - 2 * clearance, ly = y - 2 * clearance;
      const plate = L.extrude(L.roundRect(x + 2 * wall, y + 2 * wall, 4), 2);
      const skirt = L.extrude(L.roundRect(lw, ly, 2.2).subtract(L.roundRect(lw - 2 * wall, ly - 2 * wall, 1.5)), lip).translate([0, 0, 2]);
      const bumps = M.union([[lw / 2, 0], [-lw / 2, 0], [0, ly / 2], [0, -ly / 2]].map(([a, b]) => M.sphere(bump + 0.3, 24).scale([1, 1, 1]).translate([a, b, 2 + lip - 2])));
      const groove = M.union([[x / 2, 0], [-x / 2, 0], [0, y / 2], [0, -y / 2]].map(([a, b]) => M.sphere(bump + 0.45, 24).translate([a, b, floor + z - 4])));
      const lid = plate.add(skirt).add(bumps);
      return { box: box.subtract(groove), lid, together: M.union([box.subtract(groove), lid.translate([x + 2 * wall + 10, 0, 0])]) };
    },
    // v17 screw thread: a single-start helical thread made by twisting an off-centre circle.
    // d = outside diameter, depth = thread depth, pitch = rise per turn. internal: true gives the cutter for a nut or lid (d + 2*clearance).
    thread: ({ d = 60, length = 12, pitch = 4, depth = 1.6, internal = false, clearance = 0.4, segs = 96 } = {}) => {
      const D = internal ? d + 2 * clearance : d;
      const prof = CS.circle(D / 2 - depth / 2, segs).translate([depth / 2, 0]);
      const turns = length / pitch;
      return M.extrude(prof, length, Math.max(12, Math.ceil(turns * 24)), -360 * turns, [1, 1], false);
    },
    // a screw-top jar and its lid that fit each other (inside size x height, 0.4 mm clearance on the thread)
    screwJar: ({ d = 60, h = 60, wall = 2.4, floor = 2.4, pitch = 4, depth = 1.6, threadLen = 10, clearance = 0.4, lidH = 14 } = {}) => {
      const od = d + 2 * wall;
      const body = L.cyl(h + floor, od / 2).subtract(L.cyl(h + 1, d / 2).translate([0, 0, floor]));
      const neckOD = d + 2 * wall;                          // the thread sits on the outside of the rim
      const neck = L.f.thread({ d: neckOD + 2 * depth, length: threadLen, pitch, depth }).subtract(L.cyl(threadLen + 2, d / 2).translate([0, 0, -1])).translate([0, 0, floor + h]);
      const jar = body.add(neck);
      const lidOD = neckOD + 2 * depth + 2 * clearance + 2 * wall;
      const lidBody = L.cyl(lidH, lidOD / 2);
      const cut = L.f.thread({ d: neckOD + 2 * depth, length: lidH - wall + 1, pitch, depth, internal: true, clearance }).add(L.cyl(lidH, neckOD / 2 + clearance)).translate([0, 0, wall]);
      const lid = lidBody.subtract(cut);
      return { jar, lid, together: M.union([jar, lid.translate([od + lidOD / 2 + 10, 0, 0])]) };
    },
    // print-in-place hinge along X: two leaves with alternating knuckles around a fixed pin, with a gap so it turns after printing
    hinge: ({ length = 40, d = 8, leaf = 20, thick = 2.4, knuckles = 5, clearance = 0.4, pin = 0 } = {}) => {
      const r = d / 2, pr = pin || Math.max(1.4, r - 1.6), seg = length / knuckles, g = clearance;
      const knA = [], knB = [];
      for (let i = 0; i < knuckles; i++) {
        const x0 = -length / 2 + i * seg + (i ? g / 2 : 0), x1 = -length / 2 + (i + 1) * seg - (i < knuckles - 1 ? g / 2 : 0);
        const k = L.cyl(x1 - x0, r).rotate([0, 90, 0]).translate([x0, 0, r]);
        (i % 2 ? knB : knA).push(k);
      }
      const pinBar = L.cyl(length, pr).rotate([0, 90, 0]).translate([-length / 2, 0, r]);
      const leafA = L.box(length, leaf, thick).translate([0, -leaf / 2 - r + 0.5, thick / 2]);
      const leafB = L.box(length, leaf, thick).translate([0, leaf / 2 + r - 0.5, thick / 2]);
      const holes = M.union(knB.map(k => k.boundingBox()).map(b => L.cyl(b.max[0] - b.min[0] + 0.01, pr + g).rotate([0, 90, 0]).translate([b.min[0], 0, r])));
      const clearA = M.union(knB.map(k => { const b = k.boundingBox(); return L.box(b.max[0] - b.min[0] + g, d + 2 * g, d + 2 * g).translate([(b.min[0] + b.max[0]) / 2, 0, r]); }));
      const clearB = M.union(knA.map(k => { const b = k.boundingBox(); return L.box(b.max[0] - b.min[0] + g, d + 2 * g, d + 2 * g).translate([(b.min[0] + b.max[0]) / 2, 0, r]); }));
      const A = M.union([leafA.subtract(clearA), ...knA, pinBar]).subtract(clearA.subtract(L.cyl(length, pr).rotate([0, 90, 0]).translate([-length / 2, 0, r])));
      const B = M.union([leafB.subtract(clearB), ...knB]).subtract(holes);
      return { a: A, b: B, together: M.union([A, B]) };
    },
    // v17 organic shapes for florals: a real tapered, cupped petal (not a flat slab), standing on its base at the origin, growing along +Y
    petal: ({ length = 30, width = 16, thick = 1.6, curl = 0.25, cup = 0.35, tip = 0.8, segs = 48 } = {}) => {
      const L2 = length / 2;
      const raw = M.sphere(1, segs).scale([width / 2, L2, Math.max(0.6, thick / 2)]).translate([0, L2, 0]);
      return raw.warp(v => {
        const t = Math.min(1, Math.max(0, v[1] / length));
        v[0] *= 1 - tip * Math.pow(t, 2.2) * 0.85;                    // narrows to a soft point
        v[2] += cup * (v[0] * v[0]) / (width / 2);                     // cups across its width
        v[2] += curl * length * t * t;                                 // curls up along its length
      });
    },
    // a ring of petals around the Z axis, opened at `tilt` degrees from upright (0 = straight up, 90 = flat)
    flowerRing: ({ count = 8, radius = 10, tilt = 35, z = 0, twist = 0, ...petal } = {}) => {
      const one = L.f.petal(petal).rotate([90 - tilt, 0, 0]);
      return M.union(Array.from({ length: count }, (_, i) => one.translate([0, radius, z]).rotate([0, 0, twist + (360 * i) / count])));
    },
  };
  return L;
}

// v17j (audit fix): the script runner keeps its own handle on Function, so the design helper can take
// Function, eval and every function constructor away from scripts. A script may not load code (import()).
const NX_FN = Function;
// v17j.1: blank out comments and plain '...' / "..." strings before looking for import, so a word inside a label
// does not reject a good script. Template strings (`...`) are kept, because code can run inside their ${ }.
export function codeOnly(code) {
  const c = String(code); let out = '', i = 0;
  while (i < c.length) {
    const ch = c[i], nx = c[i + 1];
    if (ch === '/' && nx === '/') { while (i < c.length && c[i] !== '\n') i++; out += ' '; continue; }
    if (ch === '/' && nx === '*') { const e = c.indexOf('*/', i + 2); i = e < 0 ? c.length : e + 2; out += ' '; continue; }
    if (ch === "'" || ch === '"') { i++; while (i < c.length && c[i] !== ch && c[i] !== '\n') { if (c[i] === '\\') i++; i++; } i++; out += '""'; continue; }
    out += ch; i++;
  }
  return out;
}
// v17j.2: where a real JavaScript parser is set (the design helper sets acorn), the script is read as code and
// every import() or import.meta is found exactly, with no false alarms from text. Otherwise the text check is used.
let SCRIPT_PARSER = null;
export function setScriptParser(parse) { SCRIPT_PARSER = typeof parse === 'function' ? parse : null; }
function findImport(node, depth = 0) {
  if (!node || typeof node !== 'object' || depth > 4000) return false;
  if (Array.isArray(node)) { for (const n of node) if (findImport(n, depth + 1)) return true; return false; }
  if (node.type === 'ImportExpression' || (node.type === 'MetaProperty' && node.meta && node.meta.name === 'import')) return true;
  for (const k in node) { if (k === 'loc' || k === 'start' || k === 'end') continue; const v = node[k]; if (v && typeof v === 'object' && findImport(v, depth + 1)) return true; }
  return false;
}
export function checkScript(code) {
  const BAD = 'This design script tries to load code from outside, so it was not run.';
  if (SCRIPT_PARSER) {
    let ast;
    try { ast = SCRIPT_PARSER('(function (P, lib) {"use strict";\n' + code + '\n})', { ecmaVersion: 'latest', sourceType: 'script' }); }
    catch (e) { throw new Error('The design script has a mistake and could not be read: ' + String(e?.message || e).slice(0, 160)); }
    if (findImport(ast)) throw new Error(BAD);
    return;
  }
  if (/\bimport\s*(\(|\.)/.test(codeOnly(code))) throw new Error(BAD);
}
// Turn the AI's (or a preset's) code into a manifold. code is a function body using P (params) and lib.
export function runCode(code, P, lib, part) {
  // eslint-disable-next-line no-new-func
  checkScript(code);
  const fn = new NX_FN('P', 'lib', '"use strict";\n' + code);
  const out = fn(P, lib);
  if (!out || typeof out.getMesh !== 'function') throw new Error('The design code did not return a 3D solid (Manifold).');
  if (out.isEmpty()) throw new Error('The design came out empty (nothing left after cutting).');
  const st = out.status();
  if (st && st !== 'NoError') throw new Error('Geometry error: ' + st);
  const b = out.boundingBox(), off = [-(b.min[0] + b.max[0]) / 2, -(b.min[1] + b.max[1]) / 2, -b.min[2]];
  if (part != null) {
    const p = out.__parts?.[part];
    if (!p) throw new Error('This design has no colour part ' + (part + 1) + '.');
    if (p.solid.isEmpty()) throw new Error('Colour part “' + p.name + '” came out empty.');
    return p.solid.translate(off);
  }
  const r = out.translate(off);
  if (out.__parts) r.__parts = out.__parts.map(p => ({ name: p.name, color: p.color }));
  return r;
}

// v17h: run a design script once and hand back the whole solid and every colour part (same centring as runCode).
// Only the design helper (nx-design-worker.js) calls this for scripts that came from a brain or a file.
export function runCodeAll(code, P, lib) {
  // eslint-disable-next-line no-new-func
  checkScript(code);
  const fn = new NX_FN('P', 'lib', '"use strict";\n' + code);
  const out = fn(P, lib);
  if (!out || typeof out.getMesh !== 'function') throw new Error('The design code did not return a 3D solid (Manifold).');
  if (out.isEmpty()) throw new Error('The design came out empty (nothing left after cutting).');
  const st = out.status();
  if (st && st !== 'NoError') throw new Error('Geometry error: ' + st);
  const b = out.boundingBox(), off = [-(b.min[0] + b.max[0]) / 2, -(b.min[1] + b.max[1]) / 2, -b.min[2]];
  const parts = Array.isArray(out.__parts) ? out.__parts.map((p, k) => {
    if (!p || !p.solid || typeof p.solid.isEmpty !== 'function') throw new Error('Colour part ' + (k + 1) + ' is not a solid.');
    if (p.solid.isEmpty()) throw new Error('Colour part “' + p.name + '” came out empty.');
    return { name: String(p.name ?? 'Part ' + (k + 1)).slice(0, 60), color: String(p.color ?? ''), solid: p.solid.translate(off) };
  }) : null;
  return { whole: out.translate(off), parts };
}
// names one piece of 3D text, so the page can draw it once and hand its outline to the design helper
export function textKey(str, size, opts = {}) { return JSON.stringify([String(str), +size, opts.font ? String(opts.font) : '', +opts.weight || 0]); }
// the same script with the same settings always gives the same solid, so this names its result
export function designKey(code, P) {
  const keys = Object.keys(P || {}).sort();
  return String(code) + '\u0000' + JSON.stringify(keys.map(k => [k, P[k]]));
}

export function paramsFrom(list) { const P = {}; for (const p of list || []) P[p.id] = p.value; return P; }

// ---------- mesh analysis ----------
export function meshArrays(man) {
  const m = man.getMesh();
  const np = m.numProp, vp = m.vertProperties, n = vp.length / np;
  const pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { pos[i * 3] = vp[i * np]; pos[i * 3 + 1] = vp[i * np + 1]; pos[i * 3 + 2] = vp[i * np + 2]; }
  return { pos, idx: Uint32Array.from(m.triVerts) };
}

export function analyse(mesh, opt = {}) {
  const { pos, idx } = mesh;
  const nt = idx.length / 3;
  const bed = opt.bed || [256, 256, 256];
  const minWall = opt.minWall ?? 1.2;
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], pos[i + k]); hi[k] = Math.max(hi[k], pos[i + k]); }
  const size = [0, 1, 2].map(k => hi[k] - lo[k]);
  // watertight: every directed edge has its twin exactly once
  const edges = new Map(); let bad = 0;
  const key = (a, b) => a * 4294967296 + b;
  for (let t = 0; t < nt; t++) for (let e = 0; e < 3; e++) {
    const a = idx[t * 3 + e], b = idx[t * 3 + (e + 1) % 3];
    const k = key(a, b); edges.set(k, (edges.get(k) || 0) + 1);
  }
  for (const [k, c] of edges) { const a = Math.floor(k / 4294967296), b = k % 4294967296; if (c !== 1 || edges.get(key(b, a)) !== 1) bad++; }
  // separate pieces (union-find over shared vertices)
  const par = new Uint32Array(pos.length / 3); for (let i = 0; i < par.length; i++) par[i] = i;
  const find = x => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
  for (let t = 0; t < nt; t++) { const a = find(idx[t * 3]); par[find(idx[t * 3 + 1])] = a; par[find(idx[t * 3 + 2])] = a; }
  const roots = new Set(); for (let t = 0; t < nt; t++) roots.add(find(idx[t * 3]));
  const pieces = roots.size;
  // areas, volume, base, overhang
  let area = 0, vol = 0, baseArea = 0, overArea = 0;
  const cos45 = Math.cos(Math.PI / 4);
  const normals = new Float32Array(nt * 3), areas = new Float32Array(nt), over = new Uint8Array(nt);
  for (let t = 0; t < nt; t++) {
    const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1; const ar = l / 2; nx /= l; ny /= l; nz /= l;
    normals[t * 3] = nx; normals[t * 3 + 1] = ny; normals[t * 3 + 2] = nz; areas[t] = ar; area += ar;
    vol += (pos[a] * (pos[b + 1] * pos[c + 2] - pos[b + 2] * pos[c + 1]) - pos[a + 1] * (pos[b] * pos[c + 2] - pos[b + 2] * pos[c]) + pos[a + 2] * (pos[b] * pos[c + 1] - pos[b + 1] * pos[c])) / 6;
    const zmax = Math.max(pos[a + 2], pos[b + 2], pos[c + 2]);
    if (nz < -0.999 && zmax < lo[2] + 0.05) baseArea += ar;
    else if (nz < -cos45 && Math.min(pos[a + 2], pos[b + 2], pos[c + 2]) > lo[2] + 0.3) { overArea += ar; over[t] = 1; }
  }
  const footprint = size[0] * size[1];
  const shellVol = Math.min(vol, area * 0.8); // two 0.4 mm perimeters
  // filament and time: fitted to PrusaSlicer (0.2 mm layers, 2 walls, 15 % infill, PLA), see nx-estimate.js
  const est = estimatePrint({ pos, idx: mesh.idx });
  const grams = est ? est.grams : (shellVol + Math.max(0, vol - shellVol) * 0.15) / 1000 * 1.24;
  const printSeconds = est ? est.seconds : null;
  const checks = [];
  checks.push({ id: 'water', ok: bad === 0, label: 'Closed, watertight solid', detail: bad === 0 ? 'Every edge is shared by exactly two faces.' : bad + ' open or doubled edges.' });
  const fits = size.every((s, i) => s <= bed[i] + 1e-6);
  checks.push({ id: 'bed', ok: fits, label: 'Fits the printer', detail: `${size.map(s => s.toFixed(1)).join(' × ')} mm on a ${bed.join(' × ')} mm bed.` });
  const baseOk = baseArea >= Math.min(120, footprint * 0.12);
  checks.push({ id: 'base', ok: baseOk, warn: !baseOk && baseArea > 20, label: 'Flat base on the bed', detail: `${baseArea.toFixed(0)} mm² touching the bed.` });
  const overPct = area ? (overArea / area) * 100 : 0;
  checks.push({ id: 'over', ok: overPct < 1.5, warn: overPct >= 1.5 && overPct < 12, label: 'Overhangs under 45°', detail: overPct < 0.05 ? 'No steep overhangs, no supports needed.' : `${overPct.toFixed(1)}% of the surface hangs steeper than 45° (shown red). ${overPct < 12 ? 'Small: may print fine or need a little support.' : 'Needs supports or a new orientation.'}` });
  const W = opt.wall;
  if (W) checks.push({ id: 'wall', ok: W.thin === 0, warn: W.thin > 0 && W.veryThin === 0, label: `Walls at least ${minWall} mm`, detail: W.thin === 0 ? `Checked ${W.slices} layers: no wall thinner than ${minWall} mm.` : `${W.thin} of ${W.slices} layers have walls under ${minWall} mm${W.veryThin ? `, ${W.veryThin} under 0.8 mm (too thin for a 0.4 mm nozzle)` : ''}. Worst near ${W.worst.at.toFixed(0)} mm high.` });
  if (W) checks.push({ id: 'floor', ok: W.thinFloors === 0, warn: W.thinFloors > 0, label: 'No paper-thin floors or roofs', detail: W.thinFloors === 0 ? 'Side views show nothing thinner than 0.5 mm.' : `${W.thinFloors} side views show a part under 0.5 mm thick.` });
  checks.push({ id: 'pieces', ok: pieces === 1, warn: pieces > 1, label: 'One connected piece', detail: pieces === 1 ? 'Prints as one part.' : `${pieces} separate parts or hidden holes inside. Fine for a set; otherwise something is floating.` });
  checks.push({ id: 'size', ok: Math.min(...size) >= 3, label: 'Big enough to print', detail: `Smallest side ${Math.min(...size).toFixed(1)} mm.` });
  const score = Math.round(100 * checks.reduce((s, c) => s + (c.ok ? 1 : c.warn ? 0.5 : 0), 0) / checks.length);
  return { size, lo, hi, pieces, tris: nt, volume: vol, area, baseArea, overPct, grams, printSeconds, checks, score, over, watertight: bad === 0 };
}

// Wall check, layer by layer (what the slicer sees), plus thin floors/roofs from side views.
export function wallCheck(man, minWall = 1.2) {
  const r = { slices: 0, thin: 0, veryThin: 0, thinFloors: 0, worst: null };
  const views = [[[0, 0, 0], 'height'], [[90, 0, 0], 'depth'], [[0, 90, 0], 'width']];
  for (const [rot, axis] of views) {
    const m = rot[0] || rot[1] ? man.rotate(rot) : man;
    const b = m.boundingBox(); const h = b.max[2] - b.min[2];
    const n = axis === 'height' ? Math.min(80, Math.max(12, Math.ceil(h / 1.5))) : Math.min(30, Math.max(8, Math.ceil(h / 4)));
    for (let i = 0; i < n; i++) {
      const z = b.min[2] + h * (i + 0.5) / n;
      if (axis !== 'height' && (z - b.min[2] < 5 || b.max[2] - z < 5)) continue;
      const s = m.slice(z); const a = s.area(); if (a <= 0.5) continue;
      const lost = d => a - s.offset(-d / 2, 'Round', 2, 16).offset(d / 2, 'Round', 2, 16).area();
      const tol = 2 + 0.02 * a;
      if (axis === 'height') {
        r.slices++;
        // v17k.1: a layer under 10 mm² in all is the very top of a tip (an ear, a horn, a spike), not a wall. Tips only
        // have to meet the 0.8 mm detail rule; every pointed top ends in a small dot, which is not a weak wall.
        if (a < 10) { r.tips = (r.tips || 0) + 1; if (lost(0.8) > tol) { r.thin++; r.veryThin++; } continue; }
        const l1 = lost(minWall);
        if (l1 > tol) {
          r.thin++;
          if (lost(0.8) > tol) r.veryThin++;
          if (!r.worst || l1 > r.worst.lost) r.worst = { lost: l1, axis, at: z - b.min[2] };
        }
      } else if (lost(0.5) > tol) r.thinFloors++;
    }
  }
  return r;
}

// ---------- exporters ----------
// v17j (audit fix): every exported mesh is checked first. Broken numbers stop the export; open or shared
// edges are reported so the user is told the file may not print, instead of getting it silently.
export function meshCheck(mesh) {
  const pos = mesh && mesh.pos, idx = mesh && mesh.idx;
  const r = { tris: 0, verts: 0, badIndex: 0, nonFinite: 0, degenerate: 0, collapsed: 0, duplicateFaces: 0, flipped: 0, openEdges: 0, nonManifoldEdges: 0, components: 0, ok: false };
  if (!pos || !idx || idx.length % 3 || pos.length % 3) { r.badIndex = 1; return r; }
  const nv = pos.length / 3; r.tris = idx.length / 3; r.verts = nv;
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i++) { const v = pos[i]; if (!Number.isFinite(v)) { r.nonFinite++; continue; } const k = i % 3; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; }
  // v17j.2: "flat" is judged against the model's size, so a tiny model and a big one are treated alike
  const diag = r.nonFinite ? 0 : Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]); const flatArea2 = (diag * diag) * 1e-12;
  const edges = new Map(), dir = new Map(), faces = new Set();
  const parent = new Int32Array(nv); for (let i = 0; i < nv; i++) parent[i] = i;
  const find = x => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
  const used = new Uint8Array(nv);
  for (let t = 0; t < r.tris; t++) {
    const a = idx[t * 3], b = idx[t * 3 + 1], c = idx[t * 3 + 2];
    if (!(a >= 0 && a < nv && b >= 0 && b < nv && c >= 0 && c < nv) || a % 1 || b % 1 || c % 1) { r.badIndex++; continue; }
    if (a === b || b === c || a === c) { r.degenerate++; r.collapsed++; continue; }
    const ux = pos[b * 3] - pos[a * 3], uy = pos[b * 3 + 1] - pos[a * 3 + 1], uz = pos[b * 3 + 2] - pos[a * 3 + 2];
    const vx = pos[c * 3] - pos[a * 3], vy = pos[c * 3 + 1] - pos[a * 3 + 1], vz = pos[c * 3 + 2] - pos[a * 3 + 2];
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    if (!(cx * cx + cy * cy + cz * cz > flatArea2 * flatArea2)) r.degenerate++;
    const s3 = [a, b, c].sort((x, y) => x - y), fk = s3[0] + ',' + s3[1] + ',' + s3[2];
    if (faces.has(fk)) r.duplicateFaces++; else faces.add(fk);
    used[a] = used[b] = used[c] = 1;
    const ra = find(a); parent[find(b)] = ra; parent[find(c)] = ra;
    for (const [p, q] of [[a, b], [b, c], [c, a]]) { const k = p < q ? p * nv + q : q * nv + p; edges.set(k, (edges.get(k) || 0) + 1); const dk = p * nv + q; dir.set(dk, (dir.get(dk) || 0) + 1); }
  }
  for (const n of edges.values()) { if (n === 1) r.openEdges++; else if (n > 2) r.nonManifoldEdges++; }
  // the same edge walked the same way by two triangles means one of them faces the wrong way
  for (const n of dir.values()) if (n > 1) r.flipped++;
  // separate pieces (a loose crumb or a part that does not touch the rest)
  const roots = new Set(); for (let i = 0; i < nv; i++) if (used[i]) roots.add(find(i)); r.components = roots.size;
  r.ok = r.tris > 0 && !r.badIndex && !r.nonFinite && !r.openEdges && !r.nonManifoldEdges && !r.flipped && !r.degenerate && !r.duplicateFaces;
  return r;
}
function assertExportable(mesh) {
  const r = meshCheck(mesh);
  if (!r.tris) throw new Error('There is nothing to export: the model has no triangles.');
  if (r.badIndex || r.nonFinite) throw new Error('The model has broken geometry (' + (r.badIndex ? r.badIndex + ' bad triangles' : r.nonFinite + ' invalid numbers') + '), so the file was not made. Try Repair first.');
  // v17k.5: "flat" now also means zero area (three corners on one line), not only a corner used twice
  if (r.collapsed === r.tris || r.degenerate === r.tris) throw new Error('Every triangle of the model is flat, so there is nothing to print.');
  return r;
}
// v17k.1: a sliver triangle (three corners on one line, area about 0) is removed without opening the mesh: its middle
// corner is put into the neighbour across its long edge, which is split in two. Colours (tri) follow the neighbour.
export function fixSlivers(pos, idx, tri) {
  const nt = idx.length / 3; if (!nt) return { idx, tri, fixed: 0 };
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i++) { const k = i % 3; if (pos[i] < lo[k]) lo[k] = pos[i]; if (pos[i] > hi[k]) hi[k] = pos[i]; }
  const diag = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]); const lim = diag * diag * 1e-12;
  const P = i => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
  // first, edges of zero length (two corners on the same spot) are collapsed: the two corners become one, and the
  // triangles that used that edge (now with a corner twice) are dropped
  { const eps = diag * 1e-9, par = new Map(); const root = x => { while (par.has(x)) x = par.get(x); return x; }; let merged = 0;
    for (let t = 0; t < nt; t++) for (let e = 0; e < 3; e++) { const a = root(idx[t * 3 + e]), b = root(idx[t * 3 + (e + 1) % 3]); if (a === b) continue;
      if (Math.abs(pos[a * 3] - pos[b * 3]) <= eps && Math.abs(pos[a * 3 + 1] - pos[b * 3 + 1]) <= eps && Math.abs(pos[a * 3 + 2] - pos[b * 3 + 2]) <= eps) { par.set(Math.max(a, b), Math.min(a, b)); merged++; } }
    if (merged) { const ni = [], nc = []; for (let t = 0; t < nt; t++) { const a = root(idx[t * 3]), b = root(idx[t * 3 + 1]), c = root(idx[t * 3 + 2]); if (a === b || b === c || a === c) continue; ni.push(a, b, c); if (tri) nc.push(tri[t]); }
      const again = fixSlivers(pos, Uint32Array.from(ni), tri ? Uint8Array.from(nc) : tri); return { idx: again.idx, tri: again.tri, fixed: again.fixed + merged }; } }
  const cross2 = (a, b, c) => { const A = P(a), B = P(b), C = P(c); const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], v = [C[0] - A[0], C[1] - A[1], C[2] - A[2]]; return Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]); };
  const T = Array.from({ length: nt }, (_, t) => [idx[t * 3], idx[t * 3 + 1], idx[t * 3 + 2]]); const C = tri ? Array.from(tri) : null;
  const dead = new Set(); let fixed = 0;
  const edgeOwner = new Map(); const ek = (a, b) => a + ',' + b;
  T.forEach((t, i) => { for (let e = 0; e < 3; e++) edgeOwner.set(ek(t[e], t[(e + 1) % 3]), i); });
  // bounded: slivers next to slivers (letter outlines) can make new slivers, so the work stops at a fixed limit
  const limit = nt + 64 + nt * 0.05;
  for (let i = 0; i < T.length && i < limit * 2 && fixed < limit; i++) {
    const t = T[i]; if (dead.has(i) || t[0] === t[1] || t[1] === t[2] || t[0] === t[2] || cross2(t[0], t[1], t[2]) > lim) continue;
    // the long edge (a -> b) and the corner m that lies on it
    let best = -1, bl = -1; for (let e = 0; e < 3; e++) { const A = P(t[e]), B = P(t[(e + 1) % 3]); const l = Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]); if (l > bl) { bl = l; best = e; } }
    const a = t[best], b = t[(best + 1) % 3], m = t[(best + 2) % 3];
    const j = edgeOwner.get(ek(b, a)); if (j == null || dead.has(j)) continue;
    const n = T[j]; const k = n.indexOf(b); const d = n[(k + 2) % 3]; // neighbour is (b, a, d) in some rotation
    dead.add(i); dead.add(j); fixed++;
    const add = (x, y, z) => { T.push([x, y, z]); if (C) C.push(C[j]); const id = T.length - 1; for (let e = 0; e < 3; e++) edgeOwner.set(ek(T[id][e], T[id][(e + 1) % 3]), id); };
    add(b, m, d); add(m, a, d);
  }
  if (!fixed) return { idx, tri, fixed: 0 };
  const keep = []; const keepC = [];
  for (let i = 0; i < T.length; i++) if (!dead.has(i)) { keep.push(...T[i]); if (C) keepC.push(C[i]); }
  return { idx: Uint32Array.from(keep), tri: C ? Uint8Array.from(keepC) : tri, fixed };
}
// v17j.1: triangles that use the same corner twice have no surface at all; they are left out of the file
function exportMesh(mesh, r) {
  if (!r.collapsed && !r.degenerate) return mesh;
  const { pos, idx } = mesh; const keep = [];
  for (let i = 0; i < idx.length; i += 3) { const a = idx[i], b = idx[i + 1], c = idx[i + 2]; if (a !== b && b !== c && a !== c) keep.push(a, b, c); }
  const out = { pos, idx: fixSlivers(pos, Uint32Array.from(keep)).idx };
  const again = meshCheck(out); // the file is checked again after the flat triangles are taken out
  if (!again.tris || again.badIndex || again.nonFinite) throw new Error('The model could not be cleaned for export. Try Repair first.');
  return out;
}
export function exportWarning(mesh) {
  const r = meshCheck(mesh);
  if (r.ok) return '';
  const bits = [];
  if (r.openEdges || r.nonManifoldEdges) bits.push('the model is not fully closed (' + r.openEdges + ' open and ' + r.nonManifoldEdges + ' shared edges)');
  if (r.flipped) bits.push(r.flipped + ' edges have triangles facing the wrong way');
  if (r.degenerate - r.collapsed > 0) bits.push((r.degenerate - r.collapsed) + ' flat (zero-area) triangles');
  if (r.duplicateFaces) bits.push(r.duplicateFaces + ' triangles appear twice');
  return bits.length ? 'Saved, but ' + bits.join('; ') + '. A slicer may print it wrongly: try Repair first.' : '';
}
// v17k: one line for several files (colour parts, pieces). Broken geometry stops the export (assertExportable);
// open, flipped or flat geometry in any file is named here so the user hears about it.
export function exportWarnings(list) {
  const bad = [];
  for (const it of list) { const w = exportWarning(it.mesh); if (w) bad.push('“' + it.name + '”: ' + w.replace(/^Saved, but /, '').replace(/\. A slicer may print it wrongly: try Repair first\.$/, '')); }
  if (!bad.length) return '';
  return 'Saved, but ' + bad.length + ' of ' + list.length + ' file' + (list.length > 1 ? 's have' : ' has') + ' problems a slicer may not like: ' + bad.slice(0, 4).join('; ') + (bad.length > 4 ? '; and ' + (bad.length - 4) + ' more' : '') + '. Try Repair first.';
}
export function toSTL(mesh, name = 'model') {
  mesh = exportMesh(mesh, assertExportable(mesh));
  const { pos, idx } = mesh; const nt = idx.length / 3;
  const buf = new ArrayBuffer(84 + nt * 50); const dv = new DataView(buf);
  const head = ('NEXORA ' + name).slice(0, 79);
  for (let i = 0; i < head.length; i++) dv.setUint8(i, head.charCodeAt(i) & 127);
  dv.setUint32(80, nt, true);
  let o = 84;
  for (let t = 0; t < nt; t++) {
    const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1;
    dv.setFloat32(o, nx / l, true); dv.setFloat32(o + 4, ny / l, true); dv.setFloat32(o + 8, nz / l, true); o += 12;
    for (const v of [a, b, c]) { dv.setFloat32(o, pos[v], true); dv.setFloat32(o + 4, pos[v + 1], true); dv.setFloat32(o + 8, pos[v + 2], true); o += 12; }
    o += 2;
  }
  const out = new Uint8Array(buf); verifySTL(out, mesh); return out;
}
// v17k.2: every file is read back before it is called saved. A file that does not read back the same way is an error.
export function readSTL(u8) {
  if (!u8 || u8.length < 84) throw new Error('STL too short');
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength); const n = dv.getUint32(80, true);
  if (u8.length !== 84 + n * 50) throw new Error('STL size does not match its triangle count');
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let t = 0; t < n; t++) for (let v = 0; v < 3; v++) for (let k = 0; k < 3; k++) { const x = dv.getFloat32(84 + t * 50 + 12 + v * 12 + k * 4, true); if (!Number.isFinite(x)) throw new Error('STL holds a broken number'); if (x < lo[k]) lo[k] = x; if (x > hi[k]) hi[k] = x; }
  return { tris: n, lo, hi };
}
function boxOf(mesh) { const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; const P = mesh.pos; for (let i = 0; i < P.length; i++) { const k = i % 3; if (P[i] < lo[k]) lo[k] = P[i]; if (P[i] > hi[k]) hi[k] = P[i]; } return { lo, hi }; }
function verifySTL(u8, mesh) {
  let r; try { r = readSTL(u8); } catch (e) { throw new Error('The STL file did not read back (' + e.message + '), so it was not saved.'); }
  const b = boxOf(mesh), want = mesh.idx.length / 3;
  if (r.tris !== want || r.tris === 0) throw new Error(`The STL file read back with ${r.tris} triangles instead of ${want}, so it was not saved.`);
  for (let k = 0; k < 3; k++) if (Math.abs(r.lo[k] - b.lo[k]) > 1e-3 || Math.abs(r.hi[k] - b.hi[k]) > 1e-3) throw new Error('The STL file read back with a different size, so it was not saved.');
}
// a stored (not compressed) zip: names and bytes, checked against the central directory
export function readZip(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength); const out = {}; let o = 0; const dec = new TextDecoder();
  while (o + 30 <= u8.length && dv.getUint32(o, true) === 0x04034b50) {
    const method = dv.getUint16(o + 8, true), csize = dv.getUint32(o + 18, true), size = dv.getUint32(o + 22, true), nl = dv.getUint16(o + 26, true), xl = dv.getUint16(o + 28, true);
    const name = dec.decode(u8.subarray(o + 30, o + 30 + nl)); const start = o + 30 + nl + xl;
    if (start + csize > u8.length) throw new Error('zip entry ' + name + ' runs past the end');
    out[name] = { method, size, data: u8.subarray(start, start + csize) }; o = start + csize;
  }
  const eocd = u8.length - 22; if (eocd < 0 || dv.getUint32(eocd, true) !== 0x06054b50) throw new Error('zip has no end record');
  if (dv.getUint16(eocd + 10, true) !== Object.keys(out).length) throw new Error('zip entry count does not match');
  return out;
}
function verify3MFModel(xml, nv, nt) {
  const v = (xml.match(/<vertex /g) || []).length, t = (xml.match(/<triangle /g) || []).length;
  if (v !== nv || t !== nt) throw new Error(`The 3MF model read back with ${v} corners and ${t} triangles instead of ${nv} and ${nt}, so it was not saved.`);
  if (!/unit="millimeter"/.test(xml) || !/<build>/.test(xml)) throw new Error('The 3MF model is missing its units or build list, so it was not saved.');
}

export function to3MF(mesh, name = 'model') {
  mesh = exportMesh(mesh, assertExportable(mesh));
  const { pos, idx } = mesh; const parts = [];
  const f = v => +v.toFixed(4);
  parts.push(`<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">\n<metadata name="Title">${esc(name)}</metadata>\n<metadata name="Application">NEXORA 3D Studio</metadata>\n<resources><object id="1" type="model" name="${esc(name)}"><mesh><vertices>`);
  for (let i = 0; i < pos.length; i += 3) parts.push(`<vertex x="${f(pos[i])}" y="${f(pos[i + 1])}" z="${f(pos[i + 2])}"/>`);
  parts.push('</vertices><triangles>');
  for (let i = 0; i < idx.length; i += 3) parts.push(`<triangle v1="${idx[i]}" v2="${idx[i + 1]}" v3="${idx[i + 2]}"/>`);
  parts.push('</triangles></mesh></object></resources><build><item objectid="1"/></build></model>');
  const enc = new TextEncoder();
  const out = zip([
    { name: '[Content_Types].xml', data: enc.encode('<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>') },
    { name: '_rels/.rels', data: enc.encode('<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>') },
    { name: '3D/3dmodel.model', data: enc.encode(parts.join('')) },
  ]);
  // v17k.2: read the package back: three parts, and the model holds every corner and triangle
  let z; try { z = readZip(out); } catch (e) { throw new Error('The 3MF package did not read back (' + e.message + '), so it was not saved.'); }
  for (const nm of ['[Content_Types].xml', '_rels/.rels', '3D/3dmodel.model']) if (!z[nm]) throw new Error('The 3MF package is missing ' + nm + ', so it was not saved.');
  verify3MFModel(new TextDecoder().decode(z['3D/3dmodel.model'].data), pos.length / 3, idx.length / 3);
  return out;
}
// Version 10: a slicer-ready 3MF plate. One object per colour (or per part), each with its colour in a
// basematerials list, all moved so the whole set sits centred on the printer bed with its bottom at Z = 0.
// parts: [{ name, color: '#rrggbb', mesh: { pos, idx } }], opt: { title, bed: [x, y, z] }
export function plate3MF(parts, opt = {}) {
  if (!parts.length) throw new Error('Nothing to put on the plate.');
  for (const p of parts) assertExportable(p.mesh); // v17k
  const bed = opt.bed || [256, 256, 256];
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const p of parts) for (let i = 0; i < p.mesh.pos.length; i += 3) for (let k = 0; k < 3; k++) { const v = p.mesh.pos[i + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; }
  const off = [bed[0] / 2 - (lo[0] + hi[0]) / 2, bed[1] / 2 - (lo[1] + hi[1]) / 2, -lo[2]];
  const f = v => +v.toFixed(4);
  const hex = c => (/^#[0-9a-f]{6}$/i.test(c || '') ? c.toUpperCase() : '#B0B0B0') + 'FF';
  const out = [`<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">\n`,
    `<metadata name="Title">${esc(opt.title || 'model')}</metadata>\n<metadata name="Application">NEXORA 3D Studio</metadata>\n<metadata name="CreationDate">${new Date().toISOString().slice(0, 10)}</metadata>\n`,
    `<resources>\n<basematerials id="1">`];
  for (const p of parts) out.push(`<base name="${esc(p.name || p.color || 'part')}" displaycolor="${hex(p.color)}"/>`);
  out.push('</basematerials>\n');
  parts.forEach((p, n) => {
    out.push(`<object id="${n + 2}" type="model" name="${esc(p.name || 'part ' + (n + 1))}" pid="1" pindex="${n}"><mesh><vertices>`);
    const P = p.mesh.pos; for (let i = 0; i < P.length; i += 3) out.push(`<vertex x="${f(P[i] + off[0])}" y="${f(P[i + 1] + off[1])}" z="${f(P[i + 2] + off[2])}"/>`);
    out.push('</vertices><triangles>');
    const I = p.mesh.idx; for (let i = 0; i < I.length; i += 3) out.push(`<triangle v1="${I[i]}" v2="${I[i + 1]}" v3="${I[i + 2]}"/>`);
    out.push('</triangles></mesh></object>\n');
  });
  out.push('</resources>\n<build>');
  parts.forEach((p, n) => out.push(`<item objectid="${n + 2}" printable="1"/>`));
  out.push('</build>\n</model>');
  { const xml = out.join(''); verify3MFModel(xml, parts.reduce((n, p) => n + p.mesh.pos.length / 3, 0), parts.reduce((n, p) => n + p.mesh.idx.length / 3, 0)); } // v17k.2: read back
  const enc = new TextEncoder();
  const size = [0, 1, 2].map(k => hi[k] - lo[k]);
  return { files: [
    { name: '[Content_Types].xml', data: enc.encode('<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>') },
    { name: '_rels/.rels', data: enc.encode('<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>') },
    { name: '3D/3dmodel.model', data: enc.encode(out.join('')) },
  ], size, fits: size.every((v, k) => v <= bed[k] + 1e-6), offset: off };
}
// Version 16: a multicolour 3MF as ONE object whose triangles are painted with the filament number,
// the way PrusaSlicer (slic3rpe:mmu_segmentation) and Bambu Studio / Orca (paint_color) store colour painting.
// Filament 1 = "4", 2 = "8", 3 = "0C", 4 = "1C", 5 = "2C" …; the filament colours go into the project settings too.
export const paintCode = n => n === 0 ? '4' : n === 1 ? '8' : (n - 2).toString(16).toUpperCase() + 'C';
export function paint3MF(ps, opt = {}) {
  assertExportable(ps); // v17k
  const bed = opt.bed || [256, 256, 256]; const P = ps.pos, I = ps.idx;
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { const v = P[i + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; }
  const off = [bed[0] / 2 - (lo[0] + hi[0]) / 2, bed[1] / 2 - (lo[1] + hi[1]) / 2, -lo[2]];
  const f = v => +v.toFixed(4); const cols = ps.colors.map(c => /^#[0-9a-f]{6}$/i.test(c || '') ? c.toUpperCase() : '#B0B0B0');
  const out = [`<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:slic3rpe="http://schemas.slic3r.org/3mf/2017/06">\n`,
    `<metadata name="Title">${esc(opt.title || 'model')}</metadata>\n<metadata name="Application">NEXORA 3D Studio</metadata>\n<metadata name="slic3rpe:Version3mf">1</metadata>\n<metadata name="slic3rpe:MmPaintingVersion">1</metadata>\n`,
    `<resources>\n<object id="1" type="model" name="${esc(opt.title || 'model')}"><mesh><vertices>`];
  for (let i = 0; i < P.length; i += 3) out.push(`<vertex x="${f(P[i] + off[0])}" y="${f(P[i + 1] + off[1])}" z="${f(P[i + 2] + off[2])}"/>`);
  out.push('</vertices><triangles>');
  for (let t = 0; t < I.length / 3; t++) { const c = ps.tri[t] || 0; const code = cols.length > 1 ? paintCode(c) : ''; out.push(`<triangle v1="${I[t * 3]}" v2="${I[t * 3 + 1]}" v3="${I[t * 3 + 2]}"${code ? ` slic3rpe:mmu_segmentation="${code}" paint_color="${code}"` : ''}/>`); }
  out.push('</triangles></mesh></object>\n</resources>\n<build><item objectid="1" printable="1"/></build>\n</model>');
  const enc = new TextEncoder(); const size = [0, 1, 2].map(k => hi[k] - lo[k]);
  // v17k.2: the purge table has one entry per pair of filaments. Without it, PrusaSlicer 2.7 crashed (segfault) on
  // 7-colour files with the wipe tower on, because its default table is sized for fewer filaments.
  const nCol = cols.length, purge = Array.from({ length: nCol * nCol }, (_, i) => (Math.floor(i / nCol) === i % nCol ? 0 : 140)).join(',');
  const prusaCfg = `; generated by NEXORA 3D Studio\n; filament_colour = ${cols.join(';')}\n; extruder_colour = ${cols.join(';')}\n; wiping_volumes_matrix = ${purge}\n; wiping_volumes_extruders = ${Array(nCol * 2).fill(70).join(',')}\n`;
  const bambuCfg = JSON.stringify({ filament_colour: cols, extruder_colour: cols, version: '01.09.00.00', from: 'project' });
  // v17k.2: the model is read back before it is used: every corner, every triangle, and a colour on every triangle
  const xmlP = out.join(''); verify3MFModel(xmlP, P.length / 3, I.length / 3);
  if ((xmlP.match(/ paint_color="/g) || []).length !== (cols.length > 1 ? I.length / 3 : 0)) throw new Error('The painted 3MF lost some triangle colours, so it was not saved.');
  return { files: [
    { name: '[Content_Types].xml', data: enc.encode('<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/><Default Extension="config" ContentType="text/plain"/></Types>') },
    { name: '_rels/.rels', data: enc.encode('<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>') },
    { name: '3D/3dmodel.model', data: enc.encode(xmlP) },
    { name: 'Metadata/Slic3r_PE.config', data: enc.encode(prusaCfg) },
    { name: 'Metadata/project_settings.config', data: enc.encode(bambuCfg) },
  ], size, fits: size.every((v, k) => v <= bed[k] + 1e-6), colours: cols.length, triangles: I.length / 3 };
}
// zip with deflate where the browser offers it (much smaller 3MF files); falls back to stored
export async function zipSmall(files) {
  if (typeof CompressionStream !== 'function') return zip(files);
  const enc = new TextEncoder(); const prepared = [];
  for (const f of files) {
    const d = typeof f.data === 'string' ? enc.encode(f.data) : f.data;
    let c = null;
    try { const cs = new Response(d).body.pipeThrough(new CompressionStream('deflate-raw')); c = new Uint8Array(await new Response(cs).arrayBuffer()); } catch (e) { c = null; }
    if (!c) { prepared.push({ name: f.name, raw: d, comp: null }); continue; }
    prepared.push({ name: f.name, raw: d, comp: c.length < d.length ? c : null });
  }
  return zip(prepared.map(p => ({ name: p.name, data: p.raw, deflated: p.comp })));
}
function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c])); }

// minimal ZIP writer (stored, no compression)
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(d) { let c = 0xffffffff; for (let i = 0; i < d.length; i++) c = CRC[(c ^ d[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
export function zip(files) {
  const enc = new TextEncoder(); const chunks = []; const central = []; let off = 0;
  for (const f of files) {
    const nm = enc.encode(f.name), raw = typeof f.data === 'string' ? enc.encode(f.data) : f.data, crc = crc32(raw);
    const d = f.deflated || raw, method = f.deflated ? 8 : 0;
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, method, true);
    h.setUint16(10, 0, true); h.setUint16(12, 0x21, true); h.setUint32(14, crc, true); h.setUint32(18, d.length, true); h.setUint32(22, raw.length, true);
    // align: start the file's bytes on a multiple of this (USDZ needs 64) with a padding extra field
    let ex = new Uint8Array(0);
    if (f.align > 1) { let n = (f.align - ((off + 30 + nm.length + 4) % f.align)) % f.align; ex = new Uint8Array(4 + n); const xv = new DataView(ex.buffer); xv.setUint16(0, 0x1986, true); xv.setUint16(2, n, true); }
    h.setUint16(26, nm.length, true); h.setUint16(28, ex.length, true);
    chunks.push(new Uint8Array(h.buffer), nm, ex, d);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, method, true);
    c.setUint16(12, 0, true); c.setUint16(14, 0x21, true); c.setUint32(16, crc, true); c.setUint32(20, d.length, true); c.setUint32(24, raw.length, true);
    c.setUint16(28, nm.length, true); c.setUint32(42, off, true);
    central.push(new Uint8Array(c.buffer), nm);
    off += 30 + nm.length + ex.length + d.length;
  }
  const cdSize = central.reduce((s, a) => s + a.length, 0);
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, cdSize, true); e.setUint32(16, off, true);
  const all = [...chunks, ...central, new Uint8Array(e.buffer)].filter(a => a.length);
  const out = new Uint8Array(all.reduce((s, a) => s + a.length, 0)); let p = 0; for (const a of all) { out.set(a, p); p += a.length; }
  // v17k.2: read the zip back: every file there, with its full size, before it is called saved
  let z; try { z = readZip(out); } catch (er) { throw new Error('The zip did not read back (' + er.message + '), so it was not saved.'); }
  for (const f of files) { const r = z[f.name]; const n = (f.deflated || (typeof f.data === 'string' ? enc.encode(f.data) : f.data)).length; if (!r || r.data.length !== n) throw new Error('The zip lost ' + f.name + ', so it was not saved.'); }
  return out;
}

// Track every wasm object made during a build so it can be freed afterwards.
export function installTracker(wasm) {
  let bag = null; const stack = [];
  const keep = r => { if (!bag) return; if (r instanceof wasm.Manifold || r instanceof wasm.CrossSection) bag.add(r); else if (Array.isArray(r)) r.forEach(keep); };
  for (const C of [wasm.Manifold, wasm.CrossSection]) {
    for (const [obj, names] of [[C.prototype, Object.getOwnPropertyNames(C.prototype)], [C, Object.getOwnPropertyNames(C)]]) {
      for (const n of names) {
        if (['constructor', 'delete', 'prototype', 'length', 'name', 'isDeleted', 'clone', 'isAliasOf', 'deleteLater'].includes(n)) continue;
        const d = Object.getOwnPropertyDescriptor(obj, n);
        if (!d || typeof d.value !== 'function' || !d.writable) continue;
        const f = d.value;
        obj[n] = function (...a) { const r = f.apply(this, a); keep(r); return r; };
      }
    }
  }
  // objects made with `new` cannot be caught by the wrappers above, so code that builds them calls wasm.__keep
  wasm.__keep = r => { keep(r); return r; };
  return {
    // v17h: jobs inside jobs each keep their own list, and the outer job's list comes back afterwards
    start() { stack.push(bag); bag = new Set(); },
    free(except = []) { const b = bag; bag = stack.length ? stack.pop() : null; if (!b) return 0; let n = 0; for (const o of b) if (!except.includes(o)) { try { o.delete(); n++; } catch (e) { } } return n; },
  };
}

// ---------- USDZ (Apple AR Quick Look on iPhone and iPad, and other USD programs) ----------
// parts: [{ name, color '#rrggbb', mesh { pos, idx } in printing millimetres (Z up), metal?, rough? }]
// One USDA scene (Y up, millimetres) with one mesh and one plain material per part, stored in a zip with 64-byte alignment.
export function toUSDA(parts, opt = {}) {
  const lin = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  const f = v => { const s = (Math.round(v * 1e4) / 1e4).toString(); return s === '-0' ? '0' : s; };
  const safe = (s, i) => ('p' + (i + 1) + '_' + String(s || 'part').replace(/[^A-Za-z0-9_]/g, '_')).slice(0, 48);
  let out = `#usda 1.0\n(\n    customLayerData = {\n        string creator = "NEXORA 3D Studio"\n    }\n    defaultPrim = "Root"\n    metersPerUnit = 0.001\n    upAxis = "Y"\n)\n\ndef Xform "Root" (\n    kind = "component"\n)\n{\n    def Scope "Materials"\n    {\n`;
  parts.forEach((p, i) => {
    const h = /^#[0-9a-f]{6}$/i.test(p.color || '') ? p.color : '#cccccc'; const rgb = [1, 3, 5].map(k => lin(parseInt(h.slice(k, k + 2), 16)));
    const nm = 'm' + (i + 1);
    out += `        def Material "${nm}"\n        {\n            token outputs:surface.connect = </Root/Materials/${nm}/surface.outputs:surface>\n            def Shader "surface"\n            {\n                uniform token info:id = "UsdPreviewSurface"\n                color3f inputs:diffuseColor = (${rgb.map(f).join(', ')})\n                float inputs:metallic = ${f(Math.min(1, Math.max(0, +p.metal || 0)))}\n                float inputs:roughness = ${f(Math.min(1, Math.max(0.02, p.rough == null ? 0.5 : +p.rough)))}\n                token outputs:surface\n            }\n        }\n`;
  });
  out += `    }\n`;
  parts.forEach((p, i) => {
    const P = p.mesh.pos, I = p.mesh.idx; const n = P.length / 3, t = I.length / 3;
    const pts = new Array(n); for (let v = 0; v < n; v++) pts[v] = `(${f(P[v * 3])}, ${f(P[v * 3 + 2])}, ${f(-P[v * 3 + 1])})`;
    let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; for (let v = 0; v < n; v++) { const q = [P[v * 3], P[v * 3 + 2], -P[v * 3 + 1]]; for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], q[k]); hi[k] = Math.max(hi[k], q[k]); } }
    out += `\n    def Mesh "${safe(p.name, i)}" (\n        prepend apiSchemas = ["MaterialBindingAPI"]\n    )\n    {\n        float3[] extent = [(${lo.map(f).join(', ')}), (${hi.map(f).join(', ')})]\n        int[] faceVertexCounts = [${new Array(t).fill(3).join(', ')}]\n        int[] faceVertexIndices = [${Array.from(I).join(', ')}]\n        rel material:binding = </Root/Materials/m${i + 1}>\n        point3f[] points = [${pts.join(', ')}]\n        uniform token subdivisionScheme = "none"\n    }\n`;
  });
  out += `}\n`;
  return out;
}
export function toUSDZ(parts, opt = {}) { return zip([{ name: 'model.usda', data: toUSDA(parts, opt), align: 64 }]); }
