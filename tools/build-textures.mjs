// Poly Haven (CC0) photo textures -> WebP + KTX2 sets for the game + public/textures/detail.json
// (tile size in metres and mean colour, so facade detail can be normalised to the procedural tint).
import sharp from 'sharp'; import fs from 'fs'; import path from 'path';
import { spawnSync } from 'child_process';
const src = process.argv[2] || 'assets-src/polyhaven';
const out = 'public/textures';
const toktx = process.env.TOKTX || '/tmp/enc/KTX-Software-4.3.2-Linux-x86_64/bin/toktx';
const SETS = { // name: [source folder, metres per tile, diffuse px, normal px]
  brick_red: ['red_brick_03', 1.0, 512, 512],
  brick_red2: ['red_bricks_04', 2.5, 512, 512],
  brick_dark: ['dark_brick_wall', 1.05, 512, 512],
  brick_tan: ['yellow_bricks', 2.0, 512, 512],
  brick_paint: ['painted_worn_brick', 1.8, 512, 512],
  brick_brown: ['brown_brick_02', 1.2, 512, 512],
  brick_weathered: ['brick_wall_11', 2.0, 512, 512],
  brick_soot: ['brick_wall_07', 2.2, 512, 512],
  ashlar: ['large_sandstone_blocks_01', 3.0, 512, 512],
  brownstone: ['sandstone_blocks_04', 2.4, 512, 512],
  limestone: ['concrete_wall_008', 2.7, 512, 256],
  asphalt: ['asphalt_02', 3.0, 1024, 512],
  pavement: ['concrete_pavement', 1.8, 1024, 512],
  roof: ['concrete_floor_02', 2.0, 512, 256],
};
function findMap(dir, id, kind) {
  const names = [
    `${id}_${kind}_1k.jpg`, `${id}_${kind}.jpg`,
    kind === 'diff' ? `${id}_Diffuse.jpg` : kind === 'nor_gl' ? `${id}_nor_gl.jpg` : `${id}_Rough.jpg`,
    kind === 'diff' ? `${id}_diff_2k.jpg` : kind === 'nor_gl' ? `${id}_nor_gl_2k.jpg` : `${id}_rough_2k.jpg`,
  ];
  for (const n of names) { const p = path.join(dir, n); if (fs.existsSync(p)) return p; }
  return null;
}
function encodeKtx(pngPath, ktxPath, srgb) {
  if (!fs.existsSync(toktx)) { console.warn('toktx missing, skip', ktxPath); return false; }
  const args = ['--t2', '--encode', 'uastc', '--uastc_quality', '2', '--zcmp', '18', '--genmipmap', '--assign_oetf', srgb ? 'srgb' : 'linear', ktxPath, pngPath];
  const r = spawnSync(toktx, args, { encoding: 'utf8' });
  if (r.status !== 0) { console.warn('toktx failed', ktxPath, r.stderr || r.stdout); return false; }
  return true;
}
fs.mkdirSync(out, { recursive: true });
const meta = {};
for (const [k, [s, m, dpx, npx]] of Object.entries(SETS)) {
  const dir = path.join(src, s);
  const d = findMap(dir, s, 'diff') || path.join(src, s + '_Diffuse.jpg');
  const n = findMap(dir, s, 'nor_gl') || path.join(src, s + '_nor_gl.jpg');
  const r = findMap(dir, s, 'rough') || path.join(src, s + '_Rough.jpg');
  if (!fs.existsSync(d)) { console.warn('missing diffuse for', k, d); continue; }
  await sharp(d).resize(dpx, dpx).webp({ quality: 80 }).toFile(path.join(out, k + '.webp'));
  if (fs.existsSync(n)) await sharp(n).resize(npx, npx).webp({ quality: 85 }).toFile(path.join(out, k + '_n.webp'));
  if (fs.existsSync(r)) await sharp(r).resize(512, 512).webp({ quality: 80 }).toFile(path.join(out, k + '_r.webp'));
  const tmpD = path.join('/tmp', k + '.png'), tmpN = path.join('/tmp', k + '_n.png'), tmpR = path.join('/tmp', k + '_r.png');
  await sharp(d).resize(dpx, dpx).png().toFile(tmpD);
  encodeKtx(tmpD, path.join(out, k + '.ktx2'), true);
  if (fs.existsSync(n)) { await sharp(n).resize(npx, npx).png().toFile(tmpN); encodeKtx(tmpN, path.join(out, k + '_n.ktx2'), false); }
  if (fs.existsSync(r)) { await sharp(r).resize(512, 512).png().toFile(tmpR); encodeKtx(tmpR, path.join(out, k + '_r.ktx2'), false); }
  const st = await sharp(d).resize(64, 64).raw().toBuffer(); let a = [0, 0, 0];
  for (let i = 0; i < st.length; i += 3) for (let c = 0; c < 3; c++) a[c] += st[i + c];
  meta[k] = { src: 'polyhaven.com/a/' + s, metres: m, mean: a.map(v => +(v / (st.length / 3) / 255).toFixed(4)), ktx2: fs.existsSync(path.join(out, k + '.ktx2')) };
}
fs.writeFileSync(path.join(out, 'detail.json'), JSON.stringify(meta, null, 1));
console.log(meta);
