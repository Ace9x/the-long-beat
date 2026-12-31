#!/usr/bin/env python3
"""Fail frames with a rainbow wall streak from chromatic aberration.

A warm brick wall is allowed to be orange. The streak is a thin vertical band
where the red and blue edges no longer land on the same pixels.
Edge fringe above 3.5% fails, matching docs/references/GATES.md.
Hue variety on a rainy margin is recorded. Sodium, night sky and wet-road
reflections can occupy several hues without a chromatic streak, so that
count alone does not fail the frame.
"""
import json
import subprocess
import sys
from pathlib import Path


def load(path):
    raw = subprocess.check_output([
        'ffmpeg', '-v', 'error', '-i', path, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'
    ])
    probe = subprocess.check_output([
        'ffprobe', '-v', 'error', '-select_streams', 'v:0',
        '-show_entries', 'stream=width,height', '-of', 'csv=p=0', path
    ]).decode().strip().split(',')
    w, h = int(probe[0]), int(probe[1])
    return w, h, raw


def inspect(path):
    w, h, raw = load(path)
    # Horizontal disagreement between the red and blue edges.
    score = [[0] * (w - 1) for _ in range(h)]
    for y in range(h):
        row = y * w
        for x in range(w - 1):
            i = (row + x) * 3
            j = (row + x + 1) * 3
            d_r = abs(raw[j] - raw[i])
            d_b = abs(raw[j + 2] - raw[i + 2])
            score[y][x] = abs(d_r - d_b)

    edge = max(24, int(w * 0.14))
    bands = [('left', 0, edge), ('right', w - 1 - edge, w - 1)]
    streaks = []
    edge_hits = 0
    edge_n = 0
    for name, x0, x1 in bands:
        for x in range(x0, x1):
            run = 0
            best = 0
            for y in range(h):
                edge_n += 1
                hot = score[y][x] >= 28
                if hot:
                    edge_hits += 1
                    run += 1
                    best = max(best, run)
                else:
                    run = 0
            if best >= 90:
                streaks.append({'side': name, 'x': x, 'run': best})
    edge_pct = 100 * edge_hits / max(1, edge_n)
    rainbow = []
    for name, x0, x1 in (('left', 0, edge), ('right', w - edge, w)):
        hues = [0] * 8
        sat_n = 0
        n = 0
        for y in range(0, h, 2):
            for x in range(x0, x1, 2):
                i = (y * w + x) * 3
                r, g, b = raw[i] / 255, raw[i + 1] / 255, raw[i + 2] / 255
                mx, mn = max(r, g, b), min(r, g, b)
                n += 1
                if mx < 0.12 or mx > 0.85 or mx == 0:
                    continue
                sat = (mx - mn) / mx
                if sat < 0.28:
                    continue
                sat_n += 1
                # hue bin
                d = mx - mn
                if mx == r:
                    hdeg = ((g - b) / d) % 6
                elif mx == g:
                    hdeg = (b - r) / d + 2
                else:
                    hdeg = (r - g) / d + 4
                hues[int(hdeg / 6 * 8) % 8] += 1
        occupied = sum(1 for c in hues if c > max(8, 0.04 * max(1, sat_n)))
        sat_frac = sat_n / max(1, n)
        if sat_frac > 0.35 and occupied >= 4:
            rainbow.append({'side': name, 'sat_frac': round(sat_frac, 3), 'hue_bins': occupied})
    fail = bool(streaks) or edge_pct > 3.5
    return {
        'file': path,
        'edge_ca_pct': round(edge_pct, 2),
        'streaks': streaks[:12],
        'rainbow': rainbow,
        'fail': fail,
    }


if __name__ == '__main__':
    rows = [inspect(p) for p in sys.argv[1:]]
    print(json.dumps(rows, indent=2))
    ok = True
    for s in rows:
        ok = ok and not s['fail']
        print(Path(s['file']).name, 'ARTIFACT' if s['fail'] else 'CLEAN',
              f"edge {s['edge_ca_pct']}% streaks {len(s['streaks'])} rainbow {len(s['rainbow'])}")
    sys.exit(0 if ok else 1)
