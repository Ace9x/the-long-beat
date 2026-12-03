# Credits & licenses

- **three.js** r186: MIT License, © three.js authors. https://github.com/mrdoob/three.js
- **Vite**: MIT License (build tool only).
- **Fonts** (in `public/fonts/`, from github.com/google/fonts):
  - Bungee, by David Jonathan Ross: SIL Open Font License 1.1
  - VT323, by Peter Hull: SIL Open Font License 1.1
  - Oswald, by Vernon Adams et al.: SIL Open Font License 1.1
  - Special Elite, by Astigmatic: Apache License 2.0
- **Third-party art (all CC0 1.0, public domain; no attribution required, credited with thanks):**
  - **People**: Quaternius, *Ultimate Modular Men* and *Ultimate Modular Women* (quaternius.com), with their animations. Rebuilt by `tools/build-people.mjs` (single skin, palette recolours, shared animation sets, Meshopt) into `public/models/people/`.
  - **Cars**: Grab3D, *Cozy Retro Cars* (grab3d.com). Reproportioned, decimated, 512 px WebP textures and paint masks by `tools/build-cars.mjs`, written to `public/models/cars/`.
  - **Surface detail textures**: Poly Haven (polyhaven.com): red_brick_03, red_bricks_04, dark_brick_wall, yellow_bricks, painted_worn_brick, large_sandstone_blocks_01, concrete_wall_008, asphalt_02, concrete_pavement and concrete_floor_02. Cut to 1K WebP by `tools/build-textures.mjs`, written to `public/textures/`.
- **Map data** (when used): © OpenStreetMap contributors, available under the Open Database License (ODbL), https://www.openstreetmap.org/copyright.
- **Everything else is procedural and original to this project.** That covers facade layouts, storefront signs, graffiti, fire escapes, stoops, props, the sky, rain, particles and all sound (WebAudio synthesis).
- Not shipped: `tools/build-cast.mjs` and `tools/cast.json` (an evaluated MakeHuman / Universal Animation Library pipeline, also CC0, plus the CC BY 4.0 Monk skin-tone scale). Its output is not in this build.
- No Rockstar assets and no re3/reVC/OpenRW code are used.
- "THE LONG BEAT", the NYMP, Danny Quiñones, Mulcahy, Teddy Boyce and "Smoke" are original fictional names. The project is not affiliated with any existing game, publisher or police department.
