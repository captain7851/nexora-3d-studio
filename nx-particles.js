// NEXORA 3D STUDIO version 8: moving particles.
// An emitter sends out small shapes (spheres, stars, hearts, cubes) from a part's surface or from a point.
// Each one flies with its own speed, falls with gravity, slows in the air, bounces on the floor, spins,
// changes size and disappears at the end of its life. The motion is worked out step by step (semi-implicit
// Euler, 4 steps per frame) from a fixed random seed, so the same settings always give the same motion.
// Particles bounce on the floor only; they pass through parts.

export const MAX_EMITTERS = 8;
export const MAX_PARTICLES = 600; // per emitter, so playback and GLB export stay quick
export const PARTICLE_SHAPES = ['sphere', 'star', 'heart', 'cube', 'drop'];
export const EMITTER_FIELDS = [
  // [key, label, min, max, step, unit]
  ['rate', 'Particles per second', 1, 300, 1, ''],
  ['start', 'Start at', 0, 120, 0.1, 's'],
  ['emitFor', 'Keep emitting for', 0.1, 120, 0.1, 's'],
  ['life', 'Each one lives', 0.2, 20, 0.1, 's'],
  ['speed', 'Speed', 0, 1000, 5, 'mm/s'],
  ['spread', 'Spread', 0, 180, 1, '°'],
  ['gravity', 'Gravity', -2000, 2000, 10, 'mm/s²'],
  ['drag', 'Air drag', 0, 5, 0.05, ''],
  ['size', 'Size', 0.2, 40, 0.1, 'mm'],
  ['endSize', 'Size at the end', 0, 3, 0.05, '×'],
  ['spin', 'Spin', 0, 1080, 10, '°/s'],
  ['bounce', 'Floor bounce', 0, 0.95, 0.05, ''],
  ['jitter', 'Randomness', 0, 1, 0.05, ''],
];
export const EMITTER_DEF = { rate: 40, start: 0, emitFor: 2, life: 2, speed: 120, spread: 25, gravity: -300, drag: 0.3, size: 3, endSize: 0.4, spin: 180, bounce: 0.35, jitter: 0.4 };
const num = (v, d) => (typeof v === 'number' && isFinite(v) ? v : d);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const HEX = /^#[0-9a-f]{6}$/i;

export function makeEmitter(o = {}) {
  return cleanEmitter({ id: 'e' + Math.random().toString(36).slice(2, 8), name: 'Particles', shape: 'sphere', from: 'surface', dir: 'normal', source: null, at: [0, 20, 0], color: '#f4a7c0', seed: Math.floor(Math.random() * 1e6), on: true, ...EMITTER_DEF, ...o });
}
// validates one emitter from a file
export function cleanEmitter(x, ids) {
  if (!x || typeof x !== 'object') return null;
  const e = { id: typeof x.id === 'string' && /^[A-Za-z0-9_-]{1,24}$/.test(x.id) ? x.id : 'e' + Math.random().toString(36).slice(2, 8) };
  e.name = typeof x.name === 'string' && x.name.trim() ? x.name.trim().slice(0, 60) : 'Particles';
  e.shape = PARTICLE_SHAPES.includes(x.shape) ? x.shape : 'sphere';
  e.from = x.from === 'point' ? 'point' : 'surface';
  e.dir = ['normal', 'up', 'down', 'out'].includes(x.dir) ? x.dir : 'normal';
  e.source = typeof x.source === 'string' && (!ids || ids.has(x.source)) ? x.source.slice(0, 64) : null;
  if (e.from === 'surface' && !e.source) e.from = 'point';
  e.at = Array.isArray(x.at) && x.at.length === 3 && x.at.every(v => typeof v === 'number' && isFinite(v)) ? x.at.map(v => clamp(v, -1e5, 1e5)) : [0, 20, 0];
  e.color = typeof x.color === 'string' && HEX.test(x.color) ? x.color.toLowerCase() : '#f4a7c0';
  e.seed = Math.floor(clamp(num(x.seed, 1), 0, 1e9));
  e.on = x.on !== false;
  for (const [k, , lo, hi] of EMITTER_FIELDS) e[k] = clamp(num(x[k], EMITTER_DEF[k]), lo, hi);
  return e;
}
export function cleanEmitters(list, ids) {
  if (!Array.isArray(list)) return [];
  const out = [], seen = new Set();
  for (const x of list.slice(0, MAX_EMITTERS)) { const e = cleanEmitter(x, ids); if (!e || seen.has(e.id)) continue; seen.add(e.id); out.push(e); }
  return out;
}
// how many particles an emitter makes in total (capped)
export const particleCount = e => Math.max(0, Math.min(MAX_PARTICLES, Math.round(e.rate * e.emitFor)));

function rng(seed) { let s = (seed >>> 0) || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }

// surface: { tri: Float32Array world triangles } or null. Returns, for every frame of the timeline,
// each particle's position, turn (quaternion) and size (0 = not alive yet or gone).
// { n, frames, times, pos: Float32Array(frames*n*3), quat: Float32Array(frames*n*4), scale: Float32Array(frames*n) }
export function simulateParticles(e, surface, floorY, fps, len) {
  const n = particleCount(e), frames = Math.max(2, Math.round(len * fps) + 1);
  const pos = new Float32Array(frames * n * 3), quat = new Float32Array(frames * n * 4), scale = new Float32Array(frames * n);
  const times = Float32Array.from({ length: frames }, (_, i) => Math.min(len, i / fps));
  const R = rng(e.seed * 7919 + 13); const J = e.jitter;
  // where each particle starts and how it moves at first
  let cdf = null, tri = surface?.tri; const nt = tri ? Math.floor(tri.length / 9) : 0;
  if (e.from === 'surface' && nt) { cdf = new Float64Array(nt); let acc = 0; for (let t = 0; t < nt; t++) { const o = t * 9; const ax = tri[o + 3] - tri[o], ay = tri[o + 4] - tri[o + 1], az = tri[o + 5] - tri[o + 2], bx = tri[o + 6] - tri[o], by = tri[o + 7] - tri[o + 1], bz = tri[o + 8] - tri[o + 2]; acc += Math.hypot(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx) / 2; cdf[t] = acc; } if (acc <= 0) cdf = null; }
  let cx = 0, cy = 0, cz = 0; if (nt) { for (let k = 0; k < nt * 9; k += 3) { cx += tri[k]; cy += tri[k + 1]; cz += tri[k + 2]; } cx /= nt * 3; cy /= nt * 3; cz /= nt * 3; }
  const P = new Float64Array(n * 3), V = new Float64Array(n * 3), born = new Float64Array(n), life = new Float64Array(n), axis = new Float64Array(n * 3), spin = new Float64Array(n), sz = new Float64Array(n), ang0 = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    born[i] = e.start + (n > 1 ? i / n * e.emitFor : 0) + (R() - 0.5) * J * (e.emitFor / Math.max(1, n));
    life[i] = e.life * (1 + (R() - 0.5) * J * 0.6);
    let px = e.at[0], py = e.at[1], pz = e.at[2], nx = 0, ny = 1, nz = 0;
    if (cdf) {
      const r = R() * cdf[nt - 1]; let lo = 0, hi = nt - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (cdf[m] < r) lo = m + 1; else hi = m; }
      const o = lo * 9; let a = R(), b = R(); if (a + b > 1) { a = 1 - a; b = 1 - b; }
      const ax = tri[o + 3] - tri[o], ay = tri[o + 4] - tri[o + 1], az = tri[o + 5] - tri[o + 2], bx = tri[o + 6] - tri[o], by = tri[o + 7] - tri[o + 1], bz = tri[o + 8] - tri[o + 2];
      px = tri[o] + ax * a + bx * b; py = tri[o + 1] + ay * a + by * b; pz = tri[o + 2] + az * a + bz * b;
      nx = ay * bz - az * by; ny = az * bx - ax * bz; nz = ax * by - ay * bx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    }
    if (e.dir === 'up') { nx = 0; ny = 1; nz = 0; } else if (e.dir === 'down') { nx = 0; ny = -1; nz = 0; }
    else if (e.dir === 'out' || (e.dir === 'normal' && !cdf)) { if (cdf) { nx = px - cx; ny = py - cy; nz = pz - cz; } else { const u = R() * 2 - 1, f = R() * Math.PI * 2, s = Math.sqrt(1 - u * u); nx = s * Math.cos(f); ny = u; nz = s * Math.sin(f); } const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l; }
    // a direction inside the spread cone around (nx, ny, nz)
    const ca = Math.cos(e.spread * Math.PI / 180), cz2 = 1 - R() * (1 - ca), sa = Math.sqrt(Math.max(0, 1 - cz2 * cz2)), ph = R() * Math.PI * 2;
    let tx = Math.abs(nx) < 0.9 ? 1 : 0, ty = tx ? 0 : 1, tz = 0; let bx2 = ny * tz - nz * ty, by2 = nz * tx - nx * tz, bz2 = nx * ty - ny * tx; let l = Math.hypot(bx2, by2, bz2); bx2 /= l; by2 /= l; bz2 /= l;
    tx = by2 * nz - bz2 * ny; ty = bz2 * nx - bx2 * nz; tz = bx2 * ny - by2 * nx;
    const dx = nx * cz2 + (bx2 * Math.cos(ph) + tx * Math.sin(ph)) * sa, dy = ny * cz2 + (by2 * Math.cos(ph) + ty * Math.sin(ph)) * sa, dz = nz * cz2 + (bz2 * Math.cos(ph) + tz * Math.sin(ph)) * sa;
    const sp = e.speed * (1 + (R() - 0.5) * J);
    P[i * 3] = px; P[i * 3 + 1] = py; P[i * 3 + 2] = pz; V[i * 3] = dx * sp; V[i * 3 + 1] = dy * sp; V[i * 3 + 2] = dz * sp;
    let ux = R() * 2 - 1, uy = R() * 2 - 1, uz = R() * 2 - 1; l = Math.hypot(ux, uy, uz) || 1; axis[i * 3] = ux / l; axis[i * 3 + 1] = uy / l; axis[i * 3 + 2] = uz / l;
    spin[i] = e.spin * Math.PI / 180 * (1 + (R() - 0.5) * J) * (R() < 0.5 ? -1 : 1); ang0[i] = R() * Math.PI * 2;
    sz[i] = e.size * (1 + (R() - 0.5) * J * 0.8);
  }
  const sub = 4, dt = 1 / (fps * sub); const drag = Math.exp(-e.drag * dt);
  const fy = floorY ?? -Infinity;
  let simT = 0; const alive = new Uint8Array(n);
  for (let f = 0; f < frames; f++) {
    const t = times[f];
    // move everyone up to time t
    while (simT + 1e-9 < t) {
      const h = Math.min(dt, t - simT); simT += h;
      for (let i = 0; i < n; i++) {
        if (simT < born[i] || simT > born[i] + life[i]) continue; const k = i * 3;
        if (!alive[i]) { alive[i] = 1; continue; } // first step: stay at the start point
        V[k + 1] += e.gravity * h; const d = h === dt ? drag : Math.exp(-e.drag * h); V[k] *= d; V[k + 1] *= d; V[k + 2] *= d;
        P[k] += V[k] * h; P[k + 1] += V[k + 1] * h; P[k + 2] += V[k + 2] * h;
        const rad = sz[i] / 2;
        if (P[k + 1] - rad < fy) { P[k + 1] = fy + rad; if (V[k + 1] < 0) { V[k + 1] = -V[k + 1] * e.bounce; V[k] *= 0.8; V[k + 2] *= 0.8; spin[i] *= 0.7; } }
      }
    }
    for (let i = 0; i < n; i++) {
      const o = (f * n + i), age = t - born[i];
      pos[o * 3] = P[i * 3]; pos[o * 3 + 1] = P[i * 3 + 1]; pos[o * 3 + 2] = P[i * 3 + 2];
      const a = ang0[i] + spin[i] * Math.max(0, age), s = Math.sin(a / 2);
      quat[o * 4] = axis[i * 3] * s; quat[o * 4 + 1] = axis[i * 3 + 1] * s; quat[o * 4 + 2] = axis[i * 3 + 2] * s; quat[o * 4 + 3] = Math.cos(a / 2);
      if (age < 0 || age > life[i]) scale[o] = 0;
      else { const u = age / life[i]; const grow = Math.min(1, age / Math.min(0.08, life[i] * 0.2)); scale[o] = sz[i] * (1 + (e.endSize - 1) * u) * grow; }
    }
  }
  return { n, frames, times, pos, quat, scale, fps, len };
}
// the state at time t (nearest frame)
export function frameAt(sim, t) { return Math.max(0, Math.min(sim.frames - 1, Math.round(t * sim.fps))); }
