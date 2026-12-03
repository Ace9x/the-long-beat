// Free patrol on the real-map world: walk the beat with Sgt. Mulcahy between real intersections on the
// commercial avenues. Stands in for the story-mission director (same interface as Missions) while the
// Midtown story missions stay on the grid map (?map=grid).
import { Ped } from '../ai/peds.js';
import { randomLook } from '../entities/human.js';
import { dampAngle, pick } from '../core/util.js';

const LINES = [
  'Mulcahy: "Every store on this strip knows your face by Friday. Make it a good one."',
  'Mulcahy: "Bodega on the corner had a stick-up last week. Kid with a starter pistol."',
  'Mulcahy: "Under the El you can\'t hear a thing when the train comes. Watch your back."',
  'Mulcahy: "Pawn shop on the avenue takes anything. Half of it walked out of someone\'s window."',
  'Mulcahy: "You want coffee, the diner gives it to us free. Pay anyway."',
];

export class MapBeat {
  constructor(game, world) {
    this.g = game; this.w = world; this.step = 'idle'; this.busy = false; this.allowsFire = false; this.marker = null; this.legs = 0; this.objective = '';
  }
  setObjective(t) { this.objective = t; this.g.hud.objective(t); }
  get(id) { void id; return null; }
  start() {
    const g = this.g; this.cleanup();
    this.step = 'beat'; this.legs = 0;
    const P = g.player.pos;
    // Sgt. Mulcahy: uniformed, walks with you
    const m = this.sarge = new Ped(g, randomLook('cop'), 'cop');
    m.x = P.x + 1.6; m.z = P.z - 1.2; m.h = g.player.yaw; m.walkSpeed = 1.4; m.flags.keep = true; m.name = 'Sgt. Mulcahy'; m.state = 'escort'; m.health = 300;
    g.peds.push(m);
    this.next();
  }
  next() {
    const W = this.w, P = this.g.player.pos;
    const opts = W.junctions.filter(j => [...j.roads].some(r => r.comm && r.label)).map(j => ({ j, d: Math.hypot(j.x - P.x, j.z - P.z) })).filter(o => o.d > 90 && o.d < 260);
    const o = opts.length ? pick(opts).j : pick(W.junctions);
    const names = [...o.roads].filter(r => r.label).map(r => r.label);
    this.target = o; this.marker = { x: o.x, z: o.z };
    this.setObjective(`Walk the beat with Sgt. Mulcahy — ${[...new Set(names)].slice(0, 2).join(' & ')}`);
  }
  update(dt) {
    const g = this.g, m = this.sarge, P = g.player;
    if (this.step !== 'beat') return;
    if (m && !m.dead && !m.removed) {
      // stay at the player's shoulder; ride along when they drive
      const px = P.car ? P.car.x : P.pos.x, pz = P.car ? P.car.z : P.pos.z, yaw = P.car ? P.car.h : P.yaw;
      m.hiddenInCar = !!P.car;
      const tx = px + Math.cos(yaw) * 1.4 - Math.sin(yaw) * 0.6, tz = pz - Math.sin(yaw) * 1.4 - Math.cos(yaw) * 0.6;
      const dx = tx - m.x, dz = tz - m.z, d = Math.hypot(dx, dz);
      if (P.car || d > 40) { m.x = tx; m.z = tz; m.vx = m.vz = 0; m.speed = 0; m.anim = 'idle'; }
      else if (d > 0.8) { const s = Math.min(d > 6 ? 4.2 : P.speed > 2.5 ? 3.6 : 1.5, d / Math.max(dt, 1e-3)); m.vx = dx / d * s; m.vz = dz / d * s; m.speed = s; m.h = dampAngle(m.h, Math.atan2(dx, dz), 8, dt); m.anim = s > 2.5 ? 'run' : 'walk'; m.animSpeed = s; }
      else { m.vx = m.vz = 0; m.speed = 0; m.anim = 'idle'; m.h = dampAngle(m.h, yaw, 4, dt); }
    }
    const t = this.target; if (!t) return;
    const px = P.car ? P.car.x : P.pos.x, pz = P.car ? P.car.z : P.pos.z;
    if (Math.hypot(t.x - px, t.z - pz) < 12) {
      this.legs++;
      g.hud.radio('MULCAHY', LINES[(this.legs - 1) % LINES.length].replace(/^Mulcahy: /, ''), 'info');
      if (this.legs % 4 === 0) { g.rep.change({ street: 2, badge: 1 }, 'Walked the beat'); g.stats.missions++; }
      this.next();
    }
  }
  onArrest() { return false; }
  interaction(p) {
    if (p !== this.sarge) return null;
    return { text: 'Talk to Mulcahy', action: () => { p.sayLine(pick(LINES).replace(/^Mulcahy: /, ''), 4); } };
  }
  burn() { return null; }
  toBuy() { return this.start(); }
  cleanup() {
    if (this.sarge && !this.sarge.removed) this.g.removePed(this.sarge);
    this.sarge = null; this.marker = null; this.target = null; this.setObjective('');
  }
}
