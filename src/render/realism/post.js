// Post chain for the isolated realism test: GTAO, restrained bloom, SMAA, film grade.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null }, uTime: { value: 0 }, uGrain: { value: 0.028 },
    uLift: { value: new THREE.Vector3(0.0, 0.002, 0.008) },
    uGain: { value: new THREE.Vector3(0.97, 0.99, 1.03) },
    uSat: { value: 0.78 }, uContrast: { value: 1.02 }, uVignette: { value: 0.16 },
    uChroma: { value: 0.0018 },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uTime, uGrain, uSat, uContrast, uVignette, uChroma;
    uniform vec3 uLift, uGain; varying vec2 vUv;
    float rnd(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + uTime * 7.13) * 43758.5453); }
    void main(){
      vec2 uv = vUv;
      vec2 fromC = uv - 0.5;
      float edge = smoothstep(0.28, 0.72, length(fromC));
      vec2 ca = fromC * uChroma * edge;
      vec3 c = vec3(
        texture2D(tDiffuse, uv + ca).r,
        texture2D(tDiffuse, uv).g,
        texture2D(tDiffuse, uv - ca).b
      );
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      c = mix(vec3(l), c, uSat);
      c = (c - 0.5) * uContrast + 0.5;
      // Cool shadows only. Warm lamp color stays in the lights, not in the grade.
      float sh = 1.0 - smoothstep(0.015, 0.28, l);
      float mid = 1.0 - smoothstep(0.08, 0.42, l);
      c = mix(c, c * vec3(0.62, 0.82, 1.18), mid * 0.66);
      c = mix(c, c * vec3(0.58, 0.8, 1.2), sh * 0.7);
      c = c * uGain + uLift * (1.0 - c);
      float v = smoothstep(0.95, 0.32, length(fromC * vec2(1.15, 1.0)));
      c *= mix(1.0 - uVignette, 1.0, v);
      c += (rnd(uv * vec2(1280.0, 720.0)) - 0.5) * uGrain;
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
    }`,
};

const MotionShader = {
  uniforms: { tDiffuse: { value: null }, uAmt: { value: 0 }, uDir: { value: new THREE.Vector2(0, 1) } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uAmt; uniform vec2 uDir; varying vec2 vUv;
    void main(){
      vec2 dir = uDir * uAmt * 0.012;
      vec3 c = texture2D(tDiffuse, vUv).rgb * 0.28;
      c += texture2D(tDiffuse, vUv + dir).rgb * 0.18;
      c += texture2D(tDiffuse, vUv - dir).rgb * 0.18;
      c += texture2D(tDiffuse, vUv + dir * 2.0).rgb * 0.12;
      c += texture2D(tDiffuse, vUv - dir * 2.0).rgb * 0.12;
      c += texture2D(tDiffuse, vUv + dir * 3.2).rgb * 0.06;
      c += texture2D(tDiffuse, vUv - dir * 3.2).rgb * 0.06;
      gl_FragColor = vec4(c, 1.0);
    }`,
};

export class RealPost {
  constructor(renderer, scene, camera) {
    this.renderer = renderer; this.scene = scene; this.camera = camera;
    this.composer = new EffectComposer(renderer);
    this.composer.addPass(new RenderPass(scene, camera));
    const s = renderer.getSize(new THREE.Vector2());
    this.ao = new GTAOPass(scene, camera, Math.max(1, Math.round(s.x / 2)), Math.max(1, Math.round(s.y / 2)));
    this.ao.output = GTAOPass.OUTPUT.Default;
    this.ao.blendIntensity = 0.78;
    this.ao.updateGtaoMaterial({ radius: 0.55, distanceExponent: 1.4, thickness: 1.1, scale: 1.0, samples: 8, distanceFallOff: 1, screenSpaceRadius: false });
    this.ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 8 });
    this.composer.addPass(this.ao);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(s.x / 2, s.y / 2), 0.11, 0.26, 1.05);
    this.composer.addPass(this.bloom);
    this.motion = new ShaderPass(MotionShader);
    this.composer.addPass(this.motion);
    this.composer.addPass(new OutputPass());
    this.smaa = new SMAAPass();
    this.composer.addPass(this.smaa);
    this.grade = new ShaderPass(GradeShader);
    this.composer.addPass(this.grade);
    this.motionAmt = 0;
  }
  setSize(w, h, pr) {
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);
    this.bloom.resolution.set(w / 2, h / 2);
    this.smaa.setSize(w * pr, h * pr);
    this.ao.setSize(Math.max(1, Math.round(w * pr / 2)), Math.max(1, Math.round(h * pr / 2)));
  }
  render(dt) {
    this.grade.uniforms.uTime.value += dt;
    this.motion.uniforms.uAmt.value = this.motionAmt;
    this.composer.render(dt);
  }
}
