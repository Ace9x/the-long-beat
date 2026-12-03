// Rain streaks: one LineSegments draw, streaks wrap inside a box that follows the camera (vertex shader does
// the fall), so the cost is a single cheap draw call. Lit by the sodium lamps at night via a warm tint.
import * as THREE from 'three';
const VS = `uniform float uTime; uniform vec3 uCam; uniform float uLen; attribute float aEnd; attribute vec3 aSeed;
varying float vA;
void main(){
  vec3 box = vec3(44.0, 26.0, 44.0);
  vec3 p = aSeed * box;
  p.y -= uTime * 17.0 * (0.85 + fract(aSeed.x * 13.7) * 0.3);
  p = mod(p - uCam + box * 0.5, box) + uCam - box * 0.5; // wrap around the camera
  p.x += aEnd * 0.06; p.y += aEnd * uLen; // streak: top end slanted by the wind
  vA = 1.0 - smoothstep(10.0, 22.0, distance(p, uCam));
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
const FS = `uniform vec3 uCol; uniform float uOpacity; varying float vA; void main(){ gl_FragColor = vec4(uCol, uOpacity * vA); }`;
export class Rain {
  constructor(scene, count = 3000) {
    const g = new THREE.BufferGeometry(), seeds = new Float32Array(count * 6), end = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) { const x = Math.random(), y = Math.random(), z = Math.random(); seeds.set([x, y, z, x, y, z], i * 6); end[i * 2 + 1] = 1; }
    g.setAttribute('position', new THREE.BufferAttribute(seeds, 3)); g.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 3)); g.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
    this.u = { uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uLen: { value: 0.55 }, uCol: { value: new THREE.Color(0.7, 0.72, 0.78) }, uOpacity: { value: 0 } };
    this.mesh = new THREE.LineSegments(g, new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, uniforms: this.u, transparent: true, depthWrite: false, fog: false }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; scene.add(this.mesh);
  }
  update(dt, cam, amount, night, lamp) {
    this.mesh.visible = amount > 0.02;
    if (!this.mesh.visible) return;
    this.u.uTime.value += dt; this.u.uCam.value.copy(cam.position);
    this.u.uOpacity.value = 0.32 * amount;
    this.u.uCol.value.setRGB(0.62, 0.66, 0.74).lerp(lamp, night * 0.35).multiplyScalar(1 - night * 0.45);
  }
}
