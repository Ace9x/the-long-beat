# 1985 street assets

Drop-in GLBs for the live East New York map. Each file is Y-up, origin on the ground at the footprint center, and the nose or street face points toward +Z. Load with `GLTFLoader` and `MeshoptDecoder`. Textures are embedded WebP.

| Asset | Path | Size | Triangles | Bounds (X × Y × Z, m) | License |
|---|---|---:|---:|---|---|
| 1985 cab | `public/models/nyc1985/cab_1985.glb` | 292 KB | 41,470 | 1.75 × 1.73 × 4.70 | CC0 mesh from tevy City Taxi, dressed here |
| 1985 patrol sedan | `public/models/nyc1985/police_1985.glb` | 286 KB | 40,906 | 1.79 × 1.54 × 4.70 | CC0 mesh from tevy City Taxi, dressed here |
| RTS-style bus | `public/models/nyc1985/rts_bus.glb` | 194 KB | 34,110 | 3.16 × 3.32 × 12.28 | Original, built in Blender for this project |
| Coin meter | `public/models/nyc1985/coin_meter.glb` | 28 KB | 1,300 | 0.21 × 1.44 × 0.24 | Original, built in Blender for this project |
| Open payphone | `public/models/nyc1985/payphone.glb` | 68 KB | 8,106 | 0.76 × 2.15 × 0.50 | Original, built in Blender for this project |
| News box | `public/models/nyc1985/news_box.glb` | 178 KB | 3,382 | 0.60 × 1.12 × 0.55 | Grab3D newspaper stand, CC0 |
| Wire litter basket | `public/models/nyc1985/wire_basket.glb` | 18 KB | 3,780 | 0.57 × 0.88 × 0.57 | Original, built in Blender for this project |
| Hydrant | `public/models/nyc1985/hydrant.glb` | 367 KB | 13,974 | 0.47 × 0.82 × 0.42 | Grab3D fire hydrant, CC0 |

## Notes for the live map

- The cab is a boxy 1985 sedan with taxi yellow paint, a checker band, and a roof lantern. It stands in for the Checker / Caprice cab. Wheels are separate nodes: `wheel_FL`, `wheel_FR`, `wheel_RL`, `wheel_RR`.
- The patrol sedan uses the same body with a white and blue two-tone, a roof light bar, and `POLICE` door marks. It does not use a real department shield.
- The bus is a 40 ft RTS-style transit bus with rounded nose and tail, a curved windshield, wheel wells, a roof AC pod, curb-side doors, a slightly rising side window line, and a destination sign reading `B12 EAST NY`. The route mark is generic, not an agency logo.
- The meter is a mechanical single-head coin meter, 1.44 m, with a dome and a dial. It has no keypad and no display.
- The payphone is an open pedestal with side wings, a hood, a handset, and a keypad. Hood height is 2.15 m.
- Close-up turntables are in `screenshots/assets/`.

## Sources

- tevy, City Taxi, CC0 1.0: https://tevy.dev/models/city-taxi/v1/lod0.glb. Geometry source for the cab and the patrol sedan. The KTX2 maps were removed so the body could be repainted; the mesh, glass, chrome, lamps, and wheels are the downloaded model.
- Grab3D, newspaper stand and fire hydrant, CC0 1.0. Already in `public/realism/models/newsstand.glb` and `public/realism/models/hydrant_us.glb`. Re-exported, grounded, and meshopt-compressed.
- The bus was built by `tools/nyc1985/build_rts_bus.py`. The meter, payphone, and wire basket were built by `tools/nyc1985/finish_assets.py`.
- Rebuild: the prepared taxi mesh is stored at `assets-src/nyc1985/city_taxi_geom.glb`. Then run `blender --background --python tools/nyc1985/finish_assets.py` and meshopt-compress with `gltf-transform optimize --compress meshopt --texture-compress webp --simplify false`.

Kenney, Quaternius, Sketchfab, and paid vehicle packs were not used. No untextured primitive vehicles are in this set.
