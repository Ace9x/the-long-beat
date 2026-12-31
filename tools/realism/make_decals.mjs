// Original decals for the 1985 realism street: parallax room atlas, signs, graffiti, paint wear, puddles.
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';

const OUT = 'public/realism/tex';
fs.mkdirSync(OUT, { recursive: true });

function hash(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

async function writeRaw(name, w, h, rgba) {
  const dest = path.join(OUT, name);
  await sharp(Buffer.from(rgba), { raw: { width: w, height: h, channels: 4 } }).webp({ quality: 86 }).toFile(dest);
  console.log('wrote', dest);
}

function setPx(px, w, x, y, r, g, b, a = 255) {
  if (x < 0 || y < 0 || x >= w) return;
  const o = (y * w + x) * 4;
  px[o] = r; px[o + 1] = g; px[o + 2] = b; px[o + 3] = a;
}

async function interiors() {
  const cols = 4, rows = 4, cell = 256;
  const w = cols * cell, h = rows * cell;
  const px = new Uint8Array(w * h * 4);
  const rooms = [
    { lit: 1, warm: 1, wall: [168, 132, 92], lamp: [255, 206, 140], kind: 'curtain' },
    { lit: 1, warm: 1, wall: [150, 118, 84], lamp: [255, 176, 96], kind: 'blinds' },
    { lit: 1, warm: 0, wall: [92, 108, 124], lamp: [170, 210, 255], kind: 'tv' },
    { lit: 1, warm: 1, wall: [176, 150, 112], lamp: [255, 224, 170], kind: 'lamp' },
    { lit: 0, warm: 0, wall: [28, 26, 24], lamp: [40, 38, 36], kind: 'dark' },
    { lit: 1, warm: 1, wall: [142, 96, 72], lamp: [255, 150, 80], kind: 'kitchen' },
    { lit: 0, warm: 1, wall: [36, 30, 26], lamp: [50, 40, 32], kind: 'dark' },
    { lit: 1, warm: 0, wall: [110, 124, 118], lamp: [190, 230, 220], kind: 'fluoro' },
    { lit: 1, warm: 1, wall: [160, 124, 88], lamp: [255, 198, 128], kind: 'curtain' },
    { lit: 1, warm: 1, wall: [132, 110, 86], lamp: [255, 170, 100], kind: 'blinds' },
    { lit: 0, warm: 0, wall: [22, 22, 24], lamp: [30, 32, 36], kind: 'dark' },
    { lit: 1, warm: 0, wall: [86, 98, 120], lamp: [150, 190, 255], kind: 'tv' },
    { lit: 1, warm: 1, wall: [170, 140, 100], lamp: [255, 214, 150], kind: 'lamp' },
    { lit: 1, warm: 1, wall: [148, 108, 78], lamp: [255, 160, 90], kind: 'kitchen' },
    { lit: 1, warm: 0, wall: [100, 112, 128], lamp: [180, 210, 255], kind: 'fluoro' },
    { lit: 1, warm: 1, wall: [158, 126, 90], lamp: [255, 190, 120], kind: 'curtain' },
  ];
  for (let i = 0; i < 16; i++) {
    const room = rooms[i];
    const cx = (i % cols) * cell, cy = Math.floor(i / cols) * cell;
    for (let y = 0; y < cell; y++) {
      for (let x = 0; x < cell; x++) {
        const u = x / cell, v = y / cell;
        let [r, g, b] = room.wall;
        const n = hash(i * 19 + x * 0.13 + y * 0.17);
        r *= 0.92 + n * 0.12; g *= 0.92 + n * 0.12; b *= 0.92 + n * 0.12;
        // ceiling and floor
        if (v < 0.16) { r *= 0.55; g *= 0.55; b *= 0.58; }
        if (v > 0.78) { r *= 0.42; g *= 0.38; b *= 0.34; }
        // side wall shading
        if (u < 0.08 || u > 0.92) { r *= 0.62; g *= 0.62; b *= 0.64; }
        // picture frame
        if (u > 0.38 && u < 0.62 && v > 0.28 && v < 0.48) {
          const border = u < 0.40 || u > 0.60 || v < 0.30 || v > 0.46;
          if (border) { r = 60; g = 42; b = 28; }
          else { r = room.lamp[0] * 0.45; g = room.lamp[1] * 0.4; b = room.lamp[2] * 0.35; }
        }
        // furniture block
        if (v > 0.62 && v < 0.80 && u > 0.18 && u < 0.55) {
          r *= 0.35; g *= 0.32; b *= 0.3;
        }
        if (room.kind === 'curtain' && (u < 0.22 || u > 0.78) && v > 0.12 && v < 0.78) {
          r = 90 + (u < 0.22 ? 20 : 0); g = 36; b = 32;
        }
        if (room.kind === 'blinds' && v > 0.14 && v < 0.72 && Math.floor(v * 28) % 2 === 0) {
          r *= 0.7; g *= 0.68; b *= 0.64;
        }
        if (room.kind === 'tv' && u > 0.58 && u < 0.86 && v > 0.50 && v < 0.68) {
          r = 40; g = 80; b = 140;
        }
        if (room.kind === 'lamp' && Math.hypot(u - 0.72, v - 0.42) < 0.08) {
          r = room.lamp[0]; g = room.lamp[1]; b = room.lamp[2];
        }
        if (room.kind === 'kitchen' && v > 0.58 && v < 0.74 && u > 0.55) {
          r = 180; g = 180; b = 170;
        }
        if (room.kind === 'fluoro' && v < 0.2) {
          r = 200; g = 220; b = 210;
        }
        if (!room.lit) { r *= 0.35; g *= 0.35; b *= 0.38; }
        const o = ((cy + y) * w + (cx + x)) * 4;
        px[o] = Math.max(0, Math.min(255, r));
        px[o + 1] = Math.max(0, Math.min(255, g));
        px[o + 2] = Math.max(0, Math.min(255, b));
        px[o + 3] = 255;
      }
    }
  }
  await writeRaw('window_interiors.webp', w, h, px);
}

async function svgPng(name, svg) {
  await sharp(Buffer.from(svg)).png().toFile(path.join(OUT, name));
  console.log('wrote', name);
}

async function signs() {
  await svgPng('bodega_sign.png', `<?xml version="1.0"?>
    <svg xmlns="http://www.w3.org/2000/svg" width="1024" height="256">
      <rect width="100%" height="100%" fill="#7a140e"/>
      <rect x="12" y="12" width="1000" height="232" fill="none" stroke="#ffd27a" stroke-width="10"/>
      <text x="50%" y="48%" text-anchor="middle" font-family="Arial Black, Arial" font-size="96" fill="#ffe7a8">CORNER DELI</text>
      <text x="50%" y="80%" text-anchor="middle" font-family="Arial" font-size="40" fill="#ffb08a">GROCERY · COFFEE · OPEN LATE</text>
    </svg>`);
  await svgPng('phone_sign.png', `<?xml version="1.0"?>
    <svg xmlns="http://www.w3.org/2000/svg" width="512" height="128">
      <rect width="100%" height="100%" fill="#1d4f9a"/>
      <text x="50%" y="68%" text-anchor="middle" font-family="Arial Black, Arial" font-size="64" fill="#f4f7fb">TELEPHONE</text>
    </svg>`);
  await svgPng('taxi_sign.png', `<?xml version="1.0"?>
    <svg xmlns="http://www.w3.org/2000/svg" width="256" height="64">
      <rect width="100%" height="100%" fill="#f0d878"/>
      <text x="50%" y="70%" text-anchor="middle" font-family="Arial Black, Arial" font-size="40" fill="#1a1a1a">TAXI</text>
    </svg>`);
  await svgPng('news_head.png', `<?xml version="1.0"?>
    <svg xmlns="http://www.w3.org/2000/svg" width="256" height="128">
      <rect width="100%" height="100%" fill="#f2efe4"/>
      <text x="50%" y="42%" text-anchor="middle" font-family="Times New Roman, serif" font-size="36" fill="#111">THE LEDGER</text>
      <text x="50%" y="78%" text-anchor="middle" font-family="Arial" font-size="22" fill="#333">CITY FINAL</text>
    </svg>`);
}

async function graffiti() {
  const w = 1024, h = 512;
  const px = new Uint8Array(w * h * 4);
  // transparent tags
  const tags = [
    { x: 80, y: 180, c: [220, 40, 50], s: 1.0 },
    { x: 420, y: 240, c: [40, 180, 90], s: 1.2 },
    { x: 700, y: 160, c: [240, 200, 40], s: 0.9 },
  ];
  for (const t of tags) {
    for (let i = 0; i < 1800; i++) {
      const a = hash(i * 3.1 + t.x) * Math.PI * 2;
      const rad = hash(i * 7.7 + t.y) * 70 * t.s;
      const x = Math.round(t.x + Math.cos(a) * rad * 1.6);
      const y = Math.round(t.y + Math.sin(a * 1.7) * rad * 0.7);
      for (let oy = -2; oy <= 2; oy++) for (let ox = -3; ox <= 3; ox++) {
        const xx = x + ox, yy = y + oy;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const o = (yy * w + xx) * 4;
        px[o] = t.c[0]; px[o + 1] = t.c[1]; px[o + 2] = t.c[2]; px[o + 3] = 210;
      }
    }
  }
  await writeRaw('graffiti.webp', w, h, px);
}

async function awning() {
  const w = 512, h = 256;
  const px = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const stripe = Math.floor(x / 32) % 2 === 0;
      const wear = 0.82 + 0.18 * hash(x * 0.17 + y * 0.31);
      const o = (y * w + x) * 4;
      if (stripe) { px[o] = 140 * wear; px[o + 1] = 28 * wear; px[o + 2] = 24 * wear; }
      else { px[o] = 220 * wear; px[o + 1] = 210 * wear; px[o + 2] = 190 * wear; }
      px[o + 3] = 255;
    }
  }
  await writeRaw('awning.webp', w, h, px);
}

async function puddles() {
  const w = 1024, h = 1024;
  const px = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const n = 0.55 * hash(Math.floor(x / 18) * 13 + Math.floor(y / 18) * 7)
        + 0.3 * hash(Math.floor(x / 7) * 3 + Math.floor(y / 9) * 11)
        + 0.15 * hash(x * 0.13 + y * 0.07);
      const puddle = Math.max(0, Math.min(1, (n - 0.52) / 0.22));
      const v = Math.round(puddle * 255);
      setPx(px, w, x, y, v, v, v);
    }
  }
  await writeRaw('puddle_mask.webp', w, h, px);
}

async function laneWear() {
  const w = 256, h = 1024;
  const px = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const edge = Math.min(u, 1 - u);
      const wear = hash(Math.floor(x / 3) + Math.floor(y / 5) * 17);
      const crack = hash(y * 0.2) > 0.82 && wear > 0.55;
      const a = edge > 0.18 && !crack ? Math.round(210 * (0.45 + 0.55 * wear) * Math.min(1, (edge - 0.18) * 8)) : 0;
      const o = (y * w + x) * 4;
      px[o] = 214; px[o + 1] = 206; px[o + 2] = 176; px[o + 3] = a;
    }
  }
  await writeRaw('lane_wear.webp', w, h, px);
}

await interiors();
await signs();
await graffiti();
await awning();
await puddles();
await laneWear();
