// Replay the three comparison cameras and a 10-second on-foot walk.
//   npm run build && npm run playtest
//   node tools/realism/playtest.mjs [baseUrl] [outDir]
import { chromium } from 'playwright';
import { spawn, spawnSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const out = path.resolve(process.argv[3] || path.join(root, 'screenshots/playtest'));
const givenBase = process.argv[2];
fs.mkdirSync(out, { recursive: true });

const chrome = process.env.CHROME || (fs.existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined);
const launch = {
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
};
if (chrome) launch.executablePath = chrome;

function run(cmd, args) {
  const r = spawnSync(cmd, args, { encoding: 'utf8' });
  if (r.stdout) process.stdout.write(r.stdout);
  if (r.stderr) process.stderr.write(r.stderr);
  return r.status ?? 1;
}

async function waitFor(url, ms = 60000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch { /* retry */ }
    await new Promise(r => setTimeout(r, 250));
  }
  throw new Error('server did not start: ' + url);
}

let preview = null;
let base = givenBase;
if (!base) {
  const port = process.env.PLAYTEST_PORT || '4185';
  preview = spawn('npx', ['vite', 'preview', '--port', port, '--strictPort', '--host', '127.0.0.1'], {
    cwd: root, stdio: 'ignore',
  });
  base = `http://127.0.0.1:${port}/`;
  await waitFor(base);
  if (preview.exitCode !== null) throw new Error('preview exited before capture; port ' + port + ' may already be in use');
}

const browser = await chromium.launch(launch);
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });

await page.goto(base + (base.includes('?') ? '&' : '?') + 'quality=high&map=grid');
await page.waitForFunction(() => window.__dbg && window.__game.frames > 1, null, { timeout: 180000 });
await page.evaluate(`__game.manual = true; __dbg.start(false); __dbg.weather('rain'); __dbg.hour(22.4); __dbg.cam(2.4, 0.08); __dbg.step(90); document.getElementById('hud').classList.add('hidden');`);
await page.waitForFunction(() => window.__game.look?.detail?.placed && window.__game.look?.baked?.ready, null, { timeout: 180000 });
await page.evaluate(`__dbg.step(36)`);

const shots = [];
async function shot(name) {
  const file = path.join(out, name);
  await page.waitForTimeout(200);
  await page.screenshot({ path: file, timeout: 300000 });
  shots.push(file);
  console.log('saved', name);
}

await shot('onfoot.png');
await page.evaluate(`__dbg.cam(0.35, 0.2); __dbg.step(16)`);
await shot('curb.png');
await page.evaluate(`__dbg.enterNearest(); __dbg.key('KeyW'); __dbg.step(80)`);
await shot('drive.png');

// Return to the on-foot camera and walk for 10 seconds at 30 Hz.
// The drive pose leaves the car above the exit speed, so force the exit before walking.
await page.evaluate(`__dbg.key('KeyW', false); __dbg.step(24);`);
await page.evaluate(`
  if (__game.player.car) __game.player.toggleCar(true);
  __dbg.cam(2.4, 0.08);
  __dbg.step(8);
  __dbg.key('KeyW');
`);
const walking = await page.evaluate(() => !__game.player.car);
if (!walking) throw new Error('walk started while the player was still in the car');
const walk = [];
for (let s = 1; s <= 10; s++) {
  await page.evaluate(`__dbg.step(30)`);
  const name = `walk_${String(s).padStart(2, '0')}.png`;
  await shot(name);
  walk.push(name);
}
await page.evaluate(`__dbg.key('KeyW', false)`);

const state = await page.evaluate(`__dbg.state()`);
await browser.close();
if (preview) preview.kill('SIGTERM');

const poseShots = ['onfoot.png', 'curb.png', 'drive.png'].map(n => path.join(out, n));
const allShots = shots;
const gates = JSON.parse(fs.readFileSync(path.join(root, 'docs/references/gates.json'), 'utf8'));

const measure = spawnSync('python3', [path.join(root, 'tools/realism/measure.py'), ...poseShots], { encoding: 'utf8' });
process.stdout.write(measure.stdout || '');
process.stderr.write(measure.stderr || '');
const artifacts = spawnSync('python3', [path.join(root, 'tools/realism/artifacts.py'), ...allShots], { encoding: 'utf8' });
process.stdout.write(artifacts.stdout || '');
process.stderr.write(artifacts.stderr || '');

const measureText = measure.stdout || '';
const stats = JSON.parse(measureText.slice(measureText.indexOf('['), measureText.lastIndexOf(']') + 1));

const failures = [];
if (errors.length) failures.push('page errors: ' + [...new Set(errors)].slice(0, 6).join(' | '));
for (const s of stats) {
  const name = path.basename(s.file);
  if (s.pct_luma_gt_230 > gates.luma230_max) failures.push(`${name} luma230 ${s.pct_luma_gt_230} > ${gates.luma230_max}`);
  if (s.largest_glare_pct > gates.glare_max) failures.push(`${name} glare ${s.largest_glare_pct} > ${gates.glare_max}`);
  const baseShot = gates.baseline[name];
  if (baseShot) {
    if (s.pct_luma_gt_230 > baseShot.pct_luma_gt_230 + gates.luma230_slack) failures.push(`${name} luma230 regressed`);
    if (s.largest_glare_pct > baseShot.largest_glare_pct + gates.glare_slack) failures.push(`${name} glare regressed`);
    if (s.median_luma > baseShot.median_luma + gates.median_slack) failures.push(`${name} median ${s.median_luma} brighter than baseline ${baseShot.median_luma}`);
  }
}
if (artifacts.status !== 0) failures.push('rainbow or chromatic streak');

const report = {
  ok: failures.length === 0,
  url: base + '?quality=high&map=grid',
  state,
  shots: allShots.map(f => path.relative(root, f)),
  walk,
  stats,
  failures,
  errors: [...new Set(errors)],
};
fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify(report, null, 2));
console.log(report.ok ? 'PLAYTEST PASS' : 'PLAYTEST FAIL');
for (const f of failures) console.log(' -', f);
process.exit(report.ok ? 0 : 1);
