// Local night dressing for the live map: 1985 street furniture near the start
// cameras, a parked cab and patrol car, extra manhole steam, and soft sodium shafts.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import * as P from '../world/props.js';
import { Vehicle } from '../entities/vehicle.js';
import { adoptMaterial } from './registry.js';
import * as L from '../world/layout.js';

const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);
const cache = new Map();

function loadProp(name) {
  if (!cache.has(name)) {
    cache.set(name, loader.loadAsync(new URL(`models/nyc1985/${name}.glb`, document.baseURI).href).then(gl => {
      const root = gl.scene;
      root.traverse(o => {
        if (!o.isMesh) return;
        o.castShadow = true;
        o.receiveShadow = true;
        o.material = adoptMaterial(o.material);
      });
      return root;
    }));
  }
  return cache.get(name);
}

export class StreetDetail {
  constructor(game) {
    this.g = game;
    this.group = new THREE.Group();
    game.scene.add(this.group);
    this.shafts = [];
    this.placed = false;
    this.placing = false;
  }
  roadFrame(px, pz) {
    const city = this.g.city;
    if (typeof city?.nearSeg === 'function') {
      const hit = city.nearSeg(px, pz, 36, s => !s.road.svc && s.len > 12);
      if (hit) return { ax: hit.s.ax, az: hit.s.az, dx: hit.s.dx, dz: hit.s.dz, len: hit.s.len, hw: hit.s.hw, t: hit.q.t };
    }
    let best = null, bd = 1e9;
    for (let i = 0; i <= L.NBX; i++) {
      const d = Math.abs(px - L.aveX(i));
      if (d < bd) { bd = d; best = { ax: L.aveX(i), az: pz - 40, dx: 0, dz: 1, len: 80, hw: L.AW / 2, t: 0.5 }; }
    }
    for (let j = 0; j <= L.NBZ; j++) {
      const d = Math.abs(pz - L.stZ(j));
      if (d < bd) { bd = d; best = { ax: px - 40, az: L.stZ(j), dx: 1, dz: 0, len: 80, hw: L.SWD / 2, t: 0.5 }; }
    }
    return best;
  }
  sidewalk(px, pz, along, sideOff) {
    const s = this.roadFrame(px, pz);
    const t = Math.max(2, Math.min(s.len - 2, s.t * s.len + along));
    const nx = -s.dz, nz = s.dx;
    const cx = s.ax + s.dx * s.t * s.len, cz = s.az + s.dz * s.t * s.len;
    const side = ((px - cx) * nx + (pz - cz) * nz) >= 0 ? 1 : -1;
    const x = s.ax + s.dx * t, z = s.az + s.dz * t;
    return {
      x: x + nx * side * (s.hw + sideOff),
      z: z + nz * side * (s.hw + sideOff),
      ry: Math.atan2(-nx * side, -nz * side),
      roadX: x + nx * side * (s.hw - 1.35),
      roadZ: z + nz * side * (s.hw - 1.35),
      heading: Math.atan2(s.dx * side, s.dz * side),
    };
  }
  hideOldProps(px, pz, radius) {
    const keys = new Set(['hydrant', 'phone', 'news', 'meter', 'trash']);
    const m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    this.g.scene.traverse(o => {
      if (!o.isInstancedMesh || !keys.has(o.userData.propKey)) return;
      let dirty = false;
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, m);
        m.decompose(p, q, s);
        if (Math.hypot(p.x - px, p.z - pz) > radius || s.x < 0.01) continue;
        m.compose(p, q, new THREE.Vector3(0.001, 0.001, 0.001));
        o.setMatrixAt(i, m);
        dirty = true;
      }
      if (dirty) o.instanceMatrix.needsUpdate = true;
    });
  }
  park(type, color, spot) {
    const car = new Vehicle(type, color, 1985, this.g.T);
    car.setPose(spot.roadX, spot.roadZ, spot.heading);
    car.mode = 'parked';
    car.syncMesh(0, 1, 0);
    this.g.scene.add(car.mesh);
    this.g.vehicles.push(car);
    this.g.traffic?.parked?.push(car);
    return car;
  }
  async place() {
    if (this.placed || this.placing || !this.g.player) return;
    this.placing = true;
    const px = this.g.player.pos.x, pz = this.g.player.pos.z;
    this.hideOldProps(px, pz, 48);
    const mat = this.g.look.materials.get('props');
    const clutter = [
      [P.bagPile(), px + 5.4, pz + 3.1, 0.6],
      [P.litter(), px + 1.4, pz + 2.2, 0.3],
      [P.manhole(), px + 2.6, pz + 0.4, 0],
    ];
    for (const [geo, x, z, ry] of clutter) {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, 0.02, z);
      mesh.rotation.y = ry;
      mesh.castShadow = true;
      this.group.add(mesh);
    }
    this.steamAt = [[px + 2.6, pz + 0.4], [px - 3.5, pz + 4.2]];
    this.steamSeeded = false;
    const spill = [
      [px + 8.5, 2.4, pz - 6.0, 0xffb060],
      [px - 7.5, 2.4, pz - 4.0, 0xff6a4a],
      [px + 9.0, 2.3, pz + 5.5, 0x7dffb0],
      [px - 8.0, 2.3, pz + 6.5, 0xffd27a],
    ];
    for (const [x, y, z, color] of spill) {
      const light = new THREE.PointLight(color, 0.4, 7, 2);
      light.position.set(x, y, z);
      this.group.add(light);
    }
    try {
      const [meter, phone, news, basket, hydrant, bus] = await Promise.all([
        loadProp('coin_meter'), loadProp('payphone'), loadProp('news_box'),
        loadProp('wire_basket'), loadProp('hydrant'), loadProp('rts_bus'),
      ]);
      const spots = [
        [meter, this.sidewalk(px, pz, 4.2, 0.45)],
        [meter, this.sidewalk(px, pz, 9.4, 0.45)],
        [meter, this.sidewalk(px, pz, -6.5, 0.45)],
        [phone, this.sidewalk(px, pz, 6.2, 1.8)],
        [news, this.sidewalk(px, pz, -2.6, 2.0)],
        [news, this.sidewalk(px, pz, 8.8, 2.0)],
        [basket, this.sidewalk(px, pz, 3.4, 1.6)],
        [basket, this.sidewalk(px, pz, 11.2, 1.6)],
        [hydrant, this.sidewalk(px, pz, -8.4, 0.7)],
        [hydrant, this.sidewalk(px, pz, 16.0, 0.7)],
      ];
      for (const [src, spot] of spots) {
        const mesh = src.clone(true);
        mesh.position.set(spot.x, L.CURB_H, spot.z);
        mesh.rotation.y = spot.ry;
        this.group.add(mesh);
      }
      const busSpot = this.sidewalk(px, pz, 34, 0);
      const busMesh = bus.clone(true);
      busMesh.position.set(busSpot.roadX, 0, busSpot.roadZ);
      busMesh.rotation.y = busSpot.heading;
      this.group.add(busMesh);
      this.park('taxi', '#e8b818', this.sidewalk(px, pz, 11, 0));
      this.park('police', '#fff', this.sidewalk(px, pz, 19, 0));
    } catch (err) {
      console.warn('[nyc1985] street assets failed', err);
    }
    this.placed = true;
    this.placing = false;
  }
  seedSteam() {
    if (!this.steamAt || !this.g.fx) return;
    for (const [x, z] of this.steamAt) {
      for (let i = 0; i < 10; i++) {
        const t = i / 9;
        const y = 0.2 + t * 4.2;
        const life = 6.2 - t * 2.4;
        const s0 = 1.05 + t * 1.35, s1 = s0 + 1.5;
        this.g.fx.steam.emit(x + (t - 0.5) * 0.28, y, z + (0.5 - t) * 0.18, 0.04, 0.7, -0.03, life, s0, s1, 1.0, 0.56, 0.18, 0.30 - t * 0.10, 0.2, -0.015);
      }
    }
    this.g.fx.steam.update(0.05);
  }
  update(night, rain) {
    this.place();
    const lamps = this.g.city?.lamps || [];
    const cam = this.g.camera.position;
    const want = night > 0.35 && rain > 0.2;
    let used = 0;
    if (want) {
      const mat = this.g.look.materials.get('lampShaft');
      for (const [x, z] of lamps) {
        const d = Math.hypot(x - cam.x, z - cam.z);
        if (d > 42 || d < 12) continue;
        let shaft = this.shafts[used];
        if (!shaft) {
          shaft = new THREE.Mesh(new THREE.ConeGeometry(2.4, 6.6, 16, 1, true), mat);
          shaft.rotation.x = Math.PI;
          this.group.add(shaft);
          this.shafts.push(shaft);
        }
        shaft.visible = true;
        shaft.position.set(x, 4.1, z);
        used++;
        if (used >= 10) break;
      }
    }
    for (let i = used; i < this.shafts.length; i++) this.shafts[i].visible = false;
    if (want && this.steamAt && this.g.fx) {
      if (!this.steamSeeded) { this.seedSteam(); this.steamSeeded = true; }
      for (const [x, z] of this.steamAt) {
        const wobble = Math.sin((this.g.time || 0) * 1.7 + x) * 0.12;
        // board_02 / board_04: steam near a lamp takes the sodium colour
        this.g.fx.steam.emit(x, 0.18, z, wobble, 1.35, -wobble * 0.6, 6.8, 1.15, 3.1, 1.0, 0.56, 0.18, 0.32, 0.22, -0.02);
        this.g.fx.steam.emit(x + 0.16, 1.15, z - 0.12, -wobble * 0.5, 1.15, wobble, 5.8, 1.45, 3.4, 1.0, 0.64, 0.24, 0.24, 0.2, -0.015);
        this.g.fx.steam.emit(x - 0.14, 2.3, z + 0.1, wobble * 0.4, 0.95, -wobble, 5.2, 1.7, 3.7, 1.0, 0.70, 0.30, 0.18, 0.18, -0.012);
      }
    }
  }
}
