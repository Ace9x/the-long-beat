// Responder driving benchmark: N trials at random spots; time for the first unit to reach 25 m of a
// stationary on-foot player at PURSUIT, plus stuck events. node tools/respondtest.mjs [N] [url]
import { chromium } from 'playwright';
const N = +(process.argv[2] || 10), base = process.argv[3] || 'http://localhost:4185/';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 400, height: 240 } });
page.on('pageerror', e => console.log('pageerror', e.message));
await page.goto((u => u + (u.includes('?') ? '&' : '?') + 'map=grid')(base));
await page.waitForFunction(() => window.__dbg, null, { timeout: 180000 });
const res = await page.evaluate((N) => {
  const g = __game, D = __dbg, L = D.L; g.manual = true; g.render = () => {};
  const ff = (s) => { for (let k = 0; k < s * 30; k++) { g.step(1 / 30); g.input.endFrame(); } };
  D.start(false); D.hour(14); ff(2);
  const out = [];
  for (let t = 0; t < N; t++) {
    g.police.clear(null); g.police.cold = null;
    for (const u of [...g.police.units]) { for (const c of u.crew) if (c.ped) g.removePed(c.ped); g.removeVehicle(u.car); } g.police.units.length = 0;
    const i = 1 + (t * 5) % 10, j = 3 + (t * 7) % 24;
    g.teleport(L.aveX(i) + L.AW / 2 + 2, L.stZ(j) + 15); ff(1);
    D.heat(2, 'test'); g.police.seenT = -999;
    let first = null, stuck = 0, recov = 0, stalled = 0;
    for (let s = 0; s < 30 * 30; s++) {
      g.step(1 / 30); g.input.endFrame(); g.player.health = 100; g.over = false;
      const P = g.player.pos;
      if (first === null && g.police.units.some(u => u.state !== 'patrol' && Math.hypot(u.car.x - P.x, u.car.z - P.z) < 25)) first = +(s / 30).toFixed(1);
      for (const u of g.police.units) if (['respond', 'pursue', 'search'].includes(u.state) && u.car.speed < 1 && Math.hypot(u.car.x - P.x, u.car.z - P.z) > 30) stalled += 1 / 30;
      if (g.police.level < 2) D.heat(2, 'test');
    }
    for (const u of g.police.units) { stuck += u.driver?.stuckEvents || 0; recov += u.driver?.recovered || 0; }
    out.push({ t, first, stuck, recov, stalled: +stalled.toFixed(1) });
  }
  return out;
}, N);
for (const r of res) console.log(JSON.stringify(r));
const ok = res.filter(r => r.first !== null);
console.log(`arrived ${ok.length}/${N}, mean first-arrival ${(ok.reduce((a, r) => a + r.first, 0) / (ok.length || 1)).toFixed(1)}s, stuck events ${res.reduce((a, r) => a + r.stuck, 0)}, recoveries ${res.reduce((a, r) => a + r.recov, 0)}, stalled unit-seconds ${res.reduce((a, r) => a + r.stalled, 0).toFixed(1)}`);
await browser.close();
