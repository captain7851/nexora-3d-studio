// NEXORA motion library: ready-made animations for character rigs (two legs), animal rigs (four legs) and bone chains,
// a four-legged animal rig, A pose / T pose, and words to motion (keyword matching, not a trained motion AI).
// Every motion is made from simple waves per bone and lands as ordinary keys, so each one can be edited afterwards.
import * as R from './nx-rig.js';

const TAU = Math.PI * 2;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = a => Math.hypot(a[0], a[1], a[2]);
const sin = u => Math.sin(TAU * u), cos = u => Math.cos(TAU * u);
const clamp01 = x => Math.max(0, Math.min(1, x));
const smooth = x => { x = clamp01(x); return x * x * (3 - 2 * x); };
// 0 → 1 → 0 bump over [a, b]
const bump = (u, a, b) => (u <= a || u >= b ? 0 : Math.sin(Math.PI * (u - a) / (b - a)));

// ---------- four-legged animal rig ----------
// body along the longer of X and Z; the head end is the + end of that axis (turn the part if it faces the other way)
export function quadrupedRig(min, max) {
  const ext = sub(max, min); const ax = ext[0] >= ext[2] ? 0 : 2; const side = ax === 0 ? 2 : 0;
  const L = ext[ax], W = ext[side], H = ext[1]; const ls = ax === 0 ? -1 : 1; // the animal's left: +X when it faces +Z, −Z when it faces +X
  const at = (f, y, s = 0) => { const p = [0, 0, 0]; p[ax] = min[ax] + L * f; p[1] = min[1] + H * y; p[side] = (min[side] + max[side]) / 2 + W * s * ls; return p; };
  const b = (name, h, t, parent) => ({ name, head: h, tail: t, parent });
  const bones = [
    b('Spine', at(0.22, 0.62), at(0.52, 0.64), -1),
    b('Chest', at(0.52, 0.64), at(0.76, 0.66), 0),
    b('Neck', at(0.76, 0.66), at(0.86, 0.82), 1),
    b('Head', at(0.86, 0.82), at(1, 0.86), 2),
    b('Tail', at(0.22, 0.62), at(0, 0.72), 0),
    b('Front leg L', at(0.72, 0.58, 0.28), at(0.72, 0.28, 0.28), 1),
    b('Front foot L', at(0.72, 0.28, 0.28), at(0.72, 0, 0.28), 5),
    b('Front leg R', at(0.72, 0.58, -0.28), at(0.72, 0.28, -0.28), 1),
    b('Front foot R', at(0.72, 0.28, -0.28), at(0.72, 0, -0.28), 7),
    b('Back leg L', at(0.26, 0.58, 0.28), at(0.26, 0.28, 0.28), 0),
    b('Back foot L', at(0.26, 0.28, 0.28), at(0.26, 0, 0.28), 9),
    b('Back leg R', at(0.26, 0.58, -0.28), at(0.26, 0.28, -0.28), 0),
    b('Back foot R', at(0.26, 0.28, -0.28), at(0.26, 0, -0.28), 11),
  ];
  return { bones, pose: R.zeroPose({ bones }) };
}

// ---------- what each bone is ----------
const ROLE_NAMES = [
  ['hips', /^(hips?|pelvis|root)$/], ['chest', /^(chest|spine ?2?|upper ?body|torso)$/], ['head', /^head$/], ['neck', /^neck$/],
  ['uarmL', /^upper ?arm ?l(eft)?$/], ['larmL', /^(lower ?arm|forearm) ?l(eft)?$/], ['uarmR', /^upper ?arm ?r(ight)?$/], ['larmR', /^(lower ?arm|forearm) ?r(ight)?$/],
  ['ulegL', /^(upper ?leg|thigh) ?l(eft)?$/], ['llegL', /^(lower ?leg|shin) ?l(eft)?$/], ['ulegR', /^(upper ?leg|thigh) ?r(ight)?$/], ['llegR', /^(lower ?leg|shin) ?r(ight)?$/],
  ['spine', /^spine$/], ['tail', /^tail/],
  ['flL', /^front ?leg ?l/], ['ffL', /^front ?foot ?l/], ['flR', /^front ?leg ?r/], ['ffR', /^front ?foot ?r/],
  ['blL', /^back ?leg ?l/], ['bfL', /^back ?foot ?l/], ['blR', /^back ?leg ?r/], ['bfR', /^back ?foot ?r/],
];
export function boneRoles(rig) {
  const out = {}; (rig?.bones || []).forEach((b, i) => { const n = String(b.name).toLowerCase().trim(); for (const [r, re] of ROLE_NAMES) if (re.test(n) && !(r in out)) { out[r] = i; break; } });
  return out;
}
// which kind of rig: 'biped' (character), 'quad' (animal), 'chain' (anything else)
export function rigKind(rig) {
  if (!rig?.bones?.length) return 'none';
  const r = boneRoles(rig);
  if (['flL', 'flR', 'blL', 'blR'].every(k => k in r)) return 'quad';
  if (['uarmL', 'uarmR', 'ulegL', 'ulegR'].filter(k => k in r).length >= 3) return 'biped';
  return 'chain';
}
// the way the rig faces, the size used for jumps and bobbing, and the axes the motions turn about
export function rigFrame(rig, size = 1) {
  if (!rig?.bones?.length) return { kind: 'none', roles: {}, fwd: [0, 0, 1], pitch: [1, 0, 0], yaw: [0, 1, 0], roll: [0, 0, 1], size: Math.max(1e-6, size) };
  const r = boneRoles(rig); const kind = rigKind(rig);
  let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const b of rig.bones) for (const p of [b.head, b.tail]) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); }
  let f = [0, 0, 1];
  if (kind === 'quad') { const h = rig.bones[r.head ?? r.chest ?? 0], s = rig.bones[r.spine ?? 0]; const d = sub(h.tail, s.head); f = Math.abs(d[0]) >= Math.abs(d[2]) ? [Math.sign(d[0]) || 1, 0, 0] : [0, 0, Math.sign(d[2]) || 1]; }
  // pitch axis: a positive turn tips forward (an upright bone leans to the front, a hanging leg swings back)
  const P = [f[2], 0, -f[0]]; // f × (−Y)
  return { kind, roles: r, fwd: f, pitch: P, yaw: [0, 1, 0], roll: f, size: Math.max(1e-6, hi[1] - lo[1]), lo, hi };
}
// a single-axis turn as X/Y/Z degrees (the axes here are always X, Y or Z, so one Euler angle is exact)
const turn = (axis, deg) => [axis[0] * deg, axis[1] * deg, axis[2] * deg];
const addv = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

// ---------- the motions ----------
// each f(u, k) returns { b: {role: [x,y,z] degrees}, p: [dx,dy,dz] in body heights, r: [x,y,z] degrees for the whole part }
// k holds helpers bound to the rig: pitch(a), yaw(a), roll(a), legFwd(a), knee(a), raiseL/R(a), armFwdL/R(a), and the amount A
function helpers(F, A) {
  const P = F.pitch, Y = F.yaw, Ro = F.roll;
  return {
    A, pitch: a => turn(P, a * A), yaw: a => turn(Y, a * A), roll: a => turn(Ro, a * A),
    legFwd: a => turn(P, -a * A), knee: a => turn(P, a * A),
    raiseL: a => turn(Ro, a * A), raiseR: a => turn(Ro, -a * A),
    armFwdL: a => turn(Y, -a * A), armFwdR: a => turn(Y, a * A),
    tailUp: a => turn(P, a * A), wag: a => turn(Y, a * A),
    add: (...v) => v.reduce(addv, [0, 0, 0]),
  };
}
const walkLegs = (k, u, sw, kn) => ({ ulegL: k.legFwd(sw * sin(u)), ulegR: k.legFwd(-sw * sin(u)), llegL: k.knee(kn * Math.max(0, -sin(u + 0.1))), llegR: k.knee(kn * Math.max(0, sin(u + 0.1))) });
const swingArms = (k, u, sw, el = 0) => ({ uarmL: k.add(k.armFwdL(-sw * sin(u)), k.raiseL(-15)), uarmR: k.add(k.armFwdR(sw * sin(u)), k.raiseR(-15)), larmL: k.armFwdL(el), larmR: k.armFwdR(el) });
const bob = (u, h, n = 2) => [0, h * (1 - Math.cos(TAU * n * u)) / 2, 0];
const step = (u, n) => Math.floor(u * n) / n;

export const MOTIONS = [
  // ----- characters: everyday -----
  { id: 'idle', name: 'Idle breathing', kind: 'biped', cat: 'Everyday', dur: 3, words: ['idle', 'breathe', 'breathing', 'stand', 'standing', 'rest', 'wait', 'waiting'], f: (u, k) => ({ b: { chest: k.pitch(2.5 * sin(u)), head: k.pitch(-1.5 * sin(u)), uarmL: k.raiseL(-3 + 2 * sin(u)), uarmR: k.raiseR(-3 + 2 * sin(u)) }, p: [0, 0.004 * sin(u), 0] }) },
  { id: 'look-around', name: 'Look around', kind: 'biped', cat: 'Everyday', dur: 4, words: ['look', 'around', 'curious', 'search', 'searching'], f: (u, k) => ({ b: { head: k.add(k.yaw(40 * sin(u)), k.pitch(-6 * Math.abs(sin(u)))), chest: k.yaw(10 * sin(u)) } }) },
  { id: 'nod', name: 'Nod yes', kind: 'biped', cat: 'Everyday', dur: 1.2, words: ['nod', 'yes', 'agree', 'agreeing'], f: (u, k) => ({ b: { head: k.pitch(16 * Math.max(0, sin(2 * u))) } }) },
  { id: 'shake-no', name: 'Shake head no', kind: 'biped', cat: 'Everyday', dur: 1.2, words: ['no', 'shake', 'disagree', 'refuse'], f: (u, k) => ({ b: { head: k.yaw(26 * sin(2 * u) * bump(u, 0, 1)) } }) },
  { id: 'tilt-head', name: 'Head tilt', kind: 'biped', cat: 'Everyday', dur: 2, words: ['tilt', 'cute', 'wonder', 'puzzled', 'confused'], f: (u, k) => ({ b: { head: k.roll(18 * sin(u)) } }) },
  { id: 'wave', name: 'Wave hello', kind: 'biped', cat: 'Everyday', dur: 1.6, words: ['wave', 'waving', 'hello', 'hi', 'bye', 'goodbye', 'greet', 'greeting'], f: (u, k) => ({ b: { uarmL: k.raiseL(110), larmL: k.raiseL(20 + 28 * sin(3 * u)), head: k.roll(-6) } }) },
  { id: 'wave-both', name: 'Wave with both arms', kind: 'biped', cat: 'Everyday', dur: 1.6, words: ['wave', 'waving', 'both', 'hands', 'arms'], f: (u, k) => ({ b: { uarmL: k.raiseL(110), larmL: k.raiseL(20 + 28 * sin(3 * u)), uarmR: k.raiseR(110), larmR: k.raiseR(20 - 28 * sin(3 * u)) } }) },
  { id: 'clap', name: 'Clap', kind: 'biped', cat: 'Everyday', dur: 1, words: ['clap', 'clapping', 'applause', 'applaud'], f: (u, k) => { const c = 62 + 18 * sin(3 * u); return { b: { uarmL: k.add(k.armFwdL(c), k.raiseL(-10)), uarmR: k.add(k.armFwdR(c), k.raiseR(-10)), larmL: k.armFwdL(20), larmR: k.armFwdR(20) } }; } },
  { id: 'cheer', name: 'Cheer', kind: 'biped', cat: 'Everyday', dur: 1, words: ['cheer', 'hooray', 'yay', 'celebrate', 'happy', 'joy', 'win'], f: (u, k) => ({ b: { uarmL: k.raiseL(140 + 15 * sin(2 * u)), uarmR: k.raiseR(140 + 15 * sin(2 * u)), head: k.pitch(-10) }, p: bob(u, 0.04) }) },
  { id: 'bow', name: 'Bow', kind: 'biped', cat: 'Everyday', dur: 2.4, loop: false, words: ['bow', 'thank', 'thanks', 'respect', 'polite'], f: (u, k) => { const a = bump(u, 0.05, 0.95); return { b: { chest: k.pitch(42 * a), head: k.pitch(12 * a), uarmL: k.raiseL(-20 * a), uarmR: k.raiseR(-20 * a) } }; } },
  { id: 'salute', name: 'Salute', kind: 'biped', cat: 'Everyday', dur: 2, loop: false, words: ['salute', 'soldier', 'captain'], f: (u, k) => { const a = smooth(u * 4) * smooth((1 - u) * 4); return { b: { uarmR: k.add(k.raiseR(80 * a), k.armFwdR(30 * a)), larmR: k.add(k.raiseR(95 * a), k.armFwdR(40 * a)), head: k.pitch(-4 * a) } }; } },
  { id: 'shrug', name: 'Shrug', kind: 'biped', cat: 'Everyday', dur: 1.6, loop: false, words: ['shrug', 'dunno', 'maybe', 'whatever'], f: (u, k) => { const a = bump(u, 0.1, 0.9); return { b: { uarmL: k.raiseL(-30 + 22 * a), uarmR: k.raiseR(-30 + 22 * a), larmL: k.add(k.raiseL(45 * a), k.armFwdL(35 * a)), larmR: k.add(k.raiseR(45 * a), k.armFwdR(35 * a)), head: k.roll(10 * a) } }; } },
  { id: 'think', name: 'Think', kind: 'biped', cat: 'Everyday', dur: 3, words: ['think', 'thinking', 'hmm', 'ponder', 'idea'], f: (u, k) => ({ b: { uarmR: k.add(k.armFwdR(55), k.raiseR(-25)), larmR: k.add(k.raiseR(105), k.armFwdR(20)), head: k.add(k.roll(-10), k.pitch(-6 + 3 * sin(u))), uarmL: k.raiseL(-35) } }) },
  { id: 'point', name: 'Point forward', kind: 'biped', cat: 'Everyday', dur: 2, loop: false, words: ['point', 'pointing', 'there', 'show'], f: (u, k) => { const a = smooth(u * 3) * smooth((1 - u) * 3); return { b: { uarmR: k.armFwdR(85 * a), head: k.yaw(-8 * a) } }; } },
  { id: 'stretch', name: 'Stretch', kind: 'biped', cat: 'Everyday', dur: 3, loop: false, words: ['stretch', 'stretching', 'wake', 'yawn', 'morning'], f: (u, k) => { const a = bump(u, 0.05, 0.95); return { b: { uarmL: k.raiseL(155 * a), uarmR: k.raiseR(155 * a), chest: k.pitch(-12 * a), head: k.pitch(-14 * a) }, p: [0, 0.02 * a, 0] }; } },
  { id: 'sway', name: 'Gentle sway', kind: 'biped', cat: 'Everyday', dur: 3, words: ['sway', 'swaying', 'relax', 'calm', 'chill', 'music'], f: (u, k) => ({ b: { hips: k.roll(5 * sin(u)), head: k.roll(-7 * sin(u)), uarmL: k.raiseL(-5 * sin(u)), uarmR: k.raiseR(5 * sin(u)) } }) },
  { id: 'hug', name: 'Open arms hug', kind: 'biped', cat: 'Everyday', dur: 2.4, loop: false, words: ['hug', 'love', 'embrace', 'cuddle'], f: (u, k) => { const a = bump(u, 0.05, 0.95); return { b: { uarmL: k.armFwdL(85 * a), uarmR: k.armFwdR(85 * a), larmL: k.armFwdL(45 * a), larmR: k.armFwdR(45 * a), head: k.roll(8 * a) } }; } },
  { id: 'sad', name: 'Sad', kind: 'biped', cat: 'Feelings', dur: 4, words: ['sad', 'cry', 'crying', 'upset', 'tired', 'sorry', 'lonely'], f: (u, k) => ({ b: { chest: k.pitch(18), head: k.add(k.pitch(25), k.roll(4 * sin(u))), uarmL: k.raiseL(-30), uarmR: k.raiseR(-30) }, p: [0, -0.01, 0] }) },
  { id: 'laugh', name: 'Laugh', kind: 'biped', cat: 'Feelings', dur: 1.6, words: ['laugh', 'laughing', 'funny', 'lol', 'giggle'], f: (u, k) => ({ b: { chest: k.pitch(-6 + 4 * sin(6 * u)), head: k.pitch(-16 + 5 * sin(6 * u)), uarmL: k.raiseL(-20 + 6 * sin(6 * u)), uarmR: k.raiseR(-20 + 6 * sin(6 * u)) } }) },
  { id: 'scared', name: 'Scared shiver', kind: 'biped', cat: 'Feelings', dur: 1.2, words: ['scared', 'afraid', 'fear', 'shiver', 'cold', 'shake', 'shaking', 'spooky'], f: (u, k) => ({ b: { chest: k.pitch(10 + 2 * sin(10 * u)), head: k.add(k.pitch(14), k.yaw(5 * sin(10 * u))), uarmL: k.add(k.armFwdL(60), k.raiseL(-10)), uarmR: k.add(k.armFwdR(60), k.raiseR(-10)), larmL: k.raiseL(90), larmR: k.raiseR(90), llegL: k.knee(15), llegR: k.knee(15) }, p: [0.004 * sin(10 * u), -0.02, 0] }) },
  { id: 'angry', name: 'Angry stomp', kind: 'biped', cat: 'Feelings', dur: 1.2, words: ['angry', 'mad', 'stomp', 'grumpy', 'furious'], f: (u, k) => ({ b: { ulegR: k.legFwd(22 * bump(u, 0, 0.5)), llegR: k.knee(30 * bump(u, 0, 0.5)), chest: k.pitch(8), head: k.pitch(10), uarmL: k.raiseL(-45), uarmR: k.raiseR(-45), larmL: k.armFwdL(30), larmR: k.armFwdR(30) } }) },
  { id: 'dizzy', name: 'Dizzy', kind: 'biped', cat: 'Feelings', dur: 2, words: ['dizzy', 'drunk', 'wobbly', 'faint'], f: (u, k) => ({ b: { head: k.add(k.roll(14 * sin(u)), k.pitch(10 * cos(u))), chest: k.roll(-6 * sin(u)) }, r: [4 * cos(u), 0, 5 * sin(u)] }) },
  { id: 'shy', name: 'Shy', kind: 'biped', cat: 'Feelings', dur: 3, words: ['shy', 'blush', 'embarrassed', 'bashful'], f: (u, k) => ({ b: { head: k.add(k.pitch(18), k.roll(-10), k.yaw(8 * sin(u))), uarmL: k.add(k.armFwdL(40), k.raiseL(-30)), uarmR: k.add(k.armFwdR(40), k.raiseR(-30)), larmL: k.armFwdL(40), larmR: k.armFwdR(40), hips: k.yaw(6 * sin(u)) } }) },
  // ----- characters: moving -----
  { id: 'walk', name: 'Walk', kind: 'biped', cat: 'Moving', dur: 1.1, words: ['walk', 'walking', 'stroll', 'go'], f: (u, k) => ({ b: { ...walkLegs(k, u, 26, 38), ...swingArms(k, u, 20, 8), chest: k.yaw(-4 * sin(u)), head: k.yaw(2 * sin(u)) }, p: bob(u, 0.02) }) },
  { id: 'walk-happy', name: 'Happy walk', kind: 'biped', cat: 'Moving', dur: 0.9, words: ['bouncy', 'cheerful', 'skip', 'skipping'], f: (u, k) => ({ b: { ...walkLegs(k, u, 30, 45), ...swingArms(k, u, 34, 15), head: k.roll(6 * sin(u)) }, p: bob(u, 0.05) }) },
  { id: 'march', name: 'March', kind: 'biped', cat: 'Moving', dur: 1, words: ['march', 'marching', 'parade', 'soldier'], f: (u, k) => ({ b: { ulegL: k.legFwd(48 * Math.max(0, sin(u))), llegL: k.knee(60 * Math.max(0, sin(u))), ulegR: k.legFwd(48 * Math.max(0, -sin(u))), llegR: k.knee(60 * Math.max(0, -sin(u))), uarmL: k.add(k.armFwdL(-38 * sin(u)), k.raiseL(-20)), uarmR: k.add(k.armFwdR(38 * sin(u)), k.raiseR(-20)) }, p: bob(u, 0.015) }) },
  { id: 'run', name: 'Run', kind: 'biped', cat: 'Moving', dur: 0.6, words: ['run', 'running', 'sprint', 'rush', 'hurry', 'race'], f: (u, k) => ({ b: { ...walkLegs(k, u, 46, 75), ...swingArms(k, u, 42, 65), chest: k.add(k.pitch(14), k.yaw(-8 * sin(u))), head: k.pitch(-8) }, p: bob(u, 0.06) }) },
  { id: 'jog', name: 'Jog in place', kind: 'biped', cat: 'Moving', dur: 0.7, words: ['jog', 'jogging', 'exercise', 'warm', 'workout'], f: (u, k) => ({ b: { ulegL: k.legFwd(30 * Math.max(0, sin(u))), llegL: k.knee(55 * Math.max(0, sin(u))), ulegR: k.legFwd(30 * Math.max(0, -sin(u))), llegR: k.knee(55 * Math.max(0, -sin(u))), ...swingArms(k, u, 30, 70) }, p: bob(u, 0.03) }) },
  { id: 'sneak', name: 'Sneak', kind: 'biped', cat: 'Moving', dur: 1.8, words: ['sneak', 'sneaking', 'tiptoe', 'quiet', 'spy', 'creep'], f: (u, k) => ({ b: { ...walkLegs(k, u, 16, 25), llegL: k.knee(30 + 15 * Math.max(0, -sin(u))), llegR: k.knee(30 + 15 * Math.max(0, sin(u))), chest: k.pitch(22), head: k.add(k.pitch(-14), k.yaw(14 * sin(u / 2))), uarmL: k.add(k.armFwdL(35), k.raiseL(-15)), uarmR: k.add(k.armFwdR(35), k.raiseR(-15)), larmL: k.raiseL(60), larmR: k.raiseR(60) }, p: [0, -0.04 + bob(u, 0.01)[1], 0] }) },
  { id: 'hop', name: 'Hop', kind: 'biped', cat: 'Moving', dur: 0.7, words: ['hop', 'hopping', 'bunny', 'bounce', 'bouncing'], f: (u, k) => { const air = bump(u, 0.2, 0.85), crouch = bump(u, 0, 0.22) + bump(u, 0.82, 1); return { b: { ulegL: k.legFwd(20 * crouch), ulegR: k.legFwd(20 * crouch), llegL: k.knee(40 * crouch), llegR: k.knee(40 * crouch), uarmL: k.raiseL(-20 + 50 * air), uarmR: k.raiseR(-20 + 50 * air) }, p: [0, 0.16 * air - 0.03 * crouch, 0] }; } },
  { id: 'jump', name: 'Big jump', kind: 'biped', cat: 'Moving', dur: 1.6, loop: false, words: ['jump', 'jumping', 'leap', 'up'], f: (u, k) => { const crouch = bump(u, 0, 0.3) + bump(u, 0.72, 1) * 0.8, air = bump(u, 0.28, 0.74); return { b: { ulegL: k.legFwd(35 * crouch + 15 * air), ulegR: k.legFwd(35 * crouch + 15 * air), llegL: k.knee(70 * crouch + 30 * air), llegR: k.knee(70 * crouch + 30 * air), chest: k.pitch(18 * crouch - 6 * air), uarmL: k.raiseL(-30 * crouch + 150 * air), uarmR: k.raiseR(-30 * crouch + 150 * air) }, p: [0, 0.38 * air - 0.08 * crouch, 0] }; } },
  { id: 'jumping-jacks', name: 'Jumping jacks', kind: 'biped', cat: 'Moving', dur: 1, words: ['jacks', 'jumping', 'star', 'cardio', 'fitness'], f: (u, k) => { const a = (1 - cos(u)) / 2; return { b: { uarmL: k.raiseL(-10 + 160 * a), uarmR: k.raiseR(-10 + 160 * a), ulegL: k.roll(16 * a), ulegR: k.roll(-16 * a) }, p: bob(u, 0.06) }; } },
  { id: 'spin', name: 'Spin around', kind: 'biped', cat: 'Moving', dur: 1.6, turns: true, words: ['spin', 'spinning', 'turn', 'twirl', 'rotate', 'around'], f: (u, k) => ({ b: { uarmL: k.raiseL(70), uarmR: k.raiseR(70), head: k.pitch(-8) }, r: [0, 360 * u, 0], p: bob(u, 0.02, 1) }) },
  { id: 'kick', name: 'Kick', kind: 'biped', cat: 'Action', dur: 1.2, loop: false, words: ['kick', 'kicking', 'football', 'soccer', 'karate'], f: (u, k) => { const a = bump(u, 0.15, 0.7), wind = bump(u, 0, 0.25); return { b: { ulegR: k.legFwd(80 * a - 25 * wind), llegR: k.knee(70 * wind + 10 * (1 - a)), chest: k.pitch(-12 * a), uarmL: k.raiseL(35 * a), uarmR: k.raiseR(35 * a) } }; } },
  { id: 'punch', name: 'Punch combo', kind: 'biped', cat: 'Action', dur: 1, words: ['punch', 'punching', 'box', 'boxing', 'fight', 'fighting', 'hit'], f: (u, k) => { const L = bump(u, 0, 0.45), Rr = bump(u, 0.5, 0.95); return { b: { uarmL: k.add(k.armFwdL(40 + 50 * L), k.raiseL(-15)), larmL: k.armFwdL(90 * (1 - L)), uarmR: k.add(k.armFwdR(40 + 50 * Rr), k.raiseR(-15)), larmR: k.armFwdR(90 * (1 - Rr)), chest: k.yaw(18 * (L - Rr)), llegL: k.knee(15), llegR: k.knee(15) } }; } },
  { id: 'flex', name: 'Strong flex', kind: 'biped', cat: 'Action', dur: 1.6, words: ['flex', 'strong', 'muscle', 'power', 'gym'], f: (u, k) => { const a = 0.75 + 0.25 * sin(u); return { b: { uarmL: k.raiseL(85), uarmR: k.raiseR(85), larmL: k.raiseL(95 * a), larmR: k.raiseR(95 * a), chest: k.pitch(-6) } }; } },
  { id: 'throw', name: 'Throw', kind: 'biped', cat: 'Action', dur: 1.4, loop: false, words: ['throw', 'throwing', 'toss', 'ball', 'pitch'], f: (u, k) => { const back = bump(u, 0, 0.45), fwd = bump(u, 0.4, 0.8); return { b: { uarmR: k.add(k.raiseR(110 * back + 50 * fwd), k.armFwdR(-40 * back + 90 * fwd)), larmR: k.raiseR(70 * back), chest: k.yaw(-25 * back + 25 * fwd), ulegL: k.legFwd(18 * fwd) } }; } },
  { id: 'sit-down', name: 'Sit down', kind: 'biped', cat: 'Poses', dur: 2, loop: false, hold: true, words: ['sit', 'sitting', 'seat', 'chair'], f: (u, k) => { const a = smooth(u * 1.4); return { b: { ulegL: k.legFwd(85 * a), ulegR: k.legFwd(85 * a), llegL: k.knee(85 * a), llegR: k.knee(85 * a), chest: k.pitch(8 * a), uarmL: k.raiseL(-25 * a), uarmR: k.raiseR(-25 * a) }, p: [0, -0.26 * a, 0] }; } },
  { id: 'kneel', name: 'Kneel', kind: 'biped', cat: 'Poses', dur: 2, loop: false, hold: true, words: ['kneel', 'kneeling', 'propose', 'pray'], f: (u, k) => { const a = smooth(u * 1.4); return { b: { ulegL: k.legFwd(80 * a), llegL: k.knee(80 * a), ulegR: k.legFwd(-5 * a), llegR: k.knee(90 * a), chest: k.pitch(6 * a) }, p: [0, -0.2 * a, 0] }; } },
  // ----- characters: dancing -----
  { id: 'dance-groove', name: 'Dance: groove', kind: 'biped', cat: 'Dance', dur: 1, words: ['dance', 'dancing', 'groove', 'party', 'boogie'], f: (u, k) => ({ b: { hips: k.roll(8 * sin(u)), chest: k.roll(-6 * sin(u)), head: k.pitch(8 * Math.abs(sin(u))), uarmL: k.raiseL(40 + 50 * Math.max(0, sin(u))), uarmR: k.raiseR(40 + 50 * Math.max(0, -sin(u))), larmL: k.raiseL(40), larmR: k.raiseR(40), llegL: k.knee(18 * Math.max(0, sin(u))), llegR: k.knee(18 * Math.max(0, -sin(u))) }, p: bob(u, 0.03) }) },
  { id: 'dance-disco', name: 'Dance: disco point', kind: 'biped', cat: 'Dance', dur: 1.4, words: ['disco', 'retro', 'seventies', 'fever'], f: (u, k) => { const up = Math.max(0, sin(u)); return { b: { uarmR: k.add(k.raiseR(-40 + 170 * up), k.armFwdR(20)), uarmL: k.raiseL(-30), larmL: k.armFwdL(60), hips: k.roll(10 * sin(u)), head: k.yaw(-14 * up) }, p: bob(u, 0.02) }; } },
  { id: 'dance-robot', name: 'Dance: robot', kind: 'biped', cat: 'Dance', dur: 2, words: ['robot', 'robotic', 'machine', 'android', 'mechanical'], f: (u, k) => { const s = step(u, 8); return { b: { uarmL: k.raiseL(s < 0.5 ? 85 : 0), larmL: k.raiseL(s < 0.25 || s >= 0.75 ? 90 : 0), uarmR: k.raiseR(s >= 0.25 && s < 0.75 ? 85 : 0), larmR: k.raiseR(s >= 0.5 ? -90 : 0), head: k.yaw(s < 0.5 ? 30 : -30), chest: k.yaw(s < 0.375 ? 12 : -12) } }; } },
  { id: 'dance-twist', name: 'Dance: twist', kind: 'biped', cat: 'Dance', dur: 0.8, words: ['twist', 'twisting', 'rock', 'roll'], f: (u, k) => ({ b: { hips: k.yaw(28 * sin(u)), chest: k.yaw(-34 * sin(u)), llegL: k.knee(25), llegR: k.knee(25), ulegL: k.legFwd(12), ulegR: k.legFwd(12), uarmL: k.add(k.armFwdL(30), k.raiseL(20)), uarmR: k.add(k.armFwdR(30), k.raiseR(20)), larmL: k.raiseL(70), larmR: k.raiseR(70) }, p: [0, -0.03, 0] }) },
  { id: 'dance-bounce', name: 'Dance: bounce', kind: 'biped', cat: 'Dance', dur: 0.6, words: ['bounce', 'hiphop', 'hip', 'hop', 'beat', 'rap'], f: (u, k) => ({ b: { llegL: k.knee(28 * (1 - cos(u)) / 2), llegR: k.knee(28 * (1 - cos(u)) / 2), ulegL: k.legFwd(14 * (1 - cos(u)) / 2), ulegR: k.legFwd(14 * (1 - cos(u)) / 2), head: k.pitch(14 * (1 - cos(u)) / 2), uarmL: k.add(k.armFwdL(30 + 20 * sin(u)), k.raiseL(-10)), uarmR: k.add(k.armFwdR(30 - 20 * sin(u)), k.raiseR(-10)), larmL: k.raiseL(60), larmR: k.raiseR(60) }, p: [0, -0.05 * (1 - cos(u)) / 2, 0] }) },
  { id: 'dance-wiggle', name: 'Dance: wiggle', kind: 'biped', cat: 'Dance', dur: 0.8, words: ['wiggle', 'wiggling', 'shimmy', 'jiggle', 'silly'], f: (u, k) => ({ b: { hips: k.roll(12 * sin(2 * u)), chest: k.roll(-10 * sin(2 * u)), head: k.roll(10 * sin(2 * u)), uarmL: k.raiseL(60 + 25 * sin(2 * u)), uarmR: k.raiseR(60 - 25 * sin(2 * u)) } }) },
  { id: 'dance-arms', name: 'Dance: arm routine', kind: 'biped', cat: 'Dance', dur: 2.4, words: ['routine', 'arms', 'choreo', 'choreography', 'line'], f: (u, k) => { const s = step(u, 8) * 8; const L = s >= 0 && s < 4, Rr = s >= 1 && s < 5, upL = s >= 4 && s < 8, upR = s >= 5; return { b: { uarmL: upL ? k.raiseL(150) : L ? k.armFwdL(85) : k.raiseL(-20), uarmR: upR ? k.raiseR(150) : Rr ? k.armFwdR(85) : k.raiseR(-20), hips: k.roll(6 * sin(2 * u)) }, p: bob(u, 0.02, 4) }; } },
  { id: 'dance-sway', name: 'Dance: slow sway', kind: 'biped', cat: 'Dance', dur: 2.4, words: ['slow', 'romantic', 'waltz', 'ballad'], f: (u, k) => ({ b: { hips: k.roll(9 * sin(u)), chest: k.roll(-5 * sin(u)), head: k.roll(-8 * sin(u)), uarmL: k.raiseL(60 + 20 * sin(u)), uarmR: k.raiseR(60 - 20 * sin(u)), larmL: k.raiseL(30), larmR: k.raiseR(30), llegL: k.knee(12 * Math.max(0, sin(u))), llegR: k.knee(12 * Math.max(0, -sin(u))) }, r: [0, 12 * sin(u), 0] }) },
  { id: 'victory', name: 'Victory dance', kind: 'biped', cat: 'Dance', dur: 1, words: ['victory', 'champion', 'winner', 'goal', 'success'], f: (u, k) => ({ b: { uarmL: k.raiseL(150 + 15 * sin(2 * u)), uarmR: k.raiseR(150 - 15 * sin(2 * u)), hips: k.roll(10 * sin(u)), head: k.pitch(-12) }, p: [0, 0.1 * Math.abs(sin(u)), 0] }) },
  // ----- characters: special -----
  { id: 'flap', name: 'Flap like a bird', kind: 'biped', cat: 'Special', dur: 0.5, words: ['flap', 'flapping', 'fly', 'flying', 'bird', 'wings', 'chicken'], f: (u, k) => ({ b: { uarmL: k.raiseL(25 + 45 * sin(u)), uarmR: k.raiseR(25 + 45 * sin(u)), larmL: k.raiseL(15 * sin(u - 0.1)), larmR: k.raiseR(15 * sin(u - 0.1)), chest: k.pitch(10) }, p: [0, 0.05 + 0.03 * sin(u + 0.25), 0] }) },
  { id: 'swim', name: 'Swim', kind: 'biped', cat: 'Special', dur: 1.4, words: ['swim', 'swimming', 'water', 'pool', 'float'], f: (u, k) => ({ b: { uarmL: k.add(k.raiseL(80 * Math.max(0, sin(u))), k.armFwdL(70 + 40 * cos(u))), uarmR: k.add(k.raiseR(80 * Math.max(0, -sin(u))), k.armFwdR(70 - 40 * cos(u))), ulegL: k.legFwd(15 * sin(3 * u)), ulegR: k.legFwd(-15 * sin(3 * u)), chest: k.pitch(10) }, p: [0, 0.02 * sin(u), 0] }) },
  { id: 'zombie', name: 'Spooky shuffle', kind: 'biped', cat: 'Special', dur: 2, words: ['zombie', 'monster', 'halloween', 'shuffle', 'creepy', 'ghost'], f: (u, k) => ({ b: { uarmL: k.armFwdL(85 + 4 * sin(u)), uarmR: k.armFwdR(85 - 4 * sin(u)), head: k.add(k.roll(18 + 5 * sin(u)), k.pitch(8)), ...walkLegs(k, u, 10, 12), hips: k.roll(5 * sin(u)) }, p: bob(u, 0.01) }) },
  { id: 'float', name: 'Floating', kind: 'biped', cat: 'Special', dur: 3, words: ['magic', 'hover', 'levitate', 'dream', 'space', 'astronaut'], f: (u, k) => ({ b: { uarmL: k.raiseL(30 + 10 * sin(u)), uarmR: k.raiseR(30 + 10 * sin(u)), llegL: k.knee(20 + 8 * sin(u)), llegR: k.knee(25 - 8 * sin(u)), head: k.pitch(-6 * sin(u)) }, p: [0, 0.12 + 0.04 * sin(u), 0], r: [0, 8 * sin(u / 2), 3 * sin(u)] }) },
  { id: 'meditate', name: 'Meditate', kind: 'biped', cat: 'Poses', dur: 4, hold: true, words: ['meditate', 'meditation', 'yoga', 'zen', 'peace'], f: (u, k) => ({ b: { ulegL: k.add(k.legFwd(80), k.roll(40)), ulegR: k.add(k.legFwd(80), k.roll(-40)), llegL: k.knee(140), llegR: k.knee(140), uarmL: k.raiseL(-55), uarmR: k.raiseR(-55), larmL: k.armFwdL(50), larmR: k.armFwdR(50), chest: k.pitch(2 * sin(u)) }, p: [0, -0.3, 0] }) },
  { id: 't-pose', name: 'T pose (arms straight out)', kind: 'biped', cat: 'Poses', dur: 1, loop: false, hold: true, pose: true, words: ['t-pose', 'tpose', 't pose', 'arms out'], f: (u, k) => ({ b: { uarmL: k.raiseL(k.levelL), uarmR: k.raiseR(k.levelR), larmL: k.raiseL(k.levelLL), larmR: k.raiseR(k.levelLR) } }) },
  { id: 'a-pose', name: 'A pose (arms 45° down)', kind: 'biped', cat: 'Poses', dur: 1, loop: false, hold: true, pose: true, words: ['a-pose', 'apose', 'a pose'], f: (u, k) => ({ b: { uarmL: k.raiseL(k.levelL - 45), uarmR: k.raiseR(k.levelR - 45), larmL: k.raiseL(k.levelLL), larmR: k.raiseR(k.levelLR) } }) },
  // ----- animals (four legs) -----
  { id: 'q-walk', name: 'Animal: walk', kind: 'quad', cat: 'Animal', dur: 1.2, words: ['walk', 'walking', 'stroll', 'go'], f: (u, k) => { const leg = ph => ({ up: k.legFwd(22 * sin(u + ph)), lo: k.knee(30 * Math.max(0, sin(u + ph + 0.25))) }); const bl = leg(0), fl = leg(0.25), br = leg(0.5), fr = leg(0.75); return { b: { blL: bl.up, bfL: bl.lo, flL: fl.up, ffL: fl.lo, blR: br.up, bfR: br.lo, flR: fr.up, ffR: fr.lo, neck: k.pitch(4 * sin(2 * u)), tail: k.wag(10 * sin(u)) }, p: bob(u, 0.015) }; } },
  { id: 'q-trot', name: 'Animal: trot', kind: 'quad', cat: 'Animal', dur: 0.7, words: ['trot', 'trotting', 'jog', 'pony'], f: (u, k) => { const a = sin(u), b2 = Math.max(0, sin(u + 0.25)), c2 = Math.max(0, -sin(u + 0.25)); return { b: { flL: k.legFwd(28 * a), blR: k.legFwd(28 * a), flR: k.legFwd(-28 * a), blL: k.legFwd(-28 * a), ffL: k.knee(40 * b2), bfR: k.knee(40 * b2), ffR: k.knee(40 * c2), bfL: k.knee(40 * c2), tail: k.tailUp(15), head: k.pitch(-5 * Math.abs(a)) }, p: bob(u, 0.03) }; } },
  { id: 'q-gallop', name: 'Animal: gallop', kind: 'quad', cat: 'Animal', dur: 0.55, words: ['gallop', 'galloping', 'run', 'running', 'sprint', 'race', 'chase'], f: (u, k) => { const f1 = sin(u), h1 = sin(u + 0.5); return { b: { flL: k.legFwd(40 * f1), flR: k.legFwd(40 * sin(u - 0.08)), blL: k.legFwd(38 * h1), blR: k.legFwd(38 * sin(u + 0.42)), ffL: k.knee(55 * Math.max(0, -f1)), ffR: k.knee(55 * Math.max(0, -sin(u - 0.08))), bfL: k.knee(45 * Math.max(0, h1)), bfR: k.knee(45 * Math.max(0, sin(u + 0.42))), spine: k.pitch(-6 * sin(u)), chest: k.pitch(6 * sin(u)), tail: k.tailUp(20 + 10 * sin(u)), neck: k.pitch(10 * sin(u)) }, p: [0, 0.06 * Math.max(0, sin(u + 0.25)), 0] }; } },
  { id: 'q-idle', name: 'Animal: idle', kind: 'quad', cat: 'Animal', dur: 3, words: ['idle', 'stand', 'standing', 'breathe', 'rest', 'wait'], f: (u, k) => ({ b: { chest: k.pitch(1.5 * sin(u)), neck: k.pitch(-3 * sin(u)), head: k.yaw(10 * sin(u / 2)), tail: k.wag(8 * sin(u)) } }) },
  { id: 'q-wag', name: 'Animal: wag tail', kind: 'quad', cat: 'Animal', dur: 0.5, words: ['wag', 'wagging', 'tail', 'happy', 'excited', 'joy'], f: (u, k) => ({ b: { tail: k.add(k.wag(40 * sin(u)), k.tailUp(25)), spine: k.wag(-5 * sin(u)), head: k.roll(5 * sin(u)) } }) },
  { id: 'q-sit', name: 'Animal: sit', kind: 'quad', cat: 'Animal', dur: 1.6, loop: false, hold: true, words: ['sit', 'sitting', 'good', 'obey'], f: (u, k) => { const a = smooth(u * 1.4); return { b: { spine: k.pitch(-32 * a), blL: k.legFwd(70 * a), blR: k.legFwd(70 * a), bfL: k.knee(-90 * a), bfR: k.knee(-90 * a), flL: k.legFwd(-30 * a), flR: k.legFwd(-30 * a), neck: k.pitch(20 * a), tail: k.tailUp(-20 * a) }, p: [0, -0.18 * a, 0] }; } },
  { id: 'q-lie', name: 'Animal: lie down', kind: 'quad', cat: 'Animal', dur: 2, loop: false, hold: true, words: ['lie', 'lying', 'down', 'sleep', 'sleeping', 'nap', 'tired'], f: (u, k) => { const a = smooth(u * 1.3); return { b: { flL: k.legFwd(80 * a), flR: k.legFwd(80 * a), ffL: k.knee(-10 * a), ffR: k.knee(-10 * a), blL: k.legFwd(-70 * a), blR: k.legFwd(-70 * a), bfL: k.knee(120 * a), bfR: k.knee(120 * a), neck: k.pitch(20 * a), tail: k.tailUp(-15 * a) }, p: [0, -0.4 * a, 0] }; } },
  { id: 'q-sniff', name: 'Animal: sniff the ground', kind: 'quad', cat: 'Animal', dur: 2, words: ['sniff', 'sniffing', 'smell', 'search', 'eat', 'eating', 'graze', 'grazing'], f: (u, k) => ({ b: { neck: k.pitch(48), head: k.add(k.pitch(18 + 6 * sin(4 * u)), k.yaw(12 * sin(u))), chest: k.pitch(6), tail: k.wag(10 * sin(2 * u)) } }) },
  { id: 'q-shake', name: 'Animal: shake head', kind: 'quad', cat: 'Animal', dur: 1, words: ['shake', 'shaking', 'no', 'dry', 'wet'], f: (u, k) => ({ b: { head: k.roll(30 * sin(3 * u) * bump(u, 0, 1)), neck: k.roll(12 * sin(3 * u) * bump(u, 0, 1)) } }) },
  { id: 'q-jump', name: 'Animal: jump', kind: 'quad', cat: 'Animal', dur: 1.2, loop: false, words: ['jump', 'jumping', 'leap', 'pounce', 'hop'], f: (u, k) => { const crouch = bump(u, 0, 0.3) + bump(u, 0.75, 1) * 0.7, air = bump(u, 0.28, 0.78); return { b: { blL: k.legFwd(25 * crouch - 35 * air), blR: k.legFwd(25 * crouch - 35 * air), bfL: k.knee(-40 * crouch), bfR: k.knee(-40 * crouch), flL: k.legFwd(-10 * crouch + 45 * air), flR: k.legFwd(-10 * crouch + 45 * air), ffL: k.knee(50 * air), ffR: k.knee(50 * air), spine: k.pitch(-12 * air), tail: k.tailUp(30 * air) }, p: [0, 0.34 * air - 0.06 * crouch, 0] }; } },
  { id: 'q-play-bow', name: 'Animal: play bow', kind: 'quad', cat: 'Animal', dur: 1.6, words: ['play', 'playful', 'bow', 'invite', 'puppy'], f: (u, k) => { const a = 0.85 + 0.15 * sin(2 * u); return { b: { chest: k.pitch(22 * a), flL: k.legFwd(55 * a), flR: k.legFwd(55 * a), ffL: k.knee(-30 * a), ffR: k.knee(-30 * a), neck: k.pitch(-28 * a), tail: k.add(k.tailUp(35), k.wag(35 * sin(3 * u))) }, p: [0, -0.06 * a, 0] }; } },
  { id: 'q-stretch', name: 'Animal: stretch', kind: 'quad', cat: 'Animal', dur: 3, loop: false, words: ['stretch', 'stretching', 'yawn', 'wake', 'morning', 'cat'], f: (u, k) => { const a = bump(u, 0.05, 0.6), b2 = bump(u, 0.5, 0.98); return { b: { flL: k.legFwd(55 * a), flR: k.legFwd(55 * a), chest: k.pitch(18 * a), neck: k.pitch(-20 * a), blL: k.legFwd(-45 * b2), blR: k.legFwd(-45 * b2), spine: k.pitch(-10 * b2), tail: k.tailUp(30 * (a + b2)) }, p: [0, -0.05 * a, 0] }; } },
  { id: 'q-look', name: 'Animal: look around', kind: 'quad', cat: 'Animal', dur: 4, words: ['look', 'around', 'curious', 'alert', 'listen'], f: (u, k) => ({ b: { neck: k.add(k.yaw(28 * sin(u)), k.pitch(-10)), head: k.add(k.yaw(15 * sin(u)), k.roll(8 * sin(2 * u))), tail: k.tailUp(10) } }) },
  { id: 'q-bunny-hop', name: 'Animal: bunny hop', kind: 'quad', cat: 'Animal', dur: 0.7, words: ['bunny', 'rabbit', 'hop', 'hopping', 'bounce', 'kangaroo', 'frog'], f: (u, k) => { const air = bump(u, 0.15, 0.8); return { b: { blL: k.legFwd(-45 * air), blR: k.legFwd(-45 * air), bfL: k.knee(-35 * air), bfR: k.knee(-35 * air), flL: k.legFwd(35 * air), flR: k.legFwd(35 * air), spine: k.pitch(-8 * air) }, p: [0, 0.22 * air, 0] }; } },
  { id: 'q-paw', name: 'Animal: give paw', kind: 'quad', cat: 'Animal', dur: 1.6, words: ['paw', 'shake', 'hand', 'high', 'five', 'trick'], f: (u, k) => { const a = bump(u, 0.05, 0.95); return { b: { flR: k.legFwd(70 * a), ffR: k.knee(-20 * a + 12 * sin(4 * u) * a), spine: k.pitch(-6 * a), neck: k.pitch(-10 * a), tail: k.wag(25 * sin(3 * u)) } }; } },
  // ----- any bones (tails, snakes, plants, tentacles, chains) -----
  { id: 'c-wave', name: 'Wave along the bones', kind: 'any', cat: 'Any part', dur: 1.6, words: ['wave', 'wiggle', 'snake', 'slither', 'tentacle', 'worm', 'swim', 'fish', 'flag', 'ribbon'], chain: (u, i, n, k) => [0, 18 * k.A * sin(u - i / Math.max(2, n)), 0] },
  { id: 'c-sway', name: 'Sway like a plant', kind: 'any', cat: 'Any part', dur: 3, words: ['sway', 'plant', 'tree', 'grass', 'flower', 'wind', 'breeze', 'seaweed'], chain: (u, i, n, k) => [0, 0, 6 * k.A * sin(u - i * 0.08)] },
  { id: 'c-curl', name: 'Curl and uncurl', kind: 'any', cat: 'Any part', dur: 2, words: ['curl', 'coil', 'roll', 'bend', 'tail', 'spring'], chain: (u, i, n, k) => [22 * k.A * (1 - cos(u)) / 2, 0, 0] },
  { id: 'bounce', name: 'Bounce', kind: 'any', cat: 'Any part', dur: 0.8, words: ['bounce', 'bouncing', 'ball', 'jelly', 'happy'], f: (u) => ({ p: [0, 0.25 * Math.abs(sin(u / 2)), 0], s: [1 + 0.08 * Math.max(0, -cos(u)) , 1 - 0.1 * Math.max(0, -cos(u)), 1 + 0.08 * Math.max(0, -cos(u))] }) },
  { id: 'turntable', name: 'Turntable spin', kind: 'any', cat: 'Any part', dur: 6, turns: true, words: ['turntable', 'showcase', 'rotate', 'spin', 'display', 'product', '360'], f: (u) => ({ r: [0, 360 * u, 0] }) },
  { id: 'float-any', name: 'Float up and down', kind: 'any', cat: 'Any part', dur: 3, words: ['float', 'floating', 'hover', 'levitate', 'bob', 'boat'], f: (u) => ({ p: [0, 0.06 * sin(u), 0], r: [3 * sin(u), 0, 2 * cos(u)] }) },
  { id: 'pulse', name: 'Heartbeat pulse', kind: 'any', cat: 'Any part', dur: 1, words: ['pulse', 'heartbeat', 'heart', 'beat', 'throb', 'love'], f: (u) => { const s = 1 + 0.1 * bump(u, 0, 0.18) + 0.07 * bump(u, 0.22, 0.4); return { s: [s, s, s] }; } },
  { id: 'wobble', name: 'Wobble', kind: 'any', cat: 'Any part', dur: 1.2, words: ['wobble', 'jiggle', 'shake', 'jelly', 'pudding', 'nervous'], f: (u) => ({ r: [0, 0, 8 * sin(2 * u) * (1 - u * 0.5)], s: [1 + 0.03 * sin(4 * u), 1 - 0.03 * sin(4 * u), 1 + 0.03 * sin(4 * u)] }) },
  { id: 'pop-in', name: 'Pop in', kind: 'any', cat: 'Any part', dur: 0.8, loop: false, hold: true, words: ['pop', 'appear', 'intro', 'reveal', 'grow'], f: (u) => { const x = clamp01(u * 1.25); const s = x < 0.7 ? smooth(x / 0.7) * 1.12 : 1.12 - 0.12 * smooth((x - 0.7) / 0.3); return { s: [Math.max(0.01, s), Math.max(0.01, s), Math.max(0.01, s)] }; } },
];
export const MOTION_IDS = MOTIONS.map(m => m.id);
export const motionById = id => MOTIONS.find(m => m.id === id) || null;
export function motionsFor(kind) { return MOTIONS.filter(m => (m.kind === 'any' && (kind !== 'none' || !m.chain)) || m.kind === kind); }
// can this motion run on this rig (or on a part with no bones)?
export function fits(motion, rig) { const k = rigKind(rig); return !!motion && (motion.kind === k || (motion.kind === 'any' && (k !== 'none' || !motion.chain))); }

// angle that lifts each upper arm to level (for T pose), worked out from the rig itself
function armLevel(rig, roles, side, lower = false) {
  const i = roles[(lower ? 'larm' : 'uarm') + side]; if (i == null) return 0;
  const b = rig.bones[i]; const d = sub(b.tail, b.head); const horiz = Math.hypot(d[0], d[2]) || 1e-9;
  return Math.atan2(-d[1], horiz) * 180 / Math.PI; // positive when the arm hangs down
}

// one frame of a motion: bone turns (added to the rest pose given) and whole-part offsets
export function motionFrame(rig, motion, u, opt = {}) {
  const F = rigFrame(rig, opt.size); const k = helpers(F, opt.amount ?? 1); if (!rig?.bones?.length) rig = { bones: [] }; k.levelL = armLevel(rig, F.roles, 'L') / k.A; k.levelR = armLevel(rig, F.roles, 'R') / k.A; k.levelLL = (armLevel(rig, F.roles, 'L', true) - armLevel(rig, F.roles, 'L')) / k.A; k.levelLR = (armLevel(rig, F.roles, 'R', true) - armLevel(rig, F.roles, 'R')) / k.A;
  const base = opt.base || R.zeroPose(rig); const pose = base.map(v => v.slice());
  let p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1];
  if (motion.chain && rig.bones.length) { const n = rig.bones.length; rig.bones.forEach((_, i) => { pose[i] = addv(pose[i], motion.chain(u, i, n, k)); }); }
  else if (motion.f) { // a bone-chain motion on a part with no bones does nothing
    const out = motion.f(u, k) || {};
    for (const [role, v] of Object.entries(out.b || {})) { const i = F.roles[role]; if (i != null && v) pose[i] = addv(pose[i], v); }
    if (out.p) p = out.p.map(x => x * F.size * (opt.amount ?? 1));
    if (out.r) r = out.r.slice(); if (out.s) s = out.s.slice();
  }
  for (const v of pose) for (let j = 0; j < 3; j++) { v[j] = Math.round(v[j] * 100) / 100; if (v[j] > 180) v[j] -= 360; if (v[j] < -180) v[j] += 360; }
  return { pose, p, r, s };
}

// sample a motion into keys: returns [{t, pose, p, r, s}] over dur*repeat seconds starting at t0
export function bakeMotion(rig, motion, opt = {}) {
  const speed = Math.max(0.2, Math.min(4, opt.speed || 1)); const dur = (motion.dur || 1) / speed; const rep = motion.loop === false || motion.pose ? 1 : Math.max(1, Math.min(20, Math.round(opt.repeat || 1)));
  const perCycle = motion.pose ? 1 : Math.max(6, Math.min(24, Math.round(opt.keysPerCycle || (dur < 0.8 ? 8 : dur < 2 ? 12 : 16))));
  const t0 = opt.t0 || 0; const out = [];
  if (motion.pose) { out.push({ t: t0, ...motionFrame(rig, motion, 1, opt) }); return out; }
  const total = rep * perCycle;
  for (let i = 0; i <= total; i++) { const c = i / perCycle; const u = motion.loop === false ? Math.min(1, c) : c - Math.floor(c) + (i === total ? 0 : 0); const fr = motionFrame(rig, motion, i === total && motion.loop !== false ? 0 : u, opt); if (motion.turns) fr.r[1] += 360 * Math.floor(c); out.push({ t: +(t0 + c * dur).toFixed(4), ...fr }); }
  // a motion that ends by holding its pose keeps its last frame; a one-off that is not held settles back to rest
  if (motion.loop === false && !motion.hold) { const last = out.at(-1); last.pose = (opt.base || R.zeroPose(rig)).map(v => v.slice()); last.p = [0, 0, 0]; last.r = [0, 0, 0]; last.s = [1, 1, 1]; }
  return out;
}
// how long a baked motion lasts
export function motionLength(motion, opt = {}) { if (motion.pose) return 0; const speed = Math.max(0.2, Math.min(4, opt.speed || 1)); const rep = motion.loop === false ? 1 : Math.max(1, Math.min(20, Math.round(opt.repeat || 1))); return (motion.dur || 1) / speed * rep; }

// put baked frames on a part as animation keys (anim is project.anim, transform the part's own place); returns the end time
export function applyFrames(anim, id, transform, frames, withBones = true) {
  const list = anim.keys[id] || (anim.keys[id] = []);
  const t0 = frames[0]?.t ?? 0, t1 = frames.at(-1)?.t ?? 0;
  // replace any keys the new motion covers
  for (let i = list.length - 1; i >= 0; i--) if (list[i].t >= t0 - 1e-4 && list[i].t <= t1 + 1e-4) list.splice(i, 1);
  for (const f of frames) {
    const k = { t: f.t, p: transform.p.map((v, j) => +(v + f.p[j]).toFixed(4)), r: transform.r.map((v, j) => +(v + f.r[j]).toFixed(3)), s: transform.s.map((v, j) => +(v * f.s[j]).toFixed(4)) };
    k.m = 1; if (withBones && f.pose?.length) k.b = f.pose.map(v => v.slice());
    list.push(k);
  }
  list.sort((a, b) => a.t - b.t);
  if (!list.length) delete anim.keys[id];
  return t1;
}

// ---------- words to motion ----------
const NUM = { once: 1, one: 1, twice: 2, two: 2, thrice: 3, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
// words that only say the kind of motion; a more particular word (robot, disco) wins over them
const GENERIC = new Set(['dance', 'dancing', 'go', 'up', 'arms', 'both', 'hands', 'happy', 'party', 'around', 'down']);
const FAST = /\b(fast|quick|quickly|rapid|hurry|speedy|energetic|hyper)\b/, SLOW = /\b(slow|slowly|gentle|gently|lazy|lazily|calm|soft|softly)\b/;
const BIG = /\b(big|huge|wild|crazy|excited|very|really|super|lots)\b/, SMALL = /\b(small|little|tiny|subtle|slight|slightly|bit)\b/;
// "wave then jump twice and dance fast" → steps; matches the motion whose words fit best for this rig kind
export function wordsToMotion(text, kind = 'biped') {
  const raw = String(text || '').toLowerCase().replace(/[^a-z0-9\s,.\-']/g, ' ').slice(0, 400);
  const parts = raw.split(/\bthen\b|\bafter that\b|\bnext\b|[,.;]|\band then\b|\band\b/).map(s => s.trim()).filter(Boolean);
  const pool = motionsFor(kind); const steps = []; const unknown = [];
  for (const part of parts) {
    const words = part.split(/\s+/);
    let best = null, bs = 0;
    for (const m of pool) {
      let s = 0; for (const w of m.words) { const g = GENERIC.has(w) ? 0.5 : 1; if (w.includes(' ') || w.includes('-')) { if (part.includes(w)) s += 3; } else if (words.includes(w)) s += 2 * g; else if (w.length > 4 && words.some(x => x.startsWith(w.slice(0, -1)))) s += g; }
      if (m.kind === kind) s += s ? 0.5 : 0; // prefer motions made for this rig
      if (s > bs) { bs = s; best = m; }
    }
    if (!best) { unknown.push(part); continue; }
    let repeat = 1; const n = part.match(/\b(\d{1,2})\s*(x|times?)\b/) || part.match(/\b(once|twice|thrice|one|two|three|four|five|six|seven|eight|nine|ten)\b(\s*times?)?/);
    if (n) repeat = NUM[n[1]] || +n[1] || 1;
    if (best.loop !== false && !best.pose && repeat === 1 && best.dur < 1.2) repeat = Math.ceil(2.4 / best.dur);
    const speed = FAST.test(part) ? 1.6 : SLOW.test(part) ? 0.6 : 1;
    const amount = BIG.test(part) ? 1.35 : SMALL.test(part) ? 0.6 : 1;
    steps.push({ id: best.id, name: best.name, repeat: Math.min(20, repeat), speed, amount, from: part });
  }
  return { steps, unknown };
}
// bake several steps one after another (each starts where the last ended); returns { frames, end }
export function bakeSteps(rig, steps, opt = {}) {
  let t = opt.t0 || 0; const frames = [];
  for (const st of steps) {
    const m = motionById(st.id); if (!m) continue;
    // a short gap between two motions lets one flow into the next instead of jumping
    const fr = bakeMotion(rig, m, { ...st, t0: frames.length ? t + 0.3 : t, base: opt.base });
    frames.push(...fr); t = fr.at(-1).t + (m.pose ? 0.5 : 0);
  }
  return { frames, end: t };
}

// ---------- characters made of many parts (the templates): each part follows one bone as a whole piece ----------
// parts: [{ id, name, min, max, ends? }] in the character's own space (Y up, facing +Z); ends = the two ends of a long part (arm, leg)
const HEADY = /\b(head|eye|eyes|ear|ears|nose|muzzle|mouth|snout|cheek|horn|hair|hat|sparkle|shine|inner|brow|whisker|beak|tongue|face|mane|trunk|nostril|bump)\b/i;
const ARMY = /\b(arm|arms|hand|hands|wing|wings|paw ?front|front ?paw)\b/i, LEGY = /\b(leg|legs|foot|feet|pad|paw|paws|shoe|boot)\b/i;
const BODYY = /\b(body|torso|chest|belly|tummy)\b/i;
const mid3 = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
function segDist(p, a, b) { const ab = sub(b, a); const t = clamp01(((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1] + (p[2] - a[2]) * ab[2]) / Math.max(1e-12, ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2)); return dist(p, [a[0] + ab[0] * t, a[1] + ab[1] * t, a[2] + ab[2] * t]); }
export function fitPartsRig(parts) {
  if (!parts.length) throw new Error('This character has no parts to rig.');
  let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const p of parts) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p.min[k]); hi[k] = Math.max(hi[k], p.max[k]); }
  const rig = R.bipedRig(lo, hi); const B = rig.bones; const ix = n => B.findIndex(b => b.name === n);
  const label = p => (p.name || '') + ' ' + (p.key || '');
  const head = parts.filter(p => /\bhead\b/i.test(label(p))).sort((a, b) => (b.max[1] - b.min[1]) - (a.max[1] - a.min[1]))[0];
  const body = parts.filter(p => /\b(body|torso)\b/i.test(label(p))).sort((a, b) => (b.max[1] - b.min[1]) - (a.max[1] - a.min[1]))[0];
  const c = p => mid3(p.min, p.max);
  if (body) {
    const bc = c(body), y0 = body.min[1], h = body.max[1] - body.min[1];
    B[ix('Hips')].head = [bc[0], y0 + h * 0.3, bc[2]]; B[ix('Hips')].tail = [bc[0], y0 + h * 0.6, bc[2]];
    B[ix('Chest')].head = B[ix('Hips')].tail.slice(); B[ix('Chest')].tail = [bc[0], head ? Math.min(body.max[1], head.min[1] + (head.max[1] - head.min[1]) * 0.2) : body.max[1], bc[2]];
  }
  if (head) { const hc = c(head); B[ix('Head')].head = body ? B[ix('Chest')].tail.slice() : [hc[0], head.min[1], hc[2]]; B[ix('Head')].tail = [hc[0], head.max[1], hc[2]]; }
  // limbs: the part's two ends; the end nearer the body is the joint
  const torso = B[ix('Chest')].head;
  const limb = (re, side, up, lo2) => {
    const cand = parts.filter(p => re.test(label(p)) && !HEADY.test(label(p)) && (side === 'L' ? c(p)[0] > torso[0] : c(p)[0] < torso[0]) && p.ends).sort((a, b) => dist(b.ends[0], b.ends[1]) - dist(a.ends[0], a.ends[1]));
    const p = cand[0]; if (!p) return;
    const [a, b] = dist(p.ends[0], torso) <= dist(p.ends[1], torso) ? p.ends : [p.ends[1], p.ends[0]];
    const m = mid3(a, b); B[ix(up)].head = a.slice(); B[ix(up)].tail = m; B[ix(lo2)].head = m.slice(); B[ix(lo2)].tail = b.slice();
  };
  limb(ARMY, 'L', 'Upper arm L', 'Lower arm L'); limb(ARMY, 'R', 'Upper arm R', 'Lower arm R');
  limb(/\b(leg|legs|thigh)\b/i, 'L', 'Upper leg L', 'Lower leg L'); limb(/\b(leg|legs|thigh)\b/i, 'R', 'Upper leg R', 'Lower leg R');
  // which bone each part follows
  const bind = {};
  const near = (p, list) => { const pc = c(p); let best = list[0], bd = Infinity; for (const i of list) { const d = segDist(pc, B[i].head, B[i].tail); if (d < bd) { bd = d; best = i; } } return best; };
  const torsoBones = [ix('Hips'), ix('Chest'), ix('Head')];
  for (const p of parts) {
    const L = label(p), pc = c(p), side = pc[0] >= torso[0] ? 'L' : 'R';
    if (HEADY.test(L) || p === head) bind[p.id] = ix('Head');
    else if (ARMY.test(L)) bind[p.id] = ix('Upper arm ' + side);
    else if (LEGY.test(L)) bind[p.id] = ix('Upper leg ' + side);
    else if (p === body || /\b(body|torso)\b/i.test(L)) bind[p.id] = ix('Chest');
    else if (BODYY.test(L)) bind[p.id] = ix('Chest');
    // anything else (a heart held in front, a bow, a tail) stays with the body or the head, never flies off with an arm
    else bind[p.id] = near(p, torsoBones);
  }
  return { rig, bind };
}
const rot3of = M => [M[0], M[1], M[2], M[4], M[5], M[6], M[8], M[9], M[10]];
const mul33 = (A, B2) => { const o = new Array(9); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o[i * 3 + j] = A[i * 3] * B2[j] + A[i * 3 + 1] * B2[3 + j] + A[i * 3 + 2] * B2[6 + j]; return o; };
// keep each angle next to the one before it, so 179° then −179° plays as a 2° step and not a full turn back
const unwrap = (prev, v) => v.map((a, k) => { if (!prev) return a; let x = a; while (x - prev[k] > 180) x -= 360; while (x - prev[k] < -180) x += 360; return Math.round(x * 100) / 100; });
// turn baked frames (bone turns in the character's space) into whole-part keys for each part, plus whole-character keys for the group
// children: [{ id, transform }]; returns { groupFrames: [{t,p,r,s}], parts: { id: [{t, p, r, s}] } }
export function groupFrames(rig, bind, children, frames) {
  const parts = {}; const last = {};
  for (const f of frames) {
    const mats = R.boneMatrices(rig, f.pose);
    for (const ch of children) {
      const j = bind[ch.id]; if (j == null || !mats[j]) continue;
      const M = mats[j]; const Rb = rot3of(M); const t = ch.transform;
      const p = R.applyA(M, t.p);
      const Rc = R.eulerMatrix(t.r); const Rn = mul33(Rb, Rc);
      const r = unwrap(last[ch.id], R.matToEuler(Rn)); last[ch.id] = r;
      (parts[ch.id] || (parts[ch.id] = [])).push({ t: f.t, p: [0, 0, 0], r: [0, 0, 0], s: [1, 1, 1], abs: { p, r, s: t.s.slice() } });
    }
  }
  return { groupFrames: frames.map(f => ({ t: f.t, p: f.p, r: f.r, s: f.s })), parts };
}
// put a whole-part animation (absolute places) on a part as keys
export function applyAbsFrames(anim, id, list) {
  const keys = anim.keys[id] || (anim.keys[id] = []); const t0 = list[0]?.t ?? 0, t1 = list.at(-1)?.t ?? 0;
  for (let i = keys.length - 1; i >= 0; i--) if (keys[i].t >= t0 - 1e-4 && keys[i].t <= t1 + 1e-4) keys.splice(i, 1);
  for (const f of list) keys.push({ t: f.t, p: f.abs.p.map(v => +v.toFixed(4)), r: f.abs.r.map(v => +v.toFixed(3)), s: f.abs.s.map(v => +v.toFixed(4)), m: 1 });
  keys.sort((a, b) => a.t - b.t); if (!keys.length) delete anim.keys[id];
}
