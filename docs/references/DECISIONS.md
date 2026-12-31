# Technical decisions

Later passes start from this list. Change a line only by adding a new dated entry.

## 2026-12-31 — live map

- The playable comparison is the live grid night street, `?quality=high&map=grid`, not the isolated PR #2 block.
- Keep the warm sodium grade and rain. Highlight caps stay. Warm-share and saturation caps from the street test are dropped for this map.
- Chromatic aberration on the 1985 grade is off (`chroma: 0` in `src/core/post.js`). It drew a rainbow streak on the near wall of the onfoot and curb cameras.
- Street lamps light surfaces through the city-light patch in `src/render/citylight.js`. People also take a rim term from that patch.
- The comparison corner bakes lamp pools and contact shadows in `src/render/bakedcorner.js`. Live lamp shading stays on.
- 1985 props come from `public/models/nyc1985/`.
- Buildings and characters are separate crews. Integration lands on `cursor/live-map-realism-7b1f` and is shown on PR #4. Do not merge without the owner.
- Reference photographs in `frames/` are CC BY or CC BY-SA. Game screenshots are look targets only.
- Playtest capture is `tools/realism/playtest.mjs`. It replays the three poses and a 10-second walk, then runs the gates and the rainbow check.

## 2026-12-31 — reference board

- Night lighting is judged against `docs/references/board/board_01` through `board_14`. Licenses are in `board/SOURCES.md`.
- `board_01`–`board_13` set light, sodium colour, wetness and steam. They are later decades, so their cars and street furniture are not 1985 references.
- `board_14` is the period night check for sign colour and density. Its long exposure is not the exposure target.
- Game screenshots stay as links. Do not save copyrighted game frames in the repo.
- Sodium stays warm, and it pools on the road and lower walls. Upper walls fall off toward the dark, as in `board_13` and `board_01`.
- Steam near a lamp takes the sodium colour, as in `board_02` and `board_04`.
- A near storefront seen along the wall fades toward the dark surround so atlas colour does not stretch into a rainbow band.
- The artifact check fails a tall chromatic streak, or edge fringe above 3.5%. A rainy walk margin can show sodium, sky and wet-road colour in several hues. That hue count is recorded and does not fail the frame unless a streak or the fringe gate is also present.

## 2026-12-31 — mixed night light and wet road

- The live-map night grade is no longer a single sodium-brown wash. Sodium lamps stay near 2000K, and signals, tail lights, shop fluorescents and a cool blue sky keep their own colours.
- AgX tone mapping, bloom threshold 1.05, and a light rain haze replace the sepia grain and the speed-blur smear.
- Wet asphalt is mid-grey. Puddles cover a minority of the road, biased to the gutters, and carry the planar reflection. Damp road between them stays rougher. Sidewalks stay grey concrete slabs.
- Static lamp pools are baked into a world-space ground lightmap. Two to four shadowed spots stay live near the player. A cool rim and a contact shadow separate the player from the street.
- Highlight caps and the median slack in `gates.json` still apply.
