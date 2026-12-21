// Real-map (OpenStreetMap) screenshots: node tools/mapshots.mjs <outDir> [baseUrl] ; QUAL=low,high
import { chromium } from 'playwright';
import fs from 'fs';
const out = (process.argv[2] || 'screenshots/map') + '/';
const base = process.argv[3] || 'http://localhost:4185/';
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errs = [];
for (const q of (process.env.QUAL || 'high').split(',')) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(q + ' ' + m.type() + ' ' + m.text()); });
  page.on('pageerror', e => errs.push(q + ' pageerror: ' + e.message + '\n' + e.stack));
  const t0 = Date.now();
  await page.goto(base + '?map=eny&quality=' + q + (process.env.ERA ? '&era=' + process.env.ERA : ''));
  await page.waitForFunction(() => window.__dbg && window.__game.frames > 1, null, { timeout: 300000 });
  console.log(q, 'boot ms', Date.now() - t0, await page.evaluate(() => ({ map: __game.mapMode, chunks: __game.city.chunks.length, lamps: __game.city.lamps.length, junctions: __game.city.junctions.length, stats: __game.city.stats, calls: __game.renderer.info.render.calls, tris: __game.renderer.info.render.triangles })));
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${out}${q}_0_title.png` });
  const shots = (process.env.SHOTS || 'day,night,mini').split(',');
  await page.evaluate(`__game.manual = true; __dbg.start(false); __dbg.hour(11.5); __dbg.cam(2.6, 0.1); __dbg.step(90)`);
  console.log(await page.evaluate(() => ({ loc: document.querySelector('#loc')?.innerText, obj: document.querySelector('#objective')?.innerText, cars: __game.vehicles.length, peds: __game.peds.length, calls: __game.renderer.info.render.calls, tris: __game.renderer.info.render.triangles })));
  // concept angle: on a commercial street's sidewalk, looking down the block (STREET=Pitkin Ave, S=metres along)
  await page.evaluate(([street, sAt, side]) => {
    const W = __game.city, lanes = W.walkLanes.filter(l => l.road.label === street);
    const l = lanes[side % lanes.length] || W.walkLanes[0], s = Math.min(l.len - 5, sAt);
    const [x, z, dx, dz] = W.lanePt(l, s), h = Math.atan2(dx, dz);
    __game.teleport(x, z); __game.player.yaw = h; __game.player.camYaw = h + Math.PI;
    const c = __game.myCar; if (c) { const hw = l.road.hw, nx = -dz, nz = dx, sg = (W.lanePt(l, s)[0] - x); void sg;
      // put the patrol car at the curb just ahead of the player
      const near = W.nearSeg(x + dx * 9, z + dz * 9, 30, q => q.road === l.road); if (near) { const q = near.q, ox = x + dx * 9 - q.x, oz = z + dz * 9 - q.z, d = Math.hypot(ox, oz) || 1; c.x = q.x + ox / d * (hw - 1.3); c.z = q.z + oz / d * (hw - 1.3); c.h = h; c.vx = c.vz = 0; } }
  }, [process.env.STREET || 'Pitkin Ave', +(process.env.S || 300), +(process.env.SIDE || 0)]);
  if (process.env.DRIVE) console.log('drive', await page.evaluate(() => { // in the patrol car, moving down the nearest lane at speed
    const g = __game, W = g.city, P = g.player.pos, c = g.myCar; if (!c) return 'nocar';
    let best = null, bd = 1e9; for (const l of W.carLanes) { if (l.len < 60) continue; for (let s = 5; s < l.len - 40; s += 10) { const [x, z] = W.lanePt(l, s), d = Math.hypot(x - P.x, z - P.z); if (d < bd) { bd = d; best = [l, s]; } } }
    const [l, s] = best, [x, z, dx, dz] = W.lanePt(l, s), h = Math.atan2(dx, dz);
    g.enterCar(c); c.mode = 'physics'; c.setPose(x, z, h); c.vx = dx * 13; c.vz = dz * 13; g.player.camYaw = h + Math.PI; g.player.camPitch = 0.1;
    __dbg.key('KeyW'); return [l.road.label, Math.round(bd)];
  }));
  if (process.env.NOBLUR) await page.evaluate(`__game.look.post.render = ((f) => function (dt, n) { this.motionBlur = 0; return f.call(this, dt, n); })(__game.look.post.render)`);
  if (process.env.NOREFL) await page.evaluate(`__game.settings.reflections = false`);
  if (process.env.RUN) await page.evaluate(`__dbg.key('KeyW'); __dbg.key('ShiftLeft'); __dbg.step(25)`);
  if (process.env.SEASON) await page.evaluate(`__dbg.season('${process.env.SEASON}')`);
  if (process.env.WEATHER) await page.evaluate(`__dbg.weather('${process.env.WEATHER}')`);
  await page.evaluate(`__dbg.step(60)`);
  if (process.env.COP) await page.evaluate((COPD) => { // patrol car with the lights going, oncoming in the near lane
    const g = __game, P = g.camera.position, dv = g.camera.getWorldDirection(g.camera.position.clone()), h = Math.atan2(dv.x, dv.z), fx = Math.sin(h), fz = Math.cos(h);
    let c = null; for (let k = 0; k < 20 && !c; k++) c = g.traffic.spawn(P.x, P.z, 0, 900, 'police'); if (!c) return 'nocop';
    const i = g.traffic.cars.indexOf(c); if (i >= 0) g.traffic.cars.splice(i, 1);
    const W = g.city, near = W.nearSeg(P.x + fx * +(24), P.z + fz * +(24), 40, s => !s.road.svc && s.hw >= 4);
    const q = near ? near.q : { x: P.x + fx * +(24), z: P.z + fz * +(24) }, ox = P.x - q.x, oz = P.z - q.z, d = Math.hypot(ox, oz) || 1;
    c.setPose(q.x + ox / d * 2.2, q.z + oz / d * 2.2, h + Math.PI + 0.12); c.mode = 'parked'; c.speed = 0; c.siren = true; c.driver = 'cop'; c.keep = true; return [c.x, c.z, P.x, P.z];
  }, 0).then(r => console.log('cop', r));
  if (process.env.COP) console.log(await page.evaluate(() => __game.vehicles.filter(v => Math.hypot(v.x - __game.player.pos.x, v.z - __game.player.pos.z) < 40).map(v => [v.type, v.x|0, v.z|0, v.mesh.visible, v.mesh.parent?.type, v.mesh.position.x|0, v.mesh.position.z|0, (()=>{const p=v.mesh.position.clone().project(__game.camera);return [p.x.toFixed(2),p.y.toFixed(2),p.z.toFixed(3)]})(), __game.camera.position.x|0, __game.camera.position.z|0])));
  const tag = (process.env.TAG || '') ;
  for (const [nm, h] of (process.env.HOURS || '').split(',').filter(Boolean).map(x => x.split(':'))) { await page.evaluate(`__dbg.hour(${h}); __dbg.step(30)`); await page.waitForTimeout(200); await page.screenshot({ path: `${out}${q}${tag}_${nm}.png` }); }
  if (shots.includes('day')) { await page.waitForTimeout(200); await page.screenshot({ path: `${out}${q}_1_day.png` }); }
  if (shots.includes('mini')) { const el = await page.$('#mini'); if (el) await el.screenshot({ path: `${out}${q}_2_minimap.png` }); }
  if (shots.includes('aerial')) { await page.evaluate(`__dbg.cam(2.6, 0.75); __game.player.camDist = 30; __dbg.step(30)`); await page.waitForTimeout(200); await page.screenshot({ path: `${out}${q}_4_aerial.png` }); await page.evaluate(`__dbg.cam(2.6, 0.1); __dbg.step(20)`); }
  if (shots.includes('night')) { await page.evaluate(`__dbg.hour(22.3); __dbg.step(40)`); await page.waitForTimeout(200); await page.screenshot({ path: `${out}${q}_3_night.png` }); }
  await page.close();
}
console.log('errors:', [...new Set(errs)].join('\n') || 'none');
await browser.close();
