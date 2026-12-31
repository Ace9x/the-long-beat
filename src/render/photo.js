// CC0 photo detail (Poly Haven, built by tools/build-textures.mjs): loaded once before the city is built,
// then applied by detailPatch() on top of the procedural materials. Missing files simply skip the patch.
import * as THREE from 'three';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { PX, PZ } from '../world/layout.js';
import { G } from './citylight.js';
export const PHOTO = { ready: false, meta: {}, tex: {}, normals: true };
const _lin = (v) => v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
export async function loadPhotoTextures(renderer, { normals = true, base = document.baseURI } = {}) {
  PHOTO.normals = normals;
  try {
    const r = await fetch(new URL('textures/detail.json', base), { cache: 'no-cache' });
    if (!r.ok) return PHOTO;
    PHOTO.meta = await r.json();
  } catch { return PHOTO; }
  const L = new THREE.TextureLoader(), an = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const ktx = new KTX2Loader().setTranscoderPath(new URL('basis/', base).href).detectSupport(renderer);
  const finish = (t, srgb) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = an; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
  const loadWebp = (f, srgb) => L.loadAsync(new URL('textures/' + f, base).href).then(t => finish(t, srgb)).catch(() => null);
  const loadKtx = (f, srgb) => ktx.loadAsync(new URL('textures/' + f, base).href).then(t => finish(t, srgb)).catch(() => null);
  const load = async (stem, srgb) => (await loadKtx(stem + '.ktx2', srgb)) || loadWebp(stem + '.webp', srgb);
  const jobs = [];
  for (const k of Object.keys(PHOTO.meta)) {
    jobs.push(load(k, true).then(t => { PHOTO.tex[k] = t; }));
    if (normals) jobs.push(load(k + '_n', false).then(t => { PHOTO.tex[k + '_n'] = t; }));
    if (normals) jobs.push(load(k + '_r', false).then(t => { if (t) PHOTO.tex[k + '_r'] = t; }));
  }
  await Promise.all(jobs);
  PHOTO.ready = !!PHOTO.tex.brick_red;
  return PHOTO;
}
export const WET = { value: 0 }; // 0 dry .. 1 soaked (rain), shared by all wet surfaces
// Reflection env (Medium/High): a PMREM of the current sky, applied only to registered materials (wet ground,
// car paint, glass) so the rest of the city keeps its tuned ambient. k = envMapIntensity scale per material.
export const ENV = { tex: null, mats: new Set(), k: 1 };
export function useEnv(m, k = 1) { m.userData.envK = k; if (!m.userData.envReg) { m.userData.envReg = true; ENV.mats.add(new WeakRef(m)); } if (ENV.tex) { m.envMap = ENV.tex; m.envMapIntensity = k * ENV.k; m.needsUpdate = true; } return m; }

// o: { key, mode: 'facade'|'world', rep: [u,v] (facade: tiles per UV unit), strength, normalScale, wet }
export function detailPatch(m, o) {
  const meta = PHOTO.meta[o.key], tex = PHOTO.tex[o.key];
  if (!meta || !tex) return m;
  const nrm = PHOTO.normals ? PHOTO.tex[o.key + '_n'] : null, rough = PHOTO.normals ? PHOTO.tex[o.key + '_r'] : null;
  const mean = new THREE.Vector3(...meta.mean.map(_lin));
  const world = o.mode === 'world';
  const rep = world ? new THREE.Vector2(1 / meta.metres, 1 / meta.metres) : new THREE.Vector2(o.rep[0] / meta.metres, o.rep[1] / meta.metres);
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    prev?.(sh, r);
    Object.assign(sh.uniforms, { tDet: { value: tex }, tDetN: { value: nrm }, tDetR: { value: rough }, uDetRep: { value: rep }, uDetMean: { value: mean },
      uDetK: { value: o.strength ?? 1 }, uDetNS: { value: o.normalScale ?? 1 }, uWet: WET, uDetTime: G.uTime });
    if (world) sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vDetW;')
      .replace('#include <project_vertex>', '#include <project_vertex>\n{ vec4 dw = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\n dw = instanceMatrix * dw;\n#endif\n vDetW = (modelMatrix * dw).xyz; }');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      uniform sampler2D tDet; uniform vec2 uDetRep; uniform vec3 uDetMean; uniform float uDetK, uDetNS, uWet, uDetTime;
      ${nrm ? 'uniform sampler2D tDetN;' : ''} ${rough ? 'uniform sampler2D tDetR;' : ''} ${world ? 'varying vec3 vDetW;' : ''}
      mat3 detTBN(vec3 eye, vec3 N, vec2 uv){ vec3 q0 = dFdx(eye), q1 = dFdy(eye); vec2 s0 = dFdx(uv), s1 = dFdy(uv);
        vec3 q1p = cross(q1, N), q0p = cross(N, q0); vec3 T = q1p * s0.x + q0p * s1.x, B = q1p * s0.y + q0p * s1.y;
        float d = max(dot(T, T), dot(B, B)); float sc = d == 0.0 ? 0.0 : inversesqrt(d); return mat3(T * sc, B * sc, N); }
      float detHash(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
      float detNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(detHash(i), detHash(i + vec2(1, 0)), f.x), mix(detHash(i + vec2(0, 1)), detHash(i + vec2(1, 1)), f.x), f.y); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec2 dUv = ${world ? 'vDetW.xz * uDetRep' : 'vMapUv * uDetRep'};
        float wallM = 1.0;
        ${!world ? `#ifdef USE_EMISSIVEMAP
          vec4 wmS = texture2D(emissiveMap, vEmissiveMapUv); wallM = wmS.g * (1.0 - wmS.r);
        #endif` : ''}
        vec3 detC = texture2D(tDet, dUv).rgb;
        ${world ? 'diffuseColor.rgb *= mix(vec3(1.0), detC, uDetK);' : 'diffuseColor.rgb *= mix(vec3(1.0), detC / uDetMean, wallM * uDetK);'}
        ${!world ? `{ float soot = smoothstep(0.15, 0.95, vMapUv.y) * 0.16;
          float drip = detNoise(vec2(vMapUv.x * 18.0, 0.7)) * smoothstep(0.55, 0.05, fract(vMapUv.y * 4.0));
          float street = (1.0 - smoothstep(0.0, 0.22, vMapUv.y)) * 0.22;
          diffuseColor.rgb *= 1.0 - soot - drip * 0.28 - street; }` : ''}
        float puddle = 0.0;
        ${o.wet ? (o.road ? `float dxA = abs(fract(vDetW.x / ${PX.toFixed(1)} + 0.5) - 0.5) * ${PX.toFixed(1)};
          float dzS = abs(fract(vDetW.z / ${PZ.toFixed(1)} + 0.5) - 0.5) * ${PZ.toFixed(1)};
          float gutter = max(smoothstep(7.3, 9.4, dxA) * (1.0 - smoothstep(9.7, 10.3, dxA)), smoothstep(3.7, 5.3, dzS) * (1.0 - smoothstep(5.7, 6.2, dzS)));
          float nP = detNoise(vDetW.xz * 0.085) * 0.64 + detNoise(vDetW.xz * 0.34) * 0.36;
          puddle = smoothstep(0.58, 0.74, nP + gutter * 0.20) * uWet;
          float damp = uWet * (1.0 - puddle);
          diffuseColor.rgb *= 1.0 - 0.06 * damp - 0.38 * puddle - gutter * uWet * 0.10;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.30, 0.50, 0.20))), 0.35);`
          : `puddle = smoothstep(0.78, 0.90, detNoise(vDetW.xz * 0.16)) * uWet * 0.35;
          diffuseColor.rgb *= 1.0 - 0.10 * uWet - 0.08 * puddle;`) : ''}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        ${rough ? 'roughnessFactor *= mix(0.75, 1.15, texture2D(tDetR, dUv).g);' : ''}
        ${o.wet ? (o.road
          ? 'roughnessFactor = mix(roughnessFactor, 0.46, uWet * (1.0 - puddle)); roughnessFactor = mix(roughnessFactor, 0.08, puddle);'
          : 'roughnessFactor = mix(roughnessFactor, 0.58, uWet * 0.7); roughnessFactor = mix(roughnessFactor, 0.22, puddle);') : ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        ${nrm ? `{ vec3 dn = texture2D(tDetN, dUv).xyz * 2.0 - 1.0; dn.xy *= uDetNS * wallM * (1.0 - puddle);
          normal = normalize(detTBN(-vViewPosition, normal, dUv) * dn); }` : ''}
        ${o.wet && o.road ? `{ vec2 rp = vDetW.xz * 2.6;
          vec3 ripple = normalize(vec3(sin(rp.x * 3.1 + uDetTime * 1.4) * 0.07, 1.0, cos(rp.y * 2.7 - uDetTime * 1.1) * 0.07));
          vec3 rippleV = normalize((viewMatrix * vec4(ripple, 0.0)).xyz);
          normal = normalize(mix(normal, rippleV, puddle * 0.85)); }` : ''}`);
  };
  const pk = m.customProgramCacheKey && m.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey ? m.customProgramCacheKey.bind(m) : null;
  m.customProgramCacheKey = () => 'det-' + o.mode + (nrm ? 'n' : '') + (rough ? 'r' : '') + (o.wet ? 'w' : '') + (pk ? pk() : '');
  return m;
}
