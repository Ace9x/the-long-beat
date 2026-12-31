# The Long Beat: what AI-built 3D games did to look good

Compiled Thu Dec 31, 2026, about 1:20–2:10 AM ET. Research only. Nothing was built, bought, posted or merged.
Scope: AI-made 3D games and scenes (Claude, Grok, Codex and similar agents), especially browser three.js, with extra weight on story-driven and historical/period work for the planned WWI, WWII, Cuba and CIA stories.
This file does not repeat /workspace/long-beat-realism/x-research.md, forum-research.md or studio-benchmark.md. Where one of those already covered a general technique (AgX, selective bloom, interior mapping, KTX2, instancing), I only cite the AI-built example that uses it and say what that example adds.

Link check: every link in the tables returned HTTP 200 on Dec 31, 2026 between about 1:40 and 2:00 AM ET, except two. The Meshy tutorial and the Reddit threads return 403 to curl but loaded through the fetch tool in this run, so they are kept. No dead links were found, so none were dropped.
Repos cloned and skimmed: /workspace/long-beat-realism/ai-games-repos/ (spider-simulator, the-lost-storm, claude-game-characters, threejs-cinematic-skill-for-agents, photohuman, night-rally). Notes and saved pages: /workspace/long-beat-realism/ai-games-notes/.

## What our game does now (checked in the repo copy techart/repo)

- **Buildings:** facades are canvas paintings. `src/world/textures.js` line 43 says "the facade canvas only holds the wall's tint + grime + all trim/windows", and `windowPane()` (line 90) draws each window as flat glass with a frame. `src/world/city.js` puts modeled fire escapes, AC units and brownstone stoops on top (lines 70–71). So the windows themselves have no depth, and the same painted layout repeats down the street. That matches the "boxy, repeated windows" complaint.
- **Character:** the Medium/High cast is MakeHuman (CC0), built by `tools/build-cast.mjs`, with Quaternius Universal Animation Library clips. `src/entities/humanModel.js` line 33 sets every material to `roughness = 0.82, metalness = 0` and recolours by palette tint. Flat roughness on skin, hair and cloth is a big part of the "plastic mannequin" look.
- v5 side-by-side (`v5/sbs_onfoot.png`): lighting and wet road read well. The facades are flat grids of identical lit rectangles, and the character is small, stiff and evenly lit.

## 1. Example table

"AI-built" means the source itself says an AI agent or AI tool wrote or generated it. Only what the source shows is claimed.

| # | Name | Links (checked live) | Built with | Assets and how the visuals were made | Fit for us |
|---|---|---|---|---|---|
| 1 | **Spider Simulator** (jumping spider on a breakfast table) | Repo https://github.com/marginsystems/spider-simulator · write-up https://mergestorm.ai/blog/threejs-game-built-with-agent-skills | A coding agent, guided by three open-source Three.js skills (https://github.com/marginsystems/threejs-game-rendering). First playable in 80 minutes, then ten more PRs in 18 hours. | 23 Poly Haven photogrammetry models and 4 surface materials (CC0). Each download writes a `scan.json` with source, size and license. Bounced light baked in Blender Cycles into a lightmap; 5,184 light probes on an 8 cm grid so the moving spider darkens under a plate. A 4096×2048 Poly Haven HDRI ("Garden Nook") with the game sun lined up to the photo's sun. Confirmed in the clone: `src/world.js` loads GLB through `GLTFLoader` + `KTX2Loader` (Basis) + `MeshoptDecoder`; `src/light.js` sets `material.lightMap` and feeds probes to moving objects; `src/lens.js` renders to a 4× MSAA half-float target, marches sun beams through the shadow map, adds bokeh and bloom, and tone-maps with **AgX** (renderer tone mapping is off). | Best open example of "real scanned assets + baked light + compressed textures". Props and street clutter, not buildings or people. |
| 2 | **Night Rally** (night, rain, wet tarmac) | Repo https://github.com/ZazaGdev/night-rally · play https://agentbattle.dev/exhibition/night-rally · Reddit thread https://www.reddit.com/r/ClaudeAI/comments/1yssq5c/built_a_rally_game_in_threejs_with_claude_code/ | Claude Code (Opus 5.6). The author describes the workflow: plan with a browser check after each step; grey boxes first, then one corner at final look, then the whole stage; a screenshot script compared against photos; one session plans, a subagent codes, a fresh agent reviews. | Everything is procedural code, no model files (MIT). WebGPU with WebGL2 fallback. Confirmed in the clone: `src/world/window-look.js` draws rooms *behind* the glass by parallax ("a flat picture of a room turns a window into a sticker as the car passes"), with room types (curtains, blind, TV flicker, kitchen), warm and cold light, and per-window lit/tone/chance values in `src/world/house-plans.js`. `src/picture/reflect.js` traces screen-space reflections stretched toward the eye so they read as streaks. `src/picture/develop.js` does auto-exposure metering and luminance-weighted grain. `src/picture/shade.js` notes one sharp shine made the wet road look like glass. | Closest match to our setting (rainy night). Direct answer to flat, repeated windows. |
| 3 | **Three.js Cinematic Skill: Last Harbor (night) and Last Autumn on Earth** | Repo https://github.com/michaelheina/threejs-cinematic-skill-for-agents · live https://www.michaelheina.com/lab/last-harbor/ · https://www.michaelheina.com/lab/last-autumn-on-earth/ | An agent skill for Claude, Codex and Cursor that turns a reference image into a cinematic real-time scene or trailer. Last Harbor was matched to its reference over about 15 rounds (per the X summary in search results). | MIT. Film post chain in `skills/threejs-cinematic-scenes/references/post-chain.md`: MSAA ×4, SAO with a fixed noise pattern, volumetrics, slow exposure adaptation, anamorphic DOF, depth-aware motion blur, bloom, subtle streaks, god rays, halation, Hable filmic, grade, grain. `references/hero-materials.md`: drips from panel seams, rust runs and bleeds, dirt on the lowest 3 m, an art-directed wear patch, and a soft-knee cap on specular so metal doesn't blow out. `references/ai-reference-loop.md`: render key frames, ask two image models for a "live-action film still" of the same composition, list the differences, implement them. `references/vehicles-life.md`: "A procedural humanoid stays toy-like up close: say so and offer a generated 3D model (Meshy etc.) for the body." | Cinematic camera, cutscenes and weathering for all stories. Its own notes say procedural people fail up close. |
| 4 | **Claude Game Characters** (Tripo + Blender pipeline) | Repo https://github.com/solenxp/claude-game-characters · play https://solenxp.github.io/claude-game-characters/ | Claude Code drives Tripo Studio (through MCP) and headless Blender. | MIT. Tripo mesh of about 1.9M triangles, welded and decimated to about 60k before skinning, rigged by its own `autorig.py` (Tripo auto-rig stalled 30 minutes), moving cloth found by colour and baked as bone physics. `web/export_web.py`: textures to 1024, Draco, one GLB of 1–1.4 MB with idle, walk and attack. Confirmed in the clone: `docs/game.js` uses `DRACOLoader`, PCFSoft shadows, **ACES** at exposure 1.05, and an `AnimationMixer` per character. Logged failures: wrong facing, forearm through belly, T-pose when asked for A-pose. | Character pipeline reference. The characters are stylized fantasy, not realistic faces. Tripo's free tier is not cleared for commercial use (see §4). |
| 5 | **Sumiro** (third-person adventure) | Write-up https://beinginvested.com/library/build-a-3d-game-with-ai/ · thread https://x.com/xikhar/status/2117776295534997818 | Claude Code (Opus 5.5), Flux 3 Max reference video, GPT Image, Tripo, Blender, three.js. About 24 hours. | One AI reference video sets look, world and character. Screenshots go in `reference/`; agents write `STYLE.md` from them; parallel agents rebuild assets in Blender and compare each render to the screenshot. Character: screenshot, GPT Image turnaround (front, sides, back, T-pose), Tripo image-to-3D, texture and rig, then cloth physics and animations. Version 2 used ElevenLabs voices and Lyria music. | Workflow to copy. The look is stylized ink wash, not realistic. |
| 6 | **Le Premier Voyage** (1908 flight, Bouy to Reims) | Write-up https://www.meshy.ai/tutorials/make-a-historical-3d-browser-game-with-meshy · play https://aeriastory-le-premier-voyage.cloud | Solo developer, React Three Fiber and three.js, code written with AI coding agents, Meshy for models, ElevenLabs for voices and score. | **Historical method:** every place comes from 1908 documents (L'Aérophile map, staff map, press, ND Phot. postcards). Text-to-3D gave a generic church for Reims Cathedral and a fishing boat for a Freycinet barge, so it was rejected. Instead: a sourced brief per landmark, three concept views judged against period photos, Meshy Multi-Image to 3D, meshopt + WebP + 8-bit normals (37 models in 5 MB). Each model is scaled into a hand-built frame so in-game camera positions match the real postcards. Farman: Meshy model, Meshy auto-rig, motion capture retargeted in Blender. One shared shader makes all models read as one style. AI-drawn images are labelled as AI-imagined. | Best historical example. The art style is painted, not realistic, but the sourcing method carries straight over. |
| 7 | **Photohuman** (3D people from one photo) | Repo https://github.com/super3/photohuman · live https://super3.github.io/photohuman/ · Reddit https://www.reddit.com/r/ClaudeAI/comments/1yufn7i/i_built_photoreal_3d_people_in_the_browser_with/ | The author says it was built "mostly with Claude Opus 5.6". | MIT code. Google GNM head/body (Apache 2.0), skin with subsurface scattering, strand hair, cloth simulation, lip sync and voices. "Save as 3D model" exports a GLB with a 54-joint skeleton and 52 ARKit face shapes, in T-pose, no animations, 20–30 MB, no skin under clothes. Commenters said it is "certainly not photoreal" and pointed at "dead eyes". | Useful parts: skin shading, face shapes for dialogue, photo-fitted faces. Not a drop-in game character. |
| 8 | **History Stories** (walkable 3D history museum) | Repo https://github.com/Monte9/history-stories · live https://historystories.vercel.app | Built autonomously by Claude (Fable 5) in a planner / builder / evaluator loop over 17 sprints. | MIT. React Three Fiber. Stories are markdown files with AI-generated cinematic covers. Procedural avatar with stride locked to movement so feet don't skate. A separate fresh-context evaluator grades the running site with Playwright against a rubric. | Story and narrative structure, and the evaluator loop. Not realistic. |
| 9 | **KOMOREBI** (photoreal forest driving) | Repo https://github.com/Leonxlnx/komorebi | "Built with Claude Opus 5.6 in Claude Code." | MIT. All procedural. Own renderer on three.js: shadow cascades, live reflection probe, G-buffer, AO, baked sky-visibility volume, volumetric air, temporal upsampling, motion blur, film grade. Five detail levels. The README says the trailer was rendered offline in 4K and "the game itself looks simpler while you drive". | Rendering ideas only. Nature, not city. |
| 10 | **LEONIDA** (GTA VI-style crime sandbox) | Repo https://github.com/bridge-mind/leonida · play https://bridge-mind.github.io/leonida/ | Built by an agent from a published `SYSTEM_PROMPT.md` and `GTA6-ANALYSIS.md`. | MIT code. Everything procedural, **stylized low-poly**. Useful for systems: eight story missions with cutscenes, dialogue data in `src/data`, instanced pedestrian crowds, headless smoke test with screenshots, debug URL actions. | Story, mission and cutscene structure for a crime game. Not a visual reference. |
| 11 | **The Lost Storm** (dark-fantasy action RPG) | Repo https://github.com/marginsystems/the-lost-storm · play https://theloststorm.com/play/ | Same team as Spider Simulator and its skills. The README does not say an agent built the game itself; it offers a remix guide for coding agents. | `ASSETS.md` lists every model with source and license: Poly Haven (CC0), Sketchfab CC BY 4.0 helmets, Quaternius Universal Animation Library (CC0). It states nothing shipped is Mixamo, because Mixamo files can't be redistributed raw. Poly Haven props are reduced in Blender and written as GLB with WebP. | License and asset-tracking pattern. Character animation source (Quaternius, CC0). |
| 12 | **Alon's Life** (multiplayer cyberpunk city) | Repo https://github.com/rapkuryer-dot/alonslife · live https://alons.life | "100% built with Grok Build." | three.js r168, WebGPU with WebGL fallback, **VRM** characters loaded with GLTFLoader, up to 68 players. | The one Grok-built city found. Anime-style VRM characters, not realistic. |

Also seen, not counted as strong examples: city3d-skill (https://github.com/ildargiv/city3d-skill) builds real cities from OpenStreetMap and then replaces block models with photo scans, which fits our OSM-based map but is about accuracy, not night realism. Muster WWII (https://github.com/Kenton-GMI/muster-ww2) is procedural and not stated to be AI-built. Modular London terraces (https://discourse.threejs.org/t/modular-london-terraces-in-three-js-sockets-assembly-files-and-meshopt-lods/94887) is a paid kit with a free starter; useful as a pattern (separate GLB parts, named sockets, assembly files, meshopt LODs), not confirmed AI-built.

**Honest summary:** I did not find an AI-built browser game that is both realistic and set on a period city street with realistic people. The best AI-built results get realism from **real scanned or generated assets plus baked light**, or from **careful procedural shading plus a film post chain**. The procedural-only city and character work is the same approach that gave us the 1/10.

## 2. Ranked "steal this" list

Ranked by expected impact on our two problems: flat, repeated-window buildings, and the plastic character.

### 1. Give windows real depth, and put rooms behind the glass (buildings) — HIGH
- **Why:** our windows are painted on a flat canvas (`src/world/textures.js`). Night Rally's comment says exactly why that fails: a flat picture of a room turns a window into a sticker as the camera passes.
- **Steps:**
  1. Model each window as geometry in the facade kit: a recess of about 0.15–0.25 m, a sill that sticks out, a lintel, and a frame with a center mullion for sash windows. Build it in headless Blender (already used by PR #2) or as extruded boxes in code.
  2. Put the glass pane at the back of the recess, so the reveal casts a shadow line under lamps.
  3. Shade the glass with interior mapping like `night-rally/src/world/window-look.js`: parallax into a fake room, back wall, a lamp glow, curtains or blinds, a TV flicker in a few windows.
  4. Give every window its own values: lit or dark, warm or cool, room type, curtain state (Night Rally stores `lit`, `tone`, `room`, `chance` per window in `house-plans.js`). Vary them per building, not per facade texture, so neighbouring buildings don't repeat.
  5. Keep the earlier forum note on interior mapping (three-fenestra) as the reference implementation.
- **Libraries:** three.js only (shader or TSL). Blender for the kit.
- **Assets / license:** none needed.
- **Expected gain:** the single biggest fix for "repeated windows". Windows gain shadow depth and read as rooms.

### 2. Replace repeated facade textures with a modular building kit that has real relief (buildings) — HIGH
- **Why:** the earlier X research already said geometry and bevels beat shaders. The AI examples back this: Spider Simulator and The Lost Storm look real because the objects are scanned models, and the cinematic skill builds hero structures from profiles with seams, ledges and weathering.
- **Steps:**
  1. Build a brownstone/tenement kit in Blender: ground-floor bay with stoop and parlour door, upper-floor bay with 2–3 window variants, cornice, parapet, fire escape, areaway railings, basement window. Each piece is a separate GLB with snap points on a metre grid, following the London terraces pattern (parts, sockets, an assembly file per building, high/medium/low LODs).
  2. Make 4–6 bay variants and 3 cornice variants, and assemble each building from a different combination, with small random offsets in paint colour and grime.
  3. Add weathering in the material: drip streaks under sills and cornices, dirt on the lowest storey, soot above windows (cinematic skill `hero-materials.md`).
  4. Instance repeated pieces (`InstancedMesh`) and use meshopt compression.
- **Libraries:** Blender (headless Python), three.js `GLTFLoader` + `MeshoptDecoder`, `InstancedMesh`.
- **Asset sources and licenses:** Poly Haven brick and stone textures (CC0, already used). Sketchfab "Building + Modular Facades | CC0" https://sketchfab.com/3d-models/building-modular-facades-cc0-133e42a80a5845cb9c6203e51cd4b123 (CC0 per its title; check the license on the page before shipping). Quaternius Downtown City MegaKit https://quaternius.com/packs/downtowncitymegakit.html (CC0, about 300 modular pieces for Boston/NYC-style blocks, but stylized, so use it for proportions and layout, not realism). Avoid the threejsassets City pack: it is low-poly and stylized.
- **Expected gain:** large. Cornices, sills and reveals catch the lamp light, which is what makes a facade read as stone instead of a painted box.

### 3. Make the character from a designed reference, generated or fitted, then re-skin it (character) — HIGH
- **Why:** the cinematic skill says a procedural humanoid "stays toy-like up close" and suggests a generated 3D model. Sumiro and Le Premier Voyage both start the character from reference images, not text.
- **Steps:**
  1. Make a 1985 character sheet: front, side, back, T-pose, plain background (Sumiro step 3). Base it on period photos of clothing, not on a text prompt alone (Le Premier Voyage found text-to-3D gives generic results).
  2. Generate with an image-to-3D model. Free and MIT: **Microsoft TRELLIS.2** on Hugging Face, https://huggingface.co/spaces/microsoft/TRELLIS.2. Free with attribution: **Meshy** free plan (CC BY 4.0).
  3. Alternative that keeps our license clean: keep the MakeHuman base (CC0) and fix the surface instead (item 4). Use the generated model for clothing shapes, hair and props if the body comes out poor.
  4. In Blender: clean, decimate to about 20–60k triangles, rig, export GLB with meshopt or Draco (claude-game-characters: decimate before skinning, check facing, check elbows).
  5. Retarget animations. Quaternius Universal Animation Library is CC0 and already in our pipeline. Mixamo is fine inside a game but its raw files can't be redistributed (Adobe FAQ; The Lost Storm avoids shipping Mixamo files).
- **Expected gain:** large if the generated mesh has real clothing folds and hair; medium if it needs cleanup. Always compare against the current cast on the same camera before switching.

### 4. Fix the character's materials: skin, hair, cloth (character) — HIGH, cheapest
- **Why:** `humanModel.js` sets roughness 0.82 on everything. Real skin, hair and wool all reflect differently.
- **Steps:**
  1. Split materials by part: skin, hair, jacket, trousers, shoes.
  2. Skin: `MeshPhysicalMaterial` with low sheen off, roughness about 0.45–0.6 with a variation map, and a subtle subsurface or translucency tint so ears and nose warm up under lamps. Photohuman's skin uses subsurface scattering and hex-tiling to hide repeats (`src/materials/skin.js`).
  3. Hair: darker, anisotropic-looking highlight, roughness variation.
  4. Cloth: higher roughness, a normal map for weave, slight sheen on wool overcoats.
  5. Eyes: a separate cornea highlight. Reddit commenters on Photohuman called out "dead eyes".
  6. Add a rim light from street lamps so the silhouette separates from the dark street.
- **Libraries:** three.js `MeshPhysicalMaterial`.
- **Assets:** MakeHuman skins and clothes (CC0).
- **Expected gain:** medium to large, and it costs no new models.

### 5. Bake static light and probes from Blender (buildings and character) — MEDIUM-HIGH
- **Why:** Spider Simulator's agent skill bakes bounced light into a lightmap and uses probes so moving things pick up local light. That grounds objects and gives soft contact darkening where walls meet sidewalk.
- **Steps:** bake lamp pools, window spill and AO for the beauty corner in headless Blender Cycles into a second UV set; load as `lightMap`; bake a small probe grid for the character and pedestrians. Spider Simulator file paths: `src/light.js`, `public/data/light.webp`, `public/data/probes.bin`.
- **License:** Blender GPL, free.
- **Expected gain:** medium. Helps facades and the character sit in the scene.

### 6. Use the AI-reference loop and one-corner workflow (process) — MEDIUM
- **Steps:** finish one corner at final quality before the whole street (Night Rally workflow; matches our beauty-corner plan). Render the three fixed cameras, ask an image model for a live-action version of the same composition, list differences, fix them (cinematic skill `ai-reference-loop.md`). Have a fresh agent review screenshots against photos (Night Rally). Keep a version snapshot before each risky change (cinematic skill rule 2).
- **Expected gain:** medium. It stops weak passes from reaching the owner.

### 7. Film post chain and weathering, tuned for night (finish) — MEDIUM
- **Steps:** from cinematic skill `post-chain.md`: fixed-pattern AO noise, slow exposure adaptation, subtle halation, grain after sRGB, soft-knee specular cap so wet metal and glass don't blow out. Keep AgX (Spider Simulator uses AgX; earlier research already recommended it).
- **Expected gain:** small to medium now, since lighting is already OK.

### 8. Compress and budget (performance) — LOW for looks, MEDIUM for shipping
- **Steps:** KTX2/Basis textures and meshopt GLBs (Spider Simulator `src/world.js`; Le Premier Voyage fit 37 models in 5 MB with meshopt + WebP). Track every asset's source and license in a credits file (The Lost Storm `ASSETS.md`, Spider Simulator `scan.json`).

## 3. Carry-over to the historical stories (WWI, WWII, Cuba, CIA operations)

| Technique | WWI / WWII | Cuba / CIA-era (1950s–70s) | Story tooling |
|---|---|---|---|
| Reference-image first, sourced brief per landmark (Le Premier Voyage) | Start each trench, village or city block from archival photos and maps; label anything invented. | Havana streets, 1950s cars and signage from period photos. | Keep a source note per asset. |
| Multi-image to 3D from period photos, not text (Le Premier Voyage) | Uniforms, helmets, vehicles and building fronts from several views checked against photos. | 1950s American cars, Cuban colonial facades. | — |
| Modular facade kit with depth (item 2) | European stone and brick fronts, sandbagged windows, boarded shops. | Havana colonial facades with balconies and shutters; 1950s–60s US offices. | — |
| Interior-mapped windows (item 1) | Blackout curtains, candle or lamp light. | Warm interior light, neon signs of the era. | — |
| Character from reference sheet + image-to-3D or MakeHuman (items 3–4) | Period uniforms and civilian clothes; keep the framing rules in /workspace/history-games/README.md (victims, survivors, witnesses; never glorify perpetrators). | Period suits, dresses, military uniforms. | — |
| Skin and cloth materials (item 4) | Same fix for every cast. | Same. | — |
| Face shapes and lip sync (Photohuman exports 52 ARKit shapes; TalkingHead https://github.com/met4citizen/talkinghead does real-time lip sync) | Dialogue scenes with witnesses and survivors. | Interviews, interrogations told through testimony. | — |
| Cinematic camera and trailer tooling (cinematic skill) | Cutscenes, title sequences, archival-film grain look. | Same. | Shot tables cut to music; frame-by-frame offline render for trailers. |
| Narrative structure (History Stories markdown stories; ink https://github.com/inkle/ink; Yarn Spinner) | Branching testimony and investigation. | Document vs disputed flags per scene, matching the CIA notes' rules. | Store stories as text files with sources. |
| Evaluator loop (History Stories) | A separate reviewer grades each build against a rubric before it is shown. | Same. | Same. |

Content rules from /workspace/history-games/README.md still apply: Nazi material is told through victims, survivors, resisters and witnesses; keep Cuba balanced; separate documented from disputed CIA claims; no how-to for violence.

## 4. Free AI 3D generators: license and cost

| Tool | Cost | License of output | Notes |
|---|---|---|---|
| **Microsoft TRELLIS.2** (image to 3D) | Free to run on the official Hugging Face Space https://huggingface.co/spaces/microsoft/TRELLIS.2 (no GPU needed locally); about $0.25–0.35 per model on fal per threejsresources | **MIT** (model card), commercial use allowed | Best free option with clean rights. Single image input, so make a clean turnaround view first. |
| **Meshy** free plan | $0, 100 credits a month, no card | **CC BY 4.0**: commercial use allowed with credit to Meshy | Supports multi-image to 3D, which Le Premier Voyage used for historical accuracy. Paid plans give private ownership. |
| **Tripo** free plan | Free tier, about 200 credits | Tripo's own help pages say free outputs are public and **not for commercial use**, and Tripo keeps rights; paid plans allow commercial use | Used by claude-game-characters and Sumiro, but don't ship free-tier Tripo output. |
| **Hunyuan3D 2.1** | Free weights, self-host | Tencent community license: not licensed in the EU, UK or South Korea; separate license above 1M monthly users | Usable in the US, but check territory terms. |
| **Step1X-3D** | Free weights | Apache 2.0 | Self-host. |

Sources: https://threejsresources.com/ai/models (checked 7 Dec 2026), Meshy help center licensing pages, Tripo help pages "Commercial Use Rights" and "Free Plan Features", Hugging Face microsoft/TRELLIS.2-4B model card.

**Recommendation:** use TRELLIS.2 (free, MIT) for the 1985 character and for brownstone facade pieces made from reference images; use Meshy free (CC BY 4.0, credit required) if multi-image input gives better facades. Keep MakeHuman (CC0) as the fallback body.

## 5. Top 5 to apply now

1. Window depth plus interior-mapped rooms, with per-window variation (item 1).
2. Modular brownstone/tenement kit with cornices, sills, stoops and weathering, assembled with variation (item 2).
3. Character material split: skin, hair, cloth, eyes, rim light (item 4).
4. Reference-sheet character through TRELLIS.2 or Meshy, cleaned and retargeted in Blender, compared side by side with the current cast (item 3).
5. Baked lightmaps and probes for the beauty corner, plus the AI-reference review loop before anything is shown (items 5–6).
