// Police vehicle tactics: in-car bust, H-surrender from car, PIT at CONTAINMENT, roadblocks ahead.
import { chromium } from 'playwright';
const base = process.argv[2] || 'http://localhost:4185/';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errs = []; let fails = 0;
async function run(name, fn) {
  if (process.env.ONLY && !name.includes(process.env.ONLY)) return;
  const page = await browser.newPage({ viewport: { width: 400, height: 240 } });
  page.on('pageerror', e => errs.push(name + ': ' + e.message + ' ' + e.stack));
  await page.goto((u => u + (u.includes('?') ? '&' : '?') + 'map=grid')(base)); await page.waitForFunction(() => window.__dbg, null, { timeout: 180000 });
  await page.evaluate(() => { __game.manual = true; __game.render = () => {}; window.ff = (s, each) => { for (let k = 0; k < s * 30; k++) { each?.(); __game.step(1 / 30); __game.input.endFrame(); } }; });
  const r = await page.evaluate(fn);
  const ok = r.pass; if (!ok) fails++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`, JSON.stringify(r)); await page.close();
}
await run('car-bust', () => {
  const g = __game, D = __dbg; D.start(false); D.hour(14); ff(2); D.enterNearest(); ff(0.5);
  D.heat(2, 'test'); let t = 0, sawBust = false;
  for (; t < 60 && !g.over; t += 0.5) { ff(0.5, () => { g.player.health = 100; }); sawBust ||= g.police.carBust; }
  return { pass: g.over && g.police.stats.carBusts === 1, t, sawBust, inCar: !!g.player.car };
});
await run('h-surrender-from-car', () => {
  const g = __game, D = __dbg; D.start(false); D.hour(14); ff(2); D.enterNearest(); ff(0.5);
  D.heat(2, 'test'); let t = 0;
  for (; t < 60 && !g.police.carBust; t += 0.5) ff(0.5, () => { g.player.health = 100; });
  if (!g.police.carBust) return { pass: false, why: 'no carBust', t };
  g.input.pressed.add('KeyH'); ff(0.1); const exited = !g.player.car;
  for (let k = 0; k < 20 && !g.over; k++) ff(0.5, () => { g.player.health = 100; });
  return { pass: exited && g.over, exited, busted: g.over, t };
});
await run('pit-and-roadblocks', () => {
  const g = __game, D = __dbg, L = D.L; D.start(false); D.hour(14); ff(2);
  g.settings.traffic = 0; g.applySettings(); // empty avenue: isolates police tactics from civilian traffic
  D.tp(5, 28, 0, 0); ff(1); D.enterNearest(); const c = g.player.car; c.x = L.aveX(5); c.z = L.stZ(28) - 10; c.h = Math.PI; c.vx = 0; c.vz = -18;
  const AX = L.aveX(5); // scripted "player": hold the avenue southbound at ~19 m/s, never dodges
  g.player.autopilot = (pc) => { g.player.health = 100; pc.throttle = pc.speed < 19 ? 1 : 0.2; const err = Math.atan2(Math.sin(Math.PI - pc.h), Math.cos(Math.PI - pc.h)); pc.steer = Math.max(-1, Math.min(1, err * 1.5 + (pc.x - AX) * 0.04)); };
  D.heat(3, 'test'); ff(0.2);
  // staged contact: one unit already tailing 45 m behind on the same avenue (dispatch luck shouldn't decide a tactics test)
  let tail = null; for (let k = 0; k < 10 && !tail; k++) tail = g.police.spawnResponder(g.player.pos.x, g.player.pos.z);
  if (tail) { const pc = g.player.car; tail.car.setPose(pc.x + 2, pc.z + 45, Math.PI); tail.car.vz = -22; tail.state = 'pursue'; }
  let maxRb = 0, rbAhead = 0, spin = 0, pitAt = -1, h0 = 0;
  for (let s = 0; s < 60; s += 0.5) {
    ff(0.5);
    const pc = g.player.car;
    if (g.police.stats.pits && pitAt < 0) { pitAt = s; h0 = pc?.h ?? 0; }
    if (pitAt >= 0 && s - pitAt <= 3 && pc) spin = Math.max(spin, Math.abs(Math.atan2(Math.sin(pc.h - h0), Math.cos(pc.h - h0))));
    maxRb = Math.max(maxRb, g.police.roadblocks.length);
    for (const rb of g.police.roadblocks) if (rb.z < g.player.pos.z) rbAhead++;
    if (g.over) break;
  }
  const st = g.police.stats;
  const pu = g.police.units.map(u => u.state + ':' + (u.tactic || '')).join(',');
  return { pass: st.roadblocks > 0 && rbAhead > 0 && st.pits > 0 && spin > 1.0, pu, lvl: g.police.level, end: g.player.car ? Math.round(g.player.car.speed) : 'foot', pits: st.pits, pitAt, spinRad: +spin.toFixed(2), roadblocks: st.roadblocks, maxConcurrent: maxRb, carBusts: st.carBusts, over: g.over, log: g.log.filter(l => /PIT|Roadblock/.test(l)).slice(-3) };
});
console.log('errors:', errs.join('\n') || 'none');
await browser.close(); process.exit(fails || errs.length ? 1 : 0);
