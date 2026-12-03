// New street crimes + district pressure: monte stealth/scatter, holdup → hostage standoff (talk-down and rush),
// pressure moving with outcomes and feeding the Dispatch Director. node tools/crimetest.mjs [url]
import { chromium } from 'playwright';
const base = process.argv[2] || 'http://localhost:4185/';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errs = []; let fails = 0;
async function run(name, fn) {
  if (process.env.ONLY && !name.includes(process.env.ONLY)) return;
  const page = await browser.newPage({ viewport: { width: 400, height: 240 } });
  page.on('pageerror', e => errs.push(name + ': ' + e.message + ' ' + e.stack));
  await page.goto((u => u + (u.includes('?') ? '&' : '?') + 'map=grid')(base)); await page.waitForFunction(() => window.__dbg, null, { timeout: 180000 });
  await page.evaluate(() => { __game.manual = true; __game.render = () => {}; window.ff = (s, each) => { for (let k = 0; k < s * 30; k++) { each?.(); __game.step(1 / 30); __game.input.endFrame(); } };
    window.place = (x, z, faceX, faceZ) => { const P = __game.player; P.pos.x = x; P.pos.z = z; P.yaw = Math.atan2(faceX - x, faceZ - z); P.camYaw = P.yaw + Math.PI; P.camPitch = 0.08; __game.police.resetPerception(); };
    window.aimAt = (p, on = true) => { const P = __game.player; __game.input.mouse.right = on; if (on) { const c = __game.camera.position; P.camYaw = Math.atan2(p.x - c.x, p.z - c.z) + Math.PI; P.camPitch = Math.atan2(c.y - 1.3, Math.hypot(p.x - c.x, p.z - c.z)) * 0.9; } __game.camera.updateMatrixWorld(true); }; });
  const r = await page.evaluate(fn);
  const ok = r.pass; if (!ok) fails++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`, JSON.stringify(r)); await page.close();
}
await run('pressure-weights', () => {
  const g = __game, D = __dbg, L = D.L; D.start(false); D.hour(14); ff(1);
  const deuce = { x: L.aveX(3) + 50, z: L.stZ(15) + 20 }, east = { x: L.aveX(10) + 50, z: L.stZ(8) + 20 };
  const wd = g.crimes.weightsAt(deuce.x, deuce.z), we = g.crimes.weightsAt(east.x, east.z);
  const monteShare = (w) => w.monte / Object.values(w).reduce((a, b) => a + b, 0);
  const dD = g.district(deuce.x, deuce.z), p0 = dD.pressure, v0 = g.crimes.weightsAt(deuce.x, deuce.z).holdup, i0 = g.crimes.intervalAt(deuce.x, deuce.z) ;
  g.addPressure(deuce.x, deuce.z, 100); const vHot = g.crimes.weightsAt(deuce.x, deuce.z).holdup; let iHot = 0, iCold = 0;
  for (let k = 0; k < 200; k++) iHot += g.crimes.intervalAt(deuce.x, deuce.z) / 200;
  g.addPressure(deuce.x, deuce.z, -200); const vCold = g.crimes.weightsAt(deuce.x, deuce.z).holdup;
  for (let k = 0; k < 200; k++) iCold += g.crimes.intervalAt(deuce.x, deuce.z) / 200;
  dD.pressure = p0;
  // outcomes move pressure: an ignored crime raises it, a collar lowers it
  const c = g.crimes.spawn('mugging'); const before = g.district(c.pos.x, c.pos.z).pressure;
  g.crimes.expire(c, g.crimes.active.indexOf(c), 'ignored'); const afterIgnore = g.district(c.pos.x, c.pos.z).pressure;
  const c2 = g.crimes.spawn('snatch'); const b2 = g.district(c2.pos.x, c2.pos.z).pressure; c2.perps[0].flags.cuffed = true; ff(0.2); const a2 = g.district(c2.pos.x, c2.pos.z).pressure;
  return { pass: monteShare(wd) > 2 * monteShare(we) && vHot > vCold * 2 && iHot < iCold * 0.6 && afterIgnore > before && a2 < b2,
    deuce: dD.label, deucePressure: p0, monteShareDeuce: +monteShare(wd).toFixed(2), monteShareEast: +monteShare(we).toFixed(2), holdupW: [+vCold.toFixed(2), +vHot.toFixed(2)], meanInterval: [Math.round(iCold), Math.round(iHot)], ignored: [before, afterIgnore], collar: [b2, a2] };
});
await run('monte-spotted-scatters', () => {
  const g = __game, D = __dbg; D.start(false); D.hour(14); ff(1);
  const c = g.crimes.spawn('monte'); if (!c) return { pass: false, why: 'no spawn' };
  ff(1); const lk = c.lookout; // walk straight up the lookout's sightline with the shield out
  // stand 28 m out on the lookout's sightline (beyond the 22 m confront range): only his eyes can blow it
  place(lk.x + c.axis.x * 28, lk.z + c.axis.z * 28, lk.x, lk.z); // up the open sidewalk
  c.spotT = 0; // suspicion from before we walked into position doesn't count
  let t = 0; for (; t < 8 && !c.scattered; t += 0.1) { lk.h = Math.atan2(g.player.pos.x - lk.x, g.player.pos.z - lk.z); ff(0.1); }
  const states = c.perps.map(p => p.state), P = g.player.pos;
  return { pass: !!c.scattered && t > 1.2 && t < 4 && states.every(s => s === 'flee' || s === 'surrender' || s === 'confronted'), t: +t.toFixed(1), states, spotT: c.spotT, d: Math.round(Math.hypot(P.x - lk.x, P.z - lk.z)), los: __dbg.L.hasLOS(lk.x, lk.z, P.x, P.z, 2), car: !!g.player.car, over: g.over };
});
await run('monte-sneak-collar', () => {
  const g = __game, D = __dbg; D.start(false); D.hour(14); ff(1);
  const c = g.crimes.spawn('monte'); if (!c) return { pass: false, why: 'no spawn' };
  ff(1); const dl = c.dealer, lk = c.lookout;
  // come up behind the dealer, away from the lookout (who faces away), then badge him at arm's length
  const ax = dl.x - lk.x, az = dl.z - lk.z, al = Math.hypot(ax, az);
  place(dl.x + ax / al * 2.5, dl.z + az / al * 2.5, dl.x, dl.z); lk.h = Math.atan2(-ax, -az);
  ff(0.3); const scatteredEarly = !!c.scattered && c.spotT > 1.8;
  g.player.lastBadgeT = g.time; g.player.weaponOut = true; g.player.aiming = true; g.player.aimTarget = dl;
  let t = 0; for (; t < 10 && dl.state !== 'surrender'; t += 0.25) { g.player.aiming = true; g.player.aimTarget = dl; ff(0.25); }
  if (dl.state === 'surrender') { g.arrest(dl); if (g.choiceActive) { g.choiceActive.opts[0].act(); g.choiceActive = null; } }
  for (const p of c.perps) if (p !== dl) { p.escaped = true; }
  ff(0.5);
  return { pass: !scatteredEarly && !!dl.flags.cuffed && !g.crimes.active.includes(c), dealer: dl.state, cuffed: !!dl.flags.cuffed, scatteredEarly, closed: !g.crimes.active.includes(c), stopped: g.stats.crimesStopped };
});
await run('holdup-talkdown', () => {
  const g = __game, D = __dbg; D.start(false); D.hour(22); ff(1);
  let c = null; for (let k = 0; k < 8 && !c; k++) c = g.crimes.spawn('holdup'); if (!c) return { pass: false, why: 'no spawn' };
  ff(2); const rob = c.perps[0];
  const fx = rob.x - c.clerk.x, fz = rob.z - c.clerk.z, fl = Math.hypot(fx, fz) || 1;
  place(rob.x + fx / fl * 10, rob.z + fz / fl * 10, rob.x, rob.z);
  g.player.weaponOut = true; g.player.lastBadgeT = g.time; ff(0.3);
  const started = !!g.crimes.standoff; let t = 0;
  let aimedFrames = 0;
  for (; t < 25 && rob.state !== 'surrender'; t += 0.25) ff(0.25, () => { g.player.health = 100; aimAt(rob); aimedFrames += g.player.aimingAt(rob) || g.player.aimingAt(c.clerk) ? 1 : 0; });
  aimAt(rob, false);
  const surrendered = rob.state === 'surrender', unarmed = rob.armed === null;
  if (surrendered) { g.arrest(rob); if (g.choiceActive) { g.choiceActive.opts[0].act(); g.choiceActive = null; } }
  ff(0.5);
  return { pass: started && surrendered && unarmed && !!rob.flags.cuffed && !c.clerk.dead && t < 16, started, t, aimedFrames, surrendered, cuffed: !!rob.flags.cuffed, clerkAlive: !c.clerk.dead, talked: g.stats.standoffsTalked || 0, log: g.log.slice(-2) };
});
await run('holdup-rush-without-cover', () => {
  const g = __game, D = __dbg; D.start(false); D.hour(13); ff(1);
  let c = null; for (let k = 0; k < 8 && !c; k++) c = g.crimes.spawn('holdup'); if (!c) return { pass: false, why: 'no spawn' };
  ff(2); const rob = c.perps[0];
  const fx = rob.x - c.clerk.x, fz = rob.z - c.clerk.z, fl = Math.hypot(fx, fz) || 1;
  place(rob.x + fx / fl * 8, rob.z + fz / fl * 8, rob.x, rob.z); g.player.lastBadgeT = g.time; ff(0.3);
  const started = !!g.crimes.standoff;
  // walk right up to him, gun holstered
  place(rob.x + Math.sin(rob.h) * 1.6, rob.z + Math.cos(rob.h) * 1.6, rob.x, rob.z); g.player.aiming = false; g.player.weaponOut = false;
  const hp0 = g.player.health; let shots = 0; const sh = g.combat.npcShoot.bind(g.combat); g.combat.npcShoot = (a, ...r) => { if (a === rob) shots++; return sh(a, ...r); };
  ff(1.5);
  return { pass: started && !g.crimes.standoff && rob.state === 'fight' && shots > 0, started, robState: rob.state, shots, hp: [hp0, Math.round(g.player.health)] };
});
console.log('errors:', errs.join('\n') || 'none');
await browser.close(); process.exit(fails || errs.length ? 1 : 0);
