// Grime and worn-paint decals for the 1985 street.
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';

const OUT = 'public/realism/tex';
fs.mkdirSync(OUT, { recursive: true });

function hash(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

async function write(name, w, h, px) {
  await sharp(Buffer.from(px), { raw: { width: w, height: h, channels: 4 } }).webp({ quality: 84 }).toFile(path.join(OUT, name));
  console.log('wrote', name);
}

async function grime() {
  const w = 512, h = 512;
  const px = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const n = hash(x * 0.07 + y * 0.11) * 0.6 + hash(Math.floor(x / 9) + Math.floor(y / 7) * 13) * 0.4;
      const edge = Math.min(x, y, w - 1 - x, h - 1 - y) / 80;
      const a = Math.round(Math.max(0, Math.min(1, (n - 0.35) * 1.4)) * Math.min(1, edge) * 170);
      const o = (y * w + x) * 4;
      px[o] = 28; px[o + 1] = 24; px[o + 2] = 20; px[o + 3] = a;
    }
  }
  await write('grime.webp', w, h, px);
}

async function worn() {
  const w = 512, h = 256;
  const px = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const flake = hash(Math.floor(x / 4) * 3 + Math.floor(y / 3) * 9);
      const a = flake > 0.42 ? Math.round(150 * flake) : 0;
      const o = (y * w + x) * 4;
      px[o] = 168; px[o + 1] = 150; px[o + 2] = 112; px[o + 3] = a;
    }
  }
  await write('worn_paint.webp', w, h, px);
}

await grime();
await worn();
