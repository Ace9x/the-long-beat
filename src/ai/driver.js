// Physics-car driver used by police units and fleeing suspects: grid routing + pursuit steering.
import * as L from '../world/layout.js';
import { clamp, angleWrap } from '../core/util.js';

export class Driver {
  constructor(car) {
    this.car = car; this.mode = 'stop'; this.target = { x: 0, z: 0 }; this.wps = []; this.replanT = 0;
    this.stuckT = 0; this.reverseT = 0; this.maxSpeed = 30; this.ram = false; this.arrive = 6;
    this.fleeFrom = null; this.lastNode = null;
  }
  goto(x, z, maxSpeed = 30) { this.mode = 'goto'; this.target.x = x; this.target.z = z; this.maxSpeed = maxSpeed; this.replanT = 0; }
  flee(from) { this.mode = 'flee'; this.fleeFrom = from; this.wps = []; this.maxSpeed = 38; }
  stop() { this.mode = 'stop'; }
  plan() {
    const c = this.car, t = this.target;
    const iC = Math.round(c.x / L.PX), jC = Math.round(c.z / L.PZ);
    const onAve = Math.abs(c.x - L.aveX(clamp(iC, 0, L.NBX))) < L.AW / 2 + 1;
    const onSt = Math.abs(c.z - L.stZ(clamp(jC, 0, L.NBZ))) < L.SWD / 2 + 1;
    const iT = clamp(Math.round(t.x / L.PX), 0, L.NBX), jT = clamp(Math.round(t.z / L.PZ), 0, L.NBZ);
    const i0 = clamp(iC, 0, L.NBX), j0 = clamp(jC, 0, L.NBZ);
    const wps = [];
    const along = Math.abs(Math.sin(c.h)) < 0.7 ? 'ave' : 'st'; // current heading axis
    if (onAve && (!onSt || along === 'ave')) {
      wps.push([L.aveX(i0), L.stZ(jT)]);
      wps.push([L.aveX(iT), L.stZ(jT)]);
    } else if (onSt) {
      wps.push([L.aveX(iT), L.stZ(j0)]);
      wps.push([L.aveX(iT), L.stZ(jT)]);
    } else {
      wps.push([L.aveX(i0), L.stZ(j0)]);
      wps.push([L.aveX(i0), L.stZ(jT)]);
      wps.push([L.aveX(iT), L.stZ(jT)]);
    }
    wps.push([t.x, t.z]);
    // drop waypoints we're basically on top of / behind
    this.wps = wps.filter((w, k) => k === wps.length - 1 || Math.hypot(w[0] - c.x, w[1] - c.z) > 4);
  }
  // Flee along the street grid: drive to the next intersection ahead on the current road, then pick a
  // neighbouring intersection (straight lines between adjacent nodes always follow a road).
  pickFleeNode() {
    const c = this.car, fx = Math.sin(c.h), fz = Math.cos(c.h);
    const i = clamp(Math.round(c.x / L.PX), 0, L.NBX), j = clamp(Math.round(c.z / L.PZ), 0, L.NBZ);
    const atNode = Math.abs(c.x - L.aveX(i)) < L.AW / 2 + 3 && Math.abs(c.z - L.stZ(j)) < L.SWD / 2 + 5;
    if (!atNode) {
      const onAve = Math.abs(c.x - L.aveX(i)) < L.AW / 2 + 1;
      if (onAve) { const jn = clamp(fz >= 0 ? Math.ceil(c.z / L.PZ) : Math.floor(c.z / L.PZ), 0, L.NBZ); this.wps = [[L.aveX(i), L.stZ(jn)]]; }
      else { const iN = clamp(fx >= 0 ? Math.ceil(c.x / L.PX) : Math.floor(c.x / L.PX), 0, L.NBX); this.wps = [[L.aveX(iN), L.stZ(j)]]; }
      return;
    }
    const opts = [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]].filter(([a, b]) => a >= 0 && b >= 0 && a <= L.NBX && b <= L.NBZ);
    let best = null, bs = -1e9;
    for (const [a, b] of opts) {
      const x = L.aveX(a), z = L.stZ(b);
      const dx = x - c.x, dz = z - c.z, dl = Math.hypot(dx, dz) || 1, fwd = (dx * fx + dz * fz) / dl;
      const f = this.fleeFrom;
      let s = f ? Math.hypot(x - f.x, z - f.z) * 0.6 : 0;
      s += fwd * 50; if (fwd < -0.5) s -= 200; // never U-turn unless boxed in
      s += Math.random() * 70;
      if (s > bs) { bs = s; best = [x, z]; }
    }
    this.wps = [best];
  }
  update(dt, world) {
    const c = this.car;
    if (c.dead || c.health <= 0) { c.throttle = 0; c.brake = 1; c.steer = 0; return; }
    if (this.mode === 'stop') { c.throttle = 0; c.brake = 1; c.handbrake = false; c.steer *= 0.9; return; }
    c.brake = 0;
    let tx, tz, direct = false;
    if (this.mode === 'goto') {
      this.replanT -= dt;
      const dT = Math.hypot(this.target.x - c.x, this.target.z - c.z);
      if (dT < 70 && L.hasLOS(c.x, c.z, this.target.x, this.target.z, 3)) { direct = true; tx = this.target.x; tz = this.target.z; }
      else {
        if (this.replanT <= 0 || !this.wps.length) { this.plan(); this.replanT = 1.5; }
        while (this.wps.length > 1 && Math.hypot(this.wps[0][0] - c.x, this.wps[0][1] - c.z) < 7) this.wps.shift();
        [tx, tz] = this.wps[0];
      }
    } else { // flee
      if (!this.wps.length || Math.hypot(this.wps[0][0] - c.x, this.wps[0][1] - c.z) < 8) this.pickFleeNode();
      [tx, tz] = this.wps[0];
    }
    const dx = tx - c.x, dz = tz - c.z, d = Math.hypot(dx, dz);
    const want = Math.atan2(dx, dz);
    let err = angleWrap(want - c.h);
    const sp = c.fwdSpeed;
    // reverse when stuck
    if (this.reverseT > 0) {
      this.reverseT -= dt; c.throttle = -1; c.steer = this.revSteer ?? (-Math.sign(err) || 1); c.handbrake = false; c.brake = 0; return;
    }
    if (Math.abs(sp) < 1.2 && Math.abs(c.throttle) > 0.5) this.stuckT += dt; else this.stuckT = Math.max(0, this.stuckT - dt);
    // progress watchdog: not getting closer while slow = wedged (against a pole, car, corner)
    this.progT = (this.progT || 0) + dt;
    if (this.progT > 2.5) {
      const noProgress = this.lastD !== undefined && this.lastD - d < 2 && d > this.arrive + 6 && c.speed < 3 && this.mode !== 'stop';
      this.lastD = d; this.progT = 0;
      if (noProgress) this.stuckT = 99;
    }
    if (this.stuckT > 1.4) {
      this.stuckT = 0; this.stuckEvents = (this.stuckEvents || 0) + 1;
      this.fails = (this.fails || []).filter(t => world && world.time - t < 20); if (world) this.fails.push(world.time);
      if (this.fails.length >= 3 && world && !world.inView(c.x, c.z, 4)) { this.recover(tx, tz); this.fails.length = 0; return; }
      // reverse away from whichever side is blocked
      const lb = this.probe(0.7, 4), rb = this.probe(-0.7, 4);
      this.revSteer = lb && !rb ? 1 : rb && !lb ? -1 : (-Math.sign(err) || 1);
      this.reverseT = 1.3; return;
    }
    c.steer = clamp(err * 2.2, -1, 1);
    // building look-ahead: steer toward open road before hitting a wall/corner
    if (sp > 3) {
      const look = 4 + sp * 0.35;
      if (this.probe(0, look) || this.probe(0.25, look * 0.8) || this.probe(-0.25, look * 0.8)) {
        const lFree = !this.probe(0.7, 7), rFree = !this.probe(-0.7, 7);
        if (lFree && !rFree) c.steer = 1; else if (rFree && !lFree) c.steer = -1;
        else if (!lFree && !rFree) { c.throttle = -1; c.steer = clamp(err * 2.2, -1, 1); return; }
        this.wallT = 0.4;
      }
    }
    if (this.wallT > 0) this.wallT -= dt;
    const sharp = Math.abs(err);
    let targetSpeed = this.maxSpeed;
    if (sharp > 0.5) targetSpeed = Math.min(targetSpeed, 9 + (1.2 - Math.min(1.2, sharp)) * 15);
    if (this.mode === 'goto' && direct && !this.ram) targetSpeed = Math.min(targetSpeed, Math.max(0, d - this.arrive) * 1.2);
    if (!direct && this.wps.length > 1 && d < 25) targetSpeed = Math.min(targetSpeed, 12 + d * 0.6); // slow into corners
    if (sp > targetSpeed + 2) { c.throttle = -0.6; } else c.throttle = sp < targetSpeed ? 1 : 0.1;
    if (sharp > 1.6 && sp > 3) { c.throttle = -1; } // way off, brake hard
    c.handbrake = sharp > 0.9 && sp > 14;
    // avoid obstacles directly ahead (cars)
    if (world) {
      const fx = Math.sin(c.h), fz = Math.cos(c.h);
      for (const o of world.nearCars(c.x + fx * 8, c.z + fz * 8, 7)) {
        if (o === c || (this.ram && o === world.player.car)) continue;
        const ox = o.x - c.x, oz = o.z - c.z, f = ox * fx + oz * fz;
        if (f > 0 && f < 14) { const side = ox * -fz + oz * fx; c.steer = clamp(c.steer + (side > 0 ? -0.6 : 0.6), -1, 1); }
      }
    }
  }
  probe(ang, d) { const c = this.car, a = c.h + ang; return L.isSolid(c.x + Math.sin(a) * d, c.z + Math.cos(a) * d); }
  // Out-of-view recovery (open-world staple): snap onto the nearest road axis, facing the goal.
  recover(tx, tz) {
    const c = this.car;
    const i = clamp(Math.round(c.x / L.PX), 0, L.NBX), j = clamp(Math.round(c.z / L.PZ), 0, L.NBZ);
    const dAve = Math.abs(c.x - L.aveX(i)), dSt = Math.abs(c.z - L.stZ(j));
    if (dAve < dSt) { c.x = L.aveX(i); c.h = tz > c.z ? 0 : Math.PI; } else { c.z = L.stZ(j); c.h = tx > c.x ? Math.PI / 2 : -Math.PI / 2; }
    c.vx = c.vz = 0; c.w = 0; this.reverseT = 0; this.recovered = (this.recovered || 0) + 1; this.wps = []; this.replanT = 0;
  }
  get arrived() { return Math.hypot(this.target.x - this.car.x, this.target.z - this.car.z) < this.arrive + 2; }
}
