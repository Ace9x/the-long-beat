// Hitscan shooting, melee, tackles, NPC attacks; classifies acts as police action vs crime.
import * as THREE from 'three';
import * as L from '../world/layout.js';
import { clamp, rand } from '../core/util.js';

const _v = new THREE.Vector3(), _o = new THREE.Vector3(), _d = new THREE.Vector3();

function raySphere(o, d, cx, cy, cz, r) {
  const ox = o.x - cx, oy = o.y - cy, oz = o.z - cz;
  const b = ox * d.x + oy * d.y + oz * d.z, c = ox * ox + oy * oy + oz * oz - r * r;
  const h = b * b - c; if (h < 0) return -1;
  const t = -b - Math.sqrt(h); return t > 0 ? t : -1;
}
function rayCar(o, d, car) {
  // OBB slab test in car local space (axes: (cos h,-sin h) and forward (sin h,cos h))
  const px = (o.x - car.x), pz = (o.z - car.z);
  const cx = Math.cos(car.h), sx = Math.sin(car.h);
  // local axes: right = (cos h, -sin h), fwd = (sin h, cos h)
  const qx = px * cx - pz * sx, qz = px * sx + pz * cx;
  const dx = d.x * cx - d.z * sx, dz = d.x * sx + d.z * cx;
  let tmin = 0, tmax = 1e9;
  for (const [q, dd, h] of [[qx, dx, car.halfW], [qz, dz, car.halfL], [o.y - 0.85, d.y, 0.6]]) {
    if (Math.abs(dd) < 1e-6) { if (Math.abs(q) > h) return -1; continue; }
    let t1 = (-h - q) / dd, t2 = (h - q) / dd; if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2); if (tmin > tmax) return -1;
  }
  return tmin;
}
function rayWorld(o, d, maxT) {
  for (let t = 0.5; t < maxT; t += 0.6) {
    const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
    if (y < 0) return t;
    if (L.isSolid(x, z)) return t;
  }
  return -1;
}

export class Combat {
  constructor(game) { this.g = game; }
  // Raycast from camera through crosshair, ignoring the first `skip` meters (camera→player)
  pick(origin, dir, skip, maxT = 120, ignoreCar = null) {
    const g = this.g;
    let best = { t: maxT, type: 'none' };
    const wt = rayWorld(origin, dir, maxT); if (wt > 0 && wt < best.t) best = { t: wt, type: 'world' };
    for (const p of g.nearPeds(origin.x + dir.x * 40, origin.z + dir.z * 40, 80)) {
      if (p.dead && p.state === 'dead') {
        const t = raySphere(origin, dir, p.x, 0.25, p.z, 0.4); if (t > skip && t < best.t) best = { t, type: 'ped', ped: p, head: false };
        continue;
      }
      const yb = p.state === 'cower' || p.state === 'kneel' || p.anim === 'kneel' ? 0.6 : 1.1;
      const th = raySphere(origin, dir, p.x, yb + 0.58, p.z, 0.15);
      if (th > skip && th < best.t) best = { t: th, type: 'ped', ped: p, head: true };
      for (const [yy, r] of [[yb + 0.2, 0.3], [yb - 0.2, 0.28], [yb - 0.65, 0.25]]) {
        const t = raySphere(origin, dir, p.x, yy, p.z, r);
        if (t > skip && t < best.t) best = { t, type: 'ped', ped: p, head: false };
      }
    }
    for (const c of g.nearCars(origin.x + dir.x * 40, origin.z + dir.z * 40, 80)) {
      if (c === ignoreCar) continue;
      const t = rayCar(origin, dir, c); if (t > skip && t < best.t) best = { t, type: 'car', car: c };
    }
    best.point = origin.clone().addScaledVector(dir, best.t);
    return best;
  }
  playerShoot() {
    const g = this.g, P = g.player, cam = g.camera;
    cam.getWorldPosition(_o); cam.getWorldDirection(_d);
    // spread grows with movement
    const spread = 0.004 + Math.min(0.03, P.speed * 0.004) + (P.recoil || 0) * 0.02;
    _d.x += rand(-spread, spread); _d.y += rand(-spread, spread); _d.z += rand(-spread, spread); _d.normalize();
    const skip = _o.distanceTo(P.headPos()) + 0.3;
    const hit = this.pick(_o, _d, skip, 140, P.car);
    const muzzle = P.muzzlePos();
    g.fx.muzzle(muzzle); g.fx.tracer(muzzle, hit.point);
    g.audio.gunshot(P.pos.x, P.pos.z, 1);
    g.camShake(0.25);
    let victim = hit.type === 'ped' ? hit.ped : null;
    let crime = null, sev = 1;
    if (hit.type === 'ped') {
      const p = hit.ped;
      const wasDead = p.dead;
      p.hurt(hit.head ? 100 : rand(38, 55), 'player', true);
      g.fx.impact(hit.point, 'flesh');
      if (!wasDead) this.classifyShot(p);
    } else if (hit.type === 'car') {
      hit.car.health -= 4; if (hit.car.health <= 0) hit.car.dead = true; g.fx.impact(hit.point, 'metal');
      if (hit.car.driver === 'cop' && !P.isAllowedTarget(hit.car)) { crime = 'shots at police'; sev = 2; g.police.firedAtCopsT = g.time; }
    } else if (hit.type === 'world') g.fx.impact(hit.point, 'wall');
    // the sound of the shot is a stimulus for everyone (hearing radius 90 m in the dense prototype)
    const justified = P.recentThreat() || (victim && victim.role === 'perp' && !victim.flags.cuffed);
    g.stimulus({ type: 'gunshot', x: P.pos.x, z: P.pos.z, radius: 90, actor: 'player', crime: justified || victim ? null : crime, severity: sev });
    if (!justified && !victim && !crime && !g.mission?.allowsFire) g.crimeEvent('shots fired', P.pos.x, P.pos.z, 0.8, { noisy: true });
    if (crime) g.crimeEvent(crime, P.pos.x, P.pos.z, sev);
  }
  classifyShot(p) {
    const g = this.g, P = g.player;
    if (p.role === 'perp') {
      const armedThreat = p.state === 'fight' && (p.armed === 'gun' || p.armed === 'knife');
      const identified = g.time - P.lastBadgeT < 30;
      if (p.dead) {
        if (armedThreat) { g.rep.change({ badge: identified ? 0 : -2, street: -1 }, identified ? 'Justified shooting' : "Shot without identifying (NYMP!)"); }
        else { g.rep.change({ badge: -10, street: -8, iad: 20, rogue: 15 }, 'Unjustified shooting — misconduct'); g.crimeEvent('police misconduct', p.x, p.z, 1.2, { victim: p, misconduct: true }); }
      } else if (!armedThreat && (p.state === 'surrender' || p.flags.cuffed)) {
        g.rep.change({ street: -6, iad: 12, rogue: 6 }, 'Shot a surrendering suspect');
        g.crimeEvent('police misconduct', p.x, p.z, 1.2, { victim: p, misconduct: true });
      }
      p.flags.spooked = true;
      return;
    }
    if (p.role === 'cop') {
      g.police.firedAtCopsT = g.time;
      g.crimeEvent(p.dead ? 'cop killed' : 'shots at police', p.x, p.z, 2, { victim: p });
      g.rep.change({ badge: -25, rogue: p.dead ? 60 : 25 }, p.dead ? 'Killed a police officer' : 'Shot a police officer');
      return;
    }
    if (p.role === 'informant' || p.role === 'civ' || p.role === 'witness') {
      g.crimeEvent(p.dead ? 'murder' : 'assault with a weapon', p.x, p.z, p.dead ? 2 : 1.5, { victim: p });
      g.rep.change({ badge: p.dead ? -15 : -6, street: -10, rogue: p.dead ? 30 : 10 }, p.dead ? 'Killed a civilian' : 'Shot a civilian');
    }
  }
  playerMelee(tackle = false) {
    const g = this.g, P = g.player;
    const fx = Math.sin(P.yaw), fz = Math.cos(P.yaw);
    let best = null, bd = tackle ? 2.6 : 1.6;
    for (const p of g.nearPeds(P.pos.x, P.pos.z, 3)) {
      if (p.dead || p.state === 'down') continue;
      const dx = p.x - P.pos.x, dz = p.z - P.pos.z, d = Math.hypot(dx, dz);
      if (d > bd || (dx * fx + dz * fz) / (d || 1) < 0.5) continue;
      best = p; bd = d;
    }
    if (!best) return false;
    const p = best;
    g.audio.punch(p.x, p.z);
    const wasSurrender = p.state === 'surrender' || p.flags.cuffed || p.state === 'kneel';
    if (tackle) { p.hurt(30, 'player', false); p.setState('down', p.role === 'perp' ? 3.5 : 5); p.health = Math.max(p.health, 1); }
    else p.hurt(rand(18, 28), 'player', false);
    p.h = Math.atan2(P.pos.x - p.x, P.pos.z - p.z);
    if (p.role === 'perp') {
      p.flags.spooked = true;
      if (wasSurrender) { g.rep.change({ street: -5, iad: 8, rogue: 3 }, 'Excessive force on a surrendered suspect'); g.crimeEvent('police misconduct', p.x, p.z, 1, { victim: p, misconduct: true }); }
      else if (tackle) g.rep.change({ badge: 1 }, null);
    } else if (p.role === 'cop') {
      g.crimeEvent('assault on officer', p.x, p.z, 1.5, { victim: p });
    } else {
      g.crimeEvent('assault', p.x, p.z, 1, { victim: p });
      g.rep.change({ street: -3, rogue: 2 }, null);
      if (p.state !== 'down' && p.p.bravery > 0.75 && Math.random() < 0.5) { p.setState('fight', 8); }
      else if (p.state !== 'down') { p.fleeFrom = { x: P.pos.x, z: P.pos.z }; p.setState('flee', 8); }
    }
    return true;
  }
  npcShoot(shooter, P, acc) {
    const g = this.g;
    const hx = shooter.x + Math.sin(shooter.h) * 0.5, hz = shooter.z + Math.cos(shooter.h) * 0.5;
    const from = new THREE.Vector3(hx, 1.45, hz);
    const d = Math.hypot(P.pos.x - shooter.x, P.pos.z - shooter.z);
    const chance = clamp(acc - d / 70 - P.speed * 0.025 - (P.car ? 0.1 : 0) - (P.inCover ? 0.3 : 0), 0.05, 0.85);
    const hit = Math.random() < chance;
    const to = new THREE.Vector3(P.pos.x + (hit ? 0 : rand(-1.5, 1.5)), P.car ? 1.0 : 1.2 + (hit ? 0 : rand(-0.5, 0.8)), P.pos.z + (hit ? 0 : rand(-1.5, 1.5)));
    g.fx.muzzle(from); g.fx.tracer(from, to); g.audio.gunshot(shooter.x, shooter.z, 0.9);
    g.stimulus({ type: 'gunshot', x: shooter.x, z: shooter.z, radius: 80, actor: shooter });
    if (hit) {
      if (P.car) { P.car.health -= 3; P.damage(rand(3, 6), shooter); } else P.damage(rand(7, 13), shooter);
      g.fx.impact(to, P.car ? 'metal' : 'flesh');
    } else g.fx.impact(to, 'wall');
    if (shooter.role === 'perp') P.lastThreatT = g.time;
  }
  npcMelee(attacker, P, dmg) {
    const g = this.g, d = Math.hypot(P.pos.x - attacker.x, P.pos.z - attacker.z);
    if (d > 1.8 || P.car) return;
    g.audio.punch(P.pos.x, P.pos.z); P.damage(dmg, attacker); g.camShake(0.3);
    if (attacker.role === 'perp' || attacker.role === 'civ') P.lastThreatT = g.time;
  }
}
