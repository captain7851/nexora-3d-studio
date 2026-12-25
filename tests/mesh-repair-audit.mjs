// NEXORA 3D STUDIO v17k.5 — audit of the OLD repair (nx-mesh.js repair()) and export checks against broken meshes.
// node tests/mesh-repair-audit.mjs   -> tests/mesh-repair-audit.json. Records what happens; it does not pass or fail.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import * as core from '../core.js'; import * as M from '../nx-mesh.js'; import { FIXTURES } from './mesh-fixtures.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const box = m => { const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; for (let i = 0; i < m.pos.length; i++) { const k = i % 3, v = m.pos[i]; if (!Number.isFinite(v)) continue; lo[k] = Math.min(lo[k], v); hi[k] = Math.max(hi[k], v); } return hi.map((h, k) => +(h - lo[k]).toFixed(3)); };
const stat = c => ({ tris: c.tris, open: c.openEdges, nonManifold: c.nonManifoldEdges, flipped: c.flipped, degenerate: c.degenerate, dup: c.duplicateFaces, shells: c.components, nonFinite: c.nonFinite, badIndex: c.badIndex, ok: c.ok });
const rows = [];
for (const f of FIXTURES) {
  const m = f.make(); const before = core.meshCheck(m); let rep = null, err = null, exp = 'allowed', warn = '';
  try { rep = M.repair(m); } catch (e) { err = e.message; }
  try { core.toSTL(m, 'x'); warn = core.exportWarning(m); exp = warn ? 'allowed with warning' : 'allowed'; } catch (e) { exp = 'blocked: ' + e.message.slice(0, 80); }
  const after = rep ? core.meshCheck(rep.mesh) : null;
  rows.push({ id: f.id, expect: f.expect, before: stat(before), oldRepair: err ? { threw: err } : { notes: rep.notes, after: stat(after), boxBefore: box(m), boxAfter: box(rep.mesh) }, exportBeforeRepair: exp });
  console.log(`${f.id.padEnd(26)} expect ${f.expect.padEnd(9)} | old repair: ${err ? 'THREW ' + err.slice(0, 60) : (after.ok ? 'clean' : 'still broken') + ' — ' + rep.notes.join('; ').slice(0, 90)} | export: ${exp.slice(0, 40)}`);
}
fs.writeFileSync(path.join(HERE, 'mesh-repair-audit.json'), JSON.stringify(rows, null, 1));
