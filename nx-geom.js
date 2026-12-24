// NEXORA 3D STUDIO: turns scene objects into real solid geometry with manifold-3d.
import { PRIMS, worldMatrix, isVisible, curvePoints, invert4, mul, compose, eulerFromY, NODE_KINDS } from './nx-scene.js';
import { paramsFrom, meshArrays, fixSlivers } from './core.js';
import { isPosed, posedPositions } from './nx-rig.js';

export function b64FromArray(arr) {
  const u8 = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength); let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return typeof btoa === 'function' ? btoa(s) : Buffer.from(s, 'binary').toString('base64');
}
export function arrayFromB64(b64, Type) {
  const s = typeof atob === 'function' ? atob(b64) : Buffer.from(b64, 'base64').toString('binary');
  const u8 = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i);
  return new Type(u8.buffer);
}

// v17h: design scripts never run here. opts.design(code, params, part) hands back the solid that the
// locked design helper made (see nx-sandbox.js), or says why it cannot.
export function makeGeom(wasm, lib, opts = {}) {
  const designSolid = opts.design || (() => { throw new Error('Design scripts run only in the safe design helper.'); });
  const { Manifold, CrossSection } = wasm;
  const own = r => (wasm.__keep ? wasm.__keep(r) : r);
  const ico = detail => {
    const t = (1 + Math.sqrt(5)) / 2;
    let V = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]];
    let F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    for (let d = 0; d < detail; d++) {
      const cache = new Map(); const mid = (a, b) => { const k = a < b ? a + '_' + b : b + '_' + a; if (!cache.has(k)) { cache.set(k, V.length); V.push(V[a].map((v, i) => (v + V[b][i]) / 2)); } return cache.get(k); };
      const nf = []; for (const [a, b, c] of F) { const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a); nf.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]); } F = nf;
    }
    return V.map(v => { const l = Math.hypot(...v); return v.map(x => x / l); });
  };
  const toY = m => m.rotate([-90, 0, 0]); // Z-up solid -> Y-up
  const heart = (w, d) => {
    const rl = w * 0.27, cy = w * 0.12, sh = w * 0.055;
    const L = Manifold.sphere(rl, 48).translate([-w * 0.23, cy + sh, 0]);
    const R = Manifold.sphere(rl, 48).translate([w * 0.23, cy + sh, 0]);
    const tip = Manifold.sphere(w * 0.05, 24).translate([0, -w * 0.45 + sh, 0]);
    return Manifold.union([Manifold.hull([L, tip]), Manifold.hull([R, tip])]).scale([1, 1, d / (2 * rl)]);
  };
  function local(o, project, depth = 0) {
    const g = o.geo;
    switch (o.type) {
      case 'sphere': return Manifold.sphere(g.r, Math.max(8, Math.round(g.seg / 4) * 4));
      case 'icosphere': return Manifold.hull(ico(Math.round(g.detail)).map(v => v.map(x => x * g.r)));
      case 'box': return g.round > 0 ? lib.roundBox(g.x, g.y, g.z, Math.min(g.round, g.x / 2 - 0.01, g.y / 2 - 0.01, g.z / 2 - 0.01)) : Manifold.cube([g.x, g.y, g.z], true);
      case 'cylinder': case 'cone': return toY(Manifold.cylinder(g.h, g.r, g.rTop, Math.round(g.seg), true));
      case 'torus': return Manifold.revolve(CrossSection.circle(g.r, 32).translate([g.R, 0]), Math.round(g.seg));
      case 'capsule': { const s = Math.max(8, Math.round(g.seg / 4) * 4); return Manifold.hull([Manifold.sphere(g.r, s).translate([0, g.h / 2, 0]), Manifold.sphere(g.r, s).translate([0, -g.h / 2, 0])]); }
      case 'heart': return heart(g.w, g.d);
      case 'star': {
        const n = Math.round(g.n), pts = [];
        for (let i = 0; i < n * 2; i++) { const a = Math.PI / 2 + i * Math.PI / n, r = i % 2 ? Math.min(g.inner, g.outer - 0.1) : g.outer; pts.push([Math.cos(a) * r, Math.sin(a) * r]); }
        return Manifold.extrude(own(new CrossSection([pts])), g.d, 0, 0, [1, 1], true);
      }
      case 'text': {
        if (!lib.text) throw new Error('3D text needs the page fonts.');
        const cs = lib.text(g.text || ' ', g.size, { font: g.font });
        const b = cs.bounds();
        return Manifold.extrude(cs.translate([-(b.min[0] + b.max[0]) / 2, -(b.min[1] + b.max[1]) / 2]), g.d, 0, 0, [1, 1], true);
      }
      case 'design': {
        const m = designSolid(g.code, paramsFrom(g.params), g.part ?? undefined);
        return toY(m);
      }
      case 'mesh': {
        const pos = arrayFromB64(g.pos, Float32Array), idx = arrayFromB64(g.idx, Uint32Array);
        const mesh = new wasm.Mesh({ numProp: 3, vertProperties: pos, triVerts: idx });
        mesh.merge();
        const m = own(new Manifold(mesh));
        if (m.status && m.status() !== 'NoError') throw new Error('This mesh is not a closed solid yet (Repair can close it)');
        return m;
      }
      case 'curve': return curveSolid(g);
      case 'nodes': return evalGraph(o, project, depth);
    }
    throw new Error('Unknown shape ' + o.type);
  }
  function curveSolid(g) {
    const n = Math.round(g.seg || 8);
    if (g.kind === 'tube') {
      const P = curvePoints(g.pts, g.closed, g.smooth, Math.max(2, n));
      const ball = Manifold.sphere(g.r, 20); const parts = [];
      for (let i = 0; i + 1 < P.length; i++) { const a = P[i], b = P[i + 1]; if (Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 1e-6) continue; parts.push(Manifold.hull([ball.translate(a), ball.translate(b)])); }
      if (!parts.length) return ball.translate(P[0]);
      return Manifold.union(parts);
    }
    if (g.kind === 'lathe') {
      const P = curvePoints(g.pts, false, g.smooth, 8).map(p => [Math.max(0, p[0]), p[1]]);
      const poly = [[0, P[0][1]], ...P, [0, P[P.length - 1][1]]];
      const cs = own(new CrossSection([poly], 'EvenOdd'));
      if (cs.isEmpty() || cs.area() < 0.01) throw new Error('The lathe profile has no area. Move the points away from the centre line.');
      return toY(Manifold.revolve(cs, Math.round(g.seg)));
    }
    const P = curvePoints(g.pts, true, g.smooth, Math.max(1, n)); P.pop();
    const cs = own(new CrossSection([P], 'EvenOdd'));
    if (cs.isEmpty()) throw new Error('The outline has no area.');
    return toY(Manifold.extrude(cs, g.h, 0, 0, [1, 1], true));
  }
  // ---------- modifiers ----------
  const AX = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
  function applyMods(m, o, project, depth) {
    for (const md of o.mods || []) {
      if (!md.on) continue;
      switch (md.type) {
        case 'mirror': { const n = AX[md.axis] || AX.x; const half = md.bisect ? m.trimByPlane(n, 0) : m; if (half.isEmpty()) break; m = half.add(half.mirror(n)); break; }
        case 'array': {
          const c = Math.max(1, Math.round(md.count)); const list = [];
          for (let i = 0; i < c; i++) list.push(md.mode === 'radial' ? m.translate([md.radius, 0, 0]).rotate([0, 360 * i / c, 0]) : m.translate([md.dx * i, md.dy * i, md.dz * i]));
          m = Manifold.union(list); break;
        }
        case 'subdivide': m = m.smoothOut(md.sharp, 0).refine(2 ** Math.round(md.levels)); break;
        case 'round': {
          if (m.numTri() > 20000) throw new Error('Round edges: the shape is too detailed (over 20,000 triangles). Add Decimate first.');
          const k = Manifold.sphere(md.r, 8); const inner = m.minkowskiDifference(k); if (inner.isEmpty()) throw new Error('Round edges: the radius is bigger than the thinnest part.');
          m = inner.minkowskiSum(k); break;
        }
        case 'shell': {
          if (m.numTri() > 20000) throw new Error('Hollow: the shape is too detailed (over 20,000 triangles). Add Decimate first.');
          let inner = m.minkowskiDifference(Manifold.sphere(md.t, 8)); if (inner.isEmpty()) throw new Error('Hollow: the wall is thicker than the shape.');
          if (md.open) { const b = m.boundingBox(); inner = inner.add(inner.translate([0, b.max[1] - b.min[1], 0])); }
          m = m.subtract(inner); break;
        }
        case 'boolean': {
          const t = md.target && project?.objects.find(x => x.id === md.target);
          if (!t || t.type === 'group' || t.id === o.id) break;
          if (depth > 4) throw new Error('Boolean: these objects cut each other in a loop.');
          const tm = build(t, project, depth + 1).transform(mul(invert4(worldMatrix(project, o)), worldMatrix(project, t)));
          m = md.op === 'union' ? m.add(tm) : md.op === 'intersect' ? m.intersect(tm) : m.subtract(tm); break;
        }
        case 'twist': case 'taper': {
          const b = m.boundingBox(); const y0 = b.min[1], h = Math.max(1e-6, b.max[1] - b.min[1]); const cx = (b.min[0] + b.max[0]) / 2, cz = (b.min[2] + b.max[2]) / 2;
          const r = m.refineToLength(Math.max(h / 48, Math.hypot(b.max[0] - b.min[0], b.max[2] - b.min[2]) / 48));
          if (md.type === 'twist') m = r.warp(v => { const a = md.deg * Math.PI / 180 * (v[1] - y0) / h; const x = v[0] - cx, z = v[2] - cz; v[0] = cx + x * Math.cos(a) + z * Math.sin(a); v[2] = cz - x * Math.sin(a) + z * Math.cos(a); });
          else m = r.warp(v => { const k = 1 + (md.k - 1) * (v[1] - y0) / h; v[0] = cx + (v[0] - cx) * k; v[2] = cz + (v[2] - cz) * k; });
          break;
        }
        case 'decimate': m = m.simplify(md.tol); break;
        case 'scatter': {
          let item;
          if (md.item === 'part') {
            const t = md.target && project?.objects.find(x => x.id === md.target);
            if (!t || t.type === 'group' || t.id === o.id) throw new Error('Scatter: choose which part to copy.');
            if (depth > 4) throw new Error('Scatter: these parts copy each other in a loop.');
            item = build(t, project, depth + 1);
          } else item = scatterItem(md.item);
          m = scatter(item, m, md); break;
        }
      }
      if (m.isEmpty()) throw new Error((md.type[0].toUpperCase() + md.type.slice(1)) + ' left nothing. Check its settings.');
    }
    return m;
  }
  // ---------- scatter (version 5): copies of a small shape spread over the faces of a surface ----------
  function scatterItem(kind) {
    switch (kind) {
      case 'star': return local({ type: 'star', geo: { outer: 10, inner: 4.5, n: 5, d: 4 } });
      case 'heart': return local({ type: 'heart', geo: { w: 10, d: 4 } });
      case 'cone': return toY(Manifold.cylinder(10, 5, 0, 24, true));
      case 'box': return Manifold.cube([10, 10, 10], true);
      default: return Manifold.sphere(5, 20);
    }
  }
  function rng(seed) { let a = (Math.round(seed) * 2654435761) >>> 0 || 1; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function scatter(item, surf, p) {
    const n = Math.max(1, Math.min(400, Math.round(p.count)));
    const { pos, idx } = meshArrays(surf);
    const tris = [], cum = []; let total = 0;
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
      const u = [pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2]], v = [pos[c] - pos[a], pos[c + 1] - pos[a + 1], pos[c + 2] - pos[a + 2]];
      const nx = u[1] * v[2] - u[2] * v[1], ny = u[2] * v[0] - u[0] * v[2], nz = u[0] * v[1] - u[1] * v[0]; const l = Math.hypot(nx, ny, nz); if (l < 1e-9) continue;
      const N = [nx / l, ny / l, nz / l]; if (p.up && N[1] < 0.35) continue;
      total += l / 2; tris.push([a, b, c, N]); cum.push(total);
    }
    if (!tris.length) throw new Error(p.up ? 'Scatter: the surface has no faces that point up. Turn off "Only on surfaces facing up".' : 'Scatter: the surface has no faces.');
    const r = rng(p.seed);
    const b = item.boundingBox(); const dim = Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]) || 1;
    // base of the copy at its own origin, largest side 1 mm, so Size is the real size of each copy
    const unit = item.translate([-(b.min[0] + b.max[0]) / 2, -b.min[1], -(b.min[2] + b.max[2]) / 2]).scale(1 / dim);
    const copies = [];
    for (let i = 0; i < n; i++) {
      const pick = r() * total; let lo = 0, hi = cum.length - 1; while (lo < hi) { const mid = (lo + hi) >> 1; if (cum[mid] < pick) lo = mid + 1; else hi = mid; }
      const [a, bb, c, N] = tris[lo]; let s1 = r(), s2 = r(); if (s1 + s2 > 1) { s1 = 1 - s1; s2 = 1 - s2; }
      const P = [0, 1, 2].map(k => pos[a + k] + (pos[bb + k] - pos[a + k]) * s1 + (pos[c + k] - pos[a + k]) * s2);
      const size = p.size * (1 + p.vary * (r() * 2 - 1)); const spin = p.spin ? r() * 360 : 0;
      const up = p.align ? N : [0, 1, 0];
      const M = mul(compose(P.map((v, k) => v - up[k] * p.sink), p.align ? eulerFromY(N) : [0, 0, 0], [size, size, size]), compose([0, 0, 0], [0, spin, 0], [1, 1, 1]));
      copies.push(unit.transform(M));
    }
    const all = Manifold.union(copies);
    if (all.numTri() > 2000000) throw new Error('Scatter: that makes over 2 million triangles. Use fewer or simpler copies.');
    return p.keep ? surf.add(all) : all;
  }
  // ---------- node shapes (version 5) ----------
  function evalGraph(o, project, depth) {
    const list = o.geo.graph?.nodes || []; const by = new Map(list.map(n => [n.id, n]));
    const out = list.find(n => n.k === 'output'); if (!out) throw new Error('This node shape has no Output node.');
    const memo = new Map(), stack = new Set();
    const fail = (n, msg) => { const e = new Error(`${NODE_KINDS[n.k].label} node: ${msg}`); e.nodeId = n.id; throw e; };
    const ev = id => {
      if (memo.has(id)) return memo.get(id);
      const n = by.get(id); const D = NODE_KINDS[n.k];
      if (stack.has(id)) fail(n, 'its links go round in a loop.');
      stack.add(id);
      const input = i => (n.in[i] && by.has(n.in[i]) ? ev(n.in[i]) : null);
      const need = i => input(i) || fail(n, `connect something to its "${D.ins[i]}" input.`);
      const p = n.p; let m;
      try {
        switch (n.k) {
          case 'part': {
            const t = p.ref && project?.objects.find(x => x.id === p.ref);
            if (!t || t.type === 'group') fail(n, 'choose which part to copy.');
            if (t.id === o.id || depth > 4) fail(n, 'a node shape cannot copy itself.');
            m = build(t, project, depth + 1); break;
          }
          case 'move': m = need(0).translate([p.x, p.y, p.z]); break;
          case 'rotate': m = need(0).rotate([p.x, p.y, p.z]); break;
          case 'scale': m = need(0).scale([p.x, p.y, p.z]); break;
          case 'mirror': case 'array': case 'twist': case 'taper': m = applyMods(need(0), { mods: [{ ...p, type: n.k, on: true }] }, project, depth); break;
          case 'smooth': m = applyMods(need(0), { mods: [{ ...p, type: 'subdivide', on: true }] }, project, depth); break;
          case 'union': { const a = need(0), b = input(1); m = b ? a.add(b) : a; break; }
          case 'subtract': { const a = need(0), b = input(1); m = b ? a.subtract(b) : a; break; }
          case 'intersect': { const a = need(0), b = input(1); m = b ? a.intersect(b) : a; break; }
          case 'hull': { const a = need(0), b = input(1); m = b ? Manifold.hull([a, b]) : a.hull(); break; }
          case 'scatter': m = scatter(need(0), need(1), p); break;
          case 'output': m = need(0); break;
          default: m = local({ type: n.k, geo: p });
        }
      } catch (e) { if (e && e.nodeId) throw e; fail(n, String(e?.message || e).replace(/^[A-Z][a-z]+: /, '')); }
      if (m.isEmpty()) fail(n, 'it left nothing. Check its settings and links.');
      if (m.numTri() > 2000000) fail(n, 'it makes over 2 million triangles.');
      stack.delete(id); memo.set(id, m); return m;
    };
    return ev(out.id);
  }
  // the finished solid of one object in its own frame: shape plus its modifiers
  function build(o, project, depth = 0) { const m0 = local(o, project, depth); const m = o.mods?.length ? applyMods(m0, o, project, depth) : m0; return isPosed(o.rig) ? posed(m, o.rig) : m; }
  // a rigged part in a pose: its corners follow the bones (version 4); the result is checked like any other solid
  // long flat faces cannot bend, so split edges longer than about a tenth of the shortest bone first
  function refineForRig(m, rig) {
    if (rig.only?.length === 1) return m; // a part that follows one bone moves whole; it never bends
    let span = Infinity; for (const b of rig.bones) span = Math.min(span, Math.hypot(b.tail[0] - b.head[0], b.tail[1] - b.head[1], b.tail[2] - b.head[2]) || Infinity);
    if (isFinite(span) && span > 0 && m.numTri() < 150000) { try { const fine = m.refineToLength(span / 10); if (fine.numTri() <= 300000) return fine; } catch (e) { /* keep the shape as it is */ } }
    return m;
  }
  // the unposed shape that the bones move ({pos, idx}), for live preview and for the skinned GLB
  function restRigMesh(o, project) { const m0 = local(o, project); const m = o.mods?.length ? applyMods(m0, o, project, 0) : m0; return meshArrays(refineForRig(m, o.rig)); }
  function posed(m, rig) {
    m = refineForRig(m, rig);
    const a = meshArrays(m); const pos = posedPositions(a.pos, rig);
    const mesh = new wasm.Mesh({ numProp: 3, vertProperties: pos, triVerts: a.idx }); mesh.merge();
    const r = own(new Manifold(mesh)); if (r.isEmpty()) throw new Error('This pose folds the shape so far that it is no longer a closed solid. Reset the pose or turn the bones less.');
    return r;
  }
  // mesh arrays of one object in its own local frame; meshes that are not solid come back as raw triangles
  function localMesh(o, project) {
    if (o.type === 'mesh') {
      try { return { ...meshArrays(build(o, project)), solid: true }; } catch (e) { return { pos: arrayFromB64(o.geo.pos, Float32Array), idx: arrayFromB64(o.geo.idx, Uint32Array), solid: false, error: String(e.message || e) }; }
    }
    return { ...meshArrays(build(o, project)), solid: true };
  }
  // the bare shape without modifiers, as editable triangles
  function baseMesh(o, project) {
    if (o.type === 'mesh') return { pos: arrayFromB64(o.geo.pos, Float32Array), idx: arrayFromB64(o.geo.idx, Uint32Array) };
    return meshArrays(local(o, project));
  }
  const shapes = project => project.objects.filter(o => o.type !== 'group' && isVisible(project, o));
  // the whole visible scene as one solid, Z up for slicers, scaled and flattened as the print settings say
  function printSolid(project, opt = {}) {
    const items = [], skipped = [];
    for (const o of shapes(project)) {
      try { items.push({ o, m: build(o, project).transform(worldMatrix(project, o)).rotate([90, 0, 0]) }); }
      catch (e) { skipped.push({ name: o.name, reason: String(e?.message || e) }); }
    }
    if (!items.length) throw new Error(skipped.length ? 'Nothing could be turned into a solid: ' + skipped.map(s => s.name + ' (' + s.reason + ')').join(', ') : 'The scene is empty. Add or generate something first.');
    const del = m => { try { if (m && !m.isDeleted?.()) m.delete(); } catch (e) { } };
    // the 3D engine in a browser tab has 4 GB at most; a merge needs several copies of every triangle
    const tris = items.reduce((a, i) => a + (i.m.numTri?.() || 0), 0);
    const maxTris = +opt.maxTris || 2.5e6;
    if (tris > maxTris) {
      items.forEach(i => del(i.m));
      throw new Error('This scene is too big to merge in one go (' + Math.round(tris / 1000) + ' thousand triangles, the limit is ' + Math.round(maxTris / 1000) + ' thousand). Hide some parts, lower the detail of smooth parts, or use Split to bed and Download pieces.');
    }
    const u0 = items.length === 1 ? null : Manifold.union(items.map(i => i.m));
    let whole = clean(u0 || items[0].m); if (u0 && whole !== u0) del(u0);
    // where curved parts only just touch, the union can meet itself along an edge (a "pinch"), which
    // some slicers flag as non-manifold. Growing each part by a hair (0.2 to 0.6%) makes them overlap instead.
    // Every try that is not kept is freed at once, so a big scene does not run out of memory.
    let pinches = pinchCount(whole);
    for (let t = 1; t <= 3 && pinches > 0 && items.length > 1 && tris <= maxTris / 4; t++) {
      const grown = items.map((it, i) => { const b = it.m.boundingBox(); const c = [0, 1, 2].map(k => (b.min[k] + b.max[k]) / 2); const k = 1 + 0.002 * t * (1 + (i % 3)) / 2; const m1 = it.m.translate(c.map(v => -v)); const m2 = m1.scale([k, k, k]); const m = m2.translate(c); del(m1); del(m2); return { o: it.o, m }; });
      const u = Manifold.union(grown.map(i => i.m)); const w2 = clean(u); if (w2 !== u) del(u); const p2 = pinchCount(w2);
      if (p2 < pinches) { del(whole); items.forEach(it => del(it.m)); whole = w2; pinches = p2; items.splice(0, items.length, ...grown); }
      else { del(w2); grown.forEach(g => del(g.m)); }
    }
    const fx = fitter(whole, opt);
    const solid = fx(whole); if (items.length > 1) del(whole);
    return { solid, items, skipped, fx, pinches };
  }
  // edges shared by more than two faces once corners at the same spot are treated as one
  function pinchCount(m) {
    const g = m.getMesh(); const np = g.numProp, vp = g.vertProperties, tv = g.triVerts;
    const ids = new Map(); const map = new Int32Array(vp.length / np);
    for (let i = 0; i < map.length; i++) { const k = Math.round(vp[i * np] * 1e4) + ',' + Math.round(vp[i * np + 1] * 1e4) + ',' + Math.round(vp[i * np + 2] * 1e4); let v = ids.get(k); if (v === undefined) { v = ids.size; ids.set(k, v); } map[i] = v; }
    if (ids.size === map.length) return 0;
    const ec = new Map();
    for (let t = 0; t < tv.length; t += 3) for (let j = 0; j < 3; j++) { const a = map[tv[t + j]], b = map[tv[t + (j + 1) % 3]]; const e = a < b ? a * 4194304 + b : b * 4194304 + a; ec.set(e, (ec.get(e) || 0) + 1); }
    let bad = 0; for (const c of ec.values()) if (c !== 2) bad++; return bad;
  }
  // drop specks and zero-size voids that unions of touching curves can leave behind
  function clean(m) { const ps = m.decompose(); if (ps.length < 2) return m; const keep = ps.filter(p => Math.abs(p.volume()) >= 1); return keep.length === ps.length ? m : keep.length ? Manifold.compose(keep) : m; }
  // scale to the wanted height, cut a flat base, centre on the bed: the same steps for the whole and for colour parts
  // v17k.1: a model that already stands on a flat base (a plate, a dome, a vessel) is not cut: the cut used to take
  // 1.5 mm off every model, which made a 2 mm plant label 0.5 mm and every product 1.5 mm short. Round-bottomed
  // models (figures) are still cut flat. A set print height is now the height after the cut, exactly.
  function hasFlatBase(whole, b0) { try { const s = whole.slice(b0.min[2] + 0.02); const a = s.area(); s.delete?.(); return a >= 25; } catch (e) { return false; } }
  function fitter(whole, opt) {
    const b0 = whole.boundingBox(); const h0 = b0.max[2] - b0.min[2];
    const cut = hasFlatBase(whole, b0) ? 0 : Math.max(0, opt.flatCut || 0);
    const k = opt.height > 0 ? (opt.height + cut) / h0 : 1;
    const zCut = b0.min[2] * k + cut;
    const cx = (b0.min[0] + b0.max[0]) / 2 * k, cy = (b0.min[1] + b0.max[1]) / 2 * k;
    return m => { let r = k !== 1 ? m.scale([k, k, k]) : m; if (cut > 0) r = r.trimByPlane([0, 0, 1], zCut); return r.translate([-cx, -cy, -zCut]); };
  }
  // one solid per colour, overlaps given to the smaller (detail) parts, for multi-colour printers
  function colourParts(project, opt = {}) {
    const { items, fx, solid } = printSolid(project, opt);
    const del = m => { try { if (m && !m.isDeleted?.()) m.delete(); } catch (e) { } };
    del(solid);
    const groups = new Map();
    for (const it of items) { const c = it.o.material.color.toLowerCase(); if (!groups.has(c)) groups.set(c, []); groups.get(c).push(it); }
    const list = [...groups.entries()].map(([color, its]) => { const m = its.length === 1 ? its[0].m : Manifold.union(its.map(i => i.m)); if (its.length > 1) its.forEach(i => del(i.m)); return { color, names: its.map(i => i.o.name), m, vol: m.volume() }; });
    list.sort((a, b) => b.vol - a.vol);
    // smallest first: each colour loses only the space the smaller (detail) colours already took.
    // One running union instead of a new union per colour keeps memory flat on big scenes.
    const out = []; let taken = null;
    for (let i = list.length - 1; i >= 0; i--) {
      const own = list[i].m;
      const cut = taken ? own.subtract(taken) : own;
      const m = clean(fx(cut));
      if (taken) { const t2 = taken.add(own); del(taken); taken = t2; del(own); } else taken = own;
      if (cut !== own && cut !== m) del(cut);
      if (!m.isEmpty()) out.unshift({ color: list[i].color, names: list[i].names, m }); else del(m);
    }
    del(taken);
    return out;
  }
  // Version 16: ONE closed solid for the whole plate, with every triangle knowing its colour (for a painted 3MF).
  // Separate colour bodies inside one object make PrusaSlicer warn (floating part, loose extrusions); painting does not.
  function paintedSolid(project, opt = {}) {
    const parts = colourParts(project, opt);
    const del = m => { try { if (m && !m.isDeleted?.()) m.delete(); } catch (e) { } };
    const ids = new Map(); const tagged = parts.map((p, i) => { const o = p.m.asOriginal(); ids.set(o.originalID(), i); if (o !== p.m) del(p.m); return o; });
    let all = tagged.length === 1 ? tagged[0] : Manifold.union(tagged);
    // v17k: the union can leave empty sliver shells (volume about 0) where colour parts met; PrusaSlicer counted
    // each as a part. They are dropped; every real piece keeps its triangles and their colours.
    let slivers = 0;
    { const pcs = all.decompose(); const keep = pcs.filter(p => Math.abs(p.volume()) >= 0.5);
      if (keep.length && keep.length < pcs.length) { slivers = pcs.length - keep.length; const c = Manifold.compose(keep); del(all); all = c; }
      pcs.forEach(del); }
    const mesh = all.getMesh(); const np = mesh.numProp, vp = mesh.vertProperties, n = vp.length / np;
    const pos = new Float32Array(n * 3); for (let i = 0; i < n; i++) { pos[i * 3] = vp[i * np]; pos[i * 3 + 1] = vp[i * np + 1]; pos[i * 3 + 2] = vp[i * np + 2]; }
    let idx = Uint32Array.from(mesh.triVerts); const nt = idx.length / 3; let tri = new Uint8Array(nt);
    const ri = mesh.runIndex, ro = mesh.runOriginalID;
    if (ri && ro) for (let r = 0; r < ro.length; r++) { const c = ids.get(ro[r]) ?? 0; for (let t = ri[r] / 3; t < ri[r + 1] / 3; t++) tri[t] = c; }
    // v17k.1: sliver triangles (area about 0) left by the union are repaired; each colour stays on its triangles
    { const fx = fixSlivers(pos, idx, tri); if (fx.fixed) { idx = fx.idx; tri = fx.tri; } }
    const out = { pos, idx, tri, colors: parts.map(p => p.color), names: parts.map(p => p.names), genus: all.genus?.(), volume: all.volume(), slivers };
    if (tagged.length > 1) tagged.forEach(del); del(all);
    return out;
  }
  // Bevel (chamfer) chosen edges of a closed mesh: a thin wedge along each sharp outer edge is cut away.
  // edges: [[a, b], ...] corner numbers of mesh {pos, idx}; w: how far the cut reaches along each face (mm).
  // segs > 1 rounds the bevel: the cut follows a circle that touches both faces (a fillet) in that many steps.
  function chamferEdges(mesh, edges, w, segs = 1) {
    const P = mesh.pos, I = mesh.idx; const V = i => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
    const sub = (a, b) => a.map((x, k) => x - b[k]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = a => Math.hypot(...a), nrm = a => { const l = len(a) || 1; return a.map(x => x / l); };
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const faces = new Map(); for (let t = 0; t < I.length; t += 3) for (let k = 0; k < 3; k++) { const a = I[t + k], b = I[t + (k + 1) % 3]; const key = Math.min(a, b) + '_' + Math.max(a, b); if (!faces.has(key)) faces.set(key, []); faces.get(key).push(t / 3); }
    const third = (f, a, b) => { for (let k = 0; k < 3; k++) { const v = I[f * 3 + k]; if (v !== a && v !== b) return v; } return -1; };
    const fn = f => nrm(cross(sub(V(I[f * 3 + 1]), V(I[f * 3])), sub(V(I[f * 3 + 2]), V(I[f * 3]))));
    const cutters = []; let flat = 0, inward = 0;
    for (const [a, b] of edges) {
      const fs = faces.get(Math.min(a, b) + '_' + Math.max(a, b)); if (!fs || fs.length !== 2) continue;
      const pa = V(a), pb = V(b); const e = nrm(sub(pb, pa));
      const inFace = f => { const c = V(third(f, a, b)); const r = sub(c, pa); return nrm(sub(r, e.map(x => x * dot(r, e)))); };
      const n1 = fn(fs[0]), n2 = fn(fs[1]); const t1 = inFace(fs[0]), t2 = inFace(fs[1]);
      if (dot(n1, n2) > 0.996) { flat++; continue; }   // nearly flat: nothing to bevel
      if (dot(n1, t2) > 1e-6) { inward++; continue; }    // inner (valley) edge: skipped
      const out = nrm(n1.map((x, k) => x + n2[k])).map(x => x * w);
      const ext = e.map(x => x * w * 1e-3);
      const n = Math.max(1, Math.min(12, Math.round(segs)));
      if (n === 1) { const pts = []; for (const [p, s] of [[pa, -1], [pb, 1]]) { const q = p.map((x, k) => x + ext[k] * s); pts.push(q.map((x, k) => x + out[k]), q.map((x, k) => x + t1[k] * w), q.map((x, k) => x + t2[k] * w)); } cutters.push(Manifold.hull(pts)); continue; }
      // fillet: circle of radius r touching face 1 at T1 and face 2 at T2 (both w from the edge)
      const phi = Math.acos(Math.max(-1, Math.min(1, dot(t1, t2)))); const r = w * Math.tan(phi / 2);
      const om = Math.acos(Math.max(-1, Math.min(1, dot(n1, n2)))); const so = Math.sin(om) || 1;
      const arc = []; for (let k = 0; k <= n; k++) { const u = k / n; const A = Math.sin((1 - u) * om) / so, B = Math.sin(u * om) / so; arc.push([0, 1, 2].map(c => (t1[c] * w - n1[c] * r) + r * (n1[c] * A + n2[c] * B))); }
      const parts = [];
      for (let k = 0; k < n; k++) { const pts = []; for (const [p, s] of [[pa, -1], [pb, 1]]) { const q = p.map((x, c) => x + ext[c] * s); pts.push(q.map((x, c) => x + out[c]), q.map((x, c) => x + arc[k][c]), q.map((x, c) => x + arc[k + 1][c])); } parts.push(Manifold.hull(pts)); }
      cutters.push(Manifold.union(parts));
    }
    if (!cutters.length) throw new Error(flat || inward ? `No sharp outer edges to bevel (${flat} flat, ${inward} inner edges skipped).` : 'Select some edges first.');
    const m = local({ type: 'mesh', geo: { pos: b64FromArray(mesh.pos), idx: b64FromArray(mesh.idx) } });
    const res = m.subtract(Manifold.union(cutters));
    if (res.isEmpty()) throw new Error('The bevel is wider than the shape.');
    return { solid: res, done: cutters.length, skipped: flat + inward };
  }
  return { local, build, localMesh, baseMesh, printSolid, colourParts, paintedSolid, pinchCount, chamferEdges, restRigMesh, scatter, scatterItem, evalGraph };
}

// Read an STL file (binary or ASCII). Returns {pos, idx} with shared corners merged.
export function parseSTL(buf) {
  const u8 = new Uint8Array(buf); const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let tris;
  const n = u8.length >= 84 ? dv.getUint32(80, true) : 0;
  if (u8.length >= 84 && 84 + n * 50 === u8.length) {
    if (n > 1500000) throw new Error('This STL has more than 1.5 million triangles, too many for the browser.');
    tris = new Float32Array(n * 9);
    for (let i = 0; i < n; i++) { const o = 84 + i * 50 + 12; for (let k = 0; k < 9; k++) tris[i * 9 + k] = dv.getFloat32(o + k * 4, true); }
  } else {
    const txt = new TextDecoder().decode(u8);
    if (!/^\s*solid/i.test(txt) || !/vertex/i.test(txt)) throw new Error('This is not an STL file.');
    const out = []; const re = /vertex\s+(\S+)\s+(\S+)\s+(\S+)/gi; let m; while ((m = re.exec(txt))) out.push(+m[1], +m[2], +m[3]);
    if (out.length % 9) throw new Error('This STL file is damaged.');
    tris = out;
  }
  if (!tris.length) throw new Error('This STL file has no triangles.');
  if (tris.length / 9 > 1500000) throw new Error('This STL has more than 1.5 million triangles, too many for the browser.');
  // corners that match to 4 decimals are one corner (number keys and a chained table: fast on million-triangle files)
  const nc = tris.length / 3, idx = new Uint32Array(nc), pos = new Float32Array(tris.length), q = new Float64Array(tris.length), next = new Int32Array(nc);
  const map = new Map(); let cnt = 0;
  for (let i = 0; i < nc; i++) {
    const x = tris[i * 3], y = tris[i * 3 + 1], z = tris[i * 3 + 2];
    if (!isFinite(x) || !isFinite(y) || !isFinite(z)) throw new Error('This STL file has broken numbers.');
    const qx = Math.round(x * 1e4), qy = Math.round(y * 1e4), qz = Math.round(z * 1e4);
    const h = (Math.imul(qx | 0, 73856093) ^ Math.imul(qy | 0, 19349663) ^ Math.imul(qz | 0, 83492791));
    let v = map.get(h); const head = v === undefined ? -1 : v;
    for (v = head; v >= 0; v = next[v]) if (q[v * 3] === qx && q[v * 3 + 1] === qy && q[v * 3 + 2] === qz) break;
    if (v < 0) { v = cnt++; pos[v * 3] = x; pos[v * 3 + 1] = y; pos[v * 3 + 2] = z; q[v * 3] = qx; q[v * 3 + 1] = qy; q[v * 3 + 2] = qz; next[v] = head; map.set(h, v); }
    idx[i] = v;
  }
  return { pos: pos.slice(0, cnt * 3), idx };
}
// Read a Wavefront OBJ (positions and faces only).
export function parseOBJ(text) {
  const V = [], I = [];
  for (const line of String(text).split(/\r?\n/)) {
    const t = line.trim().split(/\s+/);
    if (t[0] === 'v') V.push(+t[1], +t[2], +t[3]);
    else if (t[0] === 'f') { const f = t.slice(1).map(s => { const i = parseInt(s, 10); return i < 0 ? V.length / 3 + i : i - 1; }); for (let k = 1; k + 1 < f.length; k++) I.push(f[0], f[k], f[k + 1]); }
  }
  if (!I.length) throw new Error('This OBJ file has no faces.');
  if (I.some(i => !(i >= 0 && i < V.length / 3))) throw new Error('This OBJ file points to corners that do not exist.');
  return { pos: new Float32Array(V), idx: new Uint32Array(I) };
}
// Write OBJ + MTL for the scene (one object per part, Y up)
export const texId = s => { let h = 0; for (let i = 0; i < s.length; i += 97) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h.toString(36); };
export function toOBJ(parts, name = 'model') {
  let obj = `# NEXORA 3D STUDIO export\nmtllib ${name}.mtl\n`, mtl = '# NEXORA 3D STUDIO materials\n'; let base = 1, tbase = 1; const seen = new Set();
  for (const p of parts) {
    const mname = 'm_' + p.material.color.slice(1) + '_' + p.material.preset + (p.material.tex ? '_t' + texId(p.material.tex) : '');
    if (!seen.has(mname)) { seen.add(mname); const c = p.material.color; const rgb = [1, 3, 5].map(i => (parseInt(c.slice(i, i + 2), 16) / 255).toFixed(4)).join(' '); mtl += `newmtl ${mname}\n${p.material.tex ? `map_Kd ${mname}.${p.material.tex.startsWith('data:image/png') ? 'png' : 'jpg'}\n` : ''}Kd ${rgb}\nKa 0 0 0\nKs ${(1 - p.material.rough).toFixed(3)} ${(1 - p.material.rough).toFixed(3)} ${(1 - p.material.rough).toFixed(3)}\nd ${p.material.opacity}\nillum 2\n\n`; }
    obj += `o ${p.name.replace(/\s+/g, '_')}\nusemtl ${mname}\n`;
    const { pos, idx } = p.mesh;
    for (let i = 0; i < pos.length; i += 3) obj += `v ${pos[i].toFixed(4)} ${pos[i + 1].toFixed(4)} ${pos[i + 2].toFixed(4)}\n`;
    if (p.uv) { // one texture corner per triangle corner
      for (let i = 0; i < p.uv.length; i += 2) obj += `vt ${p.uv[i].toFixed(5)} ${p.uv[i + 1].toFixed(5)}\n`;
      for (let i = 0; i < idx.length; i += 3) obj += `f ${idx[i] + base}/${i + tbase} ${idx[i + 1] + base}/${i + 1 + tbase} ${idx[i + 2] + base}/${i + 2 + tbase}\n`;
      tbase += p.uv.length / 2;
    } else for (let i = 0; i < idx.length; i += 3) obj += `f ${idx[i] + base} ${idx[i + 1] + base} ${idx[i + 2] + base}\n`;
    base += pos.length / 3;
  }
  return { obj, mtl };
}
export function transformMesh(mesh, M) {
  const { pos } = mesh; const out = new Float32Array(pos.length);
  for (let i = 0; i < pos.length; i += 3) { const x = pos[i], y = pos[i + 1], z = pos[i + 2]; out[i] = M[0] * x + M[4] * y + M[8] * z + M[12]; out[i + 1] = M[1] * x + M[5] * y + M[9] * z + M[13]; out[i + 2] = M[2] * x + M[6] * y + M[10] * z + M[14]; }
  const det = M[0] * (M[5] * M[10] - M[9] * M[6]) - M[4] * (M[1] * M[10] - M[9] * M[2]) + M[8] * (M[1] * M[6] - M[5] * M[2]);
  let idx = mesh.idx; if (det < 0) { idx = Uint32Array.from(idx); for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; } }
  return { pos: out, idx };
}
export { PRIMS };
