// Baked lamp pools and contact shadows for the comparison corner.
// The ground lightmap is sampled in world XZ: the road is one plane and the
// sidewalks are chunk boxes, so a shared UV2 atlas is not available.
import * as THREE from 'three';

export const GROUND_LM = {
  tex: { value: null },
  rect: { value: new THREE.Vector4(0, 0, 1, 0) },
};

export function groundLightPatch(m) {
  const prev = m.onBeforeCompile;
  const prevKey = m.customProgramCacheKey && m.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey ? m.customProgramCacheKey.bind(m) : null;
  m.onBeforeCompile = (sh, r) => {
    prev?.(sh, r);
    sh.uniforms.tGroundLM = GROUND_LM.tex;
    sh.uniforms.uGroundLM = GROUND_LM.rect;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGroundW;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 gw = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          gw = instanceMatrix * gw;
        #endif
        vGroundW = (modelMatrix * gw).xyz;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D tGroundLM; uniform vec4 uGroundLM; varying vec3 vGroundW;')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        if (uGroundLM.w > 0.5) {
          vec2 luv = (vGroundW.xz - uGroundLM.xy) / uGroundLM.z + 0.5;
          if (luv.x > 0.0 && luv.x < 1.0 && luv.y > 0.0 && luv.y < 1.0) {
            vec3 lm = texture2D(tGroundLM, luv).rgb;
            reflectedLight.directDiffuse += diffuseColor.rgb * lm;
          }
        }`);
  };
  m.customProgramCacheKey = () => 'glm' + (prevKey ? prevKey() : prev ? prev.toString().length : '');
  return m;
}

export class BakedCorner {
  constructor(game) {
    this.g = game;
    this.group = new THREE.Group();
    game.scene.add(this.group);
    this.ready = false;
    this.blobs = [];
    this.shadowTex = null;
  }
  bake() {
    if (this.ready || !this.g.player || !this.g.city?.lamps?.length) return;
    const px = this.g.player.pos.x, pz = this.g.player.pos.z;
    const size = 96, res = 512;
    const c = document.createElement('canvas');
    c.width = c.height = res;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, res, res);
    const toPx = (x, z) => [((x - px) / size + 0.5) * res, ((z - pz) / size + 0.5) * res];
    for (const [lx, lz] of this.g.city.lamps) {
      if (Math.hypot(lx - px, lz - pz) > size * 0.7) continue;
      const [x, y] = toPx(lx, lz);
      const r = 0.16 * res;
      const grd = ctx.createRadialGradient(x, y, 2, x, y, r);
      grd.addColorStop(0, 'rgba(255, 168, 78, 0.38)');
      grd.addColorStop(0.4, 'rgba(255, 150, 70, 0.10)');
      grd.addColorStop(1, 'rgba(255, 140, 60, 0)');
      ctx.fillStyle = grd;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
    // cool fluorescent spill from nearby shopfronts, mixed into the same bake
    ctx.globalCompositeOperation = 'lighter';
    for (const [sx, sz, col] of [
      [px + 8.5, pz - 6.0, '180, 220, 255'],
      [px - 7.5, pz - 4.0, '255, 120, 90'],
      [px + 9.0, pz + 5.5, '120, 255, 190'],
      [px - 8.0, pz + 6.5, '255, 230, 170'],
    ]) {
      const [x, y] = toPx(sx, sz);
      const grd = ctx.createRadialGradient(x, y, 2, x, y, 0.08 * res);
      grd.addColorStop(0, `rgba(${col}, 0.28)`);
      grd.addColorStop(1, `rgba(${col}, 0)`);
      ctx.fillStyle = grd;
      ctx.beginPath(); ctx.arc(x, y, 0.08 * res, 0, Math.PI * 2); ctx.fill();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    GROUND_LM.tex.value = tex;
    GROUND_LM.rect.value.set(px, pz, size, 1);

    this.shadowTex = (() => {
      const s = document.createElement('canvas');
      s.width = s.height = 64;
      const g = s.getContext('2d');
      const grd = g.createRadialGradient(32, 32, 3, 32, 32, 30);
      grd.addColorStop(0, 'rgba(0,0,0,0.78)');
      grd.addColorStop(0.55, 'rgba(0,0,0,0.38)');
      grd.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
      return new THREE.CanvasTexture(s);
    })();
    this.ready = true;
  }
  blob() {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: this.shadowTex, transparent: true, depthWrite: false, opacity: 0.9 }),
    );
    m.rotation.x = -Math.PI / 2;
    m.renderOrder = 1;
    this.group.add(m);
    this.blobs.push(m);
    return m;
  }
  update() {
    if (!this.ready || !this.g.player) return;
    const px = this.g.player.pos.x, pz = this.g.player.pos.z;
    let used = 0;
    const put = (x, z, sx, sz) => {
      const m = this.blobs[used] || this.blob();
      m.visible = true;
      m.position.set(x, 0.042, z);
      m.scale.set(sx, sz, 1);
      used++;
    };
    if (!this.g.player.car) put(px, pz, 1.15, 1.15);
    for (const car of this.g.vehicles || []) {
      if (Math.hypot(car.x - px, car.z - pz) > 34) continue;
      put(car.x, car.z, 2.3, 4.6);
      if (used >= 16) break;
    }
    for (let i = used; i < this.blobs.length; i++) this.blobs[i].visible = false;
  }
}
