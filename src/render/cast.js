// Rocketbox cast materials. Construction stays in the renderer so entity code never builds a Material.
import * as THREE from 'three';

const CAST_SLOT = /^(skin|eyes|hair|cloth|pants|shirt|tie|leather|beanie)(\.\d+)?$/;

function rimPatch(m, rim) {
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (shader, renderer) => {
    prev?.(shader, renderer);
    shader.uniforms.uCastRim = { value: rim };
    shader.fragmentShader = 'uniform float uCastRim;\n' + shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `vec3 castView = normalize(vViewPosition);
       float castRim = pow(1.0 - saturate(dot(normal, castView)), 2.6);
       outgoingLight += castRim * uCastRim * vec3(0.70, 0.80, 1.0);
       float castFres = pow(1.0 - saturate(dot(normal, castView)), 1.4);
       outgoingLight += castFres * uCastRim * 0.7 * vec3(0.82, 0.88, 1.0);
       outgoingLight *= 0.82;
       #include <opaque_fragment>`
    );
    // Cheap subsurface: wrap the diffuse so ears and the nose stay warm in shade.
    if (m.userData.castSkin) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
         reflectedLight.directDiffuse += vec3(0.18, 0.05, 0.03) * (1.0 - saturate(dot(normal, normalize(vViewPosition)))) * 0.15;`
      );
    }
  };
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
  if (slot === 'skin') {
    m.roughness = 0.46; m.sheen = 0.35; m.sheenColor = new THREE.Color(0.62, 0.28, 0.2); m.sheenRoughness = 0.55;
    m.userData.castSkin = true; rimPatch(m, 0.28);
  } else if (slot === 'hair') {
    m.roughness = 0.5; m.anisotropy = 0.7; m.alphaTest = 0.38; m.transparent = false; m.side = THREE.DoubleSide;
    rimPatch(m, 0.28);
  } else if (slot === 'eyes') {
    m.roughness = 0.08; m.clearcoat = 1; m.clearcoatRoughness = 0.04; rimPatch(m, 0.08);
  } else if (slot === 'leather') {
    // Night street lights crush dark hide. Keep a worn sheen and a cool rim so the jacket stays readable.
    if (!src.roughnessMap) m.roughness = 0.42;
    m.sheen = 0.34; m.sheenRoughness = 0.46; m.sheenColor = new THREE.Color(0.38, 0.26, 0.18);
    m.clearcoat = 0.16; m.clearcoatRoughness = 0.52;
    m.envMapIntensity = 1.05;
    rimPatch(m, 0.32);
  } else if (slot === 'beanie') {
    m.roughness = 0.88; m.sheen = 0.22; m.sheenRoughness = 0.8; m.sheenColor = new THREE.Color(0.18, 0.18, 0.2);
    rimPatch(m, 0.08);
  } else if (slot === 'pants') {
    m.roughness = 0.78; m.sheen = 0.12; m.sheenRoughness = 0.8; m.sheenColor = new THREE.Color(0.22, 0.26, 0.32);
    rimPatch(m, 0.36);
  } else {
    m.roughness = slot === 'cloth' ? 0.68 : 0.76; m.sheen = 0.16; m.sheenRoughness = 0.72; m.sheenColor = new THREE.Color(0.35, 0.32, 0.28);
    rimPatch(m, 0.28);
  }
  return m;
}
