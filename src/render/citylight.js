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
  // seasons (world/environment.js): snow cover on up-facing surfaces, foliage tint for trees and grass
  uSnow: { value: 0 }, uLeaf: { value: new THREE.Color(0.3, 0.5, 0.2) }, uLeafAmt: { value: 0 }, uGrass: { value: new THREE.Color(0.4, 0.6, 0.3) }, uGrassAmt: { value: 0 },
};
const SEASON_FN = /* glsl */`
uniform float uSnow; uniform vec3 uLeaf; uniform float uLeafAmt; uniform vec3 uGrass; uniform float uGrassAmt;
`;

// Real-map mode: lamp heads live in a coarse grid texture (one lamp per cell, xy = offset in cell), set by
// src/world/osmworld.js before the first material compiles; the shader looks at the 3x3 cells around the point.
export const LAMPGRID = { tex: null, rect: new THREE.Vector4(), size: new THREE.Vector2() };
export function setLampGrid(tex, x0, z0, cell, nx, nz) { LAMPGRID.tex = tex; LAMPGRID.rect.set(x0, z0, cell, 0); LAMPGRID.size.set(nx, nz); }
const MAP_FN = /* glsl */`
uniform sampler2D uLampGrid; uniform vec4 uLampRect; uniform vec2 uLampSize;
vec3 streetLight(vec3 p, vec3 n){
  slSpec = 0.0;
  if (uNight < 0.01) return vec3(0.0);
  float s = 0.0;
  vec2 c = floor((p.xz - uLampRect.xy) / uLampRect.z);
  for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) {
    vec2 q = c + vec2(float(i), float(j));
    if (q.x < 0.0 || q.y < 0.0 || q.x >= uLampSize.x || q.y >= uLampSize.y) continue;
    vec4 t = texture2D(uLampGrid, (q + 0.5) / uLampSize);
    if (t.a < 0.5) continue;
    vec2 h = uLampRect.xy + (q + t.xy) * uLampRect.z;
    s += lampTerm(p, n, vec3(h.x, 7.4, h.y));
  }
  return uLampColor * s * uNight * uLampPower * 0.48;
}
`;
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
  float att = 1.0 / (1.0 + dd / 16.0); // tight pools: bright under the lamp, dark between
  att *= clamp(1.0 - dd / 240.0, 0.0, 1.0);
  // board_13: sodium pools on the road and lower walls; upper walls stay dark
  float height = clamp((p.y - 0.2) / 5.4, 0.0, 1.0);
  float wall = 1.0 - smoothstep(0.28, 0.82, abs(n.y));
  att *= mix(1.0, 1.0 - height * 0.92, wall);
  float ndl = max(dot(n, normalize(d)), 0.0) * 0.92 + 0.04;
  return att * ndl;
}
//GRID_START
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
  return uLampColor * s * uNight * uLampPower * 0.48;
}
//GRID_END
`;
const lightFn = () => LAMPGRID.tex ? LIGHT_FN.slice(0, LIGHT_FN.indexOf('//GRID_START')) + MAP_FN : LIGHT_FN;

export function patchCityLight(mat, extra = {}) {
  const prev = mat.onBeforeCompile, prevKey = mat.customProgramCacheKey && mat.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey ? mat.customProgramCacheKey.bind(mat) : null;
  mat.onBeforeCompile = (shader, r) => {
    if (prev) prev(shader, r);
    shader.uniforms.uNight = G.uNight;
    shader.uniforms.uLampColor = G.uLampColor;
    shader.uniforms.uLampPower = G.uLampPower;
    for (const k of ['uSnow', 'uLeaf', 'uLeafAmt', 'uGrass', 'uGrassAmt']) shader.uniforms[k] = G[k];
    const fol = extra.foliage === 'trees' ? 1 : extra.foliage === 'grass' ? 2 : 0, noSnow = !!mat.userData.noSnow;
    const rim = extra.rim || mat.userData.rim ? 1 : 0;
    const graze = extra.graze || mat.userData.graze ? 1 : 0;
    shader.fragmentShader = `#define CL_FOL ${fol}\n#define CL_SNOW ${noSnow ? 0 : 1}\n#define CL_RIM ${rim}\n#define CL_GRAZE ${graze}\n` + shader.fragmentShader;
    if (LAMPGRID.tex) { shader.uniforms.uLampGrid = { value: LAMPGRID.tex }; shader.uniforms.uLampRect = { value: LAMPGRID.rect }; shader.uniforms.uLampSize = { value: LAMPGRID.size }; }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSLWorld;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 slw = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          slw = instanceMatrix * slw;
        #endif
        vSLWorld = (modelMatrix * slw).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + lightFn() + SEASON_FN)
      .replace('#include <lights_fragment_begin>', `{ vec3 wnS = inverseTransformDirection(normal, viewMatrix);
          #if CL_FOL > 0
            float gd = diffuseColor.g - max(diffuseColor.r, diffuseColor.b) * 0.95;
            float lum = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
            #if CL_FOL == 1
              float isLeaf = step(0.0, gd) * step(1.8, vSLWorld.y);
              diffuseColor.rgb = mix(diffuseColor.rgb, uLeaf * lum * 2.1, isLeaf * uLeafAmt);
            #else
              diffuseColor.rgb = mix(diffuseColor.rgb, uGrass * lum * 2.0, uGrassAmt);
            #endif
          #endif
          #if CL_SNOW == 1
            float sn = uSnow * smoothstep(0.5, 0.88, wnS.y);
            if (vSLWorld.y < 0.08) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.41, 0.4), sn * 0.55); // slushy asphalt
            else { diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.94, 0.98), sn * 0.95); totalEmissiveRadiance += vec3(0.85, 0.88, 0.95) * sn * 0.16 * (1.0 - 0.85 * uNight); } // snow bounces the overcast light
          #endif
          // material.diffuseColor was already taken from diffuseColor (lights_*_fragment), so refresh it
          #ifdef STANDARD
            material.diffuseColor = diffuseColor.rgb * (1.0 - metalnessFactor);
          #else
            material.diffuseColor = diffuseColor.rgb;
          #endif
          #if CL_GRAZE == 1
            float ndvG = abs(dot(normalize(normal), normalize(vViewPosition)));
            float graze = 1.0 - smoothstep(0.10, 0.32, ndvG);
            float lumG = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(lumG), graze);
            float eLum = dot(totalEmissiveRadiance, vec3(0.299, 0.587, 0.114));
            totalEmissiveRadiance = mix(totalEmissiveRadiance, vec3(eLum), graze);
            #ifdef STANDARD
              material.diffuseColor = diffuseColor.rgb * (1.0 - metalnessFactor);
            #else
              material.diffuseColor = diffuseColor.rgb;
            #endif
          #endif
        }
        #include <lights_fragment_begin>`)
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
          reflectedLight.indirectDiffuse += vec3(0.018, 0.024, 0.034) * uNight * clamp(wn.y, 0.0, 1.0);
          #ifdef STANDARD
            reflectedLight.directSpecular += uLampColor * slSpec * uNight * uLampPower * 0.22 * (1.0 - roughnessFactor * 0.7);
          #endif
          #if CL_RIM == 1
            float rim = pow(1.0 - max(dot(wn, slV), 0.0), 2.1);
            reflectedLight.directDiffuse += mix(uLampColor, vec3(0.55, 0.72, 1.0), 0.45) * rim * uNight * uLampPower * 0.55;
          #endif
        }`)
      .replace('#include <opaque_fragment>', `#if CL_GRAZE == 1
        {
          float ndvO = abs(dot(normalize(normal), normalize(vViewPosition)));
          float grazeO = 1.0 - smoothstep(0.10, 0.34, ndvO);
          float outL = dot(outgoingLight, vec3(0.299, 0.587, 0.114));
          outgoingLight = mix(outgoingLight, vec3(outL), grazeO);
        }
        #endif
        #include <opaque_fragment>`);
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
          vec2 f = clamp((fract(vEmissiveMapUv * uGrid) - 0.08) / 0.84, 0.0, 1.0);
          vec3 nrm = normalize(cross(dFdx(vSLWorld), dFdy(vSLWorld)));
          vec3 toCam = normalize(cameraPosition - vSLWorld);
          if (dot(nrm, toCam) < 0.0) nrm = -nrm;
          vec3 tanv = normalize(cross(vec3(0.0, 1.0, 0.0), nrm));
          vec3 bit = normalize(cross(nrm, tanv));
          vec3 rd = normalize(vec3(dot(-toCam, tanv), dot(-toCam, bit), max(0.12, dot(-toCam, nrm))));
          vec3 ro = vec3(f, 0.02);
          vec3 inv = 1.0 / rd;
          vec3 t0 = (vec3(0.0) - ro) * inv;
          vec3 t1 = (vec3(1.0, 1.0, 1.55) - ro) * inv;
          vec3 tmax = max(t0, t1);
          float tHit = min(tmax.x, min(tmax.y, tmax.z));
          vec3 hit = ro + rd * max(tHit, 0.0);
          float back = step(1.42, hit.z);
          float furn = back * step(0.22, hit.x) * step(hit.x, 0.48) * step(hit.y, 0.42);
          float lamp = back * step(0.62, hit.x) * step(hit.x, 0.78) * step(0.55, hit.y);
          float curtain = step(0.68, fract(h * 9.1)) * (0.55 + 0.45 * sin(f.x * 26.0)) * step(f.x, 0.42);
          float falloff = 0.82 + 0.18 * back;
          vec3 interior = wc * falloff;
          interior *= 1.0 - furn * 0.18;
          interior += wc * lamp * 0.25;
          interior *= 1.0 - curtain * 0.08;
          interior = mix(wc * 0.82, interior, 0.4);
          totalEmissiveRadiance = emissiveColor.rgb * lit * interior * uNight * (0.9 + 0.2 * h2) * 1.15;
        #endif`);
    }
  };
  mat.customProgramCacheKey = () => (extra.windows ? 'cl-win' : 'cl') + (LAMPGRID.tex ? 'm' : '') + (extra.foliage || '') + (mat.userData.noSnow ? 'ns' : '') + ((extra.rim || mat.userData.rim) ? 'rim' : '') + ((extra.graze || mat.userData.graze) ? 'gz' : '') + (prev ? 'p' + (prevKey ? prevKey() : prev.toString().length) : '');
  return mat;
}
