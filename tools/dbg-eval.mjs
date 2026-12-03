import { chromium } from 'playwright';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); p.on('pageerror', e => console.log('ERR', e.message)); p.on('console', e => console.log('C', e.type(), e.text().slice(0,300)));
await p.goto(process.argv[2] || 'http://localhost:5199/?quality=high'); await p.waitForFunction(() => window.__dbg && window.__game.frames > 1, null, { timeout: 200000 });
console.log(await p.evaluate(process.argv[3]));
await b.close();
