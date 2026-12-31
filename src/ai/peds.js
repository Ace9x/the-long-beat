// Crowd pedestrians: sidewalk rings, crosswalks w/ walk signals, reactions, witnesses → payphones.
import * as L from '../world/layout.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mat } from '../render/registry.js';
import { Human, randomLook } from '../entities/human.js';
import { createHuman } from '../entities/humanModel.js';
import { clamp, rand, pick, angleWrap, dampAngle, dist } from '../core/util.js';

const INSET = 2.0;
function ring(bx, bz) {
  const r = L.blockRect(bx, bz);
  const x0 = r.x0 + INSET, x1 = r.x1 - INSET, z0 = r.z0 + INSET, z1 = r.z1 - INSET;
  const W = x1 - x0, H = z1 - z0;
  return { x0, x1, z0, z1, W, H, P: 2 * (W + H) };
}
function ringPos(R, t, off = 0) { // t along perimeter, NW→NE→SE→SW→NW; off = lateral (+ toward curb)
  t = ((t % R.P) + R.P) % R.P;
  if (t < R.W) return [R.x0 + t, R.z0 - off, 0];
  t -= R.W; if (t < R.H) return [R.x1 + off, R.z0 + t, 1];
  t -= R.H; if (t < R.W) return [R.x1 - t, R.z1 + off, 2];
  t -= R.W; return [R.x0 - off, R.z1 - t, 3];
}
const CORNER_T = (R) => [0, R.W, R.W + R.H, 2 * R.W + R.H];

// umbrellas (rain/snow): a few shared geometries, one per canopy colour, parented to the ped's root
let UMB = null;
function addUmbrella(p) {
  if (!UMB) {
    UMB = [[0.02, 0.02, 0.025], [0.02, 0.02, 0.025], [0.35, 0.05, 0.05], [0.05, 0.08, 0.22], [0.5, 0.42, 0.12]].map(c => {
      // origin = the hand: shaft up from the grip, canopy ~1.15 m above it, J-hook below
      const can = new THREE.ConeGeometry(0.58, 0.26, 10, 1, true); can.translate(0, 1.2, 0);
      const sh = new THREE.CylinderGeometry(0.012, 0.012, 1.25, 4); sh.translate(0, 0.5, 0);
      const g = mergeGeometries([can.toNonIndexed(), sh.toNonIndexed()]);
      const n = g.attributes.position.count, col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) col.set(i < can.toNonIndexed().attributes.position.count ? c : [0.1, 0.08, 0.06], i * 3);
      g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals();
      return g;
    });
  }
  const m = new THREE.Mesh(UMB[Math.floor(Math.random() * UMB.length)], mat('trim'));
  m.position.set(0.18, 0.95, 0.12); m.castShadow = false;
  p.human.root.add(m); p.umbrella = m;
}

let PID = 0;
export class Ped {
  constructor(game, look, role = 'civ') {
    this.id = ++PID; this.game = game; this.role = role;
    this.human = createHuman(look, role); this.look = look;
    game.scene.add(this.human.root);
    this.x = 0; this.z = 0; this.y = 0; this.h = 0; this.vx = 0; this.vz = 0; this.speed = 0;
    this.state = 'walk'; this.stateT = 0; this.health = 100; this.dead = false;
    this.p = { bravery: Math.random(), civic: Math.random(), curiosity: Math.random(), toughness: rand(0.2, 0.9) };
    this.morale = this.p.toughness;
    this.nav = null; this.goal = null; this.anim = 'idle'; this.animSpeed = 0;
    this.suspicion = 0; this.callT = 0; this.phone = null; this.report = null;
    this.flags = {}; this.armed = null; this.contraband = null;
    this.female = !!look.female; this.lastHitT = -10; this.say = null; this.sayT = 0;
    this.updateAcc = 0;
  }
  setState(s, t = 0) { this.state = s; this.stateT = t; }
  sayLine(text, dur = 2.5) { this.say = text; this.sayT = dur; }
  get alive() { return !this.dead; }
  get downed() { return this.dead || this.state === 'down' || this.state === 'cuffed' || this.state === 'arrested'; }
  hurt(dmg, from, lethal = true) {
    if (this.dead) return;
    this.health -= dmg; this.lastHitT = this.game.time;
    if (this.health <= 0) {
      if (lethal) { this.dead = true; this.setState('dead'); this.game.emit('death', { ped: this, from }); }
      else { this.health = 1; this.setState('down', rand(8, 14)); this.game.emit('knockout', { ped: this, from }); }
    } else if (this.state !== 'down') this.flags.staggerT = 0.4;
  }
}

export class Crowd {
  constructor(game) {
    this.game = game; this.peds = []; this.density = 1; this.spawnT = 0;
  }
  get target() { return Math.round((L.MAP ? 120 : 110) * this.density * (this.game.env ? this.game.env.pedScale : 1)); }
  spawnCiv(x, z, nav) {
    const look = randomLook('civ'); this.game.env?.dress(look); // season clothes, umbrella in the rain
    if ((this.game.env?.cur?.rain || 0) > 0.35) look.umbrella = true;
    const p = new Ped(this.game, look, 'civ');
    if (look.umbrella) addUmbrella(p);
    p.x = x; p.z = z; p.nav = nav; p.walkSpeed = rand(1.1, 1.6);
    this.peds.push(p); this.game.peds.push(p);
    return p;
  }
  randomSidewalkSpot(px, pz, rmin, rmax) {
    if (L.MAP) return L.MAP.sidewalkSpot(px, pz, rmin, rmax);
    for (let k = 0; k < 10; k++) {
      const a = Math.random() * 6.283, r = rand(rmin, rmax);
      const bx = Math.floor((px + Math.cos(a) * r) / L.PX), bz = Math.floor((pz + Math.sin(a) * r) / L.PZ);
      if (bx < 0 || bz < 0 || bx >= L.NBX || bz >= L.NBZ) continue;
      const R = ring(bx, bz), t = Math.random() * R.P, off = rand(-1.1, 1.1);
      const [x, z] = ringPos(R, t, off);
      const d = Math.hypot(x - px, z - pz); if (d < rmin * 0.7) continue;
      return { x, z, nav: { bx, bz, R, t, dir: Math.random() < 0.5 ? 1 : -1, off } };
    }
    return null;
  }
  update(dt) {
    const g = this.game, P = g.player.pos;
    this.spawnT -= dt;
    const civs = this.peds.length;
    if (this.spawnT <= 0 && civs < this.target) {
      this.spawnT = 0.05;
      const initial = g.time < 2 || g.respawnBurst > 0;
      const s = this.randomSidewalkSpot(P.x, P.z, initial ? 6 : 60, initial ? 85 : 105);
      if (s && (initial || !g.inView(s.x, s.z, 1.5) || Math.hypot(s.x - P.x, s.z - P.z) > 100)) this.spawnCiv(s.x, s.z, s.nav);
    }
    const hv = this._hv || (this._hv = new THREE.Vector3());
    for (let k = this.peds.length - 1; k >= 0; k--) {
      const p = this.peds[k];
      if (p.umbrella) { const hb = p.human.bones?.hand, root = p.human.root; // keep the grip in the right hand, shaft upright
        if (hb && root.visible) { root.updateMatrixWorld(); hb.getWorldPosition(hv); root.worldToLocal(hv); p.umbrella.position.set(hv.x, Math.max(hv.y, 0.85) + 0.02, hv.z); }
        const cam = g.camera.position; p.umbrella.visible = Math.hypot(p.x - cam.x, p.z - cam.z) > 3.4; }
      const d = Math.hypot(p.x - P.x, p.z - P.z);
      if (d > 135 && !p.flags.keep) { g.removePed(p); this.peds.splice(k, 1); continue; }
    }
  }
}

// ----- shared ped brain, used for civilians, perps and cops' locomotion --------------------------
export function steerTo(p, tx, tz, speed, dt, turn = 10) {
  const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
  if (d < 0.05) { p.speed = 0; return d; }
  const want = Math.atan2(dx, dz);
  p.h = dampAngle(p.h, want, turn, dt);
  const s = Math.min(speed, d / Math.max(dt, 1e-3));
  p.vx = Math.sin(want) * s; p.vz = Math.cos(want) * s; p.speed = s;
  return d;
}
export function moveAway(p, fx, fz, speed, dt) {
  let ax = p.x - fx, az = p.z - fz; const l = Math.hypot(ax, az) || 1; ax /= l; az /= l;
  // blocked ahead: run along whichever street axis is open, preferring the one that still leads away
  // (the old version could pick the walled axis and pin a fleeing perp against a storefront)
  if (L.isSolid(p.x + ax * 6, p.z + az * 6) || L.isSolid(p.x + ax * 2, p.z + az * 2)) {
    const sx = Math.sign(ax) || 1, sz = Math.sign(az) || 1;
    let best = null;
    for (const [x, z] of [[sx, 0], [0, sz], [0, -sz], [-sx, 0]]) {
      if (L.isSolid(p.x + x * 4, p.z + z * 4)) continue;
      const sc = x * ax + z * az; if (!best || sc > best.sc) best = { x, z, sc };
    }
    if (best) { ax = best.x; az = best.z; }
  }
  return steerTo(p, p.x + ax * 5, p.z + az * 5, speed, dt, 8);
}

export function walkRing(p, dt, g) {
  if (L.MAP) return L.MAP.walk(p, dt, steerTo);
  const n = p.nav; if (!n) return;
  if (!n.R) n.R = ring(n.bx, n.bz);
  const R = n.R, sp = p.walkSpeed || 1.3;
  // crossing / waiting
  if (n.cross) {
    const c = n.cross;
    if (c.wait) {
      const ok = L.walkSignal(c.i, c.j, c.along, g.time) || c.jaywalk;
      p.speed = 0; p.vx = p.vz = 0; p.h = dampAngle(p.h, Math.atan2(c.tx - p.x, c.tz - p.z), 6, dt);
      if (ok) c.wait = false;
      return;
    }
    const d = steerTo(p, c.tx, c.tz, sp * (c.jaywalk ? 1.6 : 1.15), dt);
    if (d < 0.4) { n.bx = c.bx; n.bz = c.bz; n.R = ring(c.bx, c.bz); n.t = c.t; n.cross = null; n.dir = Math.random() < 0.5 ? 1 : -1; }
    return;
  }
  if (n.pause > 0) { n.pause -= dt; p.speed = 0; p.vx = p.vz = 0; return; }
  const prevSeg = ringPos(R, n.t)[2];
  n.t += n.dir * sp * dt;
  const [x, z, seg] = ringPos(R, n.t, n.off);
  const dx = x - p.x, dz = z - p.z;
  p.h = dampAngle(p.h, Math.atan2(dx, dz), 8, dt);
  p.vx = dx / dt; p.vz = dz / dt; p.speed = sp;
  if (Math.hypot(dx, dz) > 3) { steerTo(p, x, z, sp * 1.5, dt); n.t -= n.dir * sp * dt; return; } // walk back onto ring
  if (seg !== prevSeg) {
    // reached a corner: maybe cross
    const corner = n.dir > 0 ? seg : prevSeg; // 0 NW,1 NE,2 SE,3 SW
    if (Math.random() < 0.45) {
      const opts = [];
      const cx = corner === 1 || corner === 2 ? 1 : 0, cz = corner === 2 || corner === 3 ? 1 : 0;
      // cross the avenue (move along x) to neighbour block
      const nbx = n.bx + (cx ? 1 : -1);
      if (nbx >= 0 && nbx < L.NBX) opts.push({ bx: nbx, bz: n.bz, along: 'x', corner: cx ? (cz ? 3 : 0) : (cz ? 2 : 1) });
      const nbz = n.bz + (cz ? 1 : -1);
      if (nbz >= 0 && nbz < L.NBZ) opts.push({ bx: n.bx, bz: nbz, along: 'z', corner: cz ? (cx ? 1 : 0) : (cx ? 2 : 3) });
      if (opts.length) {
        const o = pick(opts);
        const R2 = ring(o.bx, o.bz), t2 = CORNER_T(R2)[o.corner];
        const [tx, tz] = ringPos(R2, t2, 0);
        const i = n.bx + cx, j = n.bz + cz;
        n.cross = { bx: o.bx, bz: o.bz, t: t2, tx, tz, wait: true, i, j, along: o.along, jaywalk: Math.random() < 0.08 };
      }
    } else if (Math.random() < 0.08) n.pause = rand(2, 6);
  } else if (Math.random() < dt * 0.02) n.pause = rand(2, 7);
}
