# Realism street test

This is an isolated opt-in look test. It does not change the playable game, menus, HUD, story, or quality presets.

## How to open it

```bash
npm install
npm run dev
```

Then open:

- Realistic look: http://localhost:5185/realism.html?look=real
- Current-look reconstruction: http://localhost:5185/realism.html?look=current

Cameras: `cam=onfoot`, `cam=curb`, `cam=drive`. Keys `1` `2` `3` switch cameras. `L` toggles the look.

The default game is still `index.html`. Low, Medium, and High in the playable build are unchanged.

## What this scene is

One rainy night block, built to stand in for a Long Beat street: brick tenements, wet asphalt, sodium lamps, parked period cars, and a few people from the existing cast. The current look rebuilds the prototype habits that hold the picture back: box buildings, painted window cards, primitive props, and a hot lamp pool. The realistic look swaps in Blender-built facades, CC0 street props, and the twelve techniques adapted to night rain.

## Techniques

| Technique | What the test does |
|---|---|
| Procedural noise | Road wear and puddle breakup; cloudy night sky |
| Normal maps | Asphalt, pavement, brick, and the CC0 props |
| Roughness maps | Same surfaces, with wet asphalt and puddles driven glossier |
| Ambient occlusion | GTAO on the test page. Texture AO maps were packed, but the road plane has no second UV set, so those maps are not sampled |
| HDRI sky | Poly Haven `cobblestone_street_night` lights the scene through PMREM. The visible sky stays a dark rainy dome so the HDRI street photo is not pasted overhead |
| Soft shadows | PCF shadows from the moon and the nearest lamps. Three.js r186 no longer keeps a separate soft-PCF mode |
| Planar reflection | Half-ish resolution mirror of the street, strongest in puddles and at grazing angles |
| Subsurface scattering | Cheap wrap light on the existing cast materials |
| Particles | Rain streaks, plus small splash points on the road |
| Volumetric light | Additive cones under the cobra lamps |
| Motion blur | Light directional blur on the drive camera only. The stills are parked, so the blur stays weak |
| Color grade | Night film grade, vignette, and grain, with bloom held back so lamps do not erase the street |

## Models and textures

Blender 5.2, headless, built the tenement modules and a period cobra-head lamp, then sat, scaled, and exported the CC0 props. `gltf-transform` compressed the results with Meshopt and WebP. Facades keep separate window, glass, and trim pieces. An earlier compress pass that joined those pieces flattened the buildings, so that pass is not used.

The realistic street is about 14 MB in `public/realism/`.

## Screenshots

Before shots are the live game (`?quality=high&map=grid`, rain, 22:24). After shots are the isolated realism cameras in `cameras.json`.

- On foot: `screenshots/realism/live_before_onfoot.png`, `screenshots/realism/real_onfoot.png`, `screenshots/realism/side_by_side_onfoot.png`
- Curb: `screenshots/realism/live_before_curb.png`, `screenshots/realism/real_curb.png`, `screenshots/realism/side_by_side_curb.png`
- Drive: `screenshots/realism/live_before_drive.png`, `screenshots/realism/real_drive.png`, `screenshots/realism/side_by_side_drive.png`

Measure with `python3 tools/realism/measure.py screenshots/realism/real_onfoot.png screenshots/realism/real_curb.png screenshots/realism/real_drive.png`.

Short comparison clip, assembled from those stills: `screenshots/realism/realism_street_compare.mp4`.

## What worked

- The difference is obvious on all three cameras. Brick, recessed windows, fire escapes, AC units, wet asphalt, and street furniture read as a night street. The current reconstruction stays flat, dark, and boxy.
- Wet reflections and lamp streaks show on the curb and drive cameras.
- The playable game path was left alone, including Low.

## What did not

- Nearby sodium lamps still blow out a patch of road. Wet specular plus bloom is easy to overdo.
- The tenements are better than painted boxes, but they are still simple modules. Windows are applied pieces, not a full photographed building.
- People are the existing MakeHuman cast. They are small in these frames, and the skin wrap is subtle.
- Lamp cones are visible only as a soft haze. They do not look like the rally clip's headlight beams.
- The phone booth is a modern CC0 booth, not a 1985 sidewalk enclosure. The trash can is a large metal bin, not the prototype's wire basket.
- The current-look page is a reconstruction of the prototype habits, not a capture of the live East New York map.

## Performance

This machine rendered the test in headless Chrome with SwiftShader. Over about two seconds the current look produced about 2 frames, and the realistic look produced about 1 frame in 14 seconds. Those numbers are software GL, not a GPU result. They do show that the realistic page is much heavier: extra reflection pass, GTAO, many facade pieces, and shadow-casting lamps.

Do not turn this look on for the Low preset. A city-wide version would need instancing, fewer shadow casters, and a real GPU check before it could sit on High.

## Tools and sources

- Blender 5.2 LTS, headless
- glTF Transform, Meshopt, Sharp, three.js r186, Vite, Playwright
- Poly Haven, CC0: `red_brick_03`, `painted_worn_brick`, `concrete_pavement`, `asphalt_02`, `concrete_wall_008`, `cobblestone_street_night`, metal trash can, modular fire escape, utility box, manhole, wooden crate, and the street-lamp textures used on the cobra lamp
- Grab3D Urban Street Kit, CC0: US fire hydrant, mailbox, parking meter, dumpster, park bench, newspaper stand, phone booth, wall AC, trash-bag pile, storm drain, bollard
- Existing game assets already in the repo: Grab3D 1980s cars and the MakeHuman cast
