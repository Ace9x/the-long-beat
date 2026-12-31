# Gates

`tools/realism/measure.py` scores the three pose frames. `tools/realism/artifacts.py` scores every pose and walk frame.

## Hard fails

- `pct_luma_gt_230` above 3
- `largest_glare_pct` above 1
- A tall thin chromatic streak on the left or right edge, or edge fringe above 3.5%
- A pose metric worse than the baseline in `gates.json` by more than the slack in that file

Warmth and saturation caps from the isolated street test do not apply to the live map. The later mixed-light pass keeps sodium lamps warm and lets signals, shops and the sky keep their own colours.

Median luma is recorded. A rise of more than 8 above the baseline fails, so a pass cannot buy brightness by blowing the street out.

## Baseline

The baseline is the last accepted PR #4 after-shot set:

| Shot | median | luma > 230 | largest glare |
|---|---:|---:|---:|
| onfoot | 41.9 | 0.44 | 0.27 |
| curb | 58.4 | 0.22 | 0.11 |
| drive | 53.3 | 0.34 | 0.18 |

Curb and drive already sit above the old median-50 line. The live-map rule is that those shots must not get brighter, and the highlight caps still hold.
