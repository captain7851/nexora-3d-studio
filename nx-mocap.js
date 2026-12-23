// NEXORA 3D STUDIO version 13: motion from a video of a person (motion capture in the browser).
// A small AI model, MoveNet Lightning (Google, Apache-2.0), finds 17 body points in each video frame.
// This file turns those points into bone turns for NEXORA's 11-bone character rig.
// The video never leaves the browser. One camera sees the picture plane only, so the motion is flat:
// arms and legs swing, bend and lift as seen from the front; turning towards or away from the camera is not captured.
import * as R from './nx-rig.js';

export const KEYPOINTS = ['nose', 'eyeL', 'eyeR', 'earL', 'earR', 'sL', 'sR', 'eL', 'eR', 'wL', 'wR', 'hL', 'hR', 'kL', 'kR', 'aL', 'aR'];
const K = Object.fromEntries(KEYPOINTS.map((k, i) => [k, i]));
export const MIN_SCORE = 0.3;
const deg = Math.PI / 180;
const wrap = a => { while (a > 180) a -= 360; while (a < -180) a += 360; return a; };
const ang = v => Math.atan2(v[1], v[0]) / deg;

// one model answer ([17][y, x, score] in 0..1 of a square picture) → points in a y-up frame [x, y, score]
export function fromMoveNet(out, mirror = false) {
  const pts = out.map(([y, x, s]) => [mirror ? 1 - x : x, 1 - y, s]);
  return mirror ? swapSides(pts) : pts;
}
// swap left and right (a person who faces away from the camera, or a mirrored selfie video)
export function swapSides(pts) { const out = pts.slice(); for (const [a, b] of [['eyeL', 'eyeR'], ['earL', 'earR'], ['sL', 'sR'], ['eL', 'eR'], ['wL', 'wR'], ['hL', 'hR'], ['kL', 'kR'], ['aL', 'aR']]) { out[K[a]] = pts[K[b]]; out[K[b]] = pts[K[a]]; } return out; }

// fill points the model was unsure about from the nearest sure frames, then smooth gently (3-frame window, twice)
export function cleanSequence(seq, min = MIN_SCORE) {
  const n = seq.length; if (!n) return [];
  const out = seq.map(f => f.map(p => p.slice()));
  for (let k = 0; k < 17; k++) {
    const good = []; for (let i = 0; i < n; i++) if (seq[i][k][2] >= min) good.push(i);
    if (!good.length) continue;
    for (let i = 0; i < n; i++) {
      if (seq[i][k][2] >= min) continue;
      let a = -1, b = -1; for (const g of good) { if (g < i) a = g; else { b = g; break; } }
      const A = a >= 0 ? seq[a][k] : null, B = b >= 0 ? seq[b][k] : null;
      if (A && B) { const t = (i - a) / (b - a); out[i][k] = [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, min]; }
      else { const C = A || B; out[i][k] = [C[0], C[1], min]; }
    }
    for (let pass = 0; pass < 2; pass++) {
      const prev = out.map(f => f[k].slice());
      for (let i = 1; i < n - 1; i++) for (let c = 0; c < 2; c++) out[i][k][c] = (prev[i - 1][c] + 2 * prev[i][c] + prev[i + 1][c]) / 4;
    }
  }
  return out;
}
// how much of the person the model saw well (0..1): the share of sure points over all frames
export function coverage(seq, min = MIN_SCORE) { let ok = 0, all = 0; for (const f of seq) for (let k = 5; k < 17; k++) { all++; if (f[k][2] >= min) ok++; } return all ? ok / all : 0; }

const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const sub2 = (a, b) => [a[0] - b[0], a[1] - b[1]];
// the bones that the video drives, by name: [from point, to point]
const LIMBS = { 'Upper arm L': ['sL', 'eL'], 'Lower arm L': ['eL', 'wL'], 'Upper arm R': ['sR', 'eR'], 'Lower arm R': ['eR', 'wR'], 'Upper leg L': ['hL', 'kL'], 'Lower leg L': ['kL', 'aL'], 'Upper leg R': ['hR', 'kR'], 'Lower leg R': ['kR', 'aR'] };

// which bones can follow a front-on video: a bone that points mostly towards the camera (like the legs of a seated toy)
// has almost no length in the picture plane, so it is left still
export function drivableBones(rig) {
  const out = {};
  rig.bones.forEach((b, i) => { const d = [b.tail[0] - b.head[0], b.tail[1] - b.head[1], b.tail[2] - b.head[2]]; const L = Math.hypot(...d) || 1; out[b.name] = { i, flat: Math.hypot(d[0], d[1]) / L >= 0.35, rest: ang([d[0], d[1]]) }; });
  return out;
}

const norm3 = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); };
const rot3 = M => [M[0], M[1], M[2], M[4], M[5], M[6], M[8], M[9], M[10]];
const tmul = (A, v) => [A[0] * v[0] + A[3] * v[1] + A[6] * v[2], A[1] * v[0] + A[4] * v[1] + A[7] * v[2], A[2] * v[0] + A[5] * v[1] + A[8] * v[2]];
// the shortest turn that takes direction u onto direction v (both unit), as a row-major 3x3
function turnOnto(u, v) {
  const c = Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1] + u[2] * v[2])); let ax = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; let s = Math.hypot(...ax);
  if (s < 1e-9) { if (c > 0) return [1, 0, 0, 0, 1, 0, 0, 0, 1]; ax = Math.abs(u[0]) < 0.9 ? [0, -u[2], u[1]] : [-u[2], 0, u[0]]; s = Math.hypot(...ax); }
  const [x, y, z] = ax.map(a => a / s); const a = Math.acos(c); const C = Math.cos(a), S = Math.sin(a), t = 1 - C;
  return [t * x * x + C, t * x * y - S * z, t * x * z + S * y, t * x * y + S * z, t * y * y + C, t * y * z - S * x, t * x * z - S * y, t * y * z + S * x, t * z * z + C];
}
// one frame of points (y-up, 0..1) → a pose for the rig (Euler degrees per bone)
// The body leans and the head tilts in the picture plane. Each arm and leg bone is turned the shortest way from where it
// points at rest onto where the person's limb points, so an arm that rests forward (like a toy holding a heart) still
// lifts, waves and spreads. Legs that rest pointing at the camera (a seated toy) are left still.
export function poseFromPoints(pts, rig, opt = {}) {
  const B = drivableBones(rig); const pose = rig.bones.map(() => [0, 0, 0]); const p = k => pts[K[k]];
  const amount = opt.amount ?? 1;
  const set = (name, e) => { const b = B[name]; if (b) pose[b.i] = e.map(v => Math.round(wrap(v) * amount * 100) / 100); };
  const sh = mid(p('sL'), p('sR')), hp = mid(p('hL'), p('hR'));
  const lean = wrap(ang(sub2(sh, hp)) - 90); const half = lean / 2;
  set('Hips', [0, 0, half]); set('Chest', [0, 0, half]);
  if (B.Head && B.Head.flat) set('Head', [0, 0, wrap(ang(sub2(p('nose'), sh)) - 90 - lean) * 0.6]);
  const drive = (name, from, to) => {
    const b = B[name]; if (!b) return; const bone = rig.bones[b.i];
    const target = norm3([p(to)[0] - p(from)[0], p(to)[1] - p(from)[1], 0]);
    const mats = R.boneMatrices(rig, pose); const parentRot = bone.parent >= 0 ? rot3(mats[bone.parent]) : [1, 0, 0, 0, 1, 0, 0, 0, 1];
    const local = tmul(parentRot, target); const u = norm3([bone.tail[0] - bone.head[0], bone.tail[1] - bone.head[1], bone.tail[2] - bone.head[2]]);
    set(name, R.matToEuler(turnOnto(u, local)));
  };
  for (const side of ['L', 'R']) {
    drive('Upper arm ' + side, 's' + side, 'e' + side); drive('Lower arm ' + side, 'e' + side, 'w' + side);
    if (B['Upper leg ' + side]?.flat) { drive('Upper leg ' + side, 'h' + side, 'k' + side); if (B['Lower leg ' + side]?.flat) drive('Lower leg ' + side, 'k' + side, 'a' + side); }
  }
  return pose;
}

// a whole clip: points per frame → frames NEXORA's motion tools understand ({ t, pose, p, r, s })
// opt: fps, height (character height in mm, for moving the whole character), move (follow the person across the picture), amount
export function framesFromPoints(seq, rig, opt = {}) {
  const fps = opt.fps || 12; const clean = cleanSequence(seq); if (!clean.length) return { frames: [], end: 0 };
  const t0 = opt.t0 || 0;
  // the person's height in the picture, from the first frames: nose to the ankles
  const tall = clean.slice(0, Math.min(10, clean.length)).map(f => f[K.nose][1] - Math.min(f[K.aL][1], f[K.aR][1])).sort((a, b) => a - b)[0] || 0.5;
  const k = (opt.height || 100) / Math.max(0.15, tall * 1.08);
  const start = mid(clean[0][K.hL], clean[0][K.hR]);
  const frames = clean.map((pts, i) => {
    const hp = mid(pts[K.hL], pts[K.hR]);
    const p = opt.move ? [Math.round((hp[0] - start[0]) * k * 100) / 100, Math.round((hp[1] - start[1]) * k * 100) / 100, 0] : [0, 0, 0];
    return { t: Math.round((t0 + i / fps) * 1000) / 1000, pose: poseFromPoints(pts, rig, opt), p, r: [0, 0, 0], s: [1, 1, 1] };
  });
  // keep each bone's angle next to the one before it, so 179° then −179° plays as a 2° step
  for (let i = 1; i < frames.length; i++) frames[i].pose = frames[i].pose.map((v, j) => v.map((a, c) => { const pr = frames[i - 1].pose[j][c]; let x = a; while (x - pr > 180) x -= 360; while (x - pr < -180) x += 360; return x; }));
  return { frames, end: frames.at(-1).t };
}

// where each driven bone's far end lands in the picture plane for a pose (used by the tests and the preview)
export function boneTips2D(rig, pose) { const mats = R.boneMatrices(rig, pose); return rig.bones.map((b, i) => { const q = R.applyA(mats[i], b.tail); return [q[0], q[1]]; }); }
