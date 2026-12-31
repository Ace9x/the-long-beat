# THE LONG BEAT — New York 1985 (playable prototype)

An original open-world police-crime prototype set in a fictional 1975/1985/1995 Manhattan.
You play Det. Danny Quiñones of the fictional NYMP. Three.js (r186) and Vite. The city, characters, cars,
textures and audio are procedural, except the CC0 people, car and surface-texture assets listed in CREDITS.md. There are no trademarks.

## Play

**Live:** https://ace9x.github.io/the-long-beat/

Needs a keyboard and mouse (desktop). Chrome or Edge is recommended. On a modest PC (integrated graphics, 4 GB RAM) the game starts in LOW quality — press Esc after you start and pick Medium or High if you want. You can also add `?quality=low`, `?quality=medium` or `?quality=high` to the URL.

## Run
```bash
npm install
npm run build                 # -> dist/
npm run preview               # serves dist/ on http://localhost:4185 (fixed port, offline-capable)
# or: npm run dev             # live dev server on :5185
```
`dist/` is fully static, so any static server works (e.g. `npx serve dist`). Chrome or Edge is recommended.

## Controls
| Key | On foot | In car |
|---|---|---|
| WASD | move | drive / steer |
| Mouse | orbit camera | orbit camera (auto-follows when idle) |
| Shift | sprint (Shift+LMB = tackle) | |
| Space | jump | handbrake / drift |
| RMB / LMB | aim .38 / shoot; LMB alone = punch | |
| R / X | reload / holster | |
| Q | flash badge and shout "Police!" (perps lose morale, witnesses stand down, fellow cops back off at BOLO) | siren (RMP) / Kojak light (unmarked) |
| E (hold) | cuff, frisk, talk, voucher evidence | |
| G | alternate choice: pocket cash, intimidate witness, take the pad | |
| F | enter / commandeer / exit vehicle | |
| H | hands up (surrender to cops) | horn |
| Esc / P | pause: controls, graphics, era switch, time of day, teleports, restart mission | |
| F1 / F3 | hide HUD / debug | |

## What is in it
- **Real map (default):** East New York, Brooklyn ("Calloway Flats" in the fiction), built from OpenStreetMap data (© OpenStreetMap contributors, ODbL). It has the real streets and names (minimap and HUD location), building footprints and heights as stylized period buildings, shops reskinned as period storefronts with neon blade signs, parks, and the BMT Jamaica Line El over Fulton St. Ambient traffic, parked cars, pedestrians, patrol cars and the "walk the beat with Sgt. Mulcahy" mission run on it. The story missions still use the fictional grid: pick them from the title screen, or add `?map=grid`; `?map=eny` returns to the real map. Rebuild the data with `tools/fetch-osm.sh` and `node tools/build-osm.mjs`.
- **Time, weather and seasons** (`src/world/environment.js`, data-driven tables):
  - A full day/night cycle takes 24 real minutes, with dawn, day, golden-hour, dusk and night lighting.
  - The calendar drives the season. Winter has snow cover, slush and breath fog; spring has showers and green trees; summer has haze and open hydrants; fall has orange leaves and wind.
  - Weather is clear, overcast, rain, storm (with lightning and thunder), fog or snow. It changes by season-weighted random transitions, and rain is more likely at night.
  - Wet or snowy roads cut car grip. Pedestrians dress for the season, carry umbrellas in the rain, and thin out in storms.
  - The pause menu has overrides for Time, Weather and Season.
- **Rendering:**
  - Wet PBR streets with Poly Haven detail and normal maps.
  - Planar reflections on Medium/High (half resolution, updated every frame on High and every second frame on Medium). Low uses only the cube-map probe and lamp highlights.
  - Bloom on neon and headlights, rain and snow particles, and fog.
  - Realistic-proportion MakeHuman people on Medium/High; Low keeps the lighter Quaternius people.
- **City:** a 12×30-block one-way Manhattan grid (11th Ave → 1st Ave, W/E 30th–60th St). It has districts (The Deuce, Hell's Kitchen, Garment, Midtown, East Side, docks), a park, the 3rd Ave El with a moving graffiti train and stations, subway entrances, piers and a waterfront. Streets have storefronts, fire escapes, graffiti, steam vents, payphones, hydrants and working traffic signals on a green wave. Day/night cycle with sodium streetlights. The **era switch** (1975/85/95) changes the colour grade, lamp colour, graffiti and:
  - **Cars:** silhouettes (1975 long land yachts, chrome bumpers, vinyl roofs, Checker-style cab with checker band, gumball lights; 1995 shorter aero wedges, body-colour bumpers, full-width lightbars), police livery, palettes and the traffic mix (1975 wagons/coupes, 1995 compacts/minivans).
  - **Phones:** 1975 corner police call boxes (3 s direct line); payphones are vandalised most in 1985 (a witness finds a dead phone and runs to the next); 1995 witnesses may carry a cell phone, get about 22 m clear and call from where they stand.
  - **Signage:** per-era storefront and billboard atlases with the same layout (for example AUTOMAT and TV REPAIR become CELL PHONES and VIDEO RENTAL), plus neon versus backlit-plastic brightness.
- **Traffic:** lane-following AI on the one-way grid. Cars obey signals, follow each other, turn on bezier curves and honk. They yield to sirens, get knocked out of their lane by crashes and rejoin afterwards.
- **Pedestrians:** walk the sidewalk rings and cross on WALK signals (some jaywalk). They idle, flee, cower, scream, get angry when bumped, and act as witnesses. **A witness must physically run to a payphone** (or flag down an officer) and spend about 6 s on the call before the police know anything.
- **Police / heat (the showpiece):**
  - Reports come in three kinds: *hollow* (☆ REPORTED, no description), *described* (BOLO with your clothes or car) and *identified* (they saw the badge, which brings IAD heat).
  - Heat runs 0–5: CLEAN → REPORTED → BOLO → PURSUIT → CONTAINMENT → EMERGENCY SERVICE → CITYWIDE.
  - Vision cones scale with light. A suspicion eye shows when a cop is matching you against the BOLO, and changing cars breaks the match.
  - Units are dispatched from real patrols or drive in from 160–230 m out, never spawning in view. They pursue and box you in, deploy on foot, and search the last-seen zone (shown on the minimap).
  - Lose them by leaving the search radius or outlasting the evade timer. A cold BOLO lingers afterwards.
  - Anti-frustration rules: a 3 s bump grace, and heat climbs at most one level per 10 s unless lethal force is involved.
- **Reputation:** BADGE / STREET / PAD axes plus IAD and a hidden rogue meter, with a derived Good/Bad cop label. Good standing lets you badge your way out of a BOLO.
- **Street crimes with radio dispatch:** mugging, purse snatch, drug deal, auto theft (the car flees, then the driver bails), street fight, **three-card monte** (a lookout watches for you; badge, gun or a siren makes the crew scatter, so sneak up from behind) and **bodega holdup** (an alarm bell, then a hostage standoff where you talk down or aim to drain nerve; rushing makes him fight and walking away makes him run).
- **District pressure:** each district has a crime-pressure baseline (The Deuce is hottest). Ignored or escaped crimes raise it, collars lower it, and it drifts back to the baseline. Pressure drives the crime spawn rate, the cap and the mix of violent types. The HUD shows a district strip. Perps flee, fight or surrender depending on morale (badge, gun, cornered, wounded). Stop & frisk uses a loot table; bribes come with a choice.
- **Story mission "Buy and Bust":**
  1. A letterboxed cutscene intro.
  2. Meet Teddy at 9th & 45th.
  3. The deal gets burned.
  4. Car chase.
  5. The suspect bails and you chase him on foot.
  6. Book him or take the $2,000.
- **Story mission "Numbers Bank" (1975):** Mulcahy sends you to Sonny's policy bank on W 49th. Raid it (the bagman runs with $3,400, so you voucher it or skim it) or warn Sonny and take the pad. Violence before the talk forces the raid. Both missions can be picked from the title and pause menus.
- **Police vehicle tactics:** cops order you out of a stopped car (a felony stop, with no shooting unless you fire first) and bust you in the car. Pursuers swing out and PIT you into a spin, yield instead of ramming head-on, and set roadblocks ahead at CONTAINMENT+. Responders use building look-ahead and a progress watchdog to get unstuck.
- **HUD:** rotating minimap with search circle, payphones, crimes and cop cones; heat stars and evade bar; typewriter radio pager; rep bars; prompts; speech bubbles; payphone progress rings; period fonts.
- **Audio:** fully procedural WebAudio (gunshots, sirens with doppler-ish panning, engine, horns, screams, city ambience, El rumble).

## Architecture (src/)
- `render/look.js`: **the single look module.** It owns renderer setup, tone mapping, the sky/day-night lighting, fog, the streetlight material patch and post-processing. A realistic look (PBR, HDRI, SSAO, wet roads) can be added as another class with the same interface and selected with `?look=<name>`. Gameplay code never touches the renderer directly.
- `world/`: layout and grid queries, procedural textures, city chunks, props, sky, El train.
- `entities/`: vehicles (physics, era silhouettes, far LOD) and humans. **Visuals come from swappable factories:** `createVehicleVisual()` in `vehicle.js` and `createHuman()` in `humanModel.js` use a glTF model when the manifest has one and fall back to the procedural mesh otherwise. Gameplay code only sees the shared contract (wheels, lights, paint, lightbar; or pose, aimArms and hand props).
- `render/models.js`: the **model library**. See "Models" below.
- `render/materials.js`: every material by semantic slot (`mat(slot)`), plus `adopt()` for imported glTF materials and `setEra()` for signage. `tools/check-materials.mjs` fails the build check if anything outside `src/render` constructs a material.
- `ai/`: traffic, peds/crowd, brain (civ/perp reactions), police, crimes, driver (grid routing, flee, pursuit).
- `game/`: Game loop and event routing, player, combat, effects, rep, cutscene, mission, debug hooks.
- `ui/`: HUD and menus.

## Models (drop-in glTF)
`public/models/manifest.json` lists optional GLB/glTF models. It is empty by default, so everything stays procedural. `?models=<name>` loads `manifest.<name>.json` instead. Models load offline with GLTFLoader (Meshopt supported) before the world spawns. A missing or broken file logs a warning and falls back per entry.
- **Vehicles** are keyed by type (sedan, coupe, taxi, police, wagon, compact, van) and era (`1975`/`1985`/`1995`/`*`).
  - Each model is rotated by `yaw` to face +z, centred, and scaled to the gameplay length.
  - Nodes and materials are matched by name (or listed explicitly): `Paint`/`Body` is repainted per car, `Wheel_*` are re-pivoted to spin and steer, `Headlight*`/`Taillight*` are driven by brake and night, `Lightbar*Red/Blue` flash with the siren. If a car has no lightbar, the procedural one is added.
- **Humans** are keyed by role (civ, cop, perp, player, or `*`; civ is the fallback for non-cop roles).
  - Each model is scaled to `height`.
  - `clips` maps game animations (idle, walk, run, aim, dead, phone, handsup…) to clip names, with fallbacks. Walk and run play at the authored speed.
  - Aiming is a rig-agnostic arm override. With no death clip, the model falls over procedurally. `tint` maps material names to the look's colours. Gun and cell phone attach to the right hand.
- The full format is in the header of `src/render/models.js`. `node tools/make-test-models.mjs` writes small fixture GLBs and `manifest.test.json`, which `tools/modeltest.mjs` exercises.

## Testing (headless Chromium via Playwright)
- `node tools/systest.mjs`: gameplay checks. Covers the witness → payphone → BOLO flow, perp morale outcomes, the full mission, the heat lifecycle and traffic health.
- `node tools/screenshots.mjs`: scenario screenshots, written to `screenshots/`.
- `node tools/inputtest.mjs`: real keyboard and mouse through the live loop, plus the pause menu.
- `node tools/tactics.mjs`: in-car bust, hands-up surrender from the car, PIT spin-out plus roadblocks.
- `node tools/heatrepeat.mjs`: the heat-clear regression (heat stuck at 2), run 20 times.
- `node tools/respondtest.mjs`: responder arrival and stall benchmark.
- `node tools/crimetest.mjs`: pressure weights, monte scatter and sneak-up, holdup talk-down and rush.
- `node tools/missiontest.mjs`: Numbers Bank raid, warn and forced raid; Buy and Bust stays the default.
- `node tools/eratest.mjs`: era cars and traffic mix, 1975 call boxes, broken payphones, 1995 cell-phone witnesses, signage atlases.
- `node tools/modeltest.mjs`: glTF car and human pipeline, plus fallbacks.
- `node tools/check-materials.mjs`: no material construction outside `src/render`.
- `npm run playtest`: rebuilds the three comparison cameras and a 10-second walk, then fails if the lighting gates regress or a frame shows a rainbow wall streak. Targets, the night lighting board and decisions live in `docs/references/`.
- `window.__dbg` exposes deterministic `step(n, dt)`, `hour()`, `tp()`, `heat()`, `enterNearest()` and more.
