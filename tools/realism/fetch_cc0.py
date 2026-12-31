#!/usr/bin/env python3
"""Download CC0 PBR maps and a few Poly Haven models for the realism street assets."""
import os
import urllib.request
import zipfile

SRC = os.environ.get("REALISM_SRC", "/tmp/realism-src")
UA = {"User-Agent": "TheLongBeatAssetCrew/1.0 (CC0 asset fetch)"}

PH_TEX = [
    "red_bricks_04",
    "red_brick_03",
    "brown_brick_02",
    "painted_worn_brick",
    "yellow_bricks",
    "sandstone_blocks_05",
    "large_sandstone_blocks_01",
    "plaster_brick_01",
    "asphalt_04",
    "asphalt_02",
    "concrete_pavement",
    "pavement_03",
    "dirty_concrete",
    "concrete_wall_008",
    "rusty_metal_02",
    "rusty_metal_shutter",
    "metal_plate",
    "brick_wall_001",
]
PH_MAPS = [
    ("diff", "Diffuse"),
    ("nor_gl", "nor_gl"),
    ("rough", "Rough"),
    ("ao", "AO"),
]
PH_MODELS = [
    "fire_hydrant",
    "trashbag",
    "water_manhole_cover",
    "exterior_aircon_unit",
    "metal_trash_can",
    "concrete_road_barrier",
]
ACG = [
    "Asphalt025C_1K-JPG",
    "Asphalt031_1K-JPG",
    "Concrete034_1K-JPG",
    "PavingStones036_1K-JPG",
    "Bricks085_1K-JPG",
    "Road012A_1K-JPG",
]


def fetch(url, dest):
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    if os.path.exists(dest) and os.path.getsize(dest) > 1000:
        print("have", dest)
        return True
    print("get", url)
    req = urllib.request.Request(url, headers=UA)
    try:
        with urllib.request.urlopen(req, timeout=120) as r, open(dest, "wb") as f:
            f.write(r.read())
        print("  ->", dest, os.path.getsize(dest))
        return True
    except Exception as e:
        print("  FAIL", url, e)
        if os.path.exists(dest):
            os.remove(dest)
        return False


def ph_tex(name):
    for short, _kind in PH_MAPS:
        url = f"https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/{name}/{name}_{short}_1k.jpg"
        dest = os.path.join(SRC, "tex", name, f"{name}_{short}_1k.jpg")
        fetch(url, dest)


def ph_model(name):
    base = f"https://dl.polyhaven.org/file/ph-assets/Models"
    gltf = f"{base}/gltf/1k/{name}/{name}_1k.gltf"
    dest_dir = os.path.join(SRC, "models", name)
    gltf_path = os.path.join(dest_dir, f"{name}_1k.gltf")
    if not fetch(gltf, gltf_path):
        return
    # Pull the .bin and 1k textures referenced by the glTF.
    import json
    data = json.load(open(gltf_path))
    for buf in data.get("buffers", []):
        uri = buf.get("uri")
        if uri and not uri.startswith("data:"):
            fetch(f"{base}/gltf/1k/{name}/{uri}", os.path.join(dest_dir, uri))
    for img in data.get("images", []):
        uri = img.get("uri")
        if uri and not uri.startswith("data:"):
            fetch(f"{base}/jpg/1k/{name}/{uri}", os.path.join(dest_dir, uri))


def acg(name):
    url = f"https://ambientcg.com/get?file={name}.zip"
    zpath = os.path.join(SRC, "ambientcg", f"{name}.zip")
    if not fetch(url, zpath):
        return
    out = os.path.join(SRC, "ambientcg", name)
    os.makedirs(out, exist_ok=True)
    with zipfile.ZipFile(zpath) as z:
        z.extractall(out)
    print("extracted", out, os.listdir(out)[:12])


def main():
    os.makedirs(SRC, exist_ok=True)
    for t in PH_TEX:
        ph_tex(t)
    for m in PH_MODELS:
        ph_model(m)
    for a in ACG:
        acg(a)
    print("done")


if __name__ == "__main__":
    main()
