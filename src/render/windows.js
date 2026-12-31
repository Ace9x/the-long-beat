// Interior-mapped apartment windows. Technique follows Night Rally (ZazaGdev/night-rally, MIT):
// a ray through the glass looks into a fake room (back wall, lamp or TV, curtains, blinds) so the
// pane reads as a volume when the camera moves, instead of a painted sticker.
import * as THREE from 'three';
import { G } from './citylight.js';

export function patchWindowGlass(mat) {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    prev?.(shader, renderer);
    shader.uniforms.uNight = G.uNight;
    shader.uniforms.uTime = G.uTime;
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
        varying vec4 vWin; varying vec3 vWinW; varying vec3 vWinN; varying vec2 vWinUv;
        float wHash(float n){ return fract(sin(n) * 43758.5453); }
        vec3 roomBehind(vec2 uv, vec3 viewW, vec3 nW, vec4 win){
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
          vec2 lampAt = vec2((wHash(seed * 7.3) - 0.5) * 0.55, mix(0.08, 0.22, wHash(seed * 3.1)));
          if (isTv > 0.5) lampAt = vec2((wHash(seed * 5.9) - 0.5) * 0.4, -0.04);
          float near = exp(-length(back - lampAt) * mix(0.95, 1.45, isTv));
          vec3 wall = light * (near * mix(1.05, 0.62, isTv) + 0.10);
          vec2 pic = abs(back - vec2((wHash(seed * 4.2) - 0.5) * 0.5, 0.18));
          wall *= mix(0.28, 1.0, smoothstep(0.0, 0.012, max(pic.x - 0.16, pic.y - 0.11)));
          float door = smoothstep(0.20, 0.22, abs(back.x - (wHash(seed * 13.7) - 0.5) * 0.7));
          wall *= mix(0.22, 1.0, max(door, smoothstep(0.28, 0.30, back.y + 0.5)));
          wall *= mix(0.45, 1.0, smoothstep(0.0, 0.04, 0.52 - abs(back.x)));
          vec2 toLamp = (spot + thru * 0.85) - lampAt;
          float shade = 1.0 - smoothstep(-0.012, 0.012, max(abs(toLamp.x) - mix(0.11, 0.20, isTv), abs(toLamp.y) - mix(0.08, 0.12, isTv)));
          vec3 interior = mix(wall, light * mix(0.95, 0.85, isTv), shade);
          vec2 cloth = spot + thru * 0.08;
          float folds = 0.72 + 0.16 * sin(cloth.x * 74.0 + cloth.y * 3.0) + 0.12 * sin(cloth.x * 31.0);
          vec3 dyed = mix(vec3(0.95, 0.86, 0.74), vec3(0.72, 0.48, 0.40), step(0.6, wHash(seed * 6.1)));
          float left = -0.5 + mix(0.06, 0.28, wHash(seed * 5.7)) - cloth.x;
          float right = cloth.x - (0.5 - mix(0.06, 0.28, wHash(seed * 9.1)));
          float aside = smoothstep(-0.006, 0.006, max(left, right));
          float top = smoothstep(-0.005, 0.005, cloth.y - mix(0.28, 0.38, wHash(seed * 4.3)));
          float veil = max(aside, top) * (1.0 - step(0.5, blinds)) * mix(0.55, 0.94, isCurtain);
          vec3 behind = light * (exp(-length(cloth - lampAt) * 1.7) * 0.5 + 0.055);
          interior = mix(interior, behind * dyed * folds, veil);
          float low = mix(-0.42, 0.05, wHash(seed * 8.3));
          float drawn = smoothstep(low - 0.004, low + 0.004, cloth.y) * step(0.5, blinds);
          interior = mix(interior, light * (exp(-length(cloth - lampAt) * 1.5) * 0.42 + 0.1) * (0.55 + 0.45 * smoothstep(0.02, 0.035, cloth.y - low)), drawn);
          float sash = 1.0 - 0.55 * (1.0 - smoothstep(0.012, 0.02, abs(uv.y - 0.5)));
          sash *= 1.0 - 0.35 * (1.0 - smoothstep(0.01, 0.018, min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y))));
          interior *= sash;
          interior = mix(vec3(0.006, 0.007, 0.010), interior, 1.0 - isDark);
          interior *= mix(0.18, 6.35, uNight);
          // Keep the room warm and under the highlight gate; ACES still reads it as a lit pane.
          interior = min(interior, vec3(1.22, 0.92, 0.52));
          float edge = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
          float facing = clamp(dot(normalize(cameraPosition - vWinW), normalize(nW)), 0.0, 1.0);
          float recess = mix(0.045, 0.13, 1.0 - facing); // grazing views sink deeper into the jamb
          interior *= mix(0.10, 1.0, smoothstep(0.0, recess, edge));
          interior *= mix(0.32, 1.0, smoothstep(0.0, 0.14, uv.y)); // lintel shade
          interior *= mix(0.62, 1.0, smoothstep(0.0, 0.09, 1.0 - uv.y)); // sill shade
          interior *= mix(0.78, 1.0, facing); // rooms fall off when the opening is seen edge-on
          return interior;
        }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        vec3 room = roomBehind(vWinUv, normalize(cameraPosition - vWinW), vWinN, vWin);
        totalEmissiveRadiance += room;
        diffuseColor.rgb = mix(diffuseColor.rgb, room * 0.10, 0.28);`);
  };
  const prevKey = mat.customProgramCacheKey && mat.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey ? mat.customProgramCacheKey.bind(mat) : null;
  mat.customProgramCacheKey = () => 'win-room' + (prevKey ? prevKey() : '');
  return mat;
}
