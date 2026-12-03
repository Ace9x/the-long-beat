// Test/debug hooks (used by tools/screenshots.mjs in headless Chromium where real-time fps is tiny).
import * as L from '../world/layout.js';
export function installDebug(g) {
  const D = {
    L,
    start(story = false) { g.headless = true; g.menus.start(story); },
    step(n = 1, dt = 1 / 30) { for (let i = 0; i < n; i++) { g.step(dt); g.input.endFrame(); } g.render(dt); return D.state(); },
    hour(h) { g.sky.hour = h; g.sky.update(0, 0, g.player.pos, g.era); },
    weather(w) { g.settings.weather = w; g.env.weatherT = 0; g.env.snapNext = true; g.env.update(0); },
    season(x) { g.settings.season = x; g.env.snapNext = true; g.env.update(0); },
    tp(i, j, dx = 0, dz = 0) { g.teleport(L.aveX(i) + dx, L.stZ(j) + dz); },
    cam(yaw, pitch) { g.player.camYaw = yaw; if (pitch != null) g.player.camPitch = pitch; },
    key(code, on = true) { if (on) { g.input.keys.add(code); g.input.pressed.add(code); } else g.input.keys.delete(code); },
    press(code) { g.input.pressed.add(code); },
    enterNearest() { let best = null, bd = 1e9; for (const c of g.vehicles) { const d = Math.hypot(c.x - g.player.pos.x, c.z - g.player.pos.z); if (d < bd && c.driver !== 'perp') { bd = d; best = c; } } if (best) { g.player.pos.set(best.x + 2, 0, best.z); g.enterCar(best); } return best?.type; },
    heat(n, why = 'test') { g.police.desc = g.player.description(); g.police.escalate(n, why, true); },
    skipCut() { g.cutscene.skipAll(); },
    state() { const P = g.player; return { t: +g.time.toFixed(2), hour: +g.sky.hour.toFixed(2), x: +P.pos.x.toFixed(1), z: +P.pos.z.toFixed(1), car: P.car?.type || null, heat: g.police.level, units: g.police.units.length, cops: g.police.allCops.length, peds: g.peds.length, cars: g.vehicles.length, crimes: g.crimes.active.length, mission: g.mission.step, calls: g.renderer.info.render.calls, tris: g.renderer.info.render.triangles }; },
  };
  g.dbg = D; window.__dbg = D;
}
