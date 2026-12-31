// Builds the city meshes in chunks: buildings, sidewalks, roads, markings, props, park, El, water.
import * as THREE from 'three';
import * as L from './layout.js';
import * as P from './props.js';
import { mulberry32, hash2 } from '../core/util.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mat, getLook } from '../render/registry.js';

const CHX = 3, CHZ = 5; // blocks per chunk
export const STOREFRONT_H = 4.4;

export class GB { // tiny geometry builder
  constructor() { this.p = []; this.n = []; this.uv = []; this.c = []; this.i = []; this.v = 0; }
  quad(a, b, c, d, n, uvs, col) {
    const v = this.v;
    for (const q of [a, b, c, d]) { this.p.push(q[0], q[1], q[2]); this.n.push(n[0], n[1], n[2]); this.c.push(col[0], col[1], col[2]); }
    this.uv.push(...uvs);
    this.i.push(v, v + 1, v + 2, v, v + 2, v + 3);
    this.v += 4;
  }
  // wall from (x0,z0)->(x1,z1); outward normal = (-dz, dx)
  wall(x0, z0, x1, z1, y0, y1, u0, u1, v0, v1, col) {
    const dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz);
    this.quad([x0, y0, z0], [x1, y0, z1], [x1, y1, z1], [x0, y1, z0], [-dz / l, 0, dx / l], [u0, v0, u1, v0, u1, v1, u0, v1], col);
  }
  top(x0, x1, z0, z1, y, col, us = 1, vs = 1) {
    this.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [0, 1, 0], [x0 / us, -z1 / vs, x1 / us, -z1 / vs, x1 / us, -z0 / vs, x0 / us, -z0 / vs], col);
  }
  box(x0, x1, z0, z1, y0, y1, col, us = 4, vs = 4, topToo = true) {
    this.wall(x0, z1, x1, z1, y0, y1, x0 / us, x1 / us, y0 / vs, y1 / vs, col);
    this.wall(x1, z1, x1, z0, y0, y1, z1 / us, z0 / us, y0 / vs, y1 / vs, col);
    this.wall(x1, z0, x0, z0, y0, y1, x1 / us, x0 / us, y0 / vs, y1 / vs, col);
    this.wall(x0, z0, x0, z1, y0, y1, z0 / us, z1 / us, y0 / vs, y1 / vs, col);
    if (topToo) this.top(x0, x1, z0, z1, y1, col, us, vs);
  }
  // oriented box on a facade: face origin (fx,fz), along-face unit (dx,dz), outward normal (nx,nz)=(-dz,dx);
  // spans t0..t1 along the face, o0..o1 outward, y0..y1 up
  obox(fx, fz, dx, dz, t0, t1, o0, o1, y0, y1, col) {
    const nx = -dz, nz = dx, P = (t, o, y) => [fx + dx * t + nx * o, y, fz + dz * t + nz * o], uv = [0, 0, 1, 0, 1, 1, 0, 1];
    this.quad(P(t0, o1, y0), P(t1, o1, y0), P(t1, o1, y1), P(t0, o1, y1), [nx, 0, nz], uv, col);
    this.quad(P(t1, o0, y0), P(t0, o0, y0), P(t0, o0, y1), P(t1, o0, y1), [-nx, 0, -nz], uv, col);
    this.quad(P(t1, o1, y0), P(t1, o0, y0), P(t1, o0, y1), P(t1, o1, y1), [dx, 0, dz], uv, col);
    this.quad(P(t0, o0, y0), P(t0, o1, y0), P(t0, o1, y1), P(t0, o0, y1), [-dx, 0, -dz], uv, col);
    this.quad(P(t0, o1, y1), P(t1, o1, y1), P(t1, o0, y1), P(t0, o0, y1), [0, 1, 0], uv, col);
    this.quad(P(t0, o0, y0), P(t1, o0, y0), P(t1, o1, y0), P(t0, o1, y0), [0, -1, 0], uv, col);
  }
  tri(a, b, c, n, uvs, col) {
    const v = this.v;
    for (const q of [a, b, c]) { this.p.push(q[0], q[1], q[2]); this.n.push(n[0], n[1], n[2]); this.c.push(col[0], col[1], col[2]); }
    this.uv.push(...uvs);
    this.i.push(v, v + 1, v + 2);
    this.v += 3;
  }
  build() {
    if (!this.v) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.v > 65535 ? new THREE.Uint32BufferAttribute(this.i, 1) : new THREE.Uint16BufferAttribute(this.i, 1));
    g.computeBoundingSphere();
    return g;
  }
}

export const STYLE_FLOOR = { tenement: 3.2, tenement2: 3.2, brownstone: 3.4, prewar: 3.2, prewar2: 3.2, deco: 3.2, modern: 3.5, warehouse: 4.5, loft: 4.0 };


// Modeled street-face detail for one facade edge [ax,az,bx,bz] (outward normal = (-dz,dx)): fire escapes on
// tenements / pre-wars / lofts, window AC units, brownstone stoops with a parlour door. Shared by the grid city
// and the OpenStreetMap city (src/world/osmworld.js), so faces can be at any angle.
export function streetFaceDetail(gb, fc, style, H, store, R, extra = {}) {
  const fh = STYLE_FLOOR[style] || 3.2, iron = [0.06, 0.06, 0.068], yS = store ? STOREFRONT_H : 0;
  const len = Math.hypot(fc[2] - fc[0], fc[3] - fc[1]); if (len < 6) return;
  const dx = (fc[2] - fc[0]) / len, dz = (fc[3] - fc[1]) / len;
  const T = gb('trim'), bx = (t0, t1, o0, o1, y0, y1, col) => T.obox(fc[0], fc[1], dx, dz, t0, t1, o0, o1, y0, y1, col);
  const P = (t, o) => [fc[0] + dx * t - dz * o, fc[1] + dz * t + dx * o];
  const fireP = extra.fireP ?? 0.75;
  if ((style === 'tenement' || style === 'tenement2' || style === 'prewar' || style === 'prewar2' || style === 'loft' || style === 'brownstone' && extra.brownFire) && H > 9 && H < 60 && R() < fireP) {
    const w = Math.min(5.2, len - 2), c = len * (0.3 + R() * 0.4), t0 = Math.max(0.6, c - w / 2), t1 = Math.min(len - 0.6, t0 + w);
    const top = Math.min(H - 2.5, yS + fh * 7);
    for (let y = yS + fh; y <= top; y += fh) {
      bx(t0, t1, 0.02, 1.15, y - 0.05, y, iron);
      bx(t0, t1, 1.1, 1.15, y + 0.92, y + 0.97, iron);
      bx(t0, t1, 1.11, 1.14, y + 0.45, y + 0.48, iron);
      for (const t of [t0, t1 - 0.04, (t0 + t1) / 2]) bx(t, t + 0.04, 1.1, 1.15, y, y + 0.95, iron);
      bx(t0, t0 + 0.04, 0.02, 1.15, y + 0.92, y + 0.97, iron); bx(t1 - 0.04, t1, 0.02, 1.15, y + 0.92, y + 0.97, iron);
      bx(t0 + 0.2, t0 + 0.25, 0.05, 0.6, y - 0.6, y - 0.05, iron);
      bx(t1 - 0.25, t1 - 0.2, 0.05, 0.6, y - 0.6, y - 0.05, iron);
      if (y + fh <= top) {
        const s0 = t0 + 0.4, s1 = s0 + Math.min(2.4, w - 1), a = P(s0, 0.35), b = P(s1, 0.35), a2 = P(s0, 0.95), b2 = P(s1, 0.95);
        const uv = [0, 0, 1, 0, 1, 1, 0, 1];
        T.quad([a[0], y, a[1]], [a2[0], y, a2[1]], [b2[0], y + fh, b2[1]], [b[0], y + fh, b[1]], [0, 0.7, 0], uv, iron);
        T.quad([b[0], y + fh, b[1]], [b2[0], y + fh, b2[1]], [a2[0], y, a2[1]], [a[0], y, a[1]], [0, -0.7, 0], uv, iron);
      }
    }
    bx(t0 + 0.5, t0 + 0.54, 0.9, 0.95, yS + fh - 2.6, yS + fh, iron); bx(t0 + 0.95, t0 + 0.99, 0.9, 0.95, yS + fh - 2.6, yS + fh, iron);
  }
  if (style !== 'modern' && style !== 'deco' && style !== 'warehouse') {
    const n = Math.floor(R() * Math.min(6, len / 3));
    for (let k = 0; k < n; k++) {
      const t = 1 + R() * (len - 2.5), y = yS + fh * (1 + Math.floor(R() * Math.max(1, (H - yS) / fh - 1))) + 0.15;
      if (y > H - 1.5) continue;
      bx(t, t + 0.66, 0, 0.42, y, y + 0.42, [0.72, 0.7, 0.64]);
      bx(t + 0.05, t + 0.61, 0.42, 0.44, y + 0.06, y + 0.36, [0.35, 0.35, 0.34]);
    }
  }
  if (style === 'brownstone' && !store && !extra.noStoop) {
    const t = len * (R() < 0.5 ? 0.25 : 0.62), sw = 1.7, sc = [0.36, 0.22, 0.17];
    if (t + sw + 0.3 > len) return;
    for (let k = 0; k < 7; k++) bx(t, t + sw, 0, 2.3 - k * 0.32, k * 0.19, (k + 1) * 0.19, sc);
    bx(t - 0.22, t, 0, 2.45, 0, 1.5, sc); bx(t + sw, t + sw + 0.22, 0, 2.45, 0, 1.5, sc);
    bx(t - 0.24, t + 0.02, 2.2, 2.45, 1.5, 1.62, [0.3, 0.18, 0.14]); bx(t + sw - 0.02, t + sw + 0.24, 2.2, 2.45, 1.5, 1.62, [0.3, 0.18, 0.14]);
    bx(t + 0.25, t + sw - 0.25, 0.01, 0.08, 1.33, 3.6, [0.16, 0.08, 0.05]);
    bx(t + 0.2, t + sw - 0.2, 0.01, 0.12, 3.6, 3.75, [0.42, 0.3, 0.24]);
    bx(t + sw * 0.5 - 0.02, t + sw * 0.5 + 0.02, 0.08, 0.1, 1.4, 3.5, [0.1, 0.05, 0.03]);
  }
}

export class City {
  constructor(scene, T, opts = {}) {
    this.scene = scene; this.T = T;
    this.root = new THREE.Group(); scene.add(this.root);
    this.chunks = [];
    this.payphones = []; this.callboxes = []; this.vents = []; this.subways = []; this.lamps = []; this.signals = [];
    this.R = mulberry32(42);
    this.makeMaterials();
    this.makePropGeos();
    if (opts.custom) return; // a subclass (src/world/osmworld.js) builds its own world
    for (let cx = 0; cx < Math.ceil(L.NBX / CHX); cx++) for (let cz = 0; cz < Math.ceil(L.NBZ / CHZ); cz++) this.buildChunk(cx, cz);
    this.buildGround();
    this.buildEl();
    this.buildSkyline();
  }

  // GB keys are material SLOTS (render/materials.js); 'f_<style>' = facade style, 'graffiti2' = heavy layer.
  slotOf(k) { return k.startsWith('f_') ? ['facade', { style: k.slice(2) }] : k === 'graffiti2' ? ['graffiti', {}] : k === 'side' ? ['sidewalk', {}] : [k, {}]; }
  matFor(k) { const [slot, o] = this.slotOf(k); return mat(slot, o); }
  makeMaterials() {} // materials come from the active look's factory (see render/materials.js)

  makePropGeos() {
    this.PG = {
      lamp: P.lampPole(), tpole: P.trafficPole(), shead: P.signalHead(), hydrant: P.hydrant(), phone: P.payphone(), callbox: P.callBox(),
      trash: P.trashCan(), news: P.newsBox(), mail: P.mailBox(), bags: P.bagPile(), tree: P.tree(), stack: P.steamStack(),
      bench: P.bench(), meter: P.parkingMeter(), litter: P.litter(), wtower: P.waterTower(), subway: P.subwayEntrance(), manhole: P.manhole(),
      bulb: new THREE.BoxGeometry(0.7, 0.06, 0.32), sbulb: new THREE.SphereGeometry(0.12, 6, 4), globe: new THREE.SphereGeometry(0.2, 8, 6),
    };
  }

  // ---------------------------------------------------------------------------------------------
  buildChunk(cx, cz) {
    const R = this.R;
    const gbs = new Map();
    const gb = (k) => { let g = gbs.get(k); if (!g) { g = new GB(); gbs.set(k, g); } return g; };
    const inst = new Map(); // propType -> [matrices]
    const addInst = (k, x, y, z, ry = 0, s = 1, detail = true) => {
      if (!inst.has(k)) inst.set(k, { list: [], detail });
      const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), new THREE.Vector3(s, s, s));
      inst.get(k).list.push(m);
    };
    const halos = [];
    const signalBulbs = [];
    const bx0 = cx * CHX, bz0 = cz * CHZ;
    const bx1 = Math.min(L.NBX, bx0 + CHX), bz1 = Math.min(L.NBZ, bz0 + CHZ);
    const WHITE = [1, 1, 1];

    for (let bx = bx0; bx < bx1; bx++) for (let bz = bz0; bz < bz1; bz++) {
      const r = L.blockRect(bx, bz);
      const d = L.district(bx, bz);
      // sidewalk slab with curb
      const sw = gb('side');
      const sc = d === 'park' ? [0.95, 0.95, 0.93] : [1, 1, 1];
      sw.box(r.x0, r.x1, r.z0, r.z1, 0, L.CURB_H, sc, 3, 3);
      if (d === 'park') this.buildPark(r, bx, bz, gb, addInst, halos);
      else this.buildBlock(r, bx, bz, d, gb, addInst);
      this.blockProps(r, bx, bz, d, addInst, halos);
    }
    // roads: markings, crosswalks, signals for intersections owned by this chunk
    const mk = gb('mark');
    const WH = [0.85, 0.84, 0.8], YE = [0.85, 0.66, 0.15];
    for (let i = bx0; i <= (bx1 === L.NBX ? L.NBX : bx1 - 1); i++) for (let j = bz0; j <= (bz1 === L.NBZ ? L.NBZ : bz1 - 1); j++) {
      const x = L.aveX(i), z = L.stZ(j);
      // avenue segment south of intersection (to next street)
      if (j < L.NBZ) {
        const za = z + L.SWD / 2 + 3.2, zb = L.stZ(j + 1) - L.SWD / 2 - 3.2;
        for (const off of [-4, 0, 4]) {
          for (let t = za; t < zb - 3; t += 7) {
            const c = off === 0 ? WH : WH;
            mk.top(x + off - 0.08, x + off + 0.08, t, t + 3, 0.015, c, 1, 1);
          }
        }
        // parking lane edge lines
        mk.top(x - 8.1, x - 7.95, za, zb, 0.015, WH, 1, 1); mk.top(x + 7.95, x + 8.1, za, zb, 0.015, WH, 1, 1);
      }
      if (i < L.NBX) { // street segment east of intersection
        const xa = x + L.AW / 2 + 3.2, xb = L.aveX(i + 1) - L.AW / 2 - 3.2;
        for (let t = xa; t < xb - 3; t += 7) mk.top(t, t + 3, z - 0.08, z + 0.08, 0.015, WH, 1, 1);
      }
      // crosswalks (zebra) on four sides
      const zeb = (cxw, czw, alongX, len) => {
        const n = Math.floor(len / 1.1);
        for (let k = 0; k < n; k++) {
          const o = -len / 2 + k * 1.1 + 0.3;
          if (alongX) mk.top(cxw + o, cxw + o + 0.55, czw - 1.4, czw + 1.4, 0.016, WH, 1, 1);
          else mk.top(cxw - 1.4, cxw + 1.4, czw + o, czw + o + 0.55, 0.016, WH, 1, 1);
        }
      };
      zeb(x, z - L.SWD / 2 - 1.6, true, L.AW - 1); zeb(x, z + L.SWD / 2 + 1.6, true, L.AW - 1);
      zeb(x - L.AW / 2 - 1.6, z, false, L.SWD - 1); zeb(x + L.AW / 2 + 1.6, z, false, L.SWD - 1);
      // stop lines
      const ad = L.aveDir(i), sd = L.stDir(j);
      const szl = z - ad * (L.SWD / 2 + 3.4);
      mk.top(x - L.AW / 2 + 1, x + L.AW / 2 - 1, szl - 0.2, szl + 0.2, 0.016, WH, 1, 1);
      const sxl = x - sd * (L.AW / 2 + 3.4);
      mk.top(sxl - 0.2, sxl + 0.2, z - L.SWD / 2 + 0.5, z + L.SWD / 2 - 0.5, 0.016, WH, 1, 1);
      // signals on the far-right corner of each approach
      {
        const px = x - ad * (L.AW / 2 + 0.7), pz = z + ad * (L.SWD / 2 + 1.0);
        addInst('tpole', px, L.CURB_H, pz, ad > 0 ? 0 : Math.PI, 1, false);
        const hx = px + ad * 5.6;
        addInst('shead', hx, 5.4, pz, ad > 0 ? Math.PI : 0, 1, false);
        signalBulbs.push({ i, j, axis: 'ave', x: hx, y: 5.4, z: pz - ad * 0.2 });
        const qx = x + sd * (L.AW / 2 + 1.0), qz = z + sd * (L.SWD / 2 + 0.7);
        addInst('tpole', qx, L.CURB_H, qz, sd * Math.PI / 2, 1, false);
        const hz = qz - sd * 4.5;
        addInst('shead', qx, 5.4, hz, -sd * Math.PI / 2, 1, false);
        signalBulbs.push({ i, j, axis: 'st', x: qx - sd * 0.2, y: 5.4, z: hz });
      }
      // manholes and steam
      if (hash2(i * 7, j * 3) < 0.3) {
        const mx = x + (hash2(i, j) - 0.5) * 10, mz = z + L.SWD / 2 + 8 + hash2(j, i) * 20;
        if (mz < L.stZ(Math.min(j + 1, L.NBZ)) - 10 || j === L.NBZ) {
          addInst('manhole', mx, 0, mz, 0, 1, true);
          this.vents.push({ x: mx, z: mz, stack: false });
        }
      }
      if (hash2(i * 13, j * 5) < 0.1 && j < L.NBZ) {
        const sx = x + (hash2(j, i * 3) < 0.5 ? -4 : 4), sz = z + L.SWD / 2 + 14;
        addInst('stack', sx, 0, sz, 0, 1, false);
        this.vents.push({ x: sx, z: sz, stack: true });
      }
    }
    this.finishChunk(cx, cz, gbs, inst, halos, signalBulbs);
  }

  buildBlock(r, bx, bz, d, gb, addInst) {
    const R = this.R;
    const ix0 = r.x0 + L.SIDE, ix1 = r.x1 - L.SIDE, iz0 = r.z0 + L.SIDE, iz1 = r.z1 - L.SIDE;
    const zm = (iz0 + iz1) / 2;
    const lots = [];
    const tall = d === 'midtown';
    if (tall) {
      // full-depth tower parcels
      let x = ix0;
      while (x < ix1 - 1) {
        let w = 14 + R() * 18; if (ix1 - x - w < 12) w = ix1 - x;
        lots.push({ x0: x, x1: x + w, z0: iz0, z1: iz1, n: true, s: true, w: x === ix0, e: x + w >= ix1 - 0.01 });
        x += w;
      }
    } else {
      for (const row of [0, 1]) {
        let x = ix0;
        const z0 = row ? zm : iz0, z1 = row ? iz1 : zm;
        while (x < ix1 - 1) {
          let w = d === 'docks' ? 18 + R() * 20 : d === 'brownstone' ? 6 + R() * 2 : 6.5 + R() * 9;
          if (ix1 - x - w < 6) w = ix1 - x;
          lots.push({ x0: x, x1: x + w, z0, z1, n: !row, s: !!row, w: x === ix0, e: x + w >= ix1 - 0.01 });
          x += w;
        }
      }
    }
    for (const lot of lots) {
      const corner = lot.w || lot.e;
      let style, floors;
      const h = R();
      switch (d) {
        case 'midtown': style = h < 0.45 ? 'modern' : h < 0.85 ? 'deco' : 'prewar'; floors = style === 'prewar' ? 12 + R() * 10 : 18 + R() * 34; break;
        case 'deuce': style = h < 0.4 ? 'tenement' : h < 0.7 ? 'loft' : 'tenement2'; floors = 3 + R() * 4; break;
        case 'docks': style = 'warehouse'; floors = 2 + R() * 4; break;
        case 'garment': style = h < 0.7 ? 'loft' : 'prewar2'; floors = 8 + R() * 10; break;
        case 'kitchen': style = corner && h < 0.35 ? 'prewar' : h < 0.45 ? 'tenement' : h < 0.8 ? 'tenement2' : 'brownstone'; floors = style === 'prewar' ? 9 + R() * 6 : 4 + R() * 3; break;
        case 'eastside': style = h < 0.3 ? 'prewar' : h < 0.5 ? 'prewar2' : h < 0.75 ? 'brownstone' : h < 0.9 ? 'tenement' : 'modern'; floors = style === 'modern' ? 20 + R() * 15 : style === 'brownstone' ? 4 + R() * 1.5 : style.startsWith('prewar') ? 8 + R() * 10 : 5 + R() * 2; break;
        default: style = h < 0.5 ? 'prewar' : h < 0.75 ? 'tenement' : 'brownstone'; floors = style === 'prewar' ? 8 + R() * 8 : 4 + R() * 2;
      }
      floors = Math.max(2, Math.round(floors));
      const fh = STYLE_FLOOR[style];
      const store = style !== 'brownstone' && style !== 'modern' && (corner || d === 'deuce' || d === 'kitchen' || R() < 0.4);
      this.building(lot, style, floors * fh + (store ? STOREFRONT_H : 0), store, d, gb, addInst);
    }
  }

  building(lot, style, H, store, d, gb, addInst) {
    const R = this.R;
    const { x0, x1, z0, z1 } = lot;
    const f = this.T.facades[style];
    const tint = 0.82 + R() * 0.3;
    const col = [tint * (0.97 + R() * 0.06), tint, tint * (0.95 + R() * 0.08)];
    const fg = gb('f_' + style);
    const ub = Math.floor(R() * 40), vb = Math.floor(R() * 20);
    const y0 = store ? STOREFRONT_H : 0;
    // setbacks for tall buildings
    const tiers = [];
    if (H > 70 && (style === 'deco' || style === 'modern')) {
      const h1 = H * (0.45 + R() * 0.2), ins = 2.5 + R() * 2;
      tiers.push([x0, x1, z0, z1, y0, h1]);
      const w = x1 - x0, dd = z1 - z0;
      if (w - 2 * ins > 8 && dd - 2 * ins > 8) {
        const h2 = h1 + (H - h1) * (style === 'deco' ? 0.7 : 1);
        tiers.push([x0 + ins, x1 - ins, z0 + ins, z1 - ins, h1, h2]);
        if (style === 'deco' && w - 4 * ins > 6) tiers.push([x0 + 2 * ins, x1 - 2 * ins, z0 + 2 * ins, z1 - 2 * ins, h2, H]);
      } else tiers[0][5] = H;
    } else tiers.push([x0, x1, z0, z1, y0, H]);
    for (const [a0, a1, c0, c1, ya, yb] of tiers) {
      const vs = (y) => (y - y0) / f.mh + vb, us = (t) => t / f.mw + ub;
      fg.wall(a0, c1, a1, c1, ya, yb, us(a0), us(a1), vs(ya), vs(yb), col);
      fg.wall(a1, c1, a1, c0, ya, yb, us(c1), us(c0), vs(ya), vs(yb), col);
      fg.wall(a1, c0, a0, c0, ya, yb, us(a1), us(a0), vs(ya), vs(yb), col);
      fg.wall(a0, c0, a0, c1, ya, yb, us(c0), us(c1), vs(ya), vs(yb), col);
      // roof + parapet
      gb('roof').top(a0, a1, c0, c1, yb, [1, 1, 1], 6, 6);
      const pc = style === 'modern' ? [0.25, 0.27, 0.3] : style === 'deco' ? [0.6, 0.58, 0.54] : [0.32, 0.27, 0.24];
      const tr = gb('trim');
      const ph = 0.9, ov = style === 'tenement' || style === 'tenement2' || style === 'brownstone' || style === 'prewar' ? 0.45 : 0.08;
      tr.box(a0 - ov, a1 + ov, c0 - ov, c1 + ov, yb - 0.1, yb + ph * 0.35, pc, 4, 4, false);
      tr.box(a0, a1, c0, c1, yb + ph * 0.35, yb + ph, pc, 4, 4, false);
      tr.top(a0 - ov, a1 + ov, c0 - ov, c1 + ov, yb + ph * 0.35, pc, 4, 4);
    }
    // deco spire / mechanical box
    const topT = tiers[tiers.length - 1];
    const tw = topT[1] - topT[0], td = topT[3] - topT[2];
    if (style === 'deco' && H > 90 && R() < 0.6) {
      const mx = (topT[0] + topT[1]) / 2, mz = (topT[2] + topT[3]) / 2;
      gb('trim').box(mx - 2, mx + 2, mz - 2, mz + 2, H, H + 8, [0.6, 0.58, 0.52]);
      gb('trim').box(mx - 0.3, mx + 0.3, mz - 0.3, mz + 0.3, H + 8, H + 24, [0.7, 0.7, 0.68]);
    } else if (R() < 0.6) {
      const bw = Math.min(tw * 0.3, 5), bd = Math.min(td * 0.3, 4);
      const mx = topT[0] + R() * (tw - bw), mz = topT[2] + R() * (td - bd);
      gb('trim').box(mx, mx + bw, mz, mz + bd, H, H + 2.6, [0.42, 0.4, 0.37]);
    }
    if (H > 14 && H < 70 && style !== 'modern' && R() < 0.45 && tw > 7 && td > 7) {
      addInst('wtower', topT[0] + 3 + R() * (tw - 6), H, topT[2] + 3 + R() * (td - 6), R() * 6, 0.8 + R() * 0.4, false);
    }
    // ground floor: storefronts on street-exposed faces, plain facade otherwise
    const faces = [];
    if (lot.s) faces.push([x0, z1, x1, z1]);
    if (lot.e) faces.push([x1, z1, x1, z0]);
    if (lot.n) faces.push([x1, z0, x0, z0]);
    if (lot.w) faces.push([x0, z0, x0, z1]);
    const inner = [[x0, z1, x1, z1], [x1, z1, x1, z0], [x1, z0, x0, z0], [x0, z0, x0, z1]];
    if (store) {
      const sg = gb('store');
      for (const fc of inner) {
        const ext = faces.some(e => e[0] === fc[0] && e[1] === fc[1] && e[2] === fc[2] && e[3] === fc[3]);
        const len = Math.hypot(fc[2] - fc[0], fc[3] - fc[1]);
        if (!ext) { gb('trim').wall(fc[0], fc[1], fc[2], fc[3], 0, STOREFRONT_H, 0, 1, 0, 1, [0.3, 0.27, 0.25]); continue; }
        const n = Math.max(1, Math.round(len / 7.5));
        for (let k = 0; k < n; k++) {
          const t0 = k / n, t1 = (k + 1) / n;
          const ax = fc[0] + (fc[2] - fc[0]) * t0, az = fc[1] + (fc[3] - fc[1]) * t0;
          const bx = fc[0] + (fc[2] - fc[0]) * t1, bz = fc[1] + (fc[3] - fc[1]) * t1;
          const cell = d === 'deuce' && R() < 0.4 ? 12 : Math.floor(R() * 16);
          const cu = (cell % 4) / 4, cv = 1 - (Math.floor(cell / 4) + 1) / 4;
          sg.wall(ax, az, bx, bz, 0, STOREFRONT_H, cu + 0.002, cu + 0.248, cv + 0.002, cv + 0.248, [1, 1, 1]);
          // awning
          if (R() < 0.35) {
            const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz), nx = -dz / l, nz = dx / l;
            const ac = [[0.55, 0.1, 0.1], [0.1, 0.3, 0.15], [0.12, 0.15, 0.35], [0.5, 0.35, 0.1]][Math.floor(R() * 4)];
            const tr = gb('trim');
            const ox = nx * 1.3, oz = nz * 1.3, y1 = STOREFRONT_H - 0.6, y2 = STOREFRONT_H - 1.5;
            tr.quad([ax + ox, y2, az + oz], [bx + ox, y2, bz + oz], [bx, y1, bz], [ax, y1, az], [nx * 0.6, 0.8, nz * 0.6], [0, 0, 1, 0, 1, 1, 0, 1], ac);
            tr.quad([ax + ox, y2 - 0.4, az + oz], [bx + ox, y2 - 0.4, bz + oz], [bx + ox, y2, bz + oz], [ax + ox, y2, az + oz], [nx, 0, nz], [0, 0, 1, 0, 1, 1, 0, 1], ac);
          }
          if (d === 'deuce') this.neonTrim(gb, ax, az, bx, bz);
        }
      }
      gb('trim').box(x0 - 0.15, x1 + 0.15, z0 - 0.15, z1 + 0.15, STOREFRONT_H - 0.25, STOREFRONT_H + 0.15, [0.25, 0.22, 0.2], 4, 4, false);
    }
    // graffiti on exposed ground-floor walls
    for (const fc of faces) {
      if (R() < (d === 'midtown' ? 0.12 : 0.5)) {
        const len = Math.hypot(fc[2] - fc[0], fc[3] - fc[1]);
        if (len < 5) continue;
        const w = Math.min(len - 1, 3 + R() * 3), t = R() * (len - w);
        const dx = (fc[2] - fc[0]) / len, dz = (fc[3] - fc[1]) / len;
        const ax = fc[0] + dx * t - dz * 0.04, az = fc[1] + dz * t + dx * 0.04;
        const bx = ax + dx * w, bz = az + dz * w;
        const cell = Math.floor(R() * 8), cu = (cell % 4) / 4, cv = 1 - (Math.floor(cell / 4) + 1) / 2;
        const yb = 0.3 + R() * 0.4;
        gb(R() < 0.5 ? 'graffiti' : 'graffiti2').wall(ax, az, bx, bz, yb, yb + w * 0.55, cu, cu + 0.25, cv, cv + 0.5, [1, 1, 1]);
      }
    }
    for (const fc of faces) streetFaceDetail(gb, fc, style, H, store, R);
    // rooftop billboard in the Deuce / midtown low rises
    if ((d === 'deuce' || (d === 'midtown' && H < 60)) && R() < 0.35 && lot.x1 - lot.x0 > 9) {
      const front = lot.n ? z0 : z1, nz = lot.n ? -1 : 1;
      const cell = Math.floor(R() * 8), cu = (cell % 4) / 4, cv = 1 - (Math.floor(cell / 4) + 1) / 2;
      const xm = (x0 + x1) / 2, bw = Math.min(10, x1 - x0 - 1);
      const zf = front - nz * 2 + nz * 0.01;
      const b = gb('billboard');
      if (nz < 0) b.wall(xm + bw / 2, zf, xm - bw / 2, zf, H + 2, H + 2 + bw * 0.5, cu + 0.25, cu, cv, cv + 0.5, [1, 1, 1]);
      else b.wall(xm - bw / 2, zf, xm + bw / 2, zf, H + 2, H + 2 + bw * 0.5, cu, cu + 0.25, cv, cv + 0.5, [1, 1, 1]);
      gb('trim').box(xm - bw / 2, xm + bw / 2, zf - nz * 0.4 - 0.1, zf - nz * 0.4 + 0.1, H, H + 2, [0.15, 0.15, 0.15], 4, 4, false);
    }
    // vertical neon blade sign in the Deuce
    if (d === 'deuce' && R() < 0.5 && H > 9) {
      const front = lot.n ? z0 : z1, nz = lot.n ? -1 : 1;
      const xm = x0 + 1 + R() * (x1 - x0 - 2);
      const cell = 2 + Math.floor(R() * 3), cu = (cell % 4) / 4, cv = 1 - (Math.floor(cell / 4) + 1) / 2; // skip the flat red cola panel
      const zA = front + nz * 0.3 - (nz < 0 ? 1.4 : 0), zB = front + nz * 0.3 + (nz > 0 ? 1.4 : 0);
      const y0 = 4.4, y1 = 8.6, b = gb('billboard');
      // broad faces carry a period billboard ad instead of a flat neon slab
      b.wall(xm - 0.16, zB, xm - 0.16, zA, y0, y1, cu + 0.25, cu, cv, cv + 0.5, [1, 1, 1]);
      b.wall(xm + 0.16, zA, xm + 0.16, zB, y0, y1, cu, cu + 0.25, cv, cv + 0.5, [1, 1, 1]);
      gb('trim').box(xm - 0.18, xm + 0.18, Math.min(zA, zB), Math.max(zA, zB), y0 - 0.08, y0, [0.12, 0.12, 0.12], 4, 4, false);
      gb('trim').box(xm - 0.18, xm + 0.18, Math.min(zA, zB), Math.max(zA, zB), y1, y1 + 0.08, [0.12, 0.12, 0.12], 4, 4, false);
    }
  }

  neonTrim(gb, ax, az, bx, bz) {
    const c = [[1, 0.15, 0.6], [0.1, 0.9, 1], [1, 0.85, 0.2], [1, 0.2, 0.2]][Math.floor(this.R() * 4)];
    const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz), nx = -dz / l * 0.06, nz = dx / l * 0.06;
    const n = gb('neon');
    n.wall(ax + nx, az + nz, bx + nx, bz + nz, STOREFRONT_H - 0.12, STOREFRONT_H - 0.04, 0, 1, 0, 1, c);
    n.wall(ax + nx, az + nz, bx + nx, bz + nz, 2.95, 3.03, 0, 1, 0, 1, c);
  }

  buildPark(r, bx, bz, gb, addInst, halos) {
    const R = this.R;
    const ix0 = r.x0 + L.SIDE, ix1 = r.x1 - L.SIDE, iz0 = r.z0 + L.SIDE, iz1 = r.z1 - L.SIDE;
    gb('grass').top(ix0, ix1, iz0, iz1, L.CURB_H + 0.02, [1, 1, 1], 5, 5);
    // paths
    const pm = gb('side');
    const xm = (ix0 + ix1) / 2, zm = (iz0 + iz1) / 2;
    pm.top(xm - 1.5, xm + 1.5, iz0, iz1, L.CURB_H + 0.04, [0.9, 0.88, 0.85], 3, 3);
    pm.top(ix0, ix1, zm - 1.5, zm + 1.5, L.CURB_H + 0.04, [0.9, 0.88, 0.85], 3, 3);
    // low stone wall
    const tr = gb('trim'), wc = [0.45, 0.43, 0.4];
    tr.box(ix0, ix1, iz0, iz0 + 0.4, 0, 0.7, wc); tr.box(ix0, ix1, iz1 - 0.4, iz1, 0, 0.7, wc);
    tr.box(ix0, ix0 + 0.4, iz0, zm - 2, 0, 0.7, wc); tr.box(ix0, ix0 + 0.4, zm + 2, iz1, 0, 0.7, wc);
    tr.box(ix1 - 0.4, ix1, iz0, zm - 2, 0, 0.7, wc); tr.box(ix1 - 0.4, ix1, zm + 2, iz1, 0, 0.7, wc);
    for (let k = 0; k < 26; k++) {
      const x = ix0 + 2 + R() * (ix1 - ix0 - 4), z = iz0 + 2 + R() * (iz1 - iz0 - 4);
      if (Math.abs(x - xm) < 3 || Math.abs(z - zm) < 3) continue;
      addInst('tree', x, L.CURB_H, z, R() * 6, 0.8 + R() * 0.7, false);
    }
    for (let k = 0; k < 4; k++) addInst('bench', xm + (k < 2 ? -3 : 3), L.CURB_H, iz0 + 5 + k * 4, k < 2 ? Math.PI / 2 : -Math.PI / 2, 1, true);
    if (!(bx >= 4 && bx <= 7 && bz <= 1)) { // fountain in pocket parks
      tr.box(xm - 3, xm + 3, zm - 3, zm + 3, 0, 0.8, [0.55, 0.53, 0.5]);
      tr.box(xm - 0.5, xm + 0.5, zm - 0.5, zm + 0.5, 0.8, 2.2, [0.55, 0.53, 0.5]);
    }
  }

  blockProps(r, bx, bz, d, addInst, halos) {
    const R = this.R, y = L.CURB_H;
    // avenue lamps (west and east curbs): head at x = aveX +/- 8, z = m*23 + 11.5
    for (let m = Math.ceil((r.z0 - 11.5) / 23); m * 23 + 11.5 < r.z1; m++) {
      const z = m * 23 + 11.5;
      if (z < r.z0 + 1 || z > r.z1 - 1) continue;
      if (bx === 0) { addInst('lamp', L.aveX(0) + 10.5, y, z, Math.PI, 1, false); halos.push(L.aveX(0) + 8, 7.3, z); }
      addInst('lamp', L.aveX(bx + 1) - 10.5, y, z, 0, 1, false); halos.push(L.aveX(bx + 1) - 8, 7.3, z);
      addInst('lamp', L.aveX(bx + 1) + 10.5, y, z, Math.PI, 1, false); halos.push(L.aveX(bx + 1) + 8, 7.3, z);
      this.lamps.push([L.aveX(bx + 1) - 8, z]);
    }
    // street lamps (north/south curbs): head z = stZ(j) +/- 4.5, x = aveX + 26/52/78
    for (const k of [1, 2, 3]) {
      const x = L.aveX(bx) + k * 26;
      addInst('lamp', x, y, L.stZ(bz) + 6.5, Math.PI / 2, 1, false); halos.push(x, 7.3, L.stZ(bz) + 4.5);
      addInst('lamp', x, y, L.stZ(bz + 1) - 6.5, -Math.PI / 2, 1, false); halos.push(x, 7.3, L.stZ(bz + 1) - 4.5);
      if (bz === 0) { addInst('lamp', x, y, L.stZ(0) - 6.5, -Math.PI / 2, 1, false); halos.push(x, 7.3, L.stZ(0) - 4.5); }
    }
    if (d === 'park') return;
    // corner furniture
    const corners = [[r.x0 + 1.2, r.z0 + 1.2], [r.x1 - 1.2, r.z0 + 1.2], [r.x0 + 1.2, r.z1 - 1.2], [r.x1 - 1.2, r.z1 - 1.2]];
    corners.forEach(([x, z], k) => {
      const h = hash2(bx * 4 + k, bz * 9);
      if (h < 0.45) { const px = x + (k % 2 ? -1.6 : 1.6); addInst('phone', px, y, z, k % 2 ? Math.PI / 2 : -Math.PI / 2); this.payphones.push({ x: px + (k % 2 ? 0.7 : -0.7), z, px, pz: z, busy: null }); }
      else if (h < 0.6) addInst('mail', x + (k % 2 ? -1.2 : 1.2), y, z, 0);
      // police call boxes (1975 only; the chunk toggles them per era) on the opposite corner of the curb
      if (hash2(bx * 3 + k, bz * 13) < 0.18) { const cx = x + (k % 2 ? -0.4 : 0.4), cz = z + (k < 2 ? 2.6 : -2.6); addInst('callbox', cx, y, cz, k < 2 ? Math.PI : 0); this.callboxes.push({ x: cx, z: cz + (k < 2 ? -0.6 : 0.6), px: cx, pz: cz, busy: null, callbox: true }); }
      if (hash2(bz * 5 + k, bx) < 0.6) addInst('trash', x, y, z + (k < 2 ? 1.5 : -1.5));
      if (hash2(bz + k, bx * 7) < 0.35) addInst('news', x + (k % 2 ? -2.4 : 2.4), y, z, k < 2 ? Math.PI : 0);
    });
    // mid-block payphone on long avenue faces
    if (hash2(bx, bz * 11) < 0.5) { const x = r.x0 + 30 + hash2(bz, bx) * 20; addInst('phone', x, y, r.z1 - 1.0, 0); this.payphones.push({ x, z: r.z1 - 0.3, px: x, pz: r.z1 - 1.0, busy: null }); }
    // hydrants, trash piles, street trees
    for (let k = 0; k < 3; k++) {
      const x = r.x0 + 8 + R() * (r.x1 - r.x0 - 16);
      addInst('hydrant', x, y, R() < 0.5 ? r.z0 + 0.6 : r.z1 - 0.6, R() * 6);
    }
    const bagN = d === 'midtown' ? 1 : 4;
    for (let k = 0; k < bagN; k++) {
      const x = r.x0 + 6 + R() * (r.x1 - r.x0 - 12), north = R() < 0.5;
      addInst('bags', x, y, north ? r.z0 + 0.9 : r.z1 - 0.9, R() * 6, 0.8 + R() * 0.5);
    }
    if (d === 'eastside' || d === 'prewar' || d === 'kitchen') {
      for (let x = r.x0 + 9; x < r.x1 - 6; x += 9 + R() * 6) {
        if (R() < 0.55) addInst('tree', x, y, r.z0 + 1.0, R() * 6, 0.7 + R() * 0.3, false);
        if (R() < 0.55) addInst('tree', x + 3, y, r.z1 - 1.0, R() * 6, 0.7 + R() * 0.3, false);
      }
    }
    // subway entrance on avenue sidewalks
    if (hash2(bx * 3, bz * 17) < 0.18) {
      const x = r.x1 - 2.0, z = r.z0 + 7;
      addInst('subway', x, y, z, 0, 1, false);
      this.subways.push({ x, z });
    }
  }

  finishChunk(cx, cz, gbs, inst, halos, signalBulbs) {
    const chunk = { group: new THREE.Group(), detail: new THREE.Group(), center: new THREE.Vector3(), radius: 0, signals: null, graffitiHeavy: null };
    const F = getLook().materials;
    const x0 = L.aveX(cx * CHX), x1 = L.aveX(Math.min(L.NBX, (cx + 1) * CHX)), z0 = L.stZ(cz * CHZ), z1 = L.stZ(Math.min(L.NBZ, (cz + 1) * CHZ));
    chunk.center.set((x0 + x1) / 2, 0, (z0 + z1) / 2);
    chunk.radius = Math.hypot(x1 - x0, z1 - z0) / 2 + 30;
    // Batching seam: GBs whose slots share a look batchKey are merged into one mesh/material, with
    // optional per-vertex atlas rects. The stylized look keeps every slot separate (1 mesh per slot).
    const batches = new Map();
    for (const [k, g] of gbs) {
      const geo = g.build(); if (!geo) continue;
      const [slot, o] = this.slotOf(k);
      const fullSlot = slot + (o.style ? ':' + o.style : '');
      const rect = F.atlasRect(fullSlot);
      if (rect) { const n = geo.attributes.position.count, a = new Float32Array(n * 4); for (let q = 0; q < n; q++) a.set(rect, q * 4); geo.setAttribute('atlas', new THREE.BufferAttribute(a, 4)); }
      const bk = k === 'graffiti2' ? k : F.batchKey(fullSlot);
      if (!batches.has(bk)) batches.set(bk, { k, geos: [], material: bk === fullSlot || bk === k ? this.matFor(k) : mat(bk) });
      batches.get(bk).geos.push(geo);
    }
    for (const [, { k, geos, material }] of batches) {
      const geo = geos.length === 1 ? geos[0] : mergeGeometries(geos);
      const mesh = new THREE.Mesh(geo, material);
      mesh.castShadow = k.startsWith('f_') || k === 'trim';
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      if (k === 'graffiti2') chunk.graffitiHeavy = mesh;
      if (k === 'graffiti' || k === 'graffiti2' || k === 'mark') chunk.detail.add(mesh); else chunk.group.add(mesh);
    }
    for (const [k, { list, detail }] of inst) {
      const im = new THREE.InstancedMesh(this.PG[k], mat(k === 'callbox' ? 'callBox' : 'props'), list.length);
      im.userData.propKey = k;
      list.forEach((m, i) => im.setMatrixAt(i, m));
      im.computeBoundingSphere();
      im.castShadow = k === 'tree' || k === 'wtower' || k === 'lamp';
      im.receiveShadow = false;
      if (k === 'bags') chunk.bags = im;
      if (k === 'callbox') chunk.callboxes = im;
      (detail ? chunk.detail : chunk.group).add(im);
      if (k === 'lamp') { // emissive bulbs under the heads
        const bm = new THREE.InstancedMesh(this.PG.bulb, mat('lampBulb'), list.length);
        const off = new THREE.Matrix4().makeTranslation(2.6, 7.48, 0);
        list.forEach((m, i) => bm.setMatrixAt(i, m.clone().multiply(off)));
        bm.computeBoundingSphere();
        chunk.group.add(bm); chunk.bulbs = bm;
      }
      if (k === 'subway') {
        const gm = new THREE.InstancedMesh(this.PG.globe, mat('subwayGlobe'), list.length * 2);
        list.forEach((m, i) => {
          gm.setMatrixAt(i * 2, m.clone().multiply(new THREE.Matrix4().makeTranslation(-0.95, 2.3, 2.1)));
          gm.setMatrixAt(i * 2 + 1, m.clone().multiply(new THREE.Matrix4().makeTranslation(0.95, 2.3, 2.1)));
        });
        gm.computeBoundingSphere(); chunk.group.add(gm);
      }
    }
    if (halos.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(halos, 3));
      const pts = new THREE.Points(g, mat('lampHalo')); pts.frustumCulled = true; g.computeBoundingSphere();
      chunk.group.add(pts);
    }
    if (signalBulbs.length) {
      const n = signalBulbs.length * 3;
      const sm = new THREE.InstancedMesh(this.PG.sbulb, mat('signalBulb'), n);
      const m = new THREE.Matrix4();
      signalBulbs.forEach((s, k) => {
        for (let b = 0; b < 3; b++) { m.makeTranslation(s.x, s.y + 0.33 - b * 0.33, s.z); sm.setMatrixAt(k * 3 + b, m); sm.setColorAt(k * 3 + b, new THREE.Color(0x111111)); }
      });
      sm.computeBoundingSphere();
      chunk.group.add(sm);
      chunk.signals = { mesh: sm, list: signalBulbs, last: [] };
      this.signals.push(...signalBulbs);
    }
    chunk.group.add(chunk.detail);
    this.root.add(chunk.group);
    this.chunks.push(chunk);
  }

  buildGround() {
    // asphalt everywhere on land
    const w = L.CITY_MAX_X - L.CITY_MIN_X, d = L.CITY_MAX_Z - L.CITY_MIN_Z;
    const roadW = L.aveX(L.NBX) + L.AW, roadD = L.stZ(L.NBZ) + L.SWD;
    const rg = new THREE.PlaneGeometry(roadW, roadD);
    rg.rotateX(-Math.PI / 2);
    const uv = rg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * roadW / 9, uv.getY(i) * roadD / 9);
    const road = new THREE.Mesh(rg, mat('road'));
    road.position.set(L.aveX(L.NBX) / 2, 0, L.stZ(L.NBZ) / 2);
    road.receiveShadow = true;
    this.scene.add(road);
    // promenade ring (concrete) + land slab sides
    const gb = new GB(), c = [0.85, 0.84, 0.8];
    const ax0 = -L.AW / 2, ax1 = L.aveX(L.NBX) + L.AW / 2, az0 = -L.SWD / 2, az1 = L.stZ(L.NBZ) + L.SWD / 2;
    gb.box(L.CITY_MIN_X, ax0, L.CITY_MIN_Z, L.CITY_MAX_Z, -3, L.CURB_H, c, 3, 3);
    gb.box(ax1, L.CITY_MAX_X, L.CITY_MIN_Z, L.CITY_MAX_Z, -3, L.CURB_H, c, 3, 3);
    gb.box(ax0, ax1, L.CITY_MIN_Z, az0, -3, L.CURB_H, c, 3, 3);
    gb.box(ax0, ax1, az1, L.CITY_MAX_Z, -3, L.CURB_H, c, 3, 3);
    const prom = new THREE.Mesh(gb.build(), mat('sidewalk')); prom.receiveShadow = true; this.scene.add(prom);
    // railing along the water
    const rail = new GB(), rc = [0.2, 0.22, 0.2];
    const e = 0.4;
    rail.box(L.CITY_MIN_X, L.CITY_MIN_X + 0.1, L.CITY_MIN_Z, L.CITY_MAX_Z, L.CURB_H, 1.1, rc);
    rail.box(L.CITY_MAX_X - 0.1, L.CITY_MAX_X, L.CITY_MIN_Z, L.CITY_MAX_Z, L.CURB_H, 1.1, rc);
    rail.box(L.CITY_MIN_X, L.CITY_MAX_X, L.CITY_MIN_Z, L.CITY_MIN_Z + 0.1, L.CURB_H, 1.1, rc);
    rail.box(L.CITY_MIN_X, L.CITY_MAX_X, L.CITY_MAX_Z - 0.1, L.CITY_MAX_Z, L.CURB_H, 1.1, rc);
    this.scene.add(new THREE.Mesh(rail.build(), mat('trim')));
    // piers on the west side
    const pier = new GB();
    for (let k = 0; k < 6; k++) {
      const z = L.stZ(14 + k * 3);
      pier.box(L.CITY_MIN_X - 70, L.CITY_MIN_X, z - 9, z + 9, -3, 1.0, [0.45, 0.4, 0.35], 4, 4);
      pier.box(L.CITY_MIN_X - 62, L.CITY_MIN_X - 6, z - 7, z + 7, 1.0, 8, [0.55, 0.5, 0.45], 4, 4);
    }
    const pm = new THREE.Mesh(pier.build(), mat('trim')); this.scene.add(pm);
    // water
    this.water = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000, 1, 1), mat('water'));
    this.water.rotation.x = -Math.PI / 2; this.water.position.set(L.aveX(6), -1.0, L.stZ(15));
    this.scene.add(this.water);
  }

  buildEl() {
    // Elevated train over 3rd Ave
    const x = L.aveX(L.EL_AVE), gb = new GB(), steel = [0.22, 0.25, 0.24];
    const z0 = L.stZ(0) - 6, z1 = L.stZ(L.NBZ) + 6;
    const deckY = 8.2;
    gb.box(x - 8, x - 7.4, z0, z1, deckY - 1.1, deckY, steel, 4, 4); // girders
    gb.box(x + 7.4, x + 8, z0, z1, deckY - 1.1, deckY, steel, 4, 4);
    gb.box(x - 1.2, x - 0.6, z0, z1, deckY - 1.1, deckY, steel, 4, 4);
    gb.box(x + 0.6, x + 1.2, z0, z1, deckY - 1.1, deckY, steel, 4, 4);
    gb.box(x - 8, x + 8, z0, z1, deckY, deckY + 0.25, [0.18, 0.16, 0.15], 4, 4); // deck
    for (const t of [-3.5, 3.5]) for (const rr of [-0.75, 0.75]) gb.box(x + t + rr - 0.06, x + t + rr + 0.06, z0, z1, deckY + 0.25, deckY + 0.45, [0.4, 0.38, 0.36], 4, 4);
    this.elColumns = [];
    for (let z = z0 + 4; z < z1; z += 15) {
      const j = Math.round(z / L.PZ);
      if (Math.abs(z - L.stZ(j)) < L.SWD / 2 + 1) continue;
      for (const s of [-1, 1]) { gb.box(x + s * 9.4 - 0.3, x + s * 9.4 + 0.3, z - 0.3, z + 0.3, 0, deckY - 1.1, steel, 4, 4); this.elColumns.push([x + s * 9.4, z]); }
      gb.box(x - 9.7, x + 9.7, z - 0.25, z + 0.25, deckY - 1.6, deckY - 1.1, steel, 4, 4);
      for (let q = -8; q < 8; q += 2) gb.box(x + q, x + q + 0.15, z - 7.5, z + 7.5, deckY - 1.1, deckY - 0.95, steel, 4, 4);
    }
    // stations
    this.elStations = [];
    for (const j of [6, 15, 24]) {
      const z = L.stZ(j) + L.PZ / 2;
      gb.box(x - 9.5, x - 5.5, z - 30, z + 30, deckY, deckY + 1.1, [0.3, 0.28, 0.26], 4, 4);
      gb.box(x + 5.5, x + 9.5, z - 30, z + 30, deckY, deckY + 1.1, [0.3, 0.28, 0.26], 4, 4);
      gb.box(x - 9.6, x - 5.4, z - 25, z + 25, deckY + 4.2, deckY + 4.5, [0.25, 0.3, 0.27], 4, 4);
      gb.box(x + 5.4, x + 9.6, z - 25, z + 25, deckY + 4.2, deckY + 4.5, [0.25, 0.3, 0.27], 4, 4);
      this.elStations.push(z);
    }
    const mesh = new THREE.Mesh(gb.build(), mat('trim')); mesh.castShadow = true; mesh.receiveShadow = true;
    this.scene.add(mesh);
    this.elDeckY = deckY;
  }

  buildSkyline() {
    // distant boroughs across the rivers: simple boxes with lit window materials (heavily fogged)
    const R = mulberry32(99);
    const gbs = {};
    const put = (style, x, z, w, d, h) => {
      const f = this.T.facades[style]; if (!gbs[style]) gbs[style] = new GB();
      const g = gbs[style], c = [0.7, 0.7, 0.72], us = (t) => t / f.mw, vs = (y) => y / f.mh;
      g.wall(x, z + d, x + w, z + d, 0, h, us(x), us(x + w), 0, vs(h), c);
      g.wall(x + w, z + d, x + w, z, 0, h, us(z + d), us(z), 0, vs(h), c);
      g.wall(x + w, z, x, z, 0, h, us(x + w), us(x), 0, vs(h), c);
      g.wall(x, z, x, z + d, 0, h, us(z), us(z + d), 0, vs(h), c);
    };
    for (let k = 0; k < 260; k++) {
      const side = k % 3; let x, z;
      if (side === 0) { x = L.CITY_MIN_X - 450 - R() * 500; z = -300 + R() * 2000; }
      else if (side === 1) { x = L.CITY_MAX_X + 350 + R() * 500; z = -300 + R() * 2000; }
      else { x = -200 + R() * 1700; z = L.CITY_MAX_Z + 400 + R() * 500; }
      const st = R() < 0.3 ? 'modern' : R() < 0.6 ? 'prewar' : 'tenement';
      put(st, x, z, 15 + R() * 30, 15 + R() * 30, st === 'modern' ? 40 + R() * 100 : 10 + R() * 30);
    }
    for (const [s, g] of Object.entries(gbs)) this.scene.add(new THREE.Mesh(g.build(), mat('facade', { style: s })));
  }

  // ---------------------------------------------------------------------------------------------
  update(camPos, t, night, drawDist, era) {
    // emissive response of world materials is owned by the look (materials.update)
    this._sigT = (this._sigT || 0) + 1;
    const doSignals = this._sigT % 6 === 0;
    for (const c of this.chunks) {
      const dd = Math.hypot(c.center.x - camPos.x, c.center.z - camPos.z) - c.radius;
      c.group.visible = dd < drawDist;
      c.detail.visible = dd < 120;
      if (c.graffitiHeavy) c.graffitiHeavy.visible = era !== 1995;
      if (c.bags) c.bags.visible = era !== 1995;
      if (c.callboxes) c.callboxes.visible = era === 1975;
      if (doSignals && c.signals && dd < 150) this.updateSignals(c.signals, t);
    }
  }
  updateSignals(S, t) {
    const red = new THREE.Color(1.6, 0.08, 0.05), yel = new THREE.Color(1.6, 0.9, 0.05), grn = new THREE.Color(0.1, 1.5, 0.6), off = new THREE.Color(0.06, 0.06, 0.05);
    let changed = false;
    S.list.forEach((s, k) => {
      const st = L.lightState(s.i, s.j, s.axis, t);
      if (S.last[k] === st) return;
      S.last[k] = st; changed = true;
      S.mesh.setColorAt(k * 3, st === 'R' ? red : off);
      S.mesh.setColorAt(k * 3 + 1, st === 'Y' ? yel : off);
      S.mesh.setColorAt(k * 3 + 2, st === 'G' ? grn : off);
    });
    if (changed) S.mesh.instanceColor.needsUpdate = true;
  }
}

