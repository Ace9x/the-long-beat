// Pooled particles (one draw call per texture) + bullet tracers + muzzle flash light.
import * as THREE from 'three';

const VS = `
attribute float aSize; attribute float aAlpha; attribute vec3 aColor;
varying float vAlpha; varying vec3 vColor; varying float vFog;
uniform float uScale;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * uScale / max(0.5, -mv.z);
  gl_Position = projectionMatrix * mv;
  vAlpha = aAlpha; vColor = aColor; vFog = clamp(-mv.z / 260.0, 0.0, 1.0);
}`;
const FS = `
uniform sampler2D uMap; varying float vAlpha; varying vec3 vColor; varying float vFog;
void main(){ vec4 t = texture2D(uMap, gl_PointCoord); gl_FragColor = vec4(vColor * t.rgb, t.a * vAlpha * (1.0 - vFog)); }`;

export class Particles {
  constructor(scene, tex, n = 600, additive = false) {
    this.n = n; this.i = 0;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(n * 3); this.size = new Float32Array(n); this.alpha = new Float32Array(n); this.col = new Float32Array(n * 3);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3));
    this.geo = g;
    this.mat = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, uniforms: { uMap: { value: tex }, uScale: { value: 400 } }, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false;
    scene.add(this.points);
    this.p = Array.from({ length: n }, () => ({ life: 0, max: 1, vx: 0, vy: 0, vz: 0, s0: 1, s1: 1, a: 1, drag: 0, grav: 0 }));
  }
  emit(x, y, z, vx, vy, vz, life, s0, s1, r, gg, b, a = 1, drag = 0.5, grav = 0) {
    const k = this.i; this.i = (this.i + 1) % this.n;
    const p = this.p[k];
    Object.assign(p, { life, max: life, vx, vy, vz, s0, s1, a, drag, grav });
    this.pos.set([x, y, z], k * 3); this.col.set([r, gg, b], k * 3);
  }
  update(dt) {
    for (let k = 0; k < this.n; k++) {
      const p = this.p[k];
      if (p.life <= 0) { this.alpha[k] = 0; continue; }
      p.life -= dt;
      const t = 1 - p.life / p.max;
      const dr = Math.exp(-p.drag * dt);
      p.vx *= dr; p.vy = p.vy * dr - p.grav * dt; p.vz *= dr;
      this.pos[k * 3] += p.vx * dt; this.pos[k * 3 + 1] += p.vy * dt; this.pos[k * 3 + 2] += p.vz * dt;
      this.size[k] = p.s0 + (p.s1 - p.s0) * t;
      this.alpha[k] = p.a * Math.sin(Math.min(1, t * 4) * Math.PI / 2) * (1 - t);
    }
    for (const a of ['position', 'aSize', 'aAlpha', 'aColor']) this.geo.attributes[a].needsUpdate = true;
  }
}

export class Effects {
  constructor(scene, T) {
    this.steam = new Particles(scene, T.smoke, 900, false);
    this.spark = new Particles(scene, T.glow, 300, true);
    this.blood = new Particles(scene, T.smoke, 200, false);
    // tracers
    const n = 32; this.tn = n; this.ti = 0;
    const g = new THREE.BufferGeometry();
    this.tpos = new Float32Array(n * 6); this.tcol = new Float32Array(n * 6); this.tlife = new Float32Array(n);
    g.setAttribute('position', new THREE.BufferAttribute(this.tpos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.tcol, 3));
    this.tgeo = g;
    const lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    lines.frustumCulled = false; scene.add(lines);
    this.flash = new THREE.PointLight(0xffc070, 0, 14, 2); scene.add(this.flash); this.flashT = 0;
    this.ventT = 0;
  }
  tracer(a, b) {
    const k = this.ti; this.ti = (this.ti + 1) % this.tn;
    this.tpos.set([a.x, a.y, a.z, b.x, b.y, b.z], k * 6); this.tlife[k] = 0.07;
  }
  muzzle(p) {
    this.flash.position.copy(p); this.flash.intensity = 30; this.flashT = 0.06;
    for (let i = 0; i < 4; i++) this.spark.emit(p.x, p.y, p.z, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, 0.06, 0.5, 0.1, 1, 0.75, 0.35, 1, 0);
  }
  impact(p, kind) {
    if (kind === 'flesh') for (let i = 0; i < 8; i++) this.blood.emit(p.x, p.y, p.z, (Math.random() - 0.5) * 2, Math.random() * 1.5, (Math.random() - 0.5) * 2, 0.5, 0.25, 0.6, 0.45, 0.02, 0.02, 0.9, 2, 4);
    else for (let i = 0; i < 6; i++) {
      this.spark.emit(p.x, p.y, p.z, (Math.random() - 0.5) * 6, Math.random() * 4, (Math.random() - 0.5) * 6, 0.25, 0.25, 0.05, 1, 0.8, 0.4, 1, 1, 9);
      this.steam.emit(p.x, p.y, p.z, (Math.random() - 0.5), Math.random() * 0.6, (Math.random() - 0.5), 0.8, 0.4, 1.4, 0.7, 0.68, 0.62, 0.5, 1, 0);
    }
  }
  carSmoke(car, dt) {
    if (car.health > 35 || Math.random() > dt * 25) return;
    const dead = car.health <= 0;
    const fx = Math.sin(car.h), fz = Math.cos(car.h);
    const x = car.x + fx * car.halfL * 0.7, z = car.z + fz * car.halfL * 0.7;
    const c = dead ? 0.12 : 0.55;
    this.steam.emit(x, 1.0, z, (Math.random() - 0.5) * 0.4, 1.6, (Math.random() - 0.5) * 0.4, 2.5, 0.8, 4, c, c, c, dead ? 0.8 : 0.45, 0.3, -0.3);
    if (dead && Math.random() < 0.4) this.spark.emit(x, 1.0, z, (Math.random() - 0.5), 1.5, (Math.random() - 0.5), 0.5, 0.8, 0.2, 1, 0.45, 0.1, 1, 0.5, 0);
  }
  vents(vents, cam, dt, night) {
    this.ventT += dt;
    for (const v of vents) {
      const d = Math.hypot(v.x - cam.x, v.z - cam.z);
      if (d > 140) continue;
      if (Math.random() < dt * (v.stack ? 9 : 5)) {
        const y = v.stack ? 1.9 : 0.1, w = 0.25 + Math.sin(this.ventT * 0.3) * 0.15;
        const c = 0.75 + night * 0.1;
        this.steam.emit(v.x + (Math.random() - 0.5) * 0.4, y, v.z + (Math.random() - 0.5) * 0.4, w + (Math.random() - 0.5) * 0.4, 1.3 + Math.random(), (Math.random() - 0.5) * 0.4, 5 + Math.random() * 2, 1.5, 7, c, c * 0.97, c * 0.94, 0.38, 0.25, -0.05);
      }
    }
  }
  update(dt) {
    this.steam.update(dt); this.spark.update(dt); this.blood.update(dt);
    for (let k = 0; k < this.tn; k++) {
      this.tlife[k] -= dt; const a = Math.max(0, this.tlife[k] / 0.07);
      this.tcol.set([a * 1.5, a * 1.2, a * 0.6, a * 0.3, a * 0.25, a * 0.1], k * 6);
    }
    this.tgeo.attributes.position.needsUpdate = true; this.tgeo.attributes.color.needsUpdate = true;
    if (this.flashT > 0) { this.flashT -= dt; if (this.flashT <= 0) this.flash.intensity = 0; }
  }
}
