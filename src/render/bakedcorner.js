// Baked lamp pools and contact shadows for the comparison corner.
// A canvas lightmap is drawn from the nearby lamp heads, then laid on the road and
// sidewalk. Contact blobs sit under the player, parked cars and street props.
import * as THREE from 'three';

export class BakedCorner {
  constructor(game) {
    this.g = game;
    this.group = new THREE.Group();
    game.scene.add(this.group);
    this.ready = false;
  }
  bake() {
    if (this.ready || !this.g.player || !this.g.city?.lamps?.length) return;
    const px = this.g.player.pos.x, pz = this.g.player.pos.z;
    const size = 72, res = 512;
    const c = document.createElement('canvas');
    c.width = c.height = res;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, res, res);
    const toPx = (x, z) => [((x - px) / size + 0.5) * res, ((z - pz) / size + 0.5) * res];
    for (const [lx, lz] of this.g.city.lamps) {
      if (Math.hypot(lx - px, lz - pz) > size * 0.7) continue;
      const [x, y] = toPx(lx, lz);
      const r = 0.18 * res;
      const grd = ctx.createRadialGradient(x, y, 2, x, y, r);
      grd.addColorStop(0, 'rgba(255, 168, 72, 0.85)');
      grd.addColorStop(0.35, 'rgba(255, 140, 50, 0.28)');
      grd.addColorStop(1, 'rgba(255, 120, 40, 0)');
      ctx.fillStyle = grd;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
    // contact shadows under nearby cars
    ctx.globalCompositeOperation = 'multiply';
    for (const car of this.g.vehicles || []) {
      if (Math.hypot(car.x - px, car.z - pz) > 28) continue;
      const [x, y] = toPx(car.x, car.z);
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.beginPath(); ctx.ellipse(x, y, 10, 18, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshBasicMaterial({
      map: tex, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending,
      opacity: 0.22,
    });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat);
    plane.rotation.x = -Math.PI / 2;
    plane.position.set(px, 0.035, pz);
    plane.renderOrder = 1;
    this.group.add(plane);

    const shadowTex = (() => {
      const s = document.createElement('canvas');
      s.width = s.height = 64;
      const g = s.getContext('2d');
      const grd = g.createRadialGradient(32, 32, 4, 32, 32, 30);
      grd.addColorStop(0, 'rgba(0,0,0,0.55)');
      grd.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
      const t = new THREE.CanvasTexture(s);
      return t;
    })();
    const blob = (x, z, sx, sz) => {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(sx, sz),
        new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }),
      );
      m.rotation.x = -Math.PI / 2;
      m.position.set(x, 0.04, z);
      this.group.add(m);
    };
    blob(px, pz, 1.1, 1.1);
    for (const car of this.g.vehicles || []) {
      if (Math.hypot(car.x - px, car.z - pz) < 30) blob(car.x, car.z, 2.2, 4.4);
    }
    this.ready = true;
  }
}
