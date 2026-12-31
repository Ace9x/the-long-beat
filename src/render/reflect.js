// Wet-street planar reflection (Medium/High): the scene is rendered once more from a camera mirrored in the
// ground plane into a half-res target; the asphalt and pavement materials sample it projectively, blurred by
// their roughness, distorted by their detail normals and scaled by wetness × fresnel. Puddles (roughness ~0)
// become mirrors, damp asphalt gets long smeared streaks of lamps, neon and cop-car lights. Low skips this and
// relies on the cube-map probe + lamp specular instead.
import * as THREE from 'three';

const DUMMY = new THREE.DataTexture(new Uint8Array(4), 1, 1); DUMMY.needsUpdate = true;
export const REFL = { rt: null, mat: { value: new THREE.Matrix4() }, on: { value: 0 }, pass: { value: 0 }, tex: { value: null } };

export function reflectPatch(m, k = 1) {
  const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey && m.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey ? m.customProgramCacheKey.bind(m) : null;
  m.onBeforeCompile = (sh, r) => {
    if (prev) prev(sh, r);
    sh.uniforms.uReflMat = REFL.mat; sh.uniforms.uReflOn = REFL.on; sh.uniforms.uReflPass = REFL.pass; sh.uniforms.tRefl = REFL.tex; sh.uniforms.uReflK = { value: k };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 uReflMat; varying vec4 vReflUv;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vReflUv = uReflMat * (modelMatrix * vec4(transformed, 1.0));`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tRefl; uniform float uReflOn, uReflPass, uReflK; varying vec4 vReflUv;')
      .replace('#include <opaque_fragment>', `
        if (uReflPass > 0.5) discard; // the ground never reflects itself
        if (uReflOn > 0.01) {
          vec2 ruv = clamp(vReflUv.xy / max(vReflUv.w, 0.0001), 0.001, 0.999);
          ruv += (normal.xy - normalize(vNormal).xy) * 0.07;
          float rough = clamp(roughnessFactor, 0.0, 1.0);
          float puddle = 1.0 - smoothstep(0.10, 0.22, rough);
          float damp = (1.0 - smoothstep(0.40, 0.62, rough)) * (1.0 - puddle);
          float spread = 0.004 + (1.0 - puddle) * 0.01;
          vec3 rc = texture2D(tRefl, ruv).rgb * 0.34;
          rc += texture2D(tRefl, clamp(ruv + vec2(0.0, spread * 3.0), 0.001, 0.999)).rgb * 0.18;
          rc += texture2D(tRefl, clamp(ruv - vec2(0.0, spread * 3.0), 0.001, 0.999)).rgb * 0.18;
          rc += texture2D(tRefl, clamp(ruv + vec2(0.0, spread * 7.0), 0.001, 0.999)).rgb * 0.15;
          rc += texture2D(tRefl, clamp(ruv - vec2(0.0, spread * 7.0), 0.001, 0.999)).rgb * 0.15;
          float ndv = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
          float fres = 0.08 + 0.92 * pow(1.0 - ndv, 3.2);
          outgoingLight += rc * fres * uReflOn * uReflK * (puddle * 1.35 + damp * 0.28);
        }
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'refl' + (prevKey ? prevKey() : prev ? prev.toString().length : '');
  return m;
}

export class PlanarReflection {
  constructor(renderer) {
    this.r = renderer; this.cam = new THREE.PerspectiveCamera(); this.frame = 0;
    this.plane = [new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.02)];
    this.bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  }
  ensure(w, h) {
    if (this.rt && this.rt.width === w && this.rt.height === h) return;
    this.rt?.dispose();
    this.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 0 });
    this.rt.texture.minFilter = THREE.LinearFilter; this.rt.texture.generateMipmaps = false;
    REFL.tex.value = this.rt.texture;
  }
  render(scene, camera, wet, every = 1) {
    REFL.on.value = wet;
    if (wet < 0.02) return;
    if (this.frame++ % every !== 0 && this.rt) return;
    const r = this.r, sz = r.getDrawingBufferSize(new THREE.Vector2());
    this.ensure(Math.max(64, Math.round(sz.x * 0.33)), Math.max(64, Math.round(sz.y * 0.33)));
    // mirror the camera in the plane y=0
    camera.updateMatrixWorld();
    const c = this.cam, p = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld), d = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
    c.position.set(p.x, -p.y, p.z); c.up.set(up.x, -up.y, up.z);
    c.lookAt(p.x + d.x, -(p.y + d.y), p.z + d.z);
    c.fov = camera.fov; c.aspect = camera.aspect; c.near = camera.near; c.far = Math.min(camera.far, 600); c.updateProjectionMatrix(); c.updateMatrixWorld();
    REFL.mat.value.copy(this.bias).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    const prevT = r.getRenderTarget(), prevClip = r.clippingPlanes, prevAuto = r.shadowMap.autoUpdate, prevNeeds = r.shadowMap.needsUpdate;
    r.shadowMap.autoUpdate = false; r.shadowMap.needsUpdate = false;
    REFL.pass.value = 1; r.clippingPlanes = this.plane; REFL.tex.value = DUMMY; // no feedback loop
    r.setRenderTarget(this.rt); r.clear(); r.render(scene, c);
    r.setRenderTarget(prevT); r.clippingPlanes = prevClip; REFL.pass.value = 0; REFL.tex.value = this.rt.texture;
    r.shadowMap.autoUpdate = prevAuto; r.shadowMap.needsUpdate = prevNeeds;
  }
}
