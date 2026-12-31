// Rocketbox cast materials. Construction stays in the renderer so entity code never builds a Material.
import * as THREE from 'three';
import { WET } from './photo.js';

const CAST_SLOT = /^(skin|eyes|hair|cloth|pants|shirt|tie|leather|beanie|shoe)(\.\d+)?$/;

function rimPatch(m, rim, wetDark, wetRough) {
  const prev = m.onBeforeCompile;
  m.userData.castRim = rim;
  m.userData.wetDark = wetDark;
  m.userData.wetRough = wetRough;
  m.onBeforeCompile = (shader, renderer) => {
    prev?.(shader, renderer);
    shader.uniforms.uCastRim = { value: rim };
    shader.uniforms.uCastWet = WET;
    shader.uniforms.uWetDark = { value: wetDark };
    shader.uniforms.uWetRough = { value: wetRough };
    shader.fragmentShader = 'uniform float uCastRim;\nuniform float uCastWet;\nuniform float uWetDark;\nuniform float uWetRough;\n' + shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `vec3 castView = normalize(vViewPosition);
       float castFres = pow(1.0 - saturate(dot(normal, castView)), 2.4);
       outgoingLight += castFres * uCastRim * vec3(0.78, 0.84, 0.96);
       outgoingLight *= 1.0 + castFres * 0.22;
       #include <opaque_fragment>`
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      `#include <roughnessmap_fragment>
       roughnessFactor = mix(roughnessFactor, uWetRough, uCastWet * 0.82);`
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `#include <map_fragment>
       diffuseColor.rgb *= mix(1.0, uWetDark, uCastWet);`
    );
    // Wrap lighting plus a short thickness term so ears, nose and fingers stay warm in shade.
    if (m.userData.castSkin) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
         float castWrap = saturate(dot(normal, normalize(vViewPosition)) * 0.35 + 0.65);
         reflectedLight.directDiffuse += diffuseColor.rgb * vec3(0.42, 0.16, 0.10) * (1.0 - castWrap) * 0.28;`
      );
    }
  };
  m.customProgramCacheKey = () => 'cast-' + (m.name || '') + '-' + rim + (m.userData.castSkin ? '-skin' : '');
}

export function contactShadowMaterial() {
  return new THREE.MeshBasicMaterial({
    color: 0x050403, transparent: true, opacity: 0.42, depthWrite: false, toneMapped: false,
  });
}

export function castMaterial(src) {
  const slot = (src.name || '').replace(/\.\d+$/, '');
  if (!CAST_SLOT.test(src.name || '')) return null;
  const m = new THREE.MeshPhysicalMaterial({
    name: src.name, map: src.map || null, normalMap: src.normalMap || null,
    roughnessMap: src.roughnessMap || null,
    roughness: src.roughnessMap ? 1 : 0.7, metalness: 0, envMapIntensity: 0.95,
  });
  if (src.normalScale) m.normalScale.copy(src.normalScale);
  m.userData.noSnow = true;
  m.userData.rim = true;
  if (slot === 'skin') {
    m.roughness = 0.42; m.sheen = 0.28; m.sheenColor = new THREE.Color(0.72, 0.38, 0.28); m.sheenRoughness = 0.48;
    m.userData.castSkin = true;
    if (m.normalMap) m.normalScale.set(1.15, 1.15);
    rimPatch(m, 0.28, 0.86, 0.28);
  } else if (slot === 'hair') {
    m.roughness = 0.5; m.anisotropy = 0.7; m.alphaTest = 0.38; m.transparent = false; m.side = THREE.DoubleSide;
    rimPatch(m, 0.18, 0.8, 0.32);
  } else if (slot === 'eyes') {
    m.roughness = 0.08; m.clearcoat = 1; m.clearcoatRoughness = 0.04; rimPatch(m, 0.1, 0.95, 0.06);
  } else if (slot === 'leather') {
    // Worn hide stays darker than the hoodie, with a wet clearcoat once the street is soaked.
    if (src.roughnessMap) m.roughness = 0.62;
    else m.roughness = 0.34;
    m.sheen = 0.18; m.sheenRoughness = 0.38; m.sheenColor = new THREE.Color(0.42, 0.28, 0.18);
    m.clearcoat = 0.42; m.clearcoatRoughness = 0.28;
    m.envMapIntensity = 1.25;
    rimPatch(m, 0.34, 0.58, 0.16);
  } else if (slot === 'beanie') {
    m.roughness = 0.92; m.sheen = 0.34; m.sheenRoughness = 0.86; m.sheenColor = new THREE.Color(0.16, 0.16, 0.18);
    if (m.normalMap) m.normalScale.set(1.4, 1.4);
    rimPatch(m, 0.16, 0.78, 0.7);
  } else if (slot === 'pants') {
    m.roughness = 0.8; m.sheen = 0.2; m.sheenRoughness = 0.74; m.sheenColor = new THREE.Color(0.28, 0.36, 0.5);
    rimPatch(m, 0.24, 0.7, 0.42);
  } else if (slot === 'shoe') {
    m.roughness = 0.72; m.sheen = 0.08; m.sheenRoughness = 0.7; m.sheenColor = new THREE.Color(0.55, 0.5, 0.44);
    rimPatch(m, 0.18, 0.74, 0.38);
  } else if (slot === 'shirt' || slot === 'cloth') {
    // Hoodie cotton: high roughness, visible sheen, cooler and lighter than the leather.
    m.roughness = 0.86; m.sheen = 0.42; m.sheenRoughness = 0.78; m.sheenColor = new THREE.Color(0.55, 0.55, 0.56);
    rimPatch(m, 0.2, 0.74, 0.55);
  } else {
    m.roughness = 0.78; m.sheen = 0.16; m.sheenRoughness = 0.72; m.sheenColor = new THREE.Color(0.35, 0.32, 0.28);
    rimPatch(m, 0.14, 0.8, 0.5);
  }
  return m;
}
