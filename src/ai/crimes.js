// Dispatch Director: schedules street crimes near the player with radio callouts (design doc §10.10).
import * as L from '../world/layout.js';
import { Ped, steerTo, moveAway } from './peds.js';
import { randomLook } from '../entities/human.js';
import { Driver } from './driver.js';
import { say, faceTo } from './brain.js';
import { Vehicle, civColor } from '../entities/vehicle.js';
import { rand, pick, clamp } from '../core/util.js';

const TYPES = {
  mugging: { code: '10-30', name: 'robbery in progress', w: 3 },
  snatch: { code: '10-31', name: 'purse snatching', w: 2 },
  deal: { code: '10-39', name: 'narcotics sale', w: 3 },
  autotheft: { code: '10-16', name: 'auto theft in progress', w: 2 },
  fight: { code: '10-34', name: 'assault in progress', w: 2 },
};

export class Crimes {
  constructor(game) { this.g = game; this.active = []; this.nextT = 25; this.lastIntenseT = -100; this.enabled = true; }
  update(dt) {
    const g = this.g;
    if (!this.enabled) return;
    this.nextT -= dt;
    if (this.nextT <= 0 && this.active.length < 2 && g.police.level < 2 && !g.mission?.busy) {
      this.spawn();
      this.nextT = rand(55, 95);
    }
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
    const types = Object.keys(TYPES); let type = forceType;
    if (!type) { const tot = types.reduce((a, t) => a + TYPES[t].w, 0); let r = Math.random() * tot; for (const t of types) { r -= TYPES[t].w; if (r <= 0) { type = t; break; } } }
    const c = { type, ...TYPES[type], pos: { x: s.x, z: s.z }, perps: [], victims: [], t: 0, engaged: false, id: Math.random() };
    const fx = Math.cos(s.nav.t), fz = Math.sin(s.nav.t);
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
    }
    this.active.push(c);
    g.hud.radio('CENTRAL', `${c.code}, ${c.name}, ${L.locationName(s.x, s.z)}. Any unit in the vicinity?`, 'call');
    g.audio.radio();
    return c;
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
    this.active.splice(k, 1);
    const cuffed = c.perps.filter(p => p.flags.cuffed).length, dead = c.perps.filter(p => p.dead).length;
    if (cuffed || dead) {
      g.hud.radio('CENTRAL', `${c.code} at ${L.locationName(c.pos.x, c.pos.z)} is closed out. ${cuffed ? 'Nice collar, Detective.' : 'Bus is on the way.'}`, 'good');
      g.stats.crimesStopped++;
      g.district(c.pos.x, c.pos.z).pressure -= 6;
    } else this.expire(c, -1, 'escaped');
    for (const v of c.victims) if (!v.dead) { v.setState('walk'); v.flags.keep = false; v.sayLine(pick(['Thank you, officer!', 'God bless you.', 'About time!']), 3); g.rep.change({ street: 2 }, null); v.rejoin = true; }
  }
  expire(c, k, why) {
    const g = this.g;
    if (k >= 0) this.active.splice(k, 1);
    g.district(c.pos.x, c.pos.z).pressure += 4;
    if (why === 'ignored') { g.rep.change({ street: -1 }, null); g.hud.radio('CENTRAL', `${c.code} at ${L.locationName(c.pos.x, c.pos.z)}: no unit available. Complainant gone on arrival.`, 'info'); }
    else { g.rep.change({ street: -2 }, 'Suspect got away'); g.hud.radio('CENTRAL', 'Suspect is in the wind. Write it up.', 'info'); }
    for (const p of c.perps) { p.flags.keep = false; }
    for (const v of c.victims) { v.flags.keep = false; if (!v.dead) v.setState('walk'); v.rejoin = true; }
  }
}
