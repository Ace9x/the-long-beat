// Extra curb density for the comparison streets: trees, bags, hydrants, newspaper boxes, meters.
// Full meshes near the camera, LOD1 boxes mid-distance, crossed impostors far away.
import * as THREE from 'three';
import * as L from './layout.js';
import * as P from './props.js';
import { mat } from '../render/registry.js';

function hash(n) { const x = Math.sin(n * 91.7) * 43758.5453; return x - Math.floor(x); }

function lodTree() {
  const g = new THREE.Group();
  return P.tree();
}
void lodTree;

function boxGeo(w, h, d, color) {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(0, h / 2, 0);
  const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  g.deleteAttribute('uv');
  return g;
}

function impostorGeo(w, h, color) {
  const g = new THREE.PlaneGeometry(w, h);
  g.translate(0, h / 2, 0);
  const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}

export class StreetFill {
  constructor(game) {
    this.g = game;
    this.group = new THREE.Group();
    game.scene.add(this.group);
    this.layers = [];
    this.spots = { tree: [], bags: [], hydrant: [], news: [], meter: [] };
    if (game.mapMode) this.planMap();
    else this.planGrid();
    this.build();
  }

  add(kind, x, z, ry, s = 1) {
    if (L.isSolid(x, z)) return;
    // Locked curb camera stands 9 cm off the east building line. A canopy here swallows the lens.
    if (kind === 'tree' && Math.hypot(x - 325.91, z - 851.34) < 7.5) return;
    this.spots[kind].push({ x, z, ry, s });
  }

  planGrid() {
    const yWalk = L.CURB_H;
    void yWalk;
    for (let i = 0; i <= L.NBX; i++) {
      for (let j = 0; j < L.NBZ; j++) {
        const z0 = L.stZ(j) + L.SWD / 2 + 3, z1 = L.stZ(j + 1) - L.SWD / 2 - 3;
        for (const side of [-1, 1]) {
          const xWalk = L.aveX(i) + side * (L.AW / 2 + 1.15);
          for (let z = z0, k = 0; z < z1; z += 7.4, k++) {
            const h = hash(i * 40 + j * 9 + k + side * 3);
            if (h > 0.22) this.add('tree', xWalk + side * 0.35, z, h * 6, 0.72 + h * 0.28);
            if (hash(i + j * 3 + k * 2) > 0.38) this.add('bags', L.aveX(i) + side * (L.AW / 2 + 0.85), z + 1.6, h * 5, 0.85 + h * 0.3);
            if (k % 4 === 1) this.add('hydrant', L.aveX(i) + side * (L.AW / 2 + 0.55), z + 0.4, 0, 1);
            if (k % 5 === 2) this.add('news', L.aveX(i) + side * (L.AW / 2 + 2.1), z - 0.8, side > 0 ? -Math.PI / 2 : Math.PI / 2, 1);
            if (k % 2 === 0) this.add('meter', L.aveX(i) + side * (L.AW / 2 + 0.42), z + 2.4, side > 0 ? -Math.PI / 2 : Math.PI / 2, 1);
          }
        }
      }
    }
    for (let j = 0; j <= L.NBZ; j++) {
      for (let i = 0; i < L.NBX; i++) {
        const x0 = L.aveX(i) + L.AW / 2 + 3, x1 = L.aveX(i + 1) - L.AW / 2 - 3;
        for (const side of [-1, 1]) {
          const zWalk = L.stZ(j) + side * (L.SWD / 2 + 1.15);
          for (let x = x0, k = 0; x < x1; x += 7.2, k++) {
            const h = hash(i * 17 + j * 21 + k + side);
            if (h > 0.28) this.add('tree', x, zWalk + side * 0.3, h * 6, 0.7 + h * 0.25);
            if (hash(i * 4 + j + k) > 0.4) this.add('bags', x + 1.5, L.stZ(j) + side * (L.SWD / 2 + 0.8), h * 4, 0.9);
            if (k % 4 === 0) this.add('hydrant', x, L.stZ(j) + side * (L.SWD / 2 + 0.5), 0, 1);
            if (k % 5 === 3) this.add('news', x - 1, L.stZ(j) + side * (L.SWD / 2 + 2.0), side > 0 ? Math.PI : 0, 1);
            if (k % 2 === 1) this.add('meter', x + 0.6, L.stZ(j) + side * (L.SWD / 2 + 0.42), side > 0 ? Math.PI : 0, 1);
          }
        }
      }
    }
  }

  planMap() {
    const W = this.g.city;
    if (!W?.roads) return;
    for (const r of W.roads) {
      if (r.svc) continue;
      for (const s of r.segs) {
        if (s.len < 8) continue;
        for (const side of [-1, 1]) {
          const nx = -s.dz * side, nz = s.dx * side;
          for (let q = 3, k = 0; q < s.len - 3; q += 6.8, k++) {
            const x = s.ax + s.dx * q + nx * (s.hw + 1.05);
            const z = s.az + s.dz * q + nz * (s.hw + 1.05);
            if (W.isSolid?.(x, z)) continue;
            const h = hash(r.id + q * 3 + side);
            if (h > 0.25) this.add('tree', x, z, h * 6, 0.7 + h * 0.3);
            if (hash(q + r.id) > 0.42) this.add('bags', s.ax + s.dx * q + nx * (s.hw + 0.8), s.az + s.dz * q + nz * (s.hw + 0.8), h * 5, 0.9);
            if (k % 4 === 1) this.add('hydrant', s.ax + s.dx * q + nx * (s.hw + 0.55), s.az + s.dz * q + nz * (s.hw + 0.55), 0, 1);
            if (k % 5 === 2) this.add('news', s.ax + s.dx * (q + 1) + nx * (s.hw + 2.0), s.az + s.dz * (q + 1) + nz * (s.hw + 2.0), Math.atan2(-nx, -nz), 1);
          }
        }
      }
    }
  }

  layer(kind, full, lod, impostor, y) {
    const list = this.spots[kind];
    if (!list.length) return;
    const mk = (geo, material) => {
      const im = new THREE.InstancedMesh(geo, material, list.length);
      const dummy = new THREE.Object3D();
      list.forEach((sl, i) => {
        dummy.position.set(sl.x, y, sl.z);
        dummy.rotation.set(0, sl.ry, 0);
        dummy.scale.setScalar(sl.s);
        dummy.updateMatrix();
        sl.matrix = dummy.matrix.clone();
        im.setMatrixAt(i, dummy.matrix);
      });
      im.instanceMatrix.needsUpdate = true;
      im.castShadow = kind === 'tree';
      im.frustumCulled = true;
      im.computeBoundingSphere();
      this.group.add(im);
      return im;
    };
    const props = mat('props');
    this.layers.push({ full: mk(full, props), lod: mk(lod, props), imp: mk(impostor, props), list });
  }

  build() {
    this.layer('tree', P.tree(), boxGeo(0.28, 3.1, 0.28, '#4b3b2a'), impostorGeo(2.4, 5.2, '#2f4a28'), L.CURB_H);
    this.layer('bags', P.bagPile(), boxGeo(1.1, 0.45, 0.8, '#1a1a1a'), impostorGeo(1.2, 0.55, '#1c1c1c'), L.CURB_H);
    this.layer('hydrant', P.hydrant(), boxGeo(0.28, 0.78, 0.28, '#b42a1e'), impostorGeo(0.4, 0.85, '#a3261c'), L.CURB_H);
    this.layer('news', P.newsBox(), boxGeo(1.3, 0.95, 0.4, '#8a3030'), impostorGeo(1.3, 1.0, '#7a2c2c'), L.CURB_H);
    this.layer('meter', P.parkingMeter(), boxGeo(0.12, 1.25, 0.12, '#44484c'), impostorGeo(0.22, 1.3, '#3a3e42'), L.CURB_H);
  }

  update(cam) {
    const cx = cam?.x ?? 0, cz = cam?.z ?? 0;
    const zero = this._zero || (this._zero = new THREE.Matrix4().makeScale(0, 0, 0));
    for (const layer of this.layers) {
      layer.list.forEach((sl, i) => {
        const d = Math.hypot(sl.x - cx, sl.z - cz);
        layer.full.setMatrixAt(i, d < 48 ? sl.matrix : zero);
        layer.lod.setMatrixAt(i, d >= 48 && d < 110 ? sl.matrix : zero);
        layer.imp.setMatrixAt(i, d >= 110 ? sl.matrix : zero);
      });
      layer.full.instanceMatrix.needsUpdate = true;
      layer.lod.instanceMatrix.needsUpdate = true;
      layer.imp.instanceMatrix.needsUpdate = true;
    }
  }
}
