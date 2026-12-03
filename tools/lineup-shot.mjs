import { chromium } from 'playwright';
const [m, out, extra=''] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1600, height: 600 } }); p.on('pageerror', e => console.log('ERR', e.message)); p.on('console', e => e.type()==='error' && console.log('C', e.text()));
await p.goto('http://localhost:5199/tools/lineup.html?m=' + m + extra); await p.waitForFunction(() => window.done, null, { timeout: 120000 });
await p.screenshot({ path: out }); await b.close();
