# 1985 East New York street kit: period vehicles, 20/25 ft modules, and replacement props.
# Facade pivot is the street face. Fire-escape stairs stay inside 0.85 m of that face.
#   blender --background --python tools/realism/build_world_spec.py
import math
import os
import bpy

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
TEX = os.path.join(ROOT, 'public', 'realism', 'tex')
OUT = os.path.join(ROOT, 'public', 'realism', 'models')
os.makedirs(OUT, exist_ok=True)

FT20 = 6.096
FT25 = 7.620


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.unit_settings.system = 'METRIC'


def select_only(objs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    if objs:
        bpy.context.view_layer.objects.active = objs[0]


def meshes():
    return [o for o in bpy.context.scene.objects if o.type == 'MESH']


def apply_all():
    for o in list(meshes()):
        select_only([o])
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)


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


def image_mat(name, prefix, scale=1.0, rough=0.8, metal=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    diff = os.path.join(TEX, f'{prefix}_d.webp')
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = bpy.data.images.load(diff)
    mapping = nt.nodes.new('ShaderNodeMapping')
    mapping.inputs['Scale'].default_value = (scale, scale, scale)
    coord = nt.nodes.new('ShaderNodeTexCoord')
    nt.links.new(coord.outputs['UV'], mapping.inputs['Vector'])
    nt.links.new(mapping.outputs['Vector'], tex.inputs['Vector'])
    nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    nor = os.path.join(TEX, f'{prefix}_n.webp')
    if os.path.exists(nor):
        ntex = nt.nodes.new('ShaderNodeTexImage')
        ntex.image = bpy.data.images.load(nor)
        ntex.image.colorspace_settings.name = 'Non-Color'
        nt.links.new(mapping.outputs['Vector'], ntex.inputs['Vector'])
        nmap = nt.nodes.new('ShaderNodeNormalMap')
        nt.links.new(ntex.outputs['Color'], nmap.inputs['Color'])
        nt.links.new(nmap.outputs['Normal'], bsdf.inputs['Normal'])
    return mat


def add_cube(name, loc, size, mat):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    o = bpy.context.active_object
    o.name = name
    o.scale = size
    bpy.ops.object.transform_apply(scale=True)
    if mat:
        o.data.materials.append(mat)
    return o


def add_cyl(name, loc, radius, depth, mat, verts=12, rot=None):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc)
    o = bpy.context.active_object
    o.name = name
    if rot:
        o.rotation_euler = rot
        bpy.ops.object.transform_apply(rotation=True)
    if mat:
        o.data.materials.append(mat)
    return o


def uv_box(obj, meters=2.0):
    select_only([obj])
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.cube_project(cube_size=meters, correct_aspect=True)
    bpy.ops.object.mode_set(mode='OBJECT')


def join_by_material():
    apply_all()
    groups = {}
    for o in meshes():
        key = o.data.materials[0].name if o.data.materials else 'misc'
        groups.setdefault(key, []).append(o)
    for key, objs in groups.items():
        if len(objs) == 1:
            objs[0].name = key
            continue
        select_only(objs)
        bpy.context.view_layer.objects.active = objs[0]
        bpy.ops.object.join()
        bpy.context.active_object.name = key


def export_glb(name):
    path = os.path.join(OUT, name)
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', export_apply=True,
        export_texcoords=True, export_normals=True, export_materials='EXPORT',
        export_yup=True,
    )
    print('exported', path, os.path.getsize(path))


def pivot_to_facade():
    # Street face is the minimum Y. Shift so that face sits on Y=0 and the mass runs +Y.
    apply_all()
    min_y = min((o.matrix_world @ v.co).y for o in meshes() for v in o.data.vertices)
    for o in bpy.context.scene.objects:
        if o.parent is None:
            o.location.y -= min_y
    apply_all()


def add_stoop(mats, steps=5):
    # 4-7 steps rising to the parlor door. Stoop projects toward the street (-Y).
    for i in range(steps):
        add_cube(f'step{i}', (0, -0.16 - i * 0.26, 0.07 + i * 0.15), (1.55, 0.28, 0.15), mats['base'])
    add_cube('railL', (-0.78, -0.7, 0.85), (0.04, 1.5, 0.04), mats['iron'])
    add_cube('railR', (0.78, -0.7, 0.85), (0.04, 1.5, 0.04), mats['iron'])
    add_cube('door', (0, 0.04, 1.15 + steps * 0.15), (1.05, 0.08, 2.15), mats['door'])


def add_shutter(mats, x, y, z, w):
    add_cube('shutter', (x, y - 0.06, z), (w, 0.05, 1.35), mats['shutter'])
    for i in range(6):
        add_cube(f'slat{i}', (x, y - 0.09, z - 0.5 + i * 0.2), (w * 0.96, 0.02, 0.04), mats['iron'])


def build_walkup(name, width, floors, kind, stoop_steps=0, shutter=False, fire=False):
    reset()
    wall_key = {'walkup': 'brick', 'bodega': 'brick_paint', 'laundry': 'brick_yellow', 'corner': 'brownstone'}[kind]
    mats = {
        'wall': image_mat('wall', wall_key, 0.45),
        'base': image_mat('base', 'stone', 0.7, 0.78),
        'trim': image_mat('trim', 'stone', 0.8, 0.7),
        'frame': principled('frame', (0.12, 0.1, 0.08), 0.48, 0.05),
        'interior': principled('interior', (0.2, 0.16, 0.1), 0.8, 0.0, emit=(1.0, 0.78, 0.5), emit_str=1.6),
        'door': principled('door', (0.16, 0.09, 0.05), 0.55, 0.04),
        'iron': principled('iron', (0.04, 0.04, 0.045), 0.4, 0.75),
        'shutter': image_mat('shutter', 'shutter', 1.1, 0.55, 0.5),
        'sign': principled('sign', (0.25, 0.08, 0.05), 0.45, 0.0, emit=(1.0, 0.55, 0.25), emit_str=2.2),
        'roof': principled('roof', (0.08, 0.075, 0.07), 0.95),
        'metal': image_mat('metal', 'metal', 1.4, 0.42, 0.8),
    }
    depth = 9.2
    store_h = 3.9
    floor_h = 3.0
    height = store_h + floors * floor_h
    # Build with street face at Y=0, mass toward +Y.
    body = add_cube('body', (0, depth / 2, height / 2), (width, depth, height), mats['wall'])
    uv_box(body, 2.0)
    add_cube('base', (0, 0.06, 0.45), (width, 0.12, 0.9), mats['base'])
    cols = 2 if width < 7 else 3
    for f in range(floors):
        z = store_h + f * floor_h + 1.45
        for c in range(cols):
            x = -width / 2 + (c + 0.5) * (width / cols)
            add_cube('reveal', (x, 0.1, z), (1.15, 0.18, 1.9), mats['trim'])
            add_cube('win', (x, 0.02, z), (0.95, 0.04, 1.7), mats['interior'])
            add_cube('frame', (x, -0.02, z), (1.08, 0.05, 1.82), mats['frame'])
            if (f + c) % 3 == 0:
                add_cube('ac', (x, -0.22, z - 0.55), (0.62, 0.32, 0.34), mats['metal'])
    add_cube('cornice', (0, -0.12, height - 0.1), (width + 0.25, 0.28, 0.22), mats['trim'])
    # storefront
    add_cube('shop', (0, 0.02, 1.7), (width * 0.72, 0.05, 2.3), mats['interior'])
    add_cube('shopframe', (0, -0.02, 1.7), (width * 0.78, 0.06, 2.45), mats['frame'])
    sign = add_cube('sign', (0, -0.08, 3.35), (width * 0.8, 0.1, 0.55), mats['sign'])
    if kind == 'laundry':
        sign.name = 'sign'
    if shutter:
        add_shutter(mats, 0, 0.0, 2.15, width * 0.7)
    if stoop_steps:
        add_stoop(mats, stoop_steps)
    if fire:
        # Tight fire escape: platforms only, no stair run past 0.85 m.
        for f in range(floors):
            z = store_h + f * floor_h + 0.15
            add_cube(f'plat{f}', (0, -0.42, z), (min(3.2, width - 0.6), 0.8, 0.05), mats['iron'])
            add_cube(f'rail{f}', (0, -0.8, z + 0.45), (min(3.2, width - 0.6), 0.04, 0.85), mats['iron'])
    if kind == 'corner':
        # Return face on +X so the module can close a corner.
        add_cube('return', (width / 2 + 0.04, depth / 2, height / 2), (0.12, depth, height), mats['wall'])
        for f in range(floors):
            z = store_h + f * floor_h + 1.45
            add_cube('rwin', (width / 2 + 0.02, 2.2, z), (0.05, 1.0, 1.6), mats['interior'])
    add_cube('roof', (0, depth / 2, height + 0.04), (width - 0.1, depth - 0.1, 0.08), mats['roof'])
    pivot_to_facade()
    join_by_material()
    export_glb(name)


def car_shell(paint, length, width, height, cabin_h, nose_drop=0.0):
    body = add_cube('body', (0, 0, 0.55), (width, length, 0.62), paint)
    cabin = add_cube('cabin', (0, -0.1, 0.55 + cabin_h * 0.45), (width * 0.92, length * 0.42, cabin_h), paint)
    add_cube('hood', (0, -length * 0.32, 0.88 - nose_drop), (width * 0.94, length * 0.28, 0.1), paint)
    return body, cabin


def wheels(rubber, chrome, length, width):
    for x, y in ((-width * 0.46, -length * 0.3), (width * 0.46, -length * 0.3), (-width * 0.46, length * 0.3), (width * 0.46, length * 0.3)):
        add_cyl('wheel', (x, y, 0.32), 0.32, 0.2, rubber, 12, rot=(0, math.radians(90), 0))
        add_cyl('hub', (x, y, 0.32), 0.14, 0.22, chrome, 8, rot=(0, math.radians(90), 0))


def build_checker():
    reset()
    paint = principled('paint', (0.86, 0.68, 0.08), 0.34, 0.04)
    trim = principled('trim', (0.05, 0.05, 0.05), 0.45, 0.2)
    glass = principled('glass', (0.04, 0.05, 0.06), 0.08, 0.0)
    chrome = principled('chrome', (0.7, 0.7, 0.72), 0.18, 0.95)
    rubber = principled('rubber', (0.03, 0.03, 0.03), 0.85)
    light = principled('headlight', (0.9, 0.88, 0.75), 0.2, 0.0, emit=(1, 0.92, 0.7), emit_str=2.0)
    sign = principled('sign', (0.92, 0.82, 0.35), 0.35, 0.0, emit=(1, 0.85, 0.3), emit_str=2.4)
    # Checker Marathon: tall, upright glass, short hood.
    add_cube('body', (0, 0, 0.62), (1.95, 5.05, 0.72), paint)
    add_cube('cabin', (0, 0.15, 1.28), (1.88, 2.7, 0.85), paint)
    add_cube('glass', (0, 0.15, 1.32), (1.74, 2.5, 0.62), glass)
    add_cube('hood', (0, -1.85, 0.98), (1.85, 1.15, 0.12), paint)
    add_cube('checker', (0, 0, 0.78), (1.98, 4.6, 0.1), trim)
    add_cube('bumperF', (0, -2.55, 0.4), (1.95, 0.14, 0.2), chrome)
    add_cube('bumperR', (0, 2.55, 0.4), (1.95, 0.14, 0.2), chrome)
    add_cube('hlL', (-0.6, -2.52, 0.72), (0.34, 0.06, 0.16), light)
    add_cube('hlR', (0.6, -2.52, 0.72), (0.34, 0.06, 0.16), light)
    add_cube('sign', (0, 0.1, 1.78), (0.62, 0.2, 0.16), sign)
    wheels(rubber, chrome, 5.05, 1.95)
    join_by_material()
    export_glb('checker_cab.glb')


def build_caprice():
    reset()
    paint = principled('paint', (0.86, 0.68, 0.08), 0.32, 0.05)
    glass = principled('glass', (0.04, 0.05, 0.06), 0.08, 0.0)
    chrome = principled('chrome', (0.7, 0.7, 0.72), 0.18, 0.95)
    rubber = principled('rubber', (0.03, 0.03, 0.03), 0.85)
    light = principled('headlight', (0.9, 0.88, 0.75), 0.2, 0.0, emit=(1, 0.92, 0.7), emit_str=2.0)
    sign = principled('sign', (0.92, 0.82, 0.35), 0.35, 0.0, emit=(1, 0.85, 0.3), emit_str=2.4)
    # 1980s Caprice: long hood, lower roof, formal rear.
    add_cube('body', (0, 0, 0.58), (1.98, 5.35, 0.64), paint)
    add_cube('cabin', (0, 0.05, 1.12), (1.86, 2.35, 0.58), paint)
    add_cube('glass', (0, 0.05, 1.16), (1.72, 2.15, 0.42), glass)
    add_cube('hood', (0, -1.85, 0.92), (1.9, 1.45, 0.1), paint)
    add_cube('bumperF', (0, -2.7, 0.38), (1.98, 0.14, 0.18), chrome)
    add_cube('bumperR', (0, 2.7, 0.38), (1.98, 0.14, 0.18), chrome)
    add_cube('hlL', (-0.62, -2.66, 0.68), (0.4, 0.06, 0.14), light)
    add_cube('hlR', (0.62, -2.66, 0.68), (0.4, 0.06, 0.14), light)
    add_cube('sign', (0, 0.0, 1.48), (0.66, 0.2, 0.15), sign)
    wheels(rubber, chrome, 5.35, 1.98)
    join_by_material()
    export_glb('caprice_cab.glb')


def build_nypd():
    reset()
    # 1985 NYPD used boxy diplomats and Gran Fury types, not Crown Victoria livery.
    paint = principled('paint', (0.12, 0.28, 0.55), 0.34, 0.05)
    white = principled('white', (0.85, 0.86, 0.84), 0.4, 0.04)
    glass = principled('glass', (0.04, 0.05, 0.06), 0.08, 0.0)
    chrome = principled('chrome', (0.7, 0.7, 0.72), 0.18, 0.95)
    rubber = principled('rubber', (0.03, 0.03, 0.03), 0.85)
    light = principled('headlight', (0.9, 0.88, 0.75), 0.2, 0.0, emit=(1, 0.92, 0.7), emit_str=1.6)
    bar = principled('lightbar', (0.4, 0.05, 0.05), 0.3, 0.1, emit=(0.8, 0.1, 0.08), emit_str=1.4)
    add_cube('body', (0, 0, 0.58), (1.96, 5.25, 0.64), paint)
    add_cube('door', (0, 0, 0.7), (1.98, 1.6, 0.28), white)
    add_cube('cabin', (0, 0.05, 1.12), (1.84, 2.3, 0.56), paint)
    add_cube('glass', (0, 0.05, 1.16), (1.7, 2.1, 0.4), glass)
    add_cube('hood', (0, -1.8, 0.92), (1.88, 1.4, 0.1), paint)
    add_cube('bumperF', (0, -2.65, 0.38), (1.96, 0.14, 0.18), chrome)
    add_cube('bar', (0, 0.0, 1.46), (0.9, 0.28, 0.12), bar)
    add_cube('hlL', (-0.6, -2.6, 0.68), (0.36, 0.06, 0.14), light)
    add_cube('hlR', (0.6, -2.6, 0.68), (0.36, 0.06, 0.14), light)
    wheels(rubber, chrome, 5.25, 1.96)
    join_by_material()
    export_glb('nypd_1985.glb')


def build_rts():
    reset()
    # GM RTS, the NYC bus of 1985: slab sides, large windows, white roof.
    blue = principled('paint', (0.12, 0.28, 0.55), 0.4, 0.05)
    white = principled('roof', (0.82, 0.82, 0.8), 0.45, 0.02)
    glass = principled('glass', (0.05, 0.07, 0.08), 0.1, 0.0)
    rubber = principled('rubber', (0.03, 0.03, 0.03), 0.85)
    chrome = principled('chrome', (0.6, 0.6, 0.62), 0.25, 0.8)
    sign = principled('sign', (0.1, 0.1, 0.1), 0.4, 0.0, emit=(1.0, 0.75, 0.25), emit_str=1.8)
    add_cube('body', (0, 0, 1.45), (2.55, 12.2, 2.5), blue)
    add_cube('roof', (0, 0, 2.78), (2.5, 12.0, 0.16), white)
    for i, y in enumerate((-4.2, -2.2, -0.2, 1.8, 3.8)):
        add_cube(f'winL{i}', (-1.28, y, 1.85), (0.04, 1.5, 0.85), glass)
        add_cube(f'winR{i}', (1.28, y, 1.85), (0.04, 1.5, 0.85), glass)
    add_cube('windshield', (0, -6.05, 1.9), (2.2, 0.06, 1.1), glass)
    add_cube('dest', (0, -6.08, 2.55), (1.6, 0.05, 0.28), sign)
    add_cube('door', (1.22, -4.6, 1.2), (0.06, 1.1, 1.8), glass)
    for x, y in ((-1.05, -4.2), (1.05, -4.2), (-1.05, 4.0), (1.05, 4.0)):
        add_cyl('wheel', (x, y, 0.48), 0.48, 0.28, rubber, 12, rot=(0, math.radians(90), 0))
    add_cube('bumper', (0, -6.15, 0.45), (2.5, 0.16, 0.28), chrome)
    join_by_material()
    export_glb('rts_bus.glb')


def build_payphone():
    reset()
    steel = principled('steel', (0.62, 0.64, 0.66), 0.32, 0.7)
    dark = principled('dark', (0.08, 0.08, 0.09), 0.5, 0.2)
    blue = principled('blue', (0.12, 0.28, 0.58), 0.42, 0.15)
    sign = principled('sign', (0.12, 0.28, 0.62), 0.4, 0.0, emit=(0.35, 0.6, 1.0), emit_str=1.6)
    handset = principled('handset', (0.05, 0.05, 0.05), 0.45, 0.1)
    # 1980s open enclosure: back panel, two side wings, hood, and a phone body with handset.
    add_cube('base', (0, 0, 0.04), (0.7, 0.55, 0.08), dark)
    add_cube('post', (0, 0.08, 0.72), (0.12, 0.1, 1.3), steel)
    add_cube('back', (0, 0.22, 1.55), (0.78, 0.04, 0.95), blue)
    add_cube('sideL', (-0.38, 0.02, 1.52), (0.04, 0.42, 0.85), steel)
    add_cube('sideR', (0.38, 0.02, 1.52), (0.04, 0.42, 0.85), steel)
    add_cube('hood', (0, 0.02, 1.98), (0.82, 0.48, 0.06), steel)
    add_cube('phone', (0, -0.02, 1.48), (0.28, 0.16, 0.5), steel)
    add_cube('dial', (0, -0.11, 1.42), (0.16, 0.02, 0.16), dark)
    add_cube('handset', (-0.16, -0.12, 1.5), (0.07, 0.08, 0.28), handset)
    add_cube('cord', (-0.1, -0.1, 1.28), (0.02, 0.02, 0.16), handset)
    add_cube('header', (0, -0.2, 2.08), (0.74, 0.03, 0.12), sign)
    join_by_material()
    export_glb('payphone_open.glb')


def build_coin_meter():
    reset()
    pole = principled('pole', (0.18, 0.18, 0.17), 0.4, 0.65)
    head = principled('head', (0.35, 0.36, 0.34), 0.38, 0.55)
    dark = principled('dark', (0.06, 0.06, 0.06), 0.5, 0.2)
    red = principled('flag', (0.55, 0.08, 0.06), 0.45, 0.1)
    # 1985 single-head coin meter, about 1.40 m tall. No screen, no solar panel.
    add_cyl('pole', (0, 0, 0.58), 0.035, 1.16, pole, 10)
    add_cube('head', (0, 0, 1.28), (0.16, 0.12, 0.28), head)
    add_cube('slot', (0, -0.065, 1.30), (0.05, 0.02, 0.03), dark)
    add_cube('dial', (0, -0.065, 1.36), (0.08, 0.015, 0.06), dark)
    add_cube('flag', (0.05, -0.04, 1.22), (0.04, 0.02, 0.05), red)
    join_by_material()
    export_glb('coin_meter.glb')


def build_stop_sign():
    reset()
    pole = principled('pole', (0.2, 0.2, 0.18), 0.4, 0.6)
    red = principled('stop', (0.55, 0.05, 0.04), 0.45, 0.05)
    add_cyl('pole', (0, 0, 1.15), 0.035, 2.3, pole, 8)
    add_cube('board', (0, 0, 2.35), (0.62, 0.04, 0.62), red)
    join_by_material()
    export_glb('stop_sign.glb')


def build_news_box():
    reset()
    red = principled('redbox', (0.62, 0.1, 0.08), 0.42, 0.25)
    glass = principled('glass', (0.7, 0.72, 0.68), 0.15, 0.0)
    dark = principled('dark', (0.08, 0.08, 0.08), 0.5, 0.3)
    add_cube('body', (0, 0, 0.68), (0.42, 0.38, 0.62), red)
    add_cube('win', (0, -0.2, 0.76), (0.3, 0.02, 0.24), glass)
    add_cube('coin', (0.12, -0.2, 0.94), (0.07, 0.03, 0.05), dark)
    for lx in (-0.14, 0.14):
        add_cube('leg', (lx, 0, 0.18), (0.035, 0.035, 0.36), dark)
    join_by_material()
    export_glb('news_box.glb')


def build_wire_basket():
    reset()
    wire = principled('wire', (0.18, 0.28, 0.2), 0.45, 0.55)
    dark = principled('dark', (0.08, 0.08, 0.07), 0.8, 0.0)
    add_cyl('liner', (0, 0, 0.4), 0.22, 0.72, dark, 10)
    for i in range(8):
        a = i / 8 * math.pi * 2
        add_cube('bar', (math.cos(a) * 0.26, math.sin(a) * 0.26, 0.42), (0.02, 0.02, 0.78), wire)
    for z in (0.12, 0.42, 0.74):
        add_cyl('hoop', (0, 0, z), 0.27, 0.025, wire, 12)
    join_by_material()
    export_glb('wire_basket.glb')


def build_street_sign():
    reset()
    pole = principled('pole', (0.25, 0.26, 0.24), 0.4, 0.7)
    blade = principled('blade', (0.08, 0.28, 0.14), 0.45, 0.1)
    add_cyl('pole', (0, 0, 1.6), 0.04, 3.2, pole, 8)
    add_cube('bladeA', (0.45, 0, 3.05), (0.9, 0.04, 0.18), blade)
    add_cube('bladeB', (0, 0.45, 2.82), (0.04, 0.9, 0.18), blade)
    join_by_material()
    export_glb('street_sign.glb')


def main():
    build_checker()
    build_caprice()
    build_nypd()
    build_rts()
    build_walkup('walkup_20.glb', FT20, 4, 'walkup', stoop_steps=6, fire=True)
    build_walkup('walkup_20_lod1.glb', FT20, 4, 'walkup', stoop_steps=0, fire=False)
    build_walkup('walkup_25.glb', FT25, 4, 'walkup', stoop_steps=5, fire=True)
    build_walkup('walkup_25_lod1.glb', FT25, 4, 'walkup', stoop_steps=0, fire=False)
    build_walkup('bodega_20.glb', FT20, 3, 'bodega', shutter=True)
    build_walkup('bodega_20_lod1.glb', FT20, 3, 'bodega', shutter=True)
    build_walkup('laundry_25.glb', FT25, 3, 'laundry', shutter=True)
    build_walkup('laundry_25_lod1.glb', FT25, 3, 'laundry', shutter=True)
    build_walkup('corner_25.glb', FT25, 4, 'corner', stoop_steps=5)
    build_walkup('corner_25_lod1.glb', FT25, 4, 'corner', stoop_steps=0)
    build_payphone()
    build_coin_meter()
    build_stop_sign()
    build_news_box()
    build_wire_basket()
    build_street_sign()
    build_walkup('corner_bodega.glb', FT25, 3, 'bodega', shutter=True)
    build_walkup('corner_grocery.glb', FT25, 3, 'laundry', shutter=True)


if __name__ == '__main__':
    main()
