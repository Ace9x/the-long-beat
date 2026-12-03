import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions'; import { MeshoptDecoder } from 'meshoptimizer'; import fs from 'fs';
await MeshoptDecoder.ready; const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const clips = { idle: 'Idle_Loop', walk: 'Walk_Loop', run: 'Jog_Fwd_Loop', aim: 'Pistol_Aim_Neutral', fight: 'Pistol_Idle_Loop', dead: 'Death01', down: 'Death01', punch: 'Punch_Cross', phone: 'Interact', tackle: 'Sprint_Loop', stagger: 'Hit_Chest' };
const H = { civ: [], cop: [], player: [] };
for (const f of fs.readdirSync('public/models/cast').filter(f => f.endsWith('.glb'))) {
  const n = f.slice(0, -4), d = await io.read('public/models/cast/' + f), mats = d.getRoot().listMaterials().map(m => m.getName());
  const fem = n.startsWith('f_'), tint = {}; const g = mats.find(m => /^garment_(?!shoes)/.test(m));
  if (/casual|sweater|polo/.test(n) && g) tint[g] = 'top';
  const e = { url: `models/cast/${f}`, height: fem ? 1.66 : 1.79, clips, walkSpeed: 1.35, runSpeed: 3.6, female: fem || undefined, tint: Object.keys(tint).length ? tint : undefined, smooth: false };
  if (n === 'cop_a') H.cop.push({ ...e, hat: 'cop' });
  else if (n === 'danny85') H.player.push({ ...e, eraNot: 1975 });
  else if (n === 'danny75') H.player.push({ ...e, era: 1975, hat: 'cop' });
  else H.civ.push(e);
}
const m = JSON.parse(fs.readFileSync('public/models/manifest.json', 'utf8'));
m.humansHi = H; m._doc += ' Medium/High characters: MakeHuman (CC0) bodies via Dramatis + Quaternius UAL1 (CC0) clips, tools/build-cast.mjs.';
fs.writeFileSync('public/models/manifest.json', JSON.stringify(m, null, 1));
console.log(Object.fromEntries(Object.entries(H).map(([k, v]) => [k, v.length])));
