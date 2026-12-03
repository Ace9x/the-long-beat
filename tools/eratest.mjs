// Era switch (1975 / 1985 / 1995): car silhouettes + traffic mix, phone infrastructure (police call boxes,
// vandalised payphones, cell phones), signage atlases. node tools/eratest.mjs [url]
import { chromium } from 'playwright';
const base = process.argv[2] || 'http://localhost:4185/';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errs = []; let fails = 0;
async function run(name, fn) {
  if (process.env.ONLY && !name.includes(process.env.ONLY)) return;
  const page = await browser.newPage({ viewport: { width: 400, height: 240 } });
  page.on('pageerror', e => errs.push(name + ': ' + e.message + ' ' + e.stack));
  page.on('console', m => { if (m.type() === 'error') errs.push(name + ': console ' + m.text()); });
  await page.goto((u => u + (u.includes('?') ? '&' : '?') + 'map=grid')(base)); await page.waitForFunction(() => window.__dbg, null, { timeout: 180000 });
  await page.evaluate(() => { __game.manual = true; __game.render = () => {}; window.ff = (s, each) => { for (let k = 0; k < s * 30; k++) { each?.(); __game.step(1 / 30); __game.input.endFrame(); } };
    window.place = (x, z) => { const P = __game.player; P.pos.x = x; P.pos.z = z; __game.police.resetPerception(); };
    window.mkWitness = (p, from) => { p.report = { crime: 'assault', pos: { x: from.x, z: from.z }, conf: 0.6, desc: 'test', identified: false, t: __game.time }; p.fleeFrom = { x: from.x, z: from.z }; p.phone = null; p.triedPhones = null; p.setState('witness'); };
    window.civNear = (x, z) => { let best = null, bd = 1e9; for (const p of __game.peds) { if (p.role !== 'civ' || p.state === 'dead' || p.removed) continue; const d = Math.hypot(p.x - x, p.z - z); if (d < bd) { bd = d; best = p; } } return best; }; });
  const r = await page.evaluate(fn);
  const ok = r.pass; if (!ok) fails++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`, JSON.stringify(r)); await page.close();
}
await run('era-cars', () => {
  const g = __game, D = __dbg; D.start(false); D.hour(14); ff(1);
  const out = {};
  for (const era of [1975, 1985, 1995]) {
    g.setEra(era); ff(4);
    const cars = g.traffic.cars.filter(c => !c.removed && !c.unit);
    const by = {}; for (const c of cars) (by[c.type] ||= []).push(c);
    out[era] = { n: cars.length, wrongEra: cars.filter(c => c.era !== era).length, types: Object.fromEntries(Object.entries(by).map(([k, v]) => [k, v.length])),
      sedanL: by.sedan?.[0]?.def.L, taxiL: by.taxi?.[0]?.def.L };
  }
  return { pass: out[1975].wrongEra === 0 && out[1995].wrongEra === 0 && out[1975].n > 10 && out[1995].n > 10 && !out[1995].types.wagon && out[1975].sedanL > out[1995].sedanL, ...out };
});
await run('callbox-1975', () => {
  const g = __game, D = __dbg; D.start(false); D.hour(14); g.setEra(1975); ff(1);
  const cbs = g.city.callboxes; if (!cbs.length) return { pass: false, why: 'no callboxes' };
  const P = g.player.pos; let cb = null, bd = 1e9; for (const c of cbs) { const d = Math.hypot(c.x - P.x, c.z - P.z); if (d < bd) { bd = d; cb = c; } }
  place(cb.x + 3, cb.z + 3); ff(0.5);
  const p = civNear(cb.x, cb.z); p.x = cb.x + 0.3; p.z = cb.z + 0.3; p.cell = false; g.police.incident = null;
  mkWitness(p, { x: cb.x + 40, z: cb.z }); const usedCallbox = [];
  let t = 0; for (; t < 20 && !g.police.incident; t += 0.2) { ff(0.2); if (p.phone?.callbox) usedCallbox.push(p.callDur); else if (p.phone) usedCallbox.push('payphone@' + Math.round(Math.hypot(p.phone.x - cb.x, p.phone.z - cb.z))); }
  const chunkVis = g.city.chunks.filter(c => c.callboxes).map(c => c.callboxes.visible);
  g.setEra(1995); ff(0.1);
  const chunkVis95 = g.city.chunks.filter(c => c.callboxes).map(c => c.callboxes.visible);
  const near95 = g.nearestPhone(cb.x, cb.z, 3);
  return { pass: !!g.police.incident && usedCallbox.length > 0 && usedCallbox[0] === 3 && t < 8 && chunkVis.some(v => v) && !chunkVis95.some(v => v) && !near95?.callbox,
    callboxes: cbs.length, reportedIn: +t.toFixed(1), callDur: usedCallbox[0], chunksVisible75: chunkVis.filter(Boolean).length, chunksVisible95: chunkVis95.filter(Boolean).length };
});
await run('broken-payphone-1985', () => {
  const g = __game, D = __dbg; D.start(false); D.hour(14); g.setEra(1985); ff(1);
  const P = g.player.pos; const broken = g.city.payphones.filter(ph => g.phoneBroken(ph)).sort((a, b) => Math.hypot(a.x - P.x, a.z - P.z) - Math.hypot(b.x - P.x, b.z - P.z));
  const share = broken.length / g.city.payphones.length; const ph = broken[0];
  place(ph.x + 4, ph.z + 4); ff(0.5);
  const p = civNear(ph.x, ph.z); p.x = ph.x + 0.8; p.z = ph.z + 0.3; p.cell = false; g.police.incident = null;
  mkWitness(p, { x: ph.x + 35, z: ph.z }); const firstPhone = p.state === 'witness' ? null : null;
  let triedBroken = false, t = 0;
  for (; t < 45 && !g.police.incident; t += 0.2) { ff(0.2); if (p.triedPhones?.has(ph)) triedBroken = true; }
  return { pass: triedBroken && !!g.police.incident && share > 0.12 && share < 0.4, brokenShare: +share.toFixed(2), triedBroken, reportedIn: +t.toFixed(1), state: p.state };
});
await run('cellphone-1995', () => {
  const g = __game, D = __dbg; D.start(false); D.hour(14); g.setEra(1995); ff(1);
  const P = g.player.pos, from = { x: P.x, z: P.z };
  const p = civNear(P.x + 6, P.z); p.cell = true; g.police.incident = null; const p0 = { x: p.x, z: p.z };
  mkWitness(p, from); let sawCell = false, usedBooth = false, t = 0;
  for (; t < 25 && !g.police.incident; t += 0.2) { ff(0.2); if (p.state === 'calling' && p.human.cell?.visible) sawCell = true; if (p.phone) usedBooth = true; }
  const dist = Math.hypot(p.x - from.x, p.z - from.z);
  const rate75 = g.cellRate(P.x, P.z); g.setEra(1975); const rate75b = g.cellRate(P.x, P.z);
  return { pass: !!g.police.incident && sawCell && !usedBooth && dist >= 20 && rate75 > 0 && rate75b === 0, reportedIn: +t.toFixed(1), distFromScene: Math.round(dist), sawCell, cellRate95: rate75, cellRate75: rate75b };
});
await run('era-signage', () => {
  const g = __game, D = __dbg; D.start(false); D.hour(21); ff(0.5);
  const M = g.look.materials, st = () => M.cache.get('store'), bb = () => M.cache.get('billboard');
  const maps = {}; for (const era of [1975, 1985, 1995]) { g.setEra(era); ff(0.1); maps[era] = [st()?.map?.uuid, bb()?.map?.uuid, M.neonK]; }
  const u = (i) => new Set([1975, 1985, 1995].map(e => maps[e][i])).size;
  return { pass: u(0) === 3 && u(1) === 3 && maps[1975][2] > maps[1995][2], storeAtlases: u(0), billboardAtlases: u(1), neonK: [maps[1975][2], maps[1995][2]] };
});
console.log('--- errors ---\n' + errs.join('\n'));
await browser.close(); process.exit(fails || errs.length ? 1 : 0);
