// Build game-ready people from the MakeHuman cast exported by tools/cast.json (Dramatis, CC0 MakeHuman
// bodies/clothes + Quaternius UAL1 CC0 clips retargeted on). Drops face morphs, teeth, tongue; decimates;
// textures to 512 WebP; optional garment recolour (navy NYPD uniform); meshopt.
// usage: node tools/build-cast.mjs [srcDir] [outDir] [names...]
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions';
import { prune, dedup, weld, simplify, resample, meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import fs from 'fs'; import path from 'path';
const [src = '../assets-src/cast', out = 'public/models/cast', ...only] = process.argv.slice(2);
await MeshoptEncoder.ready; await MeshoptDecoder.ready; await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
// recolour: garment material name regex -> target rgb (0..1); texture luminance kept, hue replaced
const NAVY = [0.13, 0.16, 0.3], SHIRT = [0.33, 0.4, 0.6];
const VARIANTS = { // outName: [srcName, {materialRegex: rgb}]
  cop_a: ['cop_a', { garment_male_casualsuit01: NAVY }],
  danny75: ['danny75', { garment_male_casualsuit01: NAVY }],
};
const TEX = +process.env.TEX || 512;
fs.mkdirSync(out, { recursive: true });
const files = fs.readdirSync(src).filter(f => f.endsWith('.glb')).map(f => f.slice(0, -4)).filter(n => !only.length || only.includes(n));
let total = 0;
for (const name of files) {
  const doc = await io.read(path.join(src, name + '.glb')), root = doc.getRoot();
  doc.createExtension(EXTTextureWebP).setRequired(true);
  for (const node of root.listNodes()) { const m = node.getMesh(); if (m && /tongue|teeth/i.test(m.getName())) { node.setMesh(null); m.dispose(); } }
  for (const mesh of root.listMeshes()) { mesh.setWeights([]); for (const p of mesh.listPrimitives()) for (const t of p.listTargets()) { p.removeTarget(t); t.dispose(); } }
  const tint = (VARIANTS[name] || [])[1] || {};
  for (const mat of root.listMaterials()) {
    const t = mat.getBaseColorTexture(); if (!t) continue;
    const mn = mat.getName(); const col = Object.entries(tint).find(([re]) => new RegExp(re).test(mn))?.[1];
    let img = sharp(Buffer.from(t.getImage()));
    const meta = await img.metadata(); const size = /eye/i.test(mn) ? 128 : Math.min(TEX, meta.width);
    img = img.resize(size, size);
    if (col) { // luminance * colour, keeping alpha
      const { data, info } = await img.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      for (let i = 0; i < data.length; i += 4) { const L = (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) / 255, k = Math.min(1.6, L * 2.1); data[i] = Math.min(255, col[0] * k * 255); data[i + 1] = Math.min(255, col[1] * k * 255); data[i + 2] = Math.min(255, col[2] * k * 255); }
      img = sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } });
    }
    const hasA = mat.getAlphaMode() !== 'OPAQUE';
    t.setImage(await img.webp({ quality: 80, alphaQuality: 85, ...(hasA ? {} : {}) }).toBuffer()).setMimeType('image/webp');
  }
  await doc.transform(
    dedup(), weld(),
    simplify({ simplifier: MeshoptSimplifier, ratio: +process.env.RATIO || 0.4, error: +process.env.ERR || 0.01 }),
    resample(), prune(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
  );
  let tris = 0; for (const m of root.listMeshes()) for (const p of m.listPrimitives()) tris += p.getIndices() ? p.getIndices().getCount() / 3 : 0;
  const o = path.join(out, name + '.glb'); await io.write(o, doc);
  const kb = fs.statSync(o).size / 1024; total += kb;
  console.log(name, Math.round(kb) + 'KB', tris + ' tris', root.listMeshes().length + ' meshes', root.listAnimations().map(a => a.getName()).length + ' clips');
}
console.log('total', (total / 1024).toFixed(2) + 'MB');
