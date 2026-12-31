// glTF character with the same interface as the procedural Human (root, pose, aimArms, addGun/showGun/showCell),
// so peds, cops and the player can switch to imported models (models.js manifest) without touching AI code.
// Animation: AnimationMixer clips mapped from our anim names, with fallbacks; aiming is a rig-agnostic
// arm override applied after the mixer; death/down without a clip tips the model over procedurally.
import * as THREE from 'three';
import { useEnv } from '../render/photo.js';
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

// Palette characters (tools/build-people.mjs): one material whose 16-cell palette texture holds every
// original material colour. Each ped gets its own tiny palette so clothes, skin and hair follow its look.
const _c = new THREE.Color();
function paletteMaterial(base, tint, look) {
  const { cells, colors } = base.userData, N = 16, data = new Uint8Array(N * 4).fill(255);
  for (const [name, i] of Object.entries(cells)) {
    const f = tint[name] || (/^skin/i.test(name) ? 'skin' : /^hair/i.test(name) || name === 'Eyebrows' || name === 'Moustache' ? 'hair' : null);
    if (f && look?.[f]) { _c.set(look[f]); if (/darker/i.test(name)) _c.multiplyScalar(0.8); if (name === 'Eyebrows') _c.multiplyScalar(0.6); }
    else _c.setRGB(colors[i][0], colors[i][1], colors[i][2]); // stored linear
    _c.getRGB(_c, THREE.SRGBColorSpace);
    data[i * 4] = Math.round(_c.r * 255); data[i * 4 + 1] = Math.round(_c.g * 255); data[i * 4 + 2] = Math.round(_c.b * 255);
  }
  const t = new THREE.DataTexture(data, N, 1); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = t.minFilter = THREE.NearestFilter; t.needsUpdate = true;
  const m = base.clone(); m.map = t; m.userData = { adopted: false }; m.roughness = 0.82; m.metalness = 0;
  return m;
}

// Rocketbox cast: keep the authored maps and split the response by material name.
const CAST_SLOT = /^(skin|eyes|hair|cloth|pants|shirt|tie|leather|beanie)(\.\d+)?$/;
function rimPatch(m, rim) {
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (shader, renderer) => {
    prev?.(shader, renderer);
    shader.uniforms.uCastRim = { value: rim };
    shader.fragmentShader = 'uniform float uCastRim;\n' + shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `vec3 castView = normalize(vViewPosition);
       float castRim = pow(1.0 - saturate(dot(normal, castView)), 2.6);
       outgoingLight += castRim * uCastRim * vec3(0.72, 0.78, 0.9);
       #include <opaque_fragment>`
    );
    // Cheap subsurface: wrap the diffuse so ears and the nose stay warm in shade.
    if (m.userData.castSkin) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
         reflectedLight.directDiffuse += vec3(0.18, 0.05, 0.03) * (1.0 - saturate(dot(normal, normalize(vViewPosition)))) * 0.15;`
      );
    }
  };
}
function castMaterial(src) {
  const slot = (src.name || '').replace(/\.\d+$/, '');
  if (!CAST_SLOT.test(src.name || '')) return null;
  const m = new THREE.MeshPhysicalMaterial({
    name: src.name, map: src.map || null, normalMap: src.normalMap || null,
    roughnessMap: src.roughnessMap || null,
    roughness: src.roughnessMap ? 1 : 0.7, metalness: 0, envMapIntensity: 0.95,
  });
  if (src.normalScale) m.normalScale.copy(src.normalScale);
  m.userData.noSnow = true;
  if (slot === 'skin') {
    m.roughness = 0.46; m.sheen = 0.35; m.sheenColor = new THREE.Color(0.62, 0.28, 0.2); m.sheenRoughness = 0.55;
    m.userData.castSkin = true; rimPatch(m, 0.2);
  } else if (slot === 'hair') {
    m.roughness = 0.5; m.anisotropy = 0.7; m.alphaTest = 0.38; m.transparent = false; m.side = THREE.DoubleSide;
    rimPatch(m, 0.16);
  } else if (slot === 'eyes') {
    m.roughness = 0.08; m.clearcoat = 1; m.clearcoatRoughness = 0.04; rimPatch(m, 0.08);
  } else if (slot === 'leather') {
    // Night street lights crush dark hide. Keep a worn sheen and a cool rim so the jacket stays readable.
    if (!src.roughnessMap) m.roughness = 0.42;
    m.sheen = 0.34; m.sheenRoughness = 0.46; m.sheenColor = new THREE.Color(0.38, 0.26, 0.18);
    m.clearcoat = 0.16; m.clearcoatRoughness = 0.52;
    m.envMapIntensity = 1.05;
    rimPatch(m, 0.22);
  } else if (slot === 'beanie') {
    m.roughness = 0.88; m.sheen = 0.22; m.sheenRoughness = 0.8; m.sheenColor = new THREE.Color(0.18, 0.18, 0.2);
    rimPatch(m, 0.08);
  } else if (slot === 'pants') {
    m.roughness = 0.78; m.sheen = 0.12; m.sheenRoughness = 0.8; m.sheenColor = new THREE.Color(0.22, 0.26, 0.32);
    rimPatch(m, 0.18);
  } else {
    m.roughness = slot === 'cloth' ? 0.68 : 0.76; m.sheen = 0.16; m.sheenRoughness = 0.72; m.sheenColor = new THREE.Color(0.35, 0.32, 0.28);
    rimPatch(m, 0.1);
  }
  return m;
}
function dressCast(material) {
  if (Array.isArray(material)) return material.map(dressCast);
  const cast = material && castMaterial(material);
  return adoptMaterial(cast || material);
}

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
        const pal = o.material?.userData?.cells ? paletteMaterial(o.material, tint, look) : null;
        if (pal) { o.material = adoptMaterial(pal); o.material.userData.noSnow = true; return; }
        const f = tint[o.material?.name] || tint[o.name];
        let tc = f && look?.[f] ? look[f] : undefined;
        if (tc && entry.smooth === false) tc = '#' + new THREE.Color(tc).lerp(new THREE.Color(1, 1, 1), 0.55).getHexString(); // textured cast: tint lightly, keep the cloth texture's own colours
        const dressed = dressCast(o.material);
        o.material = tc ? adoptMaterial(dressed, { tint: tc }) : dressed;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const mm of mats) if (mm) { mm.userData.noSnow = true; if (entry.smooth === false && mm.isMeshStandardMaterial) useEnv(mm, 1.0); } // no snow caps on people; image-based fill light on the textured cast
      }
    });
    const find = (n) => n && (inst.getObjectByName(n) || inst.getObjectByName(n.replace(/[:\s]/g, '')) || inst.getObjectByName(n.replace(/[:\s]+/g, '_')));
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
    if (entry.hat === 'cop' && this.bones.head) this.addCopCap(entry.height || 1.8);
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
    else if ((anim === 'handsup' || anim === 'kneel') && !this.actions.handsup) {
      const q = this.root.getWorldQuaternion(_q); this.pointArms(_d.set(0, 1, 0.15).applyQuaternion(q).normalize());
    } else if (anim === 'cuffed' && !this.actions.cuffed) {
      const q = this.root.getWorldQuaternion(_q); this.pointArms(_d.set(0, -1, -0.35).applyQuaternion(q).normalize());
    }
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
  addCopCap(height) { // eight-point-ish patrol cap: crown, band, visor, shield
    this.root.updateMatrixWorld(true);
    const hy = this.bones.head.getWorldPosition(new THREE.Vector3()).y;
    const g = new THREE.Group();
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.115, 0.07, 10), mat('copCap'));
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.116, 0.116, 0.045, 10), mat('gunMetal'));
    const visor = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.012, 10, 1, false, -1.1, 2.2), mat('gunMetal'));
    const shield = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.045, 0.01), mat('badgeGold'));
    crown.position.y = 0.06; band.position.y = 0.012; visor.position.set(0, -0.005, 0.06); visor.scale.z = 1.3; shield.position.set(0, 0.03, 0.118);
    g.add(crown, band, visor, shield);
    const top = height - 0.06 - hy; // cap sits on the crown of the head
    const h = this.bones.head; h.add(g);
    const s = h.getWorldScale(new THREE.Vector3()), rs = this.root.getWorldScale(new THREE.Vector3());
    g.scale.set(rs.x / (s.x || 1), rs.y / (s.y || 1), rs.z / (s.z || 1)); g.position.set(0, top * rs.y / (s.y || 1), 0);
    g.traverse(o => { if (o.isMesh) o.castShadow = true; });
    this.cap = g;
  }
  // point both upper arms along a world direction (hands up / cuffed behind)
  pointArms(dirWorld) {
    this.root.updateMatrixWorld(true);
    for (const b of [this.bones.uArmR, this.bones.uArmL]) {
      const child = b?.children.find(c => c.isBone); if (!child || !b.parent) continue;
      const pq = b.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
      b.quaternion.setFromUnitVectors(child.position.clone().normalize(), dirWorld.clone().applyQuaternion(pq).normalize());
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
  const e = models().human(role, seed, look ? !!look.female : undefined);
  if (e) { try { return new GltfHuman(e, look); } catch (err) { console.warn('[models] human fallback', role, err); } }
  return new Human(look);
}
