// NEXORA 3D STUDIO v17k.5 — synthetic broken meshes for the mesh-repair tests. Each fixture says what is wrong with it
// and what the honest outcome is: 'repair' (a safe fix exists), 'report' (detect and tell, do not guess), 'block'
// (the file must not be made).
const C = [[0, 0, 0], [20, 0, 0], [20, 20, 0], [0, 20, 0], [0, 0, 20], [20, 0, 20], [20, 20, 20], [0, 20, 20]];
const F = [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]];
const mk = (verts, faces) => ({ pos: Float32Array.from(verts.flat()), idx: Uint32Array.from(faces.flat()) });
const shift = (verts, d) => verts.map(v => v.map((x, k) => x + d[k]));
const scaleV = (verts, s) => verts.map(v => v.map(x => x * s));
export const cube = () => mk(C, F);
// a finer closed cube (each face 2x2 squares) so a missing small patch is a small hole, not a whole side
export function fineCube(n = 4, size = 20) {
  const V = [], I = [], key = new Map();
  const vid = p => { const k = p.map(x => x.toFixed(6)).join(','); let i = key.get(k); if (i === undefined) { i = V.length; key.set(k, i); V.push(p); } return i; };
  const faces = [[0, 1, 2, 0], [0, 1, 2, 1], [1, 2, 0, 0], [1, 2, 0, 1], [2, 0, 1, 0], [2, 0, 1, 1]]; // (u axis, v axis, w axis, side)
  for (const [a, b, c, side] of faces) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const q = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([u, v]) => { const p = [0, 0, 0]; p[a] = u / n * size; p[b] = v / n * size; p[c] = side * size; return vid(p); });
    if (side) I.push([q[0], q[1], q[2]], [q[0], q[2], q[3]]); else I.push([q[0], q[2], q[1]], [q[0], q[3], q[2]]);
  }
  return mk(V, I);
}
// soup: every triangle has its own corners (what STL files are)
export function soup(m) { const P = []; for (const i of m.idx) P.push(m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]); return { pos: Float32Array.from(P), idx: Uint32Array.from({ length: P.length / 3 }, (_, i) => i) }; }

export const FIXTURES = [
  { id: 'clean', what: 'a clean closed cube', expect: 'unchanged', make: cube },
  { id: 'duplicate-vertices', what: 'every corner repeated per triangle (STL-style soup)', expect: 'repair', make: () => soup(cube()) },
  { id: 'degenerate-collapsed', what: 'two triangles that use the same corner twice', expect: 'repair', make: () => mk(C, [...F, [0, 0, 1], [2, 3, 3]]) },
  { id: 'zero-area-sliver', what: 'a closed cube with a T-junction sliver: a corner on an edge and a zero-area triangle along it', expect: 'repair', make: () => {
    // top face: [4,5,6] stays, [4,6,7] is split at corner 8 (middle of edge 4-6), and [4,6,8] is a sliver with no area
    const V = [...C, [10, 10, 20]]; return mk(V, [...F.filter(f => !(f[0] === 4 && f[1] === 6 && f[2] === 7)), [4, 8, 7], [8, 6, 7], [4, 6, 8]]);
  } },
  { id: 'duplicate-faces', what: 'the same triangle twice', expect: 'repair', make: () => mk(C, [...F, F[3]]) },
  { id: 'inverted-normals', what: 'a closed cube turned inside out', expect: 'repair', make: () => mk(C, F.map(([a, b, c]) => [a, c, b])) },
  { id: 'mixed-winding', what: 'three triangles facing the wrong way', expect: 'repair', make: () => mk(C, F.map((f, i) => i % 4 === 0 ? [f[0], f[2], f[1]] : f)) },
  { id: 'small-hole', what: 'a closed cube with one small square missing (2 triangles of 32 per side)', expect: 'repair', make: () => { const m = fineCube(4); return { pos: m.pos, idx: m.idx.slice(6) }; } },
  { id: 'open-sheet', what: 'a single flat square (no inside at all)', expect: 'report', make: () => mk([[0, 0, 0], [20, 0, 0], [20, 20, 0], [0, 20, 0]], [[0, 1, 2], [0, 2, 3]]) },
  { id: 'missing-side', what: 'a cube with a whole side missing (an open box: a hole or a real opening?)', expect: 'report', make: () => mk(C, F.slice(2)) },
  { id: 'non-manifold-edge', what: 'an extra fin triangle on one edge (three faces share it)', expect: 'report', make: () => mk([...C, [10, -15, 10]], [...F, [0, 1, 8]]) },
  { id: 'two-cubes-touching-edge', what: 'two closed cubes that touch along one edge (both shells are valid)', expect: 'report', make: () => { const D = shift(C, [20, 20, 0]); return mk([...C, ...D.filter((_, i) => true)], [...F, ...F.map(f => f.map(i => i + 8))]); } },
  { id: 'disconnected-shells', what: 'two separate closed cubes', expect: 'report', make: () => { const D = shift(C, [40, 0, 0]); return mk([...C, ...D], [...F, ...F.map(f => f.map(i => i + 8))]); } },
  { id: 'tiny-crumb', what: 'a closed cube plus a 0.05 mm loose crumb', expect: 'report', make: () => { const D = shift(scaleV(C, 0.0025), [5, 5, 25]); return mk([...C, ...D], [...F, ...F.map(f => f.map(i => i + 8))]); } },
  { id: 'nan', what: 'one corner is NaN', expect: 'block', make: () => { const m = cube(); m.pos[4] = NaN; return m; } },
  { id: 'infinite', what: 'one corner is Infinity', expect: 'block', make: () => { const m = cube(); m.pos[0] = Infinity; return m; } },
  { id: 'bad-index', what: 'a triangle points to a corner that does not exist', expect: 'block', make: () => mk(C, [...F, [0, 1, 99]]) },
  { id: 'empty', what: 'no triangles', expect: 'block', make: () => ({ pos: new Float32Array(0), idx: new Uint32Array(0) }) },
  { id: 'all-flat', what: 'every triangle is flat', expect: 'block', make: () => mk([[0, 0, 0], [1, 0, 0], [2, 0, 0]], [[0, 1, 2]]) },
  { id: 'huge', what: 'a 20 m cube (probably metres or a 1000x scale mistake)', expect: 'report', make: () => mk(scaleV(C, 1000), F) },
  { id: 'microscopic', what: 'a 0.02 mm cube (probably metres read as millimetres)', expect: 'report', make: () => mk(scaleV(C, 0.001), F) },
  { id: 'thin-wall', what: 'a closed plate only 0.3 mm thick', expect: 'report', make: () => mk(C.map(([x, y, z]) => [x, y, z ? 0.3 : 0]), F) },
];
