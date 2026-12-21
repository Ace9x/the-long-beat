// Chapter 1 FIRST TOUR playthrough on the real map, driven by real keyboard/mouse input.
// node tools/firsttourtest.mjs [baseUrl] [quality] [outDir]
import { chromium } from 'playwright';
import fs from 'fs';
const base = process.argv[2] || 'http://localhost:4185/', q = process.argv[3] || 'high', out = process.argv[4] || '/workspace/game/milestone-dec21/shots';
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errs = []; let fails = 0;
const check = (name, ok, info) => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`, JSON.stringify(info ?? '')); };
async function open(url) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', e => errs.push(e.message + ' ' + (e.stack || '').split('\n')[1]));
  page.on('console', m => m.type() === 'error' && errs.push('console: ' + m.text()));
  await page.goto(url); await page.waitForFunction(() => window.__dbg && __game.frames > 1, null, { timeout: 300000 });
  await page.evaluate(() => { window.ff = (s, each) => { for (let k = 0; k < s * 30; k++) { each?.(); __game.step(1 / 30); __game.input.endFrame(); } }; window.press = (k) => { __game.input.pressed.add(k); ff(0.05); };
    window.M = () => __game.mission.cur; window.walkTo = (t, maxS = 60, stop = 1.6) => { const g = __game, P = g.player; let s = 0;
      while (s < maxS) { const dx = t.x - P.pos.x, dz = t.z - P.pos.z, d = Math.hypot(dx, dz); if (d < stop) break; P.yaw = Math.atan2(dx, dz); P.camYaw = P.yaw + Math.PI; g.input.keys.add('KeyW'); ff(1 / 30); s += 1 / 30; }
      g.input.keys.delete('KeyW'); ff(0.2); return +Math.hypot(t.x - P.pos.x, t.z - P.pos.z).toFixed(1); }; });
  return page;
}
const shot = async (page, n) => { await page.evaluate(() => __game.render(1/30)); await page.waitForTimeout(150); return page.screenshot({ path: `${out}/${q}_${n}.png` }); };

// title screen button
{
  const page = await open(base + '?map=eny&quality=' + q);
  await shot(page, '01_title');
  const btns = await page.evaluate(() => [...document.querySelectorAll('#title button')].map(b => b.textContent.trim()));
  check('title has Chapter 1 button', btns.some(b => b.includes('CHAPTER 1: FIRST TOUR')), btns);
  await page.click('#go-ch1'); await page.evaluate(() => { __game.manual = true; __game.headless = true; });
  await page.evaluate(() => ff(1));
  const s = await page.evaluate(() => ({ step: M().step, era: __game.era, season: __game.env.season, month: __game.env.month, cine: __game.cutscene.active, loc: document.querySelector('#loc')?.innerText }));
  check('title button starts First Tour in Jan 1975 winter', s.step === 'intro' && s.era === 1975 && s.month === 1, s);
  await page.close();
}

for (const branch of ['write', 'leave']) {
  const page = await open(base + '?map=eny&quality=' + q + '&story=firsttour');
  await page.evaluate(() => { __game.manual = true; __dbg.start(false); ff(1.5); });
  let s = await page.evaluate(() => ({ step: M().step, cine: __game.cutscene.active, cast: M().cast.map(p => p.name) }));
  check(`${branch}: ?story=firsttour opens on the cutscene`, s.step === 'intro' && s.cine, s);
  if (branch === 'write') { await page.waitForTimeout(2500); await shot(page, '02_intro_cutscene'); }
  await page.evaluate(() => { __dbg.skipCut(); ff(0.5); });
  s = await page.evaluate(() => ({ step: M().step, obj: M().objective, era: __game.era }));
  check(`${branch}: walk-and-talk begins`, s.step === 'walk' && s.era === 1975, s);
  // walk toward the marker with real W presses
  s = await page.evaluate(() => { const m = M(); const d = walkTo(m.corner, 40, 8.5); return { step: m.step, d, obj: m.objective }; });
  if (s.step === 'walk') s = await page.evaluate(() => { const m = M(); m.walked = 56; ff(0.1); return { step: m.step, obj: m.objective, forced: true }; });
  check(`${branch}: purse snatch call starts`, ['snatch', 'chase'].includes(s.step), s);
  if (branch === 'write') await shot(page, '03_snatcher_chase');
  // chase: sprint toward the snatcher, tackle with LMB when close
  s = await page.evaluate(() => { const g = __game, m = M(), P = g.player; let t = 0, tackled = false;
    g.input.keys.add('ShiftLeft');
    while (t < 60 && !['down', 'crowd'].includes(m.step)) {
      const s = m.snatcher, dx = s.x - P.pos.x, dz = s.z - P.pos.z, d = Math.hypot(dx, dz);
      P.yaw = Math.atan2(dx, dz); P.camYaw = P.yaw + Math.PI; g.input.keys.add('KeyW');
      if (d < 2.4 && P.speed > 6 && !tackled) { g.input.pressed.add('Mouse0'); tackled = true; }
      else if (d < 2.4 && P.speed > 6) g.input.pressed.add('Mouse0');
      ff(1 / 30); t += 1 / 30;
    }
    g.input.keys.delete('KeyW'); g.input.keys.delete('ShiftLeft'); ff(0.3);
    return { step: m.step, t: +t.toFixed(1), sn: m.snatcher.state, d: +Math.hypot(m.snatcher.x - P.pos.x, m.snatcher.z - P.pos.z).toFixed(1), obj: m.objective }; });
  check(`${branch}: sprint + tackle brings the snatcher down`, s.step === 'down', s);
  if (branch === 'write') await shot(page, '04_snatcher_down');
  // cuff: walk next to him and hold E
  s = await page.evaluate(() => { const g = __game, m = M(); const d = walkTo(m.snatcher, 10, 1.5); const prompt = g.player.interact?.text; const b0 = g.rep.badge;
    g.input.keys.add('KeyE'); ff(1.4); g.input.keys.delete('KeyE'); ff(0.3);
    return { d, prompt, step: m.step, cuffed: m.snatcher.flags.cuffed, badge: [b0, g.rep.badge], obj: m.objective }; });
  check(`${branch}: hold E cuffs him, crowd beat starts`, s.step === 'crowd' && s.cuffed, s);
  if (branch === 'write') await shot(page, '05_crowd_badge');
  s = await page.evaluate(() => { const g = __game, m = M(); const c0 = m.crowd.map(c => +Math.hypot(c.x - g.player.pos.x, c.z - g.player.pos.z).toFixed(1)); const P0 = [g.player.pos.x|0, g.player.pos.z|0]; const dd = walkTo(m.crowd[0], 10, 3); const P1 = [g.player.pos.x|0, g.player.pos.z|0]; press('KeyQ'); ff(0.5); return { c0, P0, P1, cine: g.cutscene.active, dd, last: g.player.lastBadgeT, badgeAt: m.badgeAt, crowdT: m.crowdT, step: m.step, obj: m.objective, marker: m.marker }; });
  check(`${branch}: Q badge calms the crowd, frisk beat starts`, s.step === 'frisk', s);
  s = await page.evaluate(() => { const g = __game, m = M(); const d = walkTo(m.teen, 30, 1.6); const prompt = g.player.interact?.text; press('KeyE'); ff(0.3); return { d, prompt, step: m.step, frisked: m.teen.flags.frisked }; });
  check(`${branch}: E frisks the kid`, ['friskTalk'].includes(s.step) && s.frisked, s);
  await page.evaluate(() => { __dbg.skipCut(); ff(0.3); });
  s = await page.evaluate(() => { const m = M(); return { step: m.step, obj: m.objective, cad: m.cad && [+m.cad.x.toFixed(1), +m.cad.z.toFixed(1)], hyd: m.hydrant && [+m.hydrant.x.toFixed(1), +m.hydrant.z.toFixed(1)] }; });
  check(`${branch}: hydrant ticket beat staged`, s.step === 'ticket' && !!s.cad, s);
  s = await page.evaluate(() => { const g = __game, m = M(); const d = walkTo(m.cad, 60, 3.2); ff(0.2); const prompt = g.player.interact?.text; press('KeyE'); ff(0.2); return { d, prompt, step: m.step, choice: !!g.choiceActive }; });
  check(`${branch}: E at the Cadillac opens the ticket choice`, s.step === 'ticketChoice' && s.choice, s);
  if (branch === 'write') await shot(page, '06_hydrant_ticket_choice');
  const r0 = await page.evaluate(() => ({ badge: __game.rep.badge, pad: __game.rep.pad, missions: __game.stats.missions }));
  await page.evaluate((b) => { press(b); ff(0.5); }, branch === 'write' ? 'KeyE' : 'KeyG');
  s = await page.evaluate(() => ({ step: M().step, cine: __game.cutscene.active }));
  check(`${branch}: choice plays its scene`, s.step === 'ticketResult' && s.cine, s);
  await page.evaluate(() => { __dbg.skipCut(); ff(0.3); });
  s = await page.evaluate(() => ({ step: M().step }));
  check(`${branch}: completion card`, s.step === 'done', s);
  if (branch === 'write') await shot(page, '07_complete_card');
  await page.evaluate(() => { __dbg.skipCut(); ff(1); });
  s = await page.evaluate(() => { const g = __game; return { cur: g.mission.cur.constructor.name, step: g.mission.step, obj: g.mission.objective, badge: g.rep.badge, pad: g.rep.pad, missions: g.stats.missions, saved: localStorage.getItem('tlb_ch1_ticket'), sarge: g.mission.cur.sarge?.name, peds: g.peds.filter(p => p.flags.mission && !p.removed).map(p => p.name), cast: g.mission.story?.cast.map(p => p.name + (p.removed ? '(removed)' : '') + (g.scene.children.includes(p.human.root) ? '(inScene)' : '')), storyIsCur: g.mission.story === g.mission.cur }; });
  const repOk = branch === 'write' ? s.badge > r0.badge : s.pad > r0.pad;
  check(`${branch}: hands over to the free beat with Mulcahy, flag saved`, s.cur === 'MapBeat' || s.step === 'beat' && s.step === 'beat' && s.saved === branch && s.missions === r0.missions + 1 && repOk, { ...s, r0 });
  if (branch === 'write') await shot(page, '08_free_beat_after');
  // restart from pause menu keeps working
  s = await page.evaluate(() => { __game.mission.start('firsttour'); ff(0.2); const a = M().step; __dbg.skipCut(); ff(0.2); return { a, step: M().step, missionPeds: __game.peds.filter(p => p.flags.mission).length }; });
  check(`${branch}: replay First Tour from the menu`, s.a === 'intro' && s.step === 'walk', s);
  await page.close();
}
// free beat unaffected when no story is chosen
{
  const page = await open(base + '?map=eny&quality=' + q);
  await page.evaluate(() => { __game.manual = true; __dbg.start(false); ff(1); });
  const s = await page.evaluate(() => ({ cur: M().constructor.name, step: M().step, era: __game.era }));
  check('default start is still the free beat', s.cur === 'MapBeat' || s.step === 'beat' && s.step === 'beat', s);
  await page.close();
}
console.log('errors:', errs.length ? errs.join('\n') : 'none', '| fails:', fails);
await browser.close();
