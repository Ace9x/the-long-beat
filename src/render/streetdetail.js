// Local night dressing for the live map: a few sidewalk props near the camera,
// extra manhole steam, and soft sodium shafts in the rain.
import * as THREE from 'three';
import * as P from '../world/props.js';

export class StreetDetail {
  constructor(game) {
    this.g = game;
    this.group = new THREE.Group();
    game.scene.add(this.group);
    this.shafts = [];
    this.placed = false;
  }
  place() {
    if (this.placed || !this.g.player) return;
    this.placed = true;
    const mat = this.g.look.materials.get('props');
    const px = this.g.player.pos.x, pz = this.g.player.pos.z;
    const spots = [
      [P.trashCan(), px + 3.2, pz - 2.4, 0.2],
      [P.newsBox(), px - 4.1, pz + 1.6, 1.2],
      [P.bagPile(), px + 5.4, pz + 3.1, 0.6],
      [P.trashCan(), px - 2.2, pz - 5.5, -0.4],
      [P.newsBox(), px + 6.8, pz - 1.2, -1.4],
      [P.litter(), px + 1.4, pz + 2.2, 0.3],
      [P.manhole(), px + 2.6, pz + 0.4, 0],
    ];
    for (const [geo, x, z, ry] of spots) {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, 0.02, z);
      mesh.rotation.y = ry;
      mesh.castShadow = true;
      this.group.add(mesh);
    }
    this.steamAt = [[px + 2.6, pz + 0.4], [px - 3.5, pz + 4.2]];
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
        if (Math.hypot(x - cam.x, z - cam.z) > 42) continue;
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
      for (const [x, z] of this.steamAt) {
        if (Math.random() < 0.35) this.g.fx.steam.emit(x, 0.15, z, (Math.random() - 0.5) * 0.3, 1.1, (Math.random() - 0.5) * 0.3, 4.5, 1.2, 6, 0.82, 0.8, 0.76, 0.18, 0.22, -0.04);
      }
    }
  }
}
