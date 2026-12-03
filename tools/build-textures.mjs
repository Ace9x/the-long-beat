// Poly Haven (CC0) photo textures -> small WebP sets for the game + public/textures/detail.json
// (tile size in metres and mean colour, so facade detail can be normalised to the procedural tint).
import sharp from 'sharp'; import fs from 'fs'; import path from 'path';
const src = process.argv[2] || '../assets-src/polyhaven', out = 'public/textures';
const SETS = { // name: [source, metres per tile, diffuse px, normal px]
  brick_red: ['red_brick_03', 1.0, 512, 512], brick_red2: ['red_bricks_04', 2.5, 512, 512], brick_dark: ['dark_brick_wall', 1.05, 512, 512],
  brick_tan: ['yellow_bricks', 2.0, 512, 512], brick_paint: ['painted_worn_brick', 1.8, 512, 512], ashlar: ['large_sandstone_blocks_01', 3.0, 512, 512],
  limestone: ['concrete_wall_008', 2.7, 512, 256], asphalt: ['asphalt_02', 3.0, 1024, 512], pavement: ['concrete_pavement', 1.8, 1024, 512],
  roof: ['concrete_floor_02', 2.0, 512, 256],
};
const meta = {};
for (const [k, [s, m, dpx, npx]] of Object.entries(SETS)) {
  const d = path.join(src, s + '_Diffuse.jpg'), n = path.join(src, s + '_nor_gl.jpg'), r = path.join(src, s + '_Rough.jpg');
  await sharp(d).resize(dpx, dpx).webp({ quality: 80 }).toFile(path.join(out, k + '.webp'));
  await sharp(n).resize(npx, npx).webp({ quality: 85 }).toFile(path.join(out, k + '_n.webp'));
  if (k === 'asphalt' || k === 'pavement') await sharp(r).resize(512, 512).webp({ quality: 80 }).toFile(path.join(out, k + '_r.webp'));
  const st = await sharp(d).resize(64, 64).raw().toBuffer(); let a = [0, 0, 0];
  for (let i = 0; i < st.length; i += 3) for (let c = 0; c < 3; c++) a[c] += st[i + c];
  meta[k] = { src: 'polyhaven.com/a/' + s, metres: m, mean: a.map(v => +(v / (st.length / 3) / 255).toFixed(4)) };
}
fs.writeFileSync(path.join(out, 'detail.json'), JSON.stringify(meta, null, 1));
console.log(meta);
