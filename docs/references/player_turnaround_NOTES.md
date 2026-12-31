# Player turnaround, 1985 NYC: notes

**This is an AI concept, not a photo.** The three views were generated with an image model for The Long Beat, then cleaned up with PIL (background flattened, figures scaled to one height, sheet laid out). Do not present them as photographs or as a real person.

## Files

| File | Size | What it is |
|---|---|---|
| `player_turnaround_1985.png` | 2280×1340 | Sheet: front, side (left profile), back. Small grey labels sit below the feet and do not touch the figures. |
| `player_front.png` | 652×1420 | Front view only, no text, about 110 px margin around the figure. For image-to-3D (TRELLIS.2, Meshy). |
| `player_side.png` | 475×1421 | Side view only, facing left, no text, same margin. |
| `player_back.png` | 650×1420 | Back view only, no text, same margin. |

All four are real PNG files (RGB). The figure is the same height in each single view (about 1200 px from the top of the beanie to the sole).

## Outfit spec

- Man, about 30, short dark hair and stubble, medium skin tone.
- Charcoal knit beanie, ribbed, pulled down to the ears.
- Worn dark brown leather jacket, zip front, waist length, slightly creased and scuffed, worn open. Chest pocket with a zip on the wearer's left (seen on the viewer's right in the front view). Back has a horizontal yoke seam.
- Grey hooded sweatshirt under the jacket, hood down and bunched at the back of the neck.
- Straight-leg medium blue jeans, slightly faded at the thighs, two back pockets.
- Worn off-white canvas low-top sneakers with light soles, jeans cuffed slightly over them.
- Pose: relaxed standing pose, arms down and slightly away from the body in front and back, feet apart.

## Colours (median samples from the cleaned PNGs; lighting shifts them a little between views)

| Part | Hex | Notes |
|---|---|---|
| Background | #D6D6D6 | Flat light grey in all views. |
| Beanie | #38393D | Side reads #2E2E2F, back #353537. |
| Leather jacket, lit | #5E5854 to #4B403B | Front chest and sleeve. |
| Leather jacket, mid | #443932 to #4F4A47 | Side and back panels. |
| Leather jacket, dark creases | #16120E | Deep folds. |
| Hoodie | #595959 | Back hood #545456. |
| Jeans, faded thigh | #5E6772 | Front. |
| Jeans, main | #38465A to #3D4A5B | Side and back; darker lower leg on the front reads #2C3B4A. |
| Sneakers | #D7CFC6 | Off-white canvas, worn; highlights reach about #E2DBD4. |
| Skin | #9A6A5D | Front face; side face is lighter, about #C69783. |

## Consistency between views

Good overall. Same man, same outfit, same colours, and the same proportions in all three views. Before scaling, the generated figures measured 1069 px (front), 1065 px (side) and 1070 px (back) from head to sole, within about 0.5%. They were scaled to one height and lined up on the soles for the sheet.

Remaining differences to watch when modelling:

1. **Arms in the side view** hang closer to the body than in the front and back views, where the hands sit a little away from the thighs. Treat the front/back arm gap as the target for an A-pose.
2. **Hood:** in the back view the hood is a large, clearly grey mass on the shoulders. In the side view it reads smaller and darker, close to the jacket colour.
3. **Jacket length and hem:** the hem sits at about the same height in all views, but the front hem is slightly open and the back hem is straight.
4. **Sneakers:** the front view shows both shoes turned slightly outward; the side view shows the near shoe in profile with the far shoe partly behind it. Sole thickness matches.
5. **Background and shadows:** the generator gave a vertical grey gradient (about #C8C4C3 at the top to #E0DDDA at the bottom) and soft shadows under and beside the shoes. These were replaced with flat #D6D6D6. A faint darker fringe can remain right at the sole edges.
6. **Not truly orthographic:** the views are generated "flat" views, not measured orthographic projections. Expect small perspective differences; use the front view as the master for proportions.
7. Side view is a left profile (the man faces the viewer's left). Mirror it if the 3D tool expects a right profile.
