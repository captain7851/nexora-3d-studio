// NEXORA 3D STUDIO G1 — reads what is inside a GLB file without three.js (only the file format), so the original
// can be described and checked independently of the viewer: meshes, materials and their PBR maps, textures and images,
// UVs, vertex colours, node transforms, triangle count, and features NEXORA cannot show (reported, never hidden).
const COMPONENTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const PNG = [0x89, 0x50, 0x4e, 0x47], JPG = [0xff, 0xd8, 0xff];
const SUPPORTED_EXT = new Set(['KHR_materials_emissive_strength', 'KHR_texture_transform', 'KHR_materials_clearcoat', 'KHR_materials_transmission', 'KHR_materials_ior', 'KHR_materials_specular', 'KHR_materials_volume', 'KHR_mesh_quantization', 'KHR_materials_unlit', 'KHR_lights_punctual', 'KHR_materials_sheen']);

export function inspectGLB(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (u8.length < 20 || dv.getUint32(0, true) !== 0x46546c67) throw new Error('Not a GLB file (no glTF header).');
  if (dv.getUint32(4, true) !== 2) throw new Error('Only glTF 2.0 GLB files are supported.');
  if (dv.getUint32(8, true) !== u8.length) throw new Error('The GLB file is cut short or has extra bytes.');
  let off = 12, json = null, bin = null;
  while (off + 8 <= u8.length) {
    const len = dv.getUint32(off, true), type = dv.getUint32(off + 4, true); const body = u8.subarray(off + 8, off + 8 + len);
    if (type === 0x4e4f534a) json = JSON.parse(new TextDecoder().decode(body)); else if (type === 0x004e4942) bin = body;
    off += 8 + len;
  }
  if (!json) throw new Error('The GLB file has no JSON part.');
  const acc = json.accessors || [], views = json.bufferViews || [];
  const prims = (json.meshes || []).flatMap(m => m.primitives || []);
  let triangles = 0;
  for (const p of prims) { const mode = p.mode ?? 4; if (mode !== 4) continue; const a = p.indices != null ? acc[p.indices] : acc[p.attributes?.POSITION]; if (a) triangles += Math.floor(a.count / 3); }
  const tex = json.textures || [], imgs = json.images || [];
  const texInfo = t => t ? { texture: t.index, image: tex[t.index]?.source ?? null, uvSet: t.texCoord || 0 } : null;
  const materials = (json.materials || []).map(m => { const pb = m.pbrMetallicRoughness || {}; return {
    name: m.name || '', baseColorFactor: (pb.baseColorFactor || [1, 1, 1, 1]).map(x => +x.toFixed(4)), metallicFactor: +(pb.metallicFactor ?? 1).toFixed(4), roughnessFactor: +(pb.roughnessFactor ?? 1).toFixed(4),
    baseColorTexture: texInfo(pb.baseColorTexture), metallicRoughnessTexture: texInfo(pb.metallicRoughnessTexture), normalTexture: texInfo(m.normalTexture), occlusionTexture: texInfo(m.occlusionTexture), emissiveTexture: texInfo(m.emissiveTexture),
    alphaMode: m.alphaMode || 'OPAQUE', doubleSided: !!m.doubleSided, extensions: Object.keys(m.extensions || {}) }; });
  const images = imgs.map((im, i) => {
    let ok = false, size = 0, where = 'embedded';
    if (im.bufferView != null && bin) { const v = views[im.bufferView]; const b = bin.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength); size = b.length; const sig = im.mimeType === 'image/jpeg' ? JPG : PNG; ok = sig.every((x, k) => b[k] === x) || (im.mimeType === 'image/webp' && b[8] === 0x57); }
    else if (im.uri) { where = im.uri.startsWith('data:') ? 'data URI' : 'external file'; ok = im.uri.startsWith('data:'); }
    return { index: i, name: im.name || '', mimeType: im.mimeType || null, bytes: size, where, valid: ok };
  });
  const nodes = (json.nodes || []).map(n => ({ name: n.name || '', mesh: n.mesh ?? null, translation: n.translation || [0, 0, 0], rotation: n.rotation || [0, 0, 0, 1], scale: n.scale || [1, 1, 1], matrix: n.matrix || null, children: n.children || [] }));
  const used = json.extensionsUsed || [], required = json.extensionsRequired || [];
  const unsupported = [];
  for (const e of used) if (!SUPPORTED_EXT.has(e)) unsupported.push(`${e}${required.includes(e) ? ' (required: NEXORA cannot show this file until it supports it)' : ' (optional: shown without it)'}`);
  for (const im of images) if (im.where === 'external file') unsupported.push(`image ${im.index} is an external file not inside the GLB`);
  if (prims.some(p => (p.mode ?? 4) !== 4)) unsupported.push('some parts are points or lines, not triangles (not printable)');
  if ((json.skins || []).length) unsupported.push('skinning/rig data (kept in the original, not used for printing)');
  if ((json.animations || []).length) unsupported.push('animations (kept in the original, not used for printing)');
  return {
    meshes: (json.meshes || []).length, primitives: prims.length, triangles, materials, textures: tex.length, images, nodes,
    uvSets: prims.filter(p => p.attributes?.TEXCOORD_0 != null).length, vertexColourSets: prims.filter(p => p.attributes?.COLOR_0 != null).length,
    normals: prims.filter(p => p.attributes?.NORMAL != null).length, extensionsUsed: used, unsupported,
    generator: json.asset?.generator || '', COMPONENTS,
  };
}

// one plain-language line per feature, for the "Original AI model" card
export function describeGLB(r) {
  const maps = new Set(); for (const m of r.materials) { if (m.baseColorTexture) maps.add('colour'); if (m.normalTexture) maps.add('normal'); if (m.metallicRoughnessTexture) maps.add('roughness/metal'); if (m.occlusionTexture) maps.add('occlusion'); if (m.emissiveTexture) maps.add('glow'); }
  return [
    `${r.meshes} mesh${r.meshes === 1 ? '' : 'es'}, ${r.triangles.toLocaleString()} triangles`,
    `${r.materials.length} material${r.materials.length === 1 ? '' : 's'}` + (maps.size ? ` with ${[...maps].join(', ')} maps` : ' (plain colours, no picture maps)'),
    `${r.images.length} texture picture${r.images.length === 1 ? '' : 's'}` + (r.images.some(i => !i.valid) ? ` (${r.images.filter(i => !i.valid).length} not readable)` : ''),
    r.uvSets ? 'UV coordinates: yes' : 'UV coordinates: none', r.vertexColourSets ? 'Vertex colours: yes' : '',
    r.materials.some(m => m.alphaMode !== 'OPAQUE') ? 'Transparency: yes' : '',
  ].filter(Boolean);
}
