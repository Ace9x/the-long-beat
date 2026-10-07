// Graffiti-covered elevated train running the 3rd Ave El with station stops.
import * as THREE from 'three';
import * as L from './layout.js';
import { patchCityLight } from './citylight.js';

export class Train {
  constructor(scene, city, T) {
    this.city = city; this.group = new THREE.Group(); scene.add(this.group);
    const carL = 15, n = 5;
    const body = patchCityLight(new THREE.MeshStandardMaterial({ color: 0x8a8d90, roughness: 0.5, metalness: 0.5 }));
    const gm = patchCityLight(new THREE.MeshStandardMaterial({ map: T.graffiti, transparent: true, alphaTest: 0.1, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2 }));
    this.winMat = new THREE.MeshBasicMaterial({ color: 0x222222, toneMapped: false });
    for (let i = 0; i < n; i++) {
      const g = new THREE.Group();
      const b = new THREE.Mesh(new THREE.BoxGeometry(2.9, 3.2, carL - 0.6), body); b.position.y = 1.9; b.castShadow = true; g.add(b);
      for (const s of [-1, 1]) {
        const w = new THREE.Mesh(new THREE.PlaneGeometry(carL - 2, 0.9), this.winMat); w.position.set(s * 1.46, 2.6, 0); w.rotation.y = s * Math.PI / 2; g.add(w);
        const geo = new THREE.PlaneGeometry(carL - 1.5, 2.2); const uv = geo.attributes.uv; const cell = (i * 3 + (s > 0 ? 1 : 0)) % 8; const cu = (cell % 4) / 4, cv = 1 - (Math.floor(cell / 4) + 1) / 2;
        for (let k = 0; k < uv.count; k++) uv.setXY(k, cu + uv.getX(k) * 0.25, cv + uv.getY(k) * 0.5);
        const gr = new THREE.Mesh(geo, gm); gr.position.set(s * 1.47, 1.5, 0); gr.rotation.y = s * Math.PI / 2; g.add(gr);
      }
      g.position.z = i * carL;
      this.group.add(g);
    }
    this.len = n * carL;
    this.z = L.stZ(2); this.dir = 1; this.speed = 0; this.wait = 0;
    this.x = L.aveX(L.EL_AVE) + 3.5; this.y = city.elDeckY + 0.45;
    this.group.position.set(this.x, this.y, this.z);
  }
  update(dt, night) {
    const stations = this.city.elStations;
    if (this.wait > 0) { this.wait -= dt; this.speed = 0; }
    else {
      // brake for next station ahead
      const head = this.z + (this.dir > 0 ? this.len : 0);
      let next = null;
      for (const s of stations) { const d = (s - (this.z + this.len / 2)) * this.dir; if (d > 1 && (next === null || d < next)) next = d; }
      let target = 17;
      if (next !== null) target = Math.min(target, Math.sqrt(2 * 1.1 * Math.max(0, next)));
      this.speed += Math.max(-3 * dt, Math.min(1.2 * dt, target - this.speed));
      if (next !== null && next < 1.5 && this.speed < 0.6) { this.wait = 8; this.z += next * this.dir; }
      this.z += this.speed * this.dir * dt;
      if (head > L.stZ(L.NBZ) + 4 && this.dir > 0) { this.dir = -1; this.x = L.aveX(L.EL_AVE) - 3.5; }
      if (this.z < L.stZ(0) - 4 && this.dir < 0) { this.dir = 1; this.x = L.aveX(L.EL_AVE) + 3.5; }
    }
    this.group.position.set(this.x, this.y, this.z);
    this.winMat.color.setRGB(0.15 + night * 1.3, 0.14 + night * 1.15, 0.1 + night * 0.8);
  }
  noiseAt(x, z) { const d = Math.hypot(x - this.x, Math.max(0, Math.abs(z - (this.z + this.len / 2)) - this.len / 2)); return Math.max(0, 1 - d / 60) * Math.min(1, this.speed / 6); }
}
