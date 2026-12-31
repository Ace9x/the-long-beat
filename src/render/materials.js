// Material factory for the STYLIZED look. Every material in the game is created here, by semantic slot.
// A photoreal look supplies its own factory with the same slots (PBR maps, HDRI env, etc.).
//
// SLOTS (shared unless marked *per-instance*)
//  world:   facade{style} store roof trim winFrame winGlass acUnit ironKit stoneTrim sidewalk grass road mark graffiti neon billboard props
//           lampBulb signalBulb lampHalo subwayGlobe water trainBody trainGraffiti trainWindow
//           callBox (1975 police call box) cellTower
//  vehicle: carPaint{color}* carGlass carTrim carHeadlight carTaillight* taxiSign taxiChecker
//           policeStripe{color}* policeDoor lightbarBase lightbarRed* lightbarBlue* woodPanel headlightPool*
//  people:  human gunMetal
//  fx/ui:   fxParticles{map,additive}* tracer markerBeam* markerRing*
//
// Batching seam (draw-call reduction later): batchKey(slot) maps several slots onto one material/batch
// (e.g. all facade styles onto one atlas material) and atlasRect(slot) gives the UV sub-rect a slot
// occupies in that atlas ([u0, v0, su, sv]) — City applies it as a per-vertex 'atlas' attribute.
// The stylized look keeps every slot separate (batchKey = slot, atlasRect = null).
import * as THREE from 'three';
import { reflectPatch } from './reflect.js';
import { G } from './citylight.js';
import { eraSignage } from '../world/textures.js';
import { detailPatch, PHOTO, useEnv } from './photo.js';
import { patchWindowGlass } from './windows.js';
import { groundLightPatch } from './bakedcorner.js';
const FACADE_PHOTO = { tenement: 'brick_weathered', tenement2: 'brick_soot', brownstone: 'brownstone', prewar: 'brick_tan', prewar2: 'brick_paint', deco: 'limestone', warehouse: 'brick_dark', loft: 'limestone' };

// Per-building colour and roughness, plus street-level dirt. Does not touch the road shader.
function patchFacadeVary(m) {
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    prev?.(sh, r);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFacadeW;')
      .replace('#include <project_vertex>', '#include <project_vertex>\n{ vec4 fw = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\n fw = instanceMatrix * fw;\n#endif\n vFacadeW = (modelMatrix * fw).xyz; }');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vFacadeW;
        float facadeHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        float bld = facadeHash(floor(vFacadeW.xz / 7.0));
        diffuseColor.rgb *= mix(0.82, 1.12, bld);
        float streetDirt = (1.0 - smoothstep(0.2, 3.4, vFacadeW.y)) * 0.28;
        diffuseColor.rgb *= 1.0 - streetDirt;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor *= mix(0.78, 1.14, facadeHash(floor(vFacadeW.xz / 7.0) + 3.1));`);
  };
  const pk = m.customProgramCacheKey && m.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey ? m.customProgramCacheKey.bind(m) : null;
  m.customProgramCacheKey = () => 'facade-vary' + (pk ? pk() : '');
}

const P_VS = `
attribute float aSize; attribute float aAlpha; attribute vec3 aColor;
varying float vAlpha; varying vec3 vColor; varying float vFog;
uniform float uScale;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * uScale / max(0.5, -mv.z);
  gl_Position = projectionMatrix * mv;
  float dist = -mv.z;
  vAlpha = aAlpha * smoothstep(0.45, 1.4, dist) * (1.0 - smoothstep(90.0, 150.0, dist));
  vColor = aColor; vFog = clamp(dist / 260.0, 0.0, 1.0);
}`;
const P_FS = `
uniform sampler2D uMap; varying float vAlpha; varying vec3 vColor; varying float vFog;
void main(){ vec4 t = texture2D(uMap, gl_PointCoord); gl_FragColor = vec4(vColor * t.rgb, t.a * vAlpha * (1.0 - vFog)); }`;

const PER_INSTANCE = new Set(['carLampGlow', 'carPaint', 'carTaillight', 'policeStripe', 'lightbarRed', 'lightbarBlue', 'headlightPool', 'fxParticles', 'markerBeam', 'markerRing', 'crowdVat']);

export class StylizedMaterials {
  constructor(look) { this.look = look; this.T = null; this.cache = new Map(); this.litFrac = { value: 0.45 }; this.officeFrac = { value: 0.6 }; }
  setTextures(T) { this.T = T; }
  // Imported (glTF) materials: shared ones are patched once for the city lighting; carPaint is cloned per car
  // and recoloured; humans' tint clones per look colour. A photoreal look can map these onto its own PBR set.
  adopt(m, o = {}) {
    if (Array.isArray(m)) return m.map(x => this.adopt(x, o));
    if (!m) return m;
    if (o.role === 'carPaint' || o.tint) {
      const c = m.clone(); if (c.color) c.color.set(o.color ?? o.tint); c.userData.adopted = false; c.userData.envReg = false;
      return this.adopt(c);
    }
    if (!m.userData.adopted && m.userData.paintMask) { paintMaskPatch(m); useEnv(m, 1.1); }
    if (!m.userData.adopted && /glass/i.test(m.name)) useEnv(m, 1.3);
    if (!m.userData.adopted) {
      const person = /body|skin|hair|eye|brow|lash|garment|suit|shoe|cloth|shirt|pant|leather|beanie/i.test(m.name || '');
      if (person) m.userData.rim = true;
      if (m.isMeshStandardMaterial || m.isMeshPhysicalMaterial || m.isMeshLambertMaterial || m.isMeshPhongMaterial) this.look.patchMaterial(m, person ? { rim: true } : {});
      m.userData.adopted = true;
    }
    return m;
  }
  // Era switch for signage: swaps storefront/billboard atlases on the shared materials (layout unchanged).
  setEra(era) {
    if (!this.T) return;
    this.era = era;
    const sg = eraSignage(era);
    this.T.store = sg.store; this.T.billboards = sg.billboards;
    const st = this.cache.get('store'), bb = this.cache.get('billboard');
    if (st) { st.map = sg.store.map; st.emissiveMap = sg.store.emis; st.needsUpdate = true; }
    if (bb) { bb.map = sg.billboards; bb.emissiveMap = sg.billboards; bb.needsUpdate = true; }
    this.neonK = { 1975: 1.25, 1985: 1, 1995: 0.75 }[era] ?? 1; // neon era fades into backlit plastic
    this.storeK = { 1975: 0.85, 1985: 1, 1995: 1.25 }[era] ?? 1;
  }
  batchKey(slot) { return slot; }
  atlasRect() { return null; }
  get(slot, o = {}) {
    if (PER_INSTANCE.has(slot)) return this.make(slot, o);
    const key = slot + (o.style ? ':' + o.style : '');
    let m = this.cache.get(key);
    if (!m) { m = this.make(slot, o); this.cache.set(key, m); }
    return m;
  }
  make(slot, o) {
    const T = this.T, lit = (m, x) => this.look.patchMaterial(m, x);
    const S = (p) => new THREE.MeshStandardMaterial(p), B = (p) => new THREE.MeshBasicMaterial(p);
    switch (slot) {
      // ---------------- world ----------------
      case 'facade': {
        const f = T.facades[o.style];
        const m = S({ map: f.map, emissiveMap: f.emis, emissive: 0x000000, vertexColors: true, roughness: 0.92, metalness: 0 });
        if (o.style === 'modern') { m.roughness = 0.35; m.metalness = 0.3; }
        if (FACADE_PHOTO[o.style]) detailPatch(m, { key: FACADE_PHOTO[o.style], mode: 'facade', rep: [f.mw, f.mh], normalScale: 0.95, strength: 0.72 });
        patchFacadeVary(m);
        return lit(m, { graze: true });
      }
      case 'store': return lit(S({ map: T.store.map, emissiveMap: T.store.emis, emissive: 0xffffff, emissiveIntensity: 0, vertexColors: true, roughness: 0.7 }), { graze: true });
      case 'shopSign': return lit(S({ map: T.shopSigns.map, emissiveMap: T.shopSigns.emis, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.92, metalness: 0.01 }), { graze: true });
      case 'interior': return lit(S({ map: T.interiors, emissiveMap: T.interiors, emissive: 0xffffff, emissiveIntensity: 0.28, vertexColors: true, roughness: 0.72 }));
      case 'glass': { const m = S({ color: 0x0c1216, transparent: true, opacity: 0.12, roughness: 0.10, metalness: 0.28, depthWrite: false }); m.userData.envK = 0.55; return lit(useEnv(m, 0.55)); }
      case 'gate': return lit(S({ map: T.gates, roughness: 0.45, metalness: 0.55 }));
      case 'winNeon': return B({ map: T.winNeon, toneMapped: false, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
      case 'roof': return lit(PHOTO.ready ? detailPatch(S({ color: 0x9a948c, vertexColors: true, roughness: 1 }), { key: 'roof', mode: 'world', strength: 0.5 }) : S({ map: T.roof, vertexColors: true, roughness: 1 }));
      case 'trim': return lit(S({ vertexColors: true, roughness: 0.85 }));
      case 'winFrame': return lit(S({ color: 0x3a342c, vertexColors: true, roughness: 0.90, metalness: 0.02 }));
      case 'winGlass': {
        const m = S({ color: 0x0c1216, roughness: 0.18, metalness: 0.22, emissive: 0x000000 });
        m.userData.envK = 0.45; useEnv(m, 0.45);
        return lit(patchWindowGlass(m), {});
      }
      case 'acUnit': return lit(S({ vertexColors: true, roughness: 0.48, metalness: 0.35 }));
      case 'ironKit': return lit(S({ vertexColors: true, roughness: 0.55, metalness: 0.45 }));
      case 'stoneTrim': return lit(PHOTO.ready ? detailPatch(S({ map: T.trimSheet, vertexColors: true, roughness: 0.88 }), { key: PHOTO.tex.brownstone ? 'brownstone' : 'ashlar', mode: 'world', strength: 0.45, normalScale: 0.8 }) : S({ map: T.trimSheet, vertexColors: true, roughness: 0.88 }));
      case 'facadeDecal': return lit(S({ map: T.facadeDecals, transparent: true, alphaTest: 0.08, depthWrite: false, roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
      case 'sidewalk': return lit(PHOTO.ready ? groundLightPatch(useEnv(reflectPatch(detailPatch(S({ color: 0xd5d3ce, vertexColors: true, roughness: 0.78 }), { key: 'pavement', mode: 'world', wet: true, normalScale: 0.7, strength: 0.7 }), 0.22), 0.3)) : S({ map: T.sidewalk, vertexColors: true, roughness: 0.95 }));
      case 'grass': return lit(S({ map: T.grass, vertexColors: true, roughness: 1 }), { foliage: 'grass' });
      case 'road': return lit(PHOTO.ready ? groundLightPatch(useEnv(reflectPatch(detailPatch(S({ color: 0xc8c4be, roughness: 0.68, metalness: 0 }), { key: 'asphalt', mode: 'world', wet: true, road: true, normalScale: 0.85, strength: 0.78 }), 1.7), 0.3)) : S({ map: T.asphalt, roughness: 0.88, metalness: 0 }));
      case 'mark': return lit(S({ vertexColors: true, roughness: 0.32, metalness: 0.02, emissive: 0x6a6658, emissiveIntensity: 0.42, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
      case 'graffiti': return lit(S({ map: T.graffiti, transparent: true, alphaTest: 0.05, depthWrite: false, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
      case 'neon': return B({ vertexColors: true, toneMapped: false });
      case 'neonSign': return B({ map: T.neonSigns, toneMapped: false, side: THREE.DoubleSide });
      case 'billboard': return S({ map: T.billboards, emissiveMap: T.billboards, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.6 });
      case 'props': return lit(S({ vertexColors: true, roughness: 0.7, metalness: 0.1 }), { foliage: 'trees' });
      case 'lampBulb': return B({ color: 0xffc070, toneMapped: false });
      case 'signalBulb': return B({ toneMapped: false });
      case 'lampHalo': return new THREE.PointsMaterial({ map: T.glow, color: 0xffc070, size: 3.2, sizeAttenuation: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 });
      case 'lampShaft': return new THREE.MeshBasicMaterial({ color: 0xffb060, transparent: true, opacity: 0.028, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: true });
      case 'subwayGlobe': return B({ color: 0x7dff9a, toneMapped: false });
      case 'callBox': return lit(S({ vertexColors: true, roughness: 0.6, metalness: 0.2 }));
      case 'callBoxLamp': return B({ color: 0xffd080, toneMapped: false });
      case 'water': return waterMaterial();
      case 'trainBody': return lit(S({ color: 0x8a8d90, roughness: 0.5, metalness: 0.5 }));
      case 'trainGraffiti': return lit(S({ map: T.graffiti, transparent: true, alphaTest: 0.1, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2 }));
      case 'trainWindow': return B({ color: 0x222222, toneMapped: false });
      // ---------------- vehicles ----------------
      case 'carPaint': return lit(S({ color: o.color, roughness: 0.42, metalness: 0.35 }));
      case 'carGlass': return lit(S({ color: 0x1b2632, roughness: 0.08, metalness: 0.9 }));
      case 'carTrim': return lit(S({ vertexColors: true, roughness: 0.6, metalness: 0.4 }));
      case 'carLampGlow': return new THREE.SpriteMaterial({ map: T.glow, color: o.color ?? 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
      case 'carHeadlight': return B({ color: 0xfff2d0, toneMapped: false });
      case 'carTaillight': return B({ color: 0x550000, toneMapped: false });
      case 'taxiSign': return S({ map: T?.taxiSign, emissiveMap: T?.taxiSign, emissive: 0xffffff, emissiveIntensity: 0.3 });
      case 'taxiChecker': return S({ color: 0x111111 });
      case 'policeStripe': return lit(S({ color: o.color, roughness: 0.5 }));
      case 'policeDoor': return lit(S({ map: T.policeDoor, roughness: 0.5 }));
      case 'lightbarBase': return S({ color: 0x222222 });
      case 'lightbarRed': return B({ color: 0x400000, toneMapped: false });
      case 'lightbarBlue': return B({ color: 0x000040, toneMapped: false });
      case 'vinylRoof': return lit(S({ color: 0x2a2420, roughness: 0.92 }));
      case 'cardboard': return lit(S({ color: 0x9a7a52, roughness: 0.95 }));
      case 'playingCard': return S({ color: 0xf2efe6, roughness: 0.6 });
      case 'cellPhone': return S({ color: 0x1a1a1a, roughness: 0.5, metalness: 0.3 });
      case 'woodPanel': return lit(S({ color: '#6b4426', roughness: 0.8 }));
      case 'headlightPool': return B({ map: T.glow, color: 0xffe6b0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
      // ---------------- people ----------------
      case 'human': return lit(S({ vertexColors: true, roughness: 0.8 }));
      case 'copCap': return lit(S({ color: 0x0b1226, roughness: 0.7 }));
      case 'badgeGold': return S({ color: 0xc9a227, roughness: 0.3, metalness: 0.8 });
      case 'gunMetal': return S({ color: 0x151515, roughness: 0.4, metalness: 0.6 });
      // ---------------- fx / markers ----------------
      case 'fxParticles': return new THREE.ShaderMaterial({ vertexShader: P_VS, fragmentShader: P_FS, uniforms: { uMap: { value: o.map }, uScale: { value: 400 } }, transparent: true, depthWrite: false, blending: o.additive ? THREE.AdditiveBlending : THREE.NormalBlending });
      case 'tracer': return new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
      case 'markerBeam': return B({ color: 0xffc040, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
      case 'markerRing': return B({ color: 0xffc040, transparent: true, opacity: 0.8, toneMapped: false, side: THREE.DoubleSide });
      case 'parkedImpostor': return B({ color: 0xffffff, side: THREE.DoubleSide });
      case 'crowdImpostor': return B({ color: 0xffffff, side: THREE.DoubleSide });
      case 'crowdVat': return new THREE.ShaderMaterial({
        uniforms: { tVat: { value: o.vat || null }, uTime: { value: 0 }, uVerts: { value: o.verts || 1 } },
        vertexShader: `
          attribute float aPhase; attribute vec3 aTint;
          uniform sampler2D tVat; uniform float uTime; uniform float uVerts;
          varying vec3 vTint; varying vec3 vN;
          void main(){
            float frame = fract(uTime * 1.15 + aPhase) * 8.0;
            float v = (float(gl_VertexID) + 0.5) / uVerts;
            float f = (floor(frame) + 0.5) / 8.0;
            vec3 off = texture2D(tVat, vec2(v, f)).xyz;
            vec3 p = position + off;
            vTint = aTint; vN = normalMatrix * normal;
            vec4 mv = modelViewMatrix * instanceMatrix * vec4(p, 1.0);
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: `
          varying vec3 vTint; varying vec3 vN;
          void main(){
            float nd = clamp(dot(normalize(vN), vec3(0.2, 0.8, 0.3)), 0.15, 1.0);
            gl_FragColor = vec4(vTint * nd, 1.0);
          }`,
      });
      default: throw new Error('unknown material slot ' + slot);
    }
  }
  // per-frame emissive response of shared world materials (night factor 0..1)
  update(night) {
    const c = (k) => this.cache.get(k);
    const nk = this.neonK ?? 1, sk = this.storeK ?? 1;
    if (c('store')) { c('store').emissive.setRGB(0.92, 0.96, 1.0); c('store').emissiveIntensity = (0.04 + night * 1.05) * sk; }
    if (c('shopSign')) { c('shopSign').emissive.setRGB(0.9, 0.96, 1.0); c('shopSign').emissiveIntensity = night * 1.22 * sk; }
    if (c('interior')) c('interior').emissiveIntensity = (0.34 + night * 1.18) * sk;
    c('winNeon')?.color.setRGB(0.55, 0.95, 1.0).multiplyScalar((0.6 + night * 2.4) * nk);
    if (c('billboard')) c('billboard').emissiveIntensity = night * 0.85;
    c('neon')?.color.setScalar((0.45 + night * 2.1) * nk);
    c('neonSign')?.color.setScalar((0.45 + night * 2.2) * nk);
    c('lampBulb')?.color.setRGB(1, 0.62, 0.28).multiplyScalar(0.25 + night * 2.4);
    if (c('lampHalo')) c('lampHalo').opacity = night * 0.07;
    c('subwayGlobe')?.color.setRGB(0.4, 1, 0.55).multiplyScalar(0.4 + night * 1.5);
    c('callBoxLamp')?.color.setRGB(1, 0.8, 0.5).multiplyScalar(0.3 + night * 2);
    this.litFrac.value = 0.26 + night * 0.19;
    this.officeFrac.value = 0.15 + night * 0.45;
  }
}

// Imported car bodies (tools/build-cars.mjs): base-colour alpha marks the paint, so material.color repaints
// only the bodywork (shaded by the texture's own light/dark) and the paint is glossier than the trim.
function paintMaskPatch(m) {
  const ref = m.userData.paintRef || [0.6, 0.6, 0.6], lin = ref.map(v => v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
  const refL = Math.max(0.02, 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]);
  m.transparent = false; m.alphaTest = 0;
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    if (prev) prev(sh, r);
    sh.uniforms.uPaintLum = { value: refL };
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uPaintLum;')
      .replace('#include <map_fragment>', `float paintM = 0.0;
        #ifdef USE_MAP
          vec4 sdc = texture2D( map, vMapUv );
          paintM = sdc.a;
          float pl = clamp(dot(sdc.rgb, vec3(0.2126, 0.7152, 0.0722)) / uPaintLum, 0.35, 1.4);
          diffuseColor.rgb = mix(sdc.rgb, diffuseColor.rgb * pl, paintM);
        #endif`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, 0.22, paintM);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor = mix(metalnessFactor, 0.15, paintM);');
  };
  m.customProgramCacheKey = () => 'paintmask';
}

function waterMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0x0d2224, roughness: 0.18, metalness: 0.6 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = G.uTime;
    sh.uniforms.uNight = G.uNight;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWW;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWW = (modelMatrix * vec4(transformed,1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWW; uniform float uTime; uniform float uNight;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        vec2 q = vWW.xz * 0.15;
        float w1 = sin(q.x * 3.1 + uTime * 1.3) * cos(q.y * 2.3 - uTime * 0.9);
        float w2 = sin(q.x * 7.3 - uTime * 2.1 + q.y * 5.1);
        vec3 wn = normalize(vec3(w1 * 0.12 + w2 * 0.05, 1.0, w2 * 0.1));
        normal = normalize((viewMatrix * vec4(wn, 0.0)).xyz);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float sp = pow(max(0.0, sin(vWW.x * 0.9 + uTime) * sin(vWW.z * 1.1 - uTime * 1.2)), 24.0);
        totalEmissiveRadiance += vec3(1.0, 0.6, 0.25) * sp * uNight * 0.35;`);
  };
  return m;
}
