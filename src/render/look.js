// LOOK MODULE — the single place that owns renderer setup, tone mapping, sky/day-night lighting,
// fog, the streetlight material patch and post-processing. Gameplay code only talks to this interface,
// so a more realistic look (PBR textures, HDRI, SSAO, wet reflections) can be dropped in as another
// class with the same methods and selected with ?look=<name> (or settings.look).
//
// Interface every look must implement:
//   constructor(game)                 create renderer (append to #app), scene fog/sky/lights, post chain
//   renderer, sky {hour, night, sun, clockString()}, post {enabled,bloomOn,grainOn}
//   materials                         factory: materials.get(slot, opts) for EVERY material in the game
//                                     (slots listed in render/materials.js), setTextures(T), update(night),
//                                     batchKey(slot)/atlasRect(slot) for chunk batching & texture atlases
//   patchMaterial(mat, opts)          hook for every lit world material (streetlights, lit windows)
//   setEra(era)                       1975 | 1985 | 1995 grade + lamp colour
//   applySettings(settings)           postFX, bloom, grain, shadows, drawDist
//   resize(w, h, pixelRatio)
//   update(dt, timeScale, focus, era) advance time of day; sets this.night (0..1)
//   render(dt)
import * as THREE from 'three';
import { Sky } from '../world/sky.js';
import { Post, ERA_GRADES } from '../core/post.js';
import { G, patchCityLight } from './citylight.js';
import { StylizedMaterials } from './materials.js';
import { setLook } from './registry.js';
import { ENV, WET } from './photo.js';
import { Rain, Snow } from './rain.js';
import { PlanarReflection, REFL } from './reflect.js';
import { StreetDetail } from './streetdetail.js';
import { BakedCorner } from './bakedcorner.js';
import { NightLights } from './nightlights.js';

export class StylizedLook {
  constructor(game) {
    this.g = game;
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    r.toneMapping = THREE.AgXToneMapping; r.toneMappingExposure = 1.05;
    game.scene.environmentIntensity = 0.3;
    document.getElementById('app').appendChild(r.domElement);
    this.materials = new StylizedMaterials(this); // all materials, by semantic slot
    setLook(this);
    this.sky = new Sky(game.scene, r);
    this.post = new Post(r, game.scene, game.camera);
  }
  get night() { return this.sky.night; }
  patchMaterial(mat, opts) { return patchCityLight(mat, opts); }
  setEra(era) { this.materials.setEra?.(era); this.post.setEra(era); G.uLampColor.value.setRGB(...ERA_GRADES[era].lamp); }
  applySettings(s) {
    this.post.enabled = s.postFX; this.post.bloomOn = s.bloom; this.post.grainOn = s.grain;
    this.renderer.shadowMap.enabled = s.shadows; this.sky.sun.castShadow = s.shadows;
    const sr = s.shadowRes || 2048; if (this.sky.sun.shadow.mapSize.x !== sr) { this.sky.sun.shadow.mapSize.set(sr, sr); this.sky.sun.shadow.map?.dispose(); this.sky.sun.shadow.map = null; }
    this.post.setAO(s.postFX && s.ao);
    this.sky.fogScale = 650 / s.drawDist;
  }
  resize(w, h, pr) { this.renderer.setPixelRatio(pr); this.renderer.setSize(w, h); this.post.setSize(w, h, pr); }
  update(dt, timeScale, focus, era) {
    this.sky.update(dt, timeScale, focus, era); G.uTime.value += dt; this.materials.update(this.sky.night);
    const s = this.g.settings;
    // weather comes from the environment (world/environment.js): rain/snow amount, wet streets, snow cover, foliage
    const E = this.env, raining = E ? E.cur.rain : 0, snowing = E ? E.cur.snow : 0;
    WET.value = E ? E.wet : 0;
    G.uSnow.value = E ? E.snowCover : 0;
    if (E) { G.uLeaf.value.copy(E.leaf); G.uLeafAmt.value = E.leafAmt; G.uGrass.value.copy(E.grass); G.uGrassAmt.value = E.grassAmt; }
    const n = s.quality === 'high' ? 4000 : s.quality === 'medium' ? 2500 : 1200;
    if (raining > 0.02 && !this.rain) this.rain = new Rain(this.g.scene, n);
    this.rain?.update(dt, this.g.camera, raining, this.sky.night, G.uLampColor.value, E ? E.cur.wind : 0);
    if (snowing > 0.02 && !this.snow) this.snow = new Snow(this.g.scene, Math.round(n * 0.7));
    this.snow?.update(dt, this.g.camera, snowing, this.sky.night, E ? E.cur.wind : 0);
    this.updateEnv(s.quality === 'low' ? 0.6 : 0.2); // Low: the same cube-map probe, refreshed less often (cheap fake wet sheen)
  }
  // reflection probe: PMREM of a tiny sky scene, rebuilt when the hour moves a little
  updateEnv(step = 0.2) {
    const h = this.sky.hour; if (this.envHour != null && Math.abs(h - this.envHour) < step && Math.abs((this.envWeather ?? 0) - (this.env?.cur.cloud ?? 0)) < 0.15) return;
    this.envWeather = this.env?.cur.cloud ?? 0;
    this.envHour = h;
    if (!this.envScene) {
      this.pmrem = new THREE.PMREMGenerator(this.renderer);
      this.envU = { uTop: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uGlow: { value: new THREE.Color() }, uNight: { value: 0 }, uLamp: { value: new THREE.Color() } };
      const m = new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: this.envU, depthWrite: false,
        vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: `uniform vec3 uTop, uHor, uGlow, uLamp; uniform float uNight; varying vec3 vD;
          float h21(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
          void main(){ float y = vD.y;
            vec3 c = mix(uHor, uTop, smoothstep(0.0, 0.6, y));
            c += uGlow * 0.35 * exp(-abs(y) * 8.0);
            // city: dark building walls around the horizon with warm lit windows at night
            float a = atan(vD.z, vD.x) * 24.0; vec2 cell = vec2(floor(a), floor(y * 40.0));
            float wall = 1.0 - smoothstep(0.18, 0.34, y + h21(vec2(floor(a), 0.0)) * 0.12);
            vec3 wallC = mix(uHor * 0.35, vec3(0.02, 0.02, 0.025), uNight);
            vec3 win = uLamp * step(0.72, h21(cell)) * uNight * 2.0 * step(0.0, y);
            c = mix(c, wallC + win, wall * step(-0.02, y));
            if (y < -0.02) c = mix(uHor * 0.25, uLamp * 0.25, uNight) ;
            gl_FragColor = vec4(c, 1.0); }` });
      this.envScene = new THREE.Scene(); this.envScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), m));
    }
    const su = this.sky.uniforms;
    this.envU.uTop.value.copy(su.uTop.value); this.envU.uHor.value.copy(su.uHorizon.value); this.envU.uGlow.value.copy(su.uGlow.value);
    this.envU.uNight.value = this.sky.night; this.envU.uLamp.value.copy(G.uLampColor.value);
    const old = this.envRT; this.envRT = this.pmrem.fromScene(this.envScene, 0, 0.1, 20, { size: 128 });
    ENV.tex = this.envRT.texture; ENV.k = 0.3;
    this.g.scene.environment = ENV.tex;
    this.g.scene.environmentIntensity = 0.3;
    for (const ref of ENV.mats) { const m = ref.deref(); if (!m) { ENV.mats.delete(ref); continue; } const first = !m.envMap; m.envMap = ENV.tex; m.envMapIntensity = (m.userData.envK ?? 1) * ENV.k; if (first) m.needsUpdate = true; }
    old?.dispose();
  }
  render(dt) {
    window.__G ||= G; this.renderer.toneMappingExposure = 0.88 + this.sky.night * 0.03;
    this.detail ||= new StreetDetail(this.g);
    this.detail.update(this.sky.night, this.g.env?.cur?.rain || 0);
    // Steam is emitted here, after fx.update in the step. Refresh alpha so a capture sees the plume.
    this.g.fx?.steam?.update(0);
    this.baked ||= new BakedCorner(this.g);
    if (!this.baked.ready) this.baked.bake();
    this.baked.update();
    this.nightLights ||= new NightLights(this.g);
    this.nightLights.update(this.sky.night, WET.value);
    const q = this.g.settings.quality, wet = WET.value;
    if (q !== 'low' && this.g.settings.reflections !== false) { this.refl ||= new PlanarReflection(this.renderer); this.refl.render(this.g.scene, this.g.camera, wet, 2); }
    else REFL.on.value = 0;
    this.post.motionBlur = 0;
    this.post.render(dt, this.sky.night);
  }
}

export const LOOKS = { stylized: StylizedLook };
export function createLook(game) {
  const name = new URLSearchParams(location.search).get('look') || game.settings.look || 'stylized';
  return new (LOOKS[name] || StylizedLook)(game);
}
