// Interior-mapped apartment windows. three-fenestra style: a ray through the glass
// looks into a room from a 4x4 atlas, with Fresnel sky on the pane.
import * as THREE from 'three';
import { G } from './citylight.js';

let ATLAS = null;
function roomAtlas() {
  if (ATLAS) return ATLAS;
  const c = document.createElement('canvas');
  c.width = 512; c.height = 512;
  const g = c.getContext('2d');
  for (let i = 0; i < 16; i++) {
    const x = (i % 4) * 128, y = Math.floor(i / 4) * 128;
    const warm = i % 3 !== 2;
    g.fillStyle = warm ? `rgb(${70 + i * 4},${42 + i * 2},${28})` : `rgb(${28},${36},${58})`;
    g.fillRect(x, y, 128, 128);
    g.fillStyle = warm ? 'rgba(255,196,120,0.85)' : 'rgba(120,170,255,0.8)';
    g.beginPath(); g.arc(x + 40 + (i % 5) * 10, y + 36, 16, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(20,14,10,0.55)';
    g.fillRect(x + 78, y + 28, 28, 22);
    g.fillStyle = 'rgba(10,8,8,0.7)';
    g.fillRect(x + 18, y + 70, 22, 48);
    g.fillStyle = i % 2 ? 'rgba(180,140,110,0.45)' : 'rgba(90,70,60,0.35)';
    g.fillRect(x + 8, y + 8, 18, 112);
    g.fillRect(x + 102, y + 8, 18, 112);
  }
  ATLAS = new THREE.CanvasTexture(c);
  ATLAS.colorSpace = THREE.SRGBColorSpace;
  ATLAS.needsUpdate = true;
  return ATLAS;
}

export function patchWindowGlass(mat) {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    prev?.(shader, renderer);
    shader.uniforms.uNight = G.uNight;
    shader.uniforms.uTime = G.uTime;
    shader.uniforms.tRooms = { value: roomAtlas() };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 aWin;
        varying vec4 vWin;
        varying vec3 vWinW;
        varying vec3 vWinN;
        varying vec2 vWinUv;`)
      .replace('#include <uv_vertex>', `#include <uv_vertex>
        vWin = aWin; vWinUv = uv;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 ww = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          ww = instanceMatrix * ww;
        #endif
        vWinW = (modelMatrix * ww).xyz;
        vec3 nn = objectNormal;
        #ifdef USE_INSTANCING
          nn = mat3(instanceMatrix) * nn;
        #endif
        vWinN = normalize(mat3(modelMatrix) * nn);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uTime;
        uniform sampler2D tRooms;
        varying vec4 vWin; varying vec3 vWinW; varying vec3 vWinN; varying vec2 vWinUv;
        float wHash(float n){ return fract(sin(n) * 43758.5453); }
        vec3 roomBehind(vec2 uv, vec3 nW, vec4 win){
          float seed = win.x, mode = win.y, blinds = win.z, room = win.w;
          vec3 n = normalize(nW);
          vec3 t = normalize(cross(vec3(0.0, 1.0, 0.0), n));
          if (dot(t, t) < 0.01) t = vec3(1.0, 0.0, 0.0);
          vec3 b = normalize(cross(n, t));
          vec3 toCam = normalize(cameraPosition - vWinW);
          vec3 into = normalize(vec3(dot(-toCam, t), dot(-toCam, b), max(0.14, dot(-toCam, n))));
          vec2 spot = uv - 0.5;
          vec2 thru = into.xy / max(0.12, into.z);
          float warmMix = wHash(seed * 1.7);
          vec3 warm = mix(vec3(1.0, 0.46, 0.14), vec3(1.0, 0.68, 0.28), warmMix);
          float flick = 0.82 + 0.12 * sin(uTime * 0.83 + seed) + 0.08 * sin(uTime * 7.1 + seed * 2.0) * sin(uTime * 2.3);
          vec3 tv = vec3(0.40, 0.60, 1.0) * flick;
          float isTv = step(1.5, mode) * (1.0 - step(2.5, mode));
          float isDark = 1.0 - step(0.5, mode);
          float isCurtain = step(2.5, mode);
          vec3 light = mix(warm, tv, isTv);
          vec2 back = spot + thru * 1.55;
          float cell = floor(room * 15.99);
          vec2 atlasUv = (vec2(mod(cell, 4.0), floor(cell / 4.0)) + clamp(back + 0.5, 0.02, 0.98)) / 4.0;
          vec3 atlas = texture2D(tRooms, atlasUv).rgb;
          vec2 lampAt = vec2((wHash(seed * 7.3) - 0.5) * 0.55, mix(0.08, 0.22, wHash(seed * 3.1)));
          if (isTv > 0.5) lampAt = vec2((wHash(seed * 5.9) - 0.5) * 0.4, -0.04);
          float near = exp(-length(back - lampAt) * mix(0.95, 1.45, isTv));
          vec3 wall = mix(atlas * light * 1.35, light * (near * mix(1.05, 0.62, isTv) + 0.10), 0.45);
          vec2 cloth = spot + thru * 0.08;
          float folds = 0.72 + 0.16 * sin(cloth.x * 74.0 + cloth.y * 3.0) + 0.12 * sin(cloth.x * 31.0);
          vec3 dyed = mix(vec3(0.95, 0.86, 0.74), vec3(0.72, 0.48, 0.40), step(0.6, wHash(seed * 6.1)));
          float left = -0.5 + mix(0.06, 0.28, wHash(seed * 5.7)) - cloth.x;
          float right = cloth.x - (0.5 - mix(0.06, 0.28, wHash(seed * 9.1)));
          float aside = smoothstep(-0.006, 0.006, max(left, right));
          float top = smoothstep(-0.005, 0.005, cloth.y - mix(0.28, 0.38, wHash(seed * 4.3)));
          float veil = max(aside, top) * (1.0 - step(0.5, blinds)) * mix(0.55, 0.94, isCurtain);
          vec3 behind = light * (exp(-length(cloth - lampAt) * 1.7) * 0.5 + 0.055);
          vec3 interior = mix(wall, behind * dyed * folds, veil);
          float low = mix(-0.42, 0.05, wHash(seed * 8.3));
          float drawn = smoothstep(low - 0.004, low + 0.004, cloth.y) * step(0.5, blinds);
          interior = mix(interior, light * (exp(-length(cloth - lampAt) * 1.5) * 0.42 + 0.1) * (0.55 + 0.45 * smoothstep(0.02, 0.035, cloth.y - low)), drawn);
          interior = mix(vec3(0.006, 0.007, 0.010), interior, 1.0 - isDark);
          interior *= mix(0.18, 4.4, uNight);
          interior = min(interior, vec3(1.15, 0.90, 0.55));
          float facing = clamp(dot(toCam, n), 0.0, 1.0);
          float fres = pow(1.0 - facing, 3.0);
          vec3 sky = mix(vec3(0.04, 0.05, 0.07), vec3(0.10, 0.12, 0.16), clamp(toCam.y, 0.0, 1.0));
          interior = mix(interior, sky, fres * 0.55);
          float edge = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
          interior *= mix(0.12, 1.0, smoothstep(0.0, mix(0.04, 0.12, 1.0 - facing), edge));
          return interior;
        }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        vec3 room = roomBehind(vWinUv, vWinN, vWin);
        totalEmissiveRadiance += room;
        diffuseColor.rgb = mix(diffuseColor.rgb, room * 0.10, 0.28);`);
  };
  const prevKey = mat.customProgramCacheKey && mat.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey ? mat.customProgramCacheKey.bind(mat) : null;
  mat.customProgramCacheKey = () => 'win-room-atlas' + (prevKey ? prevKey() : '');
  return mat;
}
