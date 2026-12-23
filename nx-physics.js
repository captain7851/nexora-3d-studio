// NEXORA 3D STUDIO version 5: drop parts so they fall and settle (rigid bodies, cannon-es, MIT licence).
// Pure maths plus the physics library: no DOM, so it can be tested in Node.
// Each part collides as its outer wrap (convex hull), so holes and hollows count as filled.

const UNIT = 0.02;          // simulation unit = 50 mm, which keeps sizes near 1 where the solver is steadiest
const G = 9810 * UNIT;      // real gravity, so things fall at real speed

// up to `count` corners of a point cloud that wrap it well: the farthest corner in evenly spread directions
export function hullPicks(pos, count = 72) {
  const n = pos.length / 3; if (n <= count) return Array.from({ length: n }, (_, i) => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]]);
  const dirs = []; const ga = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count - 8; i++) { const y = 1 - (i + 0.5) / (count - 8) * 2, r = Math.sqrt(1 - y * y); dirs.push([Math.cos(i * ga) * r, y, Math.sin(i * ga) * r]); }
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) dirs.push([sx, sy, sz]);
  const pick = new Set();
  for (const d of dirs) { let best = -Infinity, bi = 0; for (let i = 0; i < n; i++) { const v = pos[i * 3] * d[0] + pos[i * 3 + 1] * d[1] + pos[i * 3 + 2] * d[2]; if (v > best) { best = v; bi = i; } } pick.add(bi); }
  return [...pick].map(i => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]]);
}
// centre and volume of a closed triangle mesh
export function massProps(pos, idx) {
  let V = 0, cx = 0, cy = 0, cz = 0;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const v = (pos[a] * (pos[b + 1] * pos[c + 2] - pos[b + 2] * pos[c + 1]) - pos[a + 1] * (pos[b] * pos[c + 2] - pos[b + 2] * pos[c]) + pos[a + 2] * (pos[b] * pos[c + 1] - pos[b + 1] * pos[c])) / 6;
    V += v; cx += v * (pos[a] + pos[b] + pos[c]) / 4; cy += v * (pos[a + 1] + pos[b + 1] + pos[c + 1]) / 4; cz += v * (pos[a + 2] + pos[b + 2] + pos[c + 2]) / 4;
  }
  if (Math.abs(V) < 1e-9) return { volume: 0, centre: [0, 0, 0] };
  return { volume: Math.abs(V), centre: [cx / V, cy / V, cz / V] };
}
// a convex hull from triangles to flat polygon faces (two triangles on one side of a box become one square),
// which the collision code needs for steady face-to-face contact
export function polygonFaces(pos, idx) {
  const groups = new Map(); const V = i => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
  for (let t = 0; t < idx.length; t += 3) {
    const a = V(idx[t]), b = V(idx[t + 1]), c = V(idx[t + 2]);
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const l = Math.hypot(...n); if (l < 1e-9) continue;
    const N = n.map(x => x / l); const d = N[0] * a[0] + N[1] * a[1] + N[2] * a[2];
    let g = null; for (const x of groups.values()) if (x.N[0] * N[0] + x.N[1] * N[1] + x.N[2] * N[2] > 0.9999 && Math.abs(x.d - d) < 1e-3 * (1 + Math.abs(d))) { g = x; break; }
    if (!g) { g = { N, d, vs: new Set() }; groups.set(groups.size, g); }
    for (const k of [idx[t], idx[t + 1], idx[t + 2]]) g.vs.add(k);
  }
  const faces = [];
  for (const g of groups.values()) {
    const ids = [...g.vs]; const pts = ids.map(V); const c = [0, 1, 2].map(k => pts.reduce((s, p) => s + p[k], 0) / pts.length);
    const ax = Math.abs(g.N[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    const e1 = [g.N[1] * ax[2] - g.N[2] * ax[1], g.N[2] * ax[0] - g.N[0] * ax[2], g.N[0] * ax[1] - g.N[1] * ax[0]]; const l1 = Math.hypot(...e1); e1.forEach((x, i) => { e1[i] = x / l1; });
    const e2 = [g.N[1] * e1[2] - g.N[2] * e1[1], g.N[2] * e1[0] - g.N[0] * e1[2], g.N[0] * e1[1] - g.N[1] * e1[0]];
    const ang = pts.map(p => { const q = [p[0] - c[0], p[1] - c[1], p[2] - c[2]]; return Math.atan2(q[0] * e2[0] + q[1] * e2[1] + q[2] * e2[2], q[0] * e1[0] + q[1] * e1[1] + q[2] * e1[2]); });
    let ring = ids.map((id, i) => [id, ang[i]]).sort((a, b) => a[1] - b[1]).map(x => x[0]);
    // drop corners that sit on a straight edge, so the first three corners always give the face direction
    for (let guard = 0; guard < 3; guard++) ring = ring.filter((id, i) => { const p = V(ring[(i - 1 + ring.length) % ring.length]), q = V(id), r = V(ring[(i + 1) % ring.length]); const u = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], v = [r[0] - q[0], r[1] - q[1], r[2] - q[2]]; return Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) > 1e-6 * (1 + Math.hypot(...u) * Math.hypot(...v)); });
    if (ring.length >= 3) faces.push(ring);
  }
  return faces;
}
function rng(seed) { let a = (seed * 2654435761) >>> 0 || 7; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// bodies: [{ id, hull: {pos, idx} (convex, in the body frame with the centre of mass at 0, mm), p: [x,y,z] mm, q: [x,y,z,w], dynamic, mass }]
// returns { frames: [{ t, poses: { id: { p, q } } }], settled: seconds or null }
export function simulate(CANNON, bodies, opt = {}) {
  const fps = Math.max(1, Math.min(60, opt.fps || 24)), secs = Math.max(0.2, Math.min(60, opt.seconds || 3));
  const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -G, 0) });
  world.allowSleep = true; world.solver.iterations = 20; world.broadphase = new CANNON.SAPBroadphase(world);
  const matl = new CANNON.Material('part');
  world.addContactMaterial(new CANNON.ContactMaterial(matl, matl, { friction: opt.friction ?? 0.5, restitution: opt.bounce ?? 0.2, contactEquationStiffness: 1e7, contactEquationRelaxation: 3 }));
  if (opt.floor !== false) { const floor = new CANNON.Body({ mass: 0, material: matl }); floor.addShape(new CANNON.Plane()); floor.quaternion.setFromEuler(-Math.PI / 2, 0, 0); world.addBody(floor); }
  const r = rng(opt.seed || 1); const live = [];
  for (const b of bodies) {
    const verts = []; for (let i = 0; i < b.hull.pos.length; i += 3) verts.push(new CANNON.Vec3(b.hull.pos[i] * UNIT, b.hull.pos[i + 1] * UNIT, b.hull.pos[i + 2] * UNIT));
    const faces = polygonFaces(b.hull.pos, b.hull.idx);
    const shape = new CANNON.ConvexPolyhedron({ vertices: verts, faces });
    const body = new CANNON.Body({ mass: b.dynamic ? Math.max(1e-3, b.mass || 1) : 0, material: matl, linearDamping: 0.01, angularDamping: 0.05 });
    body.addShape(shape); body.position.set(b.p[0] * UNIT, b.p[1] * UNIT, b.p[2] * UNIT); body.quaternion.set(b.q[0], b.q[1], b.q[2], b.q[3]);
    body.sleepSpeedLimit = 0.15; body.sleepTimeLimit = 0.4;
    if (b.dynamic && opt.tumble) { body.angularVelocity.set((r() - 0.5) * 4, (r() - 0.5) * 4, (r() - 0.5) * 4); body.velocity.set((r() - 0.5) * 0.4, 0, (r() - 0.5) * 0.4); }
    world.addBody(body); if (b.dynamic) live.push([b.id, body]);
  }
  const dt = 1 / 240, sub = Math.round(240 / fps); const frames = []; let settled = null;
  const snap = t => { const poses = {}; for (const [id, bd] of live) poses[id] = { p: [bd.position.x / UNIT, bd.position.y / UNIT, bd.position.z / UNIT], q: [bd.quaternion.x, bd.quaternion.y, bd.quaternion.z, bd.quaternion.w] }; frames.push({ t: Math.round(t * 1e4) / 1e4, poses }); };
  snap(0);
  const nFrames = Math.round(secs * fps);
  for (let f = 1; f <= nFrames; f++) {
    for (let k = 0; k < sub; k++) world.step(dt);
    snap(f / fps);
    for (const [, bd] of live) if (bd.position.y < -2000 * UNIT) throw new Error('A part fell through the floor. Try a smaller drop height or less bounce.');
    if (f / fps > 0.3 && live.every(([, bd]) => bd.sleepState === CANNON.Body.SLEEPING)) { settled = f / fps; break; }
  }
  return { frames, settled };
}
