// Rain streaks: one LineSegments draw, streaks wrap inside a box that follows the camera (vertex shader does
// the fall), so the cost is a single cheap draw call. Lit by the sodium lamps at night via a warm tint.
import * as THREE from 'three';
const VS = `uniform float uTime; uniform vec3 uCam; uniform float uLen; uniform float uWind; attribute float aEnd; attribute vec3 aSeed;
varying float vA;
void main(){
  vec3 box = vec3(44.0, 26.0, 44.0);
  vec3 p = aSeed * box;
  p.y -= uTime * 17.0 * (0.85 + fract(aSeed.x * 13.7) * 0.3);
  p = mod(p - uCam + box * 0.5, box) + uCam - box * 0.5; // wrap around the camera
  p.x += aEnd * uWind; p.y += aEnd * uLen; // streak: top end slanted by the wind
  vA = 1.0 - smoothstep(10.0, 22.0, distance(p, uCam));
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
const FS = `uniform vec3 uCol; uniform float uOpacity; varying float vA; void main(){ gl_FragColor = vec4(uCol, uOpacity * vA); }`;
export class Rain {
  constructor(scene, count = 3000) {
    const g = new THREE.BufferGeometry(), seeds = new Float32Array(count * 6), end = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) { const x = Math.random(), y = Math.random(), z = Math.random(); seeds.set([x, y, z, x, y, z], i * 6); end[i * 2 + 1] = 1; }
    g.setAttribute('position', new THREE.BufferAttribute(seeds, 3)); g.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 3)); g.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
    this.u = { uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uLen: { value: 0.55 }, uCol: { value: new THREE.Color(0.7, 0.72, 0.78) }, uOpacity: { value: 0 }, uWind: { value: 0.06 } };
    this.mesh = new THREE.LineSegments(g, new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, uniforms: this.u, transparent: true, depthWrite: false, fog: false }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; scene.add(this.mesh);
  }
  update(dt, cam, amount, night, lamp, wind = 0) {
    this.mesh.visible = amount > 0.02;
    if (!this.mesh.visible) return;
    this.u.uTime.value += dt; this.u.uCam.value.copy(cam.position); this.u.uWind.value = 0.06 + wind * 0.25;
    this.u.uOpacity.value = 0.22 * amount;
    this.u.uCol.value.setRGB(0.58, 0.66, 0.78).lerp(lamp, night * 0.12).multiplyScalar(0.72 + night * 0.08);
  }
}

// Snow: soft flakes as one Points draw, drifting and wrapping around the camera like the rain.
const SVS = `uniform float uTime; uniform vec3 uCam; uniform float uWind; attribute vec3 aSeed; varying float vA;
void main(){
  vec3 box = vec3(40.0, 22.0, 40.0);
  vec3 p = aSeed * box;
  float f = fract(aSeed.x * 31.7);
  p.y -= uTime * (1.1 + f * 0.6);
  p.x += uTime * uWind * 2.5 + sin(uTime * (0.7 + f) + aSeed.z * 30.0) * 0.6;
  p.z += cos(uTime * (0.5 + f) + aSeed.x * 20.0) * 0.5;
  p = mod(p - uCam + box * 0.5, box) + uCam - box * 0.5;
  vec4 mv = viewMatrix * vec4(p, 1.0);
  vA = 1.0 - smoothstep(9.0, 20.0, length(mv.xyz));
  gl_PointSize = clamp(110.0 / -mv.z, 1.5, 9.0);
  gl_Position = projectionMatrix * mv;
}`;
const SFS = `uniform vec3 uCol; uniform float uOpacity; varying float vA;
void main(){ vec2 c = gl_PointCoord - 0.5; float a = smoothstep(0.5, 0.15, length(c)); gl_FragColor = vec4(uCol, uOpacity * vA * a); }`;
export class Snow {
  constructor(scene, count = 2500) {
    const g = new THREE.BufferGeometry(), seeds = new Float32Array(count * 3);
    for (let i = 0; i < count * 3; i++) seeds[i] = Math.random();
    g.setAttribute('position', new THREE.BufferAttribute(seeds, 3)); g.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 3));
    this.u = { uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uWind: { value: 0 }, uCol: { value: new THREE.Color(1, 1, 1) }, uOpacity: { value: 0 } };
    this.mesh = new THREE.Points(g, new THREE.ShaderMaterial({ vertexShader: SVS, fragmentShader: SFS, uniforms: this.u, transparent: true, depthWrite: false, fog: false }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; scene.add(this.mesh);
  }
  update(dt, cam, amount, night, wind = 0) {
    this.mesh.visible = amount > 0.02; if (!this.mesh.visible) return;
    this.u.uTime.value += dt; this.u.uCam.value.copy(cam.position); this.u.uWind.value = wind;
    this.u.uOpacity.value = 0.85 * amount; this.u.uCol.value.setRGB(0.95, 0.96, 1).multiplyScalar(1 - night * 0.45);
  }
}
