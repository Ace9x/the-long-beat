// Short clip of the isolated realism street: current look, then realistic look, three cameras.
import { chromium } from 'playwright';
import fs from 'fs';

const base = process.argv[2] || 'http://localhost:5185/';
const outDir = process.argv[3] || 'screenshots/realism';
fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({
  executablePath: '/usr/bin/google-chrome',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const context = await browser.newContext({
  viewport: { width: 1280, height: 720 },
  recordVideo: { dir: outDir, size: { width: 1280, height: 720 } },
});
const page = await context.newPage();

async function hold(look, cam, ms) {
  await page.goto(`${base}realism.html?look=${look}&cam=${cam}&clean=1`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__realism && window.__realism.ready, null, { timeout: 180000 });
  await page.waitForTimeout(ms);
}

await hold('current', 'onfoot', 1600);
await page.goto(`${base}realism.html?look=real&cam=onfoot&clean=1`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__realism && window.__realism.ready, null, { timeout: 180000 });
await page.waitForTimeout(1800);
await page.evaluate(() => window.__realism.setCam('curb'));
await page.waitForTimeout(1600);
await page.evaluate(() => window.__realism.setCam('drive'));
await page.waitForTimeout(1600);

const video = page.video();
await context.close();
const src = await video.path();
const dest = `${outDir}/realism_street_compare.webm`;
fs.renameSync(src, dest);
console.log('saved', dest);
await browser.close();
