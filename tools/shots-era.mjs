// Fresh feature screenshots: 1975 call-box witness street, 1995 night PIT chase, glTF drop-in pipeline (?models=test).
// Scenes are set up with deterministic stepping, then rendered in place. node tools/shots-era.mjs [url]
import { chromium } from 'playwright';
const base = process.argv[2] || 'http://localhost:4185/';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errs = [];
async function shot(file, q, fn) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', e => errs.push(file + ': ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errs.push(file + ': ' + m.text()); });
  await page.goto((u => u + (u.includes('?') ? '&' : '?') + 'map=grid')(base + q)); await page.waitForFunction(() => window.__dbg && __game.frames > 2, null, { timeout: 180000 });
  await page.evaluate(() => { __game.manual = true; window.ff = (s, each) => { for (let k = 0; k < s * 30; k++) { each?.(); __game.step(1 / 30); __game.input.endFrame(); } }; });
  const info = await page.evaluate(fn);
  await page.evaluate(() => { for (let k = 0; k < 4; k++) { __game.step(1 / 60); __game.render(1 / 60); } });
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'screenshots/' + file });
  console.log(file, JSON.stringify(info)); await page.close();
}
await shot('10_era1975_callbox_witness.png', '', () => {
  const g = __game, D = __dbg; D.start(false); g.setEra(1975); D.hour(18.6); ff(2);
  const P = g.player.pos; const cbs = g.city.callboxes.slice().sort((a, b) => Math.hypot(a.x - P.x, a.z - P.z) - Math.hypot(b.x - P.x, b.z - P.z));
  const cb = cbs[0]; g.teleport(cb.x + 6, cb.z + 7); ff(4);
  let p = null, bd = 1e9; for (const q of g.peds) { if (q.role !== 'civ') continue; const d = Math.hypot(q.x - cb.x, q.z - cb.z); if (d < bd) { bd = d; p = q; } }
  p.x = cb.x + 0.4; p.z = cb.z + 0.4; p.cell = false;
  p.report = { crime: 'assault', pos: { x: cb.x + 40, z: cb.z }, conf: 0.6, desc: '', identified: false, t: g.time }; p.phone = null; p.setState('witness');
  for (let k = 0; k < 40 && p.state !== 'calling'; k++) ff(0.1);
  ff(0.8);
  const Pl = g.player; Pl.pos.x = cb.x + 4.5; Pl.pos.z = cb.z + 5.5; Pl.yaw = Math.atan2(cb.x - Pl.pos.x, cb.z - Pl.pos.z) + 0.5; Pl.camYaw = Pl.yaw + Math.PI - 0.35; Pl.camPitch = 0.12; ff(0.4);
  return { era: g.era, witness: p.state, phone: p.phone?.callbox ? 'callbox' : p.phone ? 'payphone' : null, cars: [...new Set(g.traffic.cars.map(c => c.type))] };
});
await shot('11_era1995_night_pit_chase.png', '', () => {
  const g = __game, D = __dbg, L = D.L; D.start(false); g.setEra(1995); D.hour(21.5); ff(2);
  D.tp(5, 28, 0, 0); ff(2); D.enterNearest(); const c = g.player.car; c.x = L.aveX(5); c.z = L.stZ(28) - 10; c.h = Math.PI; c.vx = 0; c.vz = -16;
  const AX = L.aveX(5);
  g.player.autopilot = (pc) => { g.player.health = 100; pc.throttle = pc.speed < 17 ? 1 : 0.2; const err = Math.atan2(Math.sin(Math.PI - pc.h), Math.cos(Math.PI - pc.h)); pc.steer = Math.max(-1, Math.min(1, err * 1.5 + (pc.x - AX) * 0.04)); };
  D.heat(3, 'test'); ff(0.2);
  let tail = null; for (let k = 0; k < 10 && !tail; k++) tail = g.police.spawnResponder(g.player.pos.x, g.player.pos.z);
  if (tail) { tail.car.setPose(c.x + 2, c.z + 40, Math.PI); tail.car.vz = -21; tail.state = 'pursue'; tail.car.siren = true; }
  let s = 0, close = 99;
  for (; s < 30; s += 0.1) { ff(0.1); const pc = g.player.car; if (!pc) break; close = Math.min(...g.police.units.filter(u => u.car && !u.car.removed).map(u => Math.hypot(u.car.x - pc.x, u.car.z - pc.z)), 99); if (close < 9 && s > 3) break; }
  const Pl = g.player; Pl.camYaw = (Pl.car?.h ?? 0) + Math.PI - 0.5; Pl.camPitch = 0.18;
  return { era: g.era, t: +s.toFixed(1), closest: +close.toFixed(1), pits: g.police.stats.pits, roadblocks: g.police.roadblocks.length, units: g.police.units.length };
});
await shot('12_gltf_dropin_pipeline.png', '?models=test', () => {
  const g = __game, D = __dbg; D.start(false); g.setEra(1985); D.hour(15.5); ff(1);
  D.tp(6, 16, 9, 0); ff(6);
  const Pl = g.player; Pl.yaw = 0; Pl.camYaw = Math.PI + 0.6; Pl.camPitch = 0.16; ff(0.3);
  return { loaded: g.models.loaded, modelCars: g.traffic.cars.filter(c => c.model).length, modelPeds: g.peds.filter(p => p.human.mixer).length };
});
console.log('errors:', errs.join('\n') || 'none');
await browser.close();
