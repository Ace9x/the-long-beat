# Headless Blender pipeline for the isolated realism street test.
# Converts CC0 Poly Haven / Grab3D sources into compact glTFs, and builds
# 1985 New York tenement modules plus a period cobra-head street lamp.
#
#   blender --background --python tools/realism/build_assets.py
import math
import os
import sys

import bpy
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SRC = os.environ.get('REALISM_SRC', '/tmp/realism-src')
OUT = os.path.join(ROOT, 'public', 'realism')
os.makedirs(os.path.join(OUT, 'models'), exist_ok=True)
os.makedirs(os.path.join(OUT, 'tex'), exist_ok=True)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.unit_settings.system = 'METRIC'


def select_only(objs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    if objs:
        bpy.context.view_layer.objects.active = objs[0]


def mesh_objects():
    return [o for o in bpy.context.scene.objects if o.type == 'MESH']


def apply_all():
    for o in list(bpy.context.scene.objects):
        if o.type != 'MESH':
            continue
        select_only([o])
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)


def world_bounds():
    bpy.context.view_layer.update()
    mins = Vector((1e9, 1e9, 1e9))
    maxs = Vector((-1e9, -1e9, -1e9))
    for o in mesh_objects():
        for c in o.bound_box:
            w = o.matrix_world @ Vector(c)
            mins.x, mins.y, mins.z = min(mins.x, w.x), min(mins.y, w.y), min(mins.z, w.z)
            maxs.x, maxs.y, maxs.z = max(maxs.x, w.x), max(maxs.y, w.y), max(maxs.z, w.z)
    return mins, maxs


def sit_on_ground():
    mins, _ = world_bounds()
    for o in bpy.context.scene.objects:
        if o.parent is None:
            o.location.z -= mins.z
    apply_all()


def decimate(ratio):
    if ratio >= 0.999:
        return
    for o in mesh_objects():
        select_only([o])
        mod = o.modifiers.new('dec', 'DECIMATE')
        mod.ratio = ratio
        bpy.ops.object.modifier_apply(modifier=mod.name)


def export_glb(path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format='GLB',
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials='EXPORT',
        export_image_format='AUTO',
        export_yup=True,
    )
    print('exported', path, os.path.getsize(path))


def convert_prop(src, dest, decimate_ratio=1.0, scale=1.0, rot_z=0.0):
    reset()
    bpy.ops.import_scene.gltf(filepath=src)
    apply_all()
    if scale != 1.0:
        for o in bpy.context.scene.objects:
            if o.parent is None:
                o.scale *= scale
        apply_all()
    if rot_z:
        for o in bpy.context.scene.objects:
            if o.parent is None:
                o.rotation_euler.z += rot_z
        apply_all()
    sit_on_ground()
    decimate(decimate_ratio)
    export_glb(dest)


def principled(name, color, rough=0.6, metal=0.0, emit=None, emit_str=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (*color, 1)
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    if emit is not None:
        key = 'Emission Color' if 'Emission Color' in bsdf.inputs else 'Emission'
        bsdf.inputs[key].default_value = (*emit, 1)
        if 'Emission Strength' in bsdf.inputs:
            bsdf.inputs['Emission Strength'].default_value = emit_str
    return mat


def image_mat(name, diff, nor=None, rough=None, ao=None, scale=1.0, rough_val=0.7, metal=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    bsdf.inputs['Roughness'].default_value = rough_val
    bsdf.inputs['Metallic'].default_value = metal
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = bpy.data.images.load(diff)
    tex.interpolation = 'Smart'
    mapping = nt.nodes.new('ShaderNodeMapping')
    mapping.inputs['Scale'].default_value = (scale, scale, scale)
    coord = nt.nodes.new('ShaderNodeTexCoord')
    nt.links.new(coord.outputs['UV'], mapping.inputs['Vector'])
    nt.links.new(mapping.outputs['Vector'], tex.inputs['Vector'])
    nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    if nor and os.path.exists(nor):
        ntex = nt.nodes.new('ShaderNodeTexImage')
        ntex.image = bpy.data.images.load(nor)
        ntex.image.colorspace_settings.name = 'Non-Color'
        nt.links.new(mapping.outputs['Vector'], ntex.inputs['Vector'])
        nmap = nt.nodes.new('ShaderNodeNormalMap')
        nt.links.new(ntex.outputs['Color'], nmap.inputs['Color'])
        nt.links.new(nmap.outputs['Normal'], bsdf.inputs['Normal'])
    if rough and os.path.exists(rough):
        rtex = nt.nodes.new('ShaderNodeTexImage')
        rtex.image = bpy.data.images.load(rough)
        rtex.image.colorspace_settings.name = 'Non-Color'
        nt.links.new(mapping.outputs['Vector'], rtex.inputs['Vector'])
        nt.links.new(rtex.outputs['Color'], bsdf.inputs['Roughness'])
    return mat


def add_cube(name, loc, scale, mat):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    o = bpy.context.active_object
    o.name = name
    o.scale = scale
    bpy.ops.object.transform_apply(scale=True)
    o.data.materials.append(mat)
    return o


def add_cyl(name, loc, radius, depth, mat, verts=16):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc)
    o = bpy.context.active_object
    o.name = name
    o.data.materials.append(mat)
    return o


def uv_box(obj, meters=1.0):
    select_only([obj])
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.cube_project(cube_size=meters, correct_aspect=True)
    bpy.ops.object.mode_set(mode='OBJECT')


def build_tenement(name, width, floors, brick_diff, brick_n, brick_r, painted=False, fire=False):
    reset()
    brick = image_mat('brick', brick_diff, brick_n, brick_r, scale=1.0, rough_val=0.82)
    stone = image_mat(
        'stone',
        os.path.join(SRC, 'tex/concrete_wall_008/concrete_wall_008_diff_1k.jpg'),
        os.path.join(SRC, 'tex/concrete_wall_008/concrete_wall_008_nor_gl_1k.jpg'),
        os.path.join(SRC, 'tex/concrete_wall_008/concrete_wall_008_rough_1k.jpg'),
        scale=0.6, rough_val=0.7,
    )
    trim = principled('trim', (0.18, 0.12, 0.08), 0.55, 0.05)
    frame = principled('frame', (0.12, 0.11, 0.1) if not painted else (0.55, 0.5, 0.42), 0.45, 0.1)
    glass = principled('glass', (0.04, 0.06, 0.08), 0.08, 0.0)
    glass.blend_method = 'BLEND'
    bsdf = glass.node_tree.nodes.get('Principled BSDF')
    if 'Transmission Weight' in bsdf.inputs:
        bsdf.inputs['Transmission Weight'].default_value = 0.85
    elif 'Transmission' in bsdf.inputs:
        bsdf.inputs['Transmission'].default_value = 0.85
    interior = principled('interior', (0.35, 0.22, 0.1), 0.9, 0.0, emit=(1.0, 0.72, 0.38), emit_str=4.0)
    dark_in = principled('darkin', (0.03, 0.03, 0.035), 0.9, 0.0)
    store_glass = principled('storeglass', (0.05, 0.07, 0.08), 0.06, 0.05)
    sign = principled('sign', (0.15, 0.04, 0.03), 0.5, 0.0, emit=(1.0, 0.25, 0.12), emit_str=2.5)
    metal = principled('metal', (0.08, 0.08, 0.09), 0.4, 0.8)

    store_h = 4.2
    floor_h = 3.15
    depth = 10.0
    height = store_h + floors * floor_h
    # main mass
    body = add_cube('body', (0, 0, height / 2), (width, depth, height), brick)
    uv_box(body, 1.0)

    # cornice
    corn = add_cube('cornice', (0, -depth / 2 - 0.12, height - 0.18), (width + 0.3, 0.35, 0.36), stone)
    uv_box(corn, 1.2)
    lip = add_cube('lip', (0, -depth / 2 - 0.22, height + 0.08), (width + 0.45, 0.18, 0.16), stone)

    cols = max(3, int(width / 2.6))
    win_w, win_h = 1.05, 1.85
    for f in range(floors):
        z = store_h + f * floor_h + 1.55
        for c in range(cols):
            x = -width / 2 + (c + 0.5) * (width / cols)
            # recess
            recess = add_cube(f'recess_{f}_{c}', (x, -depth / 2 + 0.08, z), (win_w + 0.16, 0.18, win_h + 0.16), trim)
            # glass
            g = add_cube(f'glass_{f}_{c}', (x, -depth / 2 - 0.01, z), (win_w, 0.03, win_h), glass)
            # interior card, some lit
            lit = ((f * 3 + c * 5 + int(width)) % 4) != 0
            inn = add_cube(f'in_{f}_{c}', (x, -depth / 2 + 0.22, z), (win_w * 0.92, 0.02, win_h * 0.92), interior if lit else dark_in)
            # frame
            add_cube(f'ft_{f}_{c}', (x, -depth / 2 - 0.03, z + win_h / 2), (win_w + 0.1, 0.06, 0.07), frame)
            add_cube(f'fb_{f}_{c}', (x, -depth / 2 - 0.03, z - win_h / 2), (win_w + 0.1, 0.06, 0.07), frame)
            add_cube(f'fl_{f}_{c}', (x - win_w / 2, -depth / 2 - 0.03, z), (0.07, 0.06, win_h), frame)
            add_cube(f'fr_{f}_{c}', (x + win_w / 2, -depth / 2 - 0.03, z), (0.07, 0.06, win_h), frame)
            add_cube(f'mull_{f}_{c}', (x, -depth / 2 - 0.035, z), (0.04, 0.04, win_h), frame)
            add_cube(f'sash_{f}_{c}', (x, -depth / 2 - 0.035, z), (win_w, 0.04, 0.04), frame)
            # sill / lintel
            sill = add_cube(f'sill_{f}_{c}', (x, -depth / 2 - 0.1, z - win_h / 2 - 0.06), (win_w + 0.28, 0.22, 0.08), stone)
            lint = add_cube(f'lint_{f}_{c}', (x, -depth / 2 - 0.08, z + win_h / 2 + 0.1), (win_w + 0.32, 0.18, 0.14), stone)
            uv_box(sill, 1.0)
            uv_box(lint, 1.0)
            # occasional AC
            if (f + c) % 3 == 0:
                add_cube(f'ac_{f}_{c}', (x, -depth / 2 - 0.22, z - 0.45), (0.7, 0.38, 0.38), metal)

    # storefront band
    band = add_cube('storeband', (0, -depth / 2 - 0.06, store_h - 0.15), (width + 0.05, 0.18, 0.3), trim)
    signboard = add_cube('sign', (0, -depth / 2 - 0.16, store_h - 0.55), (width * 0.72, 0.08, 0.55), sign)
    # shop windows
    shop_w = width * 0.32
    for sx in (-width * 0.24, width * 0.24):
        add_cube('shopg', (sx, -depth / 2 - 0.02, 1.7), (shop_w, 0.04, 2.4), store_glass)
        add_cube('shopin', (sx, -depth / 2 + 0.35, 1.7), (shop_w * 0.95, 0.02, 2.3), interior)
        add_cube('shopframe', (sx, -depth / 2 - 0.05, 1.7), (shop_w + 0.12, 0.06, 2.55), frame)
    # door
    add_cube('door', (0, -depth / 2 - 0.02, 1.25), (1.1, 0.06, 2.4), frame)
    add_cube('doorglass', (0, -depth / 2 - 0.06, 1.45), (0.85, 0.03, 1.7), store_glass)
    # stoop
    add_cube('stoop', (0, -depth / 2 - 0.55, 0.12), (1.6, 0.9, 0.24), stone)
    # bulkhead
    add_cube('bulk', (0, -depth / 2 - 0.04, 0.28), (width, 0.12, 0.56), stone)

    # roof clutter
    add_cube('roof', (0, 0, height + 0.04), (width - 0.2, depth - 0.2, 0.08), principled('roof', (0.12, 0.11, 0.1), 0.95))
    add_cyl('vent', (width * 0.25, 1.5, height + 0.7), 0.18, 1.2, metal, 10)

    if fire:
        # simple but dimensional fire escape: platforms + rails + stair
        fe = principled('fe', (0.05, 0.05, 0.055), 0.45, 0.75)
        for f in range(floors):
            z = store_h + f * floor_h + 0.15
            add_cube(f'plat_{f}', (0, -depth / 2 - 0.7, z), (3.4, 1.2, 0.06), fe)
            add_cube(f'railf_{f}', (0, -depth / 2 - 1.25, z + 0.5), (3.4, 0.04, 0.9), fe)
            add_cube(f'raill_{f}', (-1.7, -depth / 2 - 0.7, z + 0.5), (0.04, 1.2, 0.9), fe)
            add_cube(f'railr_{f}', (1.7, -depth / 2 - 0.7, z + 0.5), (0.04, 1.2, 0.9), fe)
            if f < floors - 1:
                stair = add_cube(f'stair_{f}', (1.1 if f % 2 == 0 else -1.1, -depth / 2 - 0.7, z + floor_h / 2), (0.7, 1.05, 0.05), fe)
                stair.rotation_euler.x = math.radians(32 if f % 2 == 0 else -32)

    # origin at street face, sitting on z=0; shift so facade faces -Y in Blender / +Z after yup? 
    # Keep facade facing -Y in Blender; glTF yup export makes +Y up, -Y becomes +Z? 
    # Blender -Y -> glTF +Z with yup. We'll rotate in three.js as needed.
    export_glb(os.path.join(OUT, 'models', name + '.glb'))


def build_cobra_lamp():
    reset()
    metal_diff = os.path.join(SRC, 'models/street_lamp_01/textures/street_lamp_01_diff_1k.jpg')
    metal_n = os.path.join(SRC, 'models/street_lamp_01/textures/street_lamp_01_nor_gl_1k.jpg')
    metal = image_mat('lampmetal', metal_diff, metal_n, None, scale=2.0, rough_val=0.42, metal=0.85)
    dark = principled('lampdark', (0.07, 0.08, 0.07), 0.4, 0.8)
    lens = principled('lamplens', (1.0, 0.72, 0.38), 0.2, 0.0, emit=(1.0, 0.7, 0.35), emit_str=12.0)

    base = add_cyl('base', (0, 0, 0.18), 0.22, 0.36, dark, 16)
    collar = add_cyl('collar', (0, 0, 0.42), 0.16, 0.14, metal, 16)
    pole = add_cyl('pole', (0, 0, 3.7), 0.075, 6.5, metal, 12)
    # davit arm: series of short cylinders along a quarter circle
    for i in range(8):
        a = i / 7 * math.pi / 2
        x = math.sin(a) * 1.7
        z = 7.05 + math.cos(a) * 0.85
        seg = add_cyl(f'arm{i}', (x, 0, z), 0.05, 0.38, metal, 10)
        seg.rotation_euler.y = a
    head = add_cube('head', (2.15, 0, 7.55), (0.95, 0.38, 0.16), dark)
    add_cube('lens', (2.15, 0, 7.45), (0.78, 0.28, 0.04), lens)
    sit_on_ground()
    export_glb(os.path.join(OUT, 'models', 'cobra_lamp.glb'))


def main():
    brick = os.path.join(SRC, 'tex/red_brick_03')
    painted = os.path.join(SRC, 'tex/painted_worn_brick')
    build_tenement(
        'tenement_a', 12.0, 4,
        os.path.join(brick, 'red_brick_03_diff_1k.jpg'),
        os.path.join(brick, 'red_brick_03_nor_gl_1k.jpg'),
        os.path.join(brick, 'red_brick_03_rough_1k.jpg'),
        fire=True,
    )
    build_tenement(
        'tenement_b', 10.5, 5,
        os.path.join(painted, 'painted_worn_brick_diff_1k.jpg'),
        os.path.join(painted, 'painted_worn_brick_nor_gl_1k.jpg'),
        os.path.join(painted, 'painted_worn_brick_rough_1k.jpg'),
        painted=True, fire=True,
    )
    build_tenement(
        'tenement_c', 14.0, 4,
        os.path.join(brick, 'red_brick_03_diff_1k.jpg'),
        os.path.join(brick, 'red_brick_03_nor_gl_1k.jpg'),
        os.path.join(brick, 'red_brick_03_rough_1k.jpg'),
        fire=False,
    )
    build_cobra_lamp()

    props = [
        (os.path.join(SRC, 'models/fire_hydrant/fire_hydrant_1k.gltf'), 'hydrant.glb', 0.28),
        (os.path.join(SRC, 'models/metal_trash_can/metal_trash_can_1k.gltf'), 'trash_can.glb', 0.7),
        (os.path.join(SRC, 'models/modular_fire_escape/modular_fire_escape_1k.gltf'), 'fire_escape.glb', 1.0),
        (os.path.join(SRC, 'models/trashbag/trashbag_1k.gltf'), 'trashbag.glb', 1.0),
        (os.path.join(SRC, 'models/utility_box_01/utility_box_01_1k.gltf'), 'utility_box.glb', 1.0),
        (os.path.join(SRC, 'models/water_manhole_cover/water_manhole_cover_1k.gltf'), 'manhole.glb', 1.0),
        (os.path.join(SRC, 'models/exterior_aircon_unit/exterior_aircon_unit_1k.gltf'), 'aircon.glb', 0.7),
        (os.path.join(SRC, 'models/wooden_crate_01/wooden_crate_01_1k.gltf'), 'crate.glb', 1.0),
        (os.path.join(SRC, 'grab3d/mailbox.glb'), 'mailbox.glb', 1.0),
        (os.path.join(SRC, 'grab3d/parking-meter.glb'), 'parking_meter.glb', 1.0),
        (os.path.join(SRC, 'grab3d/dumpster.glb'), 'dumpster.glb', 1.0),
        (os.path.join(SRC, 'grab3d/park-bench.glb'), 'bench.glb', 1.0),
        (os.path.join(SRC, 'grab3d/newspaper-stand.glb'), 'newsstand.glb', 1.0),
        (os.path.join(SRC, 'grab3d/phone-booth.glb'), 'phone_booth.glb', 1.0),
        (os.path.join(SRC, 'grab3d/wall-ac-unit.glb'), 'wall_ac.glb', 1.0),
        (os.path.join(SRC, 'grab3d/trash-bag-pile.glb'), 'bag_pile.glb', 1.0),
        (os.path.join(SRC, 'grab3d/storm-drain.glb'), 'storm_drain.glb', 1.0),
        (os.path.join(SRC, 'grab3d/bollard.glb'), 'bollard.glb', 1.0),
        (os.path.join(SRC, 'grab3d/fire-hydrant.glb'), 'hydrant_us.glb', 1.0),
    ]
    for src, dest, ratio in props:
        if not os.path.exists(src):
            print('missing', src)
            continue
        convert_prop(src, os.path.join(OUT, 'models', dest), decimate_ratio=ratio)


if __name__ == '__main__':
    main()
