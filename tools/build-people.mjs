// Build game-ready character GLBs from Quaternius "Ultimate Modular Men/Women" (CC0) glTF sources.
// Each character becomes ONE material using a 16-cell palette texture (one draw call per body part mesh),
// with the material→cell map stored in material.extras.cells so the game can recolour clothes/skin per ped.
// Unused animations are dropped; geometry + animation are Meshopt-compressed.
// usage: node tools/build-people.mjs <srcDir> <outDir>
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { prune, dedup, resample, weld, join, meshopt, quantize } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';
import fs from 'fs'; import path from 'path';
const [src = '../assets-src/umm/gltf', out = 'public/models/people'] = process.argv.slice(2);
await MeshoptEncoder.ready; await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const KEEP = new Set(['Idle', 'Idle_Neutral', 'Walk', 'Run', 'Death', 'Gun_Shoot', 'Idle_Gun_Pointing', 'Idle_Gun', 'Punch_Right', 'Punch_Left', 'HitRecieve', 'Wave', 'Interact', 'Run_Shoot']);
// recoloured variants: [name, source, {material: [r,g,b] linear}]
const NAVY = [0.012, 0.018, 0.045], SHIRT_BLUE = [0.16, 0.22, 0.36];
const VARIANTS = [
  ['men_Danny75', 'men_Casual_2', { Red_Dark: NAVY, LightBrown: NAVY, White: SHIRT_BLUE, LightBlue: [0.01, 0.01, 0.012] }],
  ['men_Cop', 'men_Casual_2', { Red_Dark: NAVY, LightBrown: NAVY, White: SHIRT_BLUE, LightBlue: [0.01, 0.01, 0.012] }],
];
const CELLS = 16;
async function build(name, srcFile, recolor = {}, withAnims = false) {
  const doc = await io.read(path.join(src, srcFile + '.gltf'));
  const root = doc.getRoot();
  const killAnim = (a) => { for (const sm of a.listSamplers()) { sm.dispose(); } for (const c of a.listChannels()) c.dispose(); a.dispose(); };
  for (const a of root.listAnimations()) if (!KEEP.has(a.getName())) killAnim(a);
  for (const n of root.listNodes()) if (/pistol|sword|gun|knife|axe/i.test(n.getName()) && n.getMesh()) n.dispose(); // props: the game attaches its own
  const mats = root.listMaterials();
  const cells = {}, cols = [];
  mats.forEach((m, i) => { const c = recolor[m.getName()] || m.getBaseColorFactor().slice(0, 3); cells[m.getName()] = i; cols.push(c); });
  if (mats.length > CELLS) throw new Error(name + ': too many materials');
  // palette PNG (sRGB), 8px per cell
  const W = CELLS * 8, H = 8, px = Buffer.alloc(W * H * 4);
  const toS = (v) => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055));
  for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) { const c = cols[(x / 8) | 0] || [1, 0, 1]; const o = (y * W + x) * 4; px[o] = toS(c[0]); px[o + 1] = toS(c[1]); px[o + 2] = toS(c[2]); px[o + 3] = 255; }
  const png = await sharp(px, { raw: { width: W, height: H, channels: 4 } }).png().toBuffer();
  const tex = doc.createTexture('palette').setImage(png).setMimeType('image/png');
  const pal = doc.createMaterial('Palette').setBaseColorTexture(tex).setRoughnessFactor(0.85).setMetallicFactor(0);
  pal.setExtras({ cells, colors: cols });
  pal.getBaseColorTextureInfo().setMagFilter(9728).setMinFilter(9728);
  const buf = root.listBuffers()[0];
  // one primitive per mesh: per-vertex palette UVs from the primitive (material) that uses the vertex
  for (const mesh of root.listMeshes()) {
    const prims = mesh.listPrimitives(), first = prims[0];
    const sems = first.listSemantics().filter(x => x !== 'COLOR_0' && x !== 'TEXCOORD_0');
    const data = Object.fromEntries(sems.map(x => [x, []])), uv = [], idx = [];
    let base = 0;
    for (const prim of prims) {
      const i = cells[prim.getMaterial()?.getName()] ?? 0, cnt = prim.getAttribute('POSITION').getCount();
      for (const x of sems) { const acc = prim.getAttribute(x); if (!acc) throw new Error(name + ' missing ' + x); data[x].push(acc); }
      for (let k = 0; k < cnt; k++) uv.push((i + 0.5) / CELLS, 0.5);
      const ia = prim.getIndices()?.getArray() || Array.from({ length: cnt }, (_, k) => k);
      for (const v of ia) idx.push(v + base);
      base += cnt;
    }
    const merged = doc.createPrimitive().setMaterial(pal);
    for (const x of sems) {
      const accs = data[x], A = accs[0].getArray().constructor, tot = accs.reduce((s2, q) => s2 + q.getArray().length, 0);
      const arr = new A(tot); let o = 0; for (const q of accs) { arr.set(q.getArray(), o); o += q.getArray().length; }
      merged.setAttribute(x, doc.createAccessor().setType(accs[0].getType()).setArray(arr).setNormalized(accs[0].getNormalized()).setBuffer(buf));
    }
    merged.setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setArray(new Float32Array(uv)).setBuffer(buf));
    merged.setIndices(doc.createAccessor().setType('SCALAR').setArray(base > 65535 ? new Uint32Array(idx) : new Uint16Array(idx)).setBuffer(buf));
    for (const p of prims) { mesh.removePrimitive(p); p.dispose(); }
    mesh.addPrimitive(merged);
  }
  // all skinned parts -> one mesh on one skin (done before quantization, which bakes per-skin bind matrices)
  const skinned = root.listNodes().filter(n => n.getMesh() && n.getSkin());
  if (skinned.length > 1) {
    const host = skinned[0], hj = host.getSkin().listJoints(), hp = host.getMesh().listPrimitives()[0];
    const sems = hp.listSemantics();
    const chunks = Object.fromEntries(sems.map(x => [x, [hp.getAttribute(x).getArray()]]));
    const idx = Array.from(hp.getIndices().getArray()); let base = hp.getAttribute('POSITION').getCount();
    for (const n of skinned.slice(1)) {
      const p = n.getMesh().listPrimitives()[0], js = n.getSkin().listJoints();
      const remap = js.map(j => hj.indexOf(j)); if (remap.some(v => v < 0)) throw new Error(name + ': joint mismatch');
      for (const x of sems) {
        const a = p.getAttribute(x); if (!a) throw new Error(name + ' part missing ' + x);
        let arr = a.getArray();
        if (x.startsWith('JOINTS')) { arr = arr.slice(); for (let i = 0; i < arr.length; i++) arr[i] = remap[arr[i]]; }
        chunks[x].push(arr);
      }
      for (const v of p.getIndices().getArray()) idx.push(v + base);
      base += p.getAttribute('POSITION').getCount();
      n.dispose();
    }
    for (const x of sems) {
      const list = chunks[x], A = list[0].constructor, tot = list.reduce((q, a) => q + a.length, 0), arr = new A(tot); let o = 0;
      for (const a of list) { arr.set(a, o); o += a.length; }
      hp.setAttribute(x, doc.createAccessor().setType(hp.getAttribute(x).getType()).setArray(arr).setNormalized(hp.getAttribute(x).getNormalized()).setBuffer(buf));
    }
    hp.setIndices(doc.createAccessor().setType('SCALAR').setArray(base > 65535 ? new Uint32Array(idx) : new Uint16Array(idx)).setBuffer(buf));
    host.setName('Body');
  }
  if (!withAnims) for (const a of root.listAnimations()) killAnim(a);
  for (const m of mats) m.dispose();
  await doc.transform(dedup(), resample(), weld(), join({ keepNamed: false }), prune(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  const file = path.join(out, name + '.glb');
  await io.write(file, doc);
  const prims = doc.getRoot().listMeshes().reduce((s, m) => s + m.listPrimitives().length, 0);
  console.log(name, (fs.statSync(file).size / 1024).toFixed(0) + ' KB', 'prims', prims, 'anims', doc.getRoot().listAnimations().length, Object.keys(cells).join(','));
}
const SKIP = /Adventurer|Swat|Soldier/;
const files = fs.readdirSync(src).filter(f => f.endsWith('.gltf') && !SKIP.test(f)).map(f => f.replace('.gltf', ''));
for (const f of files) await build(f, f);
for (const [n, s, r] of VARIANTS) await build(n, s, r);
// shared animation sets (clips bind by bone name, so one set drives every model of that rig)
await build('men_anims', 'men_Suit', {}, true);
await build('women_anims', 'women_Suit', {}, true);
