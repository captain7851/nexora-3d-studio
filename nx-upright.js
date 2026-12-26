// NEXORA: stand an AI model upright. Picture-to-3D models keep the camera's angle, so a mug or a vase comes out
// leaning 10-20 degrees (live benchmark, 26 Dec 2026). This looks for the flattest base near the current bottom
// (within `maxTilt` degrees, so a model is never turned on its side) and returns the turn that puts it flat down.
// Pure maths, no viewer: pos is world xyz (Y up), idx triangles.
const norm = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
// area of the faces that lie on the lowest plane across direction d (facing along d), within tol of it
export function baseArea(pos, idx, d, tolFrac = 0.012) {
  let lo = Infinity, hi = -Infinity; const n = pos.length / 3;
  for (let i = 0; i < n; i++) { const t = pos[i * 3] * d[0] + pos[i * 3 + 1] * d[1] + pos[i * 3 + 2] * d[2]; if (t < lo) lo = t; if (t > hi) hi = t; }
  // d points down: the lowest points have the LARGEST projection on d
  const tol = (hi - lo) * tolFrac; let area = 0;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3; let ok = true;
    for (const v of [a, b, c]) if (pos[v] * d[0] + pos[v + 1] * d[1] + pos[v + 2] * d[2] < hi - tol) { ok = false; break; }
    if (!ok) continue;
    const u = [pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2]], w = [pos[c] - pos[a], pos[c + 1] - pos[a + 1], pos[c + 2] - pos[a + 2]];
    const nn = cross(u, w); const l = Math.hypot(nn[0], nn[1], nn[2]); if (l > 0 && dot(nn, d) / l > 0.9) area += l / 2;
  }
  return area;
}
// quaternion [x,y,z,w] turning unit vector a onto unit vector b
export function quatFromTo(a, b) {
  const c = dot(a, b); if (c > 1 - 1e-9) return [0, 0, 0, 1];
  if (c < -1 + 1e-9) { const ax = norm(Math.abs(a[0]) < 0.9 ? cross(a, [1, 0, 0]) : cross(a, [0, 1, 0])); return [ax[0], ax[1], ax[2], 0]; }
  const x = cross(a, b); const q = [x[0], x[1], x[2], 1 + c]; const l = Math.hypot(...q); return q.map(v => v / l);
}
export function findUpright(pos, idx, { maxTilt = 40, samples = 900 } = {}) {
  const down = [0, -1, 0]; const before = baseArea(pos, idx, down); let best = { d: down, area: before, tilt: 0 };
  const cosMax = Math.cos(maxTilt * Math.PI / 180); const g = Math.PI * (3 - Math.sqrt(5));
  const tryDir = d => { const tilt = Math.acos(Math.min(1, -d[1])) * 180 / Math.PI; const a = baseArea(pos, idx, d); if (a > best.area * 1.0001) best = { d, area: a, tilt }; };
  for (let i = 0; i < samples; i++) { // golden-spiral directions on the lower cap
    const y = 1 - (i + 0.5) / samples * (1 - cosMax); const r = Math.sqrt(Math.max(0, 1 - y * y)); const th = g * i;
    tryDir([r * Math.cos(th), -y, r * Math.sin(th)]);
  }
  for (let step = 4; step > 0.05; step /= 2) { // refine around the best
    const b = best.d; const e1 = norm(cross(b, Math.abs(b[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1])), e2 = cross(b, e1); const s = Math.tan(step * Math.PI / 180);
    for (const [p, q] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) { const d = norm([b[0] + s * (p * e1[0] + q * e2[0]), b[1] + s * (p * e1[1] + q * e2[1]), b[2] + s * (p * e1[2] + q * e2[2])]); if (-d[1] >= cosMax) tryDir(d); }
  }
  const worth = best.tilt > 1.5 && best.area > Math.max(before * 1.5, before + 1e-9);
  return { q: worth ? quatFromTo(best.d, down) : [0, 0, 0, 1], tilt: worth ? +best.tilt.toFixed(1) : 0, baseBefore: before, baseAfter: worth ? best.area : before, changed: worth };
}
