// Build old | new | board strips for the combined live-map pass.
import sharp from 'sharp';
import fs from 'fs';
import path from 'path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const OUT = path.join(ROOT, 'screenshots/combined');
const REFS = path.join(ROOT, 'docs/references');
const H = 420;
const PAIRS = [
  ['onfoot', 'screenshots/live-map/live_after_onfoot.png', 'screenshots/playtest/onfoot.png', 'docs/references/board/board_06_rainy_avenue_a_tenements_night.jpg'],
  ['curb', 'screenshots/live-map/live_after_curb.png', 'screenshots/playtest/curb.png', 'docs/references/board/board_07_on_avenue_a_wet_tenement_night.jpg'],
  ['drive', 'screenshots/live-map/live_after_drive.png', 'screenshots/playtest/drive.png', 'docs/references/board/board_08_first_avenue_rain_night.jpg'],
];

async function tile(file, cap) {
  const buf = await sharp(file).resize({ height: H }).png().toBuffer();
  const meta = await sharp(buf).metadata();
  const svg = Buffer.from(`<svg width="${meta.width}" height="28"><rect width="100%" height="28" fill="#000"/><text x="8" y="19" fill="#fff" font-size="14" font-family="sans-serif">${cap}</text></svg>`);
  return sharp(buf).composite([{ input: svg, top: 0, left: 0 }]).png().toBuffer();
}

fs.mkdirSync(OUT, { recursive: true });
for (const [name, oldF, newF, boardF] of PAIRS) {
  const files = [
    [path.join(ROOT, oldF), 'OLD'],
    [path.join(ROOT, newF), 'NEW'],
    [path.join(ROOT, boardF), 'BOARD'],
  ];
  if (files.some(([f]) => !fs.existsSync(f))) {
    console.log('skip', name, files.filter(([f]) => !fs.existsSync(f)).map(([f]) => f));
    continue;
  }
  const tiles = [];
  for (const [f, cap] of files) tiles.push(await tile(f, cap + '  ' + path.basename(f)));
  const metas = await Promise.all(tiles.map(t => sharp(t).metadata()));
  const W = metas.reduce((s, m) => s + m.width, 0) + 12 * (tiles.length - 1);
  let x = 0;
  const composites = tiles.map((input, i) => { const left = x; x += metas[i].width + 12; return { input, left, top: 0 }; });
  const dest = path.join(OUT, `compare_${name}.png`);
  await sharp({ create: { width: W, height: H, channels: 3, background: '#0c0c0c' } }).composite(composites).png().toFile(dest);
  console.log('wrote', dest);
}
