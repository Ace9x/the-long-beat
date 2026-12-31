// Danny Quiñones: third-person on-foot controller, camera, weapons, cop verbs, driving.
import * as THREE from 'three';
import * as L from '../world/layout.js';
import { Human, randomLook } from '../entities/human.js';
import { createHuman } from '../entities/humanModel.js';
import { clamp, damp, dampAngle, angleWrap, lerp, rand } from '../core/util.js';

const COLOR_NAMES = { '#7a1a1a': 'maroon', '#1a2a4a': 'navy', '#c8c4b8': 'silver', '#2a2a2a': 'black', '#6a5a4a': 'brown', '#3a5a6a': 'blue', '#8a8a8a': 'grey', '#5a1a2a': 'burgundy', '#c0b090': 'tan', '#2a4a3a': 'green', '#e8b818': 'yellow', '#3b2a1e': 'brown', '#fff': 'white' };
const CAR_NAMES = { sedan: 'four-door sedan', coupe: 'two-door coupe', taxi: 'yellow cab', police: 'RMP', wagon: 'station wagon', compact: 'compact', van: 'van' };

export class Player {
  constructor(game) {
    this.g = game;
    this.human = createHuman(randomLook('player'), 'player');
    this.human.addGun(); this.human.showGun(false);
    game.scene.add(this.human.root);
    this.pos = new THREE.Vector3(); this.vy = 0; this.yaw = 0; this.speed = 0; this.vx = 0; this.vz = 0;
    this.camYaw = Math.PI; this.camPitch = 0.12; this.camDist = 4.3; this.camIdle = 0;
    this.health = 100; this.lastDamageT = -100; this.clip = 15; this.reserve = 75; this.reloadT = 0; this.fireT = 0;
    this.car = null; this.aiming = false; this.weaponOut = false; this.punchT = 0; this.combo = 0; this.tackleT = 0;
    this.lastBadgeT = -100; this.lastThreatT = -100; this.surrendering = false; this.bustProgress = 0;
    this.interact = null; this.holdE = 0; this.aimTarget = null; this.aimingAtCop = false; this.recoil = 0;
    this.camPos = new THREE.Vector3(); this.camLook = new THREE.Vector3(); this.fov = 62;
    this.rep = game.rep;
  }
  get x() { return this.pos.x; } get z() { return this.pos.z; }
  description() {
    const c = this.car;
    return { car: c ? c.id : null, carName: c ? CAR_NAMES[c.type] : null, carColorName: c ? (COLOR_NAMES[c.color] || 'dark') : null, jacket: 'brown leather jacket, jeans' };
  }
  badgeVisible() { return this.g.time - this.lastBadgeT < 20; }
  recentThreat() { return this.g.time - this.lastThreatT < 8; }
  aimingAt(p) { return this.aiming && this.aimTarget === p; }
  isAllowedTarget(car) { return car.unit && this.g.police.level >= 2; }
  isPoliceAction(ev) {
    if (ev.misconduct) return false;
    if (ev.victim && ev.victim.role === 'perp') return true;
    return false;
  }
  headPos() { return new THREE.Vector3(this.pos.x, this.pos.y + 1.6, this.pos.z); }
  muzzlePos() {
    if (this.car) return new THREE.Vector3(this.pos.x, 1.3, this.pos.z);
    const g = this.human.gun; const v = new THREE.Vector3(0, -0.05, 0.12);
    return g ? g.localToWorld(v) : this.headPos();
  }
  damage(n, from) {
    if (this.g.over) return;
    this.health -= n; this.lastDamageT = this.g.time; this.g.hud.hurt();
    if (this.health <= 0) { this.health = 0; this.g.wasted(); }
    void from;
  }
  // era switch: 1975 Danny is a uniformed patrolman, later a plain-clothes detective
  rebuildHuman() {
    const old = this.human, vis = old.root.visible, gunVis = old.gun ? old.gun.visible : false;
    this.human = createHuman(randomLook('player'), 'player');
    if (this.human.model === old.model) { this.human = old; return; }
    this.human.addGun(); this.human.showGun(gunVis);
    this.g.scene.remove(old.root); this.g.scene.add(this.human.root);
    this.human.root.visible = vis; this.human.root.position.copy(old.root.position); this.human.root.rotation.y = old.root.rotation.y;
  }
  spawn(x, z, yaw) { this.pos.set(x, L.CURB_H, z); this.yaw = yaw; this.camYaw = yaw + Math.PI; this.health = 100; this.car = null; this.human.root.visible = true; }

  update(dt, input) {
    this.stamina = Math.min(100, Math.max(0, (this.stamina ?? 100) + (!this.car && this.speed > 4.2 ? -9 : 14) * dt)); // HUD stamina bar (display only)
    const g = this.g;
    // mouse look
    const sens = g.settings.mouseSens * 0.0022;
    this.camYaw -= input.mouse.dx * sens; this.camPitch = clamp(this.camPitch + input.mouse.dy * sens * (g.settings.invertY ? -1 : 1), -0.6, 1.0);
    if (Math.abs(input.mouse.dx) + Math.abs(input.mouse.dy) > 0) this.camIdle = 0; else this.camIdle += dt;
    if (this.health < 100 && g.time - this.lastDamageT > 7) this.health = Math.min(100, this.health + dt * 4);
    if (this.surrenderLatch && (input.down('KeyW') || input.down('KeyS') || input.down('KeyA') || input.down('KeyD') || input.mouse.right)) this.surrenderLatch = false;
    this.surrendering = !this.car && (input.down('KeyH') || !!this.surrenderLatch);
    if (!this.surrendering) this.bustProgress = Math.max(0, this.bustProgress - dt);
    if (this.car) this.updateCar(dt, input); else this.updateFoot(dt, input);
    if (input.hit('KeyF')) this.toggleCar();
  }

  updateFoot(dt, input) {
    const g = this.g;
    const aimHeld = input.mouse.right && !this.surrendering;
    this.aiming = aimHeld && this.reloadT <= 0;
    if (aimHeld) this.weaponOut = true;
    if (input.hit('KeyX')) this.weaponOut = !this.weaponOut;
    this.human.showGun(this.weaponOut);
    // movement relative to camera
    let mx = 0, mz = 0;
    if (input.down('KeyW')) mz += 1; if (input.down('KeyS')) mz -= 1;
    if (input.down('KeyA')) mx += 1; if (input.down('KeyD')) mx -= 1;
    const len = Math.hypot(mx, mz);
    const fwdYaw = this.camYaw + Math.PI;
    const sprint = input.down('ShiftLeft') && !this.aiming;
    let target = this.surrendering ? 0 : this.aiming ? 2.6 : sprint ? 7.6 : 4.4;
    if (input.down('AltLeft') || input.down('KeyC')) target = 1.6;
    let wx = 0, wz = 0;
    if (len > 0 && target > 0) {
      const a = Math.atan2(mx, mz) + fwdYaw;
      wx = Math.sin(a) * target; wz = Math.cos(a) * target;
      if (!this.aiming) this.yaw = dampAngle(this.yaw, a, 12, dt);
    }
    if (this.aiming) this.yaw = dampAngle(this.yaw, fwdYaw, 20, dt);
    if (this.tackleT > 0) { this.tackleT -= dt; wx = Math.sin(this.yaw) * 9; wz = Math.cos(this.yaw) * 9; }
    const acc = len > 0 ? 14 : 18;
    this.vx = damp(this.vx, wx, acc, dt); this.vz = damp(this.vz, wz, acc, dt);
    this.pos.x += this.vx * dt; this.pos.z += this.vz * dt;
    // collisions: buildings, cars, people
    const r = L.resolveCircle(this.pos.x, this.pos.z, 0.35); this.pos.x = r.x; this.pos.z = r.z;
    for (const c of g.nearCars(this.pos.x, this.pos.z, 6)) this.pushOutOfCar(c);
    for (const c of g.parkedFleet?.near(this.pos.x, this.pos.z, 6) || []) this.pushOutOfCar(c);
    for (const p of g.nearPeds(this.pos.x, this.pos.z, 1.5)) {
      if (p.dead) continue;
      const dx = this.pos.x - p.x, dz = this.pos.z - p.z, d = Math.hypot(dx, dz);
      if (d < 0.88 && d > 0.001) {
        const push = (0.88 - d) / d; this.pos.x += dx * push * 0.35; this.pos.z += dz * push * 0.35; p.x -= dx * push * 0.65; p.z -= dz * push * 0.65;
        if (Math.hypot(this.vx, this.vz) > 5.5 && p.role === 'civ' && p.state === 'walk' && g.time - (p.bumpT || -10) > 3) {
          p.bumpT = g.time; p.setState('angry', 2.5); g.say(p, 'bump'); p.flags.staggerT = 0.35;
        }
      }
    }
    this.speed = Math.hypot(this.vx, this.vz);
    // ground height (curbs) + jump
    const surf = L.surfaceAt(this.pos.x, this.pos.z);
    const ground = surf === 'road' ? 0 : L.CURB_H;
    if (input.hit('Space') && this.pos.y <= ground + 0.02) this.vy = 5.2;
    this.vy -= 15 * dt; this.pos.y += this.vy * dt;
    if (this.pos.y < ground) { this.pos.y = ground; this.vy = 0; }
    // weapons
    this.fireT -= dt; this.punchT -= dt; this.recoil = Math.max(0, this.recoil - dt * 3);
    if (this.reloadT > 0) { this.reloadT -= dt; if (this.reloadT <= 0) { const n = Math.min(15 - this.clip, this.reserve); this.clip += n; this.reserve -= n; } }
    if (input.hit('KeyR') && this.clip < 15 && this.reserve > 0 && this.reloadT <= 0) { this.reloadT = 1.4; g.audio.click(500); }
    this.aimTarget = null; this.aimingAtCop = false;
    if (this.aiming) {
      const cam = g.camera, o = new THREE.Vector3(), d = new THREE.Vector3();
      cam.getWorldPosition(o); cam.getWorldDirection(d);
      const hit = g.combat.pick(o, d, o.distanceTo(this.headPos()) + 0.3, 60);
      if (hit.type === 'ped' && !hit.ped.dead) {
        this.aimTarget = hit.ped; this.aimingAtCop = hit.ped.role === 'cop';
        g.stimulus({ type: 'aimAt', victim: hit.ped, x: this.pos.x, z: this.pos.z });
        if (hit.ped.role === 'civ') g.police.suspectMenace?.(hit.ped);
      }
      if (this.aimTarget?.role === 'perp') this.aimTarget.flags.spooked = true;
      if (Math.random() < dt * 2) g.stimulus({ type: 'menace', x: this.pos.x, z: this.pos.z });
      if (input.mouse.left && this.fireT <= 0 && this.reloadT <= 0) {
        if (this.clip > 0) { this.clip--; this.fireT = 0.2; this.recoil = Math.min(1, this.recoil + 0.35); g.combat.playerShoot(); if (this.clip === 0 && this.reserve > 0) this.reloadT = 1.4; }
        else if (input.mouse.leftPressed) g.audio.click(300);
      }
    } else if (input.mouse.leftPressed && this.punchT <= 0 && !this.surrendering) {
      if (sprint && this.speed > 6) { this.tackleT = 0.32; this.punchT = 0.8; setTimeout(() => g.combat.playerMelee(true), 150); this.anim = 'tackle'; }
      else { this.punchT = 0.33; this.combo++; g.combat.playerMelee(false); }
    }
    // badge / identify (also persuades witnesses, stands down cops at BOLO level)
    if (input.hit('KeyQ')) g.badgeFlash();
    // context interaction
    this.updateInteract(dt, input);
    // animation
    let anim = 'idle';
    if (this.tackleT > 0) anim = 'tackle';
    else if (this.surrendering) anim = 'handsup';
    else if (this.punchT > 0) anim = 'punch';
    else if (this.aiming) anim = 'aim';
    else if (this.pos.y > ground + 0.1) anim = 'run';
    else if (this.speed > 5.2) anim = 'run';
    else if (this.speed > 0.3) anim = 'walk';
    const pitch = this.aiming ? -this.camPitch * 0.9 + 0.05 : 0;
    this.human.pose(anim, this.speed, dt, { aimPitch: pitch, combo: this.combo, armed: this.weaponOut });
    this.human.root.position.copy(this.pos); this.human.root.rotation.y = this.yaw;
  }
  pushOutOfCar(c) {
    const fx = Math.sin(c.h), fz = Math.cos(c.h), rx = Math.cos(c.h), rz = -Math.sin(c.h);
    const dx = this.pos.x - c.x, dz = this.pos.z - c.z;
    const lf = dx * fx + dz * fz, lr = dx * rx + dz * rz;
    const ef = c.halfL + 0.35, er = c.halfW + 0.35;
    if (Math.abs(lf) < ef && Math.abs(lr) < er) {
      const pf = ef - Math.abs(lf), pr = er - Math.abs(lr);
      if (pf < pr) { const s = Math.sign(lf) * pf; this.pos.x += fx * s; this.pos.z += fz * s; }
      else { const s = Math.sign(lr) * pr; this.pos.x += rx * s; this.pos.z += rz * s; }
      const sp = c.speed;
      if (sp > 6 && c.driver !== 'player') { this.damage(sp * 2.5, c); this.vy = 3; }
    }
  }
  updateInteract(dt, input) {
    const g = this.g;
    this.interact = g.findInteraction();
    const it = this.interact;
    if (it && it.hold) {
      if (input.down('KeyE')) { this.holdE += dt; if (this.holdE >= it.hold) { this.holdE = 0; it.action(); } }
      else this.holdE = 0;
    } else {
      this.holdE = 0;
      if (it && input.hit('KeyE')) it.action();
    }
    if (it && it.alt && input.hit('KeyG')) it.alt();
  }
  toggleCar(force = false) {
    const g = this.g;
    if (this.car) {
      const c = this.car;
      if (c.speed > 6 && !force) return;
      const lx = Math.cos(c.h), lz = -Math.sin(c.h); // driver side (left)
      let x = c.x + lx * (c.halfW + 0.7), z = c.z + lz * (c.halfW + 0.7);
      if (L.isSolid(x, z)) { x = c.x - lx * (c.halfW + 0.7); z = c.z - lz * (c.halfW + 0.7); }
      c.driver = null; c.throttle = 0; c.brake = 0.3; c.handbrake = true; c.siren = false;
      this.car = null; this.pos.set(x, 0, z); this.yaw = c.h; this.human.root.visible = true;
      this.camYaw = c.h + Math.PI; g.hud.toast('');
      return;
    }
    let best = null, bd = 3.6;
    for (const c of g.nearCars(this.pos.x, this.pos.z, 7)) {
      const d = Math.hypot(c.x - this.pos.x, c.z - this.pos.z) - c.halfW;
      if (d < bd) { best = c; bd = d; }
    }
    if (!best) return;
    g.enterCar(best);
  }
  updateCar(dt, input) {
    const g = this.g, c = this.car;
    c.throttle = (input.down('KeyW') ? 1 : 0) - (input.down('KeyS') ? 1 : 0);
    const st = (input.down('KeyA') ? 1 : 0) - (input.down('KeyD') ? 1 : 0);
    c.steer = damp(c.steer, st, st === 0 ? 8 : 5, dt);
    c.handbrake = input.down('Space'); c.brake = 0;
    if (this.autopilot) this.autopilot(c, dt); // test hook (tools/*.mjs): scripted driver overrides input
    if (input.hit('KeyQ')) { c.siren = !c.siren; if (c.siren) g.hud.toast(c.type === 'police' ? 'Siren ON' : 'Kojak light ON — traffic yields'); }
    if (input.hit('KeyH')) { if (g.police.carBust) { this.toggleCar(true); this.surrenderLatch = true; return; } g.audio.honk(c.x, c.z, 0.4); }
    this.pos.set(c.x, 0, c.z); this.yaw = c.h; this.speed = c.speed;
    this.aiming = false; this.weaponOut = false;
    const rpm = (Math.abs(c.fwdSpeed) % 14) / 14 + Math.min(1, Math.abs(c.fwdSpeed) / 40);
    g.audio.setEngine(true, rpm, Math.abs(c.throttle), c.slip || 0);
    if (c.slip > 5 && c.speed > 8) g.fx.steam.emit(c.x - Math.sin(c.h) * 2, 0.3, c.z - Math.cos(c.h) * 2, 0, 0.5, 0, 1.2, 0.6, 2.4, 0.6, 0.6, 0.6, 0.35, 1, -0.2);
    this.updateInteract(dt, input);
  }
  updateCamera(dt) {
    const g = this.g, cam = g.camera;
    let pivot, dist, side = 0, fov = g.settings.fov, height = 0;
    if (this.car) {
      const c = this.car;
      if (this.camIdle > 1.2 && c.speed > 3) this.camYaw = dampAngle(this.camYaw, c.h + Math.PI + (c.fwdSpeed < -1 ? Math.PI : 0), 3, dt);
      if (this.camIdle > 1.2) this.camPitch = damp(this.camPitch, 0.1, 2, dt);
      pivot = new THREE.Vector3(c.x, 1.45, c.z); dist = 6.6 + Math.min(3.5, c.speed * 0.08); fov += Math.min(12, c.speed * 0.28);
      height = 0.35;
    } else {
      pivot = new THREE.Vector3(this.pos.x, this.pos.y + 1.55, this.pos.z);
      dist = this.aiming ? 1.9 : 3.7; side = this.aiming ? 0.55 : 0.18; if (this.aiming) fov -= 14;
      if (this.speed > 6) fov += 4;
    }
    this.fov = damp(this.fov, fov, 6, dt);
    cam.fov = this.fov; cam.updateProjectionMatrix();
    const cy = Math.cos(this.camPitch), sy = Math.sin(this.camPitch);
    const bx = Math.sin(this.camYaw) * cy, bz = Math.cos(this.camYaw) * cy;
    const rx = Math.cos(this.camYaw), rz = -Math.sin(this.camYaw);
    this.camDist = damp(this.camDist, dist, 8, dt);
    // camera collision: march toward the desired position and stop before walls
    let dd = this.camDist;
    for (let t = 0.4; t <= this.camDist; t += 0.3) {
      const x = pivot.x + bx * t + rx * side, z = pivot.z + bz * t + rz * side;
      if (L.isSolid(x, z)) { dd = Math.max(0.6, t - 0.4); break; }
    }
    const want = new THREE.Vector3(pivot.x + bx * dd + rx * side, pivot.y + sy * dd + height, pivot.z + bz * dd + rz * side);
    if (want.y < 0.3) want.y = 0.3;
    this.camPos.lerp(want, 1 - Math.exp(-25 * dt));
    if (this.camPos.distanceTo(want) > 8) this.camPos.copy(want);
    cam.position.copy(this.camPos);
    const look = new THREE.Vector3(pivot.x + rx * side, pivot.y + (this.car ? 0.3 : 0), pivot.z + rz * side);
    look.addScaledVector(new THREE.Vector3(-bx, 0, -bz), 4);
    look.y -= sy * 4 * 0.4;
    cam.lookAt(look);
    // handheld shake
    const sh = g.shake;
    if (sh > 0) { cam.rotation.x += (Math.random() - 0.5) * sh * 0.03; cam.rotation.y += (Math.random() - 0.5) * sh * 0.03; }
    if (this.car && this.car.speed > 25) { const k = (this.car.speed - 25) * 0.0006; cam.rotation.z += (Math.random() - 0.5) * k; }
  }
}
