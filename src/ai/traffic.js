// Lane-following traffic on one-way Manhattan grid with signals, car-following, turns, honks.
import * as L from '../world/layout.js';
import { Vehicle, randomCivType, civColor } from '../entities/vehicle.js';
import { clamp, rand, pick } from '../core/util.js';

function headingFor(axis, dir) { return axis === 'ave' ? (dir > 0 ? 0 : Math.PI) : (dir > 0 ? Math.PI / 2 : -Math.PI / 2); }
function lanePos(a) {
  return a.axis === 'ave' ? [L.aveX(a.idx) + a.lane, a.s] : [a.s, L.stZ(a.idx) + a.lane];
}
function bez(p0, p1, p2, t) { const u = 1 - t; return [u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0], u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1]]; }

export class Traffic {
  constructor(game) { this.game = game; this.cars = []; this.density = 1; this.spawnT = 0; }
  get target() { return Math.round(34 * this.density); }
  makeCar(type) {
    const g = this.game;
    const car = new Vehicle(type, civColor(type, g.era), g.era, g.T);
    g.scene.add(car.mesh); g.vehicles.push(car);
    return car;
  }
  spawnOnLane(car, ai) {
    car.ai = ai; car.mode = 'lane'; car.driver = car.driver || 'ai';
    const [x, z] = lanePos(ai);
    car.setPose(x, z, headingFor(ai.axis, ai.dir));
    car.vx = Math.sin(car.h) * ai.speed; car.vz = Math.cos(car.h) * ai.speed;
  }
  randomLane(px, pz, rmin, rmax) {
    for (let tries = 0; tries < 12; tries++) {
      const axis = Math.random() < 0.55 ? 'ave' : 'st';
      const a = Math.random() * Math.PI * 2, r = rand(rmin, rmax);
      const x = px + Math.cos(a) * r, z = pz + Math.sin(a) * r;
      let idx, dir, lane, s;
      if (axis === 'ave') { idx = clamp(Math.round(x / L.PX), 0, L.NBX); dir = L.aveDir(idx); lane = pick(L.AVE_LANES); s = clamp(z, 10, L.stZ(L.NBZ) - 10); }
      else { idx = clamp(Math.round(z / L.PZ), 0, L.NBZ); dir = L.stDir(idx); lane = pick(L.ST_LANES); s = clamp(x, 14, L.aveX(L.NBX) - 14); }
      const ai = { axis, idx, dir, lane, s, speed: 0, cruise: rand(9, 14), turn: null, committed: -1, honkT: 0 };
      const [lx, lz] = lanePos(ai);
      // avoid intersections and other cars
      const cross = axis === 'ave' ? Math.abs(((s % L.PZ) + L.PZ) % L.PZ - 0) : Math.abs(((s % L.PX) + L.PX) % L.PX);
      const crossHalf = axis === 'ave' ? L.SWD / 2 + 5 : L.AW / 2 + 5;
      const per = axis === 'ave' ? L.PZ : L.PX;
      if (cross < crossHalf || per - cross < crossHalf) continue;
      const d = Math.hypot(lx - px, lz - pz); if (d < rmin * 0.8) continue;
      if (this.game.nearCars(lx, lz, 9).length) continue;
      return ai;
    }
    return null;
  }
  update(dt) {
    const g = this.game, P = g.player.pos;
    // spawn / despawn
    this.spawnT -= dt;
    const laneCars = this.cars.filter(c => c.mode === 'lane');
    if (this.spawnT <= 0 && this.cars.length < this.target) {
      const initial = g.time < 2 || g.respawnBurst > 0;
      const ai = this.randomLane(P.x, P.z, initial ? 25 : 110, initial ? 200 : 210);
      this.spawnT = initial ? 0 : 0.15;
      if (ai && (initial || !g.inView(...lanePos(ai), 4))) {
        const car = this.makeCar(randomCivType(g.era));
        ai.speed = ai.cruise * 0.8; this.spawnOnLane(car, ai); this.cars.push(car);
      }
    }
    for (let k = this.cars.length - 1; k >= 0; k--) {
      const c = this.cars[k];
      const d = Math.hypot(c.x - P.x, c.z - P.z);
      if (c.driver === 'player' || c.keep) { this.cars.splice(k, 1); continue; } // stolen: no longer traffic
      if (d > 260 && !g.inView(c.x, c.z, 4)) { g.removeVehicle(c); this.cars.splice(k, 1); continue; }
      if (c.mode === 'lane') this.drive(c, dt);
      else if (c.mode === 'physics') this.wrecked(c, dt);
    }
    void laneCars;
  }
  wrecked(c, dt) {
    // knocked out of lane: coast to stop, honk, then try to rejoin
    c.throttle = 0; c.brake = 0.6; c.steer = 0; c.handbrake = false;
    c.recoverT = (c.recoverT || 0) + dt;
    if (c.speed < 0.5 && c.recoverT > 4 && c.health > 30 && c.driver === 'ai') {
      const ai = c.ai; if (!ai) return;
      const [lx, lz] = lanePos({ ...ai, s: ai.axis === 'ave' ? c.z : c.x });
      if (Math.hypot(lx - c.x, lz - c.z) < 2.5 && Math.abs(Math.sin(c.h - headingFor(ai.axis, ai.dir))) < 0.35 && Math.cos(c.h - headingFor(ai.axis, ai.dir)) > 0) {
        ai.s = ai.axis === 'ave' ? c.z : c.x; ai.turn = null; ai.speed = 0; c.mode = 'lane'; c.recoverT = 0;
      }
    }
  }
  drive(c, dt) {
    const g = this.game, ai = c.ai, t = g.time;
    let target = ai.cruise * (g.panic > 0 ? 1.35 : 1);
    const fx = Math.sin(c.h), fz = Math.cos(c.h);
    if (ai.turn) {
      target = Math.min(target, 6.5);
    } else {
      // upcoming intersection
      const per = ai.axis === 'ave' ? L.PZ : L.PX;
      const half = ai.axis === 'ave' ? L.SWD / 2 : L.AW / 2;
      const nIdx = ai.dir > 0 ? Math.floor((ai.s + half + 3.4) / per) + 1 : Math.ceil((ai.s - half - 3.4) / per) - 1;
      const max = ai.axis === 'ave' ? L.NBZ : L.NBX;
      const crossC = nIdx * per;
      const stopS = crossC - ai.dir * (half + 3.4);
      const dist = (stopS - ai.s) * ai.dir;
      const inBounds = nIdx >= 0 && nIdx <= max;
      if (inBounds && ai.committed !== nIdx) {
        const i = ai.axis === 'ave' ? ai.idx : nIdx, j = ai.axis === 'ave' ? nIdx : ai.idx;
        const st = L.lightState(i, j, ai.axis, t);
        const go = st === 'G' || (st === 'Y' && dist < ai.speed * 0.9);
        if (!go && dist > -0.5) target = Math.min(target, Math.sqrt(Math.max(0, 2 * 5.5 * (dist - 0.3))));
        if (go && dist < 1.5) { ai.committed = nIdx; this.maybeTurn(c, nIdx, max); }
      }
      if (!inBounds) { g.removeVehicle(c); this.cars.splice(this.cars.indexOf(c), 1); return; }
    }
    // car following / obstacles
    let honk = false;
    for (const o of g.nearCars(c.x + fx * 12, c.z + fz * 12, 14)) {
      if (o === c) continue;
      const ox = o.x - c.x, oz = o.z - c.z, f = ox * fx + oz * fz;
      if (f <= 0) continue;
      const side = Math.abs(ox * fz - oz * fx);
      if (side > 2.0) continue;
      const gap = f - c.halfL - o.halfL;
      const os = o.mode === 'lane' ? o.ai.speed : Math.max(0, o.fwdSpeed);
      target = Math.min(target, Math.max(0, Math.min(os + (gap - 3) * 0.9, (gap - 2.5) * 1.4)));
      if (o.driver === 'player' && gap < 6 && ai.speed < 1) honk = true;
    }
    // people in the road ahead
    for (const p of g.nearPeds(c.x + fx * 7, c.z + fz * 7, 6)) {
      const ox = p.x - c.x, oz = p.z - c.z, f = ox * fx + oz * fz;
      if (f <= 0 || Math.abs(ox * fz - oz * fx) > 1.7 || p.dead) continue;
      target = Math.min(target, Math.max(0, (f - c.halfL - 2) * 1.2));
      if (f < 9) honk = true;
    }
    if (!g.player.car) {
      const P = g.player.pos, ox = P.x - c.x, oz = P.z - c.z, f = ox * fx + oz * fz;
      if (f > 0 && f < 14 && Math.abs(ox * fz - oz * fx) < 1.8) { target = Math.min(target, Math.max(0, (f - c.halfL - 2) * 1.2)); if (f < 10) honk = true; }
    }
    // yield to sirens behind
    for (const u of g.police.sirenCars) {
      const ox = u.x - c.x, oz = u.z - c.z, f = ox * fx + oz * fz;
      if (f < 0 && f > -30 && Math.abs(ox * fz - oz * fx) < 4) target = Math.min(target, 3);
    }
    ai.honkT -= dt;
    if (honk && ai.honkT <= 0) { ai.honkT = rand(1.5, 4); g.audio.honk(c.x, c.z, rand(0.2, 0.6)); }
    ai.speed += clamp(target - ai.speed, -9 * dt, 3.2 * dt);
    ai.speed = Math.max(0, ai.speed);
    // advance
    if (ai.turn) {
      const T = ai.turn;
      T.t += ai.speed * dt / T.len;
      if (T.t >= 1) {
        Object.assign(ai, T.next); ai.turn = null; ai.committed = -1;
        const [x, z] = lanePos(ai); c.x = x; c.z = z; c.h = headingFor(ai.axis, ai.dir);
      } else {
        const [x, z] = bez(T.p0, T.p1, T.p2, T.t);
        const [x2, z2] = bez(T.p0, T.p1, T.p2, Math.min(1, T.t + 0.02));
        c.x = x; c.z = z; c.h = Math.atan2(x2 - x, z2 - z);
      }
    } else {
      ai.s += ai.dir * ai.speed * dt;
      const [x, z] = lanePos(ai); c.x = x; c.z = z;
    }
    c.vx = Math.sin(c.h) * ai.speed; c.vz = Math.cos(c.h) * ai.speed;
    c.steer = ai.turn ? (ai.turn.right ? -0.6 : 0.6) : 0;
    c.brake = target < ai.speed - 0.5 ? 1 : 0; c.throttle = 0;
  }
  maybeTurn(c, nIdx, max) {
    const ai = c.ai;
    const forced = nIdx === 0 || nIdx === max;
    if (!forced && Math.random() > 0.22) return;
    let next, corner, p2, right;
    if (ai.axis === 'ave') {
      const j = nIdx, sd = L.stDir(j);
      if ((sd > 0 && ai.idx >= L.NBX) || (sd < 0 && ai.idx <= 0)) return;
      const lane = pick(L.ST_LANES);
      corner = [L.aveX(ai.idx) + ai.lane, L.stZ(j) + lane];
      p2 = [L.aveX(ai.idx) + sd * (L.AW / 2 + 4), corner[1]];
      next = { axis: 'st', idx: j, dir: sd, lane, s: p2[0] };
      right = (ai.dir > 0 && sd < 0) || (ai.dir < 0 && sd > 0);
    } else {
      const i = nIdx, ad = L.aveDir(i);
      if ((ad > 0 && ai.idx >= L.NBZ) || (ad < 0 && ai.idx <= 0)) return;
      const lane = pick(L.AVE_LANES);
      corner = [L.aveX(i) + lane, L.stZ(ai.idx) + ai.lane];
      p2 = [corner[0], L.stZ(ai.idx) + ad * (L.SWD / 2 + 4)];
      next = { axis: 'ave', idx: i, dir: ad, lane, s: p2[1] };
      right = (ai.dir > 0 && ad > 0) || (ai.dir < 0 && ad < 0);
    }
    const p0 = lanePos(ai);
    let len = 0, prev = p0;
    for (let k = 1; k <= 8; k++) { const q = bez(p0, corner, p2, k / 8); len += Math.hypot(q[0] - prev[0], q[1] - prev[1]); prev = q; }
    ai.turn = { p0, p1: corner, p2, t: 0, len, next, right };
  }
}
