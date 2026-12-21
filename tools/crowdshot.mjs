// Close-up of the civilian cast in map mode: node tools/crowdshot.mjs out.png [quality] [season] [weather]
import { chromium } from 'playwright';
const [out, q = 'high', season = 'auto', weather = 'clear'] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); const errs = [];
p.on('pageerror', e => errs.push(e.message)); p.on('console', e => e.type() === 'error' && errs.push(e.text()));
await p.goto('http://localhost:5199/?map=eny&quality=' + q); await p.waitForFunction(() => window.__dbg && __game.frames > 1, null, { timeout: 300000 });
await p.evaluate(`__game.manual = true; __dbg.start(false); __dbg.season('${season}'); __dbg.weather('${weather}'); __dbg.hour(13); __dbg.step(120)`);
console.log(await p.evaluate(() => {
  const g = __game, P = g.player.pos, h = g.player.camYaw + Math.PI, fx = Math.sin(h), fz = Math.cos(h), rx = Math.cos(h), rz = -Math.sin(h);
  const peds = g.crowd.peds.slice(0, 8);
  g.crowd.update = () => {};
  peds.forEach((pd, i) => { const o = (i - (peds.length - 1) / 2) * 0.95, d = 0.6 + (i % 2) * 0.7; pd.x = P.x + fx * d + rx * o; pd.z = P.z + fz * d + rz * o; pd.yaw = h; pd.state = 'idle'; pd.speed = 0; pd.human.root.position.set(pd.x, 0.15, pd.z); pd.human.root.rotation.y = h; pd.human.play?.('idle'); });
  g.player.human.root.visible = false; g.player.camYaw += Math.PI;
  return peds.map(pd => pd.human.model || pd.human.entry?.url);
}));
await p.evaluate(`__dbg.step(20)`); await p.waitForTimeout(300);
await p.screenshot({ path: out }); console.log('errors:', errs.join('\n') || 'none'); await b.close();
