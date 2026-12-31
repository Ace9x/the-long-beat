# Realism requirements

Keep the current night grade and rain. Judge the comparison corner, not a new map.

## Lighting

- Judge night light, sodium colour, wetness and steam against `board/board_01` through `board_14`.
- Sodium lamp pools fall off on the road and sidewalk. Upper walls stay darker than the street, as in `board_13`. The comparison corner carries baked pools and contact shadows under the player and nearby cars.
- People pick up a warm rim from the street lamps.
- Steam near a lamp reads amber, as in `board_04`.
- Wet asphalt carries stretched lamp and sign reflections, with dark road between them, as in `board_01`, `board_03` and `board_08`.
- Near walls stay free of rainbow or chromatic streaks.
- Highlight gates: at most 3% of a pose frame above luma 230, and no glare patch over 1% of the frame.
- The warm live-map grade stays. Do not cool the street to chase the old saturation cap.

## Buildings

Owned by the buildings crew. A pass that touches facades must still meet this bar:

- Windows have a recessed frame, sill and lintel, and a room behind the glass.
- Each window is independently dark, warm, cool or curtained.
- Brownstone and tenement faces use a modular kit: cornice, stoop or shop, fire escape, more than one bay layout.
- Drip and soot weathering on the street faces near the three cameras.
- At least four facade variants so the same bay does not tile unchanged.

## Characters

Owned by the character crew. A pass that touches the cast must still meet this bar:

- The player reads as a person in a 1985 suit, with separate skin, hair, cloth and eye materials.
- Skin has a little sheen. Idle and walk clips stay on the rig.
- Only CC0, CC BY, MIT or another license that allows this commercial prototype. Credit every source. Do not ship Tripo free-tier output.

## Props

- Use the 1985 kit in `public/models/nyc1985/`: cab, patrol car, bus, meter, payphone, news box, hydrant, wire basket.
- Period billboard faces on the street blades. No blank neon slabs.

## Delivery

- Browser, mid-range GPU. Compress new maps.
- Same three cameras every pass, plus the 10-second on-foot walk.
- Pull request shows old, new and reference. Say what still falls short.
