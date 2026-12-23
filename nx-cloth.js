// NEXORA 3D STUDIO version 8: cloth drape.
// A sheet of cloth (a grid of points joined by springs) falls onto the chosen parts and the floor and settles.
// Method: position-based dynamics with many small steps (Müller et al., "Position Based Dynamics", 2007;
// "Small Steps in Physics Simulation", 2019). Collisions: each point is pushed out of the parts using the
// closest point on their surface (from the ray tracer's search tree). The cloth does not collide with itself.
// The settled sheet can then be thickened into a closed, printable shell with Manifold's level set.
import { buildBVH, makeTracer, triNormal } from './nx-trace.js';

export const CLOTH_LIMITS = { minRes: 12, maxRes: 80, maxSteps: 900 };

// the starting sheet: res × res points, square or round (a square grid mapped onto a disc so the hem is smooth)
export function clothSheet({ size = 120, res = 40, shape = 'square', center = [0, 0], y = 100 }) {
  res = Math.max(CLOTH_LIMITS.minRes, Math.min(CLOTH_LIMITS.maxRes, Math.round(res)));
  const n = res * res, p = new Float64Array(n * 3), h = size / 2;
  for (let j = 0; j < res; j++) for (let i = 0; i < res; i++) {
    let u = i / (res - 1) * 2 - 1, v = j / (res - 1) * 2 - 1;
    if (shape === 'round') { const uu = u * Math.sqrt(1 - v * v / 2), vv = v * Math.sqrt(1 - u * u / 2); u = uu; v = vv; }
    const k = (j * res + i) * 3; p[k] = center[0] + u * h; p[k + 1] = y; p[k + 2] = center[1] + v * h;
  }
  const idx = [];
  for (let j = 0; j < res - 1; j++) for (let i = 0; i < res - 1; i++) {
    const a = j * res + i, b = a + 1, c = a + res, d = c + 1;
    if ((i + j) % 2) idx.push(a, c, b, b, c, d); else idx.push(a, c, d, a, d, b);
  }
  return { res, p, idx: Uint32Array.from(idx) };
}

// springs: neighbours (stretch), diagonals (shear), every second point (bending)
function springs(res, p) {
  const A = [], B = [], kind = [];
  const add = (a, b, k) => { A.push(a); B.push(b); kind.push(k); };
  for (let j = 0; j < res; j++) for (let i = 0; i < res; i++) {
    const a = j * res + i;
    if (i + 1 < res) add(a, a + 1, 0); if (j + 1 < res) add(a, a + res, 0);
    if (i + 1 < res && j + 1 < res) { add(a, a + res + 1, 1); add(a + 1, a + res, 1); }
    if (i + 2 < res) add(a, a + 2, 2); if (j + 2 < res) add(a, a + 2 * res, 2);
  }
  const m = A.length, a = Int32Array.from(A), b = Int32Array.from(B), k = Uint8Array.from(kind), L = new Float64Array(m);
  for (let s = 0; s < m; s++) { const x = p[b[s] * 3] - p[a[s] * 3], y = p[b[s] * 3 + 1] - p[a[s] * 3 + 1], z = p[b[s] * 3 + 2] - p[a[s] * 3 + 2]; L[s] = Math.hypot(x, y, z); }
  return { m, a, b, k, L };
}

// colliders: one Float32Array of world triangles (9 numbers each) per part; floorY: the floor height, or null
// opt: { size, res, shape, center:[x,z], y (start height), stiff 0..1 (bending), friction 0..1, gap (mm kept from parts), secs, onProgress }
export async function simulateCloth(colliders, floorY, opt = {}) {
  const sheet = clothSheet(opt); const { res, idx } = sheet; const p = sheet.p; const n = res * res;
  const q = Float64Array.from(p); // where each point was one step ago
  const S = springs(res, p);
  // one search tree per part, so the inside test works where parts overlap (a head on a body)
  const parts = (Array.isArray(colliders) ? colliders : colliders ? [colliders] : []).filter(t => t && t.length >= 9).map(t => {
    const B = buildBVH(t), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let k = 0; k < t.length; k += 3) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], t[k + a]); hi[a] = Math.max(hi[a], t[k + a]); }
    return { B, tr: makeTracer(B), lo, hi };
  });
  const gap = Math.max(0.05, opt.gap ?? 1), fr = Math.max(0, Math.min(1, opt.friction ?? 0.5));
  const bendK = Math.max(0, Math.min(1, opt.stiff ?? 0.15)) * 0.5, shearK = 0.6;
  const secs = Math.max(0.3, Math.min(6, opt.secs ?? 2.5)), fps = 60, sub = 10, dt = 1 / (fps * sub), g = -9810 * dt * dt; // mm and seconds
  const frames = Math.min(CLOTH_LIMITS.maxSteps, Math.round(secs * fps));
  const hit = { d: 0, x: 0, y: 0, z: 0, tri: 0 }, nr = [0, 0, 0];
  const reach = gap * 4 + 2; let contacts = 0, moved = Infinity, frame = 0;
  for (frame = 0; frame < frames; frame++) {
    for (let s = 0; s < sub; s++) {
      // move: keep the speed (a little air drag) and add gravity
      for (let i = 0; i < n; i++) {
        const k = i * 3;
        for (let a = 0; a < 3; a++) { const v = (p[k + a] - q[k + a]) * 0.999; q[k + a] = p[k + a]; p[k + a] += v + (a === 1 ? g : 0); }
      }
      // springs (two passes, so the cloth stretches less under its own weight)
      for (let pass = 0; pass < 2; pass++) for (let c = 0; c < S.m; c++) {
        const w = S.k[c] === 0 ? 1 : S.k[c] === 1 ? shearK : bendK; if (!w) continue;
        const ia = S.a[c] * 3, ib = S.b[c] * 3; const dx = p[ib] - p[ia], dy = p[ib + 1] - p[ia + 1], dz = p[ib + 2] - p[ia + 2];
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz); if (d < 1e-9) continue;
        const f = (d - S.L[c]) / d * 0.5 * w; if (S.k[c] === 2 && d < S.L[c]) continue; // bending resists stretching apart only, so folds can form
        p[ia] += dx * f; p[ia + 1] += dy * f; p[ia + 2] += dz * f; p[ib] -= dx * f; p[ib + 1] -= dy * f; p[ib + 2] -= dz * f;
      }
      // collisions with the parts and the floor; friction slows the sliding part of the step
      contacts = 0;
      for (let i = 0; i < n; i++) {
        const k = i * 3; let cx = 0, cy = 0, cz = 0, touched = false; const bx = p[k], by = p[k + 1], bz = p[k + 2];
        for (const { B, tr, lo, hi } of parts) {
          if (!(p[k] > lo[0] - reach && p[k] < hi[0] + reach && p[k + 1] > lo[1] - reach && p[k + 1] < hi[1] + reach && p[k + 2] > lo[2] - reach && p[k + 2] < hi[2] + reach)) continue;
          if (!tr.closest(p[k], p[k + 1], p[k + 2], reach, hit)) continue;
          triNormal(B.T, hit.tri, nr);
          const ox = p[k] - hit.x, oy = p[k + 1] - hit.y, oz = p[k + 2] - hit.z; const side = ox * nr[0] + oy * nr[1] + oz * nr[2];
          if (side < 0 || hit.d < gap) {
            // outside but too close: push straight out from the surface; inside: push out along the face's outward side
            let ux, uy, uz; if (side >= 0 && hit.d > 1e-6) { ux = ox / hit.d; uy = oy / hit.d; uz = oz / hit.d; } else { ux = nr[0]; uy = nr[1]; uz = nr[2]; }
            p[k] = hit.x + ux * gap; p[k + 1] = hit.y + uy * gap; p[k + 2] = hit.z + uz * gap; cx = ux; cy = uy; cz = uz; touched = true;
          }
        }
        if (floorY != null && p[k + 1] < floorY + gap) { p[k + 1] = floorY + gap; cx = 0; cy = 1; cz = 0; touched = true; }
        if (touched) {
          // friction on the step's sliding part (position-based: static if the slide is small next to the push, else slowed)
          contacts++;
          const push = Math.hypot(p[k] - bx, p[k + 1] - by, p[k + 2] - bz);
          const vx = p[k] - q[k], vy = p[k + 1] - q[k + 1], vz = p[k + 2] - q[k + 2]; const vn = vx * cx + vy * cy + vz * cz;
          const tx = vx - vn * cx, ty = vy - vn * cy, tz = vz - vn * cz; const tl = Math.hypot(tx, ty, tz);
          if (tl > 1e-12) { const keep = tl < fr * 1.6 * push + fr * 0.002 ? 1 : Math.min(1, fr * push / tl + fr * 0.3); p[k] -= tx * keep; p[k + 1] -= ty * keep; p[k + 2] -= tz * keep; }
        }
      }
    }
    if (frame % 10 === 9) {
      moved = 0; for (let k = 0; k < n * 3; k++) moved = Math.max(moved, Math.abs(p[k] - q[k]) * fps * sub);
      if (opt.onProgress) { if (await opt.onProgress(frame / frames, p) === false) return null; }
      if (frame > fps * 0.8 && moved < 2) break; // settled: nothing moves faster than 2 mm a second
    }
  }
  let stretch = 0; for (let c = 0; c < S.m; c++) if (S.k[c] === 0) { const ia = S.a[c] * 3, ib = S.b[c] * 3; stretch = Math.max(stretch, Math.hypot(p[ib] - p[ia], p[ib + 1] - p[ia + 1], p[ib + 2] - p[ia + 2]) / S.L[c] - 1); }
  return { pos: Float32Array.from(p), idx, res, frames: frame, settled: moved < 2, contacts: contacts / n, stretch };
}

// one point's distance to the cloth sheet, for the thick shell
export function clothDistance(pos, idx) {
  const tri = new Float32Array(idx.length * 3);
  for (let t = 0; t < idx.length; t++) { tri[t * 3] = pos[idx[t] * 3]; tri[t * 3 + 1] = pos[idx[t] * 3 + 1]; tri[t * 3 + 2] = pos[idx[t] * 3 + 2]; }
  const B = buildBVH(tri), tr = makeTracer(B), hit = { d: 0, x: 0, y: 0, z: 0, tri: 0 };
  return (x, y, z, maxD) => (tr.closest(x, y, z, maxD, hit) ? hit.d : maxD);
}

// the cloth as a closed solid of the given thickness: every point closer than thick/2 to the sheet.
// wasm is the Manifold module; maxCells caps the work. Returns { pos, idx, cell, coarse } in world space, or null.
export function thickenCloth(wasm, pos, idx, thick = 2, maxCells = 2.4e6) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let k = 0; k < pos.length; k += 3) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], pos[k + a]); hi[a] = Math.max(hi[a], pos[k + a]); }
  const pad = thick; const box = { min: lo.map(v => v - pad), max: hi.map(v => v + pad) };
  const vol = (box.max[0] - box.min[0]) * (box.max[1] - box.min[1]) * (box.max[2] - box.min[2]);
  const cell = Math.max(thick * 0.45, Math.cbrt(vol / maxCells));
  const dist = clothDistance(pos, idx), half = thick / 2, cap = thick * 2 + cell * 2;
  let m = null;
  try {
    // Manifold keeps the inside where the function is positive
    m = wasm.Manifold.levelSet(v => half - dist(v[0], v[1], v[2], cap), box, cell);
    if (!m || m.isEmpty()) return null;
    const parts = m.decompose(); if (parts.length > 1) { let best = 0; parts.forEach((x, i) => { if (x.volume() > parts[best].volume()) best = i; }); m.delete(); m = parts[best]; parts.forEach((x, i) => { if (i !== best) x.delete(); }); } else parts.forEach(x => { if (x !== m) x.delete?.(); });
    if (m.simplify) { const s2 = m.simplify(Math.min(0.05, thick * 0.03)); m.delete(); m = s2; }
    if (m.isEmpty() || m.status() !== 'NoError') return null;
    const out = m.getMesh(); const np = out.numProp, nv = out.vertProperties.length / np, P = new Float32Array(nv * 3);
    for (let i = 0; i < nv; i++) { P[i * 3] = out.vertProperties[i * np]; P[i * 3 + 1] = out.vertProperties[i * np + 1]; P[i * 3 + 2] = out.vertProperties[i * np + 2]; }
    return { pos: P, idx: Uint32Array.from(out.triVerts), cell, coarse: cell > thick * 0.8, volume: m.volume() };
  } finally { try { m?.delete(); } catch { } }
}
