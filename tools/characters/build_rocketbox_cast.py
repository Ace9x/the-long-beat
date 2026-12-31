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
        'id': 'Male_Adult_20', 'out': 'det_rocket_m', 'sex': 'm', 'role': 'player',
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
    # Changing colorspace after pixels are written also clears generated images, so set it first.
    if noncolor and img.colorspace_settings.name != 'Non-Color':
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


def blend_younger_head(arr):
    """Pull Male_Adult_07's younger, fuller face into Male_Adult_20 and keep 20's stubble."""
    young_path = find_tex('Male_Adult_07', '_head_color.tga')
    if not young_path:
        print('  younger head missing')
        return arr
    young = load_img(young_path, arr.shape[1])
    src = pixels(young)
    if src.shape != arr.shape:
        print('  younger head size mismatch', src.shape, arr.shape)
        return arr
    rgb = arr[..., :3]
    yrgb = src[..., :3]
    h, w = rgb.shape[:2]
    rows = np.arange(h)[:, None]
    cols = np.arange(w)[None, :]
    face = (rows > h * 0.56) & (rows < h * 0.84) & (cols > w * 0.34) & (cols < w * 0.66)
    skin = face & (rgb[..., 0] > 0.24) & (rgb[..., 0] > rgb[..., 1] * 1.01) & (lum(rgb) > 0.22)
    young_skin = skin & (yrgb[..., 0] > 0.24) & (lum(yrgb) > 0.22)
    # Keep the jaw and lip stubble from the fuller head.
    stubble = young_skin & (lum(rgb) < 0.38) & (rows < h * 0.70)
    mix = young_skin & ~stubble
    rgb[mix] = np.clip(rgb[mix] * 0.42 + yrgb[mix] * 0.58, 0, 1)
    arr[..., :3] = rgb
    print('  blended younger face', int(mix.sum()))
    return arr


def younger_player_face(arr):
    """Male_Adult_08 is the youngest full Rocketbox adult near 30. Soften leftover shade, keep the skin texture."""
    rgb = arr[..., :3]
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    skin = (r > 0.22) & (r > g * 1.01) & (g > b * 0.75) & ((r - b) > 0.04)
    if not np.any(skin):
        return arr
    L = lum(rgb)
    h, w = rgb.shape[:2]
    rows = np.arange(h)[:, None]
    cols = np.arange(w)[None, :]
    face = (rows > h * 0.28) & (rows < h * 0.72) & (cols > w * 0.28) & (cols < w * 0.72)
    lift = skin & (L > 0.20) & (L < 0.64)
    rgb[lift] = np.clip(rgb[lift] * 1.04 + 0.012, 0, 1)
    hollow = face & skin & (L > 0.16) & (L < 0.34)
    if np.any(hollow) and np.any(lift):
        fill = np.median(rgb[lift], axis=0)
        rgb[hollow] = np.clip(rgb[hollow] * 0.70 + fill * 0.30, 0, 1)
    # Light stubble along the jaw and upper lip. Keep it a shade, not a beard.
    jaw = skin & (rows > h * 0.30) & (rows < h * 0.52) & (cols > w * 0.34) & (cols < w * 0.66)
    lip = skin & (rows > h * 0.50) & (rows < h * 0.58) & (cols > w * 0.42) & (cols < w * 0.58)
    grain = ((np.arange(w)[None, :] * 3 + np.arange(h)[:, None] * 5) % 7) < 3
    stubble = (jaw | lip) & grain & (L > 0.22)
    if np.any(stubble):
        rgb[stubble] = np.clip(rgb[stubble] * 0.78 + np.array([0.16, 0.11, 0.09]) * 0.22, 0, 1)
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
    img.colorspace_settings.name = 'Non-Color'
    write_pixels(img, arr)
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
        # Body stays Male_Adult_20 (hoodie, jeans, sneakers). The head is Male_Adult_08.
        young_c = load_img(find_tex('Male_Adult_08', '_head_color.tga'))
        young_n = load_img(find_tex('Male_Adult_08', '_head_normal.tga'))
        young_n.pixels[0]
        young_n.colorspace_settings.name = 'Non-Color'
        write_pixels(young_c, younger_player_face(recolor_player_skin(pixels(young_c))))
        head_c = young_c
        head_n = young_n
        opac_path = find_tex('Male_Adult_08', '_opacity_color.tga')
        opac = load_img(opac_path) if opac_path else None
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


def make_mat(name, color_path, normal_path=None, alpha=False, roughness_path=None):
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
        nmap.inputs['Strength'].default_value = 0.95 if name == 'leather' else 1.0
        nt.links.new(ntex.outputs['Color'], nmap.inputs['Color'])
        nt.links.new(nmap.outputs['Normal'], bsdf.inputs['Normal'])
    if roughness_path:
        rtex = nt.nodes.new('ShaderNodeTexImage')
        rtex.image = bpy.data.images.load(roughness_path)
        rtex.image.colorspace_settings.name = 'Non-Color'
        nt.links.new(rtex.outputs['Color'], bsdf.inputs['Roughness'])
    else:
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
            # Local copies assume both rests match. After the idle bake the avatar rest
            # is arms-down, while the clip rest is still the A-pose, so match armature space.
            bones = sorted(dst.pose.bones, key=lambda b: len(b.parent_recursive))
            for pb in bones:
                sb = src.pose.bones.get(pb.name)
                if not sb:
                    continue
                pb.rotation_mode = 'QUATERNION'
                pb.matrix = sb.matrix.copy()
                bpy.context.view_layer.update()
            for pb in dst.pose.bones:
                pb.rotation_mode = 'QUATERNION'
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


def hair_slots(mesh):
    slots = set()
    for i, slot in enumerate(mesh.material_slots):
        name = (slot.material.name if slot.material else '').lower()
        if name == 'hair' or name.startswith('hair.') or 'opacity' in name:
            slots.add(i)
    if not slots:
        slots.add(2)
    return slots


def shrink_side_hair(mesh, arm):
    """Pull sculpted side hair in so the beanie covers the temples, not a hair shell."""
    head = arm.pose.bones.get('Bip01 Head')
    if head is None:
        return
    jaw = (arm.matrix_world @ head.head).z
    cx, cy, face, _jaw = face_axis(mesh, arm)
    skull = []
    for v in mesh.data.vertices:
        w = mesh.matrix_world @ v.co
        if w.z > jaw + 0.05 and abs(w.x - cx) < 0.05:
            skull.append(w)
    if not skull:
        return
    centre = sum(skull, skull[0].copy() * 0.0) / len(skull)
    target = mesh.matrix_world.inverted() @ centre
    moved = 0
    for v in mesh.data.vertices:
        w = mesh.matrix_world @ v.co
        if w.z < jaw + 0.055:
            continue
        forward = (w.y - cy) * face
        # Leave the face and the ears. Pull the temples and the crown hair in.
        if forward > 0.045 and w.z < jaw + 0.12:
            continue
        if abs(w.x - cx) < 0.055 and forward > 0.02:
            continue
        if abs(w.x - cx) > 0.048 or w.z > jaw + 0.12:
            v.co = target + (v.co - target) * 0.86
            moved += 1
    mesh.data.update()
    print('  shrunk side hair', moved)


def hide_hair(mesh, arm):
    """Collapse hair cards into the skull so the beanie covers a clean hairline."""
    head = arm.pose.bones.get('Bip01 Head')
    if head is None:
        return
    # Collapse toward the skull centre. The head bone sits at the jaw, and pulling hair there
    # leaves stretched cards across the temples.
    skull = []
    for v in mesh.data.vertices:
        w = mesh.matrix_world @ v.co
        if w.z > (arm.matrix_world @ head.head).z + 0.04:
            skull.append(w)
    if skull:
        centre = sum(skull, skull[0].copy() * 0.0) / len(skull)
    else:
        centre = arm.matrix_world @ head.head
    target = mesh.matrix_world.inverted() @ centre
    slots = hair_slots(mesh)
    moved = set()
    for poly in mesh.data.polygons:
        if poly.material_index not in slots:
            continue
        for vi in poly.vertices:
            if vi in moved:
                continue
            moved.add(vi)
            co = mesh.data.vertices[vi].co
            mesh.data.vertices[vi].co = target + (co - target) * 0.02
    mesh.data.update()
    print('  hid hair verts', len(moved), 'slots', sorted(slots))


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
    shade = 0.62 + 0.30 * rib + 0.08 * yarn
    base = hex_rgb('#38393D')
    arr = np.zeros((size, size, 4), dtype=np.float32)
    arr[..., 0] = np.clip(base[0] * shade, 0, 1)
    arr[..., 1] = np.clip(base[1] * shade, 0, 1)
    arr[..., 2] = np.clip(base[2] * shade, 0, 1)
    arr[..., 3] = 1
    img.colorspace_settings.name = 'sRGB'
    write_pixels(img, arr)
    nimg = bpy.data.images.new('beanie_knit_n', size, size, alpha=False)
    narr = np.zeros((size, size, 4), dtype=np.float32)
    narr[..., 0] = np.clip(0.5 + 0.22 * np.cos(xx * (2.0 * math.pi * 18.0 / size)), 0, 1)
    narr[..., 1] = np.clip(0.5 + 0.10 * np.cos(yy * (2.0 * math.pi * 42.0 / size)), 0, 1)
    narr[..., 2] = 0.92
    narr[..., 3] = 1
    nimg.colorspace_settings.name = 'Non-Color'
    write_pixels(nimg, narr)
    img['knit_n'] = nimg.name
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
    nose_z = jaw + 0.056
    nose_score = 0.0
    for v in mesh.data.vertices:
        co = mesh.matrix_world @ v.co
        if co.z < jaw + 0.04 or co.z > z1 - 0.02:
            continue
        score = abs(co.y - cy)
        if score > nose_score and abs(co.x - cx) < 0.03:
            nose_score = score
            nose_y = co.y
            nose_z = co.z
    face = 1.0 if nose_y >= cy else -1.0
    # Cover the brow hairline and the temples. The front edge stays above the lids.
    brow = nose_z + 0.068
    ear = jaw - 0.008
    crown = z1 + 0.018
    print('  beanie brow', round(brow, 3), 'ear', round(ear, 3), 'nose', round(nose_z, 3))

    # Head-only proxy so the shrinkwrap cannot grab the shoulders or the face below the brow.
    proxy = mesh.copy()
    proxy.data = mesh.data.copy()
    bpy.context.collection.objects.link(proxy)
    bm = bmesh.new()
    bm.from_mesh(proxy.data)
    drop = [v for v in bm.verts if (proxy.matrix_world @ v.co).z < brow - 0.01]
    bmesh.ops.delete(bm, geom=drop, context='VERTS')
    bm.to_mesh(proxy.data)
    bm.free()

    radius = max(x1 - x0, y1 - y0) * 0.58
    bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, radius=radius, location=(cx, cy, (ear + crown) * 0.5))
    beanie = bpy.context.active_object
    beanie.name = 'beanie'
    beanie.scale = ((x1 - x0) * 1.02 / max(radius, 1e-3), (y1 - y0) * 0.98 / max(radius, 1e-3), (crown - ear + 0.028) / max(radius * 2.0, 1e-3))
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)

    def cut_z(world):
        forward = (world.y - cy) * face
        # Front brim stays above the eyes. Sides drop over the temples and ears.
        t = float(np.clip((0.062 - forward) / 0.14, 0.0, 1.0))
        return brow - t * (brow - ear)

    bm = bmesh.new()
    bm.from_mesh(beanie.data)
    kill = []
    for f in bm.faces:
        c = beanie.matrix_world @ f.calc_center_median()
        if c.z < cut_z(c):
            kill.append(f)
    bmesh.ops.delete(bm, geom=kill, context='FACES')
    loose = [v for v in bm.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context='VERTS')
    inv_beanie = beanie.matrix_world.inverted()
    for v in bm.verts:
        if not v.is_boundary:
            continue
        w = beanie.matrix_world @ v.co
        w.z = cut_z(w)
        v.co = inv_beanie @ w
    bm.to_mesh(beanie.data)
    bm.free()
    beanie.data.update()

    wrap = beanie.modifiers.new('wrap', 'SHRINKWRAP')
    wrap.target = proxy
    wrap.wrap_method = 'NEAREST_SURFACEPOINT'
    wrap.offset = 0.012
    bpy.context.view_layer.objects.active = beanie
    beanie.select_set(True)
    bpy.ops.object.modifier_apply(modifier=wrap.name)

    bm = bmesh.new()
    bm.from_mesh(beanie.data)
    inv_beanie = beanie.matrix_world.inverted()
    # Shrinkwrap can drag the brim onto the lids. Put the edge back on the brow curve.
    for v in bm.verts:
        if not v.is_boundary:
            continue
        w = beanie.matrix_world @ v.co
        w.z = cut_z(w)
        v.co = inv_beanie @ w
    # Fold-up cuff: a short band rolled up from the brim. The lowest edge stays above the eyes.
    cuff_h = 0.030
    boundary = [e for e in bm.edges if e.is_boundary]
    if boundary:
        extruded = bmesh.ops.extrude_edge_only(bm, edges=boundary)
        lip = [g for g in extruded['geom'] if isinstance(g, bmesh.types.BMVert)]
        for v in lip:
            w = beanie.matrix_world @ v.co
            radial = w.copy()
            radial.x -= cx
            radial.y -= cy
            radial.z = 0.0
            if radial.length > 1e-5:
                radial.normalize()
            w = w + radial * 0.012
            w.z = w.z + cuff_h
            v.co = inv_beanie @ w
        rolled = bmesh.ops.extrude_edge_only(bm, edges=[e for e in bm.edges if e.is_boundary])
        fold = [g for g in rolled['geom'] if isinstance(g, bmesh.types.BMVert)]
        for v in fold:
            w = beanie.matrix_world @ v.co
            radial = w.copy()
            radial.x -= cx
            radial.y -= cy
            radial.z = 0.0
            if radial.length > 1e-5:
                radial.normalize()
            w = w + radial * 0.008
            w.z = w.z - cuff_h * 0.55
            v.co = inv_beanie @ w
    for v in bm.verts:
        w = beanie.matrix_world @ v.co
        ang = math.atan2(w.y - cy, w.x - cx)
        rib = 0.0018 * math.sin(ang * 42.0)
        radial = w.copy()
        radial.x -= cx
        radial.y -= cy
        radial.z = 0.0
        if radial.length > 1e-5:
            radial.normalize()
            v.co = inv_beanie @ (w + radial * rib)
    bm.to_mesh(beanie.data)
    bm.free()
    beanie.data.update()
    solid = beanie.modifiers.new('solid', 'SOLIDIFY')
    solid.thickness = 0.006
    solid.offset = 1.0
    beanie.data.name = 'beanie'
    bpy.context.view_layer.objects.active = beanie
    beanie.select_set(True)
    bpy.ops.object.modifier_apply(modifier=solid.name)
    bpy.data.objects.remove(proxy, do_unlink=True)

    knit = knit_image()
    knit_path = os.path.join(WORK, 'beanie_knit.png')
    save_png(knit, knit_path)
    knit_n = bpy.data.images.get('beanie_knit_n')
    knit_n_path = os.path.join(WORK, 'beanie_knit_n.png')
    if knit_n:
        save_png(knit_n, knit_n_path, True)
    # Saving can drop the generated datablock. Reload the PNG so the export keeps the knit.
    knit = bpy.data.images.load(knit_path)
    knit.colorspace_settings.name = 'sRGB'
    mat = bpy.data.materials.new('beanie')
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
    tex = mat.node_tree.nodes.new('ShaderNodeTexImage')
    tex.image = knit
    mat.node_tree.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    if knit_n and os.path.exists(knit_n_path):
        ntex = mat.node_tree.nodes.new('ShaderNodeTexImage')
        ntex.image = bpy.data.images.load(knit_n_path)
        ntex.image.colorspace_settings.name = 'Non-Color'
        nmap = mat.node_tree.nodes.new('ShaderNodeNormalMap')
        nmap.inputs['Strength'].default_value = 1.35
        mat.node_tree.links.new(ntex.outputs['Color'], nmap.inputs['Color'])
        mat.node_tree.links.new(nmap.outputs['Normal'], bsdf.inputs['Normal'])
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active = beanie
    beanie.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.02)
    bpy.ops.object.mode_set(mode='OBJECT')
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


def vert_weight(mesh, vi, keys):
    groups = {g.index: g.name for g in mesh.vertex_groups}
    best = 0.0
    for g in mesh.data.vertices[vi].groups:
        name = groups.get(g.group, '')
        if any(k in name for k in keys):
            best = max(best, g.weight)
    return best


def poly_weight(mesh, poly, keys):
    if not poly.vertices:
        return 0.0
    return max(vert_weight(mesh, vi, keys) for vi in poly.vertices)


def face_axis(mesh, arm):
    """Return (cx, cy, face) where face is +1 if the nose points toward +Y."""
    head = arm.pose.bones.get('Bip01 Head')
    hc = arm.matrix_world @ head.head
    jaw = hc.z
    x0, x1, y0, y1, z0, z1 = head_bounds(mesh, arm)
    cx = (x0 + x1) * 0.5
    cy = (y0 + y1) * 0.5
    # The nose is the face-height point farthest from the head bone. The back of the skull sits higher.
    nose_y = cy
    nose_score = 0.0
    for v in mesh.data.vertices:
        co = mesh.matrix_world @ v.co
        if co.z < jaw + 0.03 or co.z > jaw + 0.11:
            continue
        if abs(co.x - hc.x) > 0.028:
            continue
        score = abs(co.y - hc.y)
        if score > nose_score:
            nose_score = score
            nose_y = co.y
    face = 1.0 if nose_y >= hc.y else -1.0
    return cx, cy, face, jaw


def paint_hoodie_body(mesh, body_path):
    """Male_Adult_20 already wears a hoodie, jeans, and sneakers. Retint those islands."""
    img = bpy.data.images.load(body_path)
    arr = pixels(img)
    h, w = arr.shape[:2]
    masks = {k: np.zeros((h, w), dtype=bool) for k in ('pants', 'shoe', 'cloth', 'hand')}
    uv = mesh.data.uv_layers.active.data
    for poly in mesh.data.polygons:
        mat = mesh.material_slots[poly.material_index].material if mesh.material_slots else None
        name = (mat.name if mat else '').lower()
        if 'head' in name or 'opacity' in name:
            continue
        xs = [uv[li].uv.x * (w - 1) for li in poly.loop_indices]
        ys = [uv[li].uv.y * (h - 1) for li in poly.loop_indices]
        zs = [(mesh.matrix_world @ mesh.data.vertices[vi].co).z for vi in poly.vertices]
        # Shoe faces only. Foot weights also reach the jean cuff, and painting those off-white reads as a boot shaft.
        foot_w = poly_weight(mesh, poly, ('Foot', 'Toe'))
        calf_w = poly_weight(mesh, poly, ('Calf', 'Thigh'))
        zmid = sum(zs) / max(len(zs), 1)
        if foot_w > 0.28 and foot_w >= calf_w and zmid < 0.15:
            key = 'shoe'
        elif poly_weight(mesh, poly, ('Hand',)) > 0.35:
            key = 'hand'
        elif poly_weight(mesh, poly, ('Thigh', 'Calf')) > 0.28 or poly_weight(mesh, poly, ('Pelvis',)) > 0.45:
            key = 'pants'
        else:
            key = 'cloth'
        raster_poly(masks[key], xs, ys)
    for key in masks:
        masks[key] = dilate(masks[key], 5)
    rgb = arr[..., :3]
    L = lum(rgb)
    # Slightly above the turnaround hexes so the night grade still reads the denim.
    jeans = hex_rgb('#2C3C56')
    jeans_fade = hex_rgb('#4E5E74')
    shoe = hex_rgb('#D7CFC6')
    shoe_sole = hex_rgb('#8E867C')
    hoodie = hex_rgb('#6E6E70')
    hand_skin = hex_rgb('#B88978')

    def tint(mask, base, gain):
        if not np.any(mask):
            return
        shade = np.clip(L / gain, 0.42, 1.42)
        rgb[mask] = np.clip(base * shade[mask][:, None], 0, 1)

    shoes = masks['shoe'] & ~masks['hand']
    pants = masks['pants'] & ~masks['hand'] & ~shoes
    cloth = masks['cloth'] & ~masks['hand'] & ~pants & ~shoes
    tint(cloth, hoodie, 0.28)
    tint(pants, jeans, 0.34)
    hands_m = masks['hand']
    if np.any(hands_m):
        shade = np.clip(L / 0.42, 0.62, 1.18)
        rgb[hands_m] = np.clip(hand_skin * shade[hands_m][:, None], 0, 1)
    fade = pants & (L > 0.22)
    if np.any(fade):
        rgb[fade] = np.clip(rgb[fade] * 0.40 + jeans_fade * 0.60, 0, 1)
    # Off-white canvas lows, including the grey lace and tongue islands.
    if np.any(shoes):
        sole = shoes & (L < 0.14)
        upper = shoes & ~sole
        shade = np.clip(L / 0.22, 0.78, 1.16)
        rgb[upper] = np.clip(shoe * shade[upper][:, None], 0, 1)
        rgb[sole] = np.clip(shoe_sole * np.clip(L[sole] / 0.12, 0.72, 1.08)[:, None], 0, 1)
        # Grey tongue and lace islands sit inside the shoe mask and stayed slate.
        grey = shoes & (sat(rgb) < 0.08) & (lum(rgb) > 0.16) & (lum(rgb) < 0.62)
        if np.any(grey):
            rgb[grey] = np.clip(shoe * 0.92, 0, 1)
    # Scuff the canvas so it reads worn, not showroom white.
    if np.any(shoes):
        yy, xx = np.mgrid[0:h, 0:w]
        scuff = shoes & (((xx * 13 + yy * 7) % 17) < 2)
        rgb[scuff] = np.clip(rgb[scuff] * 0.88, 0, 1)
        # Canvas weave and a dirtier toe so the lows read worn, not molded plastic.
        weave = shoes & (((xx + yy * 3) % 5) == 0)
        rgb[weave] = np.clip(rgb[weave] * 0.94, 0, 1)
        dirty = shoes & (L < 0.20)
        rgb[dirty] = np.clip(rgb[dirty] * 0.90 + shoe_sole * 0.08, 0, 1)
    arr[..., :3] = rgb
    write_pixels(img, arr)
    save_png(img, body_path)
    print('  painted hoodie', int(cloth.sum()), 'pants', int(pants.sum()), 'shoes', int(shoes.sum()))


def slim_sneakers(mesh):
    """Turn the athletic shoe into a worn canvas low-top with a slim sole. Keep the toe length."""
    moved = 0
    inv = mesh.matrix_world.inverted()
    for side in ('L', 'R'):
        foot_idxs = [v.index for v in mesh.data.vertices if vert_weight(mesh, v.index, (f'{side} Foot', f'{side} Toe')) > 0.18]
        if not foot_idxs:
            continue
        zs = [(mesh.matrix_world @ mesh.data.vertices[i].co).z for i in foot_idxs]
        zmin = min(zs)
        cx = sum((mesh.matrix_world @ mesh.data.vertices[i].co).x for i in foot_idxs) / len(foot_idxs)
        cy = sum((mesh.matrix_world @ mesh.data.vertices[i].co).y for i in foot_idxs) / len(foot_idxs)
        # High-top shaft verts are often calf-weighted. Pull those in with the shoe.
        idxs = list(foot_idxs)
        for v in mesh.data.vertices:
            if v.index in idxs:
                continue
            w = mesh.matrix_world @ v.co
            if w.z > zmin + 0.16 or w.z < zmin - 0.01:
                continue
            if (w.x - cx) ** 2 + (w.y - cy) ** 2 > 0.14 ** 2:
                continue
            if vert_weight(mesh, v.index, (f'{side} Calf',)) < 0.20:
                continue
            idxs.append(v.index)
        collar = zmin + 0.036
        sole_top = zmin + 0.012
        for i in idxs:
            w = mesh.matrix_world @ mesh.data.vertices[i].co
            # Drop the ankle collar so the shoe reads as a low-top, not a boot.
            if w.z > collar:
                w.z = collar + (w.z - collar) * 0.08
            # Keep a visible sole so the shoe meets the pavement. Leave the toe box length alone.
            if w.z < sole_top:
                w.z = zmin + (w.z - zmin) * 0.55
            w.x = cx + (w.x - cx) * 0.84
            w.y = cy + (w.y - cy) * 0.97
            mesh.data.vertices[i].co = inv @ w
            moved += 1
        # Let the jean cuff sit just over the low collar. Keep the denim, do not stretch a white shaft.
        for v in mesh.data.vertices:
            if vert_weight(mesh, v.index, (f'{side} Calf',)) < 0.40:
                continue
            if vert_weight(mesh, v.index, (f'{side} Foot', f'{side} Toe')) > 0.45:
                continue
            w = mesh.matrix_world @ v.co
            if collar - 0.01 < w.z < collar + 0.08:
                w.z = collar - 0.004 + (w.z - collar) * 0.55
                mesh.data.vertices[v.index].co = inv @ w
    mesh.data.update()
    zs = []
    for v in mesh.data.vertices:
        if vert_weight(mesh, v.index, ('Foot', 'Toe')) > 0.22:
            zs.append((mesh.matrix_world @ v.co).z)
    print('  slimmed sneaker verts', moved, 'shoe z', round(min(zs), 3) if zs else None, round(max(zs), 3) if zs else None)


def _hash_noise(xx, yy, seed):
    n = np.sin(xx * 127.1 + yy * 311.7 + seed * 74.7) * 43758.5453
    return n - np.floor(n)


def _value_noise(xx, yy, scale, seed):
    x = xx / scale
    y = yy / scale
    x0 = np.floor(x)
    y0 = np.floor(y)
    fx = x - x0
    fy = y - y0
    fx = fx * fx * (3.0 - 2.0 * fx)
    fy = fy * fy * (3.0 - 2.0 * fy)
    n00 = _hash_noise(x0, y0, seed)
    n10 = _hash_noise(x0 + 1.0, y0, seed)
    n01 = _hash_noise(x0, y0 + 1.0, seed)
    n11 = _hash_noise(x0 + 1.0, y0 + 1.0, seed)
    nx0 = n00 * (1.0 - fx) + n10 * fx
    nx1 = n01 * (1.0 - fx) + n11 * fx
    return nx0 * (1.0 - fy) + nx1 * fy


def _draw_crease(crease, x0, y0, x1, y1, width, amp):
    """Soft valley along one worn fold. Sparse lines, not a repeating lattice."""
    h, w = crease.shape
    steps = int(max(abs(x1 - x0), abs(y1 - y0))) + 1
    for i in range(steps):
        t = i / max(steps - 1, 1)
        x = x0 + (x1 - x0) * t
        y = y0 + (y1 - y0) * t
        rad = int(width) + 2
        ix, iy = int(x), int(y)
        for oy in range(-rad, rad + 1):
            yy = iy + oy
            if yy < 0 or yy >= h:
                continue
            for ox in range(-rad, rad + 1):
                xx = ix + ox
                if xx < 0 or xx >= w:
                    continue
                d = math.hypot(ox, oy) / max(width, 0.5)
                if d < 1.6:
                    crease[yy, xx] = max(crease[yy, xx], amp * math.exp(-d * d * 1.8))


def leather_maps(outdir, size=1024):
    """Worn hide: fine grain, a few crease valleys, and roughness that dulls in the folds."""
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    grain = _value_noise(xx, yy, 3.2, 1.7)
    blotch = _value_noise(xx, yy, 54.0, 4.2)
    crease = np.zeros((size, size), dtype=np.float32)
    rng = np.random.RandomState(1985)
    for i in range(22):
        x0 = float(rng.uniform(0, size))
        y0 = float(rng.uniform(0, size))
        ang = float(rng.uniform(0, math.pi))
        length = float(rng.uniform(70, 220))
        bend = float(rng.uniform(-0.6, 0.6))
        x1 = x0 + math.cos(ang) * length
        y1 = y0 + math.sin(ang) * length
        # one elbow so the fold is not a ruler line
        mx = (x0 + x1) * 0.5 + math.cos(ang + 1.2) * bend * 40.0
        my = (y0 + y1) * 0.5 + math.sin(ang + 1.2) * bend * 40.0
        width = float(rng.uniform(1.4, 3.2))
        amp = float(rng.uniform(0.35, 0.85))
        _draw_crease(crease, x0, y0, mx, my, width, amp)
        _draw_crease(crease, mx, my, x1, y1, width, amp)
    crease = np.clip(crease * 1.25, 0.0, 1.0)
    wear = np.clip(0.56 + 0.12 * blotch + 0.07 * grain - 0.24 * crease, 0.0, 1.0)

    # Darker, warmer hide so the jacket separates from the grey hoodie under sodium light.
    base = hex_rgb('#4A3A32')
    hi = hex_rgb('#6A5648')
    dark = hex_rgb('#2C221C')
    albedo = np.zeros((size, size, 4), dtype=np.float32)
    mix = wear[..., None]
    albedo[..., :3] = np.clip(dark * (1.0 - mix) + base * mix, 0, 1)
    lit = wear > 0.62
    albedo[lit, :3] = np.clip(albedo[lit, :3] * 0.78 + hi * 0.22, 0, 1)
    scuff = (_value_noise(xx, yy, 18.0, 8.1) > 0.78) & (grain > 0.55)
    albedo[scuff, :3] = np.clip(albedo[scuff, :3] * 0.82 + hi * 0.18, 0, 1)
    albedo[..., :3] = np.clip(albedo[..., :3] * (0.96 + 0.06 * grain[..., None]), 0, 1)
    albedo[..., 3] = 1

    height = crease * 0.85 + (grain - 0.5) * 0.10
    dx = np.gradient(height, axis=1)
    dy = np.gradient(height, axis=0)
    n = np.zeros((size, size, 4), dtype=np.float32)
    n[..., 0] = np.clip(0.5 + dx * 1.55, 0, 1)
    n[..., 1] = np.clip(0.5 + dy * 1.55, 0, 1)
    n[..., 2] = np.clip(0.96 - crease * 0.10, 0, 1)
    n[..., 3] = 1

    rough = np.zeros((size, size, 4), dtype=np.float32)
    r = np.clip(0.36 + 0.30 * crease - 0.10 * wear + 0.04 * (1.0 - grain), 0.22, 0.72)
    rough[..., 0] = r
    rough[..., 1] = r
    rough[..., 2] = r
    rough[..., 3] = 1

    os.makedirs(outdir, exist_ok=True)
    paths = {}
    for key, arr, noncolor in (
        ('leather', albedo, False),
        ('leather_n', n, True),
        ('leather_r', rough, True),
    ):
        img = bpy.data.images.new(key, size, size, alpha=True)
        if noncolor:
            img.colorspace_settings.name = 'Non-Color'
        write_pixels(img, arr)
        path = os.path.join(outdir, key + '.png')
        save_png(img, path, noncolor)
        print('  wrote', key, 'mean', round(float(arr[..., :3].mean()), 3))
        paths[key] = path
    return paths


def copy_weights(src, dst):
    from mathutils.kdtree import KDTree
    kd = KDTree(len(src.data.vertices))
    for i, v in enumerate(src.data.vertices):
        kd.insert(src.matrix_world @ v.co, i)
    kd.balance()
    for vg in src.vertex_groups:
        if dst.vertex_groups.get(vg.name) is None:
            dst.vertex_groups.new(name=vg.name)
    src_groups = {g.index: g.name for g in src.vertex_groups}
    for v in dst.data.vertices:
        co = dst.matrix_world @ v.co
        _, idx, _ = kd.find(co)
        for g in src.data.vertices[idx].groups:
            name = src_groups.get(g.group)
            if not name:
                continue
            dst.vertex_groups[name].add([v.index], g.weight, 'REPLACE')


def skin_to_arm(obj, arm):
    bpy.context.view_layer.update()
    mw = obj.matrix_world.copy()
    inv = arm.matrix_world.inverted()
    for v in obj.data.vertices:
        v.co = inv @ (mw @ v.co)
    obj.matrix_world = arm.matrix_world.copy()
    obj.parent = arm
    obj.matrix_parent_inverse = arm.matrix_world.inverted()
    mod = obj.modifiers.new('Armature', 'ARMATURE')
    mod.object = arm


def _front_geom(bm, obj, cy, face):
    faces = []
    for f in bm.faces:
        c = obj.matrix_world @ f.calc_center_median()
        if (c.y - cy) * face > 0.01:
            faces.append(f)
    geom = []
    seen = set()
    for f in faces:
        for item in (f, *f.edges, *f.verts):
            if item not in seen:
                seen.add(item)
                geom.append(item)
    return geom


def strip_hoodie_under_jacket(mesh, arm):
    """Remove hoodie faces hidden by the jacket so the leather does not z-fight the sweatshirt."""
    import bmesh
    cx, cy, face, jaw = face_axis(mesh, arm)
    neck = arm.matrix_world @ arm.pose.bones['Bip01 Neck'].head
    hem_z = 1.005
    bm = bmesh.new()
    bm.from_mesh(mesh.data)
    bm.faces.ensure_lookup_table()
    drop = []
    for f in bm.faces:
        mat = mesh.material_slots[f.material_index].material if mesh.material_slots else None
        name = (mat.name if mat else '').lower()
        if name.split('.')[0] != 'shirt':
            continue
        poly = mesh.data.polygons[f.index]
        if poly_weight(mesh, poly, ('Hand', 'Foot', 'Toe', 'Thigh', 'Calf')) > 0.38:
            continue
        c = mesh.matrix_world @ f.calc_center_median()
        if c.z < hem_z or c.z > neck.z + 0.02:
            continue
        forward = (c.y - cy) * face
        # Grey hoodie stays visible in the open front and in the bunched hood.
        if forward > 0.012 and abs(c.x - cx) < 0.072 and c.z < neck.z - 0.01:
            continue
        if forward < -0.015 and c.z > neck.z - 0.05:
            continue
        drop.append(f)
    if drop:
        bmesh.ops.delete(bm, geom=drop, context='FACES')
    loose = [v for v in bm.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context='VERTS')
    bm.to_mesh(mesh.data)
    bm.free()
    mesh.data.update()
    print('  stripped hoodie faces', len(drop))
    # Sink the remaining front panel so the open jacket reads in front of the hoodie.
    inv = mesh.matrix_world.inverted()
    sunk = 0
    for v in mesh.data.vertices:
        w = mesh.matrix_world @ v.co
        if w.z < hem_z or w.z > neck.z:
            continue
        if (w.y - cy) * face < 0.01:
            continue
        if abs(w.x - cx) > 0.07:
            continue
        w.y = w.y - face * 0.004
        v.co = inv @ w
        sunk += 1
    mesh.data.update()
    print('  sank hoodie front', sunk)
    # Pull whatever hoodie remains under the shell in toward the spine.
    pulled = 0
    for v in mesh.data.vertices:
        w = mesh.matrix_world @ v.co
        if w.z < hem_z - 0.01 or w.z > neck.z + 0.01:
            continue
        if vert_weight(mesh, v.index, ('Head', 'Hand')) > 0.35:
            continue
        forward = (w.y - cy) * face
        if forward < -0.02 and w.z > neck.z - 0.06:
            continue
        # Leave the open-front panel where it is so the grey hoodie shows in the zip gap.
        if forward > 0.015 and abs(w.x - cx) < 0.085:
            continue
        w.x = cx + (w.x - cx) * 0.92
        w.y = cy + (w.y - cy) * 0.88
        v.co = inv @ w
        pulled += 1
    mesh.data.update()
    print('  pulled hoodie under shell', pulled)


def tuck_under_jacket(mesh, arm):
    """Pull the hoodie torso and sleeves in so the leather shell sits outside them."""
    cx, cy, face, jaw = face_axis(mesh, arm)
    neck = arm.matrix_world @ arm.pose.bones['Bip01 Neck'].head
    inv = mesh.matrix_world.inverted()
    moved = 0
    for v in mesh.data.vertices:
        if vert_weight(mesh, v.index, ('Head', 'Hand', 'Foot', 'Toe', 'Thigh', 'Calf')) > 0.40:
            continue
        w = mesh.matrix_world @ v.co
        if w.z < 0.97 or w.z > neck.z + 0.03:
            continue
        forward = (w.y - cy) * face
        # Keep the hood and the panel that shows through the open zip.
        if forward > 0.02 and abs(w.x - cx) < 0.09 and w.z < neck.z - 0.01:
            continue
        # Keep the hood. Shrink the chest, back, and sleeves under the jacket.
        sleeve = vert_weight(mesh, v.index, ('UpperArm', 'Forearm')) > 0.28
        scale = 0.80 if sleeve else 0.82
        w.x = cx + (w.x - cx) * scale
        w.y = cy + (w.y - cy) * scale
        v.co = inv @ w
        moved += 1
    mesh.data.update()
    print('  tucked hoodie verts', moved)


def seat_sleeves(jacket, arm):
    """Pull inflated sleeves back toward the arm so they meet the torso instead of hanging off the hips."""
    inv = jacket.matrix_world.inverted()
    moved = 0
    for side, sign in (('L', 1.0), ('R', -1.0)):
        shoulder = arm.matrix_world @ arm.pose.bones[f'Bip01 {side} UpperArm'].head
        elbow = arm.matrix_world @ arm.pose.bones[f'Bip01 {side} Forearm'].head
        wrist = arm.matrix_world @ arm.pose.bones[f'Bip01 {side} Hand'].head
        for v in jacket.data.vertices:
            if vert_weight(jacket, v.index, (f'{side} UpperArm', f'{side} Forearm')) < 0.32:
                continue
            w = jacket.matrix_world @ v.co
            # Closest point on the upper-arm or forearm segment.
            best = None
            best_d = 1e9
            for a, b in ((shoulder, elbow), (elbow, wrist)):
                ab = b - a
                t = max(0.0, min(1.0, (w - a).dot(ab) / max(ab.length_squared, 1e-8)))
                p = a + ab * t
                d = (w - p).length
                if d < best_d:
                    best_d = d
                    best = p
            if best is None or best_d < 0.045:
                continue
            radial = w - best
            w = best + radial * 0.82
            # Ease the inner sleeve toward the ribs so the gap at the hip closes.
            w.x = w.x - sign * 0.012
            v.co = inv @ w
            moved += 1
    jacket.data.update()
    print('  seated sleeve verts', moved)


def add_leather_jacket(arm, mesh, maps):
    """Open-zip waist jacket: collar, chest pocket, plain hem and cuffs, no bomber ribbing."""
    import bmesh
    cx, cy, face, jaw = face_axis(mesh, arm)
    neck = arm.matrix_world @ arm.pose.bones['Bip01 Neck'].head
    hem_z = 0.99

    jacket = mesh.copy()
    jacket.data = mesh.data.copy()
    jacket.name = 'leather_jacket'
    bpy.context.collection.objects.link(jacket)
    jacket.modifiers.clear()
    world = mesh.matrix_world.copy()
    jacket.parent = None
    jacket.matrix_world = world

    bm = bmesh.new()
    bm.from_mesh(jacket.data)
    bm.faces.ensure_lookup_table()
    drop = []
    for f in bm.faces:
        poly = jacket.data.polygons[f.index]
        mat = jacket.material_slots[poly.material_index].material if jacket.material_slots else None
        name = (mat.name if mat else '').lower()
        if 'head' in name or 'opacity' in name:
            drop.append(f)
            continue
        if poly_weight(jacket, poly, ('Foot', 'Toe', 'Thigh', 'Calf')) > 0.32:
            drop.append(f)
            continue
        if poly_weight(jacket, poly, ('Hand',)) > 0.72:
            drop.append(f)
            continue
        c = jacket.matrix_world @ f.calc_center_median()
        behind = (c.y - neck.y) * (-face)
        # Drop the hood. Keep the front chest so the jacket still covers the torso.
        if c.z > neck.z + 0.008 or (behind > 0.018 and c.z > neck.z - 0.025):
            drop.append(f)
            continue
        if c.z < hem_z - 0.04:
            drop.append(f)
    bmesh.ops.delete(bm, geom=drop, context='FACES')
    loose = [v for v in bm.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context='VERTS')

    # Clean waist hem.
    hem_geom = list(bm.faces) + list(bm.edges) + list(bm.verts)
    bmesh.ops.bisect_plane(
        bm, geom=hem_geom, dist=0.0001,
        plane_co=(cx, cy, hem_z), plane_no=(0.0, 0.0, 1.0),
        clear_inner=False, clear_outer=False,
    )
    below = [f for f in bm.faces if (jacket.matrix_world @ f.calc_center_median()).z < hem_z - 0.001]
    if below:
        bmesh.ops.delete(bm, geom=below, context='FACES')
    loose = [v for v in bm.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context='VERTS')

    # Smooth the hoodie folds so the shell reads as leather, not a quilted sweatshirt.
    bm.to_mesh(jacket.data)
    bm.free()
    jacket.data.update()
    smooth = jacket.modifiers.new('smooth', 'SMOOTH')
    smooth.factor = 0.55
    smooth.iterations = 8
    bpy.context.view_layer.objects.active = jacket
    jacket.select_set(True)
    bpy.ops.object.modifier_apply(modifier=smooth.name)

    bm = bmesh.new()
    bm.from_mesh(jacket.data)
    bm.normal_update()
    for v in bm.verts:
        v.co = v.co + v.normal * 0.028

    # Cut a centre seam on the front only, then open the panels. The back stays closed.
    bm.faces.ensure_lookup_table()
    front = _front_geom(bm, jacket, cy, face)
    if front:
        cut = bmesh.ops.bisect_plane(
            bm, geom=front, dist=0.0001,
            plane_co=(cx, cy, 0.0), plane_no=(1.0, 0.0, 0.0),
            clear_inner=False, clear_outer=False,
        )
        seam = []
        for e in cut.get('geom_cut', []):
            if not isinstance(e, bmesh.types.BMEdge):
                continue
            mid = jacket.matrix_world @ ((e.verts[0].co + e.verts[1].co) * 0.5)
            if (mid.y - cy) * face < 0.004:
                continue
            if mid.z < hem_z - 0.005 or mid.z > neck.z + 0.04:
                continue
            seam.append(e)
        if seam:
            bmesh.ops.split_edges(bm, edges=seam)
        print('  jacket seam edges', len(seam))

    inv_j = jacket.matrix_world.inverted()
    opened = 0
    for v in bm.verts:
        w = jacket.matrix_world @ v.co
        forward = (w.y - cy) * face
        if forward < 0.008 or w.z < hem_z - 0.002 or w.z > neck.z + 0.03:
            continue
        dist = abs(w.x - cx)
        if dist > 0.11:
            continue
        t = float(np.clip((w.z - hem_z) / max(0.18, neck.z - hem_z), 0.0, 1.0))
        fall = 1.0 - dist / 0.11
        half = (0.018 + 0.058 * (t ** 0.9)) * fall
        side = 1.0 if w.x >= cx else -1.0
        # Keep a small gap at the hem and a wider V at the chest.
        if dist < half:
            w.x = cx + side * half
            w.y = w.y + face * 0.004 * fall
            v.co = inv_j @ w
            opened += 1
    print('  jacket opened verts', opened)

    # The hoodie topology makes the split edge jagged. Ease each front boundary onto a clean V.
    bm.verts.ensure_lookup_table()
    for v in bm.verts:
        if not v.is_boundary:
            continue
        w = jacket.matrix_world @ v.co
        forward = (w.y - cy) * face
        if forward < 0.01 or w.z < hem_z + 0.01 or w.z > neck.z + 0.02:
            continue
        if abs(w.x - cx) > 0.12:
            continue
        t = float(np.clip((w.z - hem_z) / max(0.18, neck.z - hem_z), 0.0, 1.0))
        half = 0.018 + 0.058 * (t ** 0.9)
        side = 1.0 if w.x >= cx else -1.0
        w.x = cx + side * half
        v.co = inv_j @ w

    # Snap only the hem boundary to a straight waist. Moving every low vert made the open front spike.
    for v in bm.verts:
        if not v.is_boundary:
            continue
        w = jacket.matrix_world @ v.co
        if w.z < hem_z + 0.012 and abs(w.x - cx) > 0.02:
            w.z = hem_z
            v.co = inv_j @ w

    # Plain cuffs: ease the sleeve end toward one radius so the hoodie rib does not read as a bomber cuff.
    for bone in ('Bip01 L Hand', 'Bip01 R Hand'):
        hand = arm.matrix_world @ arm.pose.bones[bone].head
        forearm = arm.pose.bones.get(bone.replace('Hand', 'Forearm'))
        if forearm is None:
            continue
        axis = hand - (arm.matrix_world @ forearm.head)
        if axis.length < 1e-5:
            continue
        axis.normalize()
        cuff = []
        for v in bm.verts:
            w = jacket.matrix_world @ v.co
            if (w - hand).length < 0.075:
                cuff.append(v)
        if len(cuff) < 6:
            continue
        radii = []
        for v in cuff:
            w = jacket.matrix_world @ v.co
            radial = (w - hand) - axis * (w - hand).dot(axis)
            radii.append(radial.length)
        target = float(np.median(radii))
        for v in cuff:
            w = jacket.matrix_world @ v.co
            along = axis * (w - hand).dot(axis)
            radial = (w - hand) - along
            if radial.length > 1e-5:
                radial = radial.normalized() * (radial.length * 0.45 + target * 0.55)
            w = hand + along + radial
            v.co = inv_j @ w

    bm.normal_update()
    bm.to_mesh(jacket.data)
    bm.free()
    jacket.data.update()
    bpy.context.view_layer.objects.active = jacket
    jacket.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode='OBJECT')

    solid = jacket.modifiers.new('solid', 'SOLIDIFY')
    solid.thickness = 0.006
    solid.offset = 1.0
    bpy.context.view_layer.objects.active = jacket
    jacket.select_set(True)
    bpy.ops.object.modifier_apply(modifier=solid.name)

    # Solidify closes the shell, so the hem is no longer a boundary. Flatten the torso waist only.
    inv_hem = jacket.matrix_world.inverted()
    for v in jacket.data.vertices:
        w = jacket.matrix_world @ v.co
        if abs(w.x - cx) < 0.195 and hem_z - 0.01 < w.z < hem_z + 0.078:
            w.z = hem_z + max(0.0, w.z - (hem_z + 0.010)) * 0.08
            v.co = inv_hem @ w
    jacket.data.update()

    extras = [make_collar(arm, mesh, cx, cy, face, neck), make_pocket(jacket, cx, cy, face)]
    extras.extend(make_zip_teeth(jacket, cx, cy, face, hem_z, neck.z))
    for extra in extras:
        if extra is None:
            continue
        bpy.ops.object.select_all(action='DESELECT')
        extra.select_set(True)
        jacket.select_set(True)
        bpy.context.view_layer.objects.active = jacket
        bpy.ops.object.join()

    bpy.context.view_layer.objects.active = jacket
    jacket.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.02)
    bpy.ops.object.mode_set(mode='OBJECT')
    jacket.data.materials.clear()
    jacket.data.materials.append(make_mat('leather', maps['leather'], maps['leather_n'], roughness_path=maps['leather_r']))

    copy_weights(mesh, jacket)
    seat_sleeves(jacket, arm)
    skin_to_arm(jacket, arm)
    zs = [(jacket.matrix_world @ v.co).z for v in jacket.data.vertices]
    print('  jacket verts', len(jacket.data.vertices), 'faces', len(jacket.data.polygons), 'z', round(min(zs), 3), round(max(zs), 3))
    return jacket


def make_collar(arm, mesh, cx, cy, face, neck):
    """Folded leather collar that wraps the neck and opens at the zip."""
    import bmesh
    bm = bmesh.new()
    # Sweep from one front tip, around the back, to the other. Leave the zip open.
    start = 0.46
    end = math.tau - 0.46
    segs = 28
    stand = []
    fold = []
    for i in range(segs + 1):
        t = i / segs
        a = start + (end - start) * t
        # 0 at the back, 1 at either front tip.
        frontness = max(0.0, math.cos(a))
        radius = 0.074 + 0.010 * frontness
        x = cx + math.sin(a) * radius
        y = cy + face * math.cos(a) * radius
        z_top = neck.z + 0.018 - 0.012 * frontness
        stand.append(bm.verts.new((x, y, z_top)))
        # The fold lies on the chest at the front and sits closer at the nape.
        out = 0.026 + 0.048 * frontness
        drop = 0.030 + 0.062 * frontness
        fold.append(bm.verts.new((
            cx + math.sin(a) * (radius + out),
            cy + face * math.cos(a) * (radius + out * 0.85),
            z_top - drop,
        )))
    bm.verts.ensure_lookup_table()
    for i in range(segs):
        bm.faces.new((stand[i], stand[i + 1], fold[i + 1], fold[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh_data = bpy.data.meshes.new('collar')
    bm.to_mesh(mesh_data)
    bm.free()
    obj = bpy.data.objects.new('collar', mesh_data)
    bpy.context.collection.objects.link(obj)
    solid = obj.modifiers.new('solid', 'SOLIDIFY')
    solid.thickness = 0.005
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.modifier_apply(modifier=solid.name)
    zs = [(obj.matrix_world @ v.co).z for v in obj.data.vertices]
    print('  collar z', round(min(zs), 3), round(max(zs), 3))
    return obj


def make_pocket(jacket, cx, cy, face):
    """Chest pocket on the wearer's left, which is the viewer's right in the front view."""
    side = -1.0 if face > 0 else 1.0
    target = None
    best = 1e9
    want_x = cx + side * 0.090
    want_z = 1.28
    for v in jacket.data.vertices:
        w = jacket.matrix_world @ v.co
        forward = (w.y - cy) * face
        if forward < 0.025:
            continue
        d = (w.x - want_x) ** 2 + (w.z - want_z) ** 2
        if d < best:
            best = d
            target = w.copy()
    if target is None:
        print('  pocket skipped')
        return None
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(target.x, target.y + face * 0.010, target.z))
    pocket = bpy.context.active_object
    pocket.name = 'pocket'
    pocket.scale = (0.062, 0.008, 0.054)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(target.x, target.y + face * 0.014, target.z + 0.018))
    zipf = bpy.context.active_object
    zipf.scale = (0.048, 0.003, 0.004)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    bpy.ops.object.select_all(action='DESELECT')
    zipf.select_set(True)
    pocket.select_set(True)
    bpy.context.view_layer.objects.active = pocket
    bpy.ops.object.join()
    print('  pocket at', round(target.x, 3), round(target.y, 3), round(target.z, 3))
    return pocket


def make_zip_teeth(jacket, cx, cy, face, hem_z, neck_z):
    """Zip tapes along the open front so the gap reads as an open jacket."""
    teeth = []
    for side in (-1.0, 1.0):
        samples = []
        for v in jacket.data.vertices:
            w = jacket.matrix_world @ v.co
            if (w.y - cy) * face < 0.02:
                continue
            if w.z < hem_z + 0.01 or w.z > neck_z:
                continue
            if (w.x - cx) * side < 0.008:
                continue
            if abs(w.x - cx) > 0.08:
                continue
            samples.append(w)
        if len(samples) < 4:
            continue
        # Follow the opened edge in short bands so the tape tracks the V.
        z0 = min(p.z for p in samples)
        z1 = max(p.z for p in samples)
        bands = 7
        for b in range(bands):
            za = z0 + (z1 - z0) * b / bands
            zb = z0 + (z1 - z0) * (b + 1) / bands
            band = [p for p in samples if za - 0.004 <= p.z <= zb + 0.004]
            if len(band) < 2:
                continue
            band.sort(key=lambda p: abs(p.x - cx))
            edge = band[: max(2, len(band) // 5)]
            x = sum(p.x for p in edge) / len(edge)
            y = sum(p.y for p in edge) / len(edge)
            bpy.ops.mesh.primitive_cube_add(size=1.0, location=(x, y + face * 0.004, (za + zb) * 0.5))
            tape = bpy.context.active_object
            tape.name = 'zip'
            tape.scale = (0.007, 0.0032, max(0.012, (zb - za) * 0.52))
            bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
            teeth.append(tape)
    print('  zip tapes', len(teeth))
    return teeth



def classify_player(mesh, paths, original_index):
    """Weight-based slots for the hoodie body. The leather jacket is a separate mesh."""
    head_im = bpy.data.images.load(paths['head'])
    head_arr = pixels(head_im)
    uv = mesh.data.uv_layers.active.data
    slot = {'skin': 0, 'eyes': 1, 'hair': 2, 'cloth': 3, 'pants': 4, 'shirt': 5, 'tie': 6, 'skin_body': 7, 'leather': 8, 'beanie': 9, 'shoe': 10}
    counts = {k: 0 for k in slot}
    for poly in mesh.data.polygons:
        us = [uv[li].uv for li in poly.loop_indices]
        u = sum(p.x for p in us) / len(us)
        v = sum(p.y for p in us) / len(us)
        src = original_index[poly.index]
        if src == 'opacity':
            key = 'hair'
        elif src == 'head':
            c = sample(head_arr, u, v)
            if v < 0.32 and is_eye_pixel(c):
                key = 'eyes'
            else:
                key = 'skin'
        elif poly_weight(mesh, poly, ('Foot', 'Toe')) > 0.22:
            key = 'shoe' if 'shoe' in slot else 'cloth'
        elif poly_weight(mesh, poly, ('Thigh', 'Calf')) > 0.28 or poly_weight(mesh, poly, ('Pelvis',)) > 0.45:
            key = 'pants'
        elif poly_weight(mesh, poly, ('Hand',)) > 0.35:
            key = 'skin_body'
        else:
            key = 'shirt'
        poly.material_index = slot[key]
        counts[key] += 1
    print('  faces', counts)


def shrink_forehead_hair(mesh, arm):
    """Pull scalp hair in so the beanie covers the hairline instead of sitting on a hair shell."""
    head = arm.pose.bones.get('Bip01 Head')
    if head is None:
        return
    jaw = (arm.matrix_world @ head.head).z
    cx, cy, face, _jaw = face_axis(mesh, arm)
    target = mesh.matrix_world.inverted() @ (arm.matrix_world @ head.head)
    hair = set()
    for poly in mesh.data.polygons:
        mat = mesh.material_slots[poly.material_index].material if mesh.material_slots else None
        name = (mat.name if mat else '').lower()
        if 'opacity' in name or name == 'hair' or name.startswith('hair.'):
            hair.update(poly.vertices)
    moved = 0
    for vi in hair:
        v = mesh.data.vertices[vi]
        w = mesh.matrix_world @ v.co
        if w.z < jaw + 0.02:
            continue
        # Leave a little sideburn on the face. Everything else goes under the cap.
        forward = (w.y - cy) * face
        if forward > 0.07 and w.z < jaw + 0.10:
            v.co = target + (v.co - target) * 0.72
        else:
            v.co = target + (v.co - target) * 0.55
        moved += 1
    mesh.data.update()
    print('  shrunk hair verts', moved)


def material_origin(mesh):
    original = []
    for poly in mesh.data.polygons:
        mat = mesh.material_slots[poly.material_index].material if mesh.material_slots else None
        name = (mat.name if mat else '').lower()
        if 'opacity' in name:
            original.append('opacity')
        elif 'head' in name:
            original.append('head')
        else:
            original.append('body')
    return original


def swap_younger_head(arm, mesh):
    """Put Male_Adult_08's younger, full head on the Male_Adult_20 body."""
    import bmesh
    before = set(bpy.data.objects)
    fbx = os.path.join(SRC, 'Male_Adult_08', 'Export', 'Male_Adult_08_facial.fbx')
    bpy.ops.import_scene.fbx(filepath=fbx, automatic_bone_orientation=False)
    yarm = next(o for o in bpy.data.objects if o not in before and o.type == 'ARMATURE')
    ymesh = next(o for o in bpy.data.objects if o not in before and o.type == 'MESH')
    if ymesh.data.shape_keys:
        ymesh.shape_key_clear()
    align_to_anim_rest(yarm, ymesh, 'm')

    # Keep the younger head and its hair cards. Drop the shirt body.
    bm = bmesh.new()
    bm.from_mesh(ymesh.data)
    drop = []
    for f in bm.faces:
        mat = ymesh.material_slots[f.material_index].material if ymesh.material_slots else None
        name = (mat.name if mat else '').lower()
        if 'head' not in name and 'opacity' not in name:
            drop.append(f)
    bmesh.ops.delete(bm, geom=drop, context='FACES')
    loose = [v for v in bm.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context='VERTS')
    bm.to_mesh(ymesh.data)
    bm.free()
    ymesh.data.update()

    # Drop the older head from the player body.
    bm = bmesh.new()
    bm.from_mesh(mesh.data)
    drop = []
    for f in bm.faces:
        mat = mesh.material_slots[f.material_index].material if mesh.material_slots else None
        name = (mat.name if mat else '').lower()
        if 'head' in name or 'opacity' in name:
            drop.append(f)
    bmesh.ops.delete(bm, geom=drop, context='FACES')
    loose = [v for v in bm.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context='VERTS')
    bm.to_mesh(mesh.data)
    bm.free()
    mesh.data.update()

    # Match the younger head to the player neck. Jaw height is shared; width can differ a little.
    bpy.context.view_layer.update()
    src_neck = arm.matrix_world @ arm.pose.bones['Bip01 Neck'].head
    dst_neck = yarm.matrix_world @ yarm.pose.bones['Bip01 Neck'].head
    shift = src_neck - dst_neck
    inv = ymesh.matrix_world.inverted()
    for v in ymesh.data.vertices:
        w = ymesh.matrix_world @ v.co
        v.co = inv @ (w + shift)
    ymesh.data.update()

    bpy.ops.object.select_all(action='DESELECT')
    ymesh.select_set(True)
    mesh.select_set(True)
    bpy.context.view_layer.objects.active = mesh
    bpy.ops.object.join()
    mesh = bpy.context.view_layer.objects.active

    # The joined head keeps its own weights. Make sure the armature still drives it.
    if not any(m.type == 'ARMATURE' for m in mesh.modifiers):
        mod = mesh.modifiers.new('Armature', 'ARMATURE')
        mod.object = arm
    else:
        for m in mesh.modifiers:
            if m.type == 'ARMATURE':
                m.object = arm
    mesh.parent = arm

    for o in list(bpy.data.objects):
        if o not in before and o != mesh and o != arm:
            bpy.data.objects.remove(o, do_unlink=True)
    print('  swapped younger head', 'verts', len(mesh.data.vertices), 'mats', [s.material.name if s.material else None for s in mesh.material_slots])
    return mesh


def decimate_lod(mesh, ratio=0.48):
    # Decimate has to run on the rest mesh. An armature modifier in front of it warps the collapse.
    saved = []
    for m in list(mesh.modifiers):
        if m.type == 'ARMATURE':
            saved.append(m.object)
            mesh.modifiers.remove(m)
    mod = mesh.modifiers.new('lod', 'DECIMATE')
    mod.ratio = ratio
    mod.use_collapse_triangulate = True
    bpy.context.view_layer.objects.active = mesh
    mesh.select_set(True)
    bpy.ops.object.modifier_apply(modifier=mod.name)
    for arm in saved:
        back = mesh.modifiers.new('Armature', 'ARMATURE')
        back.object = arm


def build_one(spec):
    print('BUILD', spec['id'])
    clear()
    paths = prep_textures(spec)
    clear()
    arm, mesh, original = import_avatar(spec)
    jacket = None
    if spec['recolor'] == 'player':
        paint_hoodie_body(mesh, paths['body'])
        slim_sneakers(mesh)
        mesh = swap_younger_head(arm, mesh)
        original = material_origin(mesh)
        shrink_forehead_hair(mesh, arm)
        hide_hair(mesh, arm)
        shrink_side_hair(mesh, arm)
        maps = leather_maps(os.path.join(WORK, spec['out']))
        jacket = add_leather_jacket(arm, mesh, maps)
        tuck_under_jacket(mesh, arm)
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
        ('shoe', paths['body'], paths['cloth_n'], False),
    ]:
        mesh.data.materials.append(make_mat(name, color, normal, alpha))
    if spec['recolor'] == 'player':
        classify_player(mesh, paths, original)
        strip_hoodie_under_jacket(mesh, arm)
    else:
        classify_and_assign(mesh, paths, spec['recolor'] == 'detective', original)
    if paths.get('beanie'):
        hide_hair(mesh, arm)
        add_beanie(arm, mesh)
    if os.environ.get('ROCKET_PREVIEW') != '1':
        bake_anims(arm, spec['sex'])
    # drop unused images
    lod0 = os.path.join(OUT, spec['out'] + '.glb')
    export_glb(lod0, arm)
    tris = sum(len(p.vertices) - 2 for p in mesh.data.polygons)
    if jacket is not None:
        tris += sum(len(p.vertices) - 2 for p in jacket.data.polygons)
    print('  lod0 tris', tris, '->', lod0)
    if os.environ.get('ROCKET_PREVIEW') == '1':
        return
    decimate_lod(mesh, 0.48)
    if jacket is not None:
        decimate_lod(jacket, 0.62)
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
