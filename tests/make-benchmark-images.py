# NEXORA G2-K — synthetic reference pictures for the AI benchmark, rendered with Blender (bpy, Cycles CPU).
# python tests/make-benchmark-images.py  → tests/ai-creative-benchmark/images/*.png (512×512, plain light background)
# These are our own synthetic scenes: no photos of people, no customer pictures, no copyrighted characters.
import os, math, json
import bpy
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'ai-creative-benchmark', 'images'); os.makedirs(OUT, exist_ok=True)

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = 48; sc.cycles.use_denoising = True
    sc.render.resolution_x = sc.render.resolution_y = 512; sc.render.film_transparent = False
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.93, 0.93, 0.93, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 0.6; sc.view_settings.view_transform = 'Standard'
    bpy.ops.object.light_add(type='AREA', location=(3, -3, 5)); L = bpy.context.object; L.data.energy = 600; L.data.size = 4; L.rotation_euler = (0.6, 0, 0.8)
    bpy.ops.object.light_add(type='AREA', location=(-4, -1, 3)); L = bpy.context.object; L.data.energy = 200; L.data.size = 5; L.rotation_euler = (0.9, 0, -1.2)

def mat(name, rgb, rough=0.5, metal=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*rgb, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal; return m

def put(obj, m):
    obj.data.materials.append(m); bpy.ops.object.shade_smooth() if obj.type == 'MESH' else None; return obj

def camera(target=(0, 0, 0.5), dist=4.2, elev=22, azim=-35, lens=50):
    e, a = math.radians(elev), math.radians(azim)
    loc = (target[0] + dist * math.cos(e) * math.sin(-a), target[1] - dist * math.cos(e) * math.cos(a), target[2] + dist * math.sin(e))
    bpy.ops.object.camera_add(location=loc); c = bpy.context.object; c.data.lens = lens
    d = [target[i] - loc[i] for i in range(3)]; import mathutils; c.rotation_euler = mathutils.Vector(d).to_track_quat('-Z', 'Y').to_euler()
    bpy.context.scene.camera = c

def render(name):
    bpy.context.scene.render.filepath = os.path.join(OUT, name + '.png'); bpy.ops.render.render(write_still=True)

S = []
def scene(name, category, desc):
    def deco(fn):
        reset(); fn(); render(name)
        import mathutils; dg = bpy.context.evaluated_depsgraph_get(); lo = [1e9] * 3; hi = [-1e9] * 3
        for o in bpy.context.scene.objects:
            if o.type != 'MESH': continue
            me = o.evaluated_get(dg).to_mesh()
            for v in me.vertices:
                w = o.matrix_world @ v.co
                for k in range(3): lo[k] = min(lo[k], w[k]); hi[k] = max(hi[k], w[k])
        S.append({'file': name + '.png', 'category': category, 'description': desc, 'trueSize': [round(hi[k] - lo[k], 4) for k in range(3)]}); return fn
    return deco

@scene('mug', 'simple consumer product', 'ceramic coffee mug with a handle')
def _():
    bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=0.55, depth=1.1, location=(0, 0, 0.55)); c = bpy.context.object
    bpy.ops.object.modifier_add(type='SOLIDIFY'); c.modifiers[-1].thickness = 0.06
    bpy.ops.mesh.primitive_torus_add(major_radius=0.3, minor_radius=0.06, location=(0.62, 0, 0.6), rotation=(math.pi / 2, 0, 0)); h = bpy.context.object
    m = mat('teal', (0.1, 0.45, 0.5), 0.25); put(c, m); put(h, m); camera((0.1, 0, 0.55), 3.6, 28)

@scene('water-bottle', 'simple consumer product', 'sports water bottle with a cap')
def _():
    bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=0.35, depth=1.6, location=(0, 0, 0.8)); put(bpy.context.object, mat('orange', (0.9, 0.35, 0.05), 0.3))
    bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=0.25, depth=0.3, location=(0, 0, 1.75)); put(bpy.context.object, mat('black', (0.03, 0.03, 0.03), 0.4))
    camera((0, 0, 0.9), 4.2, 15)

@scene('gear', 'detailed mechanical object', 'spur gear with 16 teeth and a hub')
def _():
    bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=0.8, depth=0.25, location=(0, 0, 0.125)); g = bpy.context.object
    for i in range(16):
        a = 2 * math.pi * i / 16; bpy.ops.mesh.primitive_cube_add(size=1, location=(0.9 * math.cos(a), 0.9 * math.sin(a), 0.125), rotation=(0, 0, a)); t = bpy.context.object; t.scale = (0.22, 0.14, 0.125)
    bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=0.28, depth=0.5, location=(0, 0, 0.25))
    for o in bpy.data.objects:
        if o.type == 'MESH': o.select_set(True)
    bpy.context.view_layer.objects.active = g; bpy.ops.object.join(); put(g, mat('steel', (0.6, 0.6, 0.62), 0.3, 1.0)); camera((0, 0, 0.1), 3.6, 45)

@scene('wrench', 'detailed mechanical object', 'open-end wrench lying flat')
def _():
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 0.06)); b = bpy.context.object; b.scale = (1.6, 0.16, 0.06)
    bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=0.3, depth=0.12, location=(0.95, 0, 0.06))
    bpy.ops.mesh.primitive_cylinder_add(vertices=6, radius=0.22, depth=0.12, location=(-0.95, 0, 0.06))
    for o in bpy.data.objects:
        if o.type == 'MESH': o.select_set(True)
    bpy.context.view_layer.objects.active = b; bpy.ops.object.join(); put(b, mat('chrome', (0.75, 0.75, 0.78), 0.15, 1.0)); camera((0, 0, 0), 3.8, 50)

@scene('twisted-vase', 'decorative product', 'twisted ribbed vase')
def _():
    import bmesh
    me = bpy.data.meshes.new('vase'); bm = bmesh.new(); rings = 40; seg = 48; verts = []
    for r in range(rings + 1):
        z = r / rings * 1.6; prof = 0.38 + 0.22 * math.sin(math.pi * (0.15 + 0.7 * r / rings)); tw = math.radians(140) * r / rings; row = []
        for k in range(seg):
            a = 2 * math.pi * k / seg + tw; rr = prof * (1 + 0.08 * math.cos(8 * (2 * math.pi * k / seg))); row.append(bm.verts.new((rr * math.cos(a), rr * math.sin(a), z)))
        verts.append(row)
    for r in range(rings):
        for k in range(seg): bm.faces.new((verts[r][k], verts[r][(k + 1) % seg], verts[r + 1][(k + 1) % seg], verts[r + 1][k]))
    bm.faces.new(list(reversed(verts[0]))); bm.normal_update(); bm.to_mesh(me); v = bpy.data.objects.new('vase', me); bpy.context.collection.objects.link(v)
    bpy.context.view_layer.objects.active = v; v.select_set(True)
    put(v, mat('lilac', (0.6, 0.45, 0.8), 0.35)); camera((0, 0, 0.8), 4.0, 18)

@scene('lantern', 'decorative product', 'small hexagonal lantern with a ring on top')
def _():
    bpy.ops.mesh.primitive_cylinder_add(vertices=6, radius=0.5, depth=1.0, location=(0, 0, 0.6)); put(bpy.context.object, mat('glass', (0.95, 0.8, 0.4), 0.2))
    bpy.ops.mesh.primitive_cone_add(vertices=6, radius1=0.62, depth=0.4, location=(0, 0, 1.3)); put(bpy.context.object, mat('bronze', (0.45, 0.28, 0.12), 0.35, 0.8))
    bpy.ops.mesh.primitive_cylinder_add(vertices=6, radius=0.6, depth=0.1, location=(0, 0, 0.05)); put(bpy.context.object, mat('bronze2', (0.45, 0.28, 0.12), 0.35, 0.8))
    bpy.ops.mesh.primitive_torus_add(major_radius=0.15, minor_radius=0.04, location=(0, 0, 1.6), rotation=(math.pi / 2, 0, 0)); put(bpy.context.object, mat('bronze3', (0.45, 0.28, 0.12), 0.35, 0.8))
    camera((0, 0, 0.8), 4.2, 15)

@scene('bear', 'character/animal', 'round toy bear sitting, made of simple shapes')
def _():
    brown = mat('brown', (0.55, 0.32, 0.15), 0.6); cream = mat('cream', (0.95, 0.85, 0.7), 0.6); black = mat('eye', (0.02, 0.02, 0.02), 0.2)
    for loc, r, m in [((0, 0, 0.6), 0.6, brown), ((0, -0.05, 1.35), 0.45, brown), ((-0.32, 0, 1.72), 0.15, brown), ((0.32, 0, 1.72), 0.15, brown), ((0, -0.42, 1.28), 0.16, cream), ((0, -0.5, 0.6), 0.32, cream),
                      ((-0.5, -0.3, 0.25), 0.2, brown), ((0.5, -0.3, 0.25), 0.2, brown), ((-0.6, -0.1, 0.8), 0.18, brown), ((0.6, -0.1, 0.8), 0.18, brown), ((-0.16, -0.4, 1.45), 0.05, black), ((0.16, -0.4, 1.45), 0.05, black), ((0, -0.57, 1.33), 0.06, black)]:
        bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=loc); put(bpy.context.object, m)
    camera((0, 0, 0.9), 4.6, 12, -20)

@scene('duck', 'character/animal', 'rubber duck toy')
def _():
    y = mat('yellow', (1.0, 0.8, 0.05), 0.3); o = mat('beak', (1.0, 0.4, 0.05), 0.3); k = mat('eye2', (0.02, 0.02, 0.02), 0.2)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.7, location=(0, 0, 0.55)); b = bpy.context.object; b.scale = (1.2, 0.9, 0.75); put(b, y)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.42, location=(0.55, 0, 1.15)); put(bpy.context.object, y)
    bpy.ops.mesh.primitive_cone_add(radius1=0.16, depth=0.35, location=(0.98, 0, 1.08), rotation=(0, math.pi / 2, 0)); put(bpy.context.object, o)
    for s in (-1, 1): bpy.ops.mesh.primitive_uv_sphere_add(radius=0.06, location=(0.85, 0.2 * s, 1.27)); put(bpy.context.object, k)
    camera((0.2, 0, 0.8), 4.3, 15, -60)

@scene('keychain', 'small Etsy-style product', 'heart-shaped keychain tag with a ring')
def _():
    bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=0.5, depth=0.12, location=(-0.25, 0, 0.06)); a = bpy.context.object
    bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=0.5, depth=0.12, location=(0.25, 0, 0.06))
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, -0.45, 0.06), rotation=(0, 0, math.pi / 4)); c = bpy.context.object; c.scale = (0.72, 0.72, 0.06)
    for ob in bpy.data.objects:
        if ob.type == 'MESH': ob.select_set(True)
    bpy.context.view_layer.objects.active = a; bpy.ops.object.join(); bpy.ops.object.modifier_add(type='REMESH'); a.modifiers[-1].mode = 'VOXEL'; a.modifiers[-1].voxel_size = 0.02; bpy.ops.object.modifier_apply(modifier=a.modifiers[-1].name)
    a.data.materials.append(mat('pink', (0.95, 0.35, 0.55), 0.35)); bpy.ops.object.shade_flat()
    bpy.ops.mesh.primitive_torus_add(major_radius=0.25, minor_radius=0.035, location=(0, 0.75, 0.06)); put(bpy.context.object, mat('ring', (0.8, 0.8, 0.82), 0.2, 1.0))
    camera((0, 0, 0), 3.5, 55)

@scene('planter', 'small Etsy-style product', 'small geometric planter with a succulent')
def _():
    bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=0.6, depth=0.8, location=(0, 0, 0.4)); put(bpy.context.object, mat('white', (0.92, 0.92, 0.9), 0.4))
    green = mat('green', (0.2, 0.55, 0.25), 0.5)
    for i in range(7):
        a = 2 * math.pi * i / 7; bpy.ops.mesh.primitive_uv_sphere_add(radius=0.22, location=(0.18 * math.cos(a), 0.18 * math.sin(a), 0.92)); l = bpy.context.object; l.scale = (0.6, 0.6, 1.4); l.rotation_euler = (0.5 * math.sin(a), -0.5 * math.cos(a), 0); put(l, green)
    camera((0, 0, 0.6), 3.8, 22)

@scene('desk-lamp', 'multi-part object', 'desk lamp: round base, two arms and a cone shade')
def _():
    blue = mat('navy', (0.08, 0.15, 0.4), 0.35); steel = mat('steel2', (0.7, 0.7, 0.72), 0.25, 1.0)
    bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=0.55, depth=0.12, location=(0, 0, 0.06)); put(bpy.context.object, blue)
    bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.05, depth=1.0, location=(0.15, 0, 0.55), rotation=(0, math.radians(17), 0)); put(bpy.context.object, steel)
    bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.05, depth=0.9, location=(0.0, 0, 1.25), rotation=(0, math.radians(-60), 0)); put(bpy.context.object, steel)
    bpy.ops.mesh.primitive_cone_add(vertices=48, radius1=0.35, radius2=0.12, depth=0.45, location=(-0.45, 0, 1.35), rotation=(0, math.radians(-130), 0)); put(bpy.context.object, blue)
    camera((-0.05, 0, 0.75), 4.4, 12)

@scene('toy-car', 'multi-part object', 'toy car with body, cabin and four wheels')
def _():
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 0.45)); b = bpy.context.object; b.scale = (1.6, 0.8, 0.35); bpy.ops.object.modifier_add(type='BEVEL'); b.modifiers[-1].width = 0.08; b.modifiers[-1].segments = 4; put(b, mat('red', (0.8, 0.05, 0.05), 0.3))
    bpy.ops.mesh.primitive_cube_add(size=1, location=(-0.1, 0, 0.85)); c = bpy.context.object; c.scale = (0.8, 0.7, 0.3); bpy.ops.object.modifier_add(type='BEVEL'); c.modifiers[-1].width = 0.06; c.modifiers[-1].segments = 3; put(c, mat('window', (0.6, 0.8, 0.95), 0.1))
    tyre = mat('tyre', (0.03, 0.03, 0.03), 0.7)
    for x in (-0.5, 0.5):
        for y in (-0.42, 0.42): bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=0.22, depth=0.16, location=(x, y, 0.22), rotation=(math.pi / 2, 0, 0)); put(bpy.context.object, tyre)
    camera((0, 0, 0.5), 4.3, 20, -40)

json.dump({'note': 'Synthetic scenes rendered with Blender for the NEXORA AI benchmark. Not photos, not customer pictures.', 'images': S}, open(os.path.join(OUT, 'index.json'), 'w'), indent=1)
print('made', len(S))
