// Distant crowd: skinned pedestrians stay inside 25 m. Beyond that a VAT walker is instanced,
// and past 70 m the walker becomes a camera-facing impostor.
import * as THREE from 'three';
import { mat } from '../render/registry.js';

const FRAMES = 8;
const VERTS = 24;

function walkerGeo() {
  // 6 boxes worth of corners, packed as a simple standing figure. VAT offsets animate the legs.
  const parts = [];
  const box = (w, h, d, x, y, z) => {
    const g = new THREE.BoxGeometry(w, h, d);
    g.translate(x, y, z);
    parts.push(g);
  };
  box(0.34, 0.62, 0.2, 0, 1.12, 0);
  box(0.22, 0.22, 0.22, 0, 1.56, 0);
  box(0.12, 0.7, 0.12, -0.1, 0.4, 0);
  box(0.12, 0.7, 0.12, 0.1, 0.4, 0);
  const geos = parts;
  const merged = [];
  let v = 0;
  const pos = [], nrm = [], uv = [], idx = [];
  for (const g of geos) {
    const p = g.attributes.position, n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nrm.push(n.getX(i), n.getY(i), n.getZ(i)); uv.push(0, 0); }
    const ix = g.index;
    for (let i = 0; i < ix.count; i++) idx.push(ix.getX(i) + v);
    v += p.count;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.userData.vertCount = v;
  return geo;
}

function bakeVat(vertCount) {
  const data = new Float32Array(vertCount * FRAMES * 4);
  for (let f = 0; f < FRAMES; f++) {
    const swing = Math.sin((f / FRAMES) * Math.PI * 2) * 0.16;
    for (let i = 0; i < vertCount; i++) {
      const o = (f * vertCount + i) * 4;
      // legs are the last two boxes; swing them opposite each other
      const leg = i >= 16 ? (i < 20 ? 1 : -1) : 0;
      data[o] = 0;
      data[o + 1] = leg ? Math.abs(swing) * 0.15 : 0;
      data[o + 2] = leg * swing;
      data[o + 3] = 1;
    }
  }
  const tex = new THREE.DataTexture(data, vertCount, FRAMES, THREE.RGBAFormat, THREE.FloatType);
  tex.needsUpdate = true;
  tex.magFilter = tex.minFilter = THREE.NearestFilter;
  return tex;
}

export class CrowdLod {
  constructor(game) {
    this.g = game;
    this.geo = walkerGeo();
    this.vat = bakeVat(this.geo.userData.vertCount);
    this.max = 180;
    const shader = mat('crowdVat', { vat: this.vat, verts: this.geo.userData.vertCount });
    shader.uniforms.tVat.value = this.vat;
    shader.uniforms.uVerts.value = this.geo.userData.vertCount;
    this.vatMesh = new THREE.InstancedMesh(this.geo, shader, this.max);
    this.vatMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.vatMesh.frustumCulled = false;
    this.vatMesh.count = 0;
    const phase = new Float32Array(this.max);
    const tint = new Float32Array(this.max * 3);
    this.vatMesh.geometry = this.geo.clone();
    this.vatMesh.geometry.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phase, 1));
    this.vatMesh.geometry.setAttribute('aTint', new THREE.InstancedBufferAttribute(tint, 3));
    game.scene.add(this.vatMesh);

    const impGeo = new THREE.PlaneGeometry(0.7, 1.7);
    impGeo.translate(0, 0.85, 0);
    this.impMesh = new THREE.InstancedMesh(impGeo, mat('crowdImpostor'), this.max);
    this.impMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.impMesh.frustumCulled = false;
    this.impMesh.count = 0;
    game.scene.add(this.impMesh);
    this.dummy = new THREE.Object3D();
  }

  update(time) {
    const cam = this.g.camera.position;
    const peds = this.g.peds || [];
    let vi = 0, ii = 0;
    const phase = this.vatMesh.geometry.getAttribute('aPhase');
    const tint = this.vatMesh.geometry.getAttribute('aTint');
    for (const p of peds) {
      if (p.dead || p.role === 'cop' && p.human?.root?.visible === false) { /* keep going */ }
      const d = Math.hypot(p.x - cam.x, p.z - cam.z);
      const root = p.human?.root;
      if (!root) continue;
      if (d <= 25) {
        root.visible = !p.flags?.hidden;
        if (p.umbrella) p.umbrella.visible = d > 3.4;
        continue;
      }
      root.visible = false;
      if (p.umbrella) p.umbrella.visible = false;
      if (d <= 70 && vi < this.max) {
        this.dummy.position.set(p.x, p.y || 0, p.z);
        this.dummy.rotation.set(0, p.h || 0, 0);
        this.dummy.updateMatrix();
        this.vatMesh.setMatrixAt(vi, this.dummy.matrix);
        phase.setX(vi, (p.id || vi) * 0.17);
        const top = p.look?.top || '#3a342c';
        const c = new THREE.Color(top);
        tint.setXYZ(vi, c.r, c.g, c.b);
        vi++;
      } else if (ii < this.max) {
        this.dummy.position.set(p.x, p.y || 0, p.z);
        this.dummy.rotation.set(0, Math.atan2(cam.x - p.x, cam.z - p.z), 0);
        this.dummy.updateMatrix();
        this.impMesh.setMatrixAt(ii, this.dummy.matrix);
        ii++;
      }
    }
    this.vatMesh.count = vi;
    this.impMesh.count = ii;
    this.vatMesh.instanceMatrix.needsUpdate = true;
    this.impMesh.instanceMatrix.needsUpdate = true;
    phase.needsUpdate = true;
    tint.needsUpdate = true;
    this.vatMesh.material.uniforms.uTime.value = time;
  }
}
