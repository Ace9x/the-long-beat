// Repeatable heat-escape test: run N fresh sessions; each raises PURSUIT, lets cops engage on foot,
// teleports the player far outside the search radius and asserts heat clears. node tools/heatrepeat.mjs [N] [url]
import { chromium } from 'playwright';
const N = +(process.argv[2] || 20), base = process.argv[3] || 'http://localhost:4185/';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let fails = 0;
for (let i = 0; i < N; i++) {
  const page = await browser.newPage({ viewport: { width: 400, height: 240 } });
  const errs = []; page.on('pageerror', e => errs.push(e.message));
  await page.goto((u => u + (u.includes('?') ? '&' : '?') + 'map=grid')(base));
  await page.waitForFunction(() => window.__dbg, null, { timeout: 180000 });
  const r = await page.evaluate((seed) => {
    const g = __game, D = __dbg; g.manual = true; g.render = () => {};
    const ff = (s) => { for (let k = 0; k < s * 30; k++) { g.step(1 / 30); g.input.endFrame(); } };
    D.start(false); D.hour(seed % 2 ? 23 : 13); ff(2); D.heat(2, 'assault'); ff(6 + (seed % 5) * 2);
    const before = { lvl: g.police.level, seen: g.police.seen, over: g.over, hp: Math.round(g.player.health), cops: g.police.allCops.map(c => c.state).join('/') };
    g.teleport(g.player.pos.x + 300, g.player.pos.z - 300); ff(3);
    const P = g.player.pos, ls = g.police.lastSeen;
    return { before, after: { lvl: g.police.level, seen: g.police.seen, over: g.over, dLS: ls ? Math.round(Math.hypot(P.x - ls.x, P.z - ls.z)) : null, R: g.police.searchRadius,
      watchers: (g.police.watchers || []).map(w => w.car ? `unit:${w.state}:${Math.round(Math.hypot(w.car.x - P.x, w.car.z - P.z))}` : `cop:${w.state}:${Math.round(Math.hypot(w.x - P.x, w.z - P.z))}`), log: g.log.slice(-3) } };
  }, i);
  const ok = r.after.lvl === 0 && !errs.length;
  if (!ok) fails++;
  console.log(`#${i + 1} ${ok ? 'PASS' : 'FAIL'} ${ok ? '' : JSON.stringify(r) + errs.join(';')}`);
  await page.close();
}
console.log(`${N - fails}/${N} passed`);
await browser.close();
process.exit(fails ? 1 : 0);
