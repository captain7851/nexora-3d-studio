# NEXORA 3D STUDIO G1 — makes the GLB test files for source preservation, with Blender (bpy), and writes what an
# independent library (pygltflib) reads from each one.  python tests/make-glb-fixtures.py
# Output: tests/fixtures/glb/*.glb and *.expected.json. These stand in for AI outputs: they are test files, not AI.
import os, json, math, hashlib
import bpy
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, 'fixtures', 'glb'); os.makedirs(OUT, exist_ok=True)

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def image(name, w, h, fn):
    im = bpy.data.images.new(name, w, h, alpha=True)
    px = []
    for y in range(h):
        for x in range(w): px += fn(x / (w - 1), y / (h - 1))
    im.pixels = px; im.file_format = 'PNG'; im.pack(); return im

def pbr_material(name, alpha=False):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']
    base = nt.nodes.new('ShaderNodeTexImage'); base.image = image(name + '_base', 32, 32, lambda u, v: [u, v, 0.3, 0.6 if alpha else 1.0])
    nt.links.new(base.outputs['Color'], b.inputs['Base Color'])
    if alpha: nt.links.new(base.outputs['Alpha'], b.inputs['Alpha']); m.surface_render_method = 'BLENDED' if hasattr(m, 'surface_render_method') else None
    mr = nt.nodes.new('ShaderNodeTexImage'); mr.image = image(name + '_mr', 16, 16, lambda u, v: [0, 0.4 + 0.4 * u, 0.8 * v, 1]); mr.image.colorspace_settings.name = 'Non-Color'
    sep = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(mr.outputs['Color'], sep.inputs['Color'])
    nt.links.new(sep.outputs['Green'], b.inputs['Roughness']); nt.links.new(sep.outputs['Blue'], b.inputs['Metallic'])
    nm = nt.nodes.new('ShaderNodeTexImage'); nm.image = image(name + '_normal', 16, 16, lambda u, v: [0.5 + 0.1 * math.sin(u * 6), 0.5, 1, 1]); nm.image.colorspace_settings.name = 'Non-Color'
    nmap = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(nm.outputs['Color'], nmap.inputs['Color']); nt.links.new(nmap.outputs['Normal'], b.inputs['Normal'])
    return m

def export(name):
    p = os.path.join(OUT, name + '.glb')
    bpy.ops.export_scene.gltf(filepath=p, export_format='GLB', export_yup=True, export_apply=False, export_vertex_color='ACTIVE' if bpy.app.version >= (4, 2) else 'MATERIAL')
    return p

def expected(path):
    from pygltflib import GLTF2
    g = GLTF2().load(path); prims = [p for m in g.meshes for p in m.primitives]
    tri = 0
    for p in prims:
        if p.indices is not None: tri += g.accessors[p.indices].count // 3
        else: tri += g.accessors[p.attributes.POSITION].count // 3
    mats = []
    for m in g.materials:
        pb = m.pbrMetallicRoughness
        mats.append({'name': m.name, 'baseColorTexture': bool(pb and pb.baseColorTexture), 'metallicRoughnessTexture': bool(pb and pb.metallicRoughnessTexture),
                     'normalTexture': bool(m.normalTexture), 'alphaMode': m.alphaMode or 'OPAQUE',
                     'baseColorFactor': [round(x, 4) for x in (pb.baseColorFactor if pb and pb.baseColorFactor else [1, 1, 1, 1])],
                     'metallicFactor': round(pb.metallicFactor if pb and pb.metallicFactor is not None else 1, 4), 'roughnessFactor': round(pb.roughnessFactor if pb and pb.roughnessFactor is not None else 1, 4)})
    nodes = [{'name': n.name, 'mesh': n.mesh, 'translation': [round(x, 4) for x in (n.translation or [0, 0, 0])], 'rotation': [round(x, 4) for x in (n.rotation or [0, 0, 0, 1])], 'scale': [round(x, 4) for x in (n.scale or [1, 1, 1])]} for n in g.nodes]
    data = open(path, 'rb').read()
    return {'file': os.path.basename(path), 'sha256': hashlib.sha256(data).hexdigest(), 'bytes': len(data), 'meshes': len(g.meshes), 'primitives': len(prims), 'materials': mats,
            'textures': len(g.textures), 'images': [{'mimeType': i.mimeType, 'bufferView': i.bufferView} for i in g.images], 'triangles': tri,
            'uv': sum(1 for p in prims if p.attributes.TEXCOORD_0 is not None), 'vertexColours': sum(1 for p in prims if p.attributes.COLOR_0 is not None),
            'nodes': nodes, 'by': 'pygltflib ' + __import__('pygltflib').__version__}

made = []
# 1. two textured meshes with full PBR maps, transforms (moved, rotated, scaled), one with transparency
reset()
bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=12, radius=1, location=(0, 0, 1)); s = bpy.context.object; s.name = 'Body'; s.data.materials.append(pbr_material('BodyMat'))
bpy.ops.mesh.primitive_cube_add(size=0.8, location=(1.6, 0.3, 0.4), rotation=(0, 0, 0.6)); c = bpy.context.object; c.name = 'Box'; c.scale = (1.0, 1.5, 0.7); c.data.materials.append(pbr_material('GlassMat', alpha=True))
made.append(export('textured-pbr-two-meshes'))
# 2. vertex colours only (what TripoSR returns)
reset()
bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=1, location=(0, 0, 1)); o = bpy.context.object; o.name = 'Blob'
ca = o.data.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER')
for i, d in enumerate(ca.data): d.color = (i % 7 / 7, 0.5, 1 - i % 5 / 5, 1)
o.data.color_attributes.active_color = ca
m = bpy.data.materials.new('VC'); m.use_nodes = True; nt = m.node_tree; a = nt.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'Col'; nt.links.new(a.outputs['Color'], nt.nodes['Principled BSDF'].inputs['Base Color']); o.data.materials.append(m)
made.append(export('vertex-colours'))
# 3. plain material, no textures (a shape-only output like TripoSG)
reset()
bpy.ops.mesh.primitive_torus_add(location=(0, 0, 0.5)); t = bpy.context.object; t.name = 'Ring'
m = bpy.data.materials.new('Plain'); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (0.8, 0.2, 0.1, 1); b.inputs['Roughness'].default_value = 0.35; b.inputs['Metallic'].default_value = 0.2; t.data.materials.append(m)
made.append(export('plain-shape'))
# 4. a valid GLB with no mesh at all (the printable conversion must fail, the original must stay)
reset()
bpy.ops.object.empty_add(location=(0, 0, 0)); bpy.context.object.name = 'NothingHere'
made.append(export('no-mesh'))
for p in made:
    e = expected(p); json.dump(e, open(p.replace('.glb', '.expected.json'), 'w'), indent=1)
    print(os.path.basename(p), e['bytes'], 'bytes', e['meshes'], 'meshes', e['textures'], 'textures', e['triangles'], 'triangles', e['vertexColours'], 'colour sets')
