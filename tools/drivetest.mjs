import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
page.on('pageerror', e => console.log('pageerror', e.message, e.stack));
await page.goto((u => u + (u.includes('?') ? '&' : '?') + 'map=grid')(process.argv[2] || 'http://localhost:4185/'));
await page.waitForFunction(() => window.__dbg, null, { timeout: 180000 });
const r = await page.evaluate(() => {
  const g = __game, D = __dbg; g.manual = true; g.render = () => {};
  const ff = (secs) => { for (let i = 0; i < secs * 30; i++) { g.step(1 / 30); g.input.endFrame(); } };
  const out = [];
  D.start(true); ff(1); D.skipCut(); const m = g.mission; g.teleport(m.buyPos.x, m.buyPos.z + 18); ff(2); D.skipCut(); ff(0.5);
  for (let s = 0; s < 12; s++) { ff(1); const c = m.car; out.push(`flee t${s + 1} v${c.speed.toFixed(1)} h${c.health.toFixed(0)} pos ${c.x.toFixed(0)},${c.z.toFixed(0)} wp ${c.drv.path?.length ?? '-'} step ${m.step}`); }
  // police pursuit: player sits in a car, heat 2
  g.mission.cleanup(); g.mission.step = 'idle'; D.enterNearest(); D.heat(2, 'test');
  for (let s = 0; s < 16; s++) { ff(1); const us = g.police.units.filter(u => u.state !== 'patrol'); out.push(`cops t${s + 1} L${g.police.level} seen${+g.police.seen} ` + g.police.allCops.filter(c=>c.unit).map(c=>c.state).join("/") + " " + us.map(u => `${u.state}:${Math.hypot(u.car.x - g.player.pos.x, u.car.z - g.player.pos.z).toFixed(0)}m v${u.car.speed.toFixed(0)}`).join(' ')); }
  out.push(...g.log.slice(-5)); return out;
});
console.log(r.join('\n'));
await browser.close();
