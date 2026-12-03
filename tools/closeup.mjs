// Close-up shots of characters and cars in the live game (HUD hidden).
// usage: node tools/closeup.mjs <outDir> [quality=high] [hour=14] [baseUrl]
import { chromium } from 'playwright';
import fs from 'fs';
const [out = '/tmp/closeups', q = 'high', hour = '14', base = 'http://localhost:5199/'] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
await p.goto(base + '?quality=' + q); await p.waitForFunction(() => window.__dbg && window.__game, null, { timeout: 180000 });
await p.evaluate(h => { __game.manual = true; __dbg.start(false); __dbg.hour(+h); __dbg.step(90); for (const el of document.querySelectorAll('#hud, .hud, #minimap, #ui, .toast')) el.style.visibility = 'hidden'; }, hour);
async function shot(name, fn) {
  const ok = await p.evaluate(fn); if (!ok) { console.log('skip', name); return; }
  await p.screenshot({ path: `${out}/${name}.png` }); console.log(name, ok);
}
const look = (target, dist, h, side) => `(() => { const g = __game, T = ${target}; if (!T) return null; const o = T.o; const yaw = (o.rotation?.y ?? 0) + ${side}; g.render(0.016);
  const cam = g.camera; const x = o.position.x + Math.sin(yaw) * ${dist}, z = o.position.z + Math.cos(yaw) * ${dist}; cam.position.set(x, o.position.y + ${h}, z); cam.lookAt(o.position.x, o.position.y + ${h} * 0.85, o.position.z); cam.updateMatrixWorld();
  g.look.render(0.016); return T.label; })()`;
const P = `{ o: __game.player.human.root, label: 'player' }`;
const ped = (i, role) => `(() => { const g = __game, me = g.player.pos; const L = [...g.peds].filter(p => p.human && p.human.model && (!'${role}' || (p.role || p.kind || '') === '${role}')).sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z)); const p = L[${i}]; return p ? { o: p.human.root, label: (p.role || p.kind || '?') + ' ' + p.human.model } : null; })()`;
const car = (i) => `(() => { const g = __game, me = g.player.pos; const L = [...g.vehicles].sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z)); const c = L[${i}]; return c ? { o: c.mesh, label: c.type } : null; })()`;
await shot('player_face', look(P, 0.7, 1.62, 0.2));
await shot('player_front', look(P, 1.6, 1.55, 0));
await shot('player_full', look(P, 3.2, 1.1, 0.5));
for (let i = 0; i < 4; i++) await shot('ped' + i, look(ped(i, ''), 1.3, 1.5, 0.3));
for (let i = 0; i < 3; i++) await shot('car' + i, look(car(i), 6.5, 1.8, 0.7));
// Danny with a cop car: summon a sector car, then park it beside him
await p.evaluate(() => { __dbg.heat(1, 'closeup'); __dbg.step(150); });
await shot('danny_copcar', `(() => { const g = __game, P = g.player; const c = [...g.vehicles].filter(v => v.type === 'police').sort((a, b) => Math.hypot(a.x - P.pos.x, a.z - P.pos.z) - Math.hypot(b.x - P.pos.x, b.z - P.pos.z))[0]; if (!c) return null;
  g.police.clear?.(null); c.x = P.pos.x + Math.sin(P.yaw + 1.2) * 3.2; c.z = P.pos.z + Math.cos(P.yaw + 1.2) * 3.2; c.h = P.yaw + Math.PI / 2; c.speed = 0; c.syncMesh?.(0);
  c.mesh.position.set(c.x, c.mesh.position.y, c.z); c.mesh.rotation.y = c.h; g.render(0.016);
  const cam = g.camera, o = P.human.root.position, yaw = P.yaw + 0.55; cam.position.set(o.x + Math.sin(yaw) * 5.2, o.y + 1.7, o.z + Math.cos(yaw) * 5.2); cam.lookAt((o.x + c.x) / 2, o.y + 1.0, (o.z + c.z) / 2); cam.updateMatrixWorld(); g.look.render(0.016); return 'police'; })()`);
console.log('errors', errs.length, errs.slice(0, 5));
await b.close();
