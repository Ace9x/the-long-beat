// Procedural low-poly human: one SkinnedMesh (1 draw call) with an 11-bone rig and code-driven animation.
import * as THREE from 'three';
import { mat } from '../render/registry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { pick, rand } from '../core/util.js';

const BONES = ['hips', 'spine', 'head', 'uArmL', 'lArmL', 'uArmR', 'lArmR', 'thighL', 'shinL', 'thighR', 'shinR'];
const BI = Object.fromEntries(BONES.map((b, i) => [b, i]));
// joint positions (model space, bind pose). Character faces +z; left = +x.
const J = {
  hips: [0, 0.98, 0], spine: [0, 1.08, 0], head: [0, 1.5, 0],
  uArmL: [0.21, 1.43, 0], lArmL: [0.21, 1.15, 0], uArmR: [-0.21, 1.43, 0], lArmR: [-0.21, 1.15, 0],
  thighL: [0.1, 0.95, 0], shinL: [0.1, 0.52, 0], thighR: [-0.1, 0.95, 0], shinR: [-0.1, 0.52, 0],
};
const PARENT = { spine: 'hips', head: 'spine', uArmL: 'spine', lArmL: 'uArmL', uArmR: 'spine', lArmR: 'uArmR', thighL: 'hips', shinL: 'thighL', thighR: 'hips', shinR: 'thighR' };

function part(geo, bone, color, m) {
  let g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  if (m) g.applyMatrix4(m);
  const n = g.attributes.position.count, c = new THREE.Color(color);
  const col = new Float32Array(n * 3), si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { col.set([c.r, c.g, c.b], i * 3); si[i * 4] = BI[bone]; sw[i * 4] = 1; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  return g;
}
const T = (x, y, z, sx = 1, sy = 1, sz = 1, rx = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, 0, 0)), new THREE.Vector3(sx, sy, sz));
function taperedBox(wTop, wBot, h, dTop, dBot) {
  const g = new THREE.BoxGeometry(1, h, 1, 1, 1, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const top = p.getY(i) > 0;
    p.setX(i, p.getX(i) * (top ? wTop : wBot));
    p.setZ(i, p.getZ(i) * (top ? dTop : dBot));
  }
  g.computeVertexNormals();
  return g;
}

export const SKIN = ['#f1c9a5', '#e0ac85', '#c68a62', '#a8704a', '#8d5a3a', '#6b4129', '#4a2c1c'];
export const HAIR = ['#1a1410', '#2c1d12', '#4a2e18', '#7a5a30', '#b08a50', '#888', '#d8c08a', '#5a1a10'];
const TOPS = ['#7a1f1f', '#1f3f7a', '#2f5a2a', '#c9a227', '#6b4a2a', '#444', '#ddd8cc', '#8a3a6a', '#1d1d1d', '#a65a1a', '#3a7a8a', '#b03030', '#c0c0c0'];
const BOTTOMS = ['#2a3550', '#1f2a40', '#3a3530', '#222', '#5a4a3a', '#6a6a6a', '#405070', '#2b2b2b'];

export function randomLook(kind = 'civ') {
  if (kind === 'cop') return { skin: pick(SKIN), hair: pick(HAIR), top: '#1d2b4f', bottom: '#1a2340', shoes: '#111', hat: 'cop', accent: '#c9a227', bulk: 1.05 };
  if (kind === 'player') return { skin: '#c68a62', hair: '#140e0a', top: '#4a2f1f', shirt: '#d9d2c0', bottom: '#2a2f3a', shoes: '#1a1310', jacket: true, bulk: 1.02 };
  if (kind === 'perp') return { skin: pick(SKIN), hair: pick(HAIR), top: pick(['#b01818', '#1a1a1a', '#e0e0e0', '#2050a0', '#d0a000']), bottom: pick(BOTTOMS), shoes: '#eee', hat: Math.random() < 0.4 ? 'cap' : null, bulk: 1 + rand(-0.05, 0.08) };
  const suit = Math.random() < 0.2;
  return {
    skin: pick(SKIN), hair: pick(HAIR), top: suit ? pick(['#2a2a2e', '#3a3a44', '#4a3a2a']) : pick(TOPS),
    shirt: suit ? '#e8e4da' : null, bottom: suit ? '#2a2a2e' : pick(BOTTOMS), shoes: pick(['#111', '#3a2a1a', '#eee', '#5a3a2a']),
    jacket: suit || Math.random() < 0.3, hat: Math.random() < 0.12 ? pick(['cap', 'fedora']) : null,
    female: Math.random() < 0.45, bulk: 1 + rand(-0.08, 0.1),
  };
}

function buildGeometry(look) {
  const parts = [];
  const f = look.female, b = look.bulk || 1;
  const torsoW = (f ? 0.36 : 0.42) * b;
  // pelvis & torso
  parts.push(part(taperedBox(0.34 * b, 0.32 * b, 0.2, 0.22, 0.2), 'hips', look.bottom, T(0, 0.96, 0)));
  parts.push(part(taperedBox(torsoW, 0.33 * b, 0.46, 0.25, 0.22), 'spine', look.top, T(0, 1.28, 0)));
  if (look.shirt) parts.push(part(new THREE.BoxGeometry(0.1, 0.4, 0.02), 'spine', look.shirt, T(0, 1.3, 0.125)));
  if (look.accent) parts.push(part(new THREE.BoxGeometry(0.07, 0.08, 0.02), 'spine', look.accent, T(0.1, 1.38, 0.13))); // badge
  if (look.hat === 'cop') parts.push(part(new THREE.BoxGeometry(0.44, 0.04, 0.26), 'spine', '#111', T(0, 1.08, 0))); // duty belt
  // head
  parts.push(part(new THREE.CylinderGeometry(0.055, 0.06, 0.12, 6), 'head', look.skin, T(0, 1.54, 0)));
  parts.push(part(new THREE.IcosahedronGeometry(0.115, 1), 'head', look.skin, T(0, 1.68, 0.01, 0.9, 1.08, 1)));
  parts.push(part(new THREE.BoxGeometry(0.03, 0.05, 0.04), 'head', look.skin, T(0, 1.67, 0.11))); // nose
  parts.push(part(new THREE.IcosahedronGeometry(0.12, 1), 'head', look.hair, T(0, 1.72, -0.02, 0.95, f ? 0.95 : 0.75, 1.0)));
  if (f) parts.push(part(new THREE.BoxGeometry(0.22, 0.2, 0.08), 'head', look.hair, T(0, 1.6, -0.09)));
  if (look.hat === 'cop') {
    parts.push(part(new THREE.CylinderGeometry(0.13, 0.12, 0.09, 10), 'head', '#141c34', T(0, 1.8, 0)));
    parts.push(part(new THREE.BoxGeometry(0.2, 0.015, 0.1), 'head', '#111', T(0, 1.765, 0.12)));
    parts.push(part(new THREE.BoxGeometry(0.05, 0.05, 0.02), 'head', '#c9a227', T(0, 1.81, 0.125)));
  } else if (look.hat === 'cap') {
    parts.push(part(new THREE.SphereGeometry(0.125, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), 'head', look.top, T(0, 1.73, 0)));
    parts.push(part(new THREE.BoxGeometry(0.18, 0.015, 0.12), 'head', look.top, T(0, 1.74, 0.14)));
  } else if (look.hat === 'fedora') {
    parts.push(part(new THREE.CylinderGeometry(0.11, 0.12, 0.1, 10), 'head', '#3a3026', T(0, 1.82, 0)));
    parts.push(part(new THREE.CylinderGeometry(0.2, 0.2, 0.015, 12), 'head', '#3a3026', T(0, 1.77, 0)));
  }
  // arms (sleeve color = top), hands skin
  for (const s of [1, -1]) {
    const u = s > 0 ? 'uArmL' : 'uArmR', l = s > 0 ? 'lArmL' : 'lArmR';
    const x = 0.21 * s * b;
    parts.push(part(new THREE.CapsuleGeometry(0.058 * b, 0.2, 2, 6), u, look.top, T(x, 1.29, 0)));
    parts.push(part(new THREE.CapsuleGeometry(0.05, 0.19, 2, 6), l, look.jacket || look.hat === 'cop' ? look.top : look.skin, T(x, 1.02, 0)));
    parts.push(part(new THREE.BoxGeometry(0.07, 0.1, 0.05), l, look.skin, T(x, 0.87, 0)));
    // legs
    const th = s > 0 ? 'thighL' : 'thighR', sh = s > 0 ? 'shinL' : 'shinR';
    parts.push(part(new THREE.CapsuleGeometry(0.078 * b, 0.3, 2, 6), th, look.bottom, T(0.1 * s, 0.73, 0)));
    parts.push(part(new THREE.CapsuleGeometry(0.062, 0.32, 2, 6), sh, look.bottom, T(0.1 * s, 0.31, 0)));
    parts.push(part(new THREE.BoxGeometry(0.1, 0.07, 0.24), sh, look.shoes, T(0.1 * s, 0.035, 0.04)));
  }
  if (look.jacket) parts.push(part(taperedBox(torsoW + 0.03, 0.36 * b, 0.2, 0.27, 0.25), 'spine', look.top, T(0, 1.0, 0)));
  return mergeGeometries(parts, false);
}

let sharedMat = null;
export function humanMaterial() {
  if (!sharedMat) sharedMat = mat('human');
  return sharedMat;
}

export class Human {
  constructor(look) {
    this.look = look;
    this.root = new THREE.Group();
    const bones = {};
    for (const n of BONES) {
      const b = new THREE.Bone(); b.name = n;
      const p = J[n], pp = PARENT[n] ? J[PARENT[n]] : [0, 0, 0];
      b.position.set(p[0] - pp[0], p[1] - pp[1], p[2] - pp[2]);
      bones[n] = b;
    }
    for (const n of BONES) if (PARENT[n]) bones[PARENT[n]].add(bones[n]);
    this.bones = bones;
    this.mesh = new THREE.SkinnedMesh(buildGeometry(look), humanMaterial());
    this.mesh.add(bones.hips);
    this.mesh.bind(new THREE.Skeleton(BONES.map(n => bones[n])));
    this.mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.4);
    this.mesh.castShadow = true;
    this.root.add(this.mesh);
    this.phase = Math.random() * 10;
    this.anim = 'idle'; this.animT = 0; this.blendSpeed = 0;
    this.gun = null;
  }
  addGun() {
    if (this.gun) return;
    const g = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.09, 0.2), mat('gunMetal'));
    g.position.set(0, -0.3, 0.07);
    this.bones.lArmR.add(g); this.gun = g;
  }
  showGun(v) { if (this.gun) this.gun.visible = v; }
  showCell(v) { // '95 witnesses call it in on a flip phone held in the right hand
    if (v && !this.cell) {
      const c = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.13, 0.025), mat('cellPhone'));
      c.position.set(0, -0.3, 0.05); this.bones.lArmR.add(c); this.cell = c;
    }
    if (this.cell) this.cell.visible = v;
  }
  // anim: idle | walk | run | cower | phone | handsup | kneel | aim | punch | dead | cuffed | fight | tackle | sit
  pose(anim, speed, dt, opts = {}) {
    if (anim !== this.anim) { this.anim = anim; this.animT = 0; }
    this.animT += dt;
    const B = this.bones;
    const t = this.animT;
    // reset
    for (const n of BONES) B[n].rotation.set(0, 0, 0);
    B.hips.position.set(0, J.hips[1], 0);
    this.mesh.rotation.set(0, 0, 0); this.mesh.position.set(0, 0, 0);
    const breathe = Math.sin(this.phase * 0.5 + t * 1.6) * 0.02;
    switch (anim) {
      case 'walk': case 'run': {
        const run = anim === 'run';
        const f = run ? 1.55 : 1.0;
        this.phase += dt * speed * (run ? 2.6 : 3.2) * 0.95;
        const p = this.phase;
        const a = run ? 0.85 : 0.5;
        B.thighL.rotation.x = Math.sin(p) * a; B.thighR.rotation.x = -Math.sin(p) * a;
        B.shinL.rotation.x = Math.max(0, -Math.cos(p)) * a * 1.3 + (run ? 0.3 : 0.05);
        B.shinR.rotation.x = Math.max(0, Math.cos(p)) * a * 1.3 + (run ? 0.3 : 0.05);
        B.uArmL.rotation.x = -Math.sin(p) * a * 0.8; B.uArmR.rotation.x = Math.sin(p) * a * 0.8;
        B.lArmL.rotation.x = -(run ? 1.3 : 0.25); B.lArmR.rotation.x = -(run ? 1.3 : 0.25);
        B.uArmL.rotation.z = 0.08; B.uArmR.rotation.z = -0.08;
        B.spine.rotation.x = run ? 0.22 : 0.04; B.spine.rotation.y = Math.sin(p) * 0.12;
        B.hips.position.y = J.hips[1] - Math.abs(Math.cos(p)) * (run ? 0.06 : 0.03) + (run ? 0.0 : 0);
        B.hips.rotation.y = -Math.sin(p) * 0.1;
        if (opts.aim) this.aimArms(opts.aimPitch || 0);
        void f;
        break;
      }
      case 'cower': {
        B.hips.position.y = 0.55;
        B.thighL.rotation.x = -1.5; B.thighR.rotation.x = -1.5; B.shinL.rotation.x = 2.2; B.shinR.rotation.x = 2.2;
        B.spine.rotation.x = 0.8; B.head.rotation.x = 0.4;
        B.uArmL.rotation.x = -2.5; B.uArmR.rotation.x = -2.5; B.lArmL.rotation.x = -1.8; B.lArmR.rotation.x = -1.8;
        B.uArmL.rotation.z = -0.3; B.uArmR.rotation.z = 0.3;
        B.spine.rotation.z = Math.sin(t * 30) * 0.02;
        break;
      }
      case 'phone': {
        B.uArmR.rotation.x = -0.35; B.uArmR.rotation.z = -0.55; B.lArmR.rotation.x = -2.5; B.lArmR.rotation.y = 0.6;
        B.head.rotation.z = -0.15; B.spine.rotation.x = breathe;
        B.uArmL.rotation.x = -0.6 + Math.sin(t * 3) * 0.3; B.lArmL.rotation.x = -0.8;
        break;
      }
      case 'handsup': case 'kneel': {
        B.uArmL.rotation.z = 2.7; B.uArmR.rotation.z = -2.7; B.lArmL.rotation.z = 0.4; B.lArmR.rotation.z = -0.4;
        if (anim === 'kneel') {
          B.hips.position.y = 0.55; B.thighL.rotation.x = -1.4; B.shinL.rotation.x = 1.4;
          B.thighR.rotation.x = 0.2; B.shinR.rotation.x = 1.5; B.uArmL.rotation.x = -0.2; B.uArmR.rotation.x = -0.2;
          B.uArmL.rotation.z = 2.6; B.uArmR.rotation.z = -2.6; B.lArmL.rotation.x = -1.6; B.lArmR.rotation.x = -1.6;
        }
        B.spine.rotation.x = breathe;
        break;
      }
      case 'cuffed': {
        B.uArmL.rotation.x = 0.5; B.uArmR.rotation.x = 0.5; B.uArmL.rotation.z = -0.25; B.uArmR.rotation.z = 0.25;
        B.lArmL.rotation.x = -0.4; B.lArmR.rotation.x = -0.4; B.spine.rotation.x = 0.15; B.head.rotation.x = 0.35;
        if (speed > 0.2) { this.phase += dt * speed * 3; B.thighL.rotation.x = Math.sin(this.phase) * 0.4; B.thighR.rotation.x = -Math.sin(this.phase) * 0.4; }
        break;
      }
      case 'aim': {
        this.aimArms(opts.aimPitch || 0);
        B.spine.rotation.x = breathe;
        if (speed > 0.2) { this.phase += dt * speed * 3; B.thighL.rotation.x = Math.sin(this.phase) * 0.4; B.thighR.rotation.x = -Math.sin(this.phase) * 0.4; B.shinL.rotation.x = 0.2; B.shinR.rotation.x = 0.2; }
        break;
      }
      case 'punch': case 'fight': {
        // guard stance with alternating jabs
        const cycle = anim === 'punch' ? Math.min(1, t / 0.28) : (t * 1.6) % 1;
        const ext = Math.sin(Math.min(1, cycle) * Math.PI);
        const right = anim === 'punch' ? (opts.combo || 0) % 2 === 0 : Math.floor(t * 1.6) % 2 === 0;
        B.uArmL.rotation.x = -1.2; B.lArmL.rotation.x = -1.6; B.uArmR.rotation.x = -1.2; B.lArmR.rotation.x = -1.6;
        B.uArmL.rotation.z = -0.3; B.uArmR.rotation.z = 0.3;
        if (right) { B.uArmR.rotation.x = -1.2 - ext * 0.35; B.lArmR.rotation.x = -1.6 + ext * 1.5; B.spine.rotation.y = -ext * 0.4; }
        else { B.uArmL.rotation.x = -1.2 - ext * 0.35; B.lArmL.rotation.x = -1.6 + ext * 1.5; B.spine.rotation.y = ext * 0.4; }
        B.thighL.rotation.x = -0.25; B.thighR.rotation.x = 0.25; B.shinL.rotation.x = 0.3; B.shinR.rotation.x = 0.3;
        B.hips.position.y = J.hips[1] - 0.05;
        if (speed > 0.3) { this.phase += dt * speed * 3; B.thighL.rotation.x += Math.sin(this.phase) * 0.4; B.thighR.rotation.x -= Math.sin(this.phase) * 0.4; }
        break;
      }
      case 'tackle': {
        B.spine.rotation.x = 1.0; B.uArmL.rotation.x = -2.6; B.uArmR.rotation.x = -2.6;
        B.thighL.rotation.x = 0.6; B.thighR.rotation.x = -0.8; B.hips.position.y = 0.8;
        break;
      }
      case 'stagger': {
        B.spine.rotation.x = -0.4 * Math.max(0, 1 - t * 2); B.head.rotation.x = -0.5 * Math.max(0, 1 - t * 2);
        B.uArmL.rotation.z = 0.6; B.uArmR.rotation.z = -0.6;
        break;
      }
      case 'dead': case 'down': {
        const k = Math.min(1, t / 0.45);
        this.mesh.rotation.x = -Math.PI / 2 * k;
        this.mesh.position.y = 0.12 * k; this.mesh.position.z = 0.9 * k;
        B.uArmL.rotation.z = 1.2 * k; B.uArmR.rotation.z = -0.4 * k; B.thighL.rotation.x = 0.3 * k; B.shinL.rotation.x = 0.5 * k;
        B.head.rotation.y = 0.6 * k;
        if (anim === 'down' && opts.cuffed) { B.uArmL.rotation.z = -0.2; B.uArmR.rotation.z = 0.2; B.uArmL.rotation.x = 0.4; B.uArmR.rotation.x = 0.4; }
        break;
      }
      case 'sit': {
        B.thighL.rotation.x = -1.5; B.thighR.rotation.x = -1.5; B.shinL.rotation.x = 1.5; B.shinR.rotation.x = 1.5;
        B.hips.position.y = 0.48;
        break;
      }
      default: { // idle
        B.spine.rotation.x = breathe; B.uArmL.rotation.z = 0.08; B.uArmR.rotation.z = -0.08;
        B.head.rotation.y = Math.sin(this.phase * 0.3 + t * 0.4) * 0.3;
        B.lArmL.rotation.x = -0.1; B.lArmR.rotation.x = -0.1;
        if (opts.armed) { B.uArmR.rotation.x = -0.3; B.lArmR.rotation.x = -0.5; }
      }
    }
  }
  aimArms(pitch) {
    const B = this.bones;
    B.uArmR.rotation.x = -Math.PI / 2 - pitch; B.uArmR.rotation.z = -0.15; B.lArmR.rotation.x = -0.05;
    B.uArmL.rotation.x = -Math.PI / 2 - pitch + 0.1; B.uArmL.rotation.z = -0.65; B.lArmL.rotation.x = -0.35;
    B.spine.rotation.y = 0.08; B.head.rotation.x = pitch * 0.5;
  }
}
