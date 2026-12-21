import { chromium } from 'playwright';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 640, height: 360 } });
p.on('pageerror', e => console.log('ERR', e.message));
await p.goto('http://localhost:5199/?map=eny&quality=high'); await p.waitForFunction(() => window.__dbg && __game.frames > 1, null, { timeout: 300000 });
console.log(await p.evaluate(() => { const W = __game.city, C = W.storeCells; const out = [];
  for (const l of W.walkLanes) { if (!l.road.label) continue; for (let s = 10; s < l.len - 10; s += 20) { const [x, z] = W.lanePt(l, s); let n = 0; for (const c of C) if (Math.hypot(c.x - x, c.z - z) < 35) n++; out.push([n, l.road.label, W.walkLanes.filter(q => q.road.label === l.road.label).indexOf(l), s]); } }
  out.sort((a, b) => b[0] - a[0]); return { cells: C.length, top: out.slice(0, 15) }; }));
await b.close();
