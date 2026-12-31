// Pack CC0 PBR maps into public/realism/tex as 1K WebP for the 1985 street assets.
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';

const SRC = process.env.REALISM_SRC || '/tmp/realism-src';
const OUT = 'public/realism/tex';
fs.mkdirSync(OUT, { recursive: true });

async function pack(src, dest, srgbHint) {
  if (!fs.existsSync(src)) {
    console.log('missing', src);
    return;
  }
  await sharp(src).resize(1024, 1024, { fit: 'fill' }).webp({ quality: srgbHint ? 84 : 80 }).toFile(dest);
  console.log(dest);
}

const ph = {
  brick: 'red_bricks_04',
  brownstone: 'brown_brick_02',
  brick_paint: 'painted_worn_brick',
  brick_yellow: 'yellow_bricks',
  stone: 'sandstone_blocks_05',
  limestone: 'large_sandstone_blocks_01',
  plaster: 'plaster_brick_01',
  asphalt_ph: 'asphalt_04',
  pavement: 'concrete_pavement',
  pavement_dirty: 'pavement_03',
  concrete: 'dirty_concrete',
  wall_concrete: 'concrete_wall_008',
  rust: 'rusty_metal_02',
  shutter: 'rusty_metal_shutter',
  metal: 'metal_plate',
};
const maps = [
  ['diff', 'd', true],
  ['nor_gl', 'n', false],
  ['rough', 'r', false],
  ['ao', 'ao', false],
];

for (const [name, id] of Object.entries(ph)) {
  for (const [mp, suffix, srgb] of maps) {
    await pack(
      path.join(SRC, 'tex', id, `${id}_${mp}_1k.jpg`),
      path.join(OUT, `${name}_${suffix}.webp`),
      srgb,
    );
  }
}

const acg = {
  asphalt: ['Road012A_1K-JPG', 'Road012A'],
  asphalt_worn: ['Asphalt031_1K-JPG', 'Asphalt031'],
  curb: ['Concrete034_1K-JPG', 'Concrete034'],
  slabs: ['PavingStones036_1K-JPG', 'PavingStones036'],
  brick_acg: ['Bricks085_1K-JPG', 'Bricks085'],
};
const acgMaps = [
  ['Color', 'd', true],
  ['NormalGL', 'n', false],
  ['Roughness', 'r', false],
  ['AmbientOcclusion', 'ao', false],
];
for (const [name, [folder]] of Object.entries(acg)) {
  for (const [mp, suffix, srgb] of acgMaps) {
    await pack(
      path.join(SRC, 'ambientcg', folder, `${folder}_${mp}.jpg`),
      path.join(OUT, `${name}_${suffix}.webp`),
      srgb,
    );
  }
}
