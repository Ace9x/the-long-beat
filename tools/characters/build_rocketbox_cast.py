# Convert Microsoft Rocketbox FBX avatars into web GLBs for The Long Beat.
# Source (MIT): https://github.com/microsoft/Microsoft-Rocketbox
#   blender -b --python tools/characters/build_rocketbox_cast.py -- /tmp/rocketbox public/models/cast
import bpy, os, sys, math
import numpy as np

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
SRC = argv[0] if argv else '/tmp/rocketbox'
OUT = argv[1] if len(argv) > 1 else 'public/models/cast'
os.makedirs(OUT, exist_ok=True)
WORK = '/tmp/rocket_work'
os.makedirs(WORK, exist_ok=True)

CAST = [
    {
        'id': 'Male_Adult_04', 'out': 'det_rocket_m', 'sex': 'm', 'role': 'player',
        'recolor': 'player',
    },
    {
        'id': 'Female_Adult_01', 'out': 'ped_rocket_f_burgundy', 'sex': 'f', 'role': 'ped',
        'recolor': 'burgundy',
    },
    {
        'id': 'Female_Adult_04', 'out': 'ped_rocket_f_leather', 'sex': 'f', 'role': 'ped',
        'recolor': 'jeans',
    },
    {
        'id': 'Male_Adult_12', 'out': 'ped_rocket_m_denim', 'sex': 'm', 'role': 'ped',
        'recolor': 'denim',
    },
]

ANIMS = {
    'm': [('Idle', 'm_idle_neutral_01.max.fbx'), ('Walk', 'm_walk_neutral.max.fbx'), ('Run', 'm_run_neutral.max.fbx')],
    'f': [('Idle', 'f_idle_neutral_01.max.fbx'), ('Walk', 'f_walk_neutral.max.fbx'), ('Run', 'f_run_neutral.max.fbx')],
}


def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def load_img(path, size=1024):
    img = bpy.data.images.load(path)
    img.pixels[0]  # force the TGA to decode before any colorspace change
    if img.size[0] != size or img.size[1] != size:
        img.scale(size, size)
    img.colorspace_settings.name = 'sRGB'
    return img


def pixels(img):
    w, h = img.size
    buf = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(buf)
    return buf.reshape(h, w, 4)


def write_pixels(img, arr):
    img.pixels.foreach_set(arr.reshape(-1).astype(np.float32))
    img.update()


def save_png(img, path, noncolor=False):
    # Do not retarget filepath_raw: Blender treats that as a new file and drops the pixels.
    if noncolor:
        img.colorspace_settings.name = 'Non-Color'
    img.pixels[0]
    img.file_format = 'PNG'
    img.save(filepath=path)
    return path


def lum(rgb):
    return rgb[..., 0] * 0.2126 + rgb[..., 1] * 0.7152 + rgb[..., 2] * 0.0722


def sat(rgb):
    return rgb.max(axis=-1) - rgb.min(axis=-1)


def recolor_detective_jacket(arr):
    rgb = arr[..., :3]
    L = lum(rgb)
    S = sat(rgb)
    mask = (L < 0.20) & (S < 0.16)
    shade = np.clip(L / 0.20, 0, 1)
    tan = np.stack([
        0.50 + 0.28 * shade,
        0.40 + 0.24 * shade,
        0.26 + 0.16 * shade,
    ], axis=-1)
    rgb[mask] = tan[mask]
    arr[..., :3] = rgb
    return arr


def recolor_tie_navy(arr):
    rgb = arr[..., :3]
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    mask = (r > 0.28) & (r > g * 1.35) & (r > b * 1.25) & (g < 0.35)
    shade = np.clip(lum(rgb) / 0.35, 0.25, 1.2)
    navy = np.stack([0.05 * shade, 0.07 * shade, 0.16 * shade], axis=-1)
    rgb[mask] = np.clip(navy[mask], 0, 1)
    arr[..., :3] = rgb
    return arr


def recolor_burgundy(arr):
    """Female_Adult_01 pink shirt -> the red top on Clinton/Delancey, 1982 (board_16)."""
    rgb = arr[..., :3]
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    # pink shirt: strong red, blue close to red, green lower; skip skin (skin has g closer to r)
    # pink/magenta cloth: blue sits above green. Peach skin has green above blue.
    mask = (r > 0.38) & (b > g * 0.92) & ((r - g) > 0.10) & (b > 0.22)
    shade = np.clip(lum(rgb) / 0.45, 0.35, 1.25)
    # board_16 red reads warmer and darker than the source pink.
    red = np.stack([0.48 * shade, 0.12 * shade, 0.11 * shade], axis=-1)
    rgb[mask] = np.clip(red[mask], 0, 1)
    arr[..., :3] = rgb
    return arr


def recolor_jeans(arr):
    """Female_Adult_04 khaki cargo -> straight blue jeans, as on board_16 and board_20."""
    rgb = arr[..., :3]
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    L = lum(rgb)
    # khaki cargo: red and green close, both above blue. Brown leather has red well above green.
    # Khaki also trips a loose skin test, so the pants islands are selected by atlas region.
    # Pants occupy the lower half of this atlas, including the center front panel.
    # Do not use the skin test here: khaki cargo matches it and the recolor then skips the jeans.
    rows = np.arange(rgb.shape[0])[:, None]
    khaki = (r > b) & (g > b * 0.85) & (np.abs(r - g) < 0.16) & (L > 0.10) & (L < 0.62) & (b < 0.46)
    mask = khaki & (rows < rgb.shape[0] * 0.50)
    shade = np.clip(L / 0.36, 0.38, 1.28)
    denim = hex_rgb('#38465A')
    fade = hex_rgb('#5E6772')
    rgb[mask] = np.clip(denim * shade[mask][:, None], 0, 1)
    worn = mask & (L > 0.32)
    if np.any(worn):
        rgb[worn] = np.clip(rgb[worn] * 0.55 + fade * 0.45, 0, 1)
    arr[..., :3] = rgb
    return arr


def hex_rgb(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)], dtype=np.float32)


def recolor_player_body(arr):
    """Retint Male_Adult_04 to the 1985 turnaround: leather, grey hoodie, jeans, off-white sneakers."""
    rgb = arr[..., :3]
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    L = lum(rgb)
    S = sat(rgb)
    rows = np.arange(rgb.shape[0])[:, None]
    h, w = rgb.shape[:2]
    leather = hex_rgb('#4A3E38')
    leather_hi = hex_rgb('#5E5854')
    hoodie = hex_rgb('#595959')
    jeans = hex_rgb('#38465A')
    jeans_fade = hex_rgb('#5E6772')
    shoe = hex_rgb('#D7CFC6')

    skin = (r > 0.28) & (r > g * 1.02) & (g > b * 0.82) & ((r - b) > 0.06) & (g > 0.16)
    cyan = (b > 0.18) & (g > 0.12) & (b > r * 1.12) & (g > r * 1.02) & ~skin
    # Cargo pants occupy the upper islands of this atlas.
    pants = (rows < h * 0.46) & ~skin & (L > 0.08) & (L < 0.62) & (r > b * 0.85) & (g > b * 0.7)
    # Sneakers: pale rubber and canvas along the bottom, plus the cyan side flashes.
    shoe_m = (rows > h * 0.62) & ~skin & ~pants & ((L > 0.28) | cyan)
    hood = cyan | ((rows > h * 0.70) & (S < 0.12) & (L > 0.22) & (L < 0.72) & ~skin & ~shoe_m)
    jacket = ~skin & ~pants & ~shoe_m & ~hood & (L < 0.42)

    def tint(mask, base, gain):
        if not np.any(mask):
            return
        shade = np.clip(L / max(gain, 1e-3), 0.35, 1.45)
        out = base * shade[..., None]
        rgb[mask] = np.clip(out[mask], 0, 1)

    tint(jacket, leather, 0.16)
    # Lift the lit panels toward the turnaround highlight without flattening the folds.
    lit = jacket & (L > 0.16)
    if np.any(lit):
        rgb[lit] = np.clip(rgb[lit] * 0.55 + leather_hi * 0.45, 0, 1)
    tint(hood, hoodie, 0.38)
    tint(pants, jeans, 0.28)
    fade = pants & (L > 0.30)
    if np.any(fade):
        rgb[fade] = np.clip(rgb[fade] * 0.45 + jeans_fade * 0.55, 0, 1)
    tint(shoe_m, shoe, 0.55)
    arr[..., :3] = rgb
    return arr


def recolor_player_skin(arr):
    rgb = arr[..., :3]
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    skin = (r > 0.22) & (r > g * 1.01) & (g > b * 0.75) & ((r - b) > 0.04)
    target = hex_rgb('#9A6A5D')
    if np.any(skin):
        cur = np.median(rgb[skin], axis=0)
        scale = np.clip(target / np.maximum(cur, 1e-3), 0.82, 1.18)
        rgb[skin] = np.clip(rgb[skin] * scale, 0, 1)
    arr[..., :3] = rgb
    return arr


def recolor_denim(arr):
    """Male_Adult_12: stonewash denim jacket and jeans, white tee, as on Mott Street 1985 (board_20)."""
    rgb = arr[..., :3]
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    L = lum(rgb)
    mask = (b > r * 1.05) & (b > g * 0.95) & (b > 0.12) & (r < 0.45)
    # Pull the fashion-blue toward a worn 1985 stonewash without flattening the seams.
    shade = np.clip(L / 0.28, 0.4, 1.3)
    denim = hex_rgb('#3D4A5B')
    if np.any(mask):
        rgb[mask] = np.clip(rgb[mask] * 0.35 + (denim * shade[mask][:, None]) * 0.65, 0, 1)
    arr[..., :3] = rgb
    return arr


def fabric_normal(size=512):
    img = bpy.data.images.new('fabric_n', size, size, alpha=False)
    yy, xx = np.mgrid[0:size, 0:size]
    weave = np.sin(xx * 0.85) * np.sin(yy * 0.85)
    nx = 0.5 + 0.08 * np.sin(xx * 0.85)
    ny = 0.5 + 0.08 * np.sin(yy * 0.85)
    nz = np.clip(0.92 + 0.06 * weave, 0, 1)
    arr = np.zeros((size, size, 4), dtype=np.float32)
    arr[..., 0] = nx
    arr[..., 1] = ny
    arr[..., 2] = nz
    arr[..., 3] = 1
    write_pixels(img, arr)
    img.colorspace_settings.name = 'Non-Color'
    return img


def composite_fabric(normal_img, fabric_img, strength=0.35):
    n = pixels(normal_img)
    # fabric may be smaller; sample by nearest
    f = pixels(fabric_img)
    h, w = n.shape[:2]
    ys = (np.linspace(0, f.shape[0] - 1, h)).astype(np.int32)
    xs = (np.linspace(0, f.shape[1] - 1, w)).astype(np.int32)
    ff = f[ys][:, xs]
    # blend xy toward fabric, keep z
    n[..., 0] = np.clip(n[..., 0] * (1 - strength) + ff[..., 0] * strength, 0, 1)
    n[..., 1] = np.clip(n[..., 1] * (1 - strength) + ff[..., 1] * strength, 0, 1)
    write_pixels(normal_img, n)
    normal_img.colorspace_settings.name = 'Non-Color'
    return normal_img


PNG = '/tmp/rocket_png'


def find_tex(avatar, suffix):
    # Prefer the 1024 PNG conversions; Blender drops TGA pixels when the colorspace changes.
    if os.path.isdir(PNG):
        hits = [f for f in os.listdir(PNG) if f.startswith(avatar + '_') and f.endswith(suffix.replace('.tga', '.png'))]
        if hits:
            return os.path.join(PNG, hits[0])
    folder = os.path.join(SRC, avatar, 'Textures')
    hits = [f for f in os.listdir(folder) if f.endswith(suffix)]
    if not hits:
        return None
    return os.path.join(folder, hits[0])


def prep_textures(spec):
    body_c = load_img(find_tex(spec['id'], '_body_color.tga'))
    body_n = load_img(find_tex(spec['id'], '_body_normal.tga'))
    head_c = load_img(find_tex(spec['id'], '_head_color.tga'))
    head_n = load_img(find_tex(spec['id'], '_head_normal.tga'))
    opac_path = find_tex(spec['id'], '_opacity_color.tga')
    opac = load_img(opac_path) if opac_path else None
    body_n.pixels[0]
    head_n.pixels[0]
    body_n.colorspace_settings.name = 'Non-Color'
    head_n.colorspace_settings.name = 'Non-Color'

    body_arr = pixels(body_c)
    jacket = None
    tie = None
    if spec['recolor'] == 'player':
        write_pixels(head_c, recolor_player_skin(pixels(head_c)))
        tie = None
    elif spec['recolor'] == 'detective':
        jacket = bpy.data.images.new(spec['out'] + '_jacket', body_c.size[0], body_c.size[1], alpha=True)
        jacket_arr = recolor_detective_jacket(body_arr.copy())
        write_pixels(jacket, recolor_tie_navy(jacket_arr))
        tie = bpy.data.images.new(spec['out'] + '_tie', body_c.size[0], body_c.size[1], alpha=True)
        write_pixels(tie, recolor_tie_navy(body_arr.copy()))
        # Shirt and jacket faces can still sample the tie island, so navy it on the shared body map too.
        write_pixels(body_c, recolor_tie_navy(pixels(body_c)))
    elif spec['recolor'] == 'burgundy':
        write_pixels(body_c, recolor_burgundy(body_arr))
        tie = None
    elif spec['recolor'] == 'jeans':
        write_pixels(body_c, recolor_jeans(body_arr))
        tie = None
    elif spec['recolor'] == 'denim':
        write_pixels(body_c, recolor_denim(body_arr))
        tie = None
    else:
        tie = None

    fab = fabric_normal()
    body_n_path = save_png(body_n, os.path.join(WORK, spec['out'] + '_body_n_src.png'), True)
    cloth_n = bpy.data.images.load(body_n_path)
    cloth_n.colorspace_settings.name = 'Non-Color'
    composite_fabric(cloth_n, fab, 0.28)

    outdir = os.path.join(WORK, spec['out'])
    os.makedirs(outdir, exist_ok=True)
    body_n_path = os.path.join(outdir, 'body_n.png')
    paths = {
        'body': save_png(body_c, os.path.join(outdir, 'body.png')),
        'jacket': save_png(jacket, os.path.join(outdir, 'jacket.png')) if spec['recolor'] == 'detective' else None,
        'tie': save_png(tie, os.path.join(outdir, 'tie.png')) if spec['recolor'] == 'detective' else None,
        'beanie': spec['recolor'] == 'player',
        'cloth_n': save_png(cloth_n, os.path.join(outdir, 'cloth_n.png'), True),
        'body_n': save_png(body_n, os.path.join(outdir, 'body_n.png'), True),
        'head': save_png(head_c, os.path.join(outdir, 'head.png')),
        'head_n': save_png(head_n, os.path.join(outdir, 'head_n.png'), True),
        'hair': save_png(opac, os.path.join(outdir, 'hair.png')) if opac else None,
    }
    return paths


def make_mat(name, color_path, normal_path=None, alpha=False):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = bpy.data.images.load(color_path)
    tex.image.colorspace_settings.name = 'sRGB'
    nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    if alpha:
        nt.links.new(tex.outputs['Alpha'], bsdf.inputs['Alpha'])
        mat.blend_method = 'CLIP'
        mat.alpha_threshold = 0.35
        if hasattr(mat, 'shadow_method'):
            mat.shadow_method = 'CLIP'
    if normal_path:
        ntex = nt.nodes.new('ShaderNodeTexImage')
        ntex.image = bpy.data.images.load(normal_path)
        ntex.image.colorspace_settings.name = 'Non-Color'
        nmap = nt.nodes.new('ShaderNodeNormalMap')
        nt.links.new(ntex.outputs['Color'], nmap.inputs['Color'])
        nt.links.new(nmap.outputs['Normal'], bsdf.inputs['Normal'])
    bsdf.inputs['Roughness'].default_value = 0.55
    bsdf.inputs['Metallic'].default_value = 0.0
    mat['cast_slot'] = name
    return mat


def sample(img_arr, u, v):
    h, w = img_arr.shape[:2]
    x = min(w - 1, max(0, int(u * (w - 1))))
    y = min(h - 1, max(0, int(v * (h - 1))))
    return img_arr[y, x, :3]


def is_skin(c):
    r, g, b = float(c[0]), float(c[1]), float(c[2])
    return r > 0.28 and r > g * 1.02 and g > b * 0.85 and (r - b) > 0.06 and r < 0.96 and g > 0.16


def is_shirt(c):
    r, g, b = float(c[0]), float(c[1]), float(c[2])
    return min(r, g, b) > 0.55 and (max(r, g, b) - min(r, g, b)) < 0.18


def is_tie(c):
    r, g, b = float(c[0]), float(c[1]), float(c[2])
    return r > 0.25 and r > g * 1.3 and r > b * 1.2 and g < 0.4


def is_eye_pixel(c):
    r, g, b = float(c[0]), float(c[1]), float(c[2])
    # iris / sclera islands are saturated or very bright, unlike skin
    L = 0.2126 * r + 0.7152 * g + 0.0722 * b
    return (b > r and b > 0.15) or (L > 0.72 and abs(r - g) < 0.08) or (r > 0.25 and g < 0.18 and b < 0.18)


def leg_weight(mesh, poly):
    groups = {g.index: g.name for g in mesh.vertex_groups}
    score = 0.0
    n = 0
    for vi in poly.vertices:
        n += 1
        best = 0.0
        for g in mesh.data.vertices[vi].groups:
            name = groups.get(g.group, '')
            if any(k in name for k in ('Thigh', 'Calf', 'Foot', 'Toe', 'HorseLink')):
                best = max(best, g.weight)
        score += best
    return score / max(1, n)


def split_materials(mesh, paths, detective):
    body_img = pixels(bpy.data.images.load(paths['body']))
    head_img = pixels(bpy.data.images.load(paths['head']))
    mats = {
        'skin': make_mat('skin', paths['head'], paths['head_n']),
        'skin_body': make_mat('skin', paths['body'], paths['body_n']),
        'eyes': make_mat('eyes', paths['head'], paths['head_n']),
        'hair': make_mat('hair', paths['hair'] or paths['head'], None, alpha=bool(paths['hair'])),
        'cloth': make_mat('cloth', paths['jacket'] or paths['body'], paths['cloth_n']),
        'pants': make_mat('pants', paths['body'], paths['cloth_n']),
        'shirt': make_mat('shirt', paths['body'], paths['cloth_n']),
        'tie': make_mat('tie', paths['tie'] or paths['body'], paths['cloth_n']),
    }
    # rebuild slots
    mesh.data.materials.clear()
    order = ['skin', 'eyes', 'hair', 'cloth', 'pants', 'shirt', 'tie', 'skin_body']
    for key in order:
        mesh.data.materials.append(mats[key])
    index = {k: i for i, k in enumerate(order)}

    uv = mesh.data.uv_layers.active.data
    counts = {k: 0 for k in order}
    src_mats = []
    # original material index is gone after clear; classify from current polygons using stored material_index
    # We cleared materials but polygon material_index remains from the FBX import.
    # Re-read original assignment from a side copy stored before clear — handled by caller.
    return mats, index, counts, body_img, head_img, uv


def classify_and_assign(mesh, paths, detective, original_index):
    body_img = np.array(bpy.data.images.load(paths['body']).pixels[:], dtype=np.float32)
    # reload properly
    body_im = bpy.data.images.load(paths['body'])
    head_im = bpy.data.images.load(paths['head'])
    body_arr = pixels(body_im)
    head_arr = pixels(head_im)
    uv = mesh.data.uv_layers.active.data
    # material slots already assigned by name order
    slot = {m.name if m.name != 'skin' else ('skin' if i == 0 else m.name): i for i, m in enumerate(mesh.data.materials)}
    # names collide for two skin mats; use explicit order
    slot = {'skin': 0, 'eyes': 1, 'hair': 2, 'cloth': 3, 'pants': 4, 'shirt': 5, 'tie': 6, 'skin_body': 7, 'leather': 8, 'beanie': 9}
    counts = {k: 0 for k in slot}
    for poly in mesh.data.polygons:
        us = [uv[li].uv for li in poly.loop_indices]
        u = sum(p.x for p in us) / len(us)
        v = sum(p.y for p in us) / len(us)
        src = original_index[poly.index]
        key = 'cloth'
        if src == 'opacity':
            key = 'hair'
        elif src == 'head':
            c = sample(head_arr, u, v)
            if v < 0.32 and is_eye_pixel(c):
                key = 'eyes'
            elif (not paths['hair']) and lum(np.array(c)) < 0.16 and not is_skin(c):
                key = 'hair'
            else:
                key = 'skin'
        else:
            c = sample(body_arr, u, v)
            # Leg faces win over the skin test. Khaki and faded denim both read as warm skin.
            pants_uv = paths.get('beanie') and v > 0.52 and (u < 0.42 or u > 0.58)
            if leg_weight(mesh, poly) > 0.34 or pants_uv:
                key = 'pants'
            elif is_skin(c):
                key = 'skin_body'
            elif detective and is_shirt(c):
                key = 'shirt'
            elif detective and is_tie(c):
                key = 'tie'
            elif paths.get('beanie') and c[0] > 0.45 and c[1] > 0.42 and c[2] > 0.38 and abs(float(c[0]) - float(c[2])) < 0.16:
                key = 'pants'
            elif paths.get('beanie') and not is_skin(c) and float(c[2]) < float(c[0]) * 0.95 and lum(np.array(c)) < 0.42:
                key = 'leather'
            elif paths.get('beanie'):
                key = 'shirt'
            else:
                key = 'cloth'
        poly.material_index = slot[key]
        counts[key] += 1
    print('  faces', counts)


def import_avatar(spec):
    fbx = os.path.join(SRC, spec['id'], 'Export', spec['id'] + '_facial.fbx')
    bpy.ops.import_scene.fbx(filepath=fbx, automatic_bone_orientation=False)
    arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
    mesh = next(o for o in bpy.data.objects if o.type == 'MESH')
    original = []
    for poly in mesh.data.polygons:
        mat = mesh.material_slots[poly.material_index].material
        name = (mat.name if mat else '').lower()
        if 'opacity' in name:
            original.append('opacity')
        elif 'head' in name:
            original.append('head')
        else:
            original.append('body')
    if mesh.data.shape_keys:
        mesh.shape_key_clear()
    align_to_anim_rest(arm, mesh, spec['sex'])
    return arm, mesh, original


def align_to_anim_rest(arm, mesh, sex):
    """Avatar rest is arms-out; locomotion rests with the arms down. Bake that standing pose into the mesh."""
    idle = ANIMS[sex][0][1]
    before = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=os.path.join(SRC, 'anims', idle))
    src = next(o for o in bpy.data.objects if o not in before and o.type == 'ARMATURE')
    bpy.context.scene.frame_set(1)
    bpy.context.view_layer.update()
    bones = list(arm.pose.bones)
    bones.sort(key=lambda b: len(b.parent_recursive))
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='POSE')
    for pb in bones:
        sb = src.pose.bones.get(pb.name)
        if sb:
            pb.matrix = sb.matrix.copy()
            bpy.context.view_layer.update()
    bpy.ops.object.mode_set(mode='OBJECT')
    bpy.context.view_layer.objects.active = mesh
    mesh.select_set(True)
    arm_mod = next(m for m in mesh.modifiers if m.type == 'ARMATURE')
    bpy.ops.object.modifier_apply(modifier=arm_mod.name)
    bpy.context.view_layer.objects.active = arm
    arm.select_set(True)
    bpy.ops.object.mode_set(mode='POSE')
    bpy.ops.pose.armature_apply(selected=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    mod = mesh.modifiers.new('Armature', 'ARMATURE')
    mod.object = arm
    for o in list(bpy.data.objects):
        if o not in before and o != arm and o != mesh:
            bpy.data.objects.remove(o, do_unlink=True)
    print('  aligned rest hand', tuple(round(c, 3) for c in (arm.matrix_world @ arm.data.bones['Bip01 R Hand'].head_local)))


def bake_anims(dst, sex):
    dst.animation_data_create()
    # drop the bind take
    if dst.animation_data.action:
        dst.animation_data.action = None
    for act in list(bpy.data.actions):
        bpy.data.actions.remove(act)
    for pb in dst.pose.bones:
        pb.rotation_mode = 'QUATERNION'
    baked = []
    for clip, fname in ANIMS[sex]:
        before_obj = set(bpy.data.objects)
        before_act = set(bpy.data.actions)
        bpy.ops.import_scene.fbx(filepath=os.path.join(SRC, 'anims', fname))
        src = next(o for o in bpy.data.objects if o not in before_obj and o.type == 'ARMATURE')
        action = src.animation_data.action if src.animation_data else None
        if action is None:
            action = next(a for a in bpy.data.actions if a not in before_act and 'Bip01|' in a.name and 'Footsteps' not in a.name and 'Motion' not in a.name)
        f0, f1 = [int(x) for x in action.frame_range]
        new = bpy.data.actions.new(clip)
        dst.animation_data.action = new
        for f in range(f0, f1 + 1):
            bpy.context.scene.frame_set(f)
            bpy.context.view_layer.update()
            for pb in dst.pose.bones:
                sb = src.pose.bones.get(pb.name)
                if not sb:
                    continue
                pb.rotation_mode = 'QUATERNION'
                pb.rotation_quaternion = sb.rotation_quaternion.copy()
                pb.location = sb.location.copy()
                pb.keyframe_insert('rotation_quaternion', frame=f - f0 + 1)
                pb.keyframe_insert('location', frame=f - f0 + 1)
        baked.append(new)
        # remove imported anim objects and their actions
        for o in list(bpy.data.objects):
            if o not in before_obj:
                bpy.data.objects.remove(o, do_unlink=True)
        for a in list(bpy.data.actions):
            if a not in before_act and a not in baked and a != new:
                bpy.data.actions.remove(a)
        print('  baked', clip, 'frames', f1 - f0 + 1)
    # Leave the rig on the bind pose. Exporting while Idle is assigned writes the
    # posed bones as the rest pose, and the T-pose mesh then never skins down.
    dst.animation_data.action = None
    for act in baked:
        track = dst.animation_data.nla_tracks.new()
        track.name = act.name
        track.strips.new(act.name, 1, act)
        track.mute = True
    rest_pose(dst)
    return baked


def rest_pose(arm):
    if arm.animation_data:
        arm.animation_data.action = None
        for track in arm.animation_data.nla_tracks:
            track.mute = True
    for pb in arm.pose.bones:
        pb.location = (0.0, 0.0, 0.0)
        pb.rotation_mode = 'QUATERNION'
        pb.rotation_quaternion = (1.0, 0.0, 0.0, 0.0)
        pb.scale = (1.0, 1.0, 1.0)
    bpy.context.scene.frame_set(0)
    bpy.context.view_layer.update()


def export_glb(path, arm=None):
    if arm is not None:
        rest_pose(arm)
        # NLA must be live for the exporter to see the stashed clips, but the
        # pose itself has to stay at rest so inverse-bind matrices match the mesh.
        if arm.animation_data:
            for track in arm.animation_data.nla_tracks:
                track.mute = False
            arm.animation_data.action = None
        for pb in arm.pose.bones:
            pb.location = (0.0, 0.0, 0.0)
            pb.rotation_quaternion = (1.0, 0.0, 0.0, 0.0)
            pb.scale = (1.0, 1.0, 1.0)
        bpy.context.view_layer.update()
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format='GLB',
        export_animations=True,
        export_animation_mode='ACTIONS',
        export_skins=True,
        export_morph=False,
        export_apply=False,
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_materials='EXPORT',
        export_image_format='AUTO',
        export_nla_strips=True,
    )


def raster_poly(mask, xs, ys):
    """Fill a UV polygon. Fan from the first corner so quads stay covered."""
    h, w = mask.shape
    for i in range(1, len(xs) - 1):
        tri = ((xs[0], ys[0]), (xs[i], ys[i]), (xs[i + 1], ys[i + 1]))
        minx = max(0, int(min(p[0] for p in tri)) - 1)
        maxx = min(w - 1, int(max(p[0] for p in tri)) + 1)
        miny = max(0, int(min(p[1] for p in tri)) - 1)
        maxy = min(h - 1, int(max(p[1] for p in tri)) + 1)
        if maxx < minx or maxy < miny:
            continue
        (x0, y0), (x1, y1), (x2, y2) = tri
        den = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
        if abs(den) < 1e-6:
            continue
        yy, xx = np.mgrid[miny:maxy + 1, minx:maxx + 1]
        a = ((y1 - y2) * (xx - x2) + (x2 - x1) * (yy - y2)) / den
        b = ((y2 - y0) * (xx - x2) + (x0 - x2) * (yy - y2)) / den
        c = 1.0 - a - b
        mask[miny:maxy + 1, minx:maxx + 1] |= (a >= -0.02) & (b >= -0.02) & (c >= -0.02)


def dilate(mask, radius=2):
    out = mask.copy()
    for dy in range(-radius, radius + 1):
        for dx in range(-radius, radius + 1):
            if dx == 0 and dy == 0:
                continue
            shifted = np.zeros_like(mask)
            ys = slice(max(0, dy), mask.shape[0] + min(0, dy))
            xs = slice(max(0, dx), mask.shape[1] + min(0, dx))
            src_y = slice(max(0, -dy), mask.shape[0] - max(0, dy))
            src_x = slice(max(0, -dx), mask.shape[1] - max(0, dx))
            shifted[ys, xs] = mask[src_y, src_x]
            out |= shifted
    return out


def paint_player_from_mesh(mesh, body_path):
    img = bpy.data.images.load(body_path)
    arr = pixels(img)
    h, w = arr.shape[:2]
    masks = {k: np.zeros((h, w), dtype=bool) for k in ('pants', 'shoe', 'cloth')}
    uv = mesh.data.uv_layers.active.data
    groups = {g.index: g.name for g in mesh.vertex_groups}
    for poly in mesh.data.polygons:
        mat = mesh.material_slots[poly.material_index].material if mesh.material_slots else None
        name = (mat.name if mat else '').lower()
        if 'head' in name or 'opacity' in name:
            continue
        leg = foot = pelvis = 0.0
        for vi in poly.vertices:
            for g in mesh.data.vertices[vi].groups:
                bn = groups.get(g.group, '')
                if any(k in bn for k in ('Thigh', 'Calf')):
                    leg = max(leg, g.weight)
                if any(k in bn for k in ('Foot', 'Toe')):
                    foot = max(foot, g.weight)
                if 'Pelvis' in bn:
                    pelvis = max(pelvis, g.weight)
        xs = [uv[li].uv.x * (w - 1) for li in poly.loop_indices]
        ys = [uv[li].uv.y * (h - 1) for li in poly.loop_indices]
        cu = sum(xs) / len(xs) / max(1, w - 1)
        cv = sum(ys) / len(ys) / max(1, h - 1)
        # Pants islands sit in the upper left and upper right of this atlas.
        # Upper thighs are often pelvis-weighted, so the island test has to catch them.
        # Hood lining shares the side bands with the jeans. Only pelvis or leg faces
        # in those bands are cargo; a UV test alone painted the hood denim blue.
        pants_island = cv > 0.52 and (cu < 0.42 or cu > 0.58) and (leg > 0.05 or pelvis > 0.18)
        key = 'shoe' if foot > 0.35 else 'pants' if (leg > 0.28 or pants_island) else 'cloth'
        raster_poly(masks[key], xs, ys)
    for key in masks:
        masks[key] = dilate(masks[key], 6)
    rgb = arr[..., :3]
    L = lum(rgb)
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    rows = np.arange(h)[:, None]
    cols = np.arange(w)[None, :]
    # Hands sit in the lower corners. Khaki cargo matches the skin hue, so skin is only trusted there.
    hands = (rows < h * 0.36) & ((cols < w * 0.30) | (cols > w * 0.70))
    skin = hands & (r > 0.28) & (r > g * 1.02) & (g > b * 0.82) & ((r - b) > 0.06) & (g > 0.16)
    # Do not flood the side bands. The hood lining shares those bands, and a hue
    # test painted that lining as denim. Leg faces are already rasterized above.
    island = masks['pants']
    leather = hex_rgb('#443932')
    leather_hi = hex_rgb('#5E5854')
    jeans = hex_rgb('#38465A')
    jeans_fade = hex_rgb('#5E6772')
    shoe = hex_rgb('#D7CFC6')
    shoe_sole = hex_rgb('#C4BBB2')
    hoodie = hex_rgb('#595959')

    def tint(mask, base, gain):
        if not np.any(mask):
            return
        shade = np.clip(L / gain, 0.38, 1.45)
        rgb[mask] = np.clip(base * shade[mask][:, None], 0, 1)

    shoes = masks['shoe'] & ~skin
    pants = masks['pants'] & ~skin & ~shoes
    cloth = masks['cloth'] & ~skin & ~pants & ~shoes
    cyan = (b > r * 1.02) & (b > 0.10) & (g > r * 0.85)
    hood = cloth & (cyan | ((L > 0.22) & ((rgb.max(-1) - rgb.min(-1)) < 0.20)))
    jacket = cloth & ~hood
    tint(jacket, leather, 0.22)
    lit = jacket & (L > 0.12)
    if np.any(lit):
        rgb[lit] = np.clip(rgb[lit] * 0.42 + leather_hi * 0.58, 0, 1)
    tint(hood, hoodie, 0.42)
    tint(pants, jeans, 0.40)
    fade = pants & (L > 0.22)
    if np.any(fade):
        rgb[fade] = np.clip(rgb[fade] * 0.38 + jeans_fade * 0.62, 0, 1)
    tint(shoes, shoe, 0.55)
    # Hands stay skin. Collar lining and the old cyan shirt become the grey hoodie.
    leftover = cyan & ~skin & ~pants & ~shoes
    tint(leftover, hoodie, 0.40)
    # Paint the rasterized leg faces, plus warm khaki that escaped a seam.
    # A blanket side-band fill also hit the blue hood lining and turned it denim.
    island_cloth = masks['pants'] & ~hands & (L > 0.03)
    shade = np.clip(L / 0.22, 0.55, 1.35)
    rgb[island_cloth] = np.clip(jeans * shade[island_cloth][:, None], 0, 1)
    fade = island_cloth & (L > 0.20)
    if np.any(fade):
        rgb[fade] = np.clip(rgb[fade] * 0.42 + jeans_fade * 0.58, 0, 1)
    # Collar, hood lining, and the chest graphic all become the plain grey hoodie.
    # Brown leather is chromatic too, so the graphic pass skips pixels that already read as hide.
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    S = rgb.max(-1) - rgb.min(-1)
    hide = (r > g * 1.02) & (g > b * 0.85) & (L < 0.42)
    collar = ~skin & ~island_cloth & ~shoes & ~hide & (
        ((b > r * 1.04) & (b > 0.12) & (g > r * 0.8))
        | ((S > 0.16) & (L > 0.14) & (L < 0.72))
    )
    tint(collar, hoodie, 0.36)
    # The hood lining stayed blue after the cyan pass. Any leftover blue cloth is hoodie.
    # Read the written values back: Blender stores pixels linearly, so the first thresholds missed it.
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    blue_cloth = ~hands & ~island_cloth & (b > r + 0.012) & (b > g * 0.92) & (lum(rgb) > 0.04) & (lum(rgb) < 0.70)
    if np.any(blue_cloth):
        shade = np.clip(lum(rgb) / 0.22, 0.45, 1.35)
        rgb[blue_cloth] = np.clip(hoodie * shade[blue_cloth][:, None], 0, 1)
    print('  blue cloth', int(blue_cloth.sum()))
    # Off-white canvas uppers. Dark rubber stays a worn sole, not a black high-top panel.
    # Canvas uppers and the ankle collar go off-white. Only the darkest rubber stays a worn sole.
    shoe_upper = shoes & (lum(rgb) > 0.10)
    shoe_dark = shoes & (lum(rgb) <= 0.10)
    tint(shoe_upper, shoe, 0.42)
    tint(shoe_dark, shoe_sole, 0.22)
    arr[..., :3] = rgb
    write_pixels(img, arr)
    save_png(img, body_path)
    print('  painted pants', int(island_cloth.sum()), 'shoes', int(shoes.sum()), 'jacket', int(jacket.sum()), 'hood', int(hood.sum()))


def hide_hair(mesh, arm):
    head = arm.pose.bones.get('Bip01 Head')
    if head is None:
        return
    target = mesh.matrix_world.inverted() @ (arm.matrix_world @ head.head)
    hair_slot = 2
    moved = set()
    for poly in mesh.data.polygons:
        if poly.material_index != hair_slot:
            continue
        for vi in poly.vertices:
            if vi in moved:
                continue
            moved.add(vi)
            co = mesh.data.vertices[vi].co
            mesh.data.vertices[vi].co = target + (co - target) * 0.04


def head_bounds(mesh, arm):
    """World bounds of the scalp and face. The head bone sits at the jaw, not the crown."""
    hz = (arm.matrix_world @ arm.pose.bones['Bip01 Head'].head).z
    xs, ys, zs = [], [], []
    for v in mesh.data.vertices:
        co = mesh.matrix_world @ v.co
        if co.z < hz - 0.01:
            continue
        xs.append(co.x); ys.append(co.y); zs.append(co.z)
    return (min(xs), max(xs), min(ys), max(ys), min(zs), max(zs))


def knit_image(size=256):
    """Charcoal rib knit, #38393D, with darker valleys between the ribs."""
    img = bpy.data.images.new('beanie_knit', size, size, alpha=False)
    yy, xx = np.mgrid[0:size, 0:size]
    rib = 0.5 + 0.5 * np.sin(xx * (2.0 * math.pi * 18.0 / size))
    yarn = 0.5 + 0.5 * np.sin(yy * (2.0 * math.pi * 42.0 / size))
    shade = 0.72 + 0.22 * rib + 0.06 * yarn
    base = hex_rgb('#38393D')
    arr = np.zeros((size, size, 4), dtype=np.float32)
    arr[..., 0] = np.clip(base[0] * shade, 0, 1)
    arr[..., 1] = np.clip(base[1] * shade, 0, 1)
    arr[..., 2] = np.clip(base[2] * shade, 0, 1)
    arr[..., 3] = 1
    write_pixels(img, arr)
    img.colorspace_settings.name = 'sRGB'
    return img


def add_beanie(arm, mesh=None):
    """Fitted ribbed beanie, pulled to the ears, sitting just above the brows."""
    head = arm.pose.bones.get('Bip01 Head')
    if head is None or mesh is None:
        return
    import bmesh
    bpy.context.view_layer.update()
    x0, x1, y0, y1, z0, z1 = head_bounds(mesh, arm)
    print('  head bounds', tuple(round(v, 3) for v in (x0, x1, y0, y1, z0, z1)))
    jaw = (arm.matrix_world @ head.head).z
    cx = (x0 + x1) * 0.5
    cy = (y0 + y1) * 0.5
    # Nose is the head vertex that sticks farthest forward of the skull centre.
    nose_y = cy
    nose_score = 0.0
    for v in mesh.data.vertices:
        co = mesh.matrix_world @ v.co
        if co.z < jaw + 0.04 or co.z > z1 - 0.02:
            continue
        score = abs(co.y - cy)
        if score > nose_score and abs(co.x - cx) < 0.03:
            nose_score = score
            nose_y = co.y
    face = 1.0 if nose_y >= cy else -1.0
    # Painted hair sits on the forehead. The front edge has to cover that hairline
    # and still stop above the eyebrows.
    brow = jaw + 0.100
    ear = jaw + 0.038
    crown = z1 + 0.004

    # Head-only proxy so the shrinkwrap cannot grab the shoulders.
    proxy = mesh.copy()
    proxy.data = mesh.data.copy()
    bpy.context.collection.objects.link(proxy)
    bm = bmesh.new()
    bm.from_mesh(proxy.data)
    drop = [v for v in bm.verts if (proxy.matrix_world @ v.co).z < jaw - 0.01]
    bmesh.ops.delete(bm, geom=drop, context='VERTS')
    bm.to_mesh(proxy.data)
    bm.free()

    radius = max(x1 - x0, y1 - y0) * 0.52
    bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, radius=radius, location=(cx, cy, (brow + crown) * 0.5))
    beanie = bpy.context.active_object
    beanie.name = 'beanie'
    beanie.scale = (1.02, 1.08, max(0.7, (crown - ear) / max(radius * 2.0, 1e-3)))
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    wrap = beanie.modifiers.new('wrap', 'SHRINKWRAP')
    wrap.target = proxy
    wrap.wrap_method = 'NEAREST_SURFACEPOINT'
    wrap.offset = 0.007
    bpy.context.view_layer.objects.active = beanie
    beanie.select_set(True)
    bpy.ops.object.modifier_apply(modifier=wrap.name)

    def cut_z(world):
        forward = (world.y - cy) * face
        if forward > 0.01:
            return brow
        return ear + max(0.0, forward + 0.02) * 1.6

    bm = bmesh.new()
    bm.from_mesh(beanie.data)
    # Keep the shell closed. Only faces below the brim come off.
    kill = []
    for f in bm.faces:
        c = beanie.matrix_world @ f.calc_center_median()
        if c.z < cut_z(c):
            kill.append(f)
    bmesh.ops.delete(bm, geom=kill, context='FACES')
    loose = [v for v in bm.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context='VERTS')
    # Pull the open edge onto the brim so the hairline is a clean curve.
    inv_beanie = beanie.matrix_world.inverted()
    for v in bm.verts:
        if not v.is_boundary:
            continue
        w = beanie.matrix_world @ v.co
        w.z = cut_z(w)
        v.co = inv_beanie @ w
    for v in bm.verts:
        w = beanie.matrix_world @ v.co
        ang = math.atan2(w.y - cy, w.x - cx)
        rib = 0.0016 * math.sin(ang * 28.0)
        radial = w - beanie.matrix_world @ beanie.location
        radial.z = 0.0
        if radial.length > 1e-5:
            radial.normalize()
            v.co = beanie.matrix_world.inverted() @ (w + radial * rib)
    bm.to_mesh(beanie.data)
    bm.free()
    beanie.data.update()
    bpy.data.objects.remove(proxy, do_unlink=True)

    knit = knit_image()
    knit.filepath_raw = os.path.join(WORK, 'beanie_knit.png')
    knit.file_format = 'PNG'
    knit.save()
    mat = bpy.data.materials.new('beanie')
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
    tex = mat.node_tree.nodes.new('ShaderNodeTexImage')
    tex.image = knit
    mat.node_tree.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.9
    beanie.data.materials.clear()
    beanie.data.materials.append(mat)

    # Skin to the head so the cap follows idle/walk without inheriting bone-parent axes.
    # Body verts live in armature space (centimetres). Put the cap in that same space.
    bpy.context.view_layer.update()
    mw = beanie.matrix_world.copy()
    inv = arm.matrix_world.inverted()
    for v in beanie.data.vertices:
        v.co = inv @ (mw @ v.co)
    beanie.matrix_world = arm.matrix_world.copy()
    beanie.parent = arm
    beanie.matrix_parent_inverse = arm.matrix_world.inverted()
    mod = beanie.modifiers.new('Armature', 'ARMATURE')
    mod.object = arm
    vg = beanie.vertex_groups.new(name='Bip01 Head')
    vg.add(list(range(len(beanie.data.vertices))), 1.0, 'REPLACE')
    bpy.context.view_layer.update()
    zs = [(beanie.matrix_world @ v.co).z for v in beanie.data.vertices]
    xs = [(beanie.matrix_world @ v.co).x for v in beanie.data.vertices]
    print('  beanie z', round(min(zs), 3), round(max(zs), 3), 'x', round(min(xs), 3), round(max(xs), 3), 'face', face)


def decimate_lod(mesh, ratio=0.48):
    mod = mesh.modifiers.new('lod', 'DECIMATE')
    mod.ratio = ratio
    mod.use_collapse_triangulate = True
    bpy.context.view_layer.objects.active = mesh
    mesh.select_set(True)
    bpy.ops.object.modifier_apply(modifier=mod.name)


def build_one(spec):
    print('BUILD', spec['id'])
    clear()
    paths = prep_textures(spec)
    clear()
    arm, mesh, original = import_avatar(spec)
    if spec['recolor'] == 'player':
        paint_player_from_mesh(mesh, paths['body'])
    # materials
    mesh.data.materials.clear()
    for name, color, normal, alpha in [
        ('skin', paths['head'], paths['head_n'], False),
        ('eyes', paths['head'], paths['head_n'], False),
        ('hair', paths['hair'] or paths['head'], None, bool(paths['hair'])),
        ('cloth', paths['jacket'] or paths['body'], paths['cloth_n'], False),
        ('pants', paths['body'], paths['cloth_n'], False),
        ('shirt', paths['body'], paths['cloth_n'], False),
        ('tie', paths['tie'] or paths['body'], paths['cloth_n'], False),
        ('skin', paths['body'], paths['body_n'], False),
        ('leather', paths['body'], paths['cloth_n'], False),
        ('beanie', paths['body'], paths['cloth_n'], False),
    ]:
        mesh.data.materials.append(make_mat(name, color, normal, alpha))
    classify_and_assign(mesh, paths, spec['recolor'] == 'detective', original)
    if paths.get('beanie'):
        hide_hair(mesh, arm)
        add_beanie(arm, mesh)
    bake_anims(arm, spec['sex'])
    # drop unused images
    lod0 = os.path.join(OUT, spec['out'] + '.glb')
    export_glb(lod0, arm)
    tris = sum(len(p.vertices) - 2 for p in mesh.data.polygons)
    print('  lod0 tris', tris, '->', lod0)
    decimate_lod(mesh, 0.48)
    lod1 = os.path.join(OUT, spec['out'] + '_lod1.glb')
    export_glb(lod1, arm)
    tris1 = sum(len(p.vertices) - 2 for p in mesh.data.polygons)
    print('  lod1 tris', tris1, '->', lod1)


def main():
    only = argv[2] if len(argv) > 2 else None
    for spec in CAST:
        if only and spec['out'] != only and spec['id'] != only:
            continue
        build_one(spec)
    print('DONE')


if __name__ == '__main__':
    main()
