// Police perception, heat (hollow ☆ → 5★), witness reports, dispatch of real units, search of last-seen.
import * as L from '../world/layout.js';
import { Vehicle } from '../entities/vehicle.js';
import { Ped, steerTo, walkRing } from './peds.js';
import { randomLook } from '../entities/human.js';
import { Driver } from './driver.js';
import { sees, lightFactor, faceTo, rejoinRoutine } from './brain.js';
import { clamp, rand, pick } from '../core/util.js';

// GTA-V-tested search radius & evasion timers (halved radii for the dense prototype) — design doc §10.8
export const SEARCH_R = [0, 72, 115, 170, 255, 425];
export const EVADE_T = [0, 30, 38, 45, 56, 82];
const UNITS_FOR = (lvl) => lvl === 0 ? 0 : lvl < 1 ? 1 : [0, 2, 3, 4, 5, 6][lvl];
export const LEVEL_NAME = { 0: 'CLEAN', 0.5: 'REPORTED', 1: 'BOLO', 2: 'PURSUIT', 3: 'CONTAINMENT', 4: 'EMERGENCY SERVICE', 5: 'CITYWIDE' };

let UID = 0;
export class Police {
  constructor(game) {
    this.g = game;
    this.level = 0; this.lastSeen = null; this.incident = null; this.evadeT = 0; this.seenT = 0; this.seen = false;
    this.lastEscT = -100; this.pending = 0; this.hollowT = 0; this.boloT = 0; this.cold = null;
    this.units = []; this.beat = []; this.suspicion = 0; this.dispatchT = 0; this.percT = 0;
    this.sirenCars = []; this.firedAtCopsT = -100; this.desc = null; this.reason = '';
    this.roadblocks = []; this.rbT = 0; this.carBust = false; this.pursuers = []; this.stats = { pits: 0, roadblocks: 0, carBusts: 0 };
  }
  get searching() { return this.level >= 2 && !this.seen; }
  get searchRadius() { return SEARCH_R[Math.floor(this.level)] || 0; }
  get allCops() { const a = [...this.beat]; for (const u of this.units) for (const c of u.crew) if (c.ped) a.push(c.ped); return a; }

  // ---------------- heat changes ----------------
  escalate(n, reason, lethal = false) {
    const g = this.g;
    if (n <= this.level) { if (this.level >= 2) this.spotted(); return; }
    if (!lethal && this.level >= 1 && g.time - this.lastEscT < 10) { this.pending = Math.max(this.pending, n); return; }
    if (!lethal && this.level >= 2) n = Math.min(n, this.level + 1); // stars climb one at a time unless lethal
    const was = this.level;
    this.level = n; this.lastEscT = g.time; this.reason = reason || this.reason;
    this.cold = null;
    if (n >= 2) this.spotted();
    if (n >= 1) this.boloT = 0;
    const lvl = Math.floor(n);
    const msgs = {
      0.5: `10-10, 911 caller reports ${reason || 'a disturbance'} at ${L.locationName(this.incident?.x ?? g.player.pos.x, this.incident?.z ?? g.player.pos.z)}. No description. Unit to investigate.`,
      1: `BOLO: ${this.descText()} — wanted for ${reason}. All units be advised.`,
      2: `10-13! Units in pursuit of ${this.descText()}, ${L.locationName(g.player.pos.x, g.player.pos.z)}!`,
      3: `Containment! Set a perimeter around ${L.locationName(g.player.pos.x, g.player.pos.z)}.`,
      4: `Emergency Service is rolling. Shots fired at officers. Weapons free.`,
      5: `Citywide. Officer down. Every unit in the borough, converge.`,
    };
    g.hud.radio('CENTRAL', msgs[n] || msgs[lvl], n >= 2 ? 'alert' : 'info');
    if (n >= 2 && was < 2) g.audio.radio();
  }
  // lastSeen must be where a watcher actually saw Danny (sampled at the perception tick), never his
  // current position — otherwise a stale 'seen' flag drags the search zone along after a teleport/respawn.
  spotted(pos) {
    const pl = this.g.player, P = pos || this.seenPos || pl.pos, mv = !pos && pl.car ? pl.car : null; // radio: position + direction of travel
    this.lastSeen = { x: P.x, z: P.z, t: this.g.time, vx: mv ? mv.vx : 0, vz: mv ? mv.vz : 0 }; this.evadeT = 0;
  }
  // Where the search is centred: last seen, dead-reckoned along the radioed heading for a few seconds.
  get searchCenter() {
    const s = this.lastSeen; if (!s) return null;
    const k = Math.min(this.evadeT, 5);
    return { x: clamp(s.x + (s.vx || 0) * k, 0, L.aveX(L.NBX)), z: clamp(s.z + (s.vz || 0) * k, 0, L.stZ(L.NBZ)) };
  }
  resetPerception() { this.seen = false; this.seenPos = null; this.watchers = []; this.percT = 0; for (const c of this.allCops) c.seesPlayer = false; for (const u of this.units) u.seesPlayer = false; }
  clear(msg) {
    if (this.level >= 1) this.cold = { level: this.level, until: this.g.time + 360, desc: this.desc };
    this.level = 0; this.pending = 0; this.seenT = 0; this.suspicion = 0;
    if (msg) this.g.hud.radio('CENTRAL', msg, 'info');
    for (const u of this.units) if (u.state !== 'patrol') this.unitLeave(u);
    for (const c of this.beat) if (c.state !== 'beat' && !c.dead) { rejoinRoutine(c); c.human.showGun(false); }
  }
  descText() {
    const d = this.desc || this.g.player.description();
    return d.car ? `a ${d.carColorName} ${d.carName}` : `male, ${d.jacket}`;
  }
  matchScore() {
    const d = this.desc || this.cold?.desc; if (!d) return 1;
    const now = this.g.player.description();
    if (d.car && now.car === d.car) return 1;
    if (!d.car && !now.car) return 0.9;
    if (d.car && !now.car) return 0.65;
    return 0.35; // different car: description no longer matches
  }

  // A crime seen directly by an officer (perception) or reported by a witness.
  copWitnessed(ev, cop) {
    const g = this.g;
    if (g.player.isPoliceAction(ev)) return;
    this.desc = g.player.description();
    this.incident = { x: ev.x, z: ev.z };
    cop?.sayLine(pick(['Freeze! Police!', "Hey! Stop right there!", 'Drop it!']));
    const sev = ev.severity || 1;
    const target = ev.crime === 'cop killed' ? 5 : ev.crime === 'shots at police' ? 4 : ev.crime === 'murder' ? 4 : ev.crime === 'assault on officer' ? 3 : 2;
    if (ev.crime === 'reckless driving' && g.time - (this.lastBumpT || -10) < 3) return; // grace window
    this.escalate(target, ev.crime, sev >= 2);
    if (g.player.rep.rogue < 100) g.rep.iad += 4;
  }
  witnessReport(r, witness) {
    const g = this.g;
    if (r.cancelled) return;
    this.incident = { x: r.pos.x, z: r.pos.z };
    const hollow = r.conf < 0.4;
    const where = L.locationName(r.pos.x, r.pos.z);
    if (r.identified) { g.rep.iad += 10; g.hud.radio('CENTRAL', `Caller says the suspect flashed a badge... ${where}. IAD has been notified.`, 'warn'); }
    if (hollow) {
      if (this.level < 0.5) { this.hollowT = 0; this.escalate(0.5, r.crime); }
      else g.hud.radio('CENTRAL', `Another 911 call: ${r.crime} at ${where}. No description.`, 'info');
    } else {
      this.desc = r.desc;
      if (this.level < 1) this.escalate(1, r.crime);
      else g.hud.radio('CENTRAL', `Additional caller: ${r.crime} at ${where}. Suspect ${this.descText()}.`, 'info');
    }
    void witness;
  }

  // ---------------- units ----------------
  spawnPatrols() {
    const g = this.g, P = g.player.pos;
    const patrols = this.units.filter(u => u.state === 'patrol');
    if (patrols.length < 2 && L.MAP) {
      const car = g.traffic.spawn(P.x, P.z, 120, 220, 'police');
      if (car) { car.driver = 'cop'; const u = { id: ++UID, car, driver: null, crew: [{ ped: null }, { ped: null }], state: 'patrol', t: 0 }; car.unit = u; this.units.push(u); }
    } else if (patrols.length < 2) {
      const ai = g.traffic.randomLane(P.x, P.z, 120, 220);
      if (ai && !g.inView(ai.axis === 'ave' ? L.aveX(ai.idx) : ai.s, ai.axis === 'ave' ? ai.s : L.stZ(ai.idx), 4)) {
        const car = new Vehicle('police', '#fff', g.era, g.T); g.scene.add(car.mesh); g.vehicles.push(car);
        car.driver = 'cop'; ai.speed = 8; ai.cruise = rand(8, 11); g.traffic.spawnOnLane(car, ai); g.traffic.cars.push(car);
        const u = { id: ++UID, car, driver: null, crew: [{ ped: null }, { ped: null }], state: 'patrol', t: 0 };
        car.unit = u; this.units.push(u);
      }
    }
    if (this.beat.filter(c => !c.dead).length < 2) {
      const s = g.crowd.randomSidewalkSpot(P.x, P.z, 80, 140);
      if (s && !g.inView(s.x, s.z, 2)) {
        const c = this.makeCop(s.x, s.z); c.nav = s.nav; c.setState('beat'); this.beat.push(c);
      }
    }
  }
  makeCop(x, z) {
    const g = this.g;
    const c = new Ped(g, randomLook('cop'), 'cop');
    c.x = x; c.z = z; c.walkSpeed = 1.25; c.human.addGun(); c.human.showGun(false); c.health = 120;
    c.p.civic = 1; g.peds.push(c);
    return c;
  }
  spawnResponder(tx, tz) {
    const g = this.g;
    if (L.MAP) return null; // responders path-find on the grid; not ported to the real map yet
    // arrive from a road position 160-230 m out, never inside the camera view (Cyberpunk 2.0 rule)
    for (let k = 0; k < 14; k++) {
      const ai = g.traffic.randomLane(tx, tz, 160, 230);
      if (!ai) continue;
      const x = ai.axis === 'ave' ? L.aveX(ai.idx) + ai.lane : ai.s, z = ai.axis === 'ave' ? ai.s : L.stZ(ai.idx) + ai.lane;
      if (g.inView(x, z, 5) || Math.hypot(x - g.player.pos.x, z - g.player.pos.z) < 120) continue;
      const car = new Vehicle(this.level >= 4 && k % 2 ? 'van' : 'police', this.level >= 4 ? '#1d2b4f' : '#fff', g.era, g.T);
      g.scene.add(car.mesh); g.vehicles.push(car);
      car.setPose(x, z, ai.axis === 'ave' ? (ai.dir > 0 ? 0 : Math.PI) : (ai.dir > 0 ? Math.PI / 2 : -Math.PI / 2));
      car.driver = 'cop'; car.mode = 'physics';
      const u = { id: ++UID, car, driver: new Driver(car), crew: [{ ped: null }, { ped: null }], state: 'respond', t: 0 };
      car.unit = u; this.units.push(u);
      return u;
    }
    return null;
  }
  activate(u) {
    const g = this.g;
    if (u.state === 'patrol') {
      const i = g.traffic.cars.indexOf(u.car); if (i >= 0) g.traffic.cars.splice(i, 1);
      u.car.mode = 'physics'; u.driver = new Driver(u.car);
    }
    u.state = 'respond'; u.t = 0;
  }
  unitLeave(u) {
    if (u.state === 'patrol' || u.state === 'leave' || u.state === 'roadblock') return;
    u.state = 'leave'; u.t = 0; u.car.siren = false;
    for (const c of u.crew) if (c.ped && !c.ped.dead) c.ped.setState('return');
  }
  deploy(u, mode) {
    const g = this.g, car = u.car;
    if (u.state === 'onfoot') return;
    u.state = 'onfoot'; u.driver?.stop();
    const rx = -Math.cos(car.h), rz = Math.sin(car.h);
    u.crew.forEach((c, k) => {
      if (c.ped && !c.ped.dead) return;
      if (c.ped?.dead) return;
      const s = k ? 1 : -1;
      const p = this.makeCop(car.x + rx * s * 1.6, car.z + rz * s * 1.6);
      p.h = car.h; p.unit = u; p.human.showGun(true);
      p.setState(mode);
      c.ped = p;
    });
  }

  // ---------------- per-frame ----------------
  update(dt) {
    const g = this.g, P = g.player;
    this.spawnPatrols();
    // perception: who can see Danny?
    this.percT -= dt;
    const cops = this.allCops.filter(c => !c.dead && !c.removed);
    if (this.percT <= 0) {
      this.percT = 0.2;
      const lf = lightFactor(g);
      const tx = P.pos.x, tz = P.pos.z;
      const inCar = !!P.car;
      this.seen = false; this.watchers = []; this.seenPos = { x: tx, z: tz };
      for (const c of cops) {
        c.seesPlayer = c.state !== 'down' && sees(c.x, c.z, c.h, tx, tz, 60 * lf * (inCar ? 1.25 : 1), 110) > 0;
        if (c.seesPlayer) { this.watchers.push(c); }
      }
      for (const u of this.units) {
        if (u.state === 'patrol' || u.state === 'onfoot' || u.state === 'leave') { u.seesPlayer = false; continue; }
        const tail = u.state === 'pursue'; // a unit tailing with lights keeps contact all round, until LOS breaks
        u.seesPlayer = sees(u.car.x, u.car.z, u.car.h, tx, tz, (tail ? 120 : 76) * Math.max(lf, tail ? 0.7 : 0) * (inCar ? 1.25 : 1), tail ? 360 : 160) > 0;
        if (u.seesPlayer) this.watchers.push(u);
      }
      // patrol cars can witness crimes too (seen via the crime hook) — and spot BOLO matches
      for (const u of this.units) if (u.state === 'patrol') u.seesPlayer = sees(u.car.x, u.car.z, u.car.h, tx, tz, 55 * lf, 150) > 0;
      const watchers = this.watchers.concat(this.units.filter(u => u.state === 'patrol' && u.seesPlayer));
      if (this.level >= 2) {
        this.seen = this.watchers.length > 0;
        if (!this.seen) this.seenPos = null;
      } else if ((this.level >= 1 || this.cold) && watchers.length) {
        // BOLO: suspicion meter fills by match × distance × light (eye icon)
        const m = this.matchScore();
        if (m >= 0.6) {
          let best = 0;
          for (const w of watchers) { const x = w.car ? w.car.x : w.x, z = w.car ? w.car.z : w.z; best = Math.max(best, 1 - Math.hypot(x - tx, z - tz) / 70); }
          this.suspicion = Math.min(1, this.suspicion + 0.2 * 3.5 * m * best * lf);
          if (this.suspicion >= 1) {
            const lvl = this.cold ? Math.max(1, Math.floor(this.cold.level) - 1) : 2;
            if (this.cold && lvl < 2) { this.level = lvl; this.cold = null; this.escalate(2, 'BOLO match'); }
            else this.escalate(Math.max(2, lvl), 'BOLO match');
          }
        }
      } else this.suspicion = Math.max(0, this.suspicion - 0.2 * 0.15);
    }
    if (this.cold && g.time > this.cold.until) this.cold = null;
    if (this.pending > this.level && g.time - this.lastEscT >= 10) { const n = this.pending; this.pending = 0; this.escalate(n, this.reason); }

    // heat timers
    if (this.level >= 2) {
      if (this.seen) { this.spotted(); this.seenT += dt; if (this.level < 3 && this.seenT > 60) this.escalate(3, 'evading arrest'); }
      else {
        this.evadeT += dt;
        const sc = this.searchCenter, dSc = sc ? Math.hypot(P.pos.x - sc.x, P.pos.z - sc.z) : 0, R = this.searchRadius;
        const out = sc && dSc > R && (this.evadeT > EVADE_T[Math.floor(this.level)] * 0.3 || dSc > R * 2); // gone, or clean out of the net for a while
        if (this.evadeT > EVADE_T[Math.floor(this.level)] || out) this.clear('All units, suspect lost. Resume patrol. BOLO stays active in the precinct.');
      }
    } else if (this.level >= 1) {
      this.boloT += dt; if (this.boloT > 75) this.clear('BOLO expires on the hour. Units back to patrol.');
    } else if (this.level > 0) {
      this.hollowT += dt; if (this.hollowT > 50) this.clear('Unit on scene: nothing found. Code 4.');
    }

    // dispatch: real units assigned from patrol, else arrive from out of view
    this.dispatchT -= dt;
    if (this.dispatchT <= 0) {
      this.dispatchT = 1.2;
      const want = UNITS_FOR(Math.floor(this.level) || (this.level > 0 ? 0.5 : 0));
      const active = this.units.filter(u => u.state !== 'patrol' && u.state !== 'leave' && u.state !== 'roadblock');
      const tgt = this.level >= 2 ? this.lastSeen : this.incident;
      if (active.length < want && tgt) {
        let best = null, bd = 1e9;
        for (const u of this.units) if (u.state === 'patrol') { const d = Math.hypot(u.car.x - tgt.x, u.car.z - tgt.z); if (d < bd) { bd = d; best = u; } }
        if (best && bd < 400) this.activate(best); else this.spawnResponder(tgt.x, tgt.z);
      }
      // beat cops join in
      for (const c of this.beat) if (!c.dead && c.state === 'beat' && this.level >= 1 && tgt && Math.hypot(c.x - tgt.x, c.z - tgt.z) < 150) c.setState(this.level >= 2 ? 'search' : 'investigate');
    }
    this.pursuers = this.units.filter(u => u.state === 'pursue');
    this.updateRoadblocks(dt);
    this.sirenCars.length = 0;
    for (let k = this.units.length - 1; k >= 0; k--) {
      const u = this.units[k];
      if (u.car.removed) { for (const c of u.crew) if (c.ped) g.removePed(c.ped); this.units.splice(k, 1); continue; }
      this.updateUnit(u, dt);
      if (u.car.siren) this.sirenCars.push(u.car);
      if (u.remove) { this.units.splice(k, 1); }
    }
    for (let k = this.units.length - 1; k >= 0; k--) if (this.units[k].remove) this.units.splice(k, 1);
    for (const c of cops) this.copThink(c, dt);
    this.updateCarBust(dt);
    for (let k = this.beat.length - 1; k >= 0; k--) { const c = this.beat[k]; if (Math.hypot(c.x - P.pos.x, c.z - P.pos.z) > 220 && !g.inView(c.x, c.z)) { g.removePed(c); this.beat.splice(k, 1); } }
    // siren audio from the closest two
    const list = this.sirenCars.map(c => ({ x: c.x, z: c.z, d: Math.hypot(c.x - P.pos.x, c.z - P.pos.z), yelp: this.seen && Math.hypot(c.x - P.pos.x, c.z - P.pos.z) < 40 })).sort((a, b) => a.d - b.d);
    g.audio.setSirens(list);
  }

  updateUnit(u, dt) {
    const g = this.g, P = g.player, car = u.car;
    u.t += dt;
    if (u.state === 'roadblock') { if (u.remove) return; for (const cc of u.cars) cc.siren = true; return; }
    if (car.dead && u.state !== 'leave' && u.state !== 'onfoot') this.deploy(u, this.level >= 2 ? 'chase' : 'investigate');
    if (u.state === 'patrol') return;
    const dP = Math.hypot(car.x - P.pos.x, car.z - P.pos.z);
    car.siren = u.state !== 'leave' && u.state !== 'onfoot' && this.level >= 0.5;
    if (u.state === 'onfoot') car.siren = this.level >= 2;
    switch (u.state) {
      case 'respond': {
        const tgt = this.level >= 2 ? this.searchCenter : this.incident;
        if (!tgt) { this.unitLeave(u); break; }
        u.driver.ram = false; u.driver.arrive = 10;
        u.driver.goto(tgt.x, tgt.z, this.level >= 2 ? 34 : 24);
        if (this.level >= 2 && u.seesPlayer) { u.state = 'pursue'; break; }
        if (Math.hypot(car.x - tgt.x, car.z - tgt.z) < 16) {
          if (this.level >= 2) { u.state = 'search'; u.searchPt = null; }
          else this.deploy(u, 'investigate');
        }
        break;
      }
      case 'pursue': {
        if (this.level < 2) { u.state = 'respond'; break; }
        if (P.car && P.car.speed < 2.5 && dP < 18 && this.level <= 3) { // suspect stopped: box him in and get out
          u.driver.stop(); this.deploy(u, 'arrest'); u.crew[0].ped?.sayLine('Out of the car! Hands where I can see em!', 3); break;
        }
        if (P.car) this.pursueCar(u, P.car);
        else {
          u.driver.ram = false; u.driver.arrive = 8; u.driver.goto(P.pos.x, P.pos.z, 26);
          if (dP < 22) this.deploy(u, 'chase');
        }
        if (!this.seen) { u.state = 'search'; u.searchPt = null; }
        break;
      }
      case 'search': {
        if (this.level < 2) { u.state = 'respond'; break; }
        if (this.seen && u.seesPlayer) { u.state = 'pursue'; break; }
        const c = this.searchCenter, r = this.searchRadius * 0.6;
        if (!u.searchPt || Math.hypot(car.x - u.searchPt.x, car.z - u.searchPt.z) < 14 || u.t > 25) {
          const a = Math.random() * 6.283, rr = Math.random() * r;
          const i = clamp(Math.round((c.x + Math.cos(a) * rr) / L.PX), 0, L.NBX), j = clamp(Math.round((c.z + Math.sin(a) * rr) / L.PZ), 0, L.NBZ);
          u.searchPt = Math.random() < 0.5 ? { x: L.aveX(i), z: c.z + Math.sin(a) * rr } : { x: c.x + Math.cos(a) * rr, z: L.stZ(j) };
          u.t = 0;
        }
        u.driver.ram = false; u.driver.arrive = 8; u.driver.goto(u.searchPt.x, u.searchPt.z, 16);
        if (!P.car && Math.hypot(car.x - c.x, car.z - c.z) < 25 && u.t > 3 && Math.random() < 0.01) this.deploy(u, 'search');
        break;
      }
      case 'onfoot': {
        const alive = u.crew.filter(c => c.ped && !c.ped.dead && c.ped.state !== 'down');
        if (!alive.length) { this.unitLeave(u); break; }
        // player drove off → crew back to car and pursue
        if (this.level >= 2 && P.car && dP > 30 && !car.dead) for (const c of alive) if (c.ped.state !== 'return') c.ped.setState('return');
        if (alive.every(c => c.ped.state === 'return' && Math.hypot(c.ped.x - car.x, c.ped.z - car.z) < 2.8)) {
          for (const c of alive) { g.removePed(c.ped); c.ped = null; }
          if (this.level > 0) { u.state = this.level >= 2 ? 'pursue' : 'respond'; } else { u.state = 'leave'; u.t = 0; }
        }
        break;
      }
      case 'leave': {
        car.siren = false;
        const crewOut = u.crew.filter(c => c.ped && !c.ped.dead);
        for (const c of crewOut) { if (c.ped.state !== 'return') c.ped.setState('return'); if (Math.hypot(c.ped.x - car.x, c.ped.z - car.z) < 2.8) { g.removePed(c.ped); c.ped = null; } }
        if (crewOut.length && u.t < 25) { u.driver?.stop(); break; }
        for (const c of crewOut) if (c.ped) { g.removePed(c.ped); c.ped = null; }
        if (!u.awayPt) { const a = Math.atan2(car.z - P.pos.z, car.x - P.pos.x); u.awayPt = { x: clamp(car.x + Math.cos(a) * 300, 0, L.aveX(L.NBX)), z: clamp(car.z + Math.sin(a) * 300, 0, L.stZ(L.NBZ)) }; }
        if (u.driver && !car.dead) u.driver.goto(u.awayPt.x, u.awayPt.z, 16);
        if ((dP > 200 && !g.inView(car.x, car.z, 4)) || (car.dead && dP > 120)) { g.removeVehicle(car); u.remove = true; }
        break;
      }
    }
    if (u.driver && u.state !== 'patrol') u.driver.update(dt, g);
  }

  // Vehicle pursuit tactics: PIT from the rear quarter at CONTAINMENT+, box-in when the suspect slows.
  pursueCar(u, pc) {
    const g = this.g, car = u.car;
    const fx = Math.sin(pc.h), fz = Math.cos(pc.h), lx = Math.cos(pc.h), lz = -Math.sin(pc.h);
    const rx = car.x - pc.x, rz = car.z - pc.z, along = rx * fx + rz * fz, lat = rx * lx + rz * lz;
    const ps = pc.speed;
    u.driver.arrive = 0; u.pit = false;
    const ufx = Math.sin(car.h), ufz = Math.cos(car.h), facing = ufx * fx + ufz * fz;
    if (this.level < 4 && ps > 6 && along > 3 && facing < -0.2) { // oncoming: pull to the kerb side, let him pass, swing in behind
      const side = lat >= 0 ? 1 : -1;
      u.driver.ram = false; u.driver.arrive = 0;
      u.driver.goto(car.x + lx * side * 5 + ufx * 10, car.z + lz * side * 5 + ufz * 10, Math.min(12, along * 0.3 + 4));
      u.tactic = 'yield'; return;
    }
    u.tactic = 'chase';
    if (this.level >= 3 && ps > 9 && along < -1 && along > -18 && Math.abs(lat) < 6 && g.time > (u.pitCd || 0)) {
      const s = u.pitSide || (u.pitSide = lat >= 0.3 ? 1 : lat <= -0.3 ? -1 : (Math.random() < 0.5 ? 1 : -1));
      u.pit = true; u.driver.ram = true; u.tactic = 'pit';
      // phase 1: swing out beside the rear quarter (never park on the bumper); phase 2: steer the nose into it
      const out = Math.abs(lat) < pc.halfW * 1.7 && along > -9;
      const latT = out ? s * (pc.halfW * 2 + 1.4) : s * pc.halfW * 0.5, alT = out ? -pc.halfL * 1.4 : -pc.halfL * 0.45;
      u.driver.goto(pc.x + fx * alT + lx * latT + pc.vx * 0.35, pc.z + fz * alT + lz * latT + pc.vz * 0.35, Math.max(ps + (out ? 3 : 6), 20));
      return;
    }
    if (ps < 9) {
      const rank = Math.max(0, this.pursuers.indexOf(u));
      const slots = [[8, 0], [0, 3.8], [-7.5, 0], [0, -3.8]];
      const [sf, sl] = slots[rank % 4];
      u.driver.ram = false; u.driver.arrive = 1;
      u.driver.goto(pc.x + fx * sf + lx * sl, pc.z + fz * sf + lz * sl, 24);
      return;
    }
    u.driver.ram = this.level >= 3;
    u.driver.goto(pc.x + pc.vx * 0.6, pc.z + pc.vz * 0.6, 40);
  }
  onPit(u, pc) { // called by Game.collidePair when a PIT-ing unit touches the player's car
    const g = this.g;
    u.pitCd = g.time + 7; u.pit = false; u.pitSide = 0; this.stats.pits++; pc.spinT = 1.3;
    const lat = (u.car.x - pc.x) * Math.cos(pc.h) + (u.car.z - pc.z) * -Math.sin(pc.h);
    pc.w += (lat >= 0 ? -1 : 1) * 3.6;
    const sx = Math.cos(pc.h) * (lat >= 0 ? -1 : 1), sz = -Math.sin(pc.h) * (lat >= 0 ? -1 : 1);
    pc.vx += sx * 4; pc.vz += sz * 4; pc.vx *= 0.8; pc.vz *= 0.8;
    g.camShake(0.9); g.hud.radio('UNIT ' + (20 + u.id), 'PIT! PIT! Suspect vehicle is spinning out!', 'alert');
  }
  // Busting Danny in his car: cops covering a stopped car order him out; boxed in, they pull him out.
  updateCarBust(dt) {
    const g = this.g, P = g.player, pc = P.car;
    const was = this.carBust; this.carBust = false;
    if (!pc || g.over || this.level < 2 || this.level > 3 || pc.speed > 1.5) { P.carBustProgress = Math.max(0, (P.carBustProgress || 0) - dt * 0.6); return; }
    const near = this.allCops.filter(c => !c.dead && c.state === 'arrest' && Math.hypot(c.x - P.pos.x, c.z - P.pos.z) < 7.5);
    if (!near.length) { P.carBustProgress = Math.max(0, (P.carBustProgress || 0) - dt * 0.6); return; }
    this.carBust = true;
    const boxed = near.length >= 2 || this.units.some(u => u.car !== pc && !u.car.removed && Math.hypot(u.car.x - pc.x, u.car.z - pc.z) < 11);
    P.carBustProgress = (P.carBustProgress || 0) + dt / (boxed ? 4 : 7);
    if (!was || g.time - (this.orderT || -9) > 4) { this.orderT = g.time; near[0].sayLine(pick(['OUT OF THE CAR! NOW!', 'Hands on the wheel!', 'Step out of the vehicle, Quiñones!', 'Engine off! Show me your hands!']), 3); }
    if (P.carBustProgress >= 1) { P.carBustProgress = 0; this.stats.carBusts++; P.toggleCar(true); g.hud.subtitle('NYMP', 'They drag Danny out of the car and onto the hood.'); g.busted(); }
  }
  // Roadblocks at CONTAINMENT+: RMPs parked across the road a few blocks ahead, never placed in view.
  updateRoadblocks(dt) {
    const g = this.g, P = g.player.pos;
    for (let k = this.roadblocks.length - 1; k >= 0; k--) {
      const rb = this.roadblocks[k];
      const far = Math.hypot(rb.x - P.x, rb.z - P.z) > 420 && !g.inView(rb.x, rb.z, 10);
      if (far || (this.level < 3 && !g.inView(rb.x, rb.z, 10))) this.removeRoadblock(rb);
    }
    if (this.level < 3) return;
    this.rbT -= dt; if (this.rbT > 0) return; this.rbT = 5;
    if (this.roadblocks.length >= (this.level >= 4 ? 3 : 2)) return;
    this.spawnRoadblock();
  }
  spawnRoadblock() {
    const g = this.g, P = g.player, pc = P.car;
    const h = pc ? (pc.speed > 2 ? Math.atan2(pc.vx, pc.vz) : pc.h) : P.yaw;
    const fx = Math.sin(h), fz = Math.cos(h), alongAve = Math.abs(fz) >= Math.abs(fx);
    const i = clamp(Math.round(P.pos.x / L.PX), 0, L.NBX), j = clamp(Math.round(P.pos.z / L.PZ), 0, L.NBZ);
    for (const k of [6, 5, 7, 4, 3, 2]) { // far enough down a straight avenue to sit inside the fog, never popping in view
      let x, z, carH, across;
      if (alongAve) { const jj = j + Math.sign(fz || 1) * k; if (jj < 0 || jj > L.NBZ) continue; x = L.aveX(i); z = L.stZ(jj) - Math.sign(fz || 1) * (L.SWD / 2 + 4); carH = Math.PI / 2; across = [1, 0]; }
      else { const ii = i + Math.sign(fx || 1) * k; if (ii < 0 || ii > L.NBX) continue; z = L.stZ(j); x = L.aveX(ii) - Math.sign(fx || 1) * (L.AW / 2 + 4); carH = 0; across = [0, 1]; }
      if (this.roadblocks.some(rb => Math.hypot(rb.x - x, rb.z - z) < 30)) continue;
      const dd = Math.hypot(x - P.pos.x, z - P.pos.z);
      if (g.inView(x, z, 12) || dd < 110 || dd > 340) continue; // crosstown blocks are 104 m: only 2–3 ahead fit
      const half = alongAve ? L.AW / 2 : L.SWD / 2;
      const offs = this.level >= 4 ? [-half + 3.2, 0, half - 3.2] : [-half * 0.42, half * 0.42];
      const cars = offs.map((o, n) => {
        const car = new Vehicle(n === 1 && this.level >= 4 ? 'van' : 'police', this.level >= 4 && n === 1 ? '#1d2b4f' : '#fff', g.era, g.T);
        car.setPose(x + across[0] * o, z + across[1] * o, carH + (n % 2 ? Math.PI : 0) + rand(-0.12, 0.12));
        car.mode = 'parked'; car.driver = 'cop'; car.siren = true; car.roadblock = true; car.keep = true;
        g.scene.add(car.mesh); g.vehicles.push(car); return car;
      });
      const u = { id: ++UID, car: cars[0], cars, driver: null, crew: [], state: 'roadblock', t: 0 };
      for (const car of cars) car.unit = u;
      const back = alongAve ? [0, -Math.sign(fz || 1) * -3] : [-Math.sign(fx || 1) * -3, 0];
      for (const o of [-half * 0.25, half * 0.25]) {
        const c = this.makeCop(x + across[0] * o + back[0], z + across[1] * o + back[1]);
        c.unit = u; c.human.showGun(true); c.setState('hold'); c.post = { x: c.x, z: c.z }; u.crew.push({ ped: c });
      }
      const rb = { x, z, u }; u.rb = rb; this.roadblocks.push(rb); this.units.push(u); this.stats.roadblocks++;
      g.hud.radio('CENTRAL', `Roadblock in place, ${L.locationName(x, z)}. Units hold the line.`, 'alert');
      return rb;
    }
    return null;
  }
  removeRoadblock(rb) {
    const g = this.g;
    for (const c of rb.u.crew) if (c.ped) g.removePed(c.ped);
    for (const car of rb.u.cars) if (car !== g.player.car) g.removeVehicle(car);
    rb.u.remove = true;
    this.roadblocks.splice(this.roadblocks.indexOf(rb), 1);
  }

  copThink(c, dt) {
    const g = this.g, P = g.player;
    c.stateT -= dt;
    const d = Math.hypot(c.x - P.pos.x, c.z - P.pos.z);
    const hostile = this.level >= 2 || (P.rep.rogue >= 100 && this.level >= 1);
    // felony stop: a stopped car at CONTAINMENT and no shots fired → guns drawn, order him out (shooting is for HUNT+ or a fight)
    const felony = !!P.car && P.car.speed < 2 && this.level <= 3 && g.time - this.firedAtCopsT >= 20;
    if (c.flags.staggerT > 0) { c.flags.staggerT -= dt; c.anim = 'stagger'; c.speed = 0; c.vx = c.vz = 0; return; }
    switch (c.state) {
      case 'beat': walkRing(c, dt, g); c.anim = c.speed > 0.1 ? 'walk' : 'idle'; c.animSpeed = c.speed; c.human.showGun(false);
        if (c.seesPlayer && d < 6 && P.speed < 0.5 && !this.level && Math.random() < dt * 0.3) c.sayLine(pick(['Detective.', "How ya doin', Danny.", 'Hot one today.']));
        break;
      case 'investigate': {
        const tgt = this.incident || { x: P.pos.x, z: P.pos.z };
        c.human.showGun(false);
        if (!c.invPt || Math.hypot(c.x - c.invPt.x, c.z - c.invPt.z) < 1.5) {
          if (c.invPt && c.stateT > -3) { c.anim = 'idle'; c.speed = 0; c.vx = c.vz = 0; break; }
          c.invPt = safePoint(tgt.x + rand(-12, 12), tgt.z + rand(-12, 12)); c.stateT = 0;
        }
        steerTo(c, c.invPt.x, c.invPt.z, 1.6, dt); c.anim = 'walk'; c.animSpeed = c.speed;
        if (hostile) c.setState(c.seesPlayer ? 'chase' : 'search');
        break;
      }
      case 'search': {
        c.human.showGun(true);
        if (!hostile) { c.setState('return'); break; }
        if (c.seesPlayer) { c.setState('chase'); c.sayLine(pick(['There he is!', 'Got him! Over here!', 'Suspect spotted!'])); break; }
        const ls = this.lastSeen || P.pos;
        if (!c.searchPt || Math.hypot(c.x - c.searchPt.x, c.z - c.searchPt.z) < 1.5) {
          const r = Math.min(this.searchRadius * 0.5, 40);
          c.searchPt = safePoint(ls.x + rand(-r, r), ls.z + rand(-r, r)); c.lookT = rand(1, 3);
        }
        if (c.lookT > 0 && Math.hypot(c.x - c.searchPt.x, c.z - c.searchPt.z) < 3) { c.lookT -= dt; c.h += dt * 1.5; c.anim = 'aim'; c.speed = 0; c.vx = c.vz = 0; break; }
        steerTo(c, c.searchPt.x, c.searchPt.z, 3.4, dt); c.anim = 'run'; c.animSpeed = c.speed;
        break;
      }
      case 'chase': {
        c.human.showGun(true);
        if (!hostile) { c.setState('return'); break; }
        if (!c.seesPlayer && !this.seen) { c.setState('search'); break; }
        const shoot = (this.level >= 3 && !felony) || g.time - this.firedAtCopsT < 20 || (P.weaponOut && P.aimingAtCop && this.level >= 2);
        if (shoot && d < 38 && c.seesPlayer) { c.setState('shoot'); break; }
        if (d < 9 && (!P.car || P.car.speed < 2) && (this.level <= 2 || felony)) { c.setState('arrest'); c.sayLine(pick(['Freeze! Hands where I can see em!', 'On the ground! NOW!', "Don't move, Quiñones!"])); break; }
        steerTo(c, P.pos.x, P.pos.z, 6.3, dt); c.anim = 'run'; c.animSpeed = c.speed;
        break;
      }
      case 'arrest': {
        c.human.showGun(true);
        if (!hostile) { c.setState('return'); break; }
        faceTo(c, P.pos.x, P.pos.z, dt);
        if (d > 1.6) { steerTo(c, P.pos.x, P.pos.z, 2.0, dt); c.anim = 'aim'; c.animSpeed = c.speed; } else { c.speed = 0; c.vx = c.vz = 0; c.anim = 'aim'; }
        if (d > 12 || (P.car && P.car.speed > 3)) c.setState('chase');
        if (P.surrendering && d < 3) { P.bustProgress = (P.bustProgress || 0) + dt / 2.5; if (P.bustProgress >= 1) g.busted(); }
        if (((this.level >= 3 && !felony) || g.time - this.firedAtCopsT < 20) && c.seesPlayer) c.setState('shoot');
        break;
      }
      case 'shoot': {
        c.human.showGun(true);
        if (!hostile) { c.setState('return'); break; }
        faceTo(c, P.pos.x, P.pos.z, dt); c.anim = 'aim'; c.speed = 0; c.vx = c.vz = 0;
        c.attackT = (c.attackT || rand(0.4, 1)) - dt;
        if (!c.seesPlayer || d > 45 || (felony && !c.post)) { c.setState(c.post ? 'hold' : 'chase'); break; }
        if (d > 25) { steerTo(c, P.pos.x, P.pos.z, 2.2, dt); c.animSpeed = c.speed; }
        if (c.attackT <= 0) { c.attackT = rand(0.55, 1.2) / (this.level >= 4 ? 1.6 : 1); g.combat.npcShoot(c, P, this.level >= 4 ? 0.55 : 0.42); }
        break;
      }
      case 'hold': { // roadblock officer: hold position behind the cars, weapon on the approach
        c.human.showGun(true); c.speed = 0; c.vx = c.vz = 0; c.anim = 'aim';
        if (c.post && Math.hypot(c.x - c.post.x, c.z - c.post.z) > 1) { steerTo(c, c.post.x, c.post.z, 2.5, dt); c.anim = 'run'; c.animSpeed = c.speed; }
        faceTo(c, P.pos.x, P.pos.z, dt);
        if (!hostile) break;
        if (c.seesPlayer && d < 40 && ((this.level >= 3 && !felony) || P.car === null)) c.setState('shoot');
        if (!P.car && d < 9) c.setState('arrest');
        break;
      }
      case 'return': {
        c.human.showGun(false);
        if (c.unit && !c.unit.car.dead && !c.unit.remove) { steerTo(c, c.unit.car.x, c.unit.car.z, 2.2, dt); c.anim = 'walk'; c.animSpeed = c.speed; }
        else { rejoinRoutine(c); c.unit = null; if (!this.beat.includes(c)) this.beat.push(c); }
        break;
      }
      case 'down': c.anim = 'down'; c.speed = 0; c.vx = c.vz = 0; if (c.stateT <= 0) { c.health = 60; c.setState(hostile ? 'chase' : 'return'); } break;
      case 'dead': c.anim = 'dead'; c.speed = 0; c.vx = c.vz = 0; break;
      default: rejoinRoutine(c);
    }
  }
}

function safePoint(x, z) {
  for (let k = 0; k < 6; k++) { if (!L.isSolid(x, z) && !L.isWater(x, z)) return { x, z }; x += rand(-6, 6); z += rand(-6, 6); }
  const bx = Math.round(x / L.PX) * L.PX; return { x: bx, z };
}
