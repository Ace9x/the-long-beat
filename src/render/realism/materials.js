// Materials for the isolated realism street test. Kept under src/render so the
// material-factory guard still holds; the playable game never imports this file.
import * as THREE from 'three';

const loader = new THREE.TextureLoader();

export function loadTex(url, srgb = false, repeat = true) {
  const t = loader.load(url);
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.anisotropy = 8;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  return t;
}

export function pbrSet(base) {
  return {
    map: loadTex(`realism/tex/${base}_d.webp`, true),
    normalMap: loadTex(`realism/tex/${base}_n.webp`, false),
    roughnessMap: loadTex(`realism/tex/${base}_r.webp`, false),
    aoMap: loadTex(`realism/tex/${base}_ao.webp`, false),
  };
}

export function wetRoadMaterial(maps, wet = 1) {
  const m = new THREE.MeshPhysicalMaterial({
    map: maps.map,
    normalMap: maps.normalMap,
    roughnessMap: maps.roughnessMap,
    color: 0x4a4742,
    roughness: 0.48,
    metalness: 0.04,
    clearcoat: 0.42 * wet,
    clearcoatRoughness: 0.22,
    envMapIntensity: 0.85,
  });
  m.normalScale.set(0.85, 0.85);
  m.userData.wet = wet;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uWet = { value: wet };
    sh.uniforms.uTime = { value: 0 };
    m.userData.shader = sh;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uWet; uniform float uTime;
        float hash21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
          return mix(mix(hash21(i), hash21(i+vec2(1,0)), f.x), mix(hash21(i+vec2(0,1)), hash21(i+vec2(1,1)), f.x), f.y); }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        float puddle = smoothstep(0.48, 0.72, vnoise(vMapUv * 3.4) * 0.65 + vnoise(vMapUv * 11.0) * 0.35);
        roughnessFactor = mix(roughnessFactor, 0.28, uWet * 0.7);
        roughnessFactor = mix(roughnessFactor, 0.08, puddle * uWet);`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        float wear = vnoise(vMapUv * 2.2);
        diffuseColor.rgb *= mix(1.0, 0.72 + wear * 0.2, uWet);
        diffuseColor.rgb *= 0.86 + 0.14 * vnoise(vMapUv * 18.0);`);
  };
  m.customProgramCacheKey = () => 'wet-road';
  return m;
}

export function wetWalkMaterial(maps) {
  const m = new THREE.MeshStandardMaterial({
    map: maps.map, normalMap: maps.normalMap, roughnessMap: maps.roughnessMap,
    color: 0xb0aaa2, roughness: 0.7, metalness: 0.02, envMapIntensity: 0.7,
  });
  m.normalScale.set(0.7, 0.7);
  return m;
}

export function currentRoadMaterial() {
  return new THREE.MeshStandardMaterial({ color: 0x2a2420, roughness: 0.28, metalness: 0.15 });
}
export function currentWalkMaterial() {
  return new THREE.MeshStandardMaterial({ color: 0x8a7a62, roughness: 0.85 });
}
export function currentFacadeMaterial(color) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.92, metalness: 0 });
}
export function currentWindowMaterial(lit) {
  return new THREE.MeshBasicMaterial({ color: lit ? 0xffc078 : 0x1a1410, toneMapped: false });
}
export function currentPropMaterial() {
  return new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.1 });
}
export function lampHaloMaterial() {
  return new THREE.MeshBasicMaterial({
    color: 0xffb060, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending,
    depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
  });
}
export function volumeConeMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uColor: { value: new THREE.Color(1.0, 0.62, 0.28) }, uPower: { value: 0.14 } },
    vertexShader: `varying vec3 vN; varying vec3 vV; varying vec2 vUv;
      void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position,1.0);
        vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 uColor; uniform float uPower; varying vec3 vN; varying vec3 vV; varying vec2 vUv;
      void main(){
        float fres = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 1.4);
        float along = smoothstep(0.0, 0.18, vUv.y) * (1.0 - vUv.y);
        float a = fres * along * uPower;
        gl_FragColor = vec4(uColor * a, a);
      }`,
  });
}
export function rainSplashMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uAmt: { value: 1 } },
    vertexShader: `attribute float aSeed; varying float vA; uniform float uTime;
      void main(){
        vec3 p = position;
        float t = fract(uTime * 1.7 + aSeed);
        p.y += t * 0.08;
        vA = (1.0 - t) * step(0.15, t);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = clamp(mix(1.2, 3.4, t) * (28.0 / max(0.8, -mv.z)), 1.0, 6.0);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform float uAmt; varying float vA;
      void main(){ vec2 c = gl_PointCoord - 0.5; float d = length(c);
        float a = smoothstep(0.5, 0.1, d) * vA * 0.35 * uAmt;
        gl_FragColor = vec4(0.75, 0.8, 0.9, a); }`,
  });
}
export function skyMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uTop: { value: new THREE.Color('#070b16') }, uHor: { value: new THREE.Color('#1a1420') }, uGlow: { value: new THREE.Color('#4a2a16') } },
    vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position.z = gl_Position.w; }`,
    fragmentShader: `uniform vec3 uTop, uHor, uGlow; varying vec3 vD;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
        return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
      void main(){
        vec3 d = normalize(vD); float y = clamp(d.y, 0.0, 1.0);
        vec3 c = mix(uHor, uTop, pow(y, 0.55));
        c += uGlow * pow(1.0 - y, 5.0) * 0.55;
        if (d.y > 0.02) {
          vec2 cp = d.xz / (d.y + 0.12) * 1.4;
          float cl = smoothstep(0.42, 0.72, n(cp)*0.6 + n(cp*2.1)*0.4);
          c = mix(c, vec3(0.05, 0.055, 0.07), cl * 0.75);
        }
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
}
export function markMaterial() {
  return new THREE.MeshStandardMaterial({ color: 0xd8d0b8, roughness: 0.55, metalness: 0.0, polygonOffset: true, polygonOffsetFactor: -2 });
}
export function sssPatch(mat) {
  if (!mat || mat.userData.sss) return mat;
  mat.userData.sss = true;
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    prev?.(sh, r);
    sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      {
        vec3 viewDir = normalize(vViewPosition);
        float wrap = pow(clamp(0.55 + 0.45 * dot(normal, viewDir), 0.0, 1.0), 1.2);
        reflectedLight.directDiffuse += diffuseColor.rgb * vec3(0.55, 0.22, 0.16) * (1.0 - wrap) * 0.18;
      }`);
  };
  mat.needsUpdate = true;
  return mat;
}
export function upgradeCarPaint(mat) {
  if (!mat || !mat.isMeshStandardMaterial) return mat;
  const p = new THREE.MeshPhysicalMaterial();
  THREE.MeshStandardMaterial.prototype.copy.call(p, mat);
  p.clearcoat = 0.7;
  p.clearcoatRoughness = 0.18;
  p.envMapIntensity = 1.2;
  p.roughness = Math.min(mat.roughness ?? 0.4, 0.32);
  return p;
}
