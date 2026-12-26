// Phase 1 audit (E: geometry processing): how much does NEXORA's printable-copy step change an AI-like model?
// Same settings as aisBuild: model fitted to 100 mm tall (or wide), cell = longest side / 160, balanced memory,
// thicken 1.2, simplify cell*0.15. Shapes with known fine features. node tests/audit/remesh-detail-audit.mjs
import * as core from '../../core.js'; import Module from '../../manifold.js'; import b64 from '../../manifold-wasm.js'; import * as PR from '../../nx-print.js';
const w = await Module({ wasmBinary: Uint8Array.from(atob(b64), c => c.charCodeAt(0)).buffer }); w.setup(); const M = w.Manifold, CS = w.CrossSection;
const gear = (() => { let g = M.cylinder(8, 40, 40, 96); for (let i = 0; i < 24; i++) g = g.add(M.cube([3, 3, 8]).translate([39.5, -1.5, 0]).rotate([0, 0, i * 15])); return g.subtract(M.cylinder(8, 5, 5, 48)); })();
const mug = M.cylinder(90, 40, 40, 96).subtract(M.cylinder(90, 36, 36, 96).translate([0, 0, 5])).add(M.revolve(CS.circle(5, 32).translate([24, 0]), 64).rotate([90, 0, 0]).translate([45, 0, 45]));
const tag = M.cube([60, 80, 3]).subtract(M.cylinder(3, 2.5, 2.5, 32).translate([30, 72, 0]));
const relief = M.cube([100, 60, 4]).add(M.cube([80, 0.8, 0.6]).translate([10, 20, 4])).add(M.cube([80, 0.4, 0.4]).translate([10, 40, 4]));
const out = [];
for (const [name, m, note] of [['gear, 3 mm teeth', gear, '24 teeth, 5 mm hole'], ['mug with handle', mug, '4 mm walls, handle hole'], ['flat tag 3 mm, 5 mm hole', tag, 'keychain-like'], ['plate with 0.6 and 0.4 mm ridges', relief, 'fine relief, like text']]) {
  const a = core.meshArrays(m); const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < a.pos.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], a.pos[i + k]); hi[k] = Math.max(hi[k], a.pos[i + k]); }
  const cell = Math.max(0.25, Math.max(...hi.map((v, k) => v - lo[k])) / 160);
  const t0 = Date.now(); const r = PR.voxelRemesh(w, a.pos, a.idx, { cell, maxCells: PR.QUALITY.balanced.maxRemeshCells, allowSheet: true, thicken: 1.2, simplify: cell * 0.15 });
  const c = r.check; const genus = (() => { try { const me = new w.Mesh({ numProp: 3, vertProperties: r.pos, triVerts: r.idx }); me.merge(); const mm = new w.Manifold(me); return mm.genus(); } catch (e) { return 'n/a'; } })();
  out.push({ shape: name, note, size: hi.map((v, k) => +(v - lo[k]).toFixed(1)), cell: +cell.toFixed(3), genusIn: m.genus(), genusOut: genus, volumeChangePct: c.volumeChangePct, meanDevMM: +c.meanDeviation.toFixed(3), maxDevMM: +c.maxDeviation.toFixed(3), lostDetail: c.lostDetail, sizeChangePct: c.sizeChangePct, trisIn: a.idx.length / 3, trisOut: r.idx.length / 3, ms: Date.now() - t0 });
}
console.log(JSON.stringify(out, null, 1));
