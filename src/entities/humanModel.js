// glTF character with the same interface as the procedural Human (root, pose, aimArms, addGun/showGun/showCell),
// so peds, cops and the player can switch to imported models (models.js manifest) without touching AI code.
// Animation: AnimationMixer clips mapped from our anim names, with fallbacks; aiming is a rig-agnostic
// arm override applied after the mixer; death/down without a clip tips the model over procedurally.
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { mat, adoptMaterial } from '../render/registry.js';
import { models } from '../render/models.js';
import { Human } from './human.js';

const FALLBACK = {
  idle: ['idle'], walk: ['walk', 'idle'], run: ['run', 'walk', 'idle'], cower: ['cower', 'idle'], phone: ['phone', 'idle'],
  handsup: ['handsup', 'idle'], kneel: ['kneel', 'handsup', 'idle'], aim: ['aim', 'idle'], punch: ['punch', 'fight', 'idle'],
  fight: ['fight', 'idle'], tackle: ['tackle', 'run', 'idle'], dead: ['dead'], down: ['down', 'dead'], cuffed: ['cuffed', 'handsup', 'idle'], sit: ['sit', 'idle'],
};
const ONCE = new Set(['dead', 'down', 'tackle', 'punch', 'kneel']);
const _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _d = new THREE.Vector3();

export class GltfHuman {
  constructor(entry, look) {
    this.entry = entry; this.look = look; this.model = entry.url;
    this.root = new THREE.Group();
    const inst = cloneSkinned(entry.template);
    this.mesh = inst; this.root.add(inst);
    const tint = entry.tint || {};
    inst.traverse(o => {
      if (o.isMesh) {
        o.castShadow = true; o.frustumCulled = !o.isSkinnedMesh; // skinned bounds don't follow the pose
        const f = tint[o.material?.name] || tint[o.name];
        o.material = adoptMaterial(o.material, f && look?.[f] ? { tint: look[f] } : undefined);
      }
    });
    const find = (n) => n && (inst.getObjectByName(n) || inst.getObjectByName(n.replace(/[:\s]/g, '')));
    const B = entry.bones || {};
    const rx = (re) => { let r = null; inst.traverse(o => { if (!r && o.isBone && re.test(o.name)) r = o; }); return r; };
    this.bones = {
      uArmR: find(B.uArmR) || rx(/right.?arm$|r.?upperarm|upperarm.?r/i), uArmL: find(B.uArmL) || rx(/left.?arm$|l.?upperarm|upperarm.?l/i),
      head: find(B.head) || rx(/head$/i), hand: find(B.hand) || rx(/right.?hand$|hand.?r$/i),
    };
    this.bones.lArmR = this.bones.hand || this.bones.uArmR || inst; // attach point used by addGun/showCell callers
    this.mixer = new THREE.AnimationMixer(inst);
    this.actions = {};
    for (const [k, name] of Object.entries(entry.clips || {})) {
      const clip = THREE.AnimationClip.findByName(entry.animations, name);
      if (clip) { const a = this.mixer.clipAction(clip); if (ONCE.has(k)) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; } this.actions[k] = a; }
    }
    this.phase = Math.random() * 10; this.anim = null; this.cur = null; this.animT = 0; this.gun = null; this.cell = null;
  }
  play(name, fade = 0.2) {
    const a = this.actions[name]; if (!a || this.cur === a) return;
    a.reset().play(); if (this.cur) a.crossFadeFrom(this.cur, fade, false); this.cur = a;
  }
  pose(anim, speed, dt, opts = {}) {
    if (anim !== this.anim) { this.anim = anim; this.animT = 0; }
    this.animT += dt;
    const want = (FALLBACK[anim] || [anim, 'idle']).find(k => this.actions[k]);
    const tip = (anim === 'dead' || anim === 'down') && !(want === 'dead' || want === 'down');
    if (want) this.play(want);
    if (this.cur) { // locomotion clips run at the authored speed
      const e = this.entry;
      this.cur.timeScale = want === 'walk' ? speed / (e.walkSpeed || 1.4) || 1 : want === 'run' ? speed / (e.runSpeed || 5.5) || 1 : 1;
      if (want === 'walk' || want === 'run') this.cur.timeScale = Math.min(2.2, Math.max(0.3, this.cur.timeScale));
    }
    this.mixer.update(dt);
    const k = tip ? Math.min(1, this.animT / 0.45) : 0; // no death clip: fall over like the procedural rig
    this.mesh.rotation.x = -Math.PI / 2 * k; this.mesh.position.y = 0.12 * k; this.mesh.position.z = 0.9 * k;
    if (anim === 'aim' || opts.aim) this.aimArms(opts.aimPitch || 0);
  }
  // rig-agnostic aim: point each upper arm's child (forearm) along the facing direction, pitched
  aimArms(pitch) {
    this.root.updateMatrixWorld(true);
    const fwd = _d.set(0, -Math.sin(pitch), Math.cos(pitch)).applyQuaternion(this.root.getWorldQuaternion(_q)).normalize();
    for (const [b, side] of [[this.bones.uArmR, 1], [this.bones.uArmL, -1]]) {
      const child = b?.children.find(c => c.isBone); if (!child || !b.parent) continue;
      const dir = _v.copy(fwd); // the support arm follows the same line
      const pq = b.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
      const local = dir.clone().applyQuaternion(pq).normalize();
      b.quaternion.setFromUnitVectors(child.position.clone().normalize(), local);
    }
  }
  addGun() {
    if (this.gun) return;
    const g = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.09, 0.2), mat('gunMetal'));
    this.attach(g, 0.07); this.gun = g;
  }
  showGun(v) { if (this.gun) this.gun.visible = v; }
  showCell(v) {
    if (v && !this.cell) { const c = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.13, 0.025), mat('cellPhone')); this.attach(c, 0.04); this.cell = c; }
    if (this.cell) this.cell.visible = v;
  }
  attach(obj, fwd) { // counter the rig's scale so props stay real-world size
    const h = this.bones.lArmR; h.add(obj);
    const s = h.getWorldScale(new THREE.Vector3()), rs = this.root.getWorldScale(new THREE.Vector3());
    obj.scale.set(rs.x / (s.x || 1), rs.y / (s.y || 1), rs.z / (s.z || 1)); obj.position.set(0, 0, fwd / (s.z || 1));
  }
}

// Human factory: glTF model for the role when the manifest has one, otherwise the procedural rig.
export function createHuman(look, role = 'civ') {
  const seed = look?.seed ?? Math.random();
  const e = models().human(role, seed);
  if (e) { try { return new GltfHuman(e, look); } catch (err) { console.warn('[models] human fallback', role, err); } }
  return new Human(look);
}
