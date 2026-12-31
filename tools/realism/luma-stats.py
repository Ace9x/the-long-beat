#!/usr/bin/env python3
"""Night-shot gates: glare, warmth, saturation, near-black."""
import sys
from pathlib import Path
import subprocess, json

def stats(path):
    # Use ffmpeg to raw rgb
    raw = subprocess.check_output([
        'ffmpeg', '-v', 'error', '-i', path, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'
    ])
    n = len(raw) // 3
    over230 = 0
    near_black = 0
    sat_sum = 0.0
    r_sum = b_sum = 0
    lumas = []
    warm = 0
    # glare patches: 8-connected components of luma>230, report largest
    # decode dimensions via ffprobe
    probe = subprocess.check_output([
        'ffprobe', '-v', 'error', '-select_streams', 'v:0',
        '-show_entries', 'stream=width,height', '-of', 'csv=p=0', path
    ]).decode().strip().split(',')
    w, h = int(probe[0]), int(probe[1])
    hot = bytearray(w * h)
    for i in range(n):
        r, g, b = raw[i*3], raw[i*3+1], raw[i*3+2]
        luma = 0.2126 * r + 0.7152 * g + 0.0722 * b
        mx, mn = max(r, g, b), min(r, g, b)
        sat = 0 if mx == 0 else (mx - mn) / mx
        sat_sum += sat
        r_sum += r; b_sum += b
        lumas.append(luma)
        if r > b + 12:
            warm += 1
        if luma > 230: 
            over230 += 1
            hot[i] = 1
        if luma < 16:
            near_black += 1
    # largest glare patch
    seen = bytearray(w * h)
    largest = 0
    for i in range(w * h):
        if not hot[i] or seen[i]:
            continue
        stack = [i]
        seen[i] = 1
        size = 0
        while stack:
            j = stack.pop()
            size += 1
            x, y = j % w, j // w
            for nx, ny in ((x-1,y),(x+1,y),(x,y-1),(x,y+1)):
                if 0 <= nx < w and 0 <= ny < h:
                    k = ny * w + nx
                    if hot[k] and not seen[k]:
                        seen[k] = 1
                        stack.append(k)
        if size > largest:
            largest = size
    return {
        'file': path,
        'pct_luma_gt_230': round(100 * over230 / n, 2),
        'largest_glare_pct': round(100 * largest / n, 2),
        'warmth_R_minus_B': round((r_sum - b_sum) / n, 1),
        'saturation': round(sat_sum / n, 3),
        'pct_near_black': round(100 * near_black / n, 1),
        'median_luma': round(sorted(lumas)[n // 2], 1),
        'warm_pct': round(100 * warm / n, 1),
    }

if __name__ == '__main__':
    rows = [stats(p) for p in sys.argv[1:]]
    print(json.dumps(rows, indent=2))
    for s in rows:
        fails = []
        if s['pct_luma_gt_230'] > 3: fails.append('luma230')
        if s['largest_glare_pct'] > 1: fails.append('glare')
        if not (5 <= s['warmth_R_minus_B'] <= 30): fails.append('warmth')
        if s['saturation'] > 0.45: fails.append('sat')
        if not (15 <= s['pct_near_black'] <= 55): fails.append('black')
        if not (14 <= s['median_luma'] <= 50): fails.append('median')
        if not (10 <= s['warm_pct'] <= 38): fails.append('warm')
        print(Path(s['file']).name, 'PASS' if not fails else 'FAIL ' + ','.join(fails))
