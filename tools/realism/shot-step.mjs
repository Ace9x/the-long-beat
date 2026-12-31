import { chromium } from 'playwright';
const cams = (process.argv[2] || 'onfoot,curb,drive').split(',');
const out = process.argv[3] || '/tmp/realism-step';
const look = process.argv[4] || 'real';
import fs from 'fs'; fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
for (const cam of cams) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', e => console.log('ERR', cam, e.message));
  page.on('console', m => { if (m.type() === 'error') console.log('CON', cam, m.text()); });
  await page.goto(`http://localhost:5185/realism.html?look=${look}&cam=${cam}&clean=1`);
  await page.waitForFunction(() => window.__realism && window.__realism.ready, null, { timeout: 180000 });
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${out}/${look}_${cam}.png`, timeout: 120000 });
  console.log('saved', look, cam);
  await page.close();
}
await browser.close();
