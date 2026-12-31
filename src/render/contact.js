// Cheap contact blobs for the Low preset, where shadow maps and GTAO are off.
// One shared dark disc is reused under the player and the nearest cars.
import * as THREE from 'three';

const mat = new THREE.MeshBasicMaterial({
  color: 0x000000, transparent: true, opacity: 0.38, depthWrite: false,
});
const geo = new THREE.CircleGeometry(1, 16);

export class ContactBlobs {
  constructor(scene, limit = 18) {
    this.group = new THREE.Group();
    this.group.name = 'contactBlobs';
    scene.add(this.group);
    this.pool = [];
    for (let i = 0; i < limit; i++) {
      const m = new THREE.Mesh(geo, mat);
      m.rotation.x = -Math.PI / 2;
      m.visible = false;
      m.renderOrder = 1;
      this.group.add(m);
      this.pool.push(m);
    }
  }
  update(game, enabled) {
    this.group.visible = !!enabled;
    if (!enabled) return;
    let n = 0;
    const put = (x, z, sx, sz) => {
      if (n >= this.pool.length) return;
      const m = this.pool[n++];
      m.visible = true;
      m.position.set(x, 0.03, z);
      m.scale.set(sx, sz, 1);
    };
    const p = game.player;
    if (p?.car) put(p.car.x, p.car.z, 1.3, 2.4);
    else if (p) put(p.pos.x, p.pos.z, 0.45, 0.45);
    const focus = p?.pos || game.camera.position;
    for (const c of game.vehicles) {
      if (c === p?.car) continue;
      if (Math.hypot(c.x - focus.x, c.z - focus.z) > 42) continue;
      put(c.x, c.z, 1.2, 2.3);
    }
    for (let i = n; i < this.pool.length; i++) this.pool[i].visible = false;
  }
}
