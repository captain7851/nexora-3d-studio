// NEXORA print estimate: filament (grams) and print time for a closed mesh, for the most common beginner settings
// (0.2 mm layers, 2 walls, 15 % infill, PLA 1.75 mm). The numbers are fitted to PrusaSlicer on real products and
// simple shapes (tests/print-estimate-calibrate.mjs) and checked on objects that were NOT used for fitting
// (tests/print-estimate.mjs). It is an estimate: the real slicer and settings decide.
export const PROFILE = { layer: 0.2, walls: 2, infill: 0.15, material: 'PLA', density: 1.24 };
export function features(mesh) {
  const { pos, idx } = mesh; let V = 0, A = 0, Ah = 0, zmin = Infinity, zmax = -Infinity;
  for (let i = 0; i < pos.length; i += 3) { const z = pos[i + 2]; if (z < zmin) zmin = z; if (z > zmax) zmax = z; }
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz); const ar = l / 2; A += ar;
    if (l > 0 && Math.abs(nz / l) > 0.95) Ah += ar;
    V += (pos[a] * (pos[b + 1] * pos[c + 2] - pos[b + 2] * pos[c + 1]) - pos[a + 1] * (pos[b] * pos[c + 2] - pos[b + 2] * pos[c]) + pos[a + 2] * (pos[b] * pos[c + 1] - pos[b + 1] * pos[c])) / 6;
  }
  V = Math.abs(V); const H = Math.max(0, zmax - zmin); const layers = Math.max(1, Math.ceil(H / PROFILE.layer));
  const shell = Math.min(V, A * 0.9); const inner = Math.max(0, V - shell);
  return { volume: V, area: A, horizArea: Ah, height: H, layers, shell, inner };
}
// fitted coefficients (see tests/print-estimate-fit.json); replaced only by re-running the calibration
export const COEF = { g: [1.043, 0.1534], t: [197.909, 29.442, 6.983] };
// accuracy on products NOT used for fitting (12): filament median 6.4 % (max 11 %), time median 3 % (max 27 %);
// on all held-out objects (18, incl. thin pins and tiny cubes): filament median 7 %, time median 6 %, worst about 50 %.
export const ACCURACY = { gramsTypicalPct: 7, timeTypicalPct: 6, worstPct: 50 };
export function estimate(mesh, coef = COEF) {
  const f = features(mesh); if (!coef || !f.volume) return null;
  const g = Math.max(0, coef.g[0] * f.shell + coef.g[1] * f.inner) * PROFILE.density / 1000;
  const sec = Math.max(0, coef.t[0] * g + coef.t[1] * f.horizArea / 100 + coef.t[2] * f.layers);
  return { grams: g, seconds: sec, metres: g / PROFILE.density / (Math.PI * 0.875 ** 2) , ...f };
}
export function timeText(s) { const m = Math.round(s / 60); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min'; }
