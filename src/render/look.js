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

export class StylizedLook {
  constructor(game) {
    this.g = game;
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.15;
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
    this.sky.fogScale = 650 / s.drawDist;
  }
  resize(w, h, pr) { this.renderer.setPixelRatio(pr); this.renderer.setSize(w, h); this.post.setSize(w, h, pr); }
  update(dt, timeScale, focus, era) { this.sky.update(dt, timeScale, focus, era); G.uTime.value += dt; this.materials.update(this.sky.night); }
  render(dt) { this.post.render(dt, this.sky.night); }
}

export const LOOKS = { stylized: StylizedLook };
export function createLook(game) {
  const name = new URLSearchParams(location.search).get('look') || game.settings.look || 'stylized';
  return new (LOOKS[name] || StylizedLook)(game);
}
