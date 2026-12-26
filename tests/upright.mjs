// NEXORA: standing leaning AI models upright (nx-upright.js). node tests/upright.mjs
import { findUpright, baseArea } from '../nx-upright.js';
let pass = 0, fail = 0; const t = (n, ok, d = '') => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (d !== '' ? ': ' + d : '')); };
function cylinder(r, h, seg = 48, noise = 0, seed = 1) { // closed cylinder along Y, bottom at y=0
  let s = seed; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647 - 0.5) * noise;
  const pos = [], idx = []; for (let i = 0; i < seg; i++) { const a = i / seg * Math.PI * 2; pos.push(r * Math.cos(a) + rnd(), 0, r * Math.sin(a) + rnd(), r * Math.cos(a) + rnd(), h, r * Math.sin(a) + rnd()); }
  const cb = pos.length / 3; pos.push(0, 0, 0); const ct = pos.length / 3; pos.push(0, h, 0);
  for (let i = 0; i < seg; i++) { const j = (i + 1) % seg; const a = i * 2, b = i * 2 + 1, c = j * 2, d = j * 2 + 1; idx.push(a, b, c, c, b, d, cb, a, c, ct, d, b); }
  return { pos: Float32Array.from(pos), idx: Uint32Array.from(idx) };
}
function rotate(m, ax, deg) { const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); const p = Float32Array.from(m.pos);
  for (let i = 0; i < p.length; i += 3) { const [x, y, z] = [p[i], p[i + 1], p[i + 2]]; if (ax === 'x') { p[i + 1] = y * c - z * s; p[i + 2] = y * s + z * c; } else { p[i] = x * c - y * s; p[i + 1] = x * s + y * c; } } return { pos: p, idx: m.idx }; }
const apply = (m, q) => { const [x, y, z, w] = q; const p = Float32Array.from(m.pos); for (let i = 0; i < p.length; i += 3) { const v = [p[i], p[i + 1], p[i + 2]];
  const u = [y * v[2] - z * v[1], z * v[0] - x * v[2], x * v[1] - y * v[0]]; const uu = [y * u[2] - z * u[1], z * u[0] - x * u[2], x * u[1] - y * u[0]];
  for (let k = 0; k < 3; k++) p[i + k] = v[k] + 2 * (w * u[k] + uu[k]); } return { pos: p, idx: m.idx }; };
const mug = cylinder(40, 90);
for (const [ax, deg] of [['x', 15], ['z', -12], ['x', 22]]) {
  const m = rotate(mug, ax, deg); const r = findUpright(m.pos, m.idx); const up = apply(m, r.q);
  t(`leaning ${deg} deg about ${ax}: found the tilt`, r.changed && Math.abs(r.tilt - Math.abs(deg)) < 1, `tilt ${r.tilt}, base ${r.baseBefore.toFixed(0)} -> ${r.baseAfter.toFixed(0)} mm2`);
  t(`  after turning, the flat base sits on the floor (base close to ${Math.round(Math.PI * 1600)} mm2)`, Math.abs(baseArea(up.pos, up.idx, [0, -1, 0]) - Math.PI * 1600) / (Math.PI * 1600) < 0.05);
}
const straight = findUpright(mug.pos, mug.idx); t('already upright: left alone', !straight.changed && straight.tilt === 0);
const onSide = rotate(mug, 'x', 80); const rs = findUpright(onSide.pos, onSide.idx); t('lying almost on its side: never turned more than 40 deg', !rs.changed || rs.tilt <= 40, `tilt ${rs.tilt}`);
const noisy = rotate(cylinder(40, 90, 64, 0.4, 7), 'z', 14); const rn = findUpright(noisy.pos, noisy.idx); t('bumpy AI-like surface (0.4 mm noise), leaning 14 deg: found within 2 deg', rn.changed && Math.abs(rn.tilt - 14) < 2, `tilt ${rn.tilt}`);
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
