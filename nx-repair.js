// NEXORA 3D STUDIO v17k.5 — safe mesh repair. Fixes only what has one correct answer, reports everything else.
// Every step is checked: if it makes the mesh worse, grows its size, or changes a closed solid's volume, that step
// is undone. The original mesh is always kept. Broken numbers block the file; ambiguous defects are never guessed.
//
//   SAFE (done automatically)         repeated corners joined · triangles with a corner used twice removed ·
//                                     zero-area slivers folded into their neighbour (keeps the mesh closed) ·
//                                     exact duplicate triangles removed · winding made consistent, closed pieces
//                                     turned outside-out · small, nearly flat holes closed
//                                     closed parts pushed into each other joined (needs the 3D engine)
//   REPORTED (never guessed)          non-manifold edges · large or bent holes · open sheets/open boxes · separate
//                                     pieces and loose crumbs · suspicious scale · walls thinner than 0.8 mm overall
//   BLOCKED (no file is made)         empty · NaN/Infinity corners · triangle points to a missing corner · all flat
import { meshCheck, fixSlivers } from './core.js';
import * as M from './nx-mesh.js';
import { detectSelfIntersections, intersectionText } from './nx-intersect.js';

const MAX_PASSES = 3;
const HOLE_MAX_AREA = 0.05;   // a hole may be closed only if it is under 5% of the surface area...
const HOLE_MAX_BEND = 0.15;   // ...and nearly flat (corners within 15% of its size of one plane)
const HOLE_MAX_EDGES = 64;

function box(m) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < m.pos.length; i++) { const k = i % 3, v = m.pos[i]; if (!Number.isFinite(v)) continue; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; }
  const size = hi.map((h, k) => Math.max(0, h - lo[k])); return { lo, hi, size, diag: Math.hypot(...size) };
}
const P = (m, i) => [m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => Math.hypot(a[0], a[1], a[2]);
function surfaceArea(m) { let s = 0; for (let t = 0; t < m.idx.length; t += 3) s += len(cross(sub(P(m, m.idx[t + 1]), P(m, m.idx[t])), sub(P(m, m.idx[t + 2]), P(m, m.idx[t])))) / 2; return s; }
function volume(m) { let v = 0; for (let t = 0; t < m.idx.length; t += 3) { const a = P(m, m.idx[t]), b = P(m, m.idx[t + 1]), c = P(m, m.idx[t + 2]); v += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6; } return v; }
// problems a step must not increase (weighted: open/non-manifold/flipped matter most)
const score = c => c.badIndex * 1000 + c.nonFinite * 1000 + c.openEdges * 10 + c.nonManifoldEdges * 10 + c.flipped * 5 + c.degenerate + c.duplicateFaces;

// separate pieces with their size and volume, so loose crumbs can be named
function shells(m) {
  const nv = m.pos.length / 3, par = new Int32Array(nv).map((_, i) => i); const f = x => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
  for (let t = 0; t < m.idx.length; t += 3) { const r = f(m.idx[t]); par[f(m.idx[t + 1])] = r; par[f(m.idx[t + 2])] = r; }
  const g = new Map(); for (let t = 0; t < m.idx.length; t += 3) { const r = f(m.idx[t]); if (!g.has(r)) g.set(r, []); g.get(r).push(t); }
  return [...g.values()].map(ts => { const sm = { pos: m.pos, idx: Uint32Array.from(ts.flatMap(t => [m.idx[t], m.idx[t + 1], m.idx[t + 2]])) }; const used = new Set(sm.idx); const b = box({ pos: Float32Array.from([...used].flatMap(i => P(m, i))) }); return { tris: ts.length, diag: b.diag, volume: Math.abs(volume(sm)) }; });
}

// each separate piece as its own small mesh (own corner list), for joining
function shellMeshes(m) {
  const nv = m.pos.length / 3, par = new Int32Array(nv).map((_, i) => i); const f = x => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
  for (let t = 0; t < m.idx.length; t += 3) { const r = f(m.idx[t]); par[f(m.idx[t + 1])] = r; par[f(m.idx[t + 2])] = r; }
  const g = new Map();
  for (let t = 0; t < m.idx.length; t += 3) { const r = f(m.idx[t]); if (!g.has(r)) g.set(r, { map: new Map(), pos: [], idx: [] }); const s = g.get(r);
    for (let k = 0; k < 3; k++) { const v = m.idx[t + k]; let j = s.map.get(v); if (j === undefined) { j = s.pos.length / 3; s.map.set(v, j); s.pos.push(m.pos[v * 3], m.pos[v * 3 + 1], m.pos[v * 3 + 2]); } s.idx.push(j); } }
  return [...g.values()].map(s => ({ pos: Float32Array.from(s.pos), idx: Uint32Array.from(s.idx) }));
}

// a hole is safe to close only when it is small and nearly flat; otherwise it may be a real opening
function holeInfo(m, loop, surf) {
  const pts = loop.map(i => P(m, i)); const c = pts.reduce((s, p) => [s[0] + p[0] / pts.length, s[1] + p[1] / pts.length, s[2] + p[2] / pts.length], [0, 0, 0]);
  let n = [0, 0, 0]; for (let i = 0; i < pts.length; i++) { const x = cross(sub(pts[i], c), sub(pts[(i + 1) % pts.length], c)); n = [n[0] + x[0], n[1] + x[1], n[2] + x[2]]; }
  const area = len(n) / 2; const nn = area > 0 ? n.map(v => v / (2 * area)) : [0, 0, 1];
  const size = Math.max(...pts.map(p => len(sub(p, c)))) * 2 || 1; const bend = Math.max(...pts.map(p => Math.abs((p[0] - c[0]) * nn[0] + (p[1] - c[1]) * nn[1] + (p[2] - c[2]) * nn[2]))) / size;
  const ok = loop.length <= HOLE_MAX_EDGES && area <= HOLE_MAX_AREA * surf && bend <= HOLE_MAX_BEND && area < surf / 2;
  return { edges: loop.length, area, bend, ok };
}

export function inspect(mesh, { units = 'mm' } = {}) {
  const c = meshCheck(mesh); const b = box(mesh); const out = { check: c, size: b.size.map(v => +v.toFixed(4)), problems: [], blocked: null };
  if (!c.tris) out.blocked = 'The model has no triangles.';
  else if (c.nonFinite) out.blocked = `${c.nonFinite} corner coordinates are not real numbers (NaN or infinite). Their correct position cannot be known, so NEXORA will not guess.`;
  else if (c.badIndex) out.blocked = `${c.badIndex} triangles point to corners that do not exist. The file is damaged; NEXORA will not guess what was meant.`;
  else if (c.degenerate === c.tris) out.blocked = 'Every triangle is flat (zero area), so there is nothing to print.';
  if (out.blocked) return out;
  if (c.openEdges) out.problems.push({ kind: 'open', count: c.openEdges, text: `${c.openEdges} open edges` });
  if (c.nonManifoldEdges) out.problems.push({ kind: 'non-manifold', count: c.nonManifoldEdges, text: `${c.nonManifoldEdges} edges shared by more than two triangles` });
  if (c.flipped) out.problems.push({ kind: 'flipped', count: c.flipped, text: `${c.flipped} edges with triangles facing different ways` });
  if (c.degenerate) out.problems.push({ kind: 'degenerate', count: c.degenerate, text: `${c.degenerate} flat (zero-area) triangles` });
  if (c.duplicateFaces) out.problems.push({ kind: 'duplicate', count: c.duplicateFaces, text: `${c.duplicateFaces} triangles that appear twice` });
  const sh = shells(mesh); out.shells = sh.length;
  if (sh.length > 1) {
    const big = Math.max(...sh.map(s => s.diag)); const crumbs = sh.filter(s => s.diag < big * 0.02);
    out.problems.push({ kind: 'shells', count: sh.length, text: `${sh.length} separate pieces` + (crumbs.length ? ` (${crumbs.length} of them tiny loose crumbs under ${(big * 0.02).toFixed(2)} mm)` : '') });
  }
  if (units === 'mm') {
    const mx = Math.max(...b.size), mn = Math.min(...b.size);
    if (mx > 1000) out.problems.push({ kind: 'scale', text: `${mx.toFixed(0)} mm across: bigger than any normal print bed. The file may be in another unit (for example metres or inches); NEXORA does not rescale it by itself` });
    if (mx < 1) out.problems.push({ kind: 'scale', text: `only ${mx.toFixed(3)} mm across: too small to print. The file may be in another unit; NEXORA does not rescale it by itself` });
    else if (mn < 0.8) out.problems.push({ kind: 'thin', text: `only ${mn.toFixed(2)} mm thick at most in one direction: thinner than a 0.4 mm nozzle can print well (0.8 mm)` });
  }
  return out;
}

export function safeRepair(mesh, opts = {}) {
  const original = mesh; const ops = []; const notes = [];
  const pre = inspect(mesh, opts);
  if (pre.blocked) return { status: 'blocked', exportAllowed: false, notChecked: ['Self-intersections: not checked (the file is damaged).', 'Physical print: not done.'], originalKept: true, undone: [], at: new Date().toISOString(), mesh: original, original, ops, unresolved: [{ kind: 'blocked', text: pre.blocked }], notes: [pre.blocked], before: pre, after: pre, stats: M.meshStats(original.idx.length ? original : { pos: new Float32Array(0), idx: new Uint32Array(0) }) };
  const b0 = box(mesh); const tolBox = b0.diag * 1e-3; // volume can only be trusted as a check when the input is closed AND consistently wound
  const closed0 = pre.check.openEdges === 0 && pre.check.nonManifoldEdges === 0 && pre.check.flipped === 0; const vol0 = Math.abs(volume(mesh));
  let cur = { pos: Float32Array.from(mesh.pos), idx: Uint32Array.from(mesh.idx) };
  // run one step; keep it only if it is no worse, does not grow the model and keeps a closed solid's volume
  const step = (name, fn) => {
    const before = meshCheck(cur); let r; try { r = fn(cur); } catch (e) { ops.push({ op: name, kept: false, why: 'failed: ' + e.message }); return; }
    if (!r || !r.mesh || !r.count) return;
    const after = meshCheck(r.mesh); const b = box(r.mesh);
    const grew = b.lo.some((v, k) => v < b0.lo[k] - tolBox) || b.hi.some((v, k) => v > b0.hi[k] + tolBox);
    const closedNow = after.openEdges === 0 && after.nonManifoldEdges === 0; const volBad = closed0 && closedNow && vol0 > 0 && Math.abs(Math.abs(volume(r.mesh)) - vol0) > vol0 * 0.01;
    if (score(after) > score(before) || grew || volBad || after.badIndex || !after.tris) { ops.push({ op: name, kept: false, count: r.count, why: grew ? 'it would have changed the model\'s size' : volBad ? 'it would have changed the volume by more than 1%' : 'it made the mesh worse' }); return; }
    cur = r.mesh; ops.push({ op: name, kept: true, count: r.count, text: r.text, before: score(before), after: score(after) }); notes.push(r.text);
  };
  const eps = b0.diag * 1e-6;
  for (let pass = 0; pass < MAX_PASSES; pass++) {
    const startScore = score(meshCheck(cur)); const startTris = cur.idx.length;
    step('join repeated corners', m => { const w = M.weld(m, eps); return { mesh: w.mesh, count: w.merged + w.dropped, text: `Joined ${w.merged} repeated corners` + (w.dropped ? ` (and left out ${w.dropped} triangles that collapsed to a line)` : '') }; });
    step('remove collapsed triangles', m => { const keep = []; let n = 0; for (let t = 0; t < m.idx.length; t += 3) { const a = m.idx[t], b = m.idx[t + 1], c = m.idx[t + 2]; if (a === b || b === c || a === c) { n++; continue; } keep.push(a, b, c); } return { mesh: { pos: m.pos, idx: Uint32Array.from(keep) }, count: n, text: `Removed ${n} triangles that used one corner twice` }; });
    step('fold zero-area slivers', m => { const r = fixSlivers(m.pos, m.idx); return { mesh: { pos: m.pos, idx: r.idx }, count: r.fixed, text: `Folded ${r.fixed} zero-area sliver${r.fixed > 1 ? 's' : ''} into ${r.fixed > 1 ? 'their neighbours' : 'its neighbour'} (the mesh stays closed)` }; });
    step('remove duplicate triangles', m => { const r = M.removeDuplicateFaces(m); return { mesh: r.mesh, count: r.removed, text: `Removed ${r.removed} triangle${r.removed > 1 ? 's' : ''} that appeared twice` }; });
    step('fix winding', m => { const c = meshCheck(m); if (c.nonManifoldEdges) return null; const r = M.fixWinding(m); return { mesh: r.mesh, count: r.flipped, text: `Turned ${r.flipped} triangles to face outwards` }; });
    step('close small holes', m => {
      const loops = M.boundaryLoops(m); if (!loops.length || meshCheck(m).nonManifoldEdges) return null; const surf = surfaceArea(m); const safe = loops.filter(l => holeInfo(m, l, surf).ok);
      if (!safe.length) return null; const pos = Array.from(m.pos), idx = Array.from(m.idx);
      for (const l of safe) { if (l.length === 3) { idx.push(l[0], l[1], l[2]); continue; } const c = M.centroid(m, l); const ci = pos.length / 3; pos.push(...c); for (let i = 0; i < l.length; i++) idx.push(l[i], l[(i + 1) % l.length], ci); }
      let out = { pos: Float32Array.from(pos), idx: Uint32Array.from(idx) }; if (!meshCheck(out).flipped) return { mesh: out, count: safe.length, text: `Closed ${safe.length} small hole${safe.length > 1 ? 's' : ''}` };
      out = M.fixWinding(out).mesh; return { mesh: out, count: safe.length, text: `Closed ${safe.length} small hole${safe.length > 1 ? 's' : ''}` };
    });
    if (score(meshCheck(cur)) === startScore && cur.idx.length === startTris) break; // stable: no endless loop
  }
  cur = M.compact(cur).mesh;
  const post = inspect(cur, opts);
  let unresolved = [...post.problems];
  // v17k.5 stage 2: self-intersections are detected and reported, never repaired (no face is moved or deleted)
  let si = opts.intersections === false ? null : detectSelfIntersections(cur, { timeMs: opts.intersectionTimeMs ?? 1500 });
  // Stage R (8.5): closed parts pushed into each other (common in AI models and kit-bashed files) have one correct
  // answer: the solid a printer would make, their union. Done only when EVERY piece is closed, the crossings are
  // only BETWEEN pieces, and an engine is available; checked after: size not grown, volume between the biggest piece
  // and the sum, closed, no crossings left. Otherwise nothing is changed and the crossing stays reported.
  if (si && si.status === 'FOUND' && !si.sameShell && si.betweenShells && typeof opts.union === 'function' && !post.check.openEdges && !post.check.nonManifoldEdges && !post.check.flipped) {
        const pieces = shellMeshes(cur);
    let ok = pieces.length > 1 && pieces.every(p => { const c = meshCheck(p); return !c.openEdges && !c.nonManifoldEdges && !c.flipped; });
    let why = ok ? '' : 'not every piece is a closed solid';
    if (ok) {
      try {
        const u = opts.union(pieces); const uc = meshCheck(u); const bu = box(u); const bc = box(cur);
        const vols = pieces.map(p => Math.abs(volume(p))); const vu = Math.abs(volume(u)); const tol = Math.max(...vols) * 0.005;
        const grew = bu.lo.some((v, k) => v < bc.lo[k] - tolBox) || bu.hi.some((v, k) => v > bc.hi[k] + tolBox);
        const si2 = detectSelfIntersections(u, { timeMs: opts.intersectionTimeMs ?? 1500 });
        if (!uc.tris || uc.openEdges || uc.nonManifoldEdges || uc.flipped) why = 'the joined shape was not a closed solid';
        else if (grew) why = 'it would have changed the model\'s size';
        else if (vu < Math.max(...vols) - tol || vu > vols.reduce((a, b) => a + b, 0) + tol) why = 'the joined volume was not between the biggest piece and the sum of the pieces';
        else if (si2.status !== 'NONE') why = 'crossings were still found after joining';
        else {
          const n = pieces.length;
          ops.push({ op: 'join overlapping closed parts', kept: true, count: si.count, text: `Joined ${n} closed parts that were pushed into each other into one solid (${si.count} crossing triangle pairs removed; volume ${vols.reduce((a, b) => a + b, 0).toFixed(1)} → ${vu.toFixed(1)} mm³, the overlap counted once)` });
          notes.push(ops[ops.length - 1].text); cur = u; si = si2;
          unresolved = [...inspect(cur, opts).problems];
        }
      } catch (e) { why = 'the 3D engine could not join them (' + (e?.message || e) + ')'; }
    }
    if (why) ops.push({ op: 'join overlapping closed parts', kept: false, count: si.count, why });
  }
  const notChecked = [];
  if (!si) notChecked.push('Self-intersections: not checked (turned off).');
  else if (si.status === 'FOUND') unresolved.push({ kind: 'self-intersection', count: si.count, text: intersectionText(si).replace(/^Self-intersections: /, '').replace(/\.$/, '') });
  else if (si.status !== 'NONE') notChecked.push(intersectionText(si));
  notChecked.push('Local thin walls, overhangs and bridges: checked by Check print (slicing), not here.', 'Physical print: not done.');
  // explain the ambiguous ones in plain words
  if (post.check.nonManifoldEdges) unresolved.find(p => p.kind === 'non-manifold').text += '. NEXORA cannot tell which triangles are wanted, so it changed none of them (fix in the source program, or separate the touching parts)';
  if (post.check.openEdges) { const loops = M.boundaryLoops(cur); const surf = surfaceArea(cur); const big = loops.map(l => holeInfo(cur, l, surf)).filter(h => !h.ok); const p = unresolved.find(p => p.kind === 'open'); if (p) p.text += big.length ? `: ${big.length} opening${big.length > 1 ? 's are' : ' is'} too large or too bent to close safely (it may be meant to be open, or the model is a single sheet with no inside)` : ''; }
  const printable = !post.check.openEdges && !post.check.nonManifoldEdges && !post.check.flipped && !post.check.degenerate && !post.check.duplicateFaces;
  const changed = ops.some(o => o.kept);
  const status = !changed && !unresolved.length ? 'unchanged' : !unresolved.length ? 'repaired' : 'partial';
  if (!changed) notes.push('Nothing could be fixed safely' + (unresolved.length ? '' : ' (nothing needed fixing)'));
  const b1 = box(cur);
  const printableNow = printable && !(si && si.status === 'FOUND');
  return { status, exportAllowed: true, printable: printableNow, intersections: si, notChecked, originalKept: !changed, undone: ops.filter(o => !o.kept), at: new Date().toISOString(), mesh: changed ? cur : original, original, ops, unresolved, notes, before: pre, after: post,
    sizeBefore: b0.size, sizeAfter: b1.size, stats: M.meshStats(changed ? cur : original) };
}

// one readable line, keeping fixed, still wrong and blocked apart
export function repairSummary(r) {
  if (r.status === 'blocked') return 'Not repaired and not exportable: ' + r.unresolved[0].text;
  const fixed = r.ops.filter(o => o.kept).map(o => o.text); const left = r.unresolved.map(p => p.text);
  return (fixed.length ? 'Fixed: ' + fixed.join('; ') + '. ' : 'Nothing needed or could be fixed safely. ') + (left.length ? 'Still to check: ' + left.join('; ') + '.' : 'No problems left that NEXORA can detect.') + ' Not physically printed yet.';
}
