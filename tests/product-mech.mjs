// NEXORA 3D STUDIO v17k.1: mechanical checks for the benchmark products, run on the templates' own geometry.
// node tests/product-mech.mjs  -> prints one JSON object. Used by tests/product-benchmark.py.
// Ladybug: a 3.0 mm glass rim fits the slot, a 4.0 mm one does not. Lantern: an LED tealight fits on the floor and the
// windows are real through-holes. Axolotl: every joint is captured (cannot pull apart) and bends 10 degrees each way freely.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const imp = f => import(path.join(ROOT, f));
const core = await imp('core.js'); const { PRESETS_V17K } = await imp('presets-v17k.js');
const { default: Module } = await imp('manifold.js'); const { default: b64 } = await imp('manifold-wasm.js');
const w = await Module({ wasmBinary: Uint8Array.from(atob(b64), c => c.charCodeAt(0)).buffer }); w.setup();
const lib = core.makeLib(w, {}); const M = w.Manifold;
const build = id => { const p = PRESETS_V17K.find(x => x.id === id); const P = core.paramsFrom(p.params); return { m: core.runCode(p.code, P, lib), P }; };
const overlap = (a, b) => { const i = a.intersect(b); const v = i.volume(); i.delete(); return v; };
const out = {};

{ // ladybug: rim slot (the model is centred on x and y by the runner; the slot sits at the shell centre, x = -2.5 * k)
  const { m, P } = build('ladybug-glass-marker'); const k = P.length / 35; const bx = -2.5 * k; const d = P.slotDepth;
  const straight = d - P.slot / 2; // the straight part of the slot, below its pointed roof
  const rim = t => M.cube([t, 80, straight - 0.3], true).translate([bx, 0, (straight - 0.3) / 2]);
  const fits3 = overlap(m, rim(3.0)), fits4 = overlap(m, rim(4.0));
  out.ladybug = { rim3mmOverlap: +fits3.toFixed(3), rim4mmOverlap: +fits4.toFixed(3), pass: fits3 < 0.01 && fits4 > 1, detail: `3.0 mm rim overlaps ${fits3.toFixed(2)} mm³ (should be 0), 4.0 mm rim overlaps ${fits4.toFixed(1)} mm³ (should be more than 0: the slot is narrower than 4 mm)` };
}
{ // lantern: LED tealight 39 x 40 mm on the floor; genus = number of through-windows
  const { m, P } = build('moon-lantern');
  const led = M.cylinder(40, 19.5, 19.5, 64).translate([0, 0, 2.5]);
  const v = overlap(m, led); const g = m.genus();
  out.moonLantern = { ledOverlap: +v.toFixed(3), windows: g, pass: v < 0.01 && g >= 20, detail: `LED tealight overlaps ${v.toFixed(2)} mm³ (should be 0); ${g} star windows cut through (at least 20 expected)` };
}
{ // axolotl: joints at 36, 54, 72, 90 mm from the tail tip (x shifted by -length/2 by the runner)
  const { m, P } = build('flexi-axolotl'); const k = P.length / 120;
  const pcs = m.decompose().sort((a, b) => a.boundingBox().min[0] - b.boundingBox().min[0]);
  const J = [36, 54, 72, 90].map(x => x * k - P.length / 2);
  const joints = [];
  for (let i = 0; i < J.length && i + 1 < pcs.length; i++) {
    const R = pcs[i], F = pcs[i + 1];
    const pulled = overlap(R.translate([-1.5, 0, 0]), F); // pulling the rear piece away must hit the socket
    const bend = a => overlap(R.translate([-J[i], 0, 0]).rotate([0, 0, a]).translate([J[i], 0, 0]), F);
    const b1 = bend(10), b2 = bend(-10); const gap = R.minGap(F, 5);
    joints.push({ joint: i + 1, gap: +gap.toFixed(3), captured: pulled > 0.5, bendPlus10: +b1.toFixed(3), bendMinus10: +b2.toFixed(3), pass: pulled > 0.5 && b1 < 0.01 && b2 < 0.01 && gap >= 0.4 && gap <= 0.6 });
  }
  out.flexiAxolotl = { pieces: pcs.length, joints, pass: pcs.length === 5 && joints.length === 4 && joints.every(j => j.pass) };
}
process.stdout.write(JSON.stringify(out, null, 2) + '\n');
