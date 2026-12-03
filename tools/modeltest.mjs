// glTF drop-in pipeline: ?models=test loads fixture models (tools/make-test-models.mjs) through the vehicle/human
// factories; checks normalisation, wheels/lights/paint wiring, skinned humans + clips, aim, props, fallbacks.
import { chromium } from 'playwright';
const base = process.argv[2] || 'http://localhost:4185/';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errs = []; let fails = 0;
async function run(name, q, fn) {
  if (process.env.ONLY && !name.includes(process.env.ONLY)) return;
  const page = await browser.newPage({ viewport: { width: 400, height: 240 } });
  page.on('pageerror', e => errs.push(name + ': ' + e.message + ' ' + e.stack));
  page.on('console', m => { if (m.type() === 'error') errs.push(name + ': console ' + m.text()); });
  await page.goto((u => u + (u.includes('?') ? '&' : '?') + 'map=grid')(base + q)); await page.waitForFunction(() => window.__dbg, null, { timeout: 180000 });
  await page.evaluate(() => { __game.manual = true; __game.render = () => {}; window.ff = (s, each) => { for (let k = 0; k < s * 30; k++) { each?.(); __game.step(1 / 30); __game.input.endFrame(); } }; });
  const r = await page.evaluate(fn);
  const ok = r.pass; if (!ok) fails++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`, JSON.stringify(r)); await page.close();
}
await run('model-cars', '?models=test', () => {
  const g = __game, D = __dbg, T = g.models; D.start(false); D.hour(21); g.setEra(1985); ff(3);
  const cars = g.traffic.cars.filter(c => !c.removed);
  const withModel = cars.filter(c => c.model), proc = cars.filter(c => !c.model);
  const c = withModel.find(c => c.type === 'sedan' || c.type === 'taxi'); if (!c) return { pass: false, why: 'no model car', loaded: T.loaded, errors: T.errors };
  c.mesh.updateMatrixWorld(true);
  // size: bbox of the model part vs gameplay dims; front: headlight meshes ahead of centre in car space
  const box = { min: [1e9, 1e9, 1e9], max: [-1e9, -1e9, -1e9] }; let headZ = null, tailZ = null;
  const inv = c.mesh.matrixWorld.clone().invert();
  c.mesh.traverse(o => { if (!o.isMesh || !o.geometry) return; o.geometry.computeBoundingBox(); const bb = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld).applyMatrix4(inv);
    if (o.material === c.tailMat) tailZ = (bb.min.z + bb.max.z) / 2;
    if (/head/i.test(o.name)) headZ = (bb.min.z + bb.max.z) / 2;
    if (o.parent && o.parent.name !== 'modelPivot' && !/Wheel|Body|Cabin|Head|Tail/.test(o.name)) return;
    for (let i = 0; i < 3; i++) { box.min[i] = Math.min(box.min[i], bb.min.getComponent(i)); box.max[i] = Math.max(box.max[i], bb.max.getComponent(i)); } });
  const L = box.max[2] - box.min[2];
  // wheels spin + steer when driven; paint per car
  c.mode = 'physics'; c.driver = 'player'; const w0 = c.wheels[0].rotation.x; c.throttle = 1; c.steer = 0.5; for (let k = 0; k < 20; k++) { c.physics?.(1 / 30); c.syncMesh(1 / 30, 1, 0); }
  const spun = Math.abs(c.wheels[0].rotation.x - w0) > 0.1, steered = Math.abs(c.wheels[0].rotation.y) > 0.05 && Math.abs(c.wheels[3].rotation.y) < 1e-6;
  const paints = new Set(withModel.map(x => x.bodyMat.color.getHexString()));
  // police: model car still gets a working lightbar and livery colour
  g.police.ensureUnits?.(); let cop = g.vehicles.find(v => v.type === 'police' && v.model);
  return { pass: T.loaded >= 5 && !T.errors.length && Math.abs(L - c.def.L) / c.def.L < 0.08 && headZ > 1 && tailZ < -1 && spun && steered && paints.size > 1 && proc.some(x => x.type === 'compact' || x.type === 'van' || x.type === 'coupe' || x.type === 'wagon'),
    loaded: T.loaded, modelCars: withModel.length, procCars: proc.length, L: +L.toFixed(2), defL: c.def.L, headZ: headZ && +headZ.toFixed(2), tailZ: tailZ && +tailZ.toFixed(2), wheels: c.wheels.length, spun, steered, paints: paints.size, police: cop ? { red: !!cop.extras.red, body: cop.bodyMat.color.getHexString() } : null };
});
await run('model-humans', '?models=test', () => {
  const g = __game, D = __dbg; D.start(false); D.hour(14); ff(3);
  const civs = g.peds.filter(p => p.role === 'civ' && p.human.mixer), cops = g.police.allCops.filter(c => c.human.mixer);
  const P0 = g.player.pos, dd = (q) => Math.hypot(q.x - P0.x, q.z - P0.z);
  const p = civs.filter(q => q.speed > 0.5).sort((a, b) => dd(a) - dd(b))[0] || civs[0]; if (!p) return { pass: false, why: 'no model peds' };
  const h = p.human; h.root.updateMatrixWorld(true);
  let minY = 1e9, maxY = -1e9; h.root.traverse(o => { if (o.isBone) { const v = o.getWorldPosition(o.position.clone()); minY = Math.min(minY, v.y); maxY = Math.max(maxY, v.y); } });
  const clipWalk = h.cur?.getClip().name, pedDist = Math.round(dd(p));
  // tint: shirt follows the look colour
  let shirt = null; h.root.traverse(o => { if (o.isMesh) for (const m of [].concat(o.material)) if (m.name === 'Shirt') shirt = m.color.getHexString(); });
  // aim: right forearm points along the facing direction
  h.pose('aim', 0, 1 / 30, { aimPitch: 0 }); h.root.updateMatrixWorld(true);
  const ua = h.bones.uArmR, fa = ua.children.find(c => c.isBone); const a = ua.getWorldPosition(ua.position.clone()), b = fa.getWorldPosition(fa.position.clone());
  const dir = b.sub(a).normalize(), fwd = { x: Math.sin(h.root.rotation.y), z: Math.cos(h.root.rotation.y) };
  const aimDot = dir.x * fwd.x + dir.z * fwd.z;
  // props on the hand: gun + cell
  h.addGun(); h.showCell(true); const gunParent = h.gun.parent?.name;
  // death clip and procedural tip-over for a model without one (cop entry has no dead clip)
  h.pose('dead', 0, 0.5); const deadClip = h.cur?.getClip().name;
  const ch = cops[0]?.human; if (ch) { ch.pose('dead', 0, 0.5); ch.pose('dead', 0, 0.5); }
  ff(10); // keep simulating with model humans around
  return { pass: civs.length > 10 && maxY - minY > 1.2 && maxY < 1.95 && clipWalk && shirt && shirt !== 'ffffff' && aimDot > 0.9 && /Hand/.test(gunParent) && deadClip === 'Death' && (!ch || ch.mesh.rotation.x < -1.4) && !g.player.human.mixer,
    modelCivs: civs.length, modelCops: cops.length, boneSpan: [+minY.toFixed(2), +maxY.toFixed(2)], clip: clipWalk, pedDist, shirt, aimDot: +aimDot.toFixed(2), gunParent, deadClip, copTip: ch && +ch.mesh.rotation.x.toFixed(2) };
});
await run('model-chase-smoke', '?models=test', () => {
  const g = __game, D = __dbg; D.start(false); D.hour(22); ff(1);
  D.heat(3); let maxUnits = 0; ff(25, () => { maxUnits = Math.max(maxUnits, g.police.units.length); });
  const mp = g.vehicles.filter(v => v.type === 'police' && v.model);
  return { pass: maxUnits > 0 && mp.length > 0 && mp.every(v => v.extras.red), level: g.police.level, maxUnits, modelPolice: mp.length };
});
await run('fallback-missing-files', '?models=broken', () => {
  const g = __game, D = __dbg; D.start(false); ff(2);
  return { pass: g.models.errors.length === 2 && g.models.loaded === 0 && !g.traffic.cars.some(c => c.model) && !g.peds.some(p => p.human.mixer), errors: g.models.errors.length };
});
await run('default-models', '', () => { // the shipped manifest: every car and person is a model (no box cars / stick people)
  const g = __game, D = __dbg; D.start(false); ff(2);
  const boxCars = g.traffic.cars.filter(c => !c.model && c.type !== 'train').length, stick = g.peds.filter(p => !p.human.mixer).length;
  return { pass: g.models.loaded > 0 && g.models.errors.length === 0 && boxCars === 0 && stick === 0 && !!g.player.human.mixer, cars: g.traffic.cars.length, boxCars, stick };
});
console.log('--- errors ---\n' + errs.filter(e => !/missing\.glb|404|Failed to load resource/.test(e)).join('\n'));
await browser.close(); process.exit(fails || errs.filter(e => !/missing\.glb|404|Failed to load resource/.test(e)).length ? 1 : 0);
