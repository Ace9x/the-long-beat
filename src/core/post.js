// Post-processing: bloom + film grade (vignette, grain, era color grade). Toggleable.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { AfterimagePass } from 'three/addons/postprocessing/AfterimagePass.js';

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null }, uTime: { value: 0 }, uGrain: { value: 0.06 }, uVignette: { value: 0.35 },
    uLift: { value: new THREE.Vector3(0.02, 0.025, 0.04) }, uGain: { value: new THREE.Vector3(1.05, 1.0, 0.92) },
    uSat: { value: 0.88 }, uContrast: { value: 1.08 }, uChroma: { value: 0.0 }, uLetterbox: { value: 0 }, uFlash: { value: 0 },
    uRes: { value: new THREE.Vector2(1280, 720) }, uNight: { value: 0 },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uTime, uGrain, uVignette, uSat, uContrast, uChroma, uLetterbox, uFlash, uNight;
    uniform vec3 uLift, uGain; uniform vec2 uRes; varying vec2 vUv;
    float rnd(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + uTime * 7.13) * 43758.5453); }
    void main(){
      vec2 uv = vUv;
      vec3 c;
      if (uChroma > 0.0) {
        vec2 off = (uv - 0.5) * uChroma * 0.006;
        c = vec3(texture2D(tDiffuse, uv + off).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - off).b);
      } else c = texture2D(tDiffuse, uv).rgb;
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      c = mix(vec3(l), c, mix(uSat, 0.62, uNight));
      c = (c - 0.5) * uContrast + 0.5;
      // night split-tone: shadows sink to blue-black, lit areas stay warm
      float sh = 1.0 - smoothstep(0.02, 0.55, l);
      float mid = 1.0 - smoothstep(0.08, 0.5, l);
      c = mix(c, c * vec3(0.71, 0.84, 1.15), uNight * mid * 0.68);
      c = mix(c, c * vec3(0.66, 0.82, 1.18) + vec3(0.0, 0.006, 0.022), uNight * sh * 0.75);
      c.b = max(c.b, min(c.r, c.g) * 0.28 * uNight);
      c = c * uGain + uLift * (1.0 - c);
      float v = smoothstep(0.85, 0.25, length((uv - 0.5) * vec2(1.25, 1.0)));
      c *= mix(1.0 - uVignette, 1.0, v);
      c += (rnd(uv * uRes) - 0.5) * uGrain;
      c = mix(c, vec3(1.0, 0.95, 0.85), uFlash);
      if (uv.y < uLetterbox || uv.y > 1.0 - uLetterbox) c = vec3(0.0);
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
    }`,
};

export const ERA_GRADES = {
  1975: { lift: [0.05, 0.035, 0.015], gain: [1.1, 1.0, 0.82], sat: 0.8, contrast: 1.1, grain: 0.09, chroma: 0, lamp: [1.0, 0.5, 0.15] },
  1985: { lift: [0.03, 0.015, 0.05], gain: [1.06, 0.98, 1.0], sat: 0.95, contrast: 1.1, grain: 0.06, chroma: 0.45, lamp: [1.0, 0.52, 0.18] },
  1995: { lift: [0.01, 0.025, 0.045], gain: [0.97, 1.0, 1.06], sat: 0.85, contrast: 1.04, grain: 0.03, chroma: 0, lamp: [0.95, 0.75, 0.5] },
};

export class Post {
  constructor(renderer, scene, camera) {
    this.renderer = renderer; this.scene = scene; this.camera = camera;
    this.composer = new EffectComposer(renderer);
    this.composer.addPass(new RenderPass(scene, camera));
    const s = renderer.getSize(new THREE.Vector2());
    this.size = s.clone();
    this.bloom = new UnrealBloomPass(new THREE.Vector2(s.x / 2, s.y / 2), 0.5, 0.55, 0.82);
    this.composer.addPass(this.bloom);
    this.blur = new AfterimagePass(0); this.blur.enabled = false;
    // true frame blend (not the stock max() trail): out = mix(new, previous, damp)
    this.blur.compFsMaterial.fragmentShader = 'uniform float damp; uniform sampler2D tOld; uniform sampler2D tNew; varying vec2 vUv; void main(){ gl_FragColor = mix(texture2D(tNew, vUv), texture2D(tOld, vUv), damp); }';
    this.blur.compFsMaterial.needsUpdate = true; this.composer.addPass(this.blur); // speed motion blur (frame blend, like the PS2 era)
    this.composer.addPass(new OutputPass());
    this.grade = new ShaderPass(GradeShader);
    this.composer.addPass(this.grade);
    this.enabled = true; this.bloomOn = true; this.grainOn = true;
  }
  // ambient occlusion (High): contact shadows under cars, in doorways, where walls meet the street
  setAO(on) {
    if (on && !this.ao) {
      const s = this.size;
      this.ao = new GTAOPass(this.scene, this.camera, Math.max(1, Math.round(s.x / 2)), Math.max(1, Math.round(s.y / 2)));
      this.ao.output = GTAOPass.OUTPUT.Default; this.ao.blendIntensity = 0.78;
      this.ao.updateGtaoMaterial({ radius: 0.9, distanceExponent: 1.4, thickness: 1.5, scale: 1.1, samples: 8, distanceFallOff: 1, screenSpaceRadius: false });
      this.ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 8 });
      this.composer.insertPass(this.ao, 1);
      if (this.pr) this.ao.setSize(Math.max(1, Math.round(this.size.x * this.pr / 2)), Math.max(1, Math.round(this.size.y * this.pr / 2)));
    }
    if (this.ao) this.ao.enabled = !!on;
  }
  setEra(era) {
    const g = ERA_GRADES[era], u = this.grade.uniforms;
    u.uLift.value.set(...g.lift); u.uGain.value.set(...g.gain);
    u.uSat.value = g.sat; u.uContrast.value = g.contrast; u.uChroma.value = g.chroma; this.baseGrain = g.grain;
  }
  setSize(w, h, pr) {
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h); this.size.set(w, h); this.pr = pr;
    this.bloom.resolution.set(w / 2, h / 2);
    if (this.ao) this.ao.setSize(Math.max(1, Math.round(w * pr / 2)), Math.max(1, Math.round(h * pr / 2)));
    this.grade.uniforms.uRes.value.set(w, h);
  }
  render(dt, night) {
    if (!this.enabled) { this.renderer.render(this.scene, this.camera); return; }
    const u = this.grade.uniforms;
    u.uTime.value += dt;
    u.uGrain.value = this.grainOn ? this.baseGrain * (1 + night * 0.6) : 0;
    this.bloom.enabled = this.bloomOn;
    this.bloom.strength = 0.12 + night * 0.1;
    this.bloom.threshold = 1.0;
    this.bloom.radius = 0.28;
    u.uNight.value = night;
    // speed blur: ramps in only after sustained speed, history dropped on camera cuts (respawn/teleport)
    const mb = this.motionBlur || 0, cp = this.camera.position;
    const cut = this._camPrev ? this._camPrev.distanceToSquared(cp) > 36 : true;
    (this._camPrev ||= cp.clone()).copy(cp);
    this.blurFrames = mb > 0.02 && !cut ? (this.blurFrames || 0) + 1 : 0;
    this.blur.enabled = this.blurFrames > 0;
    this.blur.uniforms.damp.value = this.blurFrames > 1 ? Math.min(0.3, mb) * Math.min(1, (this.blurFrames - 1) / 12) : 0;
    this.composer.render(dt);
  }
}
