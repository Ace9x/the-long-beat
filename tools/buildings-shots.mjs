// Comparison cameras: ?quality=high&map=grid, rain, 22:24, onfoot / curb / drive.
// node tools/buildings-shots.mjs [outDir] [baseUrl]
import { chromium } from 'playwright';
import fs from 'fs';
const out = (process.argv[2] || 'screenshots/buildings') + '/';
const base = process.argv[3] || 'http://localhost:5185/';
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errs = [];
page.on('pageerror', e => errs.push(e.message));
page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
await page.goto(base + (base.includes('?') ? '&' : '?') + 'quality=high&map=grid', { waitUntil: 'domcontentloaded', timeout: 120000 });
await page.waitForFunction(() => window.__dbg && window.__game && window.__game.frames > 1, null, { timeout: 240000 });
await page.evaluate(() => { document.getElementById('hud').style.display = 'none'; });
const shot = async (name) => { await page.waitForTimeout(250); await page.screenshot({ path: out + name, timeout: 600000 }); console.log('saved', name); };

await page.evaluate(`__game.manual = true; __dbg.start(false); __dbg.weather('rain'); __dbg.hour(22.4); __dbg.cam(2.4, 0.08); __dbg.step(40)`);
const stats = await page.evaluate(() => {
  let glass = 0, decks = 0;
  window.__game.scene.traverse(o => {
    if (!o.isInstancedMesh) return;
    if (o.geometry.getAttribute('aWin')) glass += o.count;
  });
  return { glass, calls: window.__game.renderer.info.render.calls, tris: window.__game.renderer.info.render.triangles };
});
console.log('stats', JSON.stringify(stats));
await shot('new_onfoot.png');

await page.evaluate(`__dbg.cam(2.15, 0.02); __game.player.pos.x -= 1.4; __dbg.step(8)`);
await shot('new_curb.png');

await page.evaluate(`__dbg.enterNearest(); __dbg.key('KeyW'); __dbg.step(110); __dbg.key('KeyW', false); __dbg.step(10)`);
await shot('new_drive.png');

await page.evaluate(`__game.player.pos.x += 5.5; __game.player.camYaw = 1.2; __game.player.camPitch = 0.22; __dbg.step(6)`);
await shot('new_close.png');

console.log('errs', errs.slice(0, 8).join(' | ') || 'none');
await browser.close();
