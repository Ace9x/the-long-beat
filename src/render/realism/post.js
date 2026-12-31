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
    tDiffuse: { value: null }, uTime: { value: 0 }, uGrain: { value: 0.045 },
    uLift: { value: new THREE.Vector3(0.012, 0.014, 0.028) },
    uGain: { value: new THREE.Vector3(1.04, 0.99, 0.94) },
    uSat: { value: 0.92 }, uContrast: { value: 1.12 }, uVignette: { value: 0.38 },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uTime, uGrain, uSat, uContrast, uVignette;
    uniform vec3 uLift, uGain; varying vec2 vUv;
    float rnd(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + uTime * 7.13) * 43758.5453); }
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      c = mix(vec3(l), c, uSat);
      c = (c - 0.5) * uContrast + 0.5;
      float sh = 1.0 - smoothstep(0.02, 0.4, l);
      c = mix(c, c * vec3(0.7, 0.82, 1.18) + vec3(0.0, 0.004, 0.016), sh * 0.7);
      c = c * uGain + uLift * (1.0 - c);
      float v = smoothstep(0.9, 0.28, length((vUv - 0.5) * vec2(1.2, 1.0)));
      c *= mix(1.0 - uVignette, 1.0, v);
      c += (rnd(vUv * vec2(1280.0, 720.0)) - 0.5) * uGrain;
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
    this.ao = new GTAOPass(scene, camera, s.x, s.y);
    this.ao.output = GTAOPass.OUTPUT.Default;
    this.ao.blendIntensity = 0.9;
    this.ao.updateGtaoMaterial({ radius: 0.7, distanceExponent: 1.5, thickness: 1.2, scale: 1.15, samples: 16, distanceFallOff: 1, screenSpaceRadius: false });
    this.ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 8, rings: 2, samples: 16 });
    this.composer.addPass(this.ao);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(s.x / 2, s.y / 2), 0.09, 0.28, 0.95);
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
    this.ao.setSize(w * pr, h * pr);
  }
  render(dt) {
    this.grade.uniforms.uTime.value += dt;
    this.motion.uniforms.uAmt.value = this.motionAmt;
    this.composer.render(dt);
  }
}
