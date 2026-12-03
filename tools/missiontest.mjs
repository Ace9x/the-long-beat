// Story mission 2 "NUMBERS BANK" (1975): both branches via real key presses. node tools/missiontest.mjs [url]
import { chromium } from 'playwright';
const base = process.argv[2] || 'http://localhost:4185/';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errs = []; let fails = 0;
async function run(name, fn) {
  if (process.env.ONLY && !name.includes(process.env.ONLY)) return;
  const page = await browser.newPage({ viewport: { width: 400, height: 240 } });
  page.on('pageerror', e => errs.push(name + ': ' + e.message + ' ' + e.stack));
  await page.goto((u => u + (u.includes('?') ? '&' : '?') + 'map=grid')(base)); await page.waitForFunction(() => window.__dbg, null, { timeout: 180000 });
  await page.evaluate(() => { __game.manual = true; __game.render = () => {}; window.ff = (s, each) => { for (let k = 0; k < s * 30; k++) { each?.(); __game.step(1 / 30); __game.input.endFrame(); } };
    window.press = (k) => { __game.input.pressed.add(k); ff(0.05); };
    window.approach = () => { const g = __game; g.mission.start('numbers'); const m = g.mission.cur; __dbg.skipCut(); ff(0.5); const s = m.spot; g.teleport(s.x - 1, s.z - 9); ff(0.5);
      const P = g.player; P.pos.x = m.sonny.x - 1.2; P.pos.z = m.sonny.z - 0.4; ff(0.5); return m; }; });
  const r = await page.evaluate(fn);
  const ok = r.pass; if (!ok) fails++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`, JSON.stringify(r)); await page.close();
}
await run('numbers-raid', () => {
  const g = __game, D = __dbg; D.start(false); D.hour(16); ff(1);
  const r0 = { ...g.rep }; const m = approach();
  const door = m.step, era = g.era, prompt = g.player.interact?.text;
  // hold E on Sonny → choice → E (raid)
  press('KeyE'); ff(0.1);
  const choice = !!g.choiceActive; press('KeyE'); ff(0.5);
  const raidStep = m.step, bagState = m.bagman.state;
  // run Tiny down: after a short chase he's tackled (forced to the ground) and cuffed
  ff(3); const ran = Math.hypot(m.bagman.x - m.spot.x, m.bagman.z - m.spot.z);
  m.bagman.setState('down', 3); g.player.pos.x = m.bagman.x + 1; g.player.pos.z = m.bagman.z; g.arrest(m.bagman); ff(0.2);
  const choice2 = !!g.choiceActive; press('KeyE'); ff(0.5);
  return { pass: era === 1975 && door === 'door' && prompt === 'Talk to Sonny' && choice && raidStep === 'raid' && bagState === 'flee' && ran > 5 && choice2 && m.outcome === 'raid' && g.rep.badge > r0.badge && g.stats.missions === 1,
    era, door, prompt, choice, raidStep, bagState, ran: Math.round(ran), choice2, outcome: m.outcome, badge: [r0.badge, g.rep.badge], sonny: m.sonny.state, log: g.log.slice(-2) };
});
await run('numbers-warn', () => {
  const g = __game, D = __dbg; D.start(false); D.hour(16); ff(1);
  const r0 = { ...g.rep }, $0 = g.money; const m = approach();
  press('KeyE'); ff(0.1);
  press('KeyG'); const st = m.step; ff(8);
  return { pass: st === 'warned' && m.outcome === 'warn' && g.money - $0 === 500 && g.rep.pad > r0.pad && g.stats.missions === 1, st, outcome: m.outcome, money: g.money - $0, pad: [r0.pad, g.rep.pad] };
});
await run('numbers-forced-raid-on-violence', () => {
  const g = __game, D = __dbg; D.start(false); D.hour(16); ff(1);
  const m = approach(); m.runners[0].setState('down', 4); ff(0.3);
  return { pass: m.step === 'raid' && m.choiceMade === 'raid', step: m.step };
});
await run('buybust-still-default', () => {
  const g = __game, D = __dbg; D.start(true); D.skipCut(); ff(1);
  return { pass: g.mission.curId === 'buybust' && g.mission.step === 'drive' && g.era === 1985, id: g.mission.curId, step: g.mission.step, era: g.era };
});
console.log('errors:', errs.join('\n') || 'none');
await browser.close(); process.exit(fails || errs.length ? 1 : 0);
