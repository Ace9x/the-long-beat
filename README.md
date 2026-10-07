# THE LONG BEAT — New York 1985 (playable prototype)

An original open-world police-crime prototype set in a fictional 1975/1985/1995 Manhattan.
You play Det. Danny Quiñones of the fictional NYMP. Three.js (r186) and Vite. The city, characters, cars,
textures and audio are all procedural. There are no third-party game assets and no trademarks.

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
- **City:** a 12×30-block one-way Manhattan grid (11th Ave → 1st Ave, W/E 30th–60th St). It has districts (The Deuce, Hell's Kitchen, Garment, Midtown, East Side, docks), a park, the 3rd Ave El with a moving graffiti train and stations, subway entrances, piers and a waterfront. Streets have storefronts, fire escapes, graffiti, steam vents, payphones, hydrants and working traffic signals on a green wave. Day/night cycle with sodium streetlights. The era toggle (1975/85/95) changes the colour grade, lamp colour, police livery, car palettes and graffiti.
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
- **Street crimes with radio dispatch:** mugging, purse snatch, drug deal, auto theft (the car flees, then the driver bails) and street fight. Perps flee, fight or surrender depending on morale (badge, gun, cornered, wounded). Stop & frisk uses a loot table; bribes come with a choice.
- **Story mission "Buy and Bust":**
  1. A letterboxed cutscene intro.
  2. Meet Teddy at 9th & 45th.
  3. The deal gets burned.
  4. Car chase.
  5. The suspect bails and you chase him on foot.
  6. Book him or take the $2,000.
- **HUD:** rotating minimap with search circle, payphones, crimes and cop cones; heat stars and evade bar; typewriter radio pager; rep bars; prompts; speech bubbles; payphone progress rings; period fonts.
- **Audio:** fully procedural WebAudio (gunshots, sirens with doppler-ish panning, engine, horns, screams, city ambience, El rumble).

## Architecture (src/)
- `render/look.js`: **the single look module.** It owns renderer setup, tone mapping, the sky/day-night lighting, fog, the streetlight material patch and post-processing. A realistic look (PBR, HDRI, SSAO, wet roads) can be added as another class with the same interface and selected with `?look=<name>`. Gameplay code never touches the renderer directly.
- `world/`: layout and grid queries, procedural textures, city chunks, props, sky, El train.
- `entities/`: skinned procedural humans and vehicles (physics plus a far LOD).
- `ai/`: traffic, peds/crowd, brain (civ/perp reactions), police, crimes, driver (grid routing, flee, pursuit).
- `game/`: Game loop and event routing, player, combat, effects, rep, cutscene, mission, debug hooks.
- `ui/`: HUD and menus.

## Testing (headless Chromium via Playwright)
- `node tools/systest.mjs`: gameplay checks. Covers the witness → payphone → BOLO flow, perp morale outcomes, the full mission, the heat lifecycle and traffic health.
- `node tools/screenshots.mjs`: scenario screenshots, written to `screenshots/`.
- `node tools/inputtest.mjs`: real keyboard and mouse through the live loop, plus the pause menu.
- `window.__dbg` exposes deterministic `step(n, dt)`, `hour()`, `tp()`, `heat()`, `enterNearest()` and more.
