// Headless gameplay-system checks (no rendering in the loop): node tools/systest.mjs [baseUrl] [only]
import { chromium } from 'playwright';
const base = process.argv[2] || 'http://localhost:4185/';
const only = process.argv[3] || '';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errs = [];
async function open() {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('pageerror', e => errs.push('pageerror: ' + e.message + '\n' + e.stack));
  await page.goto((u => u + (u.includes('?') ? '&' : '?') + 'map=grid')(base));
  await page.waitForFunction(() => window.__dbg, null, { timeout: 180000 });
  await page.evaluate(() => { __game.manual = true; __game.render = () => {}; window.ff = (secs) => { for (let i = 0; i < secs * 30; i++) { __game.step(1 / 30); __game.input.endFrame(); } }; });
  return page;
}
const tests = {
  async witness(p) {
    return p.evaluate(() => {
      const g = __game, D = __dbg; D.start(false); D.hour(14); ff(3);
      const P = g.player.pos;
      const v = g.peds.filter(q => q.role === 'civ').sort((a, b) => Math.hypot(a.x - P.x, a.z - P.z) - Math.hypot(b.x - P.x, b.z - P.z))[0];
      P.x = v.x + 0.8; P.z = v.z;
      for (const c of g.police.allCops) { c.x += 400; } // keep cops out of it: witnesses must phone it in
      v.hurt(30, 'player', false); g.crimeEvent('assault', P.x, P.z, 1, { victim: v });
      const tl = [];
      for (let s = 0; s < 40; s++) { ff(1); const w = g.peds.filter(q => q.state === 'witness').length, c = g.peds.filter(q => q.state === 'calling').length; tl.push(`${s + 1}s w${w} c${c} heat${g.police.level}`); }
      return { timeline: tl.filter((_, i) => i % 3 === 0), log: g.log.slice(-6) };
    });
  },
  async perp(p) {
    return p.evaluate(() => {
      const g = __game, D = __dbg; D.start(false); D.hour(14); ff(2);
      const out = [];
      for (let k = 0; k < 4; k++) {
        const cr = g.crimes.spawn(['mugging', 'deal', 'snatch', 'fight'][k]); if (!cr) { out.push('no spawn'); continue; }
        const perp = g.peds.filter(q => q.role === 'perp' && !q.flags.mission).pop();
        g.player.pos.x = perp.x + 3; g.player.pos.z = perp.z; ff(0.5);
        g.badgeFlash(); ff(2);
        out.push(`${cr.type || k}: morale ${perp.morale?.toFixed(2)} tough ${perp.p.toughness.toFixed(2)} armed ${perp.armed} -> ${perp.state}`);
        if (perp.state === 'surrender') { g.arrest(perp); if (g.choiceActive) { g.choiceActive.opts[0].act(); g.choiceActive = null; } ff(1); out.push('  arrested: cuffed=' + !!perp.flags.cuffed); }
        g.crimes.active.length = 0;
      }
      return { out, log: g.log.slice(-5), rep: [g.rep.badge, g.rep.street, g.rep.pad] };
    });
  },
  async mission(p) {
    return p.evaluate(() => {
      const g = __game, D = __dbg, m = g.mission.cur, s = []; D.start(true); ff(1); D.skipCut(); ff(1); s.push(m.step);
      g.teleport(m.buyPos.x, m.buyPos.z + 18); ff(2); s.push(m.step);
      D.skipCut(); ff(1); s.push(m.step);
      __dbg.enterNearest(); ff(4); s.push(`chase car speed ${m.car.speed.toFixed(1)} dist ${Math.hypot(m.car.x - g.player.pos.x, m.car.z - g.player.pos.z).toFixed(0)} player car ${g.player.car?.type}`);
      m.car.health = 0; ff(2); s.push(m.step + ' smoke ' + m.smoke.state);
      const sm = m.smoke; sm.setState('surrender'); g.player.pos.x = sm.x + 1; g.player.pos.z = sm.z; g.arrest(sm); s.push('choice ' + !!g.choiceActive);
      g.input.pressed.add('KeyE'); ff(0.1); s.push(m.step + ' missions ' + g.stats.missions);
      return { s, log: g.log.slice(-4), rep: [g.rep.badge, g.rep.street, g.rep.pad] };
    });
  },
  async heat(p) {
    return p.evaluate(() => {
      const g = __game, D = __dbg, s = []; D.start(false); D.hour(23); ff(2);
      D.heat(2, 'assault'); ff(1); s.push(`lvl ${g.police.level} seen ${g.police.seen} units ${g.police.units.length}`);
      ff(8); s.push(`8s lvl ${g.police.level} units ${g.police.units.map(u => u.state).join(',')} seen ${g.police.seen}`);
      g.teleport(g.player.pos.x + 300, g.player.pos.z - 300); ff(3);
      s.push(`after escape lvl ${g.police.level} cold ${!!g.police.cold}`);
      ff(20); s.push(`20s units ${g.police.units.map(u => u.state).join(',')}`);
      return { s, log: g.log.slice(-4) };
    });
  },
  async traffic(p) {
    return p.evaluate(() => {
      const g = __game, D = __dbg, s = []; D.start(false); D.hour(12); ff(2);
      const t0 = performance.now();
      for (let k = 0; k < 6; k++) { ff(10); const lane = g.traffic.cars.filter(c => c.mode === 'lane'); s.push(`${(k + 1) * 10}s cars ${g.traffic.cars.length} lane ${lane.length} stopped ${lane.filter(c => c.ai.speed < 0.3).length} physics ${g.traffic.cars.filter(c => c.mode === 'physics').length} peds ${g.peds.length} crossing ${g.peds.filter(q => q.nav?.cross).length}`); }
      s.push(`ms/step ${((performance.now() - t0) / 1800).toFixed(2)}`);
      return s;
    });
  },
};
for (const [k, f] of Object.entries(tests)) {
  if (only && !only.split(',').includes(k)) continue;
  const p = await open();
  try { console.log(`== ${k}`, JSON.stringify(await f(p), null, 1)); } catch (e) { console.log(`== ${k} FAILED`, e.message); }
  await p.close();
}
console.log('--- errors ---\n' + [...new Set(errs)].slice(0, 20).join('\n'));
await browser.close();
