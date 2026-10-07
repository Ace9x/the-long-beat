// Quick screenshot helper: node tools/shot.mjs <url> <out.png> [jsToEval] [waitMs]
import { chromium } from 'playwright';
const [, , url, out, js = '', wait = '4000'] = process.argv;
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errs = [];
page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ': ' + m.text()); });
page.on('pageerror', e => errs.push('pageerror: ' + e.message));
await page.goto(url);
await page.waitForFunction(() => window.__game && window.__game.frames > 2, null, { timeout: 120000 });
if (js) await page.evaluate(js);
await page.waitForTimeout(+wait);
await page.screenshot({ path: out });
const fps = await page.evaluate(async () => { const f0 = __game.frames; await new Promise(r => setTimeout(r, 2000)); return (__game.frames - f0) / 2; });
console.log('fps(swiftshader)', fps);
console.log(errs.slice(0, 20).join('\n'));
await browser.close();
