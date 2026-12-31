// Build old | new | reference strips for the buildings PR.
import sharp from 'sharp';
import fs from 'fs';
import path from 'path';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const SHOTS = path.join(ROOT, 'screenshots/buildings');
const REFS = path.join(ROOT, 'docs/references');
const H = 420;
const PAIRS = [
  ['onfoot', 'old_onfoot.png', 'new_onfoot.png', 'board_18_delancey_tenement_fire_escapes_1982.jpg', 'board_06_rainy_avenue_a_tenements_night.jpg'],
  ['curb', 'old_curb.png', 'new_curb.png', 'board_16_clinton_delancey_fire_escapes_1982.jpg', 'board_07_on_avenue_a_wet_tenement_night.jpg'],
  ['drive', 'old_drive.png', 'new_drive.png', 'board_15_st_marks_east_village_tenements_1979.jpg', 'board_14_west_42nd_street_night_1984.jpg'],
];
async function tile(file, cap) {
  const img = sharp(file).resize({ height: H });
  const buf = await img.png().toBuffer();
  const meta = await sharp(buf).metadata();
  const svg = Buffer.from(`<svg width="${meta.width}" height="28"><rect width="100%" height="28" fill="#000"/><text x="8" y="19" fill="#fff" font-size="14" font-family="sans-serif">${cap}</text></svg>`);
  return sharp(buf).composite([{ input: svg, top: 0, left: 0 }]).png().toBuffer();
}
for (const [name, oldF, newF, refA, refB] of PAIRS) {
  const files = [
    [path.join(SHOTS, oldF), 'OLD'],
    [path.join(SHOTS, newF), 'NEW'],
    [path.join(REFS, refA), 'REF architecture'],
    [path.join(REFS, refB), 'REF night / period'],
  ];
  if (files.some(([f]) => !fs.existsSync(f))) { console.log('skip', name, 'missing file'); continue; }
  const tiles = [];
  for (const [f, cap] of files) tiles.push(await tile(f, cap + '  ' + path.basename(f)));
  const metas = await Promise.all(tiles.map(t => sharp(t).metadata()));
  const W = metas.reduce((s, m) => s + m.width, 0) + 12 * (tiles.length - 1);
  let x = 0;
  const composites = tiles.map((input, i) => { const left = x; x += metas[i].width + 12; return { input, left, top: 0 }; });
  const dest = path.join(SHOTS, `compare_${name}.png`);
  await sharp({ create: { width: W, height: H, channels: 3, background: '#0c0c0c' } }).composite(composites).png().toFile(dest);
  console.log('wrote', dest);
}
