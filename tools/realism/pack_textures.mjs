// Pack CC0 PBR maps and the night HDRI into public/realism for the isolated street test.
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';

const SRC = process.env.REALISM_SRC || '/tmp/realism-src';
const OUT = 'public/realism';
fs.mkdirSync(path.join(OUT, 'tex'), { recursive: true });
fs.mkdirSync(path.join(OUT, 'hdri'), { recursive: true });

const sets = {
  asphalt: 'asphalt_02',
  pavement: 'concrete_pavement',
  brick: 'red_brick_03',
  brick_paint: 'painted_worn_brick',
  concrete: 'concrete_wall_008',
};
const maps = [
  ['diff', true],
  ['nor_gl', false],
  ['rough', false],
  ['ao', false],
];

for (const [name, id] of Object.entries(sets)) {
  for (const [mp] of maps) {
    const src = path.join(SRC, 'tex', id, `${id}_${mp}_1k.jpg`);
    const dest = path.join(OUT, 'tex', `${name}_${mp === 'nor_gl' ? 'n' : mp === 'diff' ? 'd' : mp === 'rough' ? 'r' : 'ao'}.webp`);
    await sharp(src).resize(1024, 1024).webp({ quality: 82 }).toFile(dest);
    console.log(dest);
  }
}

for (const h of ['cobblestone_street_night_1k.hdr', 'urban_street_01_1k.hdr']) {
  fs.copyFileSync(path.join(SRC, 'hdri', h), path.join(OUT, 'hdri', h));
  console.log('hdri', h);
}
