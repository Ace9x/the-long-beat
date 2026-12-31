// Planar street reflection for the isolated realism test.
import * as THREE from 'three';

export class StreetReflection {
  constructor(renderer) {
    this.r = renderer;
    this.cam = new THREE.PerspectiveCamera();
    this.rt = null;
    this.bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    this.texMat = null;
    this.frame = 0;
  }
  ensure(w, h) {
    if (this.rt && this.rt.width === w && this.rt.height === h) return;
    this.rt?.dispose();
    this.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType });
    this.rt.texture.minFilter = THREE.LinearMipmapLinearFilter;
    this.rt.texture.generateMipmaps = true;
    this.rt.texture.wrapS = THREE.ClampToEdgeWrapping;
    this.rt.texture.wrapT = THREE.ClampToEdgeWrapping;
  }
  render(scene, camera, ground) {
    const r = this.r, sz = r.getDrawingBufferSize(new THREE.Vector2());
    if (this.frame++ % 2 !== 0 && this.rt) {
      if (this.texMat) {
        this.texMat.uniforms.tRefl.value = this.rt.texture;
        this.texMat.uniforms.uReflMat.value.copy(this.bias).multiply(this.cam.projectionMatrix).multiply(this.cam.matrixWorldInverse);
      }
      return;
    }
    this.ensure(Math.max(64, Math.round(sz.x * 0.33)), Math.max(64, Math.round(sz.y * 0.33)));
    camera.updateMatrixWorld();
    const p = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld);
    const d = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
    const c = this.cam;
    c.position.set(p.x, -p.y, p.z); c.up.set(up.x, -up.y, up.z);
    c.lookAt(p.x + d.x, -(p.y + d.y), p.z + d.z);
    c.fov = camera.fov; c.aspect = camera.aspect; c.near = camera.near; c.far = camera.far;
    c.updateProjectionMatrix(); c.updateMatrixWorld();
    const prev = r.getRenderTarget();
    ground.visible = false;
    r.setRenderTarget(this.rt); r.clear(); r.render(scene, c);
    r.setRenderTarget(prev);
    ground.visible = true;
    if (this.texMat) {
      this.texMat.uniforms.tRefl.value = this.rt.texture;
      this.texMat.uniforms.uReflMat.value.copy(this.bias).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    }
  }
}

export function applyPlanar(mat, reflection) {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    prev?.(sh, r);
    sh.uniforms.tRefl = { value: reflection.rt?.texture || null };
    sh.uniforms.uReflMat = { value: new THREE.Matrix4() };
    reflection.texMat = sh;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 uReflMat; varying vec4 vReflUv;')
      .replace('#include <project_vertex>', `#include <project_vertex>\nvReflUv = uReflMat * modelMatrix * vec4(transformed, 1.0);`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tRefl; varying vec4 vReflUv;')
      .replace('#include <opaque_fragment>', `
        {
          vec2 ruv = vReflUv.xy / max(vReflUv.w, 0.0001);
          ruv = clamp(ruv + normal.xy * 0.015, 0.001, 0.999);
          float blur = 0.002 + roughnessFactor * 0.01;
          vec3 rc = texture2D(tRefl, ruv).rgb * 0.34;
          rc += texture2D(tRefl, clamp(ruv + vec2(0.0, blur * 4.5), 0.001, 0.999)).rgb * 0.22;
          rc += texture2D(tRefl, clamp(ruv - vec2(0.0, blur * 4.5), 0.001, 0.999)).rgb * 0.22;
          rc += texture2D(tRefl, clamp(ruv + vec2(0.0, blur * 9.0), 0.001, 0.999)).rgb * 0.11;
          rc += texture2D(tRefl, clamp(ruv - vec2(0.0, blur * 9.0), 0.001, 0.999)).rgb * 0.11;
          float puddleOnly = puddleMask(vRoadWorld.xz);
          float ndv = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
          float fres = 0.08 + 0.92 * pow(1.0 - ndv, 2.4);
          outgoingLight += rc * fres * puddleOnly * 0.95;
        }
        #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'wet-road-refl';
  return mat;
}
