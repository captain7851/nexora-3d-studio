// NEXORA fast picking for big meshes.
// Clicking or brushing a mesh asks "which triangle is under the pointer?". Three.js answers that by
// testing every triangle, which takes a long time on a million triangles. Here each big mesh gets a
// bounding-box tree (BVH), so only a few dozen triangles are tested. The mesh's own triangle order is
// never changed, so face numbers stay the same for editing, painting and saving.

const LEAF = 8;

export function buildBVH(pos, idx, triCount) {
  const n = triCount;
  const cx = new Float32Array(n * 3);
  const tri = (t, k) => idx ? idx[t * 3 + k] : t * 3 + k;
  for (let t = 0; t < n; t++) for (let a = 0; a < 3; a++) cx[t * 3 + a] = (pos[tri(t, 0) * 3 + a] + pos[tri(t, 1) * 3 + a] + pos[tri(t, 2) * 3 + a]) / 3;
  const order = new Uint32Array(n); for (let i = 0; i < n; i++) order[i] = i;
  const cap = Math.max(1, 2 * Math.ceil(n / (LEAF / 2)) + 1);
  const bmin = new Float32Array(cap * 3), bmax = new Float32Array(cap * 3);
  const left = new Int32Array(cap), start = new Uint32Array(cap), count = new Uint32Array(cap);
  let nodes = 0;
  // partly sort order[lo..hi) so the k-th smallest centroid on an axis sits at k (quickselect)
  const select = (lo, hi, k, ax) => {
    while (hi - lo > 1) {
      const pv = cx[order[(lo + hi) >> 1] * 3 + ax]; let i = lo, j = hi - 1;
      while (i <= j) { while (cx[order[i] * 3 + ax] < pv) i++; while (cx[order[j] * 3 + ax] > pv) j--; if (i <= j) { const t = order[i]; order[i] = order[j]; order[j] = t; i++; j--; } }
      if (k <= j) hi = j + 1; else if (k >= i) lo = i; else return;
    }
  };
  const stack = [[0, n, nodes++]];
  while (stack.length) {
    const [lo, hi, id] = stack.pop();
    start[id] = lo; count[id] = hi - lo; left[id] = -1;
    if (hi - lo <= LEAF) continue;
    let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (let i = lo; i < hi; i++) for (let a = 0; a < 3; a++) { const v = cx[order[i] * 3 + a]; if (v < mn[a]) mn[a] = v; if (v > mx[a]) mx[a] = v; }
    let ax = 0; for (let a = 1; a < 3; a++) if (mx[a] - mn[a] > mx[ax] - mn[ax]) ax = a;
    if (mx[ax] - mn[ax] <= 0) continue; // all centres at one point: keep as a leaf
    const mid = (lo + hi) >> 1; select(lo, hi, mid, ax);
    const l = nodes++, r = nodes++; left[id] = l; count[id] = 0;
    stack.push([lo, mid, l], [mid, hi, r]);
  }
  const B = { pos, idx, n, order, bmin, bmax, left, start, count, nodes };
  refitBVH(B);
  return B;
}

// recompute the boxes after corners moved (the tree shape stays; fast enough to do after each brush stroke)
export function refitBVH(B) {
  const { pos, idx, order, bmin, bmax, left, start, count, nodes } = B;
  const tri = (t, k) => idx ? idx[t * 3 + k] : t * 3 + k;
  // children always have higher numbers than their parent, so walk from the end
  for (let id = nodes - 1; id >= 0; id--) {
    let a0 = Infinity, a1 = Infinity, a2 = Infinity, b0 = -Infinity, b1 = -Infinity, b2 = -Infinity;
    if (left[id] < 0) {
      for (let i = start[id], e = start[id] + count[id]; i < e; i++) { const t = order[i]; for (let k = 0; k < 3; k++) { const v = tri(t, k) * 3; const x = pos[v], y = pos[v + 1], z = pos[v + 2]; if (x < a0) a0 = x; if (y < a1) a1 = y; if (z < a2) a2 = z; if (x > b0) b0 = x; if (y > b1) b1 = y; if (z > b2) b2 = z; } }
    } else {
      for (const c of [left[id], left[id] + 1]) { a0 = Math.min(a0, bmin[c * 3]); a1 = Math.min(a1, bmin[c * 3 + 1]); a2 = Math.min(a2, bmin[c * 3 + 2]); b0 = Math.max(b0, bmax[c * 3]); b1 = Math.max(b1, bmax[c * 3 + 1]); b2 = Math.max(b2, bmax[c * 3 + 2]); }
    }
    bmin[id * 3] = a0; bmin[id * 3 + 1] = a1; bmin[id * 3 + 2] = a2; bmax[id * 3] = b0; bmax[id * 3 + 1] = b1; bmax[id * 3 + 2] = b2;
  }
}

// every hit of a ray (origin o, direction d, both in the mesh's own space) between near and far.
// cull: 0 both sides, 1 front faces only, 2 back faces only (as three.js materials do)
export function rayHits(B, o, d, near, far, cull) {
  const { pos, idx, order, bmin, bmax, left, start, count } = B;
  const tri = (t, k) => idx ? idx[t * 3 + k] : t * 3 + k;
  const ix = 1 / d[0], iy = 1 / d[1], iz = 1 / d[2];
  const out = []; const stack = [0];
  while (stack.length) {
    const id = stack.pop();
    let t0 = ((ix >= 0 ? bmin[id * 3] : bmax[id * 3]) - o[0]) * ix, t1 = ((ix >= 0 ? bmax[id * 3] : bmin[id * 3]) - o[0]) * ix;
    const y0 = ((iy >= 0 ? bmin[id * 3 + 1] : bmax[id * 3 + 1]) - o[1]) * iy, y1 = ((iy >= 0 ? bmax[id * 3 + 1] : bmin[id * 3 + 1]) - o[1]) * iy;
    if (t0 > y1 || y0 > t1) continue; if (y0 > t0 || t0 !== t0) t0 = y0; if (y1 < t1 || t1 !== t1) t1 = y1;
    const z0 = ((iz >= 0 ? bmin[id * 3 + 2] : bmax[id * 3 + 2]) - o[2]) * iz, z1 = ((iz >= 0 ? bmax[id * 3 + 2] : bmin[id * 3 + 2]) - o[2]) * iz;
    if (t0 > z1 || z0 > t1) continue; if (z0 > t0 || t0 !== t0) t0 = z0; if (z1 < t1 || t1 !== t1) t1 = z1;
    if (t1 < 0) continue;
    if (left[id] >= 0) { stack.push(left[id], left[id] + 1); continue; }
    for (let i = start[id], e = start[id] + count[id]; i < e; i++) {
      const t = order[i]; const a = tri(t, 0) * 3, b = tri(t, 1) * 3, c = tri(t, 2) * 3;
      const e1x = pos[b] - pos[a], e1y = pos[b + 1] - pos[a + 1], e1z = pos[b + 2] - pos[a + 2];
      const e2x = pos[c] - pos[a], e2y = pos[c + 1] - pos[a + 1], e2z = pos[c + 2] - pos[a + 2];
      // face normal direction (counter-clockwise front, as in three.js)
      const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
      const facing = nx * d[0] + ny * d[1] + nz * d[2];
      if (facing === 0) continue; if (cull === 1 && facing > 0) continue; if (cull === 2 && facing < 0) continue;
      const px = d[1] * e2z - d[2] * e2y, py = d[2] * e2x - d[0] * e2z, pz = d[0] * e2y - d[1] * e2x;
      const det = e1x * px + e1y * py + e1z * pz; if (Math.abs(det) < 1e-12) continue;
      const inv = 1 / det; const sx = o[0] - pos[a], sy = o[1] - pos[a + 1], sz = o[2] - pos[a + 2];
      const u = (sx * px + sy * py + sz * pz) * inv; if (u < 0 || u > 1) continue;
      const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
      const v = (d[0] * qx + d[1] * qy + d[2] * qz) * inv; if (v < 0 || u + v > 1) continue;
      const dist = (e2x * qx + e2y * qy + e2z * qz) * inv; if (dist < 0) continue;
      out.push({ t, dist, u, v, a: a / 3, b: b / 3, c: c / 3, n: [nx, ny, nz] });
    }
  }
  return out;
}

// Make THREE.Mesh use the tree for meshes with at least minTris triangles. Returns false if already done.
export function installFastPick(THREE, minTris = 20000) {
  const proto = THREE.Mesh.prototype; if (proto.__nxFast) return false;
  const orig = proto.raycast; proto.__nxFast = true;
  const inv = new THREE.Matrix4(), ray = new THREE.Ray(), sphere = new THREE.Sphere(), p = new THREE.Vector3(), w = new THREE.Vector3();
  proto.raycast = function (raycaster, hits) {
    const g = this.geometry, mat = this.material, pa = g?.attributes?.position;
    if (!pa || !pa.array || pa.isInterleavedBufferAttribute || this.isSkinnedMesh || this.isInstancedMesh || Array.isArray(mat) || g.morphAttributes?.position?.length || mat === undefined) return orig.call(this, raycaster, hits);
    const tris = g.index ? g.index.count / 3 : pa.count / 3;
    if (tris < minTris || g.drawRange.start !== 0 || g.drawRange.count < (g.index ? g.index.count : pa.count) || (g.groups && g.groups.length > 1)) return orig.call(this, raycaster, hits);
    if (g.boundingSphere === null) g.computeBoundingSphere();
    sphere.copy(g.boundingSphere).applyMatrix4(this.matrixWorld);
    if (!raycaster.ray.intersectsSphere(sphere)) return;
    const key = pa.version + ':' + pa.count + ':' + (g.index ? g.index.version + ':' + g.index.count : '-');
    const st = g.userData.__nxBVH;
    if (!st || st.pos !== pa.array || st.idx !== (g.index ? g.index.array : null) || st.tris !== tris) g.userData.__nxBVH = { B: buildBVH(pa.array, g.index ? g.index.array : null, tris), key, pos: pa.array, idx: g.index ? g.index.array : null, tris };
    else if (st.key !== key && !g.userData.bvhFrozen) { refitBVH(st.B); st.key = key; }
    const B = g.userData.__nxBVH.B;
    inv.copy(this.matrixWorld).invert(); ray.copy(raycaster.ray).applyMatrix4(inv);
    const side = mat.side; const cull = side === THREE.DoubleSide ? 0 : side === THREE.BackSide ? 2 : 1;
    const uv = g.attributes.uv;
    for (const h of rayHits(B, ray.origin.toArray(), ray.direction.toArray(), 0, Infinity, cull)) {
      ray.at(h.dist, p); w.copy(p).applyMatrix4(this.matrixWorld);
      const distance = raycaster.ray.origin.distanceTo(w);
      if (distance < raycaster.near || distance > raycaster.far) continue;
      const normal = new THREE.Vector3(h.n[0], h.n[1], h.n[2]).normalize();
      const hit = { distance, point: w.clone(), object: this, face: { a: h.a, b: h.b, c: h.c, normal, materialIndex: g.groups?.[0]?.materialIndex ?? 0 }, faceIndex: h.t };
      if (uv) { const bw = 1 - h.u - h.v; hit.uv = new THREE.Vector2(uv.getX(h.a) * bw + uv.getX(h.b) * h.u + uv.getX(h.c) * h.v, uv.getY(h.a) * bw + uv.getY(h.b) * h.u + uv.getY(h.c) * h.v); }
      hits.push(hit);
    }
  };
  return true;
}
