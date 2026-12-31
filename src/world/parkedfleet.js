// Instanced 1980s parked cars lining both curbs. Visual fleet only: stealable cars stay real Vehicles.
import * as THREE from 'three';
import * as L from './layout.js';
import { parkedCarParts, CIV_COLORS } from '../entities/vehicle.js';
import { mat } from '../render/registry.js';

const TYPES = ['sedan', 'coupe', 'wagon', 'compact', 'van', 'taxi', 'sedan'];
const STEP = 6.05;

function hash(n) { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); }

function paintFor(type, era, seed) {
  if (type === 'taxi') return new THREE.Color('#e8bc2a');
  const pal = CIV_COLORS[era] || CIV_COLORS[1985];
  const c = new THREE.Color(pal[Math.floor(seed * pal.length) % pal.length]);
  // Night streets swallow the darkest factory paints; lift them so the curb line still reads.
  c.offsetHSL(0, 0.04, 0.16);
  return c;
}

export class ParkedFleet {
  constructor(game) {
    this.g = game;
    this.slots = [];
    this.group = new THREE.Group();
    this.group.name = 'parkedFleet';
    game.scene.add(this.group);
    this.colliders = [];
    this.build();
  }

  occupy(x, z) {
    for (const c of this.g.vehicles) if (Math.hypot(c.x - x, c.z - z) < 5.4) return true;
    return false;
  }

  push(type, x, z, h, seed) {
    if (this.occupy(x, z)) return;
    if (L.isSolid(x, z)) return;
    this.slots.push({ type, x, z, h, seed });
    const D = parkedCarParts(type, this.g.era || 1985);
    this.colliders.push({ x, z, h, halfL: D.halfL, halfW: D.halfW, speed: 0, fwdSpeed: 0, mode: 'parked', driver: null, staticParked: true, id: 100000 + this.colliders.length, def: { mass: 1600 } });
  }

  line(ax, az, dx, dz, len, nx, nz, side, curb, seed0) {
    const era = this.g.era || 1985;
    const h = Math.atan2(dx * (side > 0 ? 1 : -1), dz * (side > 0 ? 1 : -1));
    let s = 4.2 + hash(seed0) * 1.4;
    let i = 0;
    while (s < len - 4.2) {
      const gap = hash(seed0 + i * 3.1);
      if (gap > 0.16) {
        const type = TYPES[Math.floor(hash(seed0 + i * 7.7) * TYPES.length) % TYPES.length];
        const x = ax + dx * s + nx * side * curb;
        const z = az + dz * s + nz * side * curb;
        this.push(type, x, z, h, hash(seed0 + i * 11.3 + (era * 0.01)));
      }
      s += STEP + (hash(seed0 + i * 5.5) - 0.5) * 0.7;
      i++;
    }
  }

  buildGrid() {
    for (let i = 0; i <= L.NBX; i++) {
      for (let j = 0; j < L.NBZ; j++) {
        const z0 = L.stZ(j) + L.SWD / 2 + 7.5, z1 = L.stZ(j + 1) - L.SWD / 2 - 7.5;
        const len = z1 - z0; if (len < 10) continue;
        const dir = L.aveDir(i);
        for (const side of [-1, 1]) {
          const x = L.aveX(i) + side * (L.AW / 2 - 1.22);
          // heading follows the parking side's traffic direction
          const h = dir * side > 0 ? 0 : Math.PI;
          let s = 1.2 + hash(i * 19 + j * 7 + side) * 1.6, k = 0;
          while (s < len - 2.4) {
            if (hash(i * 31 + j * 13 + k * 3 + side) > 0.15) {
              const type = TYPES[Math.floor(hash(i + j * 5 + k * 9) * TYPES.length) % TYPES.length];
              this.push(type, x, z0 + s, side > 0 ? (dir > 0 ? 0 : Math.PI) : (dir > 0 ? Math.PI : 0), hash(i * 3 + j + k));
            }
            s += STEP + (hash(i * 8 + j + k) - 0.5) * 0.55;
            k++;
          }
          void h;
        }
      }
    }
    for (let j = 0; j <= L.NBZ; j++) {
      for (let i = 0; i < L.NBX; i++) {
        const x0 = L.aveX(i) + L.AW / 2 + 7.5, x1 = L.aveX(i + 1) - L.AW / 2 - 7.5;
        const len = x1 - x0; if (len < 10) continue;
        const dir = L.stDir(j);
        for (const side of [-1, 1]) {
          const z = L.stZ(j) + side * (L.SWD / 2 - 1.18);
          let s = 1.4 + hash(i * 11 + j * 17 + side) * 1.4, k = 0;
          while (s < len - 2.4) {
            if (hash(i * 23 + j * 5 + k * 4 + side) > 0.18) {
              const type = TYPES[Math.floor(hash(i * 2 + j + k * 6) * TYPES.length) % TYPES.length];
              const face = side > 0 ? (dir > 0 ? Math.PI / 2 : -Math.PI / 2) : (dir > 0 ? -Math.PI / 2 : Math.PI / 2);
              this.push(type, x0 + s, z, face, hash(i + j * 4 + k));
            }
            s += STEP + (hash(i + j * 9 + k) - 0.5) * 0.5;
            k++;
          }
        }
      }
    }
  }

  buildMap() {
    const W = this.g.city;
    if (!W?.roads) return;
    for (const r of W.roads) {
      if (r.svc || r.hw < 3.4) continue;
      for (const s of r.segs) {
        if (s.len < 16) continue;
        for (const side of [-1, 1]) {
          const nx = -s.dz, nz = s.dx;
          this.line(s.ax, s.az, s.dx, s.dz, s.len, nx, nz, side, s.hw - 1.2, r.id * 13 + side * 9 + s.ax);
        }
      }
    }
  }

  build() {
    if (this.g.mapMode) this.buildMap();
    else this.buildGrid();
    const era = this.g.era || 1985;
    const by = new Map();
    for (const sl of this.slots) {
      if (!by.has(sl.type)) by.set(sl.type, []);
      by.get(sl.type).push(sl);
    }
    this.meshes = [];
    const bodyMat = mat('carPaint', { color: '#ffffff' });
    bodyMat.vertexColors = false;
    const glassMat = mat('carGlass');
    const trimMat = mat('carTrim');
    const dummy = new THREE.Object3D();
    this.zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (const [type, list] of by) {
      const P = parkedCarParts(type, era);
      const body = new THREE.InstancedMesh(P.body, bodyMat, list.length);
      const glass = new THREE.InstancedMesh(P.glass, glassMat, list.length);
      const trim = new THREE.InstancedMesh(P.trim, trimMat, list.length);
      const lod = new THREE.InstancedMesh(P.lod, bodyMat, list.length);
      list.forEach((sl, i) => {
        dummy.position.set(sl.x, 0, sl.z);
        dummy.rotation.set(0, sl.h, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        sl.matrix = dummy.matrix.clone();
        body.setMatrixAt(i, dummy.matrix);
        glass.setMatrixAt(i, dummy.matrix);
        trim.setMatrixAt(i, dummy.matrix);
        lod.setMatrixAt(i, this.zero);
        const col = paintFor(type, era, sl.seed);
        body.setColorAt(i, col);
        lod.setColorAt(i, col);
      });
      for (const m of [body, glass, trim, lod]) {
        m.instanceMatrix.needsUpdate = true;
        if (m.instanceColor) m.instanceColor.needsUpdate = true;
        m.castShadow = m !== lod;
        m.receiveShadow = true;
        m.frustumCulled = true;
        m.computeBoundingSphere();
        this.group.add(m);
      }
      this.meshes.push({ body, glass, trim, lod, list });
    }
    this.impostors = this.makeImpostors();
  }

  makeImpostors() {
    const geo = new THREE.PlaneGeometry(4.6, 1.5);
    const im = new THREE.InstancedMesh(geo, mat('parkedImpostor'), Math.max(1, this.slots.length));
    this.slots.forEach((sl, i) => {
      im.setMatrixAt(i, this.zero);
      im.setColorAt(i, paintFor(sl.type, this.g.era || 1985, sl.seed));
    });
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.frustumCulled = true;
    im.computeBoundingSphere();
    this.group.add(im);
    return im;
  }

  near(x, z, r) {
    const out = [];
    for (const c of this.colliders) if (Math.abs(c.x - x) < r + 4 && Math.abs(c.z - z) < r + 4) out.push(c);
    return out;
  }

  update(cam) {
    const cx = cam?.x ?? 0, cz = cam?.z ?? 0;
    const dummy = this._dummy || (this._dummy = new THREE.Object3D());
    // Per-instance LOD: full shells inside 55 m, merged bodies to 130 m, then a painted impostor.
    for (const m of this.meshes) {
      m.list.forEach((sl, i) => {
        const dist = Math.hypot(sl.x - cx, sl.z - cz);
        const full = dist < 55, mid = dist < 130;
        m.body.setMatrixAt(i, full ? sl.matrix : this.zero);
        m.glass.setMatrixAt(i, full ? sl.matrix : this.zero);
        m.trim.setMatrixAt(i, full ? sl.matrix : this.zero);
        m.lod.setMatrixAt(i, !full && mid ? sl.matrix : this.zero);
      });
      for (const mesh of [m.body, m.glass, m.trim, m.lod]) mesh.instanceMatrix.needsUpdate = true;
    }
    this.slots.forEach((sl, i) => {
      const dist = Math.hypot(sl.x - cx, sl.z - cz);
      if (dist >= 130) {
        dummy.position.set(sl.x, 0.75, sl.z);
        dummy.rotation.set(0, sl.h, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        this.impostors.setMatrixAt(i, dummy.matrix);
      } else this.impostors.setMatrixAt(i, this.zero);
    });
    this.impostors.instanceMatrix.needsUpdate = true;
  }
}
