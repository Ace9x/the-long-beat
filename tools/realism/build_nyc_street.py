# Headless Blender build of 1985 NYC street modules for the realism test.
#   blender --background --python tools/realism/build_nyc_street.py
import math
import os

import bpy
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SRC = os.environ.get('REALISM_SRC', '/tmp/realism-src')
TEX = os.path.join(ROOT, 'public', 'realism', 'tex')
OUT = os.path.join(ROOT, 'public', 'realism', 'models')
os.makedirs(OUT, exist_ok=True)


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


def principled(name, color, rough=0.6, metal=0.0, emit=None, emit_str=0.0, alpha=1.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (*color, 1)
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    if 'Alpha' in bsdf.inputs:
        bsdf.inputs['Alpha'].default_value = alpha
    if emit is not None:
        key = 'Emission Color' if 'Emission Color' in bsdf.inputs else 'Emission'
        bsdf.inputs[key].default_value = (*emit, 1)
        if 'Emission Strength' in bsdf.inputs:
            bsdf.inputs['Emission Strength'].default_value = emit_str
    if alpha < 0.999:
        mat.blend_method = 'BLEND'
    return mat


def image_mat(name, diff, nor=None, rough=None, ao=None, scale=1.0, rough_val=0.75, metal=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    bsdf.inputs['Roughness'].default_value = rough_val
    bsdf.inputs['Metallic'].default_value = metal
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = bpy.data.images.load(diff)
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
    if ao and os.path.exists(ao) and 'Ambient Occlusion' not in name:
        pass
    return mat


def texset(prefix):
    return (
        os.path.join(TEX, f'{prefix}_d.webp'),
        os.path.join(TEX, f'{prefix}_n.webp'),
        os.path.join(TEX, f'{prefix}_r.webp'),
        os.path.join(TEX, f'{prefix}_ao.webp'),
    )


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


def bevel(obj, width=0.02, segments=2):
    select_only([obj])
    mod = obj.modifiers.new('bev', 'BEVEL')
    mod.width = width
    mod.segments = segments
    mod.limit_method = 'ANGLE'
    bpy.ops.object.modifier_apply(modifier=mod.name)


def boolean_cut(wall, cutter):
    select_only([wall])
    mod = wall.modifiers.new('cut', 'BOOLEAN')
    mod.operation = 'DIFFERENCE'
    try:
        mod.solver = 'EXACT'
    except Exception:
        pass
    mod.object = cutter
    bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.data.objects.remove(cutter, do_unlink=True)


def paint_room(obj, room, lit, warm):
    mesh = obj.data
    attr = mesh.color_attributes.get('Color')
    if attr is None:
        attr = mesh.color_attributes.new(name='Color', type='FLOAT_COLOR', domain='CORNER')
    col = (room / 15.0, float(lit), float(warm), 1.0)
    for i in range(len(attr.data)):
        attr.data[i].color = col


def add_window_card(name, loc, w, h, mat, room, lit, warm, face='street'):
    bpy.ops.mesh.primitive_plane_add(size=1, location=loc)
    o = bpy.context.active_object
    o.name = name
    if face == 'street':
        o.rotation_euler = (math.radians(90), 0, 0)
        o.scale = (w, h, 1)
    else:
        o.rotation_euler = (math.radians(90), 0, math.radians(90))
        o.scale = (w, h, 1)
    bpy.ops.object.transform_apply(rotation=True, scale=True)
    uv = o.data.uv_layers.active.data
    # plane loops: keep 0-1
    coords = [(0, 0), (1, 0), (1, 1), (0, 1)]
    for i, loop in enumerate(uv):
        loop.uv = coords[i % 4]
    o.data.materials.append(mat)
    paint_room(o, room, lit, warm)
    return o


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
        filepath=path,
        export_format='GLB',
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials='EXPORT',
        export_vertex_color='ACTIVE',
        export_image_format='AUTO',
        export_yup=True,
    )
    print('exported', path, os.path.getsize(path))


def facade_mats(kind):
    if kind == 'brownstone':
        wall = image_mat('wall', *texset('brownstone'), scale=0.55, rough_val=0.82)
        base = image_mat('base', *texset('stone'), scale=0.7, rough_val=0.78)
    elif kind == 'tenement':
        wall = image_mat('wall', *texset('brick'), scale=0.45, rough_val=0.86)
        base = image_mat('base', *texset('stone'), scale=0.7, rough_val=0.8)
    elif kind == 'bodega':
        wall = image_mat('wall', *texset('brick_paint'), scale=0.5, rough_val=0.8)
        base = image_mat('base', *texset('limestone'), scale=0.65, rough_val=0.76)
    else:
        wall = image_mat('wall', *texset('brick_yellow'), scale=0.48, rough_val=0.84)
        base = image_mat('base', *texset('limestone'), scale=0.6, rough_val=0.74)
    trim = image_mat('trim', *texset('stone'), scale=0.8, rough_val=0.7)
    frame = principled('frame', (0.12, 0.1, 0.08), 0.48, 0.05)
    interior = principled('interior', (1, 1, 1), 0.85, 0.0, emit=(1, 0.82, 0.62), emit_str=2.4)
    # atlas on interior
    nt = interior.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = bpy.data.images.load(os.path.join(TEX, 'window_interiors.webp'))
    nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    key = 'Emission Color' if 'Emission Color' in bsdf.inputs else 'Emission'
    nt.links.new(tex.outputs['Color'], bsdf.inputs[key])
    metal = image_mat('metal', *texset('metal'), scale=1.4, rough_val=0.42, metal=0.82)
    shutter = image_mat('shutter', *texset('shutter'), scale=1.1, rough_val=0.55, metal=0.55)
    roof = principled('roof', (0.08, 0.075, 0.07), 0.95, 0.0)
    door = principled('door', (0.16, 0.09, 0.05), 0.55, 0.04)
    sign = principled('sign', (0.4, 0.08, 0.05), 0.45, 0.0, emit=(1.0, 0.55, 0.22), emit_str=3.2)
    if os.path.exists(os.path.join(TEX, 'bodega_sign.png')):
        nt = sign.node_tree
        bsdf = nt.nodes.get('Principled BSDF')
        stex = nt.nodes.new('ShaderNodeTexImage')
        stex.image = bpy.data.images.load(os.path.join(TEX, 'bodega_sign.png'))
        nt.links.new(stex.outputs['Color'], bsdf.inputs['Base Color'])
        key = 'Emission Color' if 'Emission Color' in bsdf.inputs else 'Emission'
        nt.links.new(stex.outputs['Color'], bsdf.inputs[key])
    awning = principled('awning', (0.55, 0.12, 0.1), 0.78, 0.0)
    if os.path.exists(os.path.join(TEX, 'awning.webp')):
        nt = awning.node_tree
        bsdf = nt.nodes.get('Principled BSDF')
        atex = nt.nodes.new('ShaderNodeTexImage')
        atex.image = bpy.data.images.load(os.path.join(TEX, 'awning.webp'))
        nt.links.new(atex.outputs['Color'], bsdf.inputs['Base Color'])
    iron = principled('iron', (0.04, 0.04, 0.045), 0.4, 0.75)
    return {
        'wall': wall, 'base': base, 'trim': trim, 'frame': frame, 'interior': interior,
        'metal': metal, 'shutter': shutter, 'roof': roof, 'door': door, 'sign': sign,
        'awning': awning, 'iron': iron,
    }


def cut_opening(wall, x, y, z, w, h, depth=0.7):
    cutter = add_cube('cut', (x, y, z), (w, depth, h), None)
    boolean_cut(wall, cutter)


def add_window(mats, x, y_face, z, w, h, room, lit, warm, ac=False):
    # reveal, frame, interior card set back into the wall
    add_cube('reveal', (x, y_face + 0.12, z), (w + 0.08, 0.22, h + 0.08), mats['trim'])
    add_window_card('win', (x, y_face + 0.2, z), w * 0.92, h * 0.92, mats['interior'], room, lit, warm)
    fw, fd = 0.07, 0.06
    add_cube('ft', (x, y_face - 0.02, z + h / 2), (w + 0.12, fd, fw), mats['frame'])
    add_cube('fb', (x, y_face - 0.02, z - h / 2), (w + 0.12, fd, fw), mats['frame'])
    add_cube('fl', (x - w / 2, y_face - 0.02, z), (fw, fd, h), mats['frame'])
    add_cube('fr', (x + w / 2, y_face - 0.02, z), (fw, fd, h), mats['frame'])
    add_cube('mull', (x, y_face - 0.03, z), (0.035, 0.04, h * 0.96), mats['frame'])
    add_cube('sash', (x, y_face - 0.03, z), (w * 0.96, 0.04, 0.035), mats['frame'])
    sill = add_cube('sill', (x, y_face - 0.1, z - h / 2 - 0.05), (w + 0.28, 0.22, 0.08), mats['trim'])
    lint = add_cube('lint', (x, y_face - 0.08, z + h / 2 + 0.1), (w + 0.32, 0.18, 0.14), mats['trim'])
    uv_box(sill, 1.2)
    uv_box(lint, 1.2)
    if ac:
        add_cube('ac', (x, y_face - 0.28, z - h * 0.28), (0.72, 0.42, 0.4), mats['metal'])
        add_cube('acgrill', (x, y_face - 0.5, z - h * 0.28), (0.62, 0.04, 0.3), mats['iron'])


def add_fire_escape(mats, width, depth, floors, store_h, floor_h):
    fe = mats['iron']
    y = -depth / 2 - 0.72
    for f in range(floors):
        z = store_h + f * floor_h + 0.12
        add_cube(f'plat{f}', (0, y, z), (3.6, 1.15, 0.05), fe)
        # rail posts
        for i in range(7):
            x = -1.7 + i * 0.56
            add_cube(f'post{f}_{i}', (x, y - 0.55, z + 0.48), (0.035, 0.035, 0.9), fe)
        add_cube(f'rail{f}', (0, y - 0.55, z + 0.9), (3.5, 0.035, 0.035), fe)
        add_cube(f'railL{f}', (-1.75, y, z + 0.48), (0.035, 1.1, 0.9), fe)
        add_cube(f'railR{f}', (1.75, y, z + 0.48), (0.035, 1.1, 0.9), fe)
        if f < floors - 1:
            stair = add_cube(f'stair{f}', (1.15 if f % 2 == 0 else -1.15, y, z + floor_h * 0.48), (0.62, 1.0, 0.04), fe)
            stair.rotation_euler.x = math.radians(34 if f % 2 == 0 else -34)


def add_stoop(mats, depth, door_x=0.0):
    y0 = -depth / 2
    for i in range(6):
        step = add_cube(f'step{i}', (door_x, y0 - 0.18 - i * 0.28, 0.08 + i * 0.16), (1.7, 0.3, 0.16), mats['base'])
        uv_box(step, 1.0)
    add_cube('stooprailL', (door_x - 0.82, y0 - 0.9, 0.85), (0.04, 1.6, 0.04), mats['iron'])
    add_cube('stooprailR', (door_x + 0.82, y0 - 0.9, 0.85), (0.04, 1.6, 0.04), mats['iron'])
    for i in range(5):
        add_cube(f'balL{i}', (door_x - 0.82, y0 - 0.25 - i * 0.28, 0.55), (0.03, 0.03, 0.7), mats['iron'])
        add_cube(f'balR{i}', (door_x + 0.82, y0 - 0.25 - i * 0.28, 0.55), (0.03, 0.03, 0.7), mats['iron'])
    add_cube('parlor', (door_x, y0 - 0.04, 1.85), (1.15, 0.1, 2.3), mats['door'])
    add_cube('basement', (door_x + 1.7, y0 - 0.03, 0.7), (0.9, 0.08, 1.3), mats['door'])


def add_storefront(mats, width, depth, shutter=False, awning=False, sign=True):
    y = -depth / 2
    add_cube('bulk', (0, y - 0.04, 0.28), (width - 0.2, 0.12, 0.56), mats['base'])
    shop_w = width * 0.34
    for i, sx in enumerate((-width * 0.26, width * 0.26)):
        cut_opening_placeholder = None
        add_cube('shopframe', (sx, y - 0.03, 1.7), (shop_w + 0.12, 0.08, 2.5), mats['frame'])
        add_window_card('shop', (sx, y + 0.08, 1.7), shop_w, 2.3, mats['interior'], 3 + i, 1, 1)
        if shutter:
            add_cube('shut', (sx, y - 0.08, 2.35), (shop_w + 0.05, 0.05, 1.1), mats['shutter'])
    add_cube('shopdoor', (0, y - 0.03, 1.2), (1.05, 0.08, 2.3), mats['door'])
    add_cube('transom', (0, y - 0.02, 2.55), (1.05, 0.05, 0.4), mats['frame'])
    band = add_cube('signband', (0, y - 0.12, 3.55), (width * 0.92, 0.16, 0.7), mats['sign'] if sign else mats['trim'])
    if sign:
        uv_box(band, 1.0)
    if awning:
        aw = add_cube('awning', (0, y - 0.85, 3.05), (width * 0.88, 1.4, 0.06), mats['awning'])
        aw.rotation_euler.x = math.radians(-12)
        add_cube('awninglip', (0, y - 1.5, 2.82), (width * 0.88, 0.06, 0.28), mats['awning'])


def build_facade(name, kind, width, depth, floors, fire=False, stoop=False, store=True, shutter=False, awning=False, lod=False):
    reset()
    mats = facade_mats(kind)
    store_h = 4.15
    floor_h = 3.05
    height = store_h + floors * floor_h
    wall_t = 0.42
    # outer shell
    body = add_cube('body', (0, 0, height / 2), (width, depth, height), mats['wall'])
    uv_box(body, 2.2)
    # street wall thickness already in the box; cut window holes on the street face
    cols = 2 if width < 8 else (3 if width < 12.5 else 4)
    win_w, win_h = (1.15, 1.95) if kind != 'brownstone' else (1.05, 2.15)
    openings = []
    for f in range(floors):
        z = store_h + f * floor_h + 1.5
        for c in range(cols):
            x = -width / 2 + (c + 0.5) * (width / cols)
            openings.append((x, z, win_w, win_h, f, c))
    if not lod:
        for x, z, w, h, f, c in openings:
            cut_opening(body, x, -depth / 2, z, w, h, 0.85)
    uv_box(body, 2.2)
    bevel(body, 0.025, 2)

    # base course
    base = add_cube('basecourse', (0, -depth / 2 - 0.04, 0.55), (width + 0.08, 0.16, 1.1), mats['base'])
    uv_box(base, 1.6)

    room_i = 0
    for x, z, w, h, f, c in openings:
        lit = 0 if ((f * 3 + c * 5 + int(width * 10)) % 3) == 0 else 1
        warm = 0 if ((f + c) % 4) == 0 else 1
        room = (f * 4 + c * 3 + int(width)) % 16
        if not lit:
            room = 4 if (c % 2 == 0) else 6
        add_window(mats, x, -depth / 2, z, w, h, room, lit, warm, ac=(not lod and (f + c) % 3 == 0))
        room_i += 1

    # cornice
    corn = add_cube('cornice', (0, -depth / 2 - 0.16, height - 0.12), (width + 0.4, 0.42, 0.28), mats['trim'])
    lip = add_cube('cornlip', (0, -depth / 2 - 0.28, height + 0.1), (width + 0.55, 0.22, 0.16), mats['trim'])
    uv_box(corn, 1.4)
    uv_box(lip, 1.4)
    if kind == 'prewar':
        for i in range(int(width / 0.45)):
            x = -width / 2 + 0.25 + i * 0.45
            add_cube(f'dent{i}', (x, -depth / 2 - 0.22, height - 0.32), (0.16, 0.16, 0.16), mats['trim'])
        belt = add_cube('belt', (0, -depth / 2 - 0.06, store_h + 0.05), (width + 0.1, 0.14, 0.18), mats['trim'])
        uv_box(belt, 1.2)

    if store:
        add_storefront(mats, width, depth, shutter=shutter, awning=awning, sign=True)
    if stoop:
        add_stoop(mats, depth, door_x=-width * 0.18)
    if fire and not lod:
        add_fire_escape(mats, width, depth, floors, store_h, floor_h)

    roof = add_cube('roof', (0, 0, height + 0.04), (width - 0.15, depth - 0.15, 0.08), mats['roof'])
    add_cyl('vent', (width * 0.22, 1.2, height + 0.7), 0.16, 1.15, mats['metal'], 10)
    add_cube('bulkhead', (-width * 0.2, 0.8, height + 0.7), (1.6, 1.4, 1.3), mats['wall'])

    # side walls stay solid so the street never shows a blank beige box from the cameras:
    # the cameras look along the street, so the street face is what must read.
    join_by_material()
    export_glb(name)


def build_scaffold():
    reset()
    metal = principled('metal', (0.35, 0.36, 0.34), 0.45, 0.7)
    plank = principled('plank', (0.42, 0.3, 0.16), 0.8, 0.0)
    net = principled('net', (0.12, 0.28, 0.14), 0.9, 0.0, alpha=0.35)
    for x in (-3.2, 0, 3.2):
        for y in (0, 1.3):
            add_cyl(f'pole{x}{y}', (x, y, 6.2), 0.05, 12.4, metal, 8)
    for z in (2.2, 4.6, 7.0, 9.4, 11.6):
        add_cube(f'deck{z}', (0, 0.65, z), (7.0, 1.4, 0.06), plank)
        add_cube(f'rail{z}', (0, 1.3, z + 0.5), (7.0, 0.04, 0.04), metal)
    add_cube('mesh', (0, 1.38, 6.2), (7.1, 0.02, 12.0), net)
    join_by_material()
    export_glb('scaffolding.glb')


def build_traffic_light():
    reset()
    dark = principled('signalbody', (0.08, 0.1, 0.08), 0.45, 0.4)
    pole = principled('pole', (0.12, 0.14, 0.12), 0.4, 0.7)
    red = principled('lensr', (0.4, 0.02, 0.02), 0.25, 0.0, emit=(1, 0.08, 0.04), emit_str=6)
    yel = principled('lensy', (0.4, 0.28, 0.02), 0.25, 0.0, emit=(1, 0.7, 0.1), emit_str=1.2)
    grn = principled('lensg', (0.02, 0.25, 0.06), 0.25, 0.0, emit=(0.1, 1, 0.2), emit_str=0.4)
    add_cyl('pole', (0, 0, 2.6), 0.08, 5.2, pole, 10)
    add_cube('arm', (1.4, 0, 5.05), (2.8, 0.08, 0.08), pole)
    add_cube('head', (2.6, 0, 4.35), (0.38, 0.32, 1.15), dark)
    add_cyl('r', (2.6, -0.18, 4.7), 0.12, 0.06, red, 12, rot=(math.radians(90), 0, 0))
    add_cyl('y', (2.6, -0.18, 4.35), 0.12, 0.06, yel, 12, rot=(math.radians(90), 0, 0))
    add_cyl('g', (2.6, -0.18, 4.0), 0.12, 0.06, grn, 12, rot=(math.radians(90), 0, 0))
    add_cube('walk', (0.18, 0, 3.3), (0.28, 0.22, 0.55), dark)
    join_by_material()
    export_glb('traffic_light.glb')


def build_payphone():
    reset()
    steel = principled('steel', (0.55, 0.58, 0.6), 0.35, 0.75)
    blue = principled('blue', (0.12, 0.28, 0.62), 0.45, 0.15)
    dark = principled('dark', (0.08, 0.08, 0.09), 0.5, 0.2)
    sign = principled('sign', (0.15, 0.35, 0.7), 0.4, 0.0, emit=(0.4, 0.7, 1.0), emit_str=2.0)
    if os.path.exists(os.path.join(TEX, 'phone_sign.png')):
        nt = sign.node_tree
        bsdf = nt.nodes.get('Principled BSDF')
        tex = nt.nodes.new('ShaderNodeTexImage')
        tex.image = bpy.data.images.load(os.path.join(TEX, 'phone_sign.png'))
        nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
        key = 'Emission Color' if 'Emission Color' in bsdf.inputs else 'Emission'
        nt.links.new(tex.outputs['Color'], bsdf.inputs[key])
    add_cube('base', (0, 0, 0.04), (0.7, 0.55, 0.08), dark)
    add_cube('post', (0, 0, 0.7), (0.12, 0.1, 1.3), steel)
    add_cube('hood', (0, 0, 1.85), (0.85, 0.55, 0.9), blue)
    add_cube('phone', (0, -0.12, 1.55), (0.32, 0.16, 0.5), steel)
    add_cube('header', (0, -0.28, 2.28), (0.82, 0.04, 0.18), sign)
    join_by_material()
    export_glb('payphone_1985.glb')


def build_newsboxes():
    reset()
    cols = [
        ('redbox', (0.62, 0.1, 0.08)),
        ('bluebox', (0.1, 0.22, 0.55)),
        ('yelbox', (0.72, 0.58, 0.1)),
    ]
    glass = principled('glass', (0.7, 0.72, 0.68), 0.15, 0.0)
    dark = principled('dark', (0.08, 0.08, 0.08), 0.5, 0.3)
    paper = principled('paper', (0.85, 0.82, 0.72), 0.8, 0.0)
    if os.path.exists(os.path.join(TEX, 'news_head.png')):
        nt = paper.node_tree
        bsdf = nt.nodes.get('Principled BSDF')
        tex = nt.nodes.new('ShaderNodeTexImage')
        tex.image = bpy.data.images.load(os.path.join(TEX, 'news_head.png'))
        nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    for i, (nm, col) in enumerate(cols):
        mat = principled(nm, col, 0.42, 0.25)
        x = (i - 1) * 0.52
        add_cube(f'body{i}', (x, 0, 0.7), (0.46, 0.4, 0.7), mat)
        bevel(bpy.context.active_object, 0.015, 2)
        add_cube(f'win{i}', (x, -0.21, 0.78), (0.34, 0.02, 0.28), glass)
        add_cube(f'paper{i}', (x, -0.2, 0.78), (0.3, 0.01, 0.24), paper)
        add_cube(f'coin{i}', (x + 0.14, -0.21, 0.98), (0.08, 0.03, 0.06), dark)
        for lx in (-0.16, 0.16):
            add_cube(f'leg{i}{lx}', (x + lx, 0, 0.18), (0.04, 0.04, 0.36), dark)
    join_by_material()
    export_glb('newspaper_boxes.glb')


def build_steam_vent():
    reset()
    iron = image_mat('iron', *texset('metal'), scale=1.5, rough_val=0.5, metal=0.8)
    add_cyl('ring', (0, 0, 0.03), 0.42, 0.06, iron, 16)
    add_cyl('grate', (0, 0, 0.05), 0.34, 0.03, iron, 12)
    join_by_material()
    export_glb('steam_vent.glb')


def build_cab():
    reset()
    paint = principled('paint', (0.86, 0.68, 0.08), 0.32, 0.05)
    trim = principled('trim', (0.08, 0.08, 0.08), 0.4, 0.3)
    glass = principled('glass', (0.05, 0.07, 0.08), 0.08, 0.0, alpha=0.45)
    chrome = principled('chrome', (0.7, 0.7, 0.72), 0.18, 0.95)
    rubber = principled('rubber', (0.03, 0.03, 0.03), 0.85, 0.0)
    light = principled('headlight', (0.9, 0.88, 0.75), 0.2, 0.0, emit=(1, 0.92, 0.7), emit_str=2.5)
    tail = principled('taillight', (0.4, 0.02, 0.02), 0.3, 0.0, emit=(1, 0.05, 0.02), emit_str=1.8)
    sign = principled('sign', (0.9, 0.8, 0.35), 0.35, 0.0, emit=(1, 0.85, 0.3), emit_str=3.0)
    if os.path.exists(os.path.join(TEX, 'taxi_sign.png')):
        nt = sign.node_tree
        bsdf = nt.nodes.get('Principled BSDF')
        tex = nt.nodes.new('ShaderNodeTexImage')
        tex.image = bpy.data.images.load(os.path.join(TEX, 'taxi_sign.png'))
        nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
        key = 'Emission Color' if 'Emission Color' in bsdf.inputs else 'Emission'
        nt.links.new(tex.outputs['Color'], bsdf.inputs[key])
    # boxy 80s Caprice-like cab, length along Y, nose toward -Y so glTF +Z after yup? 
    # We'll orient in three.js. Build length along Y, nose -Y.
    body = add_cube('body', (0, 0, 0.62), (1.95, 5.15, 0.7), paint)
    bevel(body, 0.04, 2)
    cabin = add_cube('cabin', (0, -0.15, 1.18), (1.82, 2.5, 0.62), paint)
    bevel(cabin, 0.03, 2)
    add_cube('hood', (0, -1.7, 0.95), (1.85, 1.5, 0.12), paint)
    add_cube('glass', (0, -0.15, 1.22), (1.7, 2.35, 0.5), glass)
    add_cube('bumperF', (0, -2.62, 0.42), (1.95, 0.16, 0.22), chrome)
    add_cube('bumperR', (0, 2.62, 0.42), (1.95, 0.16, 0.22), chrome)
    add_cube('hlL', (-0.62, -2.58, 0.7), (0.38, 0.06, 0.18), light)
    add_cube('hlR', (0.62, -2.58, 0.7), (0.38, 0.06, 0.18), light)
    add_cube('tlL', (-0.7, 2.58, 0.7), (0.32, 0.06, 0.16), tail)
    add_cube('tlR', (0.7, 2.58, 0.7), (0.32, 0.06, 0.16), tail)
    add_cube('sign', (0, -0.1, 1.58), (0.7, 0.22, 0.18), sign)
    add_cube('checker', (0, 0, 0.78), (1.98, 2.4, 0.08), trim)
    for x, y in ((-0.85, -1.55), (0.85, -1.55), (-0.85, 1.55), (0.85, 1.55)):
        add_cyl('wheel', (x, y, 0.34), 0.34, 0.22, rubber, 14, rot=(0, math.radians(90), 0))
        add_cyl('hub', (x, y, 0.34), 0.16, 0.24, chrome, 10, rot=(0, math.radians(90), 0))
    join_by_material()
    export_glb('cab_1985.glb')


def convert_prop(src, dest, scale=1.0):
    if not os.path.exists(src):
        print('missing', src)
        return
    reset()
    bpy.ops.import_scene.gltf(filepath=src)
    apply_all()
    if scale != 1.0:
        for o in bpy.context.scene.objects:
            if o.parent is None:
                o.scale *= scale
        apply_all()
    # sit on ground
    mins = Vector((1e9, 1e9, 1e9))
    for o in meshes():
        for c in o.bound_box:
            w = o.matrix_world @ Vector(c)
            mins.z = min(mins.z, w.z)
    for o in bpy.context.scene.objects:
        if o.parent is None:
            o.location.z -= mins.z
    apply_all()
    join_by_material()
    export_glb(dest)


def main():
    build_facade('brownstone.glb', 'brownstone', 6.6, 11.0, 3, fire=False, stoop=True, store=False, lod=False)
    build_facade('brownstone_lod1.glb', 'brownstone', 6.6, 11.0, 3, fire=False, stoop=True, store=False, lod=True)
    build_facade('tenement.glb', 'tenement', 11.4, 10.2, 4, fire=True, stoop=False, store=True, shutter=True, lod=False)
    build_facade('tenement_lod1.glb', 'tenement', 11.4, 10.2, 4, fire=True, stoop=False, store=True, shutter=True, lod=True)
    build_facade('bodega.glb', 'bodega', 9.6, 10.0, 3, fire=False, stoop=False, store=True, shutter=True, awning=True, lod=False)
    build_facade('bodega_lod1.glb', 'bodega', 9.6, 10.0, 3, fire=False, stoop=False, store=True, shutter=True, awning=True, lod=True)
    build_facade('prewar.glb', 'prewar', 13.8, 11.5, 5, fire=False, stoop=False, store=True, shutter=False, lod=False)
    build_facade('prewar_lod1.glb', 'prewar', 13.8, 11.5, 5, fire=False, stoop=False, store=True, shutter=False, lod=True)
    build_scaffold()
    build_traffic_light()
    build_payphone()
    build_newsboxes()
    build_steam_vent()
    build_cab()
    convert_prop(os.path.join(SRC, 'models/fire_hydrant/fire_hydrant_1k.gltf'), 'hydrant_ph.glb')
    convert_prop(os.path.join(SRC, 'models/trashbag/trashbag_1k.gltf'), 'trashbag_ph.glb')
    convert_prop(os.path.join(SRC, 'models/water_manhole_cover/water_manhole_cover_1k.gltf'), 'manhole_ph.glb')
    convert_prop(os.path.join(SRC, 'models/exterior_aircon_unit/exterior_aircon_unit_1k.gltf'), 'ac_ph.glb', scale=1.0)
    convert_prop(os.path.join(SRC, 'models/metal_trash_can/metal_trash_can_1k.gltf'), 'trashcan_ph.glb')


if __name__ == '__main__':
    main()
