// Encode street PBR maps to KTX2 for the realism page.
import fs from 'fs';
import path from 'path';
import { encodeToKTX2 } from 'ktx2-encoder';
import sharp from 'sharp';

async function imageDecoder(buffer) {
  const { data, info } = await sharp(Buffer.from(buffer)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data: new Uint8Array(data), width: info.width, height: info.height };
}

const DIR = 'public/realism/tex';
const names = [
  'asphalt_d', 'asphalt_n', 'asphalt_r',
  'concrete_d', 'concrete_n', 'concrete_r',
  'curb_d', 'curb_n', 'curb_r',
  'puddle_mask',
];

for (const name of names) {
  const src = path.join(DIR, `${name}.webp`);
  if (!fs.existsSync(src)) {
    console.log('missing', src);
    continue;
  }
  const input = new Uint8Array(fs.readFileSync(src));
  const srgb = name.endsWith('_d') || name === 'puddle_mask';
  const out = await encodeToKTX2(input, {
    isUASTC: !name.endsWith('_n'),
    isKTX2File: true,
    generateMipmap: true,
    isPerceptual: srgb,
    isSetKTX2SRGBTransferFunc: srgb,
    imageDecoder,
  });
  const dest = path.join(DIR, `${name}.ktx2`);
  fs.writeFileSync(dest, out);
  console.log(dest, out.byteLength);
}
