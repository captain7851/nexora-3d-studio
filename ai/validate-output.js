// NEXORA 3D STUDIO v17k.4 — checks a 3D file that an AI provider sent back, before NEXORA uses it.
// Reports four separate things and never mixes them up:
//   1. generation: did the provider send a readable 3D file at all?
//   2. mesh:       finite numbers, valid triangle indices, not empty, has a size (needed to continue);
//   3. printable:  closed (watertight), no non-manifold edges, one shell, sensible size. Reported, not required:
//                  NEXORA rebuilds AI models into printable solids afterwards and runs its normal print check;
//   4. physical:   never decided here (needs a real print).
// It logs every repair it makes (welding, dropping collapsed triangles). Works in the browser and in Node.
import { meshCheck } from '../core.js';
import { detectSelfIntersections, intersectionText } from '../nx-intersect.js';

export function parseSTL(u8) {
  if (!u8 || u8.length < 15) throw new Error('empty STL');
  const head = new TextDecoder().decode(u8.subarray(0, Math.min(u8.length, 512)));
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const binN = u8.length >= 84 ? dv.getUint32(80, true) : -1;
  if (binN >= 0 && u8.length === 84 + binN * 50) {
    const pos = new Float32Array(binN * 9);
    for (let t = 0; t < binN; t++) for (let k = 0; k < 9; k++) pos[t * 9 + k] = dv.getFloat32(84 + t * 50 + 12 + k * 4, true);
    return { pos, idx: Uint32Array.from({ length: binN * 3 }, (_, i) => i) };
  }
  if (/^\s*solid/i.test(head)) {
    const txt = new TextDecoder().decode(u8); const P = [];
    for (const m of txt.matchAll(/vertex\s+(\S+)\s+(\S+)\s+(\S+)/g)) P.push(+m[1], +m[2], +m[3]);
    if (!P.length || P.length % 9) throw new Error('text STL with no complete triangles');
    return { pos: new Float32Array(P), idx: Uint32Array.from({ length: P.length / 3 }, (_, i) => i) };
  }
  throw new Error('not an STL file (size does not match its triangle count)');
}

export function parseOBJ(text) {
  const V = [], I = [];
  for (const line of String(text).split(/\r?\n/)) {
    const p = line.trim().split(/\s+/);
    if (p[0] === 'v') V.push(+p[1], +p[2], +p[3]);
    else if (p[0] === 'f') {
      const f = p.slice(1).map(s => { const n = parseInt(s.split('/')[0], 10); return n < 0 ? V.length / 3 + n : n - 1; });
      for (let k = 1; k + 1 < f.length; k++) I.push(f[0], f[k], f[k + 1]);
    }
  }
  if (!V.length) throw new Error('OBJ file has no corners');
  return { pos: new Float32Array(V), idx: Uint32Array.from(I) };
}

// joins corners that sit at the same place (AI files often repeat every corner per triangle)
export function weld(mesh, tol) {
  const { pos, idx } = mesh; const map = new Map(); const remap = new Uint32Array(pos.length / 3); const out = [];
  const q = v => Math.round(v / tol);
  for (let i = 0; i < pos.length / 3; i++) {
    const k = q(pos[i * 3]) + ',' + q(pos[i * 3 + 1]) + ',' + q(pos[i * 3 + 2]);
    let j = map.get(k); if (j === undefined) { j = out.length / 3; map.set(k, j); out.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); }
    remap[i] = j;
  }
  const I = []; let dropped = 0;
  for (let t = 0; t < idx.length; t += 3) { const a = remap[idx[t]], b = remap[idx[t + 1]], c = remap[idx[t + 2]]; if (a === b || b === c || a === c) { dropped++; continue; } I.push(a, b, c); }
  return { mesh: { pos: new Float32Array(out), idx: Uint32Array.from(I) }, merged: pos.length / 3 - out.length / 3, dropped };
}

export function readModel(bytes, format) {
  const f = String(format || '').toLowerCase();
  if (f === 'stl') return parseSTL(bytes);
  if (f === 'obj') return parseOBJ(new TextDecoder().decode(bytes));
  throw new Error(`format ${format || '(none)'} is read by the app's GLB reader, not here`);
}

// mesh -> the report. `units` says what one unit in the file means (AI files usually have no units).
export function analyseOutput(mesh, { units = 'unknown' } = {}) {
  const rep = { generation: { ok: true }, mesh: { ok: false, problems: [] }, printable: { ok: false, problems: [] }, physical: { status: 'NOT_TESTED' }, repairs: [], stats: {} };
  const pos = mesh?.pos, idx = mesh?.idx;
  if (!pos || !idx || !pos.length || !idx.length) { rep.mesh.problems.push('empty: no triangles'); return rep; }
  if (pos.length % 3 || idx.length % 3) { rep.mesh.problems.push('broken lists (not whole corners or triangles)'); return rep; }
  let nonFinite = 0; for (let i = 0; i < pos.length; i++) if (!Number.isFinite(pos[i])) nonFinite++;
  if (nonFinite) rep.mesh.problems.push(`${nonFinite} coordinates are not finite numbers`);
  let badIdx = 0; const nv = pos.length / 3; for (let i = 0; i < idx.length; i++) if (!(idx[i] < nv) || idx[i] % 1) badIdx++;
  if (badIdx) rep.mesh.problems.push(`${badIdx} triangle corners point outside the corner list`);
  if (nonFinite || badIdx) return rep;
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i++) { const k = i % 3; if (pos[i] < lo[k]) lo[k] = pos[i]; if (pos[i] > hi[k]) hi[k] = pos[i]; }
  const size = [0, 1, 2].map(k => hi[k] - lo[k]); const diag = Math.hypot(...size);
  rep.stats.size = size.map(v => +v.toFixed(4)); rep.stats.units = units;
  if (!(diag > 0)) { rep.mesh.problems.push('no size: every corner is at the same point'); return rep; }
  rep.mesh.ok = true;
  // weld before judging edges: unwelded triangle soup would look 100% open
  const w = weld(mesh, diag * 1e-6);
  if (w.merged) rep.repairs.push(`joined ${w.merged} repeated corners`);
  if (w.dropped) rep.repairs.push(`left out ${w.dropped} collapsed triangles`);
  const c = meshCheck(w.mesh);
  Object.assign(rep.stats, { triangles: c.tris, corners: c.verts, openEdges: c.openEdges, nonManifoldEdges: c.nonManifoldEdges, degenerate: c.degenerate, duplicateFaces: c.duplicateFaces, flipped: c.flipped, shells: c.components });
  rep.stats.watertight = c.openEdges === 0 && c.nonManifoldEdges === 0;
  if (c.openEdges) rep.printable.problems.push(`${c.openEdges} open edges (not watertight)`);
  if (c.nonManifoldEdges) rep.printable.problems.push(`${c.nonManifoldEdges} non-manifold edges`);
  if (c.flipped) rep.printable.problems.push(`${c.flipped} triangles face the wrong way`);
  if (c.degenerate) rep.printable.problems.push(`${c.degenerate} flat (degenerate) triangles`);
  if (c.components > 1) rep.printable.problems.push(`${c.components} separate shells (loose pieces)`);
  if (units === 'mm') {
    const big = Math.max(...size);
    if (big > 1000) rep.printable.problems.push(`${big.toFixed(0)} mm across: far bigger than any print bed, the scale is probably wrong`);
    if (big < 1) rep.printable.problems.push(`${big.toFixed(3)} mm across: too small to print, the scale is probably wrong`);
  } else rep.scaleNote = 'The file has no real-world units; NEXORA scales it to the height you choose before printing.';
  // v17k.5: self-intersections are reported (not repaired); a check that ran out of time is not a pass
  const si = detectSelfIntersections(w.mesh, { timeMs: 1500 }); rep.stats.selfIntersections = si.status;
  if (si.status === 'FOUND') rep.printable.problems.push(intersectionText(si).replace(/^Self-intersections: /, '').replace(/\.$/, ''));
  else if (si.status !== 'NONE') rep.notChecked = intersectionText(si);
  rep.printable.ok = !rep.printable.problems.length;
  rep.mesh.ok = true; rep.welded = w.mesh;
  return rep;
}

// one line a person can read, keeping the four results apart
export function summary(rep) {
  if (!rep.mesh.ok) return 'The AI sent a model NEXORA cannot use: ' + rep.mesh.problems.join('; ') + '.';
  const s = rep.stats; const parts = [`${s.triangles} triangles`, `${s.shells} shell${s.shells === 1 ? '' : 's'}`, s.watertight ? 'watertight' : 'not watertight'];
  return `Mesh check passed (${parts.join(', ')}). ` + (rep.printable.ok ? 'As sent, it would also pass the basic print checks.' : 'As sent it is not printable (' + rep.printable.problems.join('; ') + '); NEXORA rebuilds it into closed solids and runs the print check next.') + ' Not physically printed yet.';
}
