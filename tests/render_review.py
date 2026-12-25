# NEXORA 3D STUDIO v17k.2: review pictures for the product benchmark (Blender's Python module, bpy).
# python tests/render_review.py <folder with colour-*.stl and colours.json> -> view-1.png .. view-3.png in that folder.
# python tests/render_review.py --six <folder> -> six-front.png, six-back, six-left, six-right, six-top, six-bottom (Gate 1 human review).
# Plain studio pictures in the model's own colours, for a person to judge shape, detail and looks. Not marketing photos.
import bpy, json, math, os, sys
from mathutils import Vector
d = sys.argv[-1]; SIX = '--six' in sys.argv
cols = json.load(open(os.path.join(d, 'colours.json')))
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
objs = []
for i, c in enumerate(cols):
    f = os.path.join(d, f'colour-{i + 1}.stl')
    bpy.ops.wm.stl_import(filepath=f)
    o = bpy.context.selected_objects[0]
    h = c['color'].lstrip('#'); rgb = [int(h[j:j + 2], 16) / 255 for j in (0, 2, 4)]
    m = bpy.data.materials.new('m%d' % i); m.use_nodes = True
    bsdf = m.node_tree.nodes['Principled BSDF']; bsdf.inputs['Base Color'].default_value = [v ** 2.2 for v in rgb] + [1]; bsdf.inputs['Roughness'].default_value = 0.45
    o.data.materials.append(m); objs.append(o)
lo = Vector((1e9, 1e9, 1e9)); hi = Vector((-1e9, -1e9, -1e9))
for o in objs:
    for v in o.data.vertices:
        p = o.matrix_world @ v.co; lo = Vector(map(min, lo, p)); hi = Vector(map(max, hi, p))
c = (lo + hi) / 2; r = (hi - lo).length / 2
bpy.ops.mesh.primitive_plane_add(size=r * 20, location=(c.x, c.y, lo.z)); fl = bpy.context.object
fm = bpy.data.materials.new('floor'); fm.use_nodes = True; fm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.82, 0.82, 0.85, 1); fl.data.materials.append(fm)
for loc, e in [((1, -1, 1.4), 900), ((-1.2, -0.4, 0.8), 350), ((0.2, 1.2, 1.0), 300)]:
    L = bpy.data.lights.new('l', 'AREA'); L.energy = e * r * r * 0.12; L.size = r * 1.5  # sizes are in mm, read as metres: power grows with distance squared
    lo_ = bpy.data.objects.new('l', L); lo_.location = c + Vector(loc) * r * 3; sc.collection.objects.link(lo_)
    lo_.rotation_euler = (c - lo_.location).to_track_quat('-Z', 'Y').to_euler()
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam; cam.data.lens = 50
sc.render.engine = 'CYCLES'; sc.cycles.samples = 48; sc.cycles.use_denoising = True
sc.render.resolution_x = sc.render.resolution_y = 800
wd = bpy.data.worlds.new('w'); wd.use_nodes = True; bg = wd.node_tree.nodes['Background']; bg.inputs[0].default_value = (0.5, 0.52, 0.56, 1); bg.inputs[1].default_value = 0.35; sc.world = wd
sc.view_settings.view_transform = 'Standard'
if SIX:
    # straight views, no perspective tricks; the floor is hidden so the bottom view shows the real underside
    cam.data.type = 'ORTHO'; cam.data.ortho_scale = r * 2.3; sc.cycles.samples = 32; sc.render.resolution_x = sc.render.resolution_y = 700
    for name, v in [('front', (0, -1, 0)), ('back', (0, 1, 0)), ('left', (-1, 0, 0)), ('right', (1, 0, 0)), ('top', (0, 0, 1)), ('bottom', (0, 0, -1))]:
        fl.hide_render = name == 'bottom'
        cam.location = c + Vector(v) * r * 4
        # side views keep the model's up (Z) pointing up in the picture; top and bottom keep its back (+Y) at the top
        cam.rotation_euler = (0, 0, 0) if name == 'top' else (math.pi, 0, 0) if name == 'bottom' else (c - cam.location).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = os.path.join(d, f'six-{name}.png'); bpy.ops.render.render(write_still=True)
else:
    views = [(1.0, -1.25, 0.75), (0.0, -1.6, 0.35), (-1.1, 0.9, 1.2)]
    for i, v in enumerate(views):
        cam.location = c + Vector(v).normalized() * r * 3.6
        cam.rotation_euler = (c - cam.location).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = os.path.join(d, f'view-{i + 1}.png'); bpy.ops.render.render(write_still=True)
print('rendered', d)
