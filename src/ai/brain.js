// Civilian + perp behaviour (reaction FSM per design doc §10.4/10.7) and shared perception helpers.
import * as L from '../world/layout.js';
import { steerTo, moveAway, walkRing } from './peds.js';
import { clamp, rand, pick, angleWrap, dampAngle } from '../core/util.js';

// light multiplier for sight range: day 1.0, lit night 0.6, blackout 0.15
export function lightFactor(g) { return g.blackout ? 0.15 : 1 - g.sky.night * 0.4; }
// can observer (x,z,heading) see point? returns 0 (no), 1 (main cone), 0.33 (peripheral)
export function sees(ox, oz, oh, tx, tz, range, fov = 110) {
  const dx = tx - ox, dz = tz - oz, d = Math.hypot(dx, dz);
  if (d > range) return 0;
  const ang = Math.abs(angleWrap(Math.atan2(dx, dz) - oh)) * 180 / Math.PI;
  let k = 0;
  if (ang < fov / 2) k = 1; else if (d < 8 && ang < 110) k = 0.33; else return 0;
  if (!L.hasLOS(ox, oz, tx, tz, 2)) return 0;
  return k;
}

const LINES = {
  bump: ['Hey! Watch it, pal!', "Whaddaya blind?", "I'm walkin' here!", 'Excuse YOU.', 'Ay, ay, ay!'],
  scared: ['Oh my God!', "Don't shoot!", 'Somebody call the cops!', 'Run!', 'Jesus Christ!'],
  witness: ["I'm callin' the cops!", 'Where’s a phone?!', 'Somebody call 911!'],
  calm: ['Crazy city...', 'Every day with this.', 'Unbelievable.'],
  frisk: ['What, again?', "I ain't done nothin'!", 'This is harassment, man.', 'Go ahead, I got nothin’.'],
  surrender: ["Okay! Okay! Don't shoot!", 'I give up, man!', 'Alright, alright!'],
  fight: ['You want some?!', "Come on then!", 'Big mistake, cop!'],
  flee: ['Five-O!', "I'm outta here!", "Can't catch me!"],
};
export const say = (p, k) => p.sayLine(pick(LINES[k]));

export function civThink(p, dt, g) {
  const P = g.player;
  p.stateT -= dt;
  if (p.flags.staggerT > 0) { p.flags.staggerT -= dt; p.anim = 'stagger'; p.speed = 0; p.vx = p.vz = 0; return; }
  switch (p.state) {
    case 'walk': walkRing(p, dt, g); p.anim = p.speed > 0.1 ? 'walk' : 'idle'; p.animSpeed = p.speed; break;
    case 'flee': {
      const f = p.fleeFrom || P.pos;
      moveAway(p, f.x, f.z, p.runSpeed || 5.2, dt); p.anim = 'run'; p.animSpeed = p.speed;
      if (p.stateT <= 0) { p.setState('shaken', rand(4, 8)); if (Math.random() < 0.3) say(p, 'calm'); }
      break;
    }
    case 'shaken': { // walk away slowly then return to routine
      p.anim = 'idle'; p.speed = 0; p.vx = p.vz = 0;
      if (p.stateT <= 0) rejoinRoutine(p);
      break;
    }
    case 'cower': p.anim = 'cower'; p.speed = 0; p.vx = p.vz = 0; if (p.stateT <= 0) { p.fleeFrom = { x: P.pos.x, z: P.pos.z }; p.setState('flee', rand(5, 9)); } break;
    case 'handsup': p.anim = 'handsup'; p.speed = 0; p.vx = p.vz = 0; faceTo(p, P.pos.x, P.pos.z, dt); if (p.stateT <= 0 && !P.aimingAt(p)) { p.fleeFrom = { x: P.pos.x, z: P.pos.z }; p.setState('flee', rand(6, 10)); } break;
    case 'angry': {
      p.anim = 'idle'; p.speed = 0; p.vx = p.vz = 0; faceTo(p, P.pos.x, P.pos.z, dt);
      if (p.stateT <= 0) rejoinRoutine(p);
      break;
    }
    case 'fight': perpFight(p, dt, g, false); if (p.stateT <= 0 && Math.hypot(p.x - P.pos.x, p.z - P.pos.z) > 6) rejoinRoutine(p); break;
    case 'witness': { // run to the nearest free payphone
      if (p.report?.cancelled) { if (p.phone) p.phone.busy = null; p.phone = null; p.copTarget = null; rejoinRoutine(p); break; }
      if (p.cell === undefined) p.cell = Math.random() < (g.cellRate ? g.cellRate(p.x, p.z) : 0);
      if (p.cell && !p.copTarget) { // carries a cell: get clear of the danger, then call it in where they stand
        const from = p.report?.pos || P.pos;
        if (Math.hypot(p.x - from.x, p.z - from.z) < 22) { moveAway(p, from.x, from.z, 4.6, dt); p.anim = 'run'; p.animSpeed = p.speed; break; }
        if (p.phone) { p.phone.busy = null; p.phone = null; }
        p.callDur = 5; p.human.showCell?.(true); p.setState('calling', 5); p.callT = 0; break;
      }
      if (!p.phone && !p.copTarget) {
        p.phone = g.nearestPhone(p.x, p.z, 110, p.triedPhones);
        if (p.phone) p.phone.busy = p;
        else { // no free phone in reach: flag down the nearest officer instead
          let best = null, bd = 120;
          for (const c of g.police.allCops) { if (c.dead || c.state === 'down' || c.state === 'chase' || c.state === 'shoot') continue; const dd = Math.hypot(c.x - p.x, c.z - p.z); if (dd < bd) { bd = dd; best = c; } }
          if (best) { p.copTarget = best; p.sayLine('OFFICER! OFFICER!', 2.5); }
          else { const from = p.report?.pos || P.pos; p.report = null; p.fleeFrom = from; p.setState('flee', 8); break; }
        }
      }
      const tg = p.phone || p.copTarget;
      if (p.copTarget && (p.copTarget.dead || p.copTarget.removed)) { p.copTarget = null; break; }
      const d = steerTo(p, tg.x, tg.z, 4.6, dt);
      p.anim = 'run'; p.animSpeed = p.speed;
      if (p.phone && d < 0.5) {
        if (g.phoneBroken?.(p.phone)) { // vandalised: try the next one
          (p.triedPhones ||= new Set()).add(p.phone); p.phone.busy = null; p.phone = null;
          p.sayLine(pick(["Damn thing's dead!", 'Out of order. Figures!', 'Somebody ripped the cord out!']), 2.5); break;
        }
        p.callDur = p.phone.callbox ? 3 : 6; p.setState('calling', p.callDur); p.callT = 0;
      }
      else if (p.copTarget && d < 2.2) {
        const c = p.copTarget; c.sayLine("Slow down — what'd you see?", 2.5); faceTo(c, p.x, p.z, 1);
        if (p.report) { p.report.conf = Math.min(1, p.report.conf + 0.15); g.police.witnessReport(p.report, p); }
        p.report = null; p.copTarget = null; p.setState('shaken', rand(3, 6));
      }
      break;
    }
    case 'calling': {
      p.anim = 'phone'; p.speed = 0; p.vx = p.vz = 0;
      if (p.phone) faceTo(p, p.phone.px, p.phone.pz, dt);
      p.callT += dt;
      if (p.callT > (p.callDur || 6)) {
        if (p.report) g.police.witnessReport(p.report, p);
        if (p.phone) p.phone.busy = null; p.phone = null; p.report = null; p.human.showCell?.(false);
        p.setState('shaken', rand(3, 6));
      }
      break;
    }
    case 'frisked': p.anim = 'handsup'; p.speed = 0; p.vx = p.vz = 0; if (p.stateT <= 0) rejoinRoutine(p); break;
    case 'down': p.anim = 'down'; p.speed = 0; p.vx = p.vz = 0; if (p.stateT <= 0 && !p.flags.cuffed) { p.health = 40; p.fleeFrom = P.pos; p.setState('flee', 10); } break;
    case 'dead': p.anim = 'dead'; p.speed = 0; p.vx = p.vz = 0; break;
    case 'scripted': break;
    case 'curious': p.anim = 'idle'; p.speed = 0; p.vx = p.vz = 0; if (p.lookAt) faceTo(p, p.lookAt.x, p.lookAt.z, dt); if (p.stateT <= 0) rejoinRoutine(p); break;
    default: rejoinRoutine(p);
  }
}

export function faceTo(p, x, z, dt) { p.h = dampAngle(p.h, Math.atan2(x - p.x, z - p.z), 8, dt); }

export function rejoinRoutine(p) {
  if (p.phone) { p.phone.busy = null; p.phone = null; }
  if (L.MAP) { p.nav = L.MAP.navNear(p.x, p.z); p.setState(p.role === 'cop' ? 'beat' : 'walk'); return; }
  const bx = clamp(Math.floor(p.x / L.PX), 0, L.NBX - 1), bz = clamp(Math.floor(p.z / L.PZ), 0, L.NBZ - 1);
  const r = L.blockRect(bx, bz);
  const x0 = r.x0 + 2, x1 = r.x1 - 2, z0 = r.z0 + 2, z1 = r.z1 - 2, W = x1 - x0, H = z1 - z0;
  // project onto ring perimeter param
  const cx = clamp(p.x, x0, x1), cz = clamp(p.z, z0, z1);
  const dN = Math.abs(cz - z0), dS = Math.abs(cz - z1), dW = Math.abs(cx - x0), dE = Math.abs(cx - x1);
  const m = Math.min(dN, dS, dW, dE);
  let t = m === dN ? cx - x0 : m === dE ? W + (cz - z0) : m === dS ? W + H + (x1 - cx) : 2 * W + H + (z1 - cz);
  p.nav = { bx, bz, R: null, t, dir: Math.random() < 0.5 ? 1 : -1, off: rand(-1, 1) };
  p.setState(p.role === 'cop' ? 'beat' : 'walk');
}

// React to a world stimulus. ev = {type, x, z, radius, actor, victim, crime, severity}
export function civReact(p, ev, g) {
  if (p.dead || p.state === 'down' || p.state === 'scripted' || p.flags.cuffed) return;
  if (p.role !== 'civ') return;
  const d = Math.hypot(p.x - ev.x, p.z - ev.z);
  const lf = lightFactor(g);
  const seen = ev.crime ? sees(p.x, p.z, p.h, ev.x, ev.z, 45 * lf) : 0;
  if (ev.type === 'gunshot' && d < ev.radius) {
    if (p.state === 'witness' || p.state === 'calling') return;
    if (d < 18 && p.p.bravery < 0.55) { p.setState('cower', rand(3, 7)); if (Math.random() < 0.5) g.audio.scream(p.x, p.z, p.female); }
    else { p.fleeFrom = { x: ev.x, z: ev.z }; p.setState('flee', rand(6, 14)); if (Math.random() < 0.3) { say(p, 'scared'); g.audio.scream(p.x, p.z, p.female); } }
  }
  if (ev.crime && (seen || d < 6)) {
    // witness decision: civic x copTrust (district Street blends into copTrust)
    const copTrust = clamp(0.5 + g.rep.street / 200, 0.1, 1);
    const wantsReport = p.p.civic * copTrust > 0.22 || ev.severity >= 1.5;
    const conf = clamp((1 - d / (45 * lf)) * lf * 1.2 + (seen === 1 ? 0.2 : 0), 0, 1);
    if (wantsReport && ev.actor === 'player' && !(p.state === 'witness' || p.state === 'calling')) {
      p.report = { crime: ev.crime, pos: { x: ev.x, z: ev.z }, conf, desc: g.player.description(), identified: conf > 0.75 && g.player.badgeVisible(), t: g.time };
      p.fleeFrom = { x: ev.x, z: ev.z };
      p.setState('witness'); p.phone = null; say(p, 'witness');
      if (Math.random() < 0.5) g.audio.scream(p.x, p.z, p.female);
    } else if (!(p.state === 'witness' || p.state === 'calling')) {
      if (d < 15 && p.p.bravery < 0.4) p.setState('cower', rand(3, 6)); else { p.fleeFrom = { x: ev.x, z: ev.z }; p.setState('flee', rand(6, 12)); }
      if (Math.random() < 0.3) say(p, 'scared');
    }
  }
  if (ev.type === 'aimAt' && ev.victim === p) {
    if (p.state !== 'handsup') { p.setState('handsup', 2.5); say(p, 'scared'); } else p.stateT = 2.5;
  }
  if (ev.type === 'menace' && d < 12 && p.state === 'walk') { // drawn gun nearby → SCARED pulse
    if (p.p.bravery < 0.5) { p.fleeFrom = { x: ev.x, z: ev.z }; p.setState('flee', rand(4, 8)); }
  }
  if (ev.type === 'commotion' && d < 25 && p.state === 'walk' && p.p.curiosity > 0.6) { p.lookAt = { x: ev.x, z: ev.z }; p.setState('curious', rand(2, 5)); }
}

// ---- perps: morale-based flee / fight / surrender (§10.7) ---------------------------------------
export function perpEvaluate(p, g) {
  const P = g.player, d = Math.hypot(p.x - P.pos.x, p.z - P.pos.z);
  let m = p.p.toughness;
  if (g.time - P.lastBadgeT < 6 && d < 25) m -= 0.15;
  if (P.weaponOut && d < 25) m -= P.aimingAt(p) ? 0.3 : 0.15;
  if (d < 4) m -= 0.1 * Math.min(5, p.corneredT || 0);
  if (p.health < 60) m -= 0.3;
  if (p.flags.allyDown) m -= 0.2;
  if (p.armed === 'gun') m += 0.15;
  if (p.flags.fakeTried) m -= 0.1;
  p.morale = m;
  if (m < 0.25) return 'surrender';
  if (m < 0.55 || (p.armed !== 'gun' && P.weaponOut && d > 6)) return 'flee';
  return 'fight';
}

export function perpThink(p, dt, g) {
  const P = g.player; p.stateT -= dt;
  const d = Math.hypot(p.x - P.pos.x, p.z - P.pos.z);
  if (p.flags.staggerT > 0) { p.flags.staggerT -= dt; p.anim = 'stagger'; p.speed = 0; p.vx = p.vz = 0; return; }
  if (d < 4) p.corneredT = (p.corneredT || 0) + dt; else p.corneredT = 0;
  const confronted = d < 22 && (g.time - P.lastBadgeT < 8 || P.weaponOut || d < 6 || p.flags.spooked);
  switch (p.state) {
    case 'act': if (p.act) p.act(p, dt, g); if (confronted && p.state === 'act' && !(p.onConfront && p.onConfront(p, g))) { p.flags.spooked = true; p.evalT = 0; p.setState('confronted'); } break;
    case 'custom': if (p.custom) p.custom(p, dt, g); else p.setState('confronted'); break; // crime-specific behaviour (e.g. hostage standoff)
    case 'confronted': case 'flee': case 'fight': case 'surrender': {
      p.evalT = (p.evalT || 0) - dt;
      if (p.evalT <= 0 && p.state !== 'surrender') {
        p.evalT = 1;
        const dec = perpEvaluate(p, g);
        if (dec !== p.state) {
          if (dec === 'surrender') { say(p, 'surrender'); p.setState('surrender'); p.surrT = 0; }
          else if (dec === 'flee') { if (p.state !== 'flee') say(p, 'flee'); p.setState('flee'); }
          else { if (p.state !== 'fight') say(p, 'fight'); p.setState('fight'); }
        }
      }
      if (p.state === 'flee') {
        moveAway(p, P.pos.x, P.pos.z, p.runSpeed || 6.6, dt); p.anim = 'run'; p.animSpeed = p.speed;
        if (d > 95) { p.escaped = true; g.emit('perpEscaped', { ped: p }); }
      } else if (p.state === 'fight') perpFight(p, dt, g, true);
      else if (p.state === 'surrender' || p.state === 'confronted') {
        p.speed = 0; p.vx = p.vz = 0; faceTo(p, P.pos.x, P.pos.z, dt);
        if (p.state === 'surrender') {
          p.surrT += dt; p.anim = p.surrT > 1.2 ? 'kneel' : 'handsup';
          // fake surrender (cowboy types) telegraphed by a glance
          if (p.p.toughness > 0.75 && !p.flags.fakeTried && p.surrT > 3 && Math.random() < dt * 0.1) { p.flags.fakeTried = true; p.setState(p.armed === 'gun' ? 'fight' : 'flee'); say(p, 'flee'); }
          if (d > 30) { p.setState('flee'); }
        } else p.anim = 'idle';
      }
      break;
    }
    case 'down': p.anim = 'down'; p.speed = 0; p.vx = p.vz = 0; if (p.stateT <= 0 && !p.flags.cuffed) { p.health = 30; p.setState('surrender'); p.surrT = 2; } break;
    case 'cuffed': p.anim = 'cuffed'; p.speed = 0; p.vx = p.vz = 0; break;
    case 'dead': p.anim = 'dead'; p.speed = 0; p.vx = p.vz = 0; break;
    case 'scripted': break;
    default: civThink(p, dt, g);
  }
}

export function perpFight(p, dt, g, isPerp) {
  const P = g.player, tx = P.pos.x, tz = P.pos.z, d = Math.hypot(p.x - tx, p.z - tz);
  p.attackT = (p.attackT || 0) - dt;
  if (p.armed === 'gun') {
    p.human.addGun(); p.human.showGun(true);
    faceTo(p, tx, tz, dt); p.anim = 'aim';
    if (d > 18) { steerTo(p, tx, tz, 3.5, dt); p.anim = 'aim'; p.animSpeed = p.speed; } else { p.speed = 0; p.vx = p.vz = 0; }
    if (p.attackT <= 0 && d < 35 && L.hasLOS(p.x, p.z, tx, tz)) {
      p.attackT = rand(0.7, 1.3);
      g.combat.npcShoot(p, P, 0.45);
    }
  } else {
    if (d > 1.3) { steerTo(p, tx, tz, 5.5, dt); p.anim = 'run'; p.animSpeed = p.speed; }
    else {
      p.speed = 0; p.vx = p.vz = 0; faceTo(p, tx, tz, dt); p.anim = 'fight';
      if (p.attackT <= 0) { p.attackT = rand(0.7, 1.1); g.combat.npcMelee(p, P, p.armed === 'knife' ? 14 : 8); }
    }
  }
  void isPerp;
}
