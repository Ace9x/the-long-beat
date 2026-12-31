# Realism references

Every lighting or integration pass starts here. Buildings and characters are owned by their crews; this folder holds the shared targets, cameras, gates and decisions.

## Start a pass

1. Read `SPEC.md`, `CAMERAS.md`, `GATES.md`, `DECISIONS.md` and `LIGHTING.md`.
2. Judge the three cameras against `board/board_01` through `board_14` and the game links in `TARGETS.md`.
3. Run `npm run build && npm run playtest`. The capture fails if the highlight gates regress or a frame shows a rainbow wall streak.
4. Post `old | new | reference` for onfoot, curb and drive on the pull request. Do not merge unless the owner says so.

## What lives here

| File | Role |
|---|---|
| `board/` | Licensed night photographs `board_01`–`board_14`, plus `SOURCES.md` |
| `frames/` | Earlier night photographs kept for the previous comparison column |
| `TARGETS.md` | Board index, and GTA IV, Mafia Definitive Edition and Watch Dogs links |
| `LIGHTING.md` | How the current night lighting compares with the board |
| `SPEC.md` | Realism requirements for lighting, buildings, characters and props |
| `CAMERAS.md` | The three locked camera poses and the 10-second walk |
| `GATES.md` | Numeric gates and the artifact check |
| `gates.json` | Machine-readable gates and the last accepted baseline |
| `DECISIONS.md` | Technical decisions that later passes must not silently undo |

## Player turnaround

`player_front.png`, `player_side.png`, `player_back.png`, and `player_turnaround_1985.png` are AI concept art made for The Long Beat. They are not photographs and not a real person. Notes and colour samples are in `player_turnaround_NOTES.md`.

The front view is the proportion master. The outfit is a man about 30 in a charcoal beanie, worn brown leather jacket, grey hoodie, straight-leg jeans, and off-white sneakers.

## Period street photos

board_15 through board_20 are Wikimedia Commons photographs from 1979 to 1985. They were used for pedestrian clothing and street fabric. Licences below were read from each Commons file page.

| File | Author | Date | Licence |
|---|---|---|---|
| board_15_st_marks_east_village_tenements_1979.jpg | John Maher | 1979-09 | Public domain in the US |
| board_16_clinton_delancey_fire_escapes_1982.jpg | Gerd Eichmann | 1982-05-01 | CC BY-SA 4.0 |
| board_17_penn_street_brooklyn_brownstones_1982.jpg | Gerd Eichmann | 1982-05-07 | CC BY-SA 4.0 |
| board_18_delancey_tenement_fire_escapes_1982.jpg | Gerd Eichmann | 1982-05-01 | CC BY-SA 4.0 |
| board_19_harlem_125th_storefronts_1982.jpg | Gerd Eichmann | 1982-05-04 | CC BY-SA 4.0 |
| board_20_mott_street_tenements_1985.jpg | Jeff5102 | 1985 | CC BY-SA 4.0 |
