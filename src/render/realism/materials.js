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
    color: 0x030508,
    roughness: 0.62,
    metalness: 0,
    clearcoat: 0.08 * wet,
    clearcoatRoughness: 0.55,
    envMapIntensity: 0.12,
  });
  m.normalScale.set(0.85, 0.85);
  m.userData.wet = wet;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uWet = { value: wet };
    sh.uniforms.uTime = { value: 0 };
    m.userData.shader = sh;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRoadWorld;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvRoadWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uWet; uniform float uTime; varying vec3 vRoadWorld;
        float hash21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
          return mix(mix(hash21(i), hash21(i+vec2(1,0)), f.x), mix(hash21(i+vec2(0,1)), hash21(i+vec2(1,1)), f.x), f.y); }
        float puddleMask(vec2 p){
          float n = vnoise(p * 0.18) * 0.62 + vnoise(p * 0.55) * 0.38;
          return smoothstep(0.62, 0.78, n);
        }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        float puddle = puddleMask(vRoadWorld.xz);
        roughnessFactor = mix(0.62, roughnessFactor, 0.4);
        roughnessFactor = mix(roughnessFactor, 0.06, puddle * uWet);`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        float wetMask = puddleMask(vRoadWorld.xz);
        diffuseColor.rgb *= mix(1.0, 0.72, uWet * 0.8);
        diffuseColor.rgb *= mix(1.0, 0.62, wetMask * uWet);
        diffuseColor.rgb *= 0.92 + 0.08 * vnoise(vRoadWorld.xz * 1.6);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        float puddleN = puddleMask(vRoadWorld.xz);
        normal = normalize(mix(normal, normalize(vNormal), puddleN * 0.9));`);
  };
  m.customProgramCacheKey = () => 'wet-road';
  return m;
}

export function wetWalkMaterial(maps) {
  const m = new THREE.MeshStandardMaterial({
    map: maps.map, normalMap: maps.normalMap, roughnessMap: maps.roughnessMap,
    color: 0x262c32, roughness: 0.86, metalness: 0.02, envMapIntensity: 0.14,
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
    uniforms: { uColor: { value: new THREE.Color(1.0, 0.62, 0.28) }, uPower: { value: 0.055 } },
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
    uniforms: { uTop: { value: new THREE.Color('#070b14') }, uHor: { value: new THREE.Color('#1a2836') }, uGlow: { value: new THREE.Color('#243444') } },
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
export function interiorWindowMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {},
    vertexShader: `
      attribute float aLit;
      attribute float aKind;
      attribute float aCurtain;
      attribute float aGain;
      varying vec2 vUv;
      varying float vLit;
      varying float vKind;
      varying float vCurtain;
      varying float vGain;
      varying vec3 vWorld;
      varying vec3 vN;
      void main(){
        vUv = uv;
        vLit = aLit;
        vKind = aKind;
        vCurtain = aCurtain;
        vGain = aGain;
        vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: `
      varying vec2 vUv;
      varying float vLit;
      varying float vKind;
      varying float vCurtain;
      varying float vGain;
      varying vec3 vWorld;
      varying vec3 vN;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main(){
        vec3 n = normalize(vN);
        vec3 view = normalize(vWorld - cameraPosition);
        vec3 up = vec3(0.0, 1.0, 0.0);
        vec3 tangent = normalize(cross(up, n));
        vec3 bitangent = normalize(cross(n, tangent));
        vec3 rd = normalize(vec3(dot(view, tangent), dot(view, bitangent), max(0.08, -dot(view, n))));
        vec3 ro = vec3(vUv, 0.001);
        vec3 inv = 1.0 / rd;
        vec3 t0 = (vec3(0.0) - ro) * inv;
        vec3 t1 = (vec3(1.0, 1.0, 1.35) - ro) * inv;
        vec3 tmax = max(t0, t1);
        float tHit = min(tmax.x, min(tmax.y, tmax.z));
        vec3 hit = ro + rd * tHit;
        vec3 room = vec3(0.045, 0.05, 0.06);
        if (hit.z > 1.28) room = vec3(0.07, 0.075, 0.08);
        else if (hit.y < 0.04) room = vec3(0.05, 0.045, 0.04);
        else if (hit.y > 0.96) room = vec3(0.06, 0.06, 0.065);
        float pane = hash(floor(vWorld.xz * 0.35) + floor(vWorld.y));
        if (vLit > 0.5) {
          vec3 tungsten = mix(vec3(0.95, 0.58, 0.24), vec3(1.15, 0.78, 0.38), pane);
          vec3 tv = mix(vec3(0.32, 0.52, 0.95), vec3(0.48, 0.7, 1.1), pane);
          room = vKind > 0.5 ? tv : tungsten;
          room *= (1.7 + 0.3 * hit.z) * vGain;
        }
        if (vCurtain > 0.5) {
          float fold = 0.55 + 0.45 * sin(vUv.x * 28.0);
          float drop = smoothstep(0.08, 0.22, vUv.y) * (1.0 - smoothstep(0.72, 0.98, vUv.x) * 0.15);
          vec3 cloth = vLit > 0.5 ? room * vec3(0.72, 0.62, 0.5) : vec3(0.08, 0.07, 0.07);
          room = mix(room, cloth * fold, 0.72 * drop);
        }
        float frame = step(vUv.x, 0.06) + step(0.94, vUv.x) + step(vUv.y, 0.05) + step(0.95, vUv.y);
        room = mix(room, vec3(0.08, 0.07, 0.06), clamp(frame, 0.0, 1.0));
        gl_FragColor = vec4(room, 1.0);
      }`,
  });
}

export function awningMaterial(color) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.82, metalness: 0.02 });
}
export function gateMaterial() {
  return new THREE.MeshStandardMaterial({ color: 0x3a4046, roughness: 0.48, metalness: 0.55 });
}
export function shopSignMaterial(label, bg, fg) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = bg;
  g.fillRect(0, 0, 512, 128);
  g.fillStyle = fg;
  g.font = 'bold 64px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(label, 256, 68);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({
    map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 2.2,
    roughness: 0.45, metalness: 0.05, side: THREE.DoubleSide,
  });
}
export function shopInteriorMaterial(warm) {
  return new THREE.MeshStandardMaterial({
    color: 0x3a2418,
    emissive: 0xff9a48,
    emissiveIntensity: 0.72,
    roughness: 0.7,
  });
}

export function headlightMaterial() {
  return new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.5, 1.25), toneMapped: false });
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
  p.envMapIntensity = 0.55;
  p.roughness = Math.min(mat.roughness ?? 0.4, 0.32);
  return p;
}
