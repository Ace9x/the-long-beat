# Detailed 1985 RTS-style transit bus.
# Rounded nose and tail, curved windshield, wheel wells, roof AC, doors,
# sloped side glass, and a B12 EAST NY destination sign.
#   blender --background --python tools/nyc1985/build_rts_bus.py
import math
import os
import bpy
import bmesh
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'public', 'models', 'nyc1985')
os.makedirs(OUT, exist_ok=True)

# 40 ft RTS proportions. Nose toward -Y in Blender, +Z in the exported GLB.
LENGTH = 12.15
HALF_W = 1.27
FRONT_Y = -LENGTH / 2
REAR_Y = LENGTH / 2


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.unit_settings.system = 'METRIC'


def principled(name, color, rough=0.4, metal=0.0, emit=None, emit_str=0.0, alpha=1.0):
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


GLYPHS = {
    'A': ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
    'B': ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
    'E': ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
    'N': ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
    'S': ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
    'T': ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
    'Y': ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
    '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
    '2': ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
    ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
}


def draw_line(px, w, h, text, oy, scale, fg):
    gap = 1
    widths = [(len(GLYPHS[ch][0]) + gap) * scale for ch in text]
    ox = max(2, (w - sum(widths)) // 2)
    for ch, gw in zip(text, widths):
        glyph = GLYPHS[ch]
        for gy, row in enumerate(glyph):
            for gx, bit in enumerate(row):
                if bit != '1':
                    continue
                for sy in range(scale):
                    for sx in range(scale):
                        x = ox + gx * scale + sx
                        y = oy + gy * scale + sy
                        if 0 <= x < w and 0 <= y < h:
                            # Blender image rows run bottom-up.
                            yy = h - 1 - y
                            i = (yy * w + x) * 4
                            px[i:i + 4] = (*fg, 1.0)
        ox += gw


def dest_image():
    w, h = 768, 128
    img = bpy.data.images.new('dest_b12', w, h)
    px = [0.02, 0.02, 0.02, 1.0] * (w * h)
    draw_line(px, w, h, 'B12 EAST NY', 28, 8, (0.98, 0.80, 0.20))
    img.pixels = px
    img.pack()
    return img


def tex_mat(name, image, rough=0.35, emit=True):
    mat = principled(name, (1, 1, 1), rough, 0.0, emit=(1, 1, 1) if emit else None, emit_str=0.85 if emit else 0)
    nt = mat.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = image
    nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    if emit:
        key = 'Emission Color' if 'Emission Color' in bsdf.inputs else 'Emission'
        nt.links.new(tex.outputs['Color'], bsdf.inputs[key])
    return mat


def link_mesh(name, verts, faces, mat):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    if mat:
        obj.data.materials.append(mat)
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(obj.data)
    bm.free()
    for poly in obj.data.polygons:
        poly.use_smooth = True
    return obj


def shade(obj):
    for poly in obj.data.polygons:
        poly.use_smooth = True
    return obj


def select(obj):
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj


def apply_mods(obj):
    select(obj)
    for mod in list(obj.modifiers):
        bpy.ops.object.modifier_apply(modifier=mod.name)


def uv_cube(obj, size=1.4):
    select(obj)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.cube_project(cube_size=size, correct_aspect=True)
    bpy.ops.object.mode_set(mode='OBJECT')


def corner_scale(y):
    # Circular plan rounding at both ends.
    front = FRONT_Y + 0.95
    rear = REAR_Y - 0.72
    if y < front:
        t = max(0.0, (front - y) / 0.95)
        return math.sqrt(max(0.04, 1.0 - t * t))
    if y > rear:
        t = max(0.0, (y - rear) / 0.72)
        return math.sqrt(max(0.08, 1.0 - t * t))
    return 1.0


def roof_drop(y):
    # Nose roof falls toward the windshield header. Tail rounds down a little.
    if y < FRONT_Y + 1.35:
        t = (FRONT_Y + 1.35 - y) / 1.35
        return 0.42 * t * t
    if y > REAR_Y - 0.85:
        t = (y - (REAR_Y - 0.85)) / 0.85
        return 0.16 * t * t
    return 0.0


def profile(hw, z_floor, z_belt, z_roof):
    # Dense ring so the roof corners and rocker read as curves, not box edges.
    pts = []
    # bottom, right side up, roof, left side down
    steps = 8
    pts.append((0.0, z_floor))
    for i in range(steps + 1):
        a = -math.pi / 2 + (i / steps) * (math.pi / 2)
        # lower right corner
        pts.append((hw - 0.16 + math.cos(a) * 0.16, z_floor + 0.16 + math.sin(a) * 0.16))
    pts.append((hw, z_belt))
    for i in range(1, steps + 1):
        a = (i / steps) * (math.pi / 2)
        pts.append((hw - 0.22 + math.cos(a) * 0.22, z_roof - 0.22 + math.sin(a) * 0.22))
    pts.append((0.0, z_roof))
    # mirror, skipping the two center points
    right = pts[1:-1]
    for x, z in reversed(right):
        pts.append((-x, z))
    return pts


def build_body(mat):
    stations = []
    count = 48
    for i in range(count):
        y = FRONT_Y + (LENGTH * i / (count - 1))
        s = corner_scale(y)
        hw = HALF_W * s
        z_roof = 3.02 - roof_drop(y)
        z_belt = 1.18
        z_floor = 0.42
        stations.append((y, hw, z_floor, z_belt, z_roof))
    verts = []
    rings = []
    for y, hw, z0, zb, zt in stations:
        ring = []
        for x, z in profile(hw, z0, zb, zt):
            ring.append(len(verts))
            verts.append((x, y, z))
        rings.append(ring)
    faces = []
    n = len(rings[0])
    for i in range(len(rings) - 1):
        for k in range(n):
            a = rings[i][k]
            b = rings[i][(k + 1) % n]
            c = rings[i + 1][(k + 1) % n]
            d = rings[i + 1][k]
            faces.append((a, d, c, b))
    faces.append(tuple(rings[0]))
    faces.append(tuple(reversed(rings[-1])))
    body = link_mesh('body', verts, faces, mat)
    uv_cube(body, 2.0)
    # Wheel wells. Front axle and a wider rear axle for the duals.
    cutters = []
    wells = [
        (1.05, -3.55, 0.52, 0.62, 0.70),
        (-1.05, -3.55, 0.52, 0.62, 0.70),
        (1.02, 3.35, 0.52, 0.64, 0.95),
        (-1.02, 3.35, 0.52, 0.64, 0.95),
    ]
    for i, (x, y, z, r, depth) in enumerate(wells):
        bpy.ops.mesh.primitive_cylinder_add(vertices=28, radius=r, depth=depth, location=(x, y, z), rotation=(0, math.radians(90), 0))
        cutter = bpy.context.active_object
        cutter.name = f'well_cut_{i}'
        cutters.append(cutter)
        mod = body.modifiers.new(f'well{i}', 'BOOLEAN')
        mod.operation = 'DIFFERENCE'
        mod.object = cutter
        mod.solver = 'FLOAT'
    apply_mods(body)
    for cutter in cutters:
        bpy.data.objects.remove(cutter, do_unlink=True)
    # Windshield aperture in the rounded nose.
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, FRONT_Y + 0.22, 2.12))
    aperture = bpy.context.active_object
    aperture.name = 'windshield_cut'
    aperture.scale = (2.02, 0.85, 1.12)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    mod = body.modifiers.new('windshield', 'BOOLEAN')
    mod.operation = 'DIFFERENCE'
    mod.object = aperture
    mod.solver = 'FLOAT'
    apply_mods(body)
    bpy.data.objects.remove(aperture, do_unlink=True)
    sub = body.modifiers.new('sub', 'SUBSURF')
    sub.levels = 1
    sub.render_levels = 1
    apply_mods(body)
    shade(body)
    uv_cube(body, 2.0)
    return body


def curved_windshield(mat):
    # Cylindrical glass, bowed forward and raked back, following the RTS nose.
    nu, nv = 28, 14
    verts = []
    faces = []
    width = 1.92
    for j in range(nv + 1):
        v = j / nv
        z = 1.58 + v * 1.08
        # Rake: top sits farther back, inside the nose opening.
        y_base = FRONT_Y + 0.10 + v * 0.42
        for i in range(nu + 1):
            u = i / nu
            x = -width / 2 + u * width
            # Bow the center forward.
            bow = math.cos((u - 0.5) * math.pi) * 0.12
            # Keep the glass inside the rounded nose.
            edge = abs(u - 0.5) * 2
            verts.append((x * (1.0 - 0.04 * edge), y_base - bow, z))
    for j in range(nv):
        for i in range(nu):
            a = j * (nu + 1) + i
            b = a + 1
            c = a + (nu + 1) + 1
            d = a + (nu + 1)
            faces.append((a, b, c, d))
    glass = link_mesh('windshield', verts, faces, mat)
    # Solidify so the curve has thickness.
    mod = glass.modifiers.new('thick', 'SOLIDIFY')
    mod.thickness = 0.025
    apply_mods(glass)
    shade(glass)
    return glass


def add_cube(name, loc, size, mat, bevel=0.01):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel:
        bev = obj.modifiers.new('bev', 'BEVEL')
        bev.width = min(bevel, min(size) * 0.35)
        bev.segments = 3
        bpy.ops.object.modifier_apply(modifier=bev.name)
    obj.data.materials.append(mat)
    uv_cube(obj, 0.8)
    return shade(obj)


def add_cyl(name, loc, radius, depth, mat, verts=32, rot=None):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    if rot:
        obj.rotation_euler = rot
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    obj.data.materials.append(mat)
    return shade(obj)


def add_wheel(name, x, y, rubber, rim, hub, bolt, dual=False):
    radius = 0.50
    width = 0.26
    xs = [x]
    if dual:
        xs = [x, x + (0.28 if x > 0 else -0.28)]
    for i, wx in enumerate(xs):
        # Tire carcass plus a slightly wider tread band.
        add_cyl(f'{name}_tire{i}', (wx, y, radius), radius, width, rubber, 40, rot=(0, math.radians(90), 0))
        add_cyl(f'{name}_sidewall{i}', (wx, y, radius), radius * 0.78, width * 1.02, rubber, 36, rot=(0, math.radians(90), 0))
        add_cyl(f'{name}_rim{i}', (wx, y, radius), radius * 0.58, width * 0.62, rim, 28, rot=(0, math.radians(90), 0))
        add_cyl(f'{name}_hub{i}', (wx + (0.02 if wx > 0 else -0.02), y, radius), radius * 0.20, width * 0.72, hub, 20, rot=(0, math.radians(90), 0))
        for k in range(8):
            ang = k * math.tau / 8
            add_cyl(
                f'{name}_bolt{i}_{k}',
                (wx + (0.08 if wx > 0 else -0.08), y + math.cos(ang) * 0.11, radius + math.sin(ang) * 0.11),
                0.018, 0.03, bolt, 8, rot=(0, math.radians(90), 0),
            )
        # Tread blocks around the circumference.
        for k in range(24):
            ang = k * math.tau / 24
            bpy.ops.mesh.primitive_cube_add(size=1, location=(wx, y + math.cos(ang) * radius * 0.99, radius + math.sin(ang) * radius * 0.99))
            blk = bpy.context.active_object
            blk.name = f'{name}_tread{i}_{k}'
            blk.scale = (width * 0.86, 0.055, 0.028)
            blk.rotation_euler = (ang, 0, 0)
            bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
            blk.data.materials.append(rubber)


def side_glass(name, x, y, z, length, height, slope, mat):
    # Slightly sloped window: the top edge rises toward the rear.
    hw = 0.018
    hl = length / 2
    hh = height / 2
    verts = [
        (x - hw, y - hl, z - hh),
        (x + hw, y - hl, z - hh),
        (x + hw, y + hl, z - hh + slope),
        (x - hw, y + hl, z - hh + slope),
        (x - hw, y - hl, z + hh),
        (x + hw, y - hl, z + hh),
        (x + hw, y + hl, z + hh + slope),
        (x - hw, y + hl, z + hh + slope),
    ]
    faces = [
        (0, 1, 2, 3), (4, 7, 6, 5),
        (0, 4, 5, 1), (1, 5, 6, 2),
        (2, 6, 7, 3), (3, 7, 4, 0),
    ]
    return link_mesh(name, verts, faces, mat)


def build():
    reset()
    white = principled('bus_white', (0.86, 0.87, 0.84), 0.34, 0.05)
    blue = principled('bus_blue', (0.09, 0.27, 0.55), 0.32, 0.04)
    black = principled('bus_black', (0.025, 0.025, 0.03), 0.5, 0.08)
    chrome = principled('bus_chrome', (0.72, 0.73, 0.75), 0.16, 0.92)
    rubber = principled('bus_rubber', (0.03, 0.03, 0.032), 0.86, 0.0)
    glass = principled('bus_glass', (0.03, 0.045, 0.055), 0.04, 0.0, alpha=0.72)
    lamp = principled('bus_lamp', (0.92, 0.88, 0.72), 0.1, 0.0, emit=(1, 0.93, 0.72), emit_str=0.45)
    tail = principled('bus_tail', (0.48, 0.04, 0.03), 0.18, 0.0, emit=(0.75, 0.04, 0.02), emit_str=0.4)
    seat = principled('bus_seat', (0.15, 0.22, 0.30), 0.68, 0.0)
    sign = tex_mat('bus_sign', dest_image())

    build_body(white)
    curved_windshield(glass)

    # Destination housing sits in the rounded header above the glass.
    add_cube('dest_box', (0, FRONT_Y + 0.55, 2.80), (1.85, 0.16, 0.36), black, 0.015)
    # Plane faces -Y, the nose. Default plane UVs already cover the sign texture.
    # Box front is about FRONT_Y+0.47. Keep the sign fully in front of it.
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, FRONT_Y + 0.36, 2.80), rotation=(math.radians(90), 0, 0))
    plate = bpy.context.active_object
    plate.name = 'dest_sign'
    plate.scale = (1.72, 0.30, 1)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    plate.data.materials.append(sign)
    # Black surround so the curved glass reads as a windshield, not a hole.
    add_cube('windshield_header', (0, FRONT_Y + 0.38, 2.68), (2.05, 0.08, 0.06), black, 0.004)
    add_cube('windshield_sill', (0, FRONT_Y + 0.16, 1.54), (2.05, 0.08, 0.06), black, 0.004)

    # Side glass with a gentle rise toward the rear.
    windows = [(-3.15, 1.28), (-1.70, 1.32), (-0.25, 1.32), (1.20, 1.32), (2.65, 1.28), (4.15, 1.15)]
    for i, (y, length) in enumerate(windows):
        add_cube(f'frame_l{i}', (HALF_W - 0.005, y, 2.14), (0.03, length + 0.06, 1.00), black, 0.003)
        add_cube(f'frame_r{i}', (-(HALF_W - 0.005), y, 2.14), (0.03, length + 0.06, 1.00), black, 0.003)
        side_glass(f'win_l{i}', HALF_W + 0.012, y, 2.14, length, 0.90, 0.08, glass)
        side_glass(f'win_r{i}', -(HALF_W + 0.012), y, 2.14, length, 0.90, 0.08, glass)

    # Front and rear doors on the curb side, each a pair of leaves.
    for tag, y in (('f', -4.55), ('r', 2.05)):
        add_cube(f'door_{tag}_frame', (HALF_W - 0.02, y, 1.48), (0.05, 1.02, 1.95), black, 0.006)
        side_glass(f'door_{tag}_a', HALF_W + 0.01, y - 0.24, 1.50, 0.44, 1.78, 0.0, glass)
        side_glass(f'door_{tag}_b', HALF_W + 0.01, y + 0.24, 1.50, 0.44, 1.78, 0.0, glass)

    # Blue belt stripe follows the body sides and stops at the rounded ends.
    add_cube('stripe_l', (HALF_W + 0.005, 0.15, 1.52), (0.02, 9.4, 0.22), blue, 0.002)
    add_cube('stripe_r', (-(HALF_W + 0.005), 0.15, 1.52), (0.02, 9.4, 0.22), blue, 0.002)
    add_cube('skirt_l', (HALF_W - 0.01, 0.1, 0.78), (0.03, 9.2, 0.28), black, 0.002)
    add_cube('skirt_r', (-(HALF_W - 0.01), 0.1, 0.78), (0.03, 9.2, 0.28), black, 0.002)

    # Rear window and engine door in the rounded tail.
    add_cube('rear_glass', (0, REAR_Y - 0.08, 2.15), (1.85, 0.04, 0.78), glass, 0.004)
    add_cube('engine', (0, REAR_Y - 0.04, 1.15), (1.55, 0.05, 0.85), black, 0.01)

    # Bumpers wrap the rounded ends.
    add_cube('bumper_f', (0, FRONT_Y + 0.02, 0.58), (2.15, 0.18, 0.20), chrome, 0.03)
    add_cube('bumper_r', (0, REAR_Y - 0.02, 0.58), (2.20, 0.16, 0.20), chrome, 0.03)
    for sx in (-0.72, 0.72):
        add_cube('head', (sx, FRONT_Y + 0.10, 1.02), (0.34, 0.08, 0.16), lamp, 0.01)
        add_cube('marker', (sx, FRONT_Y + 0.16, 1.28), (0.16, 0.05, 0.08), lamp, 0.006)
        add_cube('tail', (sx, REAR_Y - 0.08, 1.35), (0.18, 0.06, 0.36), tail, 0.008)

    add_cube('mirror_l', (HALF_W + 0.22, FRONT_Y + 1.15, 2.15), (0.18, 0.05, 0.36), black, 0.008)
    add_cube('mirror_r', (-(HALF_W + 0.22), FRONT_Y + 1.15, 2.15), (0.18, 0.05, 0.36), black, 0.008)

    # Roof AC pod with side vents.
    add_cube('ac_pod', (0, 1.15, 3.16), (1.42, 2.55, 0.28), white, 0.05)
    for i, y in enumerate((0.35, 0.85, 1.35, 1.85)):
        add_cube(f'ac_vent_l{i}', (0.72, y, 3.16), (0.02, 0.28, 0.12), black, 0.002)
        add_cube(f'ac_vent_r{i}', (-0.72, y, 3.16), (0.02, 0.28, 0.12), black, 0.002)

    for i, y in enumerate((-2.6, -1.15, 0.3, 1.75, 3.15)):
        add_cube(f'seat_l{i}', (0.70, y, 1.02), (0.58, 0.46, 0.10), seat, 0.012)
        add_cube(f'seat_r{i}', (-0.70, y, 1.02), (0.58, 0.46, 0.10), seat, 0.012)
        add_cube(f'back_l{i}', (0.70, y + 0.20, 1.28), (0.56, 0.06, 0.42), seat, 0.008)
        add_cube(f'back_r{i}', (-0.70, y + 0.20, 1.28), (0.56, 0.06, 0.42), seat, 0.008)

    add_wheel('wheel_fl', 1.12, -3.55, rubber, chrome, black, chrome, dual=False)
    add_wheel('wheel_fr', -1.12, -3.55, rubber, chrome, black, chrome, dual=False)
    add_wheel('wheel_rl', 1.05, 3.35, rubber, chrome, black, chrome, dual=True)
    add_wheel('wheel_rr', -1.05, 3.35, rubber, chrome, black, chrome, dual=True)

    # Sit the tires on the ground.
    min_z = min((obj.matrix_world @ Vector(corner)).z for obj in bpy.context.scene.objects if obj.type == 'MESH' for corner in obj.bound_box)
    for obj in bpy.context.scene.objects:
        if obj.parent is None:
            obj.location.z -= min_z

    path = os.path.join(OUT, 'rts_bus.glb')
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', export_apply=True,
        export_texcoords=True, export_normals=True, export_materials='EXPORT',
        export_yup=True,
    )
    tris = 0
    for obj in bpy.context.scene.objects:
        if obj.type != 'MESH':
            continue
        obj.data.calc_loop_triangles()
        tris += len(obj.data.loop_triangles)
    print('exported', path, os.path.getsize(path), 'tris', tris)


if __name__ == '__main__':
    build()
