import { chromium } from 'playwright';
const out = process.argv[2] || '/tmp/new_onfoot.png';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
const errs = [];
p.on('pageerror', e => errs.push(e.message));
p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
await p.goto('http://127.0.0.1:5199/?map=eny&quality=high&era=1985');
await p.waitForFunction(() => window.__dbg && window.__game && window.__game.frames > 1, null, { timeout: 180000 });
await p.evaluate(() => { __game.manual = true; __dbg.start(false); __dbg.hour(21.2); __dbg.step(120); });
const info = await p.evaluate(() => {
  const g = __game;
  const model = g.player?.human?.model || g.player?.human?.entry?.url;
  const mats = [];
  g.player?.human?.root?.traverse(o => {
    if (!o.isMesh) return;
    const list = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of list) mats.push({ name: m?.name, type: m?.type, rough: m?.roughness, map: !!m?.map });
  });
  return { model, mats: mats.slice(0, 12), errors: g.models?.errors?.slice(0, 6) };
});
await p.screenshot({ path: out });
console.log(JSON.stringify({ info, errs: errs.slice(0, 8) }, null, 2));
await b.close();
