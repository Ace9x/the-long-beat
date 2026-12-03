// Before/after look screenshots: node tools/lookshots.mjs <outDir> [baseUrl]
import { chromium } from 'playwright';
const out = (process.argv[2] || 'screenshots/look') + '/';
const base = process.argv[3] || 'http://localhost:4185/';
import fs from 'fs'; fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errs = [];
for (const q of (process.env.QUAL || 'low,high').split(',')) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('console', m => { if (m.type() === 'error') errs.push(q + ' ' + m.text()); });
  page.on('pageerror', e => errs.push(q + ' pageerror: ' + e.message));
  await page.goto((u => u + (u.includes('?') ? '&' : '?') + 'map=grid')(base + '?quality=' + q));
  await page.waitForFunction(() => window.__dbg && window.__game.frames > 1, null, { timeout: 300000 });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}${q}_1_title.png` });
  await page.evaluate(`__game.manual = true; __dbg.start(false); __dbg.hour(17.6); __dbg.cam(2.4, 0.08); __dbg.step(120)`);
  await page.waitForTimeout(200); await page.screenshot({ path: `${out}${q}_2_onfoot_dusk.png` });
  await page.evaluate(`__dbg.hour(22.4); __dbg.step(40)`);
  await page.waitForTimeout(200); await page.screenshot({ path: `${out}${q}_3_onfoot_night.png` });
  await page.evaluate(`__dbg.hour(21.0); __dbg.step(10); __dbg.enterNearest(); __dbg.key('KeyW'); __dbg.step(110)`);
  await page.waitForTimeout(200); await page.screenshot({ path: `${out}${q}_4_driving_night.png` });
  await page.evaluate(`__dbg.key('KeyW', false); __dbg.hour(13); __dbg.step(60)`);
  await page.waitForTimeout(200); await page.screenshot({ path: `${out}${q}_5_driving_day.png` });
  console.log('done', q);
  await page.close();
}
console.log('errors:', [...new Set(errs)].join('\n') || 'none');
await browser.close();
