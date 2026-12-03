import { chromium } from 'playwright';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); p.on('pageerror', e => console.log('ERR', e.message));
await p.goto(process.argv[2]); await p.waitForFunction(() => window.__dbg && window.__game.frames > 1, null, { timeout: 200000 });
console.log(await p.evaluate(process.argv[3]));
await p.waitForTimeout(300); await p.screenshot({ path: process.argv[4] }); await b.close();
