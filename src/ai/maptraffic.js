// Ambient traffic for the real-map world (src/world/osmworld.js): cars follow lane polylines offset from the
// real street centre lines, chain onto connecting lanes at way ends, follow each other and stop for people.
// Same interface as Traffic (cars, density, update) so the rest of the game can treat them alike.
import * as L from '../world/layout.js';
import { Vehicle, randomCivType, civColor } from '../entities/vehicle.js';
import { clamp, rand, pick } from '../core/util.js';

export class MapTraffic {
  constructor(game, world) { this.game = game; this.w = world; this.cars = []; this.parked = []; this.density = 1; this.spawnT = 0; this.parkT = 0; }
  // cars parked along the curbs near the player (kept separate from moving traffic; the player can take one)
  park(px, pz, rmin, rmax) {
    const W = this.w, g = this.game;
    for (let k = 0; k < 8; k++) {
      const a = Math.random() * 6.283, r = rand(rmin, rmax), hit = W.nearSeg(px + Math.cos(a) * r, pz + Math.sin(a) * r, 25, s => !s.road.svc && s.hw >= 4 && s.len > 14);
      if (!hit) continue;
      const s = hit.s, q = rand(5, s.len - 5), side = Math.random() < 0.5 ? -1 : 1, o = s.hw - 1.25;
      const x = s.ax + s.dx * q - s.dz * side * o, z = s.az + s.dz * q + s.dx * side * o;
      if (W.roadDepth(x, z, s.road) > -1.5 || g.nearCars(x, z, 6).length) continue;
      if (g.inView(x, z, 3) && Math.hypot(x - px, z - pz) > 30 && g.time > 2) continue;
      const type = Math.random() < 0.08 ? 'taxi' : randomCivType(g.era);
      const car = new Vehicle(type, civColor(type, g.era), g.era, g.T);
      const fwd = s.road.o ? 1 : side; // two-way: park facing the traffic flow of that side
      car.setPose(x, z, Math.atan2(s.dx * fwd, s.dz * fwd)); car.mode = 'parked';
      g.scene.add(car.mesh); g.vehicles.push(car); this.parked.push(car);
      return car;
    }
    return null;
  }
  get target() { return Math.round(22 * this.density); }
  spawn(px, pz, rmin, rmax, forceType = null) {
    const W = this.w, g = this.game;
    for (let k = 0; k < 10; k++) {
      const lane = pick(W.carLanes); if (!lane || lane.len < 20) continue;
      const s = rand(5, lane.len - 5), [x, z, dx, dz] = W.lanePt(lane, s);
      const d = Math.hypot(x - px, z - pz); if (d < rmin || d > rmax) continue;
      const B = W.bounds; if (x < B.x0 + 5 || x > B.x1 - 5 || z < B.z0 + 5 || z > B.z1 - 5) continue;
      if (g.nearCars(x, z, 9).length) continue;
      const type = forceType || (Math.random() < 0.18 ? 'taxi' : randomCivType(g.era));
      const car = new Vehicle(type, type === 'police' ? '#fff' : civColor(type, g.era), g.era, g.T);
      g.scene.add(car.mesh); g.vehicles.push(car);
      car.mode = 'lane'; car.driver = 'ai';
      car.ai = { lane, s, speed: lane.road.comm ? 7 : 5, cruise: lane.road.comm ? rand(9, 12) : rand(6, 8.5), honkT: 0, path: null };
      car.setPose(x, z, Math.atan2(dx, dz));
      this.cars.push(car);
      return car;
    }
    return null;
  }
  update(dt) {
    const g = this.game, P = g.player.pos;
    this.spawnT -= dt;
    if (this.spawnT <= 0 && this.cars.length < this.target) {
      this.spawnT = 0.15;
      const initial = g.time < 2 || g.respawnBurst > 0;
      this.spawn(P.x, P.z, initial ? 25 : 120, initial ? 180 : 220);
    }
    this.parkT -= dt;
    if (this.parkT <= 0 && this.parked.length < Math.round(16 * this.density)) { this.parkT = 0.2; this.park(P.x, P.z, g.time < 2 || g.respawnBurst > 0 ? 8 : 90, 150); }
    for (let k = this.parked.length - 1; k >= 0; k--) {
      const c = this.parked[k];
      if (c.removed || c.driver === 'player' || c.keep) { this.parked.splice(k, 1); continue; }
      if (Math.hypot(c.x - P.x, c.z - P.z) > 220 && !g.inView(c.x, c.z, 4)) { g.removeVehicle(c); this.parked.splice(k, 1); }
    }
    for (let k = this.cars.length - 1; k >= 0; k--) {
      const c = this.cars[k];
      if (c.driver === 'player' || c.keep) { this.cars.splice(k, 1); continue; }
      const d = Math.hypot(c.x - P.x, c.z - P.z);
      if (d > 260 && !g.inView(c.x, c.z, 4)) { g.removeVehicle(c); continue; }
      if (c.mode === 'lane') this.drive(c, dt);
      else if (c.mode === 'physics') { c.throttle = 0; c.brake = 0.6; c.steer = 0; }
    }
  }
  drive(c, dt) {
    const g = this.game, ai = c.ai, W = this.w;
    let target = ai.cruise;
    const fx = Math.sin(c.h), fz = Math.cos(c.h);
    // slow for the end of the lane (turn) and for anything ahead
    const rem = ai.lane.len - ai.s;
    if (rem < 18) target = Math.min(target, 4 + rem * 0.3);
    let honk = false;
    for (const o of g.nearCars(c.x + fx * 12, c.z + fz * 12, 14)) {
      if (o === c) continue;
      const ox = o.x - c.x, oz = o.z - c.z, f = ox * fx + oz * fz;
      if (f <= 0 || Math.abs(ox * fz - oz * fx) > 2.0) continue;
      const gap = f - c.halfL - o.halfL, os = o.mode === 'lane' ? o.ai.speed : Math.max(0, o.fwdSpeed || 0);
      target = Math.min(target, Math.max(0, Math.min(os + (gap - 3) * 0.9, (gap - 2.5) * 1.4)));
      if (o.driver === 'player' && gap < 6 && ai.speed < 1) honk = true;
    }
    for (const p of g.nearPeds(c.x + fx * 7, c.z + fz * 7, 6)) {
      const ox = p.x - c.x, oz = p.z - c.z, f = ox * fx + oz * fz;
      if (f <= 0 || Math.abs(ox * fz - oz * fx) > 1.7 || p.dead) continue;
      target = Math.min(target, Math.max(0, (f - c.halfL - 2) * 1.2)); if (f < 9) honk = true;
    }
    if (!g.player.car) {
      const ox = g.player.pos.x - c.x, oz = g.player.pos.z - c.z, f = ox * fx + oz * fz;
      if (f > 0 && f < 14 && Math.abs(ox * fz - oz * fx) < 1.8) { target = Math.min(target, Math.max(0, (f - c.halfL - 2) * 1.2)); if (f < 10) honk = true; }
    }
    for (const u of g.police.sirenCars || []) {
      const ox = u.x - c.x, oz = u.z - c.z, f = ox * fx + oz * fz;
      if (f < 0 && f > -30 && Math.abs(ox * fz - oz * fx) < 4) target = Math.min(target, 3);
    }
    ai.honkT -= dt;
    if (honk && ai.honkT <= 0) { ai.honkT = rand(1.5, 4); g.audio.honk(c.x, c.z, rand(0.2, 0.6)); }
    ai.speed += clamp(target - ai.speed, -9 * dt, 3 * dt); ai.speed = Math.max(0, ai.speed);
    // advance along the lane; at the end, blend onto a connecting lane
    if (ai.turn) {
      const T = ai.turn; T.t += ai.speed * dt / T.len;
      const b = (t) => { const u = 1 - t; return [u * u * T.p0[0] + 2 * u * t * T.p1[0] + t * t * T.p2[0], u * u * T.p0[1] + 2 * u * t * T.p1[1] + t * t * T.p2[1]]; };
      if (T.t >= 1) { ai.lane = T.next; ai.s = T.s; ai.turn = null; }
      else { const [x, z] = b(T.t), [x2, z2] = b(Math.min(1, T.t + 0.03)); c.x = x; c.z = z; c.h = Math.atan2(x2 - x, z2 - z); }
    }
    if (!ai.turn) {
      ai.s += ai.speed * dt;
      if (ai.s >= ai.lane.len) {
        const nx = ai.lane.next.filter(l => !(l.road === ai.lane.road && !l.road.o && Math.hypot(l.pts[0][0] - ai.lane.pts[ai.lane.pts.length - 1][0], l.pts[0][1] - ai.lane.pts[ai.lane.pts.length - 1][1]) < 2 * l.road.hw + 1));
        const opts = nx.length ? nx : ai.lane.next;
        if (!opts.length) { g.removeVehicle(c); return; }
        const n = pick(opts), [ex, ez, edx, edz] = W.lanePt(ai.lane, ai.lane.len), s2 = Math.min(6, n.len), [sx, sz, sdx, sdz] = W.lanePt(n, s2);
        // control point: intersection of the two headings (fallback: midpoint)
        const den = edx * sdz - edz * sdx; let p1 = [(ex + sx) / 2, (ez + sz) / 2];
        if (Math.abs(den) > 0.2) { const t = ((sx - ex) * sdz - (sz - ez) * sdx) / den; if (t > 0 && t < 30) p1 = [ex + edx * t, ez + edz * t]; }
        ai.turn = { p0: [ex, ez], p1, p2: [sx, sz], t: 0, len: Math.max(2, Math.hypot(p1[0] - ex, p1[1] - ez) + Math.hypot(sx - p1[0], sz - p1[1])), next: n, s: s2 };
      } else {
        const [x, z] = W.lanePt(ai.lane, ai.s), [x2, z2] = W.lanePt(ai.lane, Math.min(ai.lane.len, ai.s + 3));
        c.x = x; c.z = z; if (Math.hypot(x2 - x, z2 - z) > 0.3) c.h = Math.atan2(x2 - x, z2 - z);
      }
    }
    c.vx = Math.sin(c.h) * ai.speed; c.vz = Math.cos(c.h) * ai.speed;
    c.steer = 0; c.brake = target < ai.speed - 0.5 ? 1 : 0; c.throttle = 0;
  }
}
