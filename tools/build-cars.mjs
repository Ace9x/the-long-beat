// Build game-ready cars from Grab3D "Cozy Retro Cars" (CC0) GLBs.
//  - body/windows stretched longer and lower (more 70s/80s American proportions); wheels kept round
//  - body decimated (meshopt simplifier), textures cut to 512 WebP; paint-mask in base colour alpha so the
//    game can repaint each car (material.extras.paintMask / paintLum)
//  - each wheel's 4 primitives merged into one vertex-coloured primitive (1 draw call per wheel)
// usage: node tools/build-cars.mjs [srcDir] [outDir]
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions';
import { prune, dedup, weld, simplify, meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import fs from 'fs'; import path from 'path';
const [src = '../assets-src/grab3d', out = 'public/models/cars'] = process.argv.slice(2);
await MeshoptEncoder.ready; await MeshoptDecoder.ready; await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const CARS = { // name: [stretchZ, squashY, simplifyRatio]
  '1970s-sedan': [1.14, 0.86], '1970s-coupe': [1.12, 0.86], '1970s-hatchback': [1.06, 0.9], '1980s-sedan': [1.12, 0.87],
  '1980s-station-wagon': [1.1, 0.88], '1980s-van': [1.04, 0.95], '1980s-hatchback': [1.05, 0.9], '1990s-sedan': [1.08, 0.9],
  '1990s-taxi': [1.1, 0.88], '1990s-police-car': [1.1, 0.88], '1990s-compact-car': [1.04, 0.92], '1990s-minivan': [1.04, 0.94],
  '1990s-station-wagon': [1.08, 0.9],
};
const TEX = +process.env.TEX || 512;
const lum = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;
async function paintMask(png) {
  const img = sharp(png); const { width: W, height: H } = await img.metadata();
  const raw = await img.ensureAlpha().raw().toBuffer();
  const bins = new Map();
  for (let i = 0; i < W * H; i += 3) { const o = i * 4, r = raw[o], g = raw[o + 1], b = raw[o + 2]; if (lum(r, g, b) < 70) continue; const k = (r >> 4) << 8 | (g >> 4) << 4 | (b >> 4); bins.set(k, (bins.get(k) || 0) + 1); }
  let best = 0, bk = 0; for (const [k, n] of bins) if (n > best) { best = n; bk = k; }
  // average colour of that bin = reference paint
  let sr = 0, sg = 0, sb = 0, n = 0;
  for (let i = 0; i < W * H; i++) { const o = i * 4, r = raw[o], g = raw[o + 1], b = raw[o + 2]; if (((r >> 4) << 8 | (g >> 4) << 4 | (b >> 4)) === bk) { sr += r; sg += g; sb += b; n++; } }
  const ref = [sr / n, sg / n, sb / n], refL = lum(...ref), refC = ref.map(v => v / (ref[0] + ref[1] + ref[2]));
  for (let i = 0; i < W * H; i++) {
    const o = i * 4, r = raw[o], g = raw[o + 1], b = raw[o + 2], s = r + g + b + 1e-3, L = lum(r, g, b);
    const dc = Math.hypot(r / s - refC[0], g / s - refC[1], b / s - refC[2]), lr = L / refL;
    const m = dc < 0.025 && lr > 0.55 && lr < 1.25 ? 1 : dc < 0.045 && lr > 0.45 && lr < 1.35 ? 0.5 : 0;
    raw[o + 3] = Math.round(m * 255);
  }
  const outBuf = await sharp(raw, { raw: { width: W, height: H, channels: 4 } }).resize(TEX, TEX).webp({ quality: 82, alphaQuality: 90 }).toBuffer();
  return { buf: outBuf, refL: refL / 255, ref: ref.map(v => +(v / 255).toFixed(3)) };
}
for (const [name, [sz, sy, ratio = 0.3]] of Object.entries(CARS)) {
  const file = path.join(src, name + '.glb'); if (!fs.existsSync(file)) { console.warn('missing', file); continue; }
  const doc = await io.read(file), root = doc.getRoot(), buf = root.listBuffers()[0];
  doc.createExtension(EXTTextureWebP).setRequired(true);
  const wheelMat = doc.createMaterial('Wheel').setRoughnessFactor(0.55).setMetallicFactor(0.35);
  for (const node of root.listNodes()) {
    const mesh = node.getMesh(); if (!mesh) continue;
    const nm = node.getName();
    if (/wheel/.test(nm)) {
      node.setTranslation((t => [t[0], t[1], t[2] * sz])(node.getTranslation()));
      const prims = mesh.listPrimitives(); const P = [], N = [], C = [], I = []; let base = 0;
      for (const p of prims) {
        const m = p.getMaterial(), mn = m.getName();
        const col = /tire/.test(mn) ? [0.025, 0.025, 0.028] : m.getBaseColorFactor().slice(0, 3).map(v => v * (/rim/.test(mn) ? 0.9 : 1));
        const pa = p.getAttribute('POSITION').getArray(), na = p.getAttribute('NORMAL').getArray(), cnt = pa.length / 3;
        P.push(...pa); N.push(...na); for (let k = 0; k < cnt; k++) C.push(...col);
        for (const v of p.getIndices().getArray()) I.push(v + base); base += cnt;
      }
      const prim = doc.createPrimitive().setMaterial(wheelMat)
        .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(new Float32Array(P)).setBuffer(buf))
        .setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(new Float32Array(N)).setBuffer(buf))
        .setAttribute('COLOR_0', doc.createAccessor().setType('VEC3').setArray(new Float32Array(C)).setBuffer(buf))
        .setIndices(doc.createAccessor().setType('SCALAR').setArray(base > 65535 ? new Uint32Array(I) : new Uint16Array(I)).setBuffer(buf));
      for (const p of prims) { mesh.removePrimitive(p); p.dispose(); }
      mesh.addPrimitive(prim);
    } else {
      const t = node.getTranslation(), s = node.getScale();
      node.setTranslation([t[0], t[1] * sy, t[2] * sz]).setScale([s[0], s[1] * sy, s[2] * sz]);
    }
  }
  // body material: paint mask + smaller textures
  const body = root.listMaterials().find(m => /body_pbr/.test(m.getName()));
  const bc = body.getBaseColorTexture();
  const pm = await paintMask(bc.getImage());
  bc.setImage(pm.buf).setMimeType('image/webp');
  body.setAlphaMode('OPAQUE').setDoubleSided(false).setExtras({ paintMask: true, paintLum: pm.refL, paintRef: pm.ref });
  for (const t of [body.getNormalTexture(), body.getMetallicRoughnessTexture()].filter(Boolean)) {
    const k = t === body.getNormalTexture() ? TEX : TEX / 2;
    t.setImage(await sharp(t.getImage()).resize(k, k).webp({ quality: 85 }).toBuffer()).setMimeType('image/webp');
  }
  const glass = root.listMaterials().find(m => /glass/.test(m.getName()));
  if (glass) glass.setName('Glass').setBaseColorFactor([0.05, 0.07, 0.09, 0.72]).setRoughnessFactor(0.05).setMetallicFactor(0.2).setDoubleSided(false);
  await doc.transform(dedup(), weld(), simplify({ simplifier: MeshoptSimplifier, ratio, error: 0.004, lockBorder: false }), prune(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  const o = path.join(out, name + '.glb'); await io.write(o, doc);
  let tris = 0; for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) tris += (p.getIndices()?.getCount() || 0) / 3;
  console.log(name, (fs.statSync(o).size / 1024).toFixed(0) + ' KB', tris + ' tris', 'paint', pm.ref.join(','));
}
