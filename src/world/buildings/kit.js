// Modular 1985 NYC brownstone / tenement kit. Repeated pieces are instanced per chunk.
import * as THREE from 'three';
import { mat } from '../../render/registry.js';
// Locked curb camera sits about 9 cm off the east building line. Keep kit pieces off that one wall so the pose still sees the street.
const CURB_CAM_X = 325.91, CURB_CAM_Z = 851.34;
const STYLE_FLOOR = { tenement: 3.2, tenement2: 3.2, brownstone: 3.4, prewar: 3.2, prewar2: 3.2, deco: 3.2, modern: 3.5, warehouse: 4.5, loft: 4.0 };
const STOREFRONT_H = 4.4;
import {
  windowFrameGeo, windowGlassGeo, windowBlindsGeo, acUnitGeo, corniceGeo,
  fireDeckGeo, fireStairGeo, stoopStepGeo, railPostGeo, doorGeo, pierGeo,
  stringCourseGeo, dropLadderGeo,
} from './geom.js';

const GEOS = {};
function geos() {
  if (!GEOS.frame) {
    GEOS.frame = windowFrameGeo(); GEOS.glass = windowGlassGeo(); GEOS.blinds = windowBlindsGeo();
    GEOS.ac = acUnitGeo(); GEOS.cornice = corniceGeo(); GEOS.deck = fireDeckGeo(); GEOS.stair = fireStairGeo();
    GEOS.step = stoopStepGeo(); GEOS.rail = railPostGeo(); GEOS.door = doorGeo(); GEOS.pier = pierGeo();
    GEOS.course = stringCourseGeo(); GEOS.ladder = dropLadderGeo();
  }
  return GEOS;
}

const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _m = new THREE.Matrix4();
const _up = new THREE.Vector3(0, 1, 0);

function yawOf(nx, nz) { return Math.atan2(nx, nz); }

function distToFace(face, x, z) {
  const [ax, az, bx, bz] = face;
  const dx = bx - ax, dz = bz - az, len2 = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / len2));
  return Math.hypot(x - (ax + dx * t), z - (az + dz * t));
}

export class KitBatch {
  constructor() { this.lists = new Map(); }
  add(key, x, y, z, yaw, sx, sy, sz, extra) {
    let L = this.lists.get(key); if (!L) { L = []; this.lists.set(key, L); }
    L.push({ x, y, z, yaw, sx, sy, sz, extra });
  }
  flush(group, detail) {
    const G = geos();
    const put = (key, geo, slot, shadow, intoDetail, withWin) => {
      const list = this.lists.get(key); if (!list || !list.length) return;
      const im = new THREE.InstancedMesh(geo, mat(slot), list.length);
      let win = null;
      if (withWin) win = new Float32Array(list.length * 4);
      list.forEach((it, i) => {
        _p.set(it.x, it.y, it.z); _q.setFromAxisAngle(_up, it.yaw); _s.set(it.sx, it.sy, it.sz);
        im.setMatrixAt(i, _m.compose(_p, _q, _s));
        if (win) { const e = it.extra || [i, 1, 0, 0]; win.set(e, i * 4); }
      });
      if (win) {
        geo = geo.clone();
        geo.setAttribute('aWin', new THREE.InstancedBufferAttribute(win, 4));
        im.geometry = geo;
      }
      im.instanceMatrix.needsUpdate = true;
      im.castShadow = shadow; im.receiveShadow = true;
      im.computeBoundingSphere();
      im.frustumCulled = true;
      (intoDetail ? detail : group).add(im);
    };
    put('frame', G.frame, 'winFrame', true, false, false);
    put('glass', G.glass, 'winGlass', false, false, true);
    put('blinds', G.blinds, 'winFrame', false, true, false);
    put('ac', G.ac, 'acUnit', true, true, false);
    put('cornice', G.cornice, 'stoneTrim', true, false, false);
    put('deck', G.deck, 'ironKit', true, false, false);
    put('stair', G.stair, 'ironKit', true, false, false);
    put('step', G.step, 'stoneTrim', true, false, false);
    put('rail', G.rail, 'ironKit', true, false, false);
    put('door', G.door, 'winFrame', true, false, false);
    put('pier', G.pier, 'stoneTrim', true, false, false);
    put('course', G.course, 'stoneTrim', true, false, false);
    put('ladder', G.ladder, 'ironKit', true, false, false);
  }
}

function hash(n) { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); }

export function bayCount(len, style, R) {
  if (style === 'brownstone') {
    if (len < 6.2) return 2;
    if (len < 8.4) return R() < 0.55 ? 2 : 3;
    if (len < 11) return R() < 0.4 ? 3 : 4;
    return R() < 0.5 ? 4 : 5;
  }
  if (len < 6.5) return 2;
  if (len < 9) return R() < 0.5 ? 3 : 4;
  if (len < 12.5) return R() < 0.45 ? 4 : 5;
  return Math.min(6, Math.max(4, Math.round(len / 3.05)));
}

function windowSize(style, brownParlor) {
  if (style === 'brownstone') return brownParlor ? [1.08, 2.28] : [0.98, 2.02];
  if (style === 'warehouse' || style === 'loft') return [1.55, 1.95];
  if (style === 'prewar' || style === 'prewar2') return [1.12, 1.78];
  if (style === 'deco' || style === 'modern') return [1.28, 1.72];
  return [0.92, 1.88];
}

export function dressFacade(kit, face, style, H, store, R, extra = {}) {
  const [ax, az, bx, bz] = face;
  const len = Math.hypot(bx - ax, bz - az); if (len < 3.2) return;
  const dx = (bx - ax) / len, dz = (bz - az) / len, nx = -dz, nz = dx;
  const yaw = yawOf(nx, nz);
  const street = extra.street !== false;
  if (!street) return; // alley and rear walls stay bare brick; full kits on every face blew the triangle budget
  // Window frames project 0.38 m. The locked curb camera is closer than that, so leave this one face as bare masonry.
  if (distToFace(face, CURB_CAM_X, CURB_CAM_Z) < 1.2) return;
  const fh = STYLE_FLOOR[style] || 3.2;
  const y0 = store ? STOREFRONT_H : 0;
  const seed0 = extra.seed ?? (ax * 13.1 + az * 7.7 + H);
  const bays = bayCount(len, style, R);
  const margin = style === 'brownstone' ? 0.62 : 0.5;
  const usable = Math.max(1.2, len - margin * 2);
  const bayW = usable / bays;
  const brown = style === 'brownstone';
  const residential = style !== 'modern' && style !== 'warehouse';
  const out = 0.018; // back of the reveal sits just off the solid wall; the tunnel itself supplies the recess

  // vertical piers between bays so neighbouring buildings don't share one window rhythm
  if (residential && len > 5) {
    for (let k = 0; k <= bays; k++) {
      const t = margin + k * bayW;
      const px = ax + dx * t + nx * 0.04, pz = az + dz * t + nz * 0.04;
      kit.add('pier', px, (y0 + H) * 0.5, pz, yaw, brown ? 0.18 : 0.12, Math.max(1, H - y0 - 0.4), 1);
    }
  }

  const firstFloor = 0; // brownstone parlour windows sit beside the stoop door
  const floors = Math.max(1, Math.floor((H - y0 - 0.8) / fh));
  for (let f = firstFloor; f < floors; f++) {
    const parlor = brown && f === 0;
    const [ww, wh] = windowSize(style, parlor);
    const y = y0 + f * fh + (brown ? 1.55 : 1.35);
    if (y + wh * 0.5 > H - 0.7) continue;
    for (let k = 0; k < bays; k++) {
      if (brown && !store && f === 0 && extra.doorBay === k) continue;
      const t = margin + (k + 0.5) * bayW;
      const jitter = (hash(seed0 + f * 17 + k * 9) - 0.5) * 0.08;
      const px = ax + dx * (t + jitter) + nx * out, pz = az + dz * (t + jitter) + nz * out;
      const s = hash(seed0 * 3.1 + f * 11.7 + k * 5.3);
      let mode = 0; // dark
      if (s > 0.30) mode = 1; // warm
      else if (s > 0.20) mode = 2; // TV blue
      else if (s > 0.12) mode = 3; // curtained
      const blinds = hash(seed0 + f * 4 + k) > 0.72 ? 1 : 0;
      const room = hash(seed0 + k * 8 + f);
      kit.add('frame', px, y, pz, yaw, ww, wh, 1);
      kit.add('glass', px, y, pz, yaw, ww, wh, 1, [seed0 + f * 19 + k * 7, mode, blinds, room]);
      if (blinds) kit.add('blinds', px, y, pz, yaw, ww, wh, 1);
      if (residential && hash(seed0 + f * 2.2 + k * 6) > 0.84) {
        kit.add('ac', px + nx * 0.18, y - wh * 0.28, pz + nz * 0.18, yaw, 1, 1, 1);
      }
    }
  }

  if (style !== 'modern' && style !== 'warehouse') {
    const n = Math.max(1, Math.round(len));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) * (len / n);
      kit.add('cornice', ax + dx * t + nx * 0.12, H - 0.06, az + dz * t + nz * 0.12, yaw, len / n, 1.25, 1.25);
    }
    for (let f = 1; f < floors; f++) {
      const y = y0 + f * fh;
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) * (len / n);
        kit.add('course', ax + dx * t + nx * 0.06, y, az + dz * t + nz * 0.06, yaw, len / n, 1, 1);
      }
    }
  }

  if (brown && !store && !extra.noStoop && len > 5.2) {
    const doorBay = extra.doorBay ?? (R() < 0.5 ? 0 : bays - 1);
    const t = margin + (doorBay + 0.5) * bayW;
    const steps = 7, rise = 0.19, run = 0.30;
    for (let k = 0; k < steps; k++) {
      const o = 2.15 - k * run;
      kit.add('step', ax + dx * t + nx * (o * 0.5), k * rise + rise * 0.5, az + dz * t + nz * (o * 0.5), yaw, 1.7, rise, o);
    }
    kit.add('door', ax + dx * t + nx * 0.06, 1.33 + 1.15, az + dz * t + nz * 0.06, yaw, 1.15, 2.3, 1);
    for (const side of [-1, 1]) {
      const tt = t + side * 0.95;
      for (let k = 0; k < 6; k++) {
        const o = 2.05 - k * 0.32;
        kit.add('rail', ax + dx * tt + nx * o, 0.55 + k * 0.16, az + dz * tt + nz * o, yaw, 0.035, 0.95, 0.035);
      }
      kit.add('rail', ax + dx * tt + nx * 1.15, 1.15, az + dz * tt + nz * 1.15, yaw, 0.04, 0.04, 2.1);
    }
  }

  const fireP = extra.fireP ?? 0.99;
  const wantsFire = H > 8.5 && H < 58 && (style === 'tenement' || style === 'tenement2' || style === 'prewar' || style === 'prewar2' || style === 'loft' || brown || extra.brownFire);
  if (wantsFire && R() < fireP && len > 5.4) {
    const runs = len > 11 ? 3 : len > 6.8 ? 2 : 1;
    for (let r = 0; r < runs; r++) {
      const w = Math.min(7.4, Math.max(4.2, bayW * Math.min(5, bays)));
      const slot = runs === 1
        ? margin + bayW * (1 + Math.floor(R() * Math.max(1, bays - 2))) + bayW * 0.5
        : margin + (r + 0.5) * (usable / runs);
      const t0 = Math.max(0.45, Math.min(len - w - 0.45, slot - w / 2));
      const top = Math.min(H - 1.6, y0 + fh * 9);
      let flip = (r + Math.floor(seed0)) % 2 === 0;
      for (let y = y0 + fh * 0.92; y <= top; y += fh) {
        const tm = t0 + w * 0.5;
        kit.add('deck', ax + dx * tm + nx * 0.05, y, az + dz * tm + nz * 0.05, yaw, w, 1.08, 1.06);
        if (y + fh <= top + 0.01) {
          const ts = flip ? t0 + 0.7 : t0 + w - 0.7;
          kit.add('stair', ax + dx * ts + nx * 0.22, y, az + dz * ts + nz * 0.22, yaw, 1.18, fh, 1.08);
        }
        flip = !flip;
      }
      kit.add('ladder', ax + dx * (t0 + 0.9) + nx * 1.18, y0 + fh - 1.15, az + dz * (t0 + 0.9) + nz * 1.18, yaw, 1.12, 2.85, 1.08);
    }
  }
}

export function dressBuildingFaces(kit, faces, style, H, store, R, extra = {}) {
  faces.forEach((fc, i) => dressFacade(kit, fc, style, H, store, R, { ...extra, street: extra.streetFlags ? extra.streetFlags[i] : true, seed: (extra.seed || 1) + i * 31 }));
}
