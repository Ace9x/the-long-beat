// Rough cost of the isolated street test. Headless Chrome here uses SwiftShader, so fps is not a GPU number.
import { chromium } from 'playwright';

const base = process.argv[2] || 'http://localhost:5185/';
const browser = await chromium.launch({
  executablePath: '/usr/bin/google-chrome',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});

async function measure(look) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.goto(`${base}realism.html?look=${look}&cam=onfoot&clean=1`);
  await page.waitForFunction(() => window.__realism && window.__realism.ready, null, { timeout: 180000 });
  const stats = await page.evaluate(async () => {
    const canvas = document.querySelector('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    let frames = 0;
    const t0 = performance.now();
    await new Promise((resolve) => {
      const tick = () => { frames++; if (performance.now() - t0 < 2000) requestAnimationFrame(tick); else resolve(); };
      requestAnimationFrame(tick);
    });
    const ms = performance.now() - t0;
    return { frames, ms, fps: +(frames / (ms / 1000)).toFixed(2), renderer: gl ? 'webgl' : 'none' };
  });
  console.log(look, stats);
  await page.close();
}

await measure('current');
await measure('real');
await browser.close();
