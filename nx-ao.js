// NEXORA: ambient occlusion for weak graphics cards, baked once per model (no post-processing, no fps cost).
// The model is drawn from N directions into small depth maps; each vertex is "open to the sky" in a direction when
// nothing lies in front of it there. The open share over its own hemisphere is its ambient light. The shader then
// darkens only the INDIRECT (ambient / environment) light by that share, like a glTF occlusion map: colours, textures
// and the direct key light stay as they are, so no black halos and no dirty-looking surfaces.
// THREE is the page's global three.js (r147).
const T = () => window.THREE;

function sphereDirs(n) { const out = [], g = Math.PI * (3 - Math.sqrt(5)); for (let i = 0; i < n; i++) { const y = 1 - (i + 0.5) * 2 / n, r = Math.sqrt(1 - y * y); out.push([r * Math.cos(g * i), y, r * Math.sin(g * i)]); } return out; }

// bake: adds a per-vertex 'nxAO' attribute (1 = fully open, 0 = closed) to every mesh under root. Returns timing.
export function bakeVertexAO(renderer, root, { dirs = 48, size = 256, bias = 0.004 } = {}) {
  const THREE = T(); const t0 = performance.now(); root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root, true); if (box.isEmpty()) return { ok: false };
  const c = box.getCenter(new THREE.Vector3()), R = box.getSize(new THREE.Vector3()).length() / 2 || 1;
  const meshes = []; root.traverse(n => { if (n.isMesh && n.geometry?.attributes?.position) meshes.push(n); });
  // world positions and normals of every vertex
  const items = meshes.map(m => { const g = m.geometry; if (!g.attributes.normal) g.computeVertexNormals(); const P = g.attributes.position, N = g.attributes.normal, nm = new THREE.Matrix3().getNormalMatrix(m.matrixWorld);
    const wp = new Float32Array(P.count * 3), wn = new Float32Array(P.count * 3), v = new THREE.Vector3();
    for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld); wp.set([v.x, v.y, v.z], i * 3); v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); wn.set([v.x, v.y, v.z], i * 3); }
    return { m, wp, wn, open: new Float32Array(P.count), wsum: new Float32Array(P.count) }; });
  // depth scene: the same meshes drawn with a packed-depth material, both sides
  const depthMat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  const rt = new THREE.WebGLRenderTarget(size, size, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const cam = new THREE.OrthographicCamera(-R, R, R, -R, 0.001, R * 4); const buf = new Uint8Array(size * size * 4);
  const scene = new THREE.Scene(); const saved = meshes.map(m => ({ m, parent: m.parent, mat: m.material, vis: m.visible }));
  const proxies = meshes.map(m => { const p = new THREE.Mesh(m.geometry, depthMat); p.matrixAutoUpdate = false; p.matrix.copy(m.matrixWorld); p.matrixWorld.copy(m.matrixWorld); scene.add(p); return p; });
  const oldRT = renderer.getRenderTarget(), oldClear = renderer.getClearColor(new THREE.Color()), oldAlpha = renderer.getClearAlpha(), oldTone = renderer.toneMapping, oldEnc = renderer.outputEncoding;
  renderer.toneMapping = THREE.NoToneMapping; renderer.outputEncoding = THREE.LinearEncoding;
  const unpack = (r, g, b, a) => (r / 255 / 16777216 + g / 255 / 65536 + b / 255 / 256 + a / 255) * 255 / 256; // inverse of RGBADepthPacking (r147)
  const v = new THREE.Vector3();
  try {
    for (const d of sphereDirs(dirs)) {
      cam.position.set(c.x + d[0] * R * 2, c.y + d[1] * R * 2, c.z + d[2] * R * 2); cam.up.set(Math.abs(d[1]) > 0.99 ? 1 : 0, Math.abs(d[1]) > 0.99 ? 0 : 1, 0); cam.lookAt(c); cam.updateMatrixWorld(true); cam.updateProjectionMatrix();
      renderer.setRenderTarget(rt); renderer.setClearColor(0xffffff, 1); renderer.clear(); renderer.render(scene, cam); renderer.readRenderTargetPixels(rt, 0, 0, size, size, buf);
      for (const it of items) for (let i = 0; i < it.open.length; i++) {
        const cos = it.wn[i * 3] * d[0] + it.wn[i * 3 + 1] * d[1] + it.wn[i * 3 + 2] * d[2]; if (cos <= 0) continue;
        v.set(it.wp[i * 3], it.wp[i * 3 + 1], it.wp[i * 3 + 2]).project(cam); const x = Math.floor((v.x * 0.5 + 0.5) * size), y = Math.floor((v.y * 0.5 + 0.5) * size);
        it.wsum[i] += cos; if (x < 0 || y < 0 || x >= size || y >= size) { it.open[i] += cos; continue; }
        const k = (y * size + x) * 4; const dz = unpack(buf[k], buf[k + 1], buf[k + 2], buf[k + 3]); const vz = v.z * 0.5 + 0.5;
        if (vz <= dz + bias) it.open[i] += cos;
      }
    }
  } finally { renderer.setRenderTarget(oldRT); renderer.setClearColor(oldClear, oldAlpha); renderer.toneMapping = oldTone; renderer.outputEncoding = oldEnc; rt.dispose(); depthMat.dispose(); proxies.forEach(p => scene.remove(p)); }
  let sum = 0, n = 0;
  for (const it of items) { const ao = new Float32Array(it.open.length); for (let i = 0; i < ao.length; i++) { ao[i] = it.wsum[i] > 0 ? it.open[i] / it.wsum[i] : 1; sum += ao[i]; n++; }
    // smooth one step over shared triangles so faceted AI meshes do not get speckles
    const g = it.m.geometry, idx = g.index ? g.index.array : null; if (idx) { const acc = new Float32Array(ao.length), cnt = new Float32Array(ao.length); for (let t = 0; t < idx.length; t += 3) { const a = idx[t], b = idx[t + 1], e = idx[t + 2], s = (ao[a] + ao[b] + ao[e]) / 3; acc[a] += s; acc[b] += s; acc[e] += s; cnt[a]++; cnt[b]++; cnt[e]++; } for (let i = 0; i < ao.length; i++) if (cnt[i]) ao[i] = 0.5 * ao[i] + 0.5 * acc[i] / cnt[i]; }
    g.setAttribute('nxAO', new THREE.BufferAttribute(ao, 1)); }
  return { ok: true, ms: Math.round(performance.now() - t0), vertices: n, meanOpen: n ? +(sum / n).toFixed(3) : 1, dirs, size };
}

// turn the baked AO on or off for every material under root; strength 0..1. Only indirect light is darkened.
export function applyVertexAO(root, strength = 0.9) {
  root.traverse(n => { if (!n.isMesh || !n.geometry?.attributes?.nxAO) return; for (const m of [].concat(n.material)) { if (!m || !('roughness' in m)) continue;
    if (!m.userData.nxAOU) { m.userData.nxAOU = { value: strength }; const u = m.userData.nxAOU; const prev = m.onBeforeCompile;
      m.onBeforeCompile = (sh, r) => { prev && prev(sh, r); sh.uniforms.nxAOStrength = u;
        sh.vertexShader = 'attribute float nxAO;\nvarying float vNxAO;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vNxAO = nxAO;');
        sh.fragmentShader = 'uniform float nxAOStrength;\nvarying float vNxAO;\n' + sh.fragmentShader.replace('#include <aomap_fragment>', '#include <aomap_fragment>\n  { float nxo = mix(1.0, clamp(vNxAO, 0.0, 1.0), nxAOStrength); reflectedLight.indirectDiffuse *= nxo; reflectedLight.indirectSpecular *= nxo; }'); };
      m.customProgramCacheKey = () => 'nxAO'; m.needsUpdate = true; }
    m.userData.nxAOU.value = strength; } });
}
