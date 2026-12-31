// Day/night cycle: sky dome, sun/moon light, hemisphere ambient, fog, stars.
import * as THREE from 'three';
import { G } from '../render/citylight.js';
import { clamp, lerp, smooth } from '../core/util.js';

const SKY_VS = `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w; }`;
const SKY_FS = `
uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uGlow; uniform vec3 uSunDir; uniform vec3 uSunCol; uniform float uNight; uniform float uCloud; uniform float uTime;
varying vec3 vDir;
float hash(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,45.164))) * 43758.5453); }
float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * vn(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; } return s; }
void main(){
  vec3 d = normalize(vDir);
  float h = clamp(d.y, -0.2, 1.0);
  vec3 col = mix(uHorizon, uTop, pow(clamp(h, 0.0, 1.0), 0.55));
  col += uGlow * pow(1.0 - clamp(h, 0.0, 1.0), 6.0);          // light-pollution / sunset band
  float sd = max(dot(d, uSunDir), 0.0);
  col += uSunCol * (pow(sd, 900.0) * 6.0 + pow(sd, 12.0) * 0.25);
  // clouds: fbm on a flat cloud deck, sunlit edges by day, lit orange from below by the city at night
  if (d.y > 0.0) {
    vec2 cp = d.xz / (d.y + 0.08) * 1.6 + vec2(uTime * 0.004, uTime * 0.0015);
    float n = fbm(cp), cov = mix(0.58, 0.32, uCloud);
    float cl = smoothstep(cov, cov + 0.22, n) * smoothstep(0.0, 0.12, d.y);
    float lit = clamp(dot(normalize(vec3(uSunDir.x, 0.0, uSunDir.z)), normalize(vec3(d.x, 0.0, d.z))) * 0.5 + 0.5, 0.0, 1.0);
    vec3 dayC = mix(vec3(0.78, 0.8, 0.84), vec3(1.0, 0.98, 0.95), lit) * mix(1.0, 0.62, uCloud) - fbm(cp * 2.0 + 3.1) * 0.18;
    vec3 nightC = vec3(0.045, 0.055, 0.085) + vec3(0.07, 0.045, 0.03) * (1.0 - d.y);
    vec3 cc = mix(dayC * (0.5 + 0.5 * length(uSunCol) / 1.7), nightC, uNight);
    col = mix(col, cc, cl * 0.92);
  }
  // stars (few — it's Manhattan)
  vec3 sp = floor(d * 380.0);
  float st = step(0.9975, hash(sp)) * uNight * clamp(h * 3.0, 0.0, 1.0);
  col += vec3(st) * 0.8;
  gl_FragColor = vec4(col, 1.0);
}`;

// keyframes: hour -> [skyTop, horizon, glow, sunColor, sunInt, hemiSky, hemiGround, hemiInt, fog]
const KEYS = [
  [0, '#02040c', '#141a2c', '#3a2414', '#9fb4ff', 0.12, '#1c2c5c', '#140f0c', 0.36, '#0c1220'],
  [4.5, '#03050e', '#161c2e', '#3a2516', '#9fb4ff', 0.12, '#1c2c5c', '#140f0c', 0.36, '#0c1220'],
  [5.8, '#2b3550', '#b0705a', '#ff9a50', '#ff9a60', 0.9, '#5c6a8a', '#4a3a2c', 0.7, '#6e5a52'],
  [7.5, '#3f72b8', '#b8c4cc', '#ffd9a0', '#ffe3c0', 2.6, '#8fa8d0', '#7a6040', 0.72, '#a8b0b4'],
  [12, '#2f68b8', '#a8c0d8', '#e8d0a0', '#fff0d8', 3.3, '#93acd2', '#8a6a48', 0.74, '#b4c0cc'],
  [16.5, '#3a6aa8', '#d8b890', '#ffc070', '#ffd2a0', 3.0, '#98a6c4', '#8a6040', 0.68, '#c0b098'],
  [18.6, '#3b4a78', '#e08850', '#ff8030', '#ff9040', 1.4, '#7a7aa0', '#5a4030', 0.8, '#8a6450'],
  [19.6, '#151b38', '#6a3a40', '#c05a30', '#ff7040', 0.35, '#3b4266', '#4a3020', 0.6, '#3a2a2c'],
  [20.6, '#03050e', '#181c2c', '#4a2a16', '#9fb4ff', 0.12, '#1c2c5c', '#140f0c', 0.36, '#0d1322'],
  [24, '#02040c', '#141a2c', '#3a2414', '#9fb4ff', 0.12, '#1c2c5c', '#140f0c', 0.36, '#0c1220'],
];
const ck = (s) => new THREE.Color(s);
const KC = KEYS.map(k => [k[0], ck(k[1]), ck(k[2]), ck(k[3]), ck(k[4]), k[5], ck(k[6]), ck(k[7]), k[8], ck(k[9])]);

export class Sky {
  constructor(scene, renderer) {
    this.scene = scene;
    this.uniforms = {
      uTop: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() }, uGlow: { value: new THREE.Color() },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color() }, uNight: { value: 0 }, uCloud: { value: 0 }, uTime: { value: 0 },
    };
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(3000, 32, 16), new THREE.ShaderMaterial({
      vertexShader: SKY_VS, fragmentShader: SKY_FS, uniforms: this.uniforms, side: THREE.BackSide, depthWrite: false, fog: false }));
    this.dome.frustumCulled = false; this.dome.renderOrder = -1;
    scene.add(this.dome);
    this.sun = new THREE.DirectionalLight(0xffffff, 2);
    this.sun.castShadow = true;
    const sc = this.sun.shadow.camera;
    sc.left = -55; sc.right = 55; sc.top = 55; sc.bottom = -55; sc.near = 1; sc.far = 600;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.45;
    scene.add(this.sun); scene.add(this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
    scene.add(this.hemi);
    scene.fog = new THREE.FogExp2(0x888888, 0.004);
    this.hour = 19.3;
    this.night = 0;
    this.fogScale = 1;
  }
  sample(h) {
    let a = KC[0], b = KC[1];
    for (let i = 0; i < KC.length - 1; i++) if (h >= KC[i][0] && h <= KC[i + 1][0]) { a = KC[i]; b = KC[i + 1]; break; }
    const t = smooth(clamp((h - a[0]) / (b[0] - a[0] || 1), 0, 1));
    return { t, a, b };
  }
  update(dt, timeScale, focus, era) {
    this.hour = (this.hour + dt * timeScale / 3600 + 24) % 24;
    const h = this.hour;
    const { t, a, b } = this.sample(h);
    const U = this.uniforms;
    U.uTop.value.copy(a[1]).lerp(b[1], t);
    U.uHorizon.value.copy(a[2]).lerp(b[2], t);
    U.uGlow.value.copy(a[3]).lerp(b[3], t).multiplyScalar(0.6);
    // weather / season (world/environment.js): clouds grey the sky and eat the sun, fog thickens, lightning flashes
    const E = this.env, cloud = E ? E.cur.cloud : 0, flash = E ? E.flash : 0;
    U.uCloud.value = cloud; U.uTime.value += dt * Math.max(1, timeScale * 0.05);
    if (cloud > 0.01) { const grey = U.uHorizon.value.clone().lerp(U.uTop.value, 0.5); const lum = grey.r * 0.3 + grey.g * 0.59 + grey.b * 0.11; grey.setRGB(lum, lum * 1.02, lum * 1.08).multiplyScalar(0.85);
      U.uTop.value.lerp(grey, cloud * 0.75); U.uHorizon.value.lerp(grey, cloud * 0.6); U.uGlow.value.multiplyScalar(1 - cloud * 0.7); }
    if (flash > 0) { U.uTop.value.addScalar(flash * 0.5); U.uHorizon.value.addScalar(flash * 0.35); }
    const sunCol = a[4].clone().lerp(b[4], t);
    const sunInt = lerp(a[5], b[5], t) * (E ? E.cur.sun * E.S.sun : 1);
    // sun path: rises east (+x), sets west (-x), slight southern tilt (+z)
    const day = (h - 6) / 12 * Math.PI;
    const isDay = h > 5.5 && h < 19.8;
    const dir = isDay ? new THREE.Vector3(Math.cos(day), Math.max(0.06, Math.sin(day) * 0.78), 0.55).normalize()
      : new THREE.Vector3(-0.3, 0.8, -0.5).normalize(); // moon
    U.uSunDir.value.copy(dir);
    U.uSunCol.value.copy(sunCol).multiplyScalar(isDay ? 1 : 0.15);
    this.sun.color.copy(sunCol);
    this.sun.intensity = sunInt;
    this.sun.position.copy(focus).addScaledVector(dir, 250);
    this.sun.target.position.copy(focus);
    this.hemi.color.copy(a[6]).lerp(b[6], t);
    this.hemi.groundColor.copy(a[7]).lerp(b[7], t);
    this.hemi.intensity = lerp(a[8], b[8], t) * (1 + cloud * 0.15) + flash * 2.5;
    const fog = a[9].clone().lerp(b[9], t);
    if (E) { const fl = fog.r * 0.3 + fog.g * 0.59 + fog.b * 0.11; fog.lerp(new THREE.Color(fl, fl * 1.03, fl * 1.08), cloud * 0.6); if (E.snowCover > 0.3) fog.lerp(new THREE.Color('#c8ccd4'), 0.25 * (1 - this.night)); }
    // Fog matches the horizon so distant buildings do not cut out, and daytime stays free of a beige wash.
    fog.lerp(U.uHorizon.value, 0.55);
    if (era === 1975) fog.lerp(new THREE.Color('#8a7050'), 0.15);
    this.scene.fog.color.copy(fog);
    // night factor drives street lamps / windows
    const n = h < 6 ? 1 : h < 7.2 ? 1 - (h - 6) / 1.2 : h < 18.3 ? 0 : h < 20 ? (h - 18.3) / 1.7 : 1;
    this.night = clamp(n, 0, 1);
    G.uNight.value = this.night;
    U.uNight.value = this.night;
    this.scene.fog.density = (0.0024 + this.night * 0.0022 + (E ? E.cur.fog * 0.0045 + E.S.fogAdd + E.cur.rain * 0.0012 : 0)) * this.fogScale;
    this.sunDir = dir;
  }
  clockString() {
    const h = Math.floor(this.hour), m = Math.floor((this.hour - h) * 60);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }
}
