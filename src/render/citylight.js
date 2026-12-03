// Procedural sodium streetlight lighting injected into standard materials.
// Lamp positions follow the same formula used to place the lamp-post meshes (see city.js),
// so every lit surface (roads, facades, cars, people) gets orange pools at night for ~free.
import * as THREE from 'three';
import { PX, PZ, CITY_MIN_X, CITY_MAX_X, CITY_MIN_Z, CITY_MAX_Z } from '../world/layout.js';

export const G = { // global uniforms shared by all patched materials
  uNight: { value: 0 },
  uTime: { value: 0 },
  uLampColor: { value: new THREE.Color(1.0, 0.52, 0.18) },
  uLampPower: { value: 1.0 },
};

const LIGHT_FN = /* glsl */`
uniform float uNight;
uniform vec3 uLampColor;
uniform float uLampPower;
varying vec3 vSLWorld;
float slSpec; float slShin; vec3 slV;
float lampTerm(vec3 p, vec3 n, vec3 L){
  vec3 d = L - p; float dd = dot(d,d);
  vec3 ld = normalize(d);
  slSpec += pow(max(dot(n, normalize(ld + slV)), 0.0), slShin) * (slShin + 8.0) / 25.0 / (1.0 + dd / 120.0) * step(0.0, dot(n, ld));
  float att = 1.0 / (1.0 + dd / 38.0); // tight pools: bright under the lamp, dark between
  att *= clamp(1.0 - dd / 620.0, 0.0, 1.0);
  float ndl = max(dot(n, normalize(d)), 0.0) * 0.85 + 0.15;
  return att * ndl;
}
vec3 streetLight(vec3 p, vec3 n){
  slSpec = 0.0;
  if (uNight < 0.01) return vec3(0.0);
  if (p.x < ${CITY_MIN_X.toFixed(1)} || p.x > ${CITY_MAX_X.toFixed(1)} || p.z < ${CITY_MIN_Z.toFixed(1)} || p.z > ${CITY_MAX_Z.toFixed(1)}) return vec3(0.0);
  float s = 0.0;
  // avenue lamps: x = i*PX +/- 8, z = m*23 + 11.5
  float i = floor(p.x / ${PX.toFixed(1)} + 0.5) * ${PX.toFixed(1)};
  float m = floor((p.z - 11.5) / 23.0 + 0.5);
  for (int k = -1; k <= 1; k++) {
    float z = (m + float(k)) * 23.0 + 11.5;
    s += lampTerm(p, n, vec3(i - 8.0, 7.4, z));
    s += lampTerm(p, n, vec3(i + 8.0, 7.4, z));
  }
  // street lamps: z = j*PZ +/- 4.5, x in 26m steps (skipping avenue centres)
  float j = floor(p.z / ${PZ.toFixed(1)} + 0.5) * ${PZ.toFixed(1)};
  float q = floor(p.x / 26.0 + 0.5);
  for (int k = -1; k <= 1; k++) {
    float qq = q + float(k);
    if (mod(qq, 4.0) < 0.5) continue;
    float x = qq * 26.0;
    s += lampTerm(p, n, vec3(x, 7.4, j - 4.5));
    s += lampTerm(p, n, vec3(x, 7.4, j + 4.5));
  }
  return uLampColor * s * uNight * uLampPower * 1.9;
}
`;

export function patchCityLight(mat, extra = {}) {
  const prev = mat.onBeforeCompile, prevKey = mat.customProgramCacheKey && mat.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey ? mat.customProgramCacheKey.bind(mat) : null;
  mat.onBeforeCompile = (shader, r) => {
    if (prev) prev(shader, r);
    shader.uniforms.uNight = G.uNight;
    shader.uniforms.uLampColor = G.uLampColor;
    shader.uniforms.uLampPower = G.uLampPower;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSLWorld;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 slw = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          slw = instanceMatrix * slw;
        #endif
        vSLWorld = (modelMatrix * slw).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + LIGHT_FN)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        { vec3 wn = inverseTransformDirection(normal, viewMatrix);
          slV = normalize(cameraPosition - vSLWorld);
          #ifdef STANDARD
            slShin = 2.0 / max(0.002, pow(roughnessFactor, 4.0)); slShin = min(slShin, 900.0);
          #else
            slShin = 4.0;
          #endif
          vec3 sl = streetLight(vSLWorld, wn);
          reflectedLight.directDiffuse += diffuseColor.rgb * sl;
          #ifdef STANDARD
            reflectedLight.directSpecular += uLampColor * slSpec * uNight * uLampPower * 0.9 * (1.0 - roughnessFactor * 0.85);
          #endif
        }`);
    if (extra.windows) {
      shader.uniforms.uGrid = { value: new THREE.Vector2(extra.windows.cols, extra.windows.rows) };
      shader.uniforms.uLitFrac = extra.windows.litFrac;
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec2 uGrid; uniform float uLitFrac;')
        .replace('#include <emissivemap_fragment>', `
        #ifdef USE_EMISSIVEMAP
          vec4 emissiveColor = texture2D( emissiveMap, vEmissiveMapUv );
          vec2 cell = floor(vEmissiveMapUv * uGrid);
          float h = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
          float h2 = fract(h * 17.31 + cell.y * 0.13);
          float lit = step(1.0 - uLitFrac, h);
          emissiveColor.rgb = vec3(emissiveColor.r);
          vec3 wc = mix(vec3(1.0, 0.68, 0.34), vec3(0.62, 0.78, 1.0), step(0.82, h2));
          wc = mix(wc, vec3(1.0, 0.92, 0.75), step(0.6, h2) * (1.0 - step(0.82, h2)));
          totalEmissiveRadiance = emissiveColor.rgb * lit * wc * uNight * (0.3 + 0.8 * h2) * 0.8;
        #endif`);
    }
  };
  mat.customProgramCacheKey = () => (extra.windows ? 'cl-win' : 'cl') + (prev ? 'p' + (prevKey ? prevKey() : prev.toString().length) : '');
  return mat;
}
