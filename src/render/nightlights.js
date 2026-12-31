// Night key lights, a sky probe, and wet-road reflection streaks.
// Static lamp pools live in the baked corner lightmap. Only a few shadowed spots
// stay live near the player so the street keeps mixed colour without a glare blob.
import * as THREE from 'three';
import { LightProbeGenerator } from 'three/addons/lights/LightProbeGenerator.js';

const STREAK_VS = `
varying vec2 vUv;
void main(){
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const STREAK_FS = `
uniform vec3 uColor; uniform float uOpacity; varying vec2 vUv;
void main(){
  float x = abs(vUv.x - 0.5) * 2.0;
  float y = vUv.y;
  float core = exp(-x * x * 7.0) * smoothstep(0.0, 0.12, y) * (1.0 - smoothstep(0.55, 1.0, y));
  float halo = exp(-x * x * 2.2) * (1.0 - y) * 0.35;
  gl_FragColor = vec4(uColor, (core + halo) * uOpacity);
}`;

export class NightLights {
  constructor(game) {
    this.g = game;
    this.spots = [];
    this.streaks = [];
    this.group = new THREE.Group();
    game.scene.add(this.group);
    for (let i = 0; i < 3; i++) {
      const spot = new THREE.SpotLight(0xffc078, 0, 28, 0.72, 0.55, 2);
      spot.castShadow = true;
      spot.shadow.mapSize.set(512, 512);
      spot.shadow.bias = -0.0008;
      spot.shadow.camera.near = 1;
      spot.shadow.camera.far = 28;
      this.group.add(spot);
      this.group.add(spot.target);
      this.spots.push(spot);
    }
    this.rim = new THREE.SpotLight(0xd5e6ff, 0, 9, 0.42, 0.35, 2);
    this.rim.castShadow = false;
    this.group.add(this.rim);
    this.group.add(this.rim.target);
    this.key = new THREE.SpotLight(0xffe6cc, 0, 10, 0.38, 0.3, 2);
    this.key.castShadow = false;
    this.group.add(this.key);
    this.group.add(this.key.target);
    this.probe = new THREE.LightProbe();
    this.probe.intensity = 0.55;
    game.scene.add(this.probe);
    this.cubeRT = new THREE.WebGLCubeRenderTarget(32, { type: THREE.HalfFloatType });
    this.cubeCam = new THREE.CubeCamera(0.2, 80, this.cubeRT);
    this.probeAge = 99;
    this.streakMat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(1, 0.7, 0.35) }, uOpacity: { value: 0.35 } },
      vertexShader: STREAK_VS, fragmentShader: STREAK_FS,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    });
  }
  streak() {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.streakMat.clone());
    m.rotation.x = -Math.PI / 2;
    m.renderOrder = 2;
    m.frustumCulled = false;
    this.group.add(m);
    this.streaks.push(m);
    return m;
  }
  placeStreak(mesh, x, z, color, cam, length, width, opacity) {
    const dx = cam.x - x, dz = cam.z - z;
    const len = Math.hypot(dx, dz) || 1;
    mesh.visible = true;
    mesh.position.set(x + dx / len * length * 0.35, 0.045, z + dz / len * length * 0.35);
    mesh.rotation.set(-Math.PI / 2, 0, Math.atan2(dx, dz));
    mesh.scale.set(width, length, 1);
    mesh.material.uniforms.uColor.value.set(color);
    mesh.material.uniforms.uOpacity.value = opacity;
  }
  async refreshProbe() {
    if (this.probing || !this.g.player) return;
    this.probing = true;
    const p = this.g.player.pos;
    this.cubeCam.position.set(p.x, 1.6, p.z);
    const prev = this.g.look.renderer.getRenderTarget();
    this.cubeCam.update(this.g.look.renderer, this.g.scene);
    this.g.look.renderer.setRenderTarget(prev);
    try {
      const next = await LightProbeGenerator.fromCubeRenderTarget(this.g.look.renderer, this.cubeRT);
      this.probe.sh.copy(next.sh);
    } catch { /* probe stays at the last bake */ }
    this.probing = false;
    this.probeAge = 0;
  }
  update(night, wet) {
    const player = this.g.player;
    if (!player) return;
    const px = player.pos.x, pz = player.pos.z;
    const lamps = (this.g.city?.lamps || [])
      .map(([x, z]) => ({ x, z, d: Math.hypot(x - px, z - pz) }))
      .sort((a, b) => a.d - b.d);
    for (let i = 0; i < this.spots.length; i++) {
      const spot = this.spots[i], lamp = lamps[i];
      if (!lamp || night < 0.2) { spot.intensity = 0; continue; }
      spot.position.set(lamp.x, 7.2, lamp.z);
      spot.target.position.set(lamp.x, 0, lamp.z);
      spot.intensity = night * (i === 1 ? 6 : 8);
      spot.color.set(i === 1 ? 0xc5e4ff : 0xffc890);
    }
    // cool rim from behind the camera, warm key from the nearest lamp side
    const cam = this.g.camera.position;
    this.rim.position.set(cam.x, cam.y + 1.4, cam.z);
    this.rim.target.position.set(px, 1.1, pz);
    this.rim.intensity = night * 3.6;
    const lamp = lamps[0];
    if (lamp) {
      this.key.position.set(lamp.x, 4.2, lamp.z);
      this.key.target.position.set(px, 1.0, pz);
      this.key.intensity = night * 2.4;
    } else this.key.intensity = 0;

    this.probeAge += 1;
    if (this.probeAge > 90) this.refreshProbe();

    const want = night > 0.3 && wet > 0.15;
    let used = 0;
    const take = () => this.streaks[used] || this.streak();
    if (want) {
      for (const lamp of lamps) {
        if (lamp.d > 46) continue;
        this.placeStreak(take(), lamp.x, lamp.z, 0xffb060, cam, 11.0, 0.42, 0.12 * night);
        used++;
        if (used >= 10) break;
      }
      for (const s of this.g.city?.signals || []) {
        if (Math.hypot(s.x - cam.x, s.z - cam.z) > 40) continue;
        this.placeStreak(take(), s.x, s.z, 0xff4a32, cam, 8.0, 0.28, 0.10 * night);
        used++;
        this.placeStreak(take(), s.x + 0.35, s.z, 0x3dff8a, cam, 7.2, 0.24, 0.08 * night);
        used++;
        if (used >= 18) break;
      }
      for (const car of this.g.vehicles || []) {
        if (Math.hypot(car.x - cam.x, car.z - cam.z) > 36) continue;
        const hx = Math.sin(car.h), hz = Math.cos(car.h);
        this.placeStreak(take(), car.x + hx * 2.1, car.z + hz * 2.1, 0xfff1c8, cam, 7.4, 0.32, 0.09 * night);
        used++;
        this.placeStreak(take(), car.x - hx * 2.1, car.z - hz * 2.1, 0xff2a22, cam, 6.2, 0.28, 0.12 * night);
        used++;
        if (used >= 28) break;
      }
    }
    for (let i = used; i < this.streaks.length; i++) this.streaks[i].visible = false;
  }
}
