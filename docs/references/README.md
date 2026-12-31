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
