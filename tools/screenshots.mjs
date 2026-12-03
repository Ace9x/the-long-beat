// Scenario screenshots via deterministic stepping: node tools/screenshots.mjs [baseUrl] [only]
import { chromium } from 'playwright';
const base = process.argv[2] || 'http://localhost:4185/';
const only = process.argv[3] || '';
const out = 'screenshots/';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errs = [];
async function open() {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ': ' + m.text()); else if (m.text().startsWith('[dbg]')) console.log(m.text()); });
  page.on('pageerror', e => errs.push('pageerror: ' + e.message + '\n' + e.stack));
  await page.goto((u => u + (u.includes('?') ? '&' : '?') + 'map=grid')(base));
  await page.waitForFunction(() => window.__dbg && window.__game.frames > 1, null, { timeout: 180000 });
  return page;
}
const S = (page, js) => page.evaluate(js).then(r => { console.log(JSON.stringify(r)); return r; });
const shot = async (page, name) => { await page.waitForTimeout(150); await page.screenshot({ path: out + name, timeout: 180000 }); console.log('saved', name); };
const run = (k) => !only || only.split(',').includes(k);

if (run('title')) { const p = await open(); await p.waitForTimeout(1500); await shot(p, '00_title.png'); await p.close(); }
if (run('street')) {
  const p = await open();
  await S(p, `__game.manual = true; __dbg.start(false); __dbg.hour(13.2); __dbg.cam(2.4, 0.08); __dbg.step(120)`);
  await shot(p, '01_day_street.png');
  await S(p, `__dbg.hour(22.4); __dbg.step(40)`);
  await shot(p, '02_night_street.png');
  await p.close();
}
if (run('drive')) {
  const p = await open();
  await S(p, `__game.manual = true; __dbg.start(false); __dbg.hour(19.7); __dbg.step(30); __dbg.enterNearest(); __dbg.key('KeyW'); __dbg.step(110)`);
  await shot(p, '03_driving.png');
  await p.close();
}
if (run('chase')) {
  const p = await open();
  await S(p, `__game.manual = true; __dbg.start(false); __dbg.hour(21.5); __dbg.step(30); __dbg.enterNearest(); __dbg.key('KeyW'); __dbg.step(40); __dbg.key('KeyW', false); __dbg.key('Space'); __dbg.heat(2, 'grand theft auto'); for (let k = 0; k < 40 && __game.police.allCops.filter(c => c.unit && c.state === 'arrest').length < 2; k++) __dbg.step(15); __game.player.camYaw = __game.player.car.h + 2.4; __game.player.camPitch = 0.22; __dbg.step(20)`);
  await shot(p, '04_police_chase.png');
  await p.close();
}
if (run('hud')) {
  const p = await open();
  await S(p, `__game.manual = true; __dbg.start(false); __dbg.hour(18.4); __dbg.step(60); __game.crimes.spawn('mugging');
    const g = __game, P = g.player.pos; const v = g.peds.filter(q => q.role === 'civ').sort((a, b) => Math.hypot(a.x - P.x, a.z - P.z) - Math.hypot(b.x - P.x, b.z - P.z))[2];
    P.x = v.x + 1; P.z = v.z; g.player.human.showGun(true); g.player.weaponOut = true; v.hurt(30, 'player', false); g.crimeEvent('assault', P.x, P.z, 1, { victim: v });
    g.stimulus({ type: 'gunshot', x: P.x, z: P.z, radius: 60, actor: 'player' }); __dbg.step(50);
    const w = g.peds.find(q => q.state === 'witness'); if (w) g.player.camYaw = Math.atan2(P.x - w.x, P.z - w.z); g.player.camPitch = 0.15; __dbg.step(6)`);
  await shot(p, '05_hud.png');
  await p.close();
}
if (run('cut')) {
  const p = await open();
  await S(p, `__game.manual = true; __dbg.start(true); __dbg.step(100)`);
  await shot(p, '06_cutscene.png');
  await p.close();
}
console.log('--- console errors/warnings ---\n' + [...new Set(errs)].slice(0, 30).join('\n'));
await browser.close();
