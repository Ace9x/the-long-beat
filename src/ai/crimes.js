// Dispatch Director: schedules street crimes near the player with radio callouts (design doc §10.10).
import * as L from '../world/layout.js';
import { Ped, steerTo, moveAway } from './peds.js';
import { randomLook } from '../entities/human.js';
import { Driver } from './driver.js';
import { say, faceTo, sees } from './brain.js';
import { Vehicle, civColor } from '../entities/vehicle.js';
import * as THREE from 'three';
import { mat } from '../render/registry.js';
import { rand, pick, clamp } from '../core/util.js';

const PG = {}; // shared prop geometry
// Sidewalk frame at a ring spot: [fx, fz] runs along the sidewalk, [cx, cz] points to the curb (nav.t is a perimeter distance, not an angle)
export function sidewalkFrame(nav) {
  const R = nav.R; let t = ((nav.t % R.P) + R.P) % R.P, side = 0;
  if (t >= R.W) { t -= R.W; side = 1; if (t >= R.H) { t -= R.H; side = 2; if (t >= R.W) side = 3; } }
  return [[1, 0, 0, -1], [0, 1, 1, 0], [-1, 0, 0, 1], [0, -1, -1, 0]][side];
}
const TYPES = {
  mugging: { code: '10-30', name: 'robbery in progress', w: 3 },
  snatch: { code: '10-31', name: 'purse snatching', w: 2 },
  deal: { code: '10-39', name: 'narcotics sale', w: 3 },
  autotheft: { code: '10-16', name: 'auto theft in progress', w: 2 },
  fight: { code: '10-34', name: 'assault in progress', w: 2 },
  monte: { code: '10-22', name: 'three-card monte game, crowd on the sidewalk', w: 2 },
  holdup: { code: '10-30', name: 'commercial robbery, alarm sounding — possible gun', w: 1.5 },
};
const VIOLENT = new Set(['mugging', 'holdup', 'fight']);
// what each district breeds (design doc §9 identities) and how the decade shifts it
const DISTRICT_W = {
  deuce: { monte: 3.5, deal: 1.6, snatch: 1.4, autotheft: 0.6 }, midtown: { monte: 1.5, snatch: 1.6, deal: 0.6 },
  kitchen: { holdup: 1.6, deal: 1.4, fight: 1.3, monte: 0.5 }, docks: { autotheft: 2.2, deal: 1.3, monte: 0.2, snatch: 0.5 },
  garment: { snatch: 1.3, holdup: 1.2 }, eastside: { autotheft: 1.4, monte: 0.6, deal: 0.6 }, prewar: { mugging: 1.2 },
  park: { mugging: 1.7, deal: 1.4, monte: 0.3, holdup: 0, autotheft: 0 },
};
const ERA_W = { 1975: { monte: 1.4, mugging: 1.3, autotheft: 1.2 }, 1985: { deal: 1.5, monte: 1.1 }, 1995: { monte: 0.4, mugging: 0.8, holdup: 1.2, deal: 0.8 } };
export function crimeWeights(district, pressure, era) {
  const out = {};
  for (const [t, T] of Object.entries(TYPES)) {
    const dw = DISTRICT_W[district]?.[t] ?? 1, ew = ERA_W[era]?.[t] ?? 1;
    const pw = VIOLENT.has(t) ? 0.4 + 1.2 * pressure / 100 : 1; // a hot district turns violent
    out[t] = T.w * dw * ew * pw;
  }
  return out;
}
// Dispatch interval scales with district pressure: 0 → x1.35 slower, 100 → x0.65 faster; nights are busier.
export function crimeInterval(pressure, night) { return rand(55, 95) * (1.35 - 0.7 * pressure / 100) * (night ? 0.8 : 1); }

export class Crimes {
  constructor(game) { this.g = game; this.active = []; this.nextT = 25; this.lastIntenseT = -100; this.enabled = true; this.props = []; this.standoff = null; this.driftT = 0; }
  update(dt) {
    const g = this.g;
    this.updateProps();
    if (!this.enabled) return;
    const D = g.district(g.player.pos.x, g.player.pos.z), night = g.sky.hour >= 20 || g.sky.hour < 5;
    this.nextT -= dt;
    if (this.nextT <= 0 && this.active.length < (D.pressure > 70 ? 3 : 2) && g.police.level < 2 && !g.mission?.busy) {
      this.spawn();
      this.nextT = crimeInterval(D.pressure, night);
    }
    // pressure drifts slowly back toward each district's baseline (one point every ~20 s)
    this.driftT += dt; if (this.driftT > 20) { this.driftT = 0; for (const d of Object.values(g.districts)) d.pressure += Math.sign(d.base - d.pressure) * Math.min(1, Math.abs(d.base - d.pressure)); }
    for (let k = this.active.length - 1; k >= 0; k--) {
      const c = this.active[k];
      c.t += dt;
      const near = Math.hypot(g.player.pos.x - c.pos.x, g.player.pos.z - c.pos.z) < 45;
      if (near) c.engaged = true;
      if (c.update) c.update(c, dt);
      const perps = c.perps.filter(p => !p.dead && !p.flags.cuffed && !p.escaped);
      if (!perps.length) this.resolve(c, k);
      else if (!c.engaged && c.t > 120) { this.expire(c, k, 'ignored'); }
      else if (c.engaged && perps.every(p => p.escaped)) this.expire(c, k, 'escaped');
    }
  }
  weightsAt(x, z) { const D = this.g.district(x, z); return crimeWeights(D.name, D.pressure, this.g.era); }
  intervalAt(x, z, night = false) { return crimeInterval(this.g.district(x, z).pressure, night); }
  spawnSpot() {
    const g = this.g, P = g.player.pos;
    for (let k = 0; k < 20; k++) {
      const s = g.crowd.randomSidewalkSpot(P.x, P.z, 55, 120);
      if (!s) continue;
      if (g.inView(s.x, s.z, 2) && Math.hypot(s.x - P.x, s.z - P.z) < 80) continue;
      return s;
    }
    return null;
  }
  makePerp(x, z, armed = null) {
    const g = this.g;
    const p = new Ped(g, randomLook('perp'), 'perp');
    p.x = x; p.z = z; p.armed = armed; p.p.toughness = rand(0.25, 0.85); p.runSpeed = rand(6.0, 6.9);
    p.flags.keep = true; p.contraband = pick(['crack vials', 'a stolen wallet', 'a switchblade', 'loose cash', 'heroin baggies']);
    if (armed === 'gun') p.human.addGun();
    p.cash = Math.random() < 0.6 ? Math.round(rand(80, 600)) : 0;
    g.peds.push(p);
    return p;
  }
  makeVictim(x, z) {
    const g = this.g;
    const v = new Ped(g, randomLook('civ'), 'civ');
    v.x = x; v.z = z; v.flags.keep = true; v.setState('scripted'); g.peds.push(v); g.crowd.peds.push(v);
    return v;
  }
  spawn(forceType) {
    const g = this.g;
    const s = this.spawnSpot(); if (!s) return null;
    const D = g.district(s.x, s.z), W = crimeWeights(D.name, D.pressure, g.era), types = Object.keys(W); let type = forceType;
    if (!type) { const tot = types.reduce((a, t) => a + W[t], 0); let r = Math.random() * tot; for (const t of types) { r -= W[t]; if (r <= 0) { type = t; break; } } type ||= 'mugging'; }
    const c = { type, ...TYPES[type], pos: { x: s.x, z: s.z }, perps: [], victims: [], t: 0, engaged: false, id: Math.random() };
    const [fx, fz, cx, cz] = sidewalkFrame(s.nav); c.curb = { x: cx, z: cz };
    if (type === 'mugging') {
      const p = this.makePerp(s.x, s.z, Math.random() < 0.3 ? 'gun' : Math.random() < 0.6 ? 'knife' : null);
      const v = this.makeVictim(s.x + fx * 1.4, s.z + fz * 1.4);
      p.act = (pp, dt, gg) => { faceTo(pp, v.x, v.z, dt); pp.anim = pp.armed === 'gun' ? 'aim' : 'fight'; pp.speed = 0; pp.vx = pp.vz = 0; if (pp.armed === 'gun') pp.human.showGun(true);
        if (c.t > 35 && !c.engaged) { pp.flags.spooked = true; pp.setState('flee'); } };
      v.update = () => {}; v.anim = 'handsup'; v.scriptAnim = 'handsup'; v.faceTarget = p;
      p.setState('act'); c.perps.push(p); c.victims.push(v);
    } else if (type === 'snatch') {
      const p = this.makePerp(s.x, s.z, null); const v = this.makeVictim(s.x - fx * 6, s.z - fz * 6); v.female = true;
      p.flags.spooked = true; p.p.toughness = rand(0.3, 0.5); p.setState('flee');
      v.scriptAnim = 'run'; v.chase = p;
      c.perps.push(p); c.victims.push(v);
      v.sayLine('STOP! THIEF! He took my purse!', 4);
    } else if (type === 'deal') {
      const p = this.makePerp(s.x, s.z, Math.random() < 0.4 ? 'gun' : null); p.contraband = 'crack vials'; p.cash = Math.round(rand(200, 900));
      p.act = (pp, dt) => { pp.anim = 'idle'; pp.speed = 0; pp.vx = pp.vz = 0; pp.h += Math.sin(c.t * 0.5) * dt * 0.5; };
      p.setState('act'); c.perps.push(p);
      for (let i = 0; i < 2; i++) {
        const b = this.makePerp(s.x + rand(-2, 2), s.z + rand(-2, 2), null); b.p.toughness = rand(0.1, 0.35); b.contraband = 'crack vials'; b.cash = 20;
        b.act = (pp, dt) => { faceTo(pp, p.x, p.z, dt); pp.anim = 'idle'; pp.speed = 0; pp.vx = pp.vz = 0; };
        b.setState('act'); c.perps.push(b); b.flags.minor = true;
      }
    } else if (type === 'fight') {
      for (let i = 0; i < 2; i++) {
        const p = this.makePerp(s.x + fx * i * 1.2, s.z + fz * i * 1.2, null); p.p.toughness = rand(0.4, 0.9);
        c.perps.push(p); p.setState('act');
      }
      const [a, b] = c.perps;
      a.act = (pp, dt) => { faceTo(pp, b.x, b.z, dt); pp.anim = 'fight'; pp.speed = 0; pp.vx = pp.vz = 0; };
      b.act = (pp, dt) => { faceTo(pp, a.x, a.z, dt); pp.anim = 'fight'; pp.speed = 0; pp.vx = pp.vz = 0; };
      c.update = () => { if (Math.random() < 0.02) g.audio.punch(a.x, a.z); };
    } else if (type === 'autotheft') {
      // a parked car at the curb; the thief jimmies the door, then drives off
      const { i, j } = L.nearestIntersection(s.x, s.z);
      const onAve = Math.abs(s.x - L.aveX(i)) < Math.abs(s.z - L.stZ(j)) * 2.26;
      let cx, cz, h;
      if (onAve) { const sgn = s.x > L.aveX(i) ? 1 : -1; cx = L.aveX(i) + sgn * 8.6; cz = s.z; h = L.aveDir(i) > 0 ? 0 : Math.PI; }
      else { const sgn = s.z > L.stZ(j) ? 1 : -1; cx = s.x; cz = L.stZ(j) + sgn * 4.6; h = L.stDir(j) > 0 ? Math.PI / 2 : -Math.PI / 2; }
      const car = new Vehicle(pick(['sedan', 'coupe', 'compact']), civColor('sedan', g.era), g.era, g.T);
      car.setPose(cx, cz, h); car.mode = 'physics'; car.keep = true; g.scene.add(car.mesh); g.vehicles.push(car);
      const lx = Math.cos(h), lz = -Math.sin(h);
      const p = this.makePerp(cx + lx * 1.5, cz + lz * 1.5, Math.random() < 0.25 ? 'gun' : null);
      p.act = (pp, dt, gg) => {
        faceTo(pp, car.x, car.z, dt); pp.anim = 'kneel'; pp.speed = 0; pp.vx = pp.vz = 0;
        if (c.t > 14) { // got it open: drive away
          gg.removePed(pp); pp.inCar = car; c.car = car; car.driver = 'perp'; car.thief = pp;
          car.drv = new Driver(car); car.drv.flee(gg.player.pos); car.drv.maxSpeed = 26;
          gg.hud.radio('CENTRAL', `Vehicle taken, heading ${pick(['north', 'south', 'east', 'west'])} from ${L.locationName(car.x, car.z)}. Stop that car.`, 'info');
        }
      };
      p.setState('act'); c.perps.push(p); c.car0 = car;
      c.update = (cc, dt) => {
        const car = cc.car; if (!car || !car.thief) return;
        car.drv.fleeFrom = g.player.pos; car.drv.maxSpeed = cc.engaged ? 34 : 24;
        car.drv.update(dt, g);
        if (car.health <= 0 || (car.speed < 1 && car.stuckFor > 3)) this.bail(car);
        car.stuckFor = car.speed < 1 ? (car.stuckFor || 0) + dt : 0;
        if (Math.hypot(car.x - g.player.pos.x, car.z - g.player.pos.z) > 260) { car.thief.escaped = true; g.emit('perpEscaped', { ped: car.thief }); }
      };
    } else if (type === 'monte') this.stageMonte(c, s, fx, fz, cx, cz);
    else if (type === 'holdup') { if (!this.stageHoldup(c, s, fx, fz, cx, cz)) return null; }
    this.active.push(c);
    g.hud.radio('CENTRAL', `${c.code}, ${c.name}, ${L.locationName(s.x, s.z)}. Any unit in the vicinity?`, 'call');
    g.audio.radio();
    return c;
  }
  // ---- three-card monte: dealer + shill + marks around a cardboard box, a lookout watching the block ----
  stageMonte(c, s, fx, fz, cx, cz) {
    const g = this.g, nx = cx, nz = cz, box = { x: s.x, z: s.z, removed: false };
    c.props = [this.prop('monte', s.x, s.z, Math.atan2(nx, nz))]; c.pressureWin = 4;
    c.thanks = ['He took me for forty bucks!', 'I knew it was rigged!', 'Hey — can I get my money back?'];
    const dealer = this.makePerp(s.x + nx * 0.85, s.z + nz * 0.85, null); dealer.p.toughness = rand(0.2, 0.5); dealer.contraband = 'a deck of shaved cards'; dealer.cash = Math.round(rand(150, 500)); dealer.name = 'Monte dealer';
    const shill = this.makePerp(s.x - nx * 0.95 + fx * 0.9, s.z - nz * 0.95 + fz * 0.9, null); shill.p.toughness = rand(0.15, 0.4); shill.cash = 60; shill.flags.minor = true;
    const look = this.makePerp(s.x + fx * 10, s.z + fz * 10, null); look.p.toughness = rand(0.1, 0.3); look.flags.minor = true; look.cash = 0; look.name = 'Lookout';
    for (const [ax, az] of [[-0.95, -0.6], [-0.4, -1.3]]) { const m = this.makeVictim(s.x + nx * ax + fx * az, s.z + nz * ax + fz * az); m.faceTarget = box; m.scriptAnim = 'idle'; c.victims.push(m); }
    let patT = 1, winT = rand(6, 10);
    dealer.act = (pp, dt) => {
      faceTo(pp, box.x, box.z, dt); pp.anim = 'idle'; pp.speed = 0; pp.vx = pp.vz = 0;
      if ((patT -= dt) <= 0) { patT = rand(5, 8); pp.sayLine(pick(['Find the lady! Find the lady!', 'Red you win, black you lose!', 'Keep your eye on the queen…', 'Twenty gets you forty!']), 2.5); }
    };
    shill.act = (pp, dt) => {
      faceTo(pp, box.x, box.z, dt); pp.anim = 'idle'; pp.speed = 0; pp.vx = pp.vz = 0;
      if ((winT -= dt) <= 0) { winT = rand(9, 14); pp.sayLine(pick(['I got it! Pay me, pay me!', "That's the queen! Ha!", 'Easy money, baby!']), 2.5); }
    };
    look.act = (pp, dt, gg) => { // stealth check: plainclothes is invisible-ish; a badge, a gun or an RMP gives you away
      pp.anim = 'idle'; pp.speed = 0; pp.vx = pp.vz = 0; pp.h += Math.sin(c.t * 0.7) * dt * 1.4;
      const P = gg.player, car = P.car;
      const tell = (P.badgeVisible() || P.weaponOut ? 2.2 : 1) * (car ? (car.type === 'police' ? 2 : 0.6) * (car.siren ? 3 : 1) : 1);
      const vis = sees(pp.x, pp.z, pp.h, P.pos.x, P.pos.z, 32, 150) > 0;
      c.spotT = vis ? (c.spotT || 0) + dt * tell : Math.max(0, (c.spotT || 0) - dt * 0.3);
      if (c.spotT > 1.8) this.monteScatter(c, pp);
    };
    for (const p of [dealer, shill, look]) { p.setState('act'); c.perps.push(p); p.onConfront = () => { this.monteScatter(c, look.dead ? p : look); return false; }; }
    c.dealer = dealer; c.lookout = look; c.axis = { x: fx, z: fz }; // sidewalk direction (lookout sits 10 m up it)
  }
  monteScatter(c, who) {
    if (c.scattered) return; c.scattered = true;
    const g = this.g;
    if (!who.dead) who.sayLine(pick(['FIVE-O! FIVE-O!', 'Bust it up! Cops!', "It's the Man!"]), 3);
    for (const p of c.perps) if (p.state === 'act') { p.flags.spooked = true; p.fleeFrom = g.player.pos; p.evalT = 0; p.setState('flee'); }
    for (const m of c.victims) { m.flags.keep = false; m.sayLine(pick(['Hey! My twenty bucks!', 'Aw, c\'mon!', 'Figures.']), 2); m.setState('walk'); m.rejoin = true; }
    c.victims.length = 0;
  }
  // ---- bodega holdup → hostage standoff if Danny walks in on it ----
  stageHoldup(c, s, fx, fz, cx, cz) {
    const g = this.g, nx = -cx, nz = -cz; // toward the storefronts
    let k = 0; while (k < 6 && !L.isSolid(s.x + nx * (k + 0.7), s.z + nz * (k + 0.7))) k += 0.25;
    if (k >= 6) return false; // no storefront here (park edge)
    const door = { x: s.x + nx * k, z: s.z + nz * k };
    const clerk = this.makeVictim(door.x, door.z); clerk.scriptAnim = 'handsup'; clerk.name = pick(['Mr. Kim', 'Sal Esposito', 'Mrs. Alvarez', 'Hakim']);
    const rob = this.makePerp(door.x - nx * 1.7, door.z - nz * 1.7, 'gun'); rob.p.toughness = rand(0.45, 0.85); rob.cash = Math.round(rand(300, 1200)); rob.contraband = 'the register cash'; rob.name = 'Stick-up man';
    clerk.faceTarget = rob; c.clerk = clerk; c.door = door; c.pressureWin = 9;
    c.thanks = ['Thank God… thank God.', "Twenty years I've had this store!", 'You saved my life, officer.'];
    rob.act = (pp, dt) => {
      faceTo(pp, clerk.x, clerk.z, dt); pp.anim = 'aim'; pp.human.showGun(true); pp.speed = 0; pp.vx = pp.vz = 0;
      if (c.t > 32 && !c.engaged) { pp.flags.spooked = true; pp.setState('flee'); clerk.scriptAnim = 'idle'; c.over = true; }
    };
    rob.onConfront = (pp) => this.beginStandoff(c, pp, clerk);
    rob.setState('act'); c.perps.push(rob); c.victims.push(clerk);
    c.update = (cc, dt) => {
      cc.bellT = (cc.bellT || 0) - dt;
      if (!cc.over && cc.bellT <= 0) { cc.bellT = 2.2; g.audio.alarmBell(door.x, door.z, 1.6); }
    };
    return true;
  }
  beginStandoff(c, rob, clerk) {
    const g = this.g;
    if (this.standoff || clerk.dead || rob.armed !== 'gun' || Math.hypot(clerk.x - rob.x, clerk.z - rob.z) > 3.5) return false; // plain confrontation
    this.standoff = { c, rob, clerk, nerve: 0.55 + rob.p.toughness * 0.6, lineT: 0, awayT: 0, t: 0 };
    c.over = true; rob.custom = (pp, dt) => this.updateStandoff(dt); rob.setState('custom');
    clerk.faceTarget = null; clerk.scriptAnim = 'handsup';
    rob.sayLine(pick(['Back off! BACK OFF or he gets it!', "I swear to God I'll do it!", 'Stay back, cop!']), 3);
    g.audio.scream(clerk.x, clerk.z, false);
    g.hud.radio('CENTRAL', `${c.code}: hostage situation, ${L.locationName(rob.x, rob.z)}. ESU is notified. Detective, use your judgment.`, 'alert');
    return true;
  }
  // Nerve breaks under a steady gun and a calm voice; rushing him without cover makes him shoot; walking away lets him go.
  updateStandoff(dt) {
    const S = this.standoff; if (!S) return;
    const g = this.g, P = g.player, { rob, clerk } = S;
    S.t += dt;
    const d = Math.hypot(rob.x - P.pos.x, rob.z - P.pos.z);
    faceTo(rob, P.pos.x, P.pos.z, dt * 2); rob.anim = 'aim'; rob.human.showGun(true); rob.speed = 0; rob.vx = rob.vz = 0;
    const fx = Math.sin(rob.h), fz = Math.cos(rob.h);
    clerk.x = rob.x + fx * 0.55; clerk.z = rob.z + fz * 0.55; clerk.h = rob.h; clerk.scriptAnim = 'handsup'; // human shield
    const aimed = P.aimingAt(rob) || P.aimingAt(clerk);
    if (aimed && d < 18) S.nerve -= dt * (d < 8 ? 0.16 : 0.1);
    else if (d < 25) S.nerve -= dt * 0.03 * (g.time - P.lastBadgeT < 4 ? 2.5 : 1);
    S.awayT = d > 30 ? S.awayT + dt : 0;
    if ((S.lineT -= dt) <= 0) {
      S.lineT = rand(3, 5);
      rob.sayLine(pick(S.nerve > 0.5 ? ["I ain't goin' back inside!", 'Get me a car! Get me a car NOW!', 'One more step, man…'] : ["Don't… don't come any closer.", "This wasn't supposed to happen…", 'Okay… okay, just let me think!']), 2.5);
    }
    if (clerk.dead) return this.endStandoff('fight');
    if (d < 2.6 && !aimed && S.nerve > 0.35) return this.endStandoff('fight');
    if (S.nerve <= 0) return this.endStandoff('surrender');
    if (S.awayT > 8) return this.endStandoff('flee');
  }
  endStandoff(how) {
    const S = this.standoff; if (!S) return; this.standoff = null;
    const g = this.g, { rob, clerk } = S;
    rob.custom = null; rob.onConfront = null;
    if (!clerk.dead) { clerk.scriptAnim = 'idle'; clerk.fleeFrom = { x: rob.x, z: rob.z }; clerk.setState('flee', 6); clerk.sayLine(pick(['Oh God, oh God…', 'Help me!', 'Get away from me!']), 2.5); }
    S.c.victims = S.c.victims.filter(v => v !== clerk); clerk.flags.keep = false; clerk.rejoin = false;
    if (how === 'surrender') {
      rob.armed = null; rob.human.showGun(false); rob.evalT = 5; rob.surrT = 0; rob.setState('surrender'); say(rob, 'surrender');
      g.hud.radio('CENTRAL', 'Hostage is out! Suspect is giving up — cuff him, Detective.', 'good'); g.rep.change({ badge: 4, street: 4 }, 'Talked down a hostage-taker'); g.stats.standoffsTalked = (g.stats.standoffsTalked || 0) + 1;
    } else if (how === 'fight') { rob.flags.spooked = true; rob.evalT = 3; rob.attackT = 0.2; rob.setState('fight'); rob.sayLine('You think I\'m playin\'?!', 2); } // committed: he shoots
    else if (how === 'flee') { rob.flags.spooked = true; rob.evalT = 0; rob.setState('flee'); }
  }
  prop(kind, x, z, h) {
    const g = this.g, grp = new THREE.Group();
    if (kind === 'monte') {
      PG.box ||= new THREE.BoxGeometry(0.75, 0.62, 0.55); PG.card ||= new THREE.PlaneGeometry(0.09, 0.13).rotateX(-Math.PI / 2);
      const box = new THREE.Mesh(PG.box, mat('cardboard')); box.position.y = L.CURB_H + 0.31; box.castShadow = true; grp.add(box);
      for (let i = 0; i < 3; i++) { const c = new THREE.Mesh(PG.card, mat('playingCard')); c.position.set((i - 1) * 0.17, L.CURB_H + 0.625, 0); c.rotation.y = (i - 1) * 0.2; grp.add(c); }
    }
    grp.position.set(x, 0, z); grp.rotation.y = h; g.scene.add(grp);
    const p = { mesh: grp, x, z, done: false }; this.props.push(p); return p;
  }
  updateProps() { // crime-scene props linger until nobody's looking
    const g = this.g, P = g.player.pos;
    for (let k = this.props.length - 1; k >= 0; k--) {
      const p = this.props[k];
      if (p.done && Math.hypot(p.x - P.x, p.z - P.z) > 90 && !g.inView(p.x, p.z, 2)) { g.scene.remove(p.mesh); this.props.splice(k, 1); }
    }
    if (this.standoff && this.standoff.rob.state !== 'custom') this.endStandoff('interrupted'); // shot / tackled mid-standoff
  }
  bail(car) {
    const g = this.g, p = car.thief; if (!p) return;
    car.thief = null; car.driver = null; car.throttle = 0; car.brake = 1;
    const lx = Math.cos(car.h), lz = -Math.sin(car.h);
    p.x = car.x + lx * (car.halfW + 0.8); p.z = car.z + lz * (car.halfW + 0.8); p.inCar = null;
    g.scene.add(p.human.root); g.peds.push(p);
    p.flags.spooked = true; p.setState('flee'); say(p, 'flee');
  }
  resolve(c, k) {
    const g = this.g;
    this.active.splice(k, 1); c.over = true;
    for (const p of c.props || []) p.done = true;
    if (this.standoff?.c === c) this.endStandoff('interrupted');
    const cuffed = c.perps.filter(p => p.flags.cuffed).length, dead = c.perps.filter(p => p.dead).length;
    if (cuffed || dead) {
      g.hud.radio('CENTRAL', `${c.code} at ${L.locationName(c.pos.x, c.pos.z)} is closed out. ${cuffed ? 'Nice collar, Detective.' : 'Bus is on the way.'}`, 'good');
      g.stats.crimesStopped++;
      g.addPressure(c.pos.x, c.pos.z, -(c.pressureWin || 6));
    } else this.expire(c, -1, 'escaped');
    for (const v of c.victims) if (!v.dead) { v.setState('walk'); v.flags.keep = false; v.sayLine(pick(c.thanks || ['Thank you, officer!', 'God bless you.', 'About time!']), 3); g.rep.change({ street: 2 }, null); v.rejoin = true; }
  }
  expire(c, k, why) {
    const g = this.g;
    if (k >= 0) this.active.splice(k, 1);
    c.over = true; for (const p of c.props || []) p.done = true;
    if (this.standoff?.c === c) this.endStandoff('flee');
    g.addPressure(c.pos.x, c.pos.z, why === 'ignored' ? 4 : 6);
    if (why === 'ignored') { g.rep.change({ street: -1 }, null); g.hud.radio('CENTRAL', `${c.code} at ${L.locationName(c.pos.x, c.pos.z)}: no unit available. Complainant gone on arrival.`, 'info'); }
    else { g.rep.change({ street: -2 }, 'Suspect got away'); g.hud.radio('CENTRAL', 'Suspect is in the wind. Write it up.', 'info'); }
    for (const p of c.perps) { p.flags.keep = false; }
    for (const v of c.victims) { v.flags.keep = false; if (!v.dead) v.setState('walk'); v.rejoin = true; }
  }
}
