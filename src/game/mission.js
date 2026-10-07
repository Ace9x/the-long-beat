// Vertical slice story mission (design doc §7 #13): "BUY AND BUST" — 1985, Chapter 2.
import * as THREE from 'three';
import * as L from '../world/layout.js';
import { Ped } from '../ai/peds.js';
import { randomLook } from '../entities/human.js';
import { Vehicle } from '../entities/vehicle.js';
import { Driver } from '../ai/driver.js';
import { say, faceTo } from '../ai/brain.js';

const BUY = { i: 2, j: 15 };   // 9th Ave & W 45th St
export class Mission {
  constructor(game) {
    this.g = game; this.step = 'idle'; this.busy = false; this.marker = null; this.objective = ''; this.t = 0;
    this.buyPos = { x: L.aveX(BUY.i) + L.AW / 2 + 2.2, z: L.stZ(BUY.j) + L.SWD / 2 + 9 };
    const geo = new THREE.CylinderGeometry(1.4, 1.4, 60, 16, 1, true);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffc040, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    this.beam = new THREE.Mesh(geo, mat); this.beam.position.y = 30; this.beam.visible = false; game.scene.add(this.beam);
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.2, 1.6, 24), new THREE.MeshBasicMaterial({ color: 0xffc040, transparent: true, opacity: 0.8, toneMapped: false, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2; this.ring = ring; ring.visible = false; game.scene.add(ring);
  }
  setMarker(x, z) { this.marker = x == null ? null : { x, z }; this.beam.visible = this.ring.visible = x != null; if (x != null) { this.beam.position.x = this.ring.position.x = x; this.beam.position.z = this.ring.position.z = z; this.ring.position.y = 0.2; } }
  setObjective(t) { this.objective = t; this.g.hud.objective(t); }
  start() {
    const g = this.g;
    this.cleanup();
    this.step = 'intro'; this.busy = true; this.t = 0; this.allowsFire = false;
    g.crimes.active.length = 0;
    g.cutscene.play([
      { cam: [L.aveX(6), 160, L.stZ(22)], look: [L.aveX(4), 0, L.stZ(12)], dur: 6, text: 'NEW YORK CITY', sub: 'AUGUST 1985 — 94° AND RISING', style: 'title' },
      { cam: [L.aveX(3) + 30, 14, L.stZ(16) + 40], look: [L.aveX(2), 4, L.stZ(15)], dur: 6, text: 'The city is broke, the trains are painted, and crack is new on the corners of Hell\'s Kitchen.', style: 'type' },
      { cam: [g.player.pos.x + 6, 3, g.player.pos.z + 6], look: [g.player.pos.x, 1.5, g.player.pos.z], dur: 5.5, text: 'Det. Danny Quiñones. Narcotics. Eleven years on the job.', speaker: 'NARRATION', style: 'type' },
      { cam: [g.player.pos.x - 5, 2.2, g.player.pos.z + 4], look: [g.player.pos.x, 1.6, g.player.pos.z], dur: 6, text: "Danny, it's Mulcahy. Teddy's got a buy set up on 9th and 45th. Get over there and back him up. Don't be a hero.", speaker: 'CAPT. MULCAHY (radio)', style: 'sub' },
    ], () => this.toBuy());
  }
  toBuy() {
    const g = this.g;
    this.step = 'drive'; this.busy = false;
    this.setObjective('Meet Teddy at the buy — 9th Ave & W 45th St');
    this.setMarker(this.buyPos.x, this.buyPos.z);
    // stage: Teddy (plainclothes partner), the dealer "Smoke", a lookout, and Smoke's car
    const b = this.buyPos;
    this.teddy = this.mk(randomLook('civ'), 'informant', b.x, b.z + 2); Object.assign(this.teddy.look, {});
    this.teddy.name = 'Det. Teddy Boyce';
    this.smoke = this.mk(randomLook('perp'), 'perp', b.x + 0.3, b.z - 1.2); this.smoke.name = 'Smoke'; this.smoke.p.toughness = 0.6; this.smoke.runSpeed = 6.5; this.smoke.cash = 2000; this.smoke.contraband = 'an ounce of crack';
    this.lookout = this.mk(randomLook('perp'), 'perp', b.x - 1.0, b.z - 9); this.lookout.p.toughness = 0.2;
    for (const p of [this.teddy, this.smoke, this.lookout]) { p.setState('scripted'); p.flags.keep = true; p.flags.mission = true; }
    this.smoke.scriptFace = this.teddy; this.teddy.scriptFace = this.smoke; this.lookout.scriptFace = null;
    const cx = L.aveX(BUY.i) + 8.6, cz = b.z - 4;
    this.car = new Vehicle('coupe', '#1c1b20', g.era, g.T); this.car.setPose(cx, cz, L.aveDir(BUY.i) > 0 ? 0 : Math.PI);
    this.car.mode = 'physics'; this.car.keep = true; this.car.health = this.car.maxHealth = 140; g.scene.add(this.car.mesh); g.vehicles.push(this.car);
    g.hud.radio('CAPT. MULCAHY', 'Teddy\'s wearing the Mets cap. Keep it quiet, Danny.', 'story');
  }
  mk(look, role, x, z) {
    const g = this.g, p = new Ped(g, look, role); p.x = x; p.z = z; g.peds.push(p); return p;
  }
  update(dt) {
    const g = this.g; this.t += dt;
    if (this.ring.visible) { this.ring.scale.setScalar(1 + Math.sin(this.t * 4) * 0.08); this.beam.material.opacity = 0.12 + Math.sin(this.t * 3) * 0.05; }
    const P = g.player.pos;
    switch (this.step) {
      case 'drive': {
        // scripted idle animations
        this.scriptIdle(dt);
        const d = Math.hypot(P.x - this.buyPos.x, P.z - this.buyPos.z);
        if (d < 26) this.burn();
        break;
      }
      case 'chase': {
        const c = this.car;
        c.drv.fleeFrom = P; c.drv.update(dt, g);
        const d = Math.hypot(c.x - P.x, c.z - P.z);
        this.setMarker(c.x, c.z);
        g.hud.objective(`Stop Smoke's car — damage ${Math.max(0, Math.round(c.health / 1.4))}%`);
        if (d > 230) { this.lostT = (this.lostT || 0) + dt; if (this.lostT > 12) return this.fail('Smoke got away. Mulcahy is not going to like this.'); } else this.lostT = 0;
        c.stuckFor = c.speed < 1.2 ? (c.stuckFor || 0) + dt : 0;
        if (c.health <= 0 || c.stuckFor > 2.5) this.bail();
        break;
      }
      case 'foot': {
        const s = this.smoke;
        this.setMarker(s.x, s.z);
        if (s.dead) return this.done('dead');
        if (s.escaped) return this.fail('Smoke disappeared into the projects.');
        break;
      }
    }
  }
  scriptIdle(dt) {
    for (const p of [this.teddy, this.smoke, this.lookout]) {
      if (!p || p.state !== 'scripted') continue;
      if (p.scriptFace) faceTo(p, p.scriptFace.x, p.scriptFace.z, dt);
      p.anim = 'idle'; p.speed = 0; p.vx = p.vz = 0;
    }
    if (this.lookout?.state === 'scripted') this.lookout.h += dt * 0.6;
  }
  burn() {
    const g = this.g;
    this.step = 'burn'; this.busy = true; this.setMarker(null);
    this.lookout.sayLine('FIVE-O! FIVE-O! IT\'S A SETUP!', 3);
    const s = this.smoke, c = this.car;
    g.cutscene.play([
      { cam: [s.x + 7, 2.4, s.z + 8], look: [s.x, 1.4, s.z], dur: 2.6, text: "FIVE-O! It's a setup!", speaker: 'LOOKOUT', style: 'sub', onStart: () => { this.lookout.fleeFrom = g.player.pos; this.lookout.flags.spooked = true; this.lookout.setState('flee'); } },
      { cam: [c.x - 9, 3, c.z + 6], look: [c.x, 1, c.z], dur: 2.8, text: 'Smoke runs for the Monte.', speaker: 'TEDDY', style: 'sub', onStart: () => { g.removePed(s); s.hiddenInCar = true; } },
    ], () => this.beginChase());
  }
  beginChase() {
    const g = this.g;
    this.step = 'chase'; this.busy = true;
    const c = this.car; c.driver = 'perp'; c.drv = new Driver(c); c.drv.flee(g.player.pos); c.drv.maxSpeed = 36;
    this.allowsFire = true;
    this.teddy.sayLine('GO, DANNY! I got the lookout!', 4);
    g.hud.radio('CENTRAL', `Detective in pursuit of a black Monte-type coupe, ${L.locationName(c.x, c.z)}. Units stand by.`, 'alert');
    g.audio.radio();
    this.setObjective("Stop Smoke's car (ram it / shoot it)");
    if (!g.player.car) g.hud.toast('Grab a car — [F] commandeers any vehicle with your badge');
  }
  bail() {
    const g = this.g, c = this.car, s = this.smoke;
    c.driver = null; c.throttle = 0; c.brake = 1; c.drv.stop();
    const lx = Math.cos(c.h), lz = -Math.sin(c.h);
    s.x = c.x + lx * 2; s.z = c.z + lz * 2; s.hiddenInCar = false; s.removed = false;
    g.scene.add(s.human.root); g.peds.push(s);
    s.flags.spooked = true; s.flags.keep = true; s.setState('flee'); s.sayLine("You ain't takin' me in!", 3);
    this.step = 'foot'; this.setObjective('Smoke is running — tackle him (sprint + click) or shout [Q], then cuff [hold E]');
    g.hud.radio('CENTRAL', 'Suspect has bailed on foot! Units, set up a perimeter.', 'alert');
  }
  onArrest(p) {
    if (p !== this.smoke || !['drive', 'burn', 'chase', 'foot'].includes(this.step)) return false;
    this.setMarker(null);
    const g = this.g;
    this.step = 'choice'; this.busy = true;
    g.choice('Smoke: "Come on, man. Two grand in the glovebox. Nobody has to know..."', [
      { key: 'E', text: 'Book him. Voucher the cash.', act: () => this.done('arrest') },
      { key: 'G', text: 'Take the money. Let him walk.', act: () => this.done('pad') },
    ]);
    return true;
  }
  done(how) {
    const g = this.g;
    this.step = 'done'; this.busy = false; this.setMarker(null); this.allowsFire = false;
    this.setObjective('');
    const s = this.smoke;
    if (how === 'arrest') {
      g.rep.change({ badge: 12, street: 5 }, 'Collar: Smoke (felony narcotics)');
      g.money += 300; g.big('CASE CLOSED', 'Smoke booked at Midtown North. Badge +12  Street +5  Overtime $300');
      g.hud.radio('CAPT. MULCAHY', 'Good collar, Danny. ...Next time, call me first.', 'story');
      s.flags.transport = 3;
    } else if (how === 'pad') {
      g.rep.change({ pad: 18, iad: g.police.watchersOf?.(s) ? 15 : 4 }, 'Took $2,000 from Smoke');
      g.money += 2000; g.big('THE PAD', 'You let Smoke walk with $2,000 in your pocket. Pad +18. Someone always sees.');
      g.hud.radio('CAPT. MULCAHY', "Heard you handled it, kid. Smart. Come see me at the club.", 'story');
      s.flags.cuffed = false; s.setState('flee'); s.flags.spooked = true; s.flags.keep = false;
    } else {
      g.rep.change({ badge: -5, iad: 10 }, 'Suspect killed — IAD review');
      g.big('CASE CLOSED?', 'Smoke is dead. The DA gets no case. IAD opens a file.');
    }
    g.stats.missions++;
    setTimeout(() => g.hud.radio('CENTRAL', 'All units, resume patrol. Dispatch Director back online.', 'info'), 6000);
  }
  fail(msg) {
    const g = this.g;
    this.step = 'failed'; this.busy = false; this.setMarker(null); this.allowsFire = false;
    g.big('MISSION FAILED', msg + '  — Pause menu ▸ Restart mission');
    this.setObjective('');
  }
  cleanup() {
    const g = this.g;
    for (const p of [this.teddy, this.smoke, this.lookout]) if (p) g.removePed(p);
    if (this.car && this.car !== g.player.car) g.removeVehicle(this.car);
    this.teddy = this.smoke = this.lookout = this.car = null; this.setMarker(null);
  }
}
