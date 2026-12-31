# Dress the CC0 city taxi as a 1985 cab and patrol sedan, and rebuild the
# RTS bus, coin meter, payphone, and wire basket with painted PBR surfaces.
#   blender --background --python tools/nyc1985/finish_assets.py
import math
import os
import bpy
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
TEX = os.path.join(ROOT, 'public', 'realism', 'tex')
OUT = os.path.join(ROOT, 'public', 'models', 'nyc1985')
TAXI = os.path.join(ROOT, 'assets-src', 'nyc1985', 'city_taxi_geom.glb')
os.makedirs(OUT, exist_ok=True)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.unit_settings.system = 'METRIC'


def principled(name, color, rough=0.45, metal=0.0, emit=None, emit_str=0.0, alpha=1.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (*color, 1.0)
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    if alpha < 1.0:
        bsdf.inputs['Alpha'].default_value = alpha
        mat.blend_method = 'BLEND'
    if emit is not None:
        key = 'Emission Color' if 'Emission Color' in bsdf.inputs else 'Emission'
        bsdf.inputs[key].default_value = (*emit, 1.0)
        if 'Emission Strength' in bsdf.inputs:
            bsdf.inputs['Emission Strength'].default_value = emit_str
    return mat


def set_color(mat, color, rough=None, metal=None):
    if not mat or not mat.use_nodes:
        return
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
    if not bsdf:
        return
    bsdf.inputs['Base Color'].default_value = (*color, 1.0)
    if rough is not None:
        bsdf.inputs['Roughness'].default_value = rough
    if metal is not None:
        bsdf.inputs['Metallic'].default_value = metal


def image_pixels(name, w, h, fn):
    img = bpy.data.images.new(name, w, h)
    px = [0.0] * (w * h * 4)
    for y in range(h):
        for x in range(w):
            r, g, b = fn(x, y, w, h)
            i = (y * w + x) * 4
            px[i:i + 4] = (r, g, b, 1.0)
    img.pixels = px
    img.pack()
    return img


def checker_image():
    def fn(x, y, w, h):
        on = ((x // 16) + (y // 16)) % 2 == 0
        c = 0.93 if on else 0.04
        return (c, c, c * 0.97)
    return image_pixels('checker', 256, 64, fn)


def text_image(name, text, fg, bg, w=512, h=128):
    # Block letters, enough to read TAXI / POLICE / route marks at close range.
    glyphs = {
        'A': ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
        'B': ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
        'C': ['01111', '10000', '10000', '10000', '10000', '10000', '01111'],
        'E': ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
        'I': ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
        'L': ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
        'O': ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
        'P': ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
        'T': ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
        'X': ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
        '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
        '2': ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
        ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
    }
    scale = 8
    gap = 2
    tw = sum((len(glyphs.get(ch, glyphs[' '])[0]) + gap) * scale for ch in text)
    ox = max(4, (w - tw) // 2)
    oy = max(4, (h - 7 * scale) // 2)

    def fn(x, y, ww, hh):
        yy = hh - 1 - y
        cx = ox
        for ch in text:
            g = glyphs.get(ch, glyphs[' '])
            gw = len(g[0]) * scale
            if cx <= x < cx + gw and oy <= yy < oy + 7 * scale:
                gx = (x - cx) // scale
                gy = (yy - oy) // scale
                if g[gy][gx] == '1':
                    return fg
            cx += gw + gap * scale
        return bg
    return image_pixels(name, w, h, fn)


def tex_mat(name, image, rough=0.4, metal=0.0, emit=False):
    mat = principled(name, (1, 1, 1), rough, metal, emit=(1, 1, 1) if emit else None, emit_str=0.6 if emit else 0)
    nt = mat.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = image
    nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    if emit:
        key = 'Emission Color' if 'Emission Color' in bsdf.inputs else 'Emission'
        nt.links.new(tex.outputs['Color'], bsdf.inputs[key])
    return mat


def shade(obj):
    for p in obj.data.polygons:
        p.use_smooth = True
    return obj


def uv(obj, size=0.6):
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.cube_project(cube_size=size, correct_aspect=True)
    bpy.ops.object.mode_set(mode='OBJECT')
    obj.select_set(False)


def plane(name, loc, size, mat, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_plane_add(size=1, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    o.scale = (size[0], size[1], 1)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    o.data.materials.append(mat)
    return o


def cube(name, loc, size, mat, bevel=0.01):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    o = bpy.context.active_object
    o.name = name
    o.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel:
        bev = o.modifiers.new('bev', 'BEVEL')
        bev.width = min(bevel, min(size) * 0.4)
        bev.segments = 2
        bpy.ops.object.modifier_apply(modifier=bev.name)
    o.data.materials.append(mat)
    uv(o)
    return shade(o)


def cyl(name, loc, radius, depth, mat, verts=28, rot=None):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc)
    o = bpy.context.active_object
    o.name = name
    if rot:
        o.rotation_euler = rot
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    o.data.materials.append(mat)
    uv(o, 0.4)
    return shade(o)


def sphere(name, loc, radius, mat, scale=None):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=12, radius=radius, location=loc)
    o = bpy.context.active_object
    o.name = name
    if scale:
        o.scale = scale
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o.data.materials.append(mat)
    return shade(o)


def export_glb(name):
    path = os.path.join(OUT, name)
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', export_apply=True,
        export_texcoords=True, export_normals=True, export_materials='EXPORT',
        export_yup=True,
    )
    print('exported', name, os.path.getsize(path))


def import_taxi():
    bpy.ops.import_scene.gltf(filepath=TAXI)


def paint_named(prefixes, color, rough=0.28, metal=0.12):
    for mat in bpy.data.materials:
        if any(mat.name.startswith(p) for p in prefixes):
            set_color(mat, color, rough, metal)


def add_side_band(mat, x, z=0.78, length=2.4):
    for side in (x, -x):
        band = cube('checker_band', (side, 0.05, z), (0.012, length, 0.13), mat, bevel=0.001)
        # cube_project UVs; the checker image tiles across the strip.
        band.data.materials.clear()
        band.data.materials.append(mat)


def dress_cab():
    reset()
    import_taxi()
    paint_named(('paint',), (0.86, 0.62, 0.07), 0.26, 0.08)
    checker = tex_mat('checker', checker_image(), 0.42, 0.02)
    add_side_band(checker, 0.86, 0.74, 2.55)
    sign = tex_mat('taxi_sign', text_image('taxi_txt', 'TAXI', (0.12, 0.08, 0.02), (0.95, 0.78, 0.18)), 0.35, 0.0, emit=True)
    # Roof lantern already exists; put a readable TAXI plate on its front and back.
    plane('taxi_front', (0, -0.175, 1.58), (0.40, 0.10), sign, rot=(math.radians(90), 0, 0))
    plane('taxi_back', (0, 0.175, 1.58), (0.40, 0.10), sign, rot=(math.radians(90), 0, math.radians(180)))
    export_glb('cab_1985.glb')


def dress_police():
    reset()
    import_taxi()
    paint_named(('paint',), (0.90, 0.91, 0.88), 0.28, 0.06)
    # Dark blue doors read as the mid-80s patrol two-tone.
    for obj in bpy.context.scene.objects:
        if obj.type == 'MESH' and obj.name.startswith('door_'):
            for slot in obj.material_slots:
                if slot.material and slot.material.name.startswith('paint'):
                    blue = slot.material.copy()
                    blue.name = 'police_blue'
                    set_color(blue, (0.07, 0.16, 0.40), 0.30, 0.06)
                    slot.material = blue
    # Hide the taxi lantern and fit a patrol light bar.
    for obj in list(bpy.context.scene.objects):
        if 'roof_sign' in obj.name or obj.name.startswith('taxi_'):
            obj.hide_render = True
            obj.hide_set(True)
            bpy.data.objects.remove(obj, do_unlink=True)
    black = principled('bar_base', (0.03, 0.03, 0.035), 0.4, 0.2)
    red = principled('lamp_red', (0.55, 0.04, 0.03), 0.18, 0.0, emit=(1.0, 0.05, 0.03), emit_str=1.6)
    blue = principled('lamp_blue', (0.04, 0.10, 0.55), 0.18, 0.0, emit=(0.08, 0.22, 1.0), emit_str=1.6)
    cube('bar_base', (0, 0.02, 1.40), (0.92, 0.28, 0.05), black, 0.008)
    cube('lamp_r', (-0.24, 0.02, 1.48), (0.34, 0.22, 0.12), red, 0.01)
    cube('lamp_b', (0.24, 0.02, 1.48), (0.34, 0.22, 0.12), blue, 0.01)
    mark = tex_mat('police_mark', text_image('police_txt', 'POLICE', (0.92, 0.93, 0.90), (0.07, 0.16, 0.40)), 0.4, 0.0)
    plane('door_mark_l', (0.895, 0.12, 0.80), (0.62, 0.14), mark, rot=(math.radians(90), 0, math.radians(90)))
    plane('door_mark_r', (-0.895, 0.12, 0.80), (0.62, 0.14), mark, rot=(math.radians(90), 0, math.radians(-90)))
    export_glb('police_1985.glb')


def wheel(name, loc, radius, width, rubber, rim, hub, dual=False):
    xs = [loc[0]]
    if dual:
        shift = width * 0.62
        xs = [loc[0] - shift if loc[0] < 0 else loc[0] + shift,
              loc[0] + shift if loc[0] < 0 else loc[0] - shift]
        # Keep both tires outside the body.
        if loc[0] >= 0:
            xs = [loc[0], loc[0] + width * 0.95]
        else:
            xs = [loc[0], loc[0] - width * 0.95]
    for i, x in enumerate(xs):
        cyl(f'{name}_tire{i}', (x, loc[1], loc[2]), radius, width, rubber, 36, rot=(0, math.radians(90), 0))
        cyl(f'{name}_rim{i}', (x, loc[1], loc[2]), radius * 0.62, width * 0.55, rim, 24, rot=(0, math.radians(90), 0))
        cyl(f'{name}_hub{i}', (x, loc[1], loc[2]), radius * 0.18, width * 0.7, hub, 16, rot=(0, math.radians(90), 0))


def build_bus():
    reset()
    white = principled('bus_white', (0.86, 0.87, 0.84), 0.36, 0.06)
    blue = principled('bus_blue', (0.10, 0.28, 0.56), 0.34, 0.05)
    black = principled('bus_black', (0.03, 0.03, 0.035), 0.55, 0.08)
    chrome = principled('bus_chrome', (0.70, 0.71, 0.73), 0.18, 0.9)
    rubber = principled('bus_rubber', (0.03, 0.03, 0.032), 0.84, 0.0)
    glass = principled('bus_glass', (0.07, 0.10, 0.12), 0.04, 0.0, alpha=0.45)
    lamp = principled('bus_lamp', (0.9, 0.86, 0.72), 0.12, 0.0, emit=(1, 0.92, 0.7), emit_str=0.4)
    tail = principled('bus_tail', (0.45, 0.04, 0.03), 0.2, 0.0, emit=(0.7, 0.04, 0.02), emit_str=0.35)
    sign = tex_mat('bus_sign', text_image('route_txt', 'B12', (0.95, 0.78, 0.2), (0.04, 0.04, 0.04)), 0.35, 0.0, emit=True)
    seat = principled('bus_seat', (0.16, 0.22, 0.30), 0.7, 0.0)

    # RTS-style 40 ft bus. Nose toward -Y. Hard body, separate glass, real wheels.
    body = cube('body', (0, 0.15, 1.72), (2.52, 11.3, 2.35), white, bevel=0.08)
    nose = cube('nose', (0, -5.55, 1.55), (2.46, 0.85, 1.95), white, bevel=0.12)
    nose.rotation_euler = (math.radians(-8), 0, 0)
    bpy.context.view_layer.objects.active = nose
    nose.select_set(True)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    nose.select_set(False)
    cube('roof', (0, 0.2, 2.95), (2.40, 10.8, 0.16), white, bevel=0.04)
    cube('stripe_l', (1.27, 0.1, 1.62), (0.02, 11.0, 0.26), blue, 0.002)
    cube('stripe_r', (-1.27, 0.1, 1.62), (0.02, 11.0, 0.26), blue, 0.002)
    cube('skirt_l', (1.26, 0.1, 0.78), (0.03, 10.8, 0.32), black, 0.002)
    cube('skirt_r', (-1.26, 0.1, 0.78), (0.03, 10.8, 0.32), black, 0.002)
    cube('windshield', (0, -5.92, 2.05), (2.10, 0.04, 1.05), glass, 0.004)
    cube('dest', (0, -5.95, 2.72), (1.45, 0.05, 0.26), sign, 0.006)
    cube('rear_glass', (0, 5.78, 2.15), (2.00, 0.04, 0.72), glass, 0.004)
    for i, y in enumerate((-3.7, -2.05, -0.4, 1.25, 2.9, 4.45)):
        cube(f'win_l{i}', (1.265, y, 2.18), (0.03, 1.35, 0.92), glass, 0.003)
        cube(f'win_r{i}', (-1.265, y, 2.18), (0.03, 1.35, 0.92), glass, 0.003)
    cube('door_f', (1.24, -4.85, 1.45), (0.04, 0.95, 1.85), glass, 0.004)
    cube('door_r', (1.24, 3.55, 1.45), (0.04, 0.90, 1.85), glass, 0.004)
    cube('bumper_f', (0, -6.05, 0.58), (2.40, 0.16, 0.22), chrome, 0.02)
    cube('bumper_r', (0, 5.95, 0.58), (2.40, 0.16, 0.22), chrome, 0.02)
    for sx in (-0.85, 0.85):
        cube('head', (sx, -6.02, 1.05), (0.32, 0.05, 0.18), lamp, 0.008)
        cube('tail', (sx, 5.92, 1.20), (0.22, 0.05, 0.32), tail, 0.008)
    cube('mirror_l', (1.48, -5.45, 2.15), (0.16, 0.06, 0.38), black, 0.008)
    cube('mirror_r', (-1.48, -5.45, 2.15), (0.16, 0.06, 0.38), black, 0.008)
    cube('ac', (0, 0.6, 3.12), (1.35, 2.4, 0.22), white, 0.03)
    for i, y in enumerate((-2.8, -1.2, 0.4, 2.0, 3.5)):
        cube(f'seat_l{i}', (0.72, y, 1.05), (0.62, 0.48, 0.10), seat, 0.012)
        cube(f'seat_r{i}', (-0.72, y, 1.05), (0.62, 0.48, 0.10), seat, 0.012)
    wheel('wf_l', (1.18, -3.85, 0.50), 0.50, 0.28, rubber, chrome, black)
    wheel('wf_r', (-1.18, -3.85, 0.50), 0.50, 0.28, rubber, chrome, black)
    wheel('wr_l', (1.10, 3.35, 0.50), 0.50, 0.26, rubber, chrome, black, dual=True)
    wheel('wr_r', (-1.10, 3.35, 0.50), 0.50, 0.26, rubber, chrome, black, dual=True)
    # Drop the whole bus so tires sit on z=0.
    export_glb('rts_bus.glb')


def dial_image():
    def fn(x, y, w, h):
        dx = (x - w / 2) / (w / 2)
        dy = (y - h / 2) / (h / 2)
        r = math.hypot(dx, dy)
        ang = math.atan2(dy, dx)
        if r > 0.98:
            return (0.10, 0.10, 0.09)
        if r > 0.84:
            return (0.62, 0.58, 0.46)
        if 0.70 < r < 0.82 and abs(math.sin(ang * 10)) < 0.10:
            return (0.12, 0.10, 0.08)
        if -0.2 < ang < 1.2 and 0.16 < r < 0.68:
            return (0.70, 0.12, 0.08)
        return (0.90, 0.87, 0.76)
    return image_pixels('dial', 256, 256, fn)


def build_meter():
    reset()
    iron = principled('meter_iron', (0.16, 0.18, 0.16), 0.40, 0.55)
    head = principled('meter_head', (0.22, 0.32, 0.24), 0.36, 0.18)
    rust = principled('meter_rust', (0.28, 0.16, 0.10), 0.7, 0.25)
    dark = principled('meter_dark', (0.04, 0.04, 0.04), 0.45, 0.15)
    glass = principled('meter_glass', (0.55, 0.64, 0.60), 0.05, 0.0, alpha=0.32)
    flag = principled('meter_flag', (0.70, 0.08, 0.06), 0.4, 0.04)
    dial = tex_mat('meter_dial', dial_image(), 0.3, 0.0)
    # Mechanical coin meter, 1.38 m. Dome and dial. No keypad or display.
    cyl('foot', (0, 0, 0.025), 0.10, 0.05, rust, 24)
    cyl('pole', (0, 0, 0.62), 0.030, 1.14, iron, 20)
    cyl('collar', (0, 0, 1.18), 0.046, 0.045, iron, 20)
    cyl('housing', (0, 0, 1.28), 0.105, 0.18, head, 32)
    sphere('dome', (0, 0, 1.385), 0.100, glass, scale=(1.0, 1.0, 0.55))
    cyl('bezel', (0, -0.100, 1.28), 0.058, 0.014, iron, 28, rot=(math.radians(90), 0, 0))
    cyl('dial', (0, -0.108, 1.28), 0.048, 0.008, dial, 32, rot=(math.radians(90), 0, 0))
    cube('slot', (0.0, -0.108, 1.175), (0.046, 0.012, 0.010), dark, 0.002)
    cyl('crank', (0.055, -0.12, 1.175), 0.010, 0.028, iron, 12, rot=(math.radians(90), 0, 0))
    cube('flag', (0.085, 0.0, 1.22), (0.03, 0.01, 0.045), flag, 0.002)
    export_glb('coin_meter.glb')


def build_payphone():
    reset()
    steel = principled('phone_steel', (0.62, 0.64, 0.66), 0.28, 0.82)
    blue = principled('phone_blue', (0.07, 0.20, 0.46), 0.38, 0.08)
    dark = principled('phone_dark', (0.04, 0.04, 0.045), 0.5, 0.12)
    chrome = principled('phone_chrome', (0.75, 0.76, 0.78), 0.16, 0.95)
    hand = principled('phone_hand', (0.03, 0.03, 0.035), 0.42, 0.04)
    sign = principled('phone_sign', (0.10, 0.28, 0.62), 0.32, 0.0, emit=(0.2, 0.4, 0.85), emit_str=0.5)
    sign_path = os.path.join(TEX, 'phone_sign.png')
    if os.path.exists(sign_path):
        sign = bpy.data.materials.new('phone_sign_tex')
        sign.use_nodes = True
        bsdf = sign.node_tree.nodes.get('Principled BSDF')
        bsdf.inputs['Roughness'].default_value = 0.35
        tex = sign.node_tree.nodes.new('ShaderNodeTexImage')
        tex.image = bpy.data.images.load(sign_path)
        sign.node_tree.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    # Open Bell pedestal, hood at 2.15 m, face toward -Y.
    cube('base', (0, 0.02, 0.03), (0.58, 0.46, 0.06), dark, 0.008)
    cyl('post', (0, 0.05, 0.62), 0.045, 1.12, steel, 20)
    cube('back', (0, 0.20, 1.52), (0.70, 0.035, 0.92), blue, 0.006)
    cube('wing_l', (-0.36, 0.01, 1.50), (0.03, 0.40, 0.84), steel, 0.005)
    cube('wing_r', (0.36, 0.01, 1.50), (0.03, 0.40, 0.84), steel, 0.005)
    cube('hood', (0, 0.01, 2.06), (0.76, 0.48, 0.05), steel, 0.008)
    cube('lip', (0, -0.22, 1.99), (0.72, 0.03, 0.09), steel, 0.004)
    plane('header', (0, -0.245, 2.105), (0.62, 0.09), sign, rot=(math.radians(90), 0, 0))
    cube('shelf', (0, -0.02, 1.12), (0.44, 0.28, 0.025), steel, 0.004)
    cube('phone', (0.02, -0.03, 1.48), (0.26, 0.14, 0.48), chrome, 0.01)
    cube('face', (0.02, -0.105, 1.50), (0.18, 0.016, 0.28), dark, 0.003)
    for r in range(4):
        for c in range(3):
            cyl(f'key{r}{c}', (-0.03 + c * 0.048, -0.118, 1.40 + r * 0.042), 0.013, 0.01, chrome, 12, rot=(math.radians(90), 0, 0))
    cube('coin_slot', (0.02, -0.112, 1.67), (0.12, 0.016, 0.03), dark, 0.002)
    cube('coin_return', (0.02, -0.10, 1.28), (0.09, 0.025, 0.035), dark, 0.002)
    # Handset: earpiece, grip, mouthpiece, short cord.
    sphere('ear', (-0.20, -0.13, 1.66), 0.036, hand)
    sphere('mouth', (-0.20, -0.13, 1.40), 0.032, hand)
    cyl('grip', (-0.20, -0.13, 1.53), 0.015, 0.22, hand, 12)
    cube('hook', (-0.15, -0.06, 1.58), (0.035, 0.05, 0.07), chrome, 0.004)
    for i in range(12):
        t = i / 11
        sphere(f'cord{i}', (-0.13, -0.08, 1.32 - t * 0.18), 0.009, hand)
    export_glb('payphone.glb')


def build_basket():
    reset()
    green = principled('basket_green', (0.10, 0.26, 0.14), 0.46, 0.28)
    rust = principled('basket_rust', (0.30, 0.16, 0.09), 0.68, 0.22)
    dark = principled('basket_dark', (0.05, 0.05, 0.045), 0.8, 0.05)
    # Open wire litter basket, about 0.88 m. No solid can body.
    cyl('foot', (0, 0, 0.02), 0.27, 0.04, rust, 28)
    cyl('floor', (0, 0, 0.045), 0.24, 0.012, dark, 24)
    rods = 32
    radius = 0.255
    for i in range(rods):
        ang = i * math.tau / rods
        cyl(f'rod{i}', (math.cos(ang) * radius, math.sin(ang) * radius, 0.44), 0.0065, 0.78, green, 8)
    for z in (0.16, 0.34, 0.52, 0.70):
        bpy.ops.mesh.primitive_torus_add(major_radius=radius, minor_radius=0.008, major_segments=40, minor_segments=8, location=(0, 0, z))
        ring = bpy.context.active_object
        ring.data.materials.append(green)
        shade(ring)
    cyl('rim', (0, 0, 0.86), 0.285, 0.03, green, 32)
    export_glb('wire_basket.glb')


def ground_existing(name):
    reset()
    path = os.path.join(OUT, name)
    bpy.ops.import_scene.gltf(filepath=path)
    meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    minz = min((o.matrix_world @ Vector(c)).z for o in meshes for c in o.bound_box)
    for o in bpy.context.scene.objects:
        if o.parent is None:
            o.location.z -= minz
    export_glb(name)


def main():
    dress_cab()
    dress_police()
    build_bus()
    build_meter()
    build_payphone()
    build_basket()
    ground_existing('hydrant.glb')
    ground_existing('news_box.glb')
    # Remove the rejected blob exports if they are still around.
    for stale in ('checker_cab.glb', 'police_sedan.glb'):
        p = os.path.join(OUT, stale)
        if os.path.exists(p):
            os.remove(p)
    print('done')


if __name__ == '__main__':
    main()
