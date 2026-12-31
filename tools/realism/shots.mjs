// Capture matching before/after cameras for the isolated realism street test.
//   node tools/realism/shots.mjs [baseUrl] [outDir]
import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';

const base = process.argv[2] || 'http://localhost:5185/';
const out = process.argv[3] || 'screenshots/realism';
fs.mkdirSync(out, { recursive: true });

const browser = await chromium.launch({
  executablePath: '/usr/bin/google-chrome',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const errs = [];

async function shot(look, cam) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', e => errs.push(`${look}/${cam} ${e.message}`));
  page.on('console', m => { if (m.type() === 'error') errs.push(`${look}/${cam} ${m.text()}`); });
  const url = `${base}realism.html?look=${look}&cam=${cam}&clean=1`;
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__realism && window.__realism.ready, null, { timeout: 180000 });
  await page.waitForTimeout(800);
  const file = path.join(out, `${look}_${cam}.png`);
  await page.screenshot({ path: file, timeout: 120000 });
  const info = await page.evaluate(() => window.__realism.info());
  console.log('saved', file, info);
  await page.close();
}

for (const look of ['current', 'real']) {
  for (const cam of ['onfoot', 'curb', 'drive']) await shot(look, cam);
}
console.log('errors:', [...new Set(errs)].join('\n') || 'none');
await browser.close();
