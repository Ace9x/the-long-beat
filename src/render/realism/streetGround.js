// Ground, decal, steam, and contact-shadow materials for the realism street.
// Kept under src/render so the material-factory guard still holds.
import * as THREE from 'three';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';

let ktx2 = null;
const fileLoader = new THREE.TextureLoader();

export function initStreetTextures(renderer) {
  if (ktx2 || !renderer) return;
  ktx2 = new KTX2Loader().setTranscoderPath('basis/').detectSupport(renderer);
}

async function tex(url, srgb, rx = 1, ry = 1) {
  let t;
  if (ktx2 && url.endsWith('.ktx2')) t = await ktx2.loadAsync(url);
  else t = await fileLoader.loadAsync(url.replace(/\.ktx2$/, '.webp'));
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.anisotropy = 8;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  return t;
}

export async function asphaltMaterial() {
  const map = await tex('realism/tex/asphalt_d.ktx2', true, 4, 18);
  const normalMap = await tex('realism/tex/asphalt_n.ktx2', false, 4, 18);
  const roughnessMap = await tex('realism/tex/asphalt_r.ktx2', false, 4, 18);
  const puddle = await tex('realism/tex/puddle_mask.ktx2', false, 2, 8);
  const mat = new THREE.MeshStandardMaterial({
    map, normalMap, roughnessMap,
    color: 0x6a6660,
    roughness: 0.62,
    metalness: 0.04,
  });
  mat.normalScale.set(0.9, 0.9);
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uPuddle = { value: puddle };
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D uPuddle;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        float puddle = texture2D(uPuddle, vMapUv * 0.5).r;
        roughnessFactor = mix(roughnessFactor, 0.12, smoothstep(0.35, 0.8, puddle));`);
  };
  mat.customProgramCacheKey = () => 'street-asphalt-puddle';
  return mat;
}

export async function sidewalkMaterial() {
  return new THREE.MeshStandardMaterial({
    map: await tex('realism/tex/concrete_d.ktx2', true, 1.4, 1.4),
    normalMap: await tex('realism/tex/concrete_n.ktx2', false, 1.4, 1.4),
    roughnessMap: await tex('realism/tex/concrete_r.ktx2', false, 1.4, 1.4),
    color: 0xb7b1a6,
    roughness: 0.88,
    metalness: 0.02,
  });
}

export async function curbMaterial() {
  return new THREE.MeshStandardMaterial({
    map: await tex('realism/tex/curb_d.ktx2', true, 1, 8),
    normalMap: await tex('realism/tex/curb_n.ktx2', false, 1, 8),
    roughnessMap: await tex('realism/tex/curb_r.ktx2', false, 1, 8),
    color: 0x9a958c,
    roughness: 0.8,
    metalness: 0.02,
  });
}

export function lanePaintMaterial() {
  const map = fileLoader.load('realism/tex/lane_wear.webp');
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({
    map, transparent: true, roughness: 0.72, metalness: 0.0,
    depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
  });
}

export function graffitiMaterial() {
  const map = fileLoader.load('realism/tex/graffiti.webp');
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({
    map, transparent: true, roughness: 0.85, metalness: 0.0,
    depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1,
  });
}

export function grimeMaterial() {
  const map = fileLoader.load('realism/tex/grime.webp');
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({
    map, transparent: true, roughness: 0.95, metalness: 0.0,
    depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1,
  });
}

export function wornPaintMaterial() {
  const map = fileLoader.load('realism/tex/worn_paint.webp');
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({
    map, transparent: true, roughness: 0.7, metalness: 0.05,
    depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
  });
}

export function contactShadowMaterial() {
  return new THREE.MeshBasicMaterial({
    color: 0x000000, transparent: true, opacity: 0.42,
    depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1,
  });
}

export function steamMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uTime: { value: 0 } },
    vertexShader: `attribute float aSeed; varying float vA; uniform float uTime;
      void main(){
        float t = fract(uTime * 0.18 + aSeed);
        vec3 p = position;
        p.y += t * 3.4;
        p.x += sin(uTime * 0.7 + aSeed * 12.0) * t * 0.35;
        p.z += cos(uTime * 0.5 + aSeed * 9.0) * t * 0.25;
        vA = (1.0 - t) * smoothstep(0.0, 0.12, t);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = mix(8.0, 28.0, t) * (18.0 / max(1.0, -mv.z));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `varying float vA;
      void main(){
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.08, d) * vA * 0.28;
        gl_FragColor = vec4(0.78, 0.8, 0.82, a);
      }`,
  });
}
