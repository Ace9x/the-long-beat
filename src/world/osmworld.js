// Real-map world: builds the stylized city from OpenStreetMap data (public/maps/<name>.json, made by
// tools/build-osm.mjs). Map data © OpenStreetMap contributors, ODbL. Streets, building footprints + heights,
// shop locations, parks and the elevated lines are real; facades, signs and props are our stylized kits.
// Also answers the spatial queries layout.js delegates to it (isSolid, resolveCircle, surfaceAt, locationName…)
// and provides sidewalk / lane navigation for the ambient crowd and traffic.
import * as THREE from 'three';
import * as L from './layout.js';
import { City, GB, STYLE_FLOOR, STOREFRONT_H, streetFaceDetail } from './city.js';
import { mat } from '../render/registry.js';
import { setLampGrid } from '../render/citylight.js';
import { mulberry32, hash2, rand, dampAngle } from '../core/util.js';
import { SHOP_SIGNS, SIGN_COLS, SIGN_ROWS, NEON_N, WIN_NEON } from './textures.js';

const TILE = 200, CELL = 20, LAMP_CELL = 20;
const COMM = new Set(['primary', 'secondary', 'tertiary', 'primary_link']);
const abbr = (s) => s.replace(/\bAvenue\b/g, 'Ave').replace(/\bStreet\b/g, 'St').replace(/\bDoctor\b/g, 'Dr').replace(/\bJunior\b/g, 'Jr').replace(/\bBoulevard\b/g, 'Blvd').replace(/\bPlace\b/g, 'Pl').replace(/\bEast\b/g, 'E');
// awning colours by storefront cell (bodega green, pawn red, records yellow…)
const AWN = { 0: [0.12, 0.34, 0.16], 14: [0.12, 0.34, 0.16], 3: [0.55, 0.1, 0.09], 8: [0.72, 0.52, 0.1], 1: [0.55, 0.12, 0.1], 10: [0.13, 0.2, 0.42], 2: [0.4, 0.12, 0.3], 7: [0.6, 0.15, 0.08], 15: [0.15, 0.3, 0.45] };
const AWN_ANY = [[0.55, 0.1, 0.1], [0.1, 0.3, 0.15], [0.12, 0.15, 0.35], [0.5, 0.35, 0.1]];
const GENERIC_CELLS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 13, 14, 15];

function segDist(px, pz, ax, az, bx, bz) { // distance + param t
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
  let t = ((px - ax) * dx + (pz - az) * dz) / l2; t = t < 0 ? 0 : t > 1 ? 1 : t;
  const x = ax + dx * t, z = az + dz * t;
  return { d: Math.hypot(px - x, pz - z), t, x, z };
}
function inPoly(x, z, p) {
  let c = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const a = p[i], b = p[j];
    if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}
function polyArea(p) { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; }

class Grid { // uniform bucket grid of items over the map
  constructor(x0, z0, w, d, cell) { this.x0 = x0; this.z0 = z0; this.cell = cell; this.nx = Math.ceil(w / cell); this.nz = Math.ceil(d / cell); this.b = new Array(this.nx * this.nz); }
  addBox(item, x0, z0, x1, z1) {
    const c = this.cell, i0 = Math.max(0, Math.floor((x0 - this.x0) / c)), i1 = Math.min(this.nx - 1, Math.floor((x1 - this.x0) / c));
    const j0 = Math.max(0, Math.floor((z0 - this.z0) / c)), j1 = Math.min(this.nz - 1, Math.floor((z1 - this.z0) / c));
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) (this.b[j * this.nx + i] ||= []).push(item);
  }
  at(x, z) { const i = Math.floor((x - this.x0) / this.cell), j = Math.floor((z - this.z0) / this.cell); if (i < 0 || j < 0 || i >= this.nx || j >= this.nz) return null; return this.b[j * this.nx + i] || null; }
  near(x, z, r, out) { // unique items in cells overlapping the square
    const c = this.cell, i0 = Math.max(0, Math.floor((x - r - this.x0) / c)), i1 = Math.min(this.nx - 1, Math.floor((x + r - this.x0) / c));
    const j0 = Math.max(0, Math.floor((z - r - this.z0) / c)), j1 = Math.min(this.nz - 1, Math.floor((z + r - this.z0) / c));
    out.length = 0; const seen = this._seen ||= new Set(); seen.clear();
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const b = this.b[j * this.nx + i]; if (b) for (const it of b) if (!seen.has(it)) { seen.add(it); out.push(it); } }
    return out;
  }
}

export async function loadMap(name, base = document.baseURI) {
  const r = await fetch(new URL(`maps/${name}.json`, base)); if (!r.ok) throw new Error('map ' + name + ' ' + r.status);
  return r.json();
}


// OSM shop kind (old 16-cell code from tools/build-osm.mjs) -> fitting SHOP_SIGNS entries
const SIGN_FOR = { 0: [1, 6, 23, 45, 47, 43, 29], 1: [0, 34, 48], 2: [3, 52], 3: [7, 22], 4: [15, 53, 54], 5: [27, 28, 63], 6: [38, 61, 5], 7: [11, 26, 56], 8: [8, 42], 9: [41, 57], 10: [9, 10, 13, 25, 36, 46, 49, 60], 11: [12, 32], 12: [35, 57], 13: [18, 44, 50], 14: [1, 6, 40], 15: [33, 62] };
const FRAME_COLS = [[0.16, 0.2, 0.17], [0.28, 0.12, 0.1], [0.14, 0.15, 0.2], [0.32, 0.26, 0.18], [0.1, 0.1, 0.1], [0.42, 0.38, 0.32], [0.18, 0.24, 0.3]];
const AWN_COLS = [[0.55, 0.08, 0.07], [0.08, 0.32, 0.14], [0.1, 0.14, 0.38], [0.6, 0.42, 0.08], [0.12, 0.12, 0.12], [0.5, 0.1, 0.3], [0.85, 0.82, 0.74]];
// One modelled shopfront on facade edge e between t0..t1 (metres along the edge). Outward normal n = (-dz, dx).
function shopfront(gb, tr, e, t0, t1, sign, R, H) {
  const SH = STOREFRONT_H, nx = -e.dz, nz = e.dx, D = 2.4; // interior depth
  const P = (t, o) => [e.ax + e.dx * t + nx * o, e.az + e.dz * t + nz * o];
  const wallAt = (g, ta, tb, o, y0, y1, u0, u1, v0, v1, col = [1, 1, 1]) => { const [ax, az] = P(ta, o), [bx, bz] = P(tb, o); g.wall(ax, az, bx, bz, y0, y1, u0, u1, v0, v1, col); };
  const S = SHOP_SIGNS[sign], itype = S[4], fc = FRAME_COLS[Math.floor(R() * FRAME_COLS.length)];
  const gated = R() < 0.2;
  const pw = 0.32, g0 = t0 + pw, g1 = t1 - pw;
  // pilasters + cornice band + sign backing
  tr.obox(e.ax, e.az, e.dx, e.dz, t0, t0 + pw, -0.02, 0.2, 0, SH - 0.9, fc);
  tr.obox(e.ax, e.az, e.dx, e.dz, t1 - pw, t1, -0.02, 0.2, 0, SH - 0.9, fc);
  tr.obox(e.ax, e.az, e.dx, e.dz, t0 + 0.12, t0 + pw - 0.08, 0.2, 0.26, 0.1, SH - 1.0, [fc[0] * 1.4, fc[1] * 1.4, fc[2] * 1.4]); // fluting highlight
  tr.obox(e.ax, e.az, e.dx, e.dz, t1 - pw + 0.08, t1 - 0.12, 0.2, 0.26, 0.1, SH - 1.0, [fc[0] * 1.4, fc[1] * 1.4, fc[2] * 1.4]);
  tr.obox(e.ax, e.az, e.dx, e.dz, t0, t1, -0.02, 0.16, SH - 1.08, SH - 0.08, [0.12, 0.11, 0.1]);
  tr.obox(e.ax, e.az, e.dx, e.dz, t0 - 0.05, t1 + 0.05, -0.02, 0.3, SH - 0.08, SH + 0.12, fc); // cornice over the sign
  // sign band
  const cu = (sign % SIGN_COLS) / SIGN_COLS, cv = 1 - (Math.floor(sign / SIGN_COLS) + 1) / SIGN_ROWS;
  wallAt(gb('shopSign'), t0 + 0.08, t1 - 0.08, 0.165, SH - 1.0, SH - 0.16, cu + 0.001, cu + 1 / SIGN_COLS - 0.001, cv + 0.002, cv + 1 / SIGN_ROWS - 0.002);
  const top = SH - 1.1;
  if (gated) { // roll-down gate, housing box above it
    const gc = Math.floor(R() * 4) / 4;
    wallAt(gb('gate'), g0, g1, 0.04, 0, top - 0.3, gc, gc + 0.25, 0, 1);
    tr.obox(e.ax, e.az, e.dx, e.dz, g0, g1, -0.02, 0.32, top - 0.32, top, [0.38, 0.38, 0.36]);
    tr.obox(e.ax, e.az, e.dx, e.dz, g0, g0 + 0.08, 0, 0.1, 0, top - 0.3, [0.25, 0.25, 0.24]); tr.obox(e.ax, e.az, e.dx, e.dz, g1 - 0.08, g1, 0, 0.1, 0, top - 0.3, [0.25, 0.25, 0.24]);
    wallAt(tr, g0, g1, -0.3, 0, top, 0, 1, 0, 1, [0.1, 0.09, 0.08]); // behind the gate (no void)
    return;
  }
  // interior box: back wall painting + side walls + lit ceiling + floor
  const iu = (itype % 4) / 4, iv = 1 - (Math.floor(itype / 4) + 1) / 2, IU = 0.25, IV = 0.5;
  const ig = gb('interior');
  wallAt(ig, g0, g1, -D, 0, top, iu + 0.002, iu + IU - 0.002, iv + 0.004, iv + IV * 0.97);
  { const [ax, az] = P(g0, 0), [bx, bz] = P(g0, -D); ig.wall(ax, az, bx, bz, 0, top, iu + 0.004, iu + 0.03, iv + 0.004, iv + IV * 0.97, [0.8, 0.8, 0.8]); }
  { const [ax, az] = P(g1, -D), [bx, bz] = P(g1, 0); ig.wall(ax, az, bx, bz, 0, top, iu + IU - 0.03, iu + IU - 0.004, iv + 0.004, iv + IV * 0.97, [0.8, 0.8, 0.8]); }
  { const a = P(g0, 0), b = P(g1, 0), c = P(g1, -D), d = P(g0, -D), v = iv + IV * 0.985;
    ig.quad([a[0], top, a[1]], [d[0], top, d[1]], [c[0], top, c[1]], [b[0], top, b[1]], [0, -1, 0], [iu + 0.02, v, iu + 0.02, v - 0.006, iu + IU - 0.02, v - 0.006, iu + IU - 0.02, v], [1, 1, 1]);
    tr.quad([a[0], 0.02, a[1]], [b[0], 0.02, b[1]], [c[0], 0.02, c[1]], [d[0], 0.02, d[1]], [0, 1, 0], [0, 0, 1, 0, 1, 1, 0, 1], [0.32, 0.29, 0.26]); }
  // display counter / window display just inside the glass
  tr.obox(e.ax, e.az, e.dx, e.dz, g0 + 0.1, g1 - 0.1, -0.75, -0.2, 0, 0.62, [0.3, 0.24, 0.18]);
  // bulkhead (kick plate), transom bar, mullions, door
  tr.obox(e.ax, e.az, e.dx, e.dz, g0, g1, -0.12, 0.06, 0, 0.55, [fc[0] * 0.8, fc[1] * 0.8, fc[2] * 0.8]);
  tr.obox(e.ax, e.az, e.dx, e.dz, g0, g1, -0.12, 0.05, top - 0.12, top, fc);
  tr.obox(e.ax, e.az, e.dx, e.dz, g0, g1, -0.12, 0.04, top - 0.75, top - 0.68, fc); // transom bar
  const doorLeft = R() < 0.5, dw = Math.min(1.1, (g1 - g0) * 0.3), d0 = doorLeft ? g0 + 0.15 : g1 - 0.15 - dw, d1 = d0 + dw;
  for (const t of [d0 - 0.05, d1]) tr.obox(e.ax, e.az, e.dx, e.dz, t, t + 0.06, -0.14, 0.04, 0, top - 0.68, fc);
  const mids = Math.max(1, Math.round((g1 - g0 - dw) / 2.4));
  const w0 = doorLeft ? d1 + 0.05 : g0, w1 = doorLeft ? g1 : d0 - 0.05;
  for (let m = 1; m < mids; m++) { const t = w0 + (w1 - w0) * m / mids; tr.obox(e.ax, e.az, e.dx, e.dz, t - 0.03, t + 0.03, -0.14, 0.03, 0.55, top - 0.68, fc); }
  tr.obox(e.ax, e.az, e.dx, e.dz, d0 + 0.05, d1 - 0.05, -0.1, -0.06, 0.95, 1.0, [0.7, 0.68, 0.6]); // push bar
  // glass (one sheet, slightly in front of the mullions' back)
  wallAt(gb('glass'), g0, g1, -0.05, 0.55, top - 0.12, 0, 1, 0, 1);
  wallAt(gb('glass'), d0, d1, -0.05, 0.02, 0.55, 0, 1, 0, 1);
  // window neon hanging behind the glass
  if (R() < 0.6) {
    const wn = Math.floor(R() * WIN_NEON.length), ww = 1.1, t = w0 + 0.3 + R() * Math.max(0.1, w1 - w0 - ww - 0.6), y = 1.6 + R() * 0.8;
    wallAt(gb('winNeon'), t, t + ww, -0.12, y, y + ww * 0.25, 0, 1, 1 - (wn + 1) / 8 + 0.002, 1 - wn / 8 - 0.002);
  }
  // awning below the sign band (striped by alternating shades)
  if (R() < 0.55) {
    const ac = AWN_COLS[Math.floor(R() * AWN_COLS.length)], out = 1.2 + R() * 0.4, ya = top - 0.05, yb = top - 0.85;
    const strip = Math.max(1, Math.round((t1 - t0) / 0.5));
    for (let k2 = 0; k2 < strip; k2++) {
      const ta = t0 + (t1 - t0) * k2 / strip, tb = t0 + (t1 - t0) * (k2 + 1) / strip, col = k2 % 2 && R() < 0.9 ? [ac[0] * 0.45 + 0.45, ac[1] * 0.45 + 0.43, ac[2] * 0.45 + 0.4] : ac;
      const A = P(ta, 0), B2 = P(tb, 0), C2 = P(tb, out), D2 = P(ta, out);
      tr.quad([D2[0], yb, D2[1]], [C2[0], yb, C2[1]], [B2[0], ya, B2[1]], [A[0], ya, A[1]], [nx * 0.6, 0.8, nz * 0.6], [0, 0, 1, 0, 1, 1, 0, 1], col);
      tr.quad([D2[0], yb - 0.32, D2[1]], [C2[0], yb - 0.32, C2[1]], [C2[0], yb, C2[1]], [D2[0], yb, D2[1]], [nx, 0, nz], [0, 0, 1, 0, 1, 1, 0, 1], col);
    }
    for (const t of [t0, t1]) { const A = P(t, 0), C2 = P(t, out); const dir = t === t0 ? -1 : 1; tr.quad(...(dir < 0 ? [[C2[0], yb - 0.32, C2[1]], [A[0], ya - 0.32, A[1]], [A[0], ya, A[1]], [C2[0], yb, C2[1]]] : [[A[0], ya - 0.32, A[1]], [C2[0], yb - 0.32, C2[1]], [C2[0], yb, C2[1]], [A[0], ya, A[1]]]), [e.dx * dir, 0, e.dz * dir], [0, 0, 1, 0, 1, 1, 0, 1], [ac[0] * 0.7, ac[1] * 0.7, ac[2] * 0.7]); }
  }
}
export class OSMWorld extends City {
  constructor(scene, T, map) {
    super(scene, T, { custom: true });
    this.map = map; this.isMap = true;
    const [hx, hz] = map.half, M = 40;
    this.bounds = { x0: -hx - M, x1: hx + M, z0: -hz - M, z1: hz + M };
    const B = this.bounds, W = B.x1 - B.x0, D = B.z1 - B.z0;
    this.segGrid = new Grid(B.x0, B.z0, W, D, CELL);
    this.bGrid = new Grid(B.x0, B.z0, W, D, CELL);
    this._tmp = []; this._tmp2 = [];
    this.stats = { streetEdges: 0, storeEdges: 0 }; this.neonSpots = []; this.storeCells = [];
    this.prepRoads(); this.prepBuildings(); this.prepShops();
    this.findJunctions();
    // tiles
    const tiles = new Map(), tileOf = (x, z) => { const k = Math.floor((x - B.x0) / TILE) + ':' + Math.floor((z - B.z0) / TILE); if (!tiles.has(k)) tiles.set(k, this.newTile(k)); return tiles.get(k); };
    this.tileOf = tileOf;
    this.placeLamps(tileOf);
    for (const b of this.blds) this.building(b, tileOf(b.cx, b.cz));
    this.buildRoads(tileOf);
    this.buildParks(tileOf);
    this.streetProps(tileOf);
    this.buildEl(tileOf);
    for (const [k, t] of tiles) {
      this.finishChunk(0, 0, t.gbs, t.inst, t.halos, []);
      const c = this.chunks[this.chunks.length - 1], [i, j] = k.split(':').map(Number);
      c.center.set(B.x0 + (i + 0.5) * TILE, 0, B.z0 + (j + 0.5) * TILE); c.radius = TILE * 0.71 + 60;
    }
    this.buildGround();
    this.buildSkyline();
    this.prepNav();
  }
  newTile() {
    const gbs = new Map(), inst = new Map(), halos = [];
    return {
      gbs, inst, halos,
      gb: (k) => { let g = gbs.get(k); if (!g) { g = new GB(); gbs.set(k, g); } return g; },
      add: (k, x, y, z, ry = 0, s = 1, detail = true) => {
        if (!inst.has(k)) inst.set(k, { list: [], detail });
        inst.get(k).list.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), new THREE.Vector3(s, s, s)));
      },
    };
  }

  // ---------------- data prep ----------------
  prepRoads() {
    this.roads = []; this.segs = [];
    for (const r of this.map.roads) {
      const svc = r.c === 'service';
      const w = svc ? 4.6 : r.w, hw = w / 2;
      const road = { ...r, hw, svc, comm: COMM.has(r.c), label: r.n ? abbr(r.n) : '', segs: [] };
      for (let i = 0; i < r.p.length - 1; i++) {
        const [ax, az] = r.p[i], [bx, bz] = r.p[i + 1], len = Math.hypot(bx - ax, bz - az); if (len < 0.05) continue;
        const Bd = this.bounds, out = (x, z) => x < Bd.x0 - 30 || x > Bd.x1 + 30 || z < Bd.z0 - 30 || z > Bd.z1 + 30;
        if (out(ax, az) && out(bx, bz)) continue;
        const s = { road, ax, az, bx, bz, len, dx: (bx - ax) / len, dz: (bz - az) / len, hw };
        road.segs.push(s); this.segs.push(s);
        this.segGrid.addBox(s, Math.min(ax, bx) - hw - 2, Math.min(az, bz) - hw - 2, Math.max(ax, bx) + hw + 2, Math.max(az, bz) + hw + 2);
      }
      if (road.segs.length) this.roads.push(road);
    }
  }
  // nearest road segment (optionally filtered) within r of the point
  nearSeg(x, z, r = 30, filt = null) {
    let best = null, bd = 1e9;
    for (const s of this.segGrid.near(x, z, r, this._tmp)) {
      if (filt && !filt(s)) continue;
      const q = segDist(x, z, s.ax, s.az, s.bx, s.bz);
      if (q.d < bd) { bd = q.d; best = s; best._q = q; }
    }
    return best && bd <= r ? { s: best, d: bd, q: best._q } : null;
  }
  roadDepth(x, z, except = null) { // >0 means inside some road's carriageway by that many metres
    let m = -1e9;
    const b = this.segGrid.at(x, z); if (!b) return m;
    for (const s of b) { if (s.road === except) continue; const d = s.hw - segDist(x, z, s.ax, s.az, s.bx, s.bz).d; if (d > m) m = d; }
    return m;
  }
  prepBuildings() {
    this.blds = [];
    for (const b of this.map.buildings) {
      let p = b.p.map(q => [q[0], q[1]]);
      if (polyArea(p) > 0) p.reverse(); // outward normal (-dz,dx)
      let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, cx = 0, cz = 0;
      for (const [x, z] of p) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); cx += x / p.length; cz += z / p.length; }
      const area = Math.abs(polyArea(p));
      if (area < 6) continue;
      const bl = { p, x0, x1, z0, z1, cx, cz, area, h: b.h, k: b.k };
      this.blds.push(bl); this.bGrid.addBox(bl, x0, z0, x1, z1);
    }
  }
  prepShops() {
    this.shopGrid = new Grid(this.bounds.x0, this.bounds.z0, this.bounds.x1 - this.bounds.x0, this.bounds.z1 - this.bounds.z0, 40);
    for (const s of this.map.shops) { s.used = false; this.shopGrid.addBox(s, s.x, s.z, s.x, s.z); }
  }
  nearShop(x, z, r) {
    let best = null, bd = r;
    for (const s of this.shopGrid.near(x, z, r, this._tmp2)) { const d = Math.hypot(s.x - x, s.z - z); if (d < bd) { bd = d; best = s; } }
    return best;
  }
  findJunctions() {
    // a junction = a road endpoint that lies on another road (or several roads sharing an endpoint)
    const J = [];
    for (const r of this.roads) {
      if (r.svc) continue;
      for (const [x, z] of [r.p[0], r.p[r.p.length - 1]]) {
        const others = new Set();
        for (const s of this.segGrid.near(x, z, 1, this._tmp)) if (s.road !== r && !s.road.svc && segDist(x, z, s.ax, s.az, s.bx, s.bz).d < 1.0) others.add(s.road);
        if (!others.size) continue;
        let j = J.find(q => Math.hypot(q.x - x, q.z - z) < 4);
        if (!j) { j = { x, z, roads: new Set() }; J.push(j); }
        j.roads.add(r); for (const o of others) j.roads.add(o);
      }
    }
    this.junctions = J.filter(j => j.roads.size >= 2);
    for (const j of this.junctions) j.maxHw = Math.max(...[...j.roads].map(r => r.hw));
  }

  // ---------------- buildings ----------------
  styleFor(b, R) {
    const H = b.h, k = b.k;
    if (/garage|shed|carport|roof|kiosk|hut/.test(k) || H < 4.2) return 'warehouse';
    if (/industrial|warehouse|manufacture|depot|transportation/.test(k)) return b.area > 900 ? 'warehouse' : 'loft';
    if (H > 45) return R() < 0.5 ? 'prewar' : 'prewar2';
    if (H >= 18) return R() < 0.5 ? 'prewar' : 'prewar2';
    if (H >= 11.5) return R() < 0.55 ? 'tenement' : 'tenement2';
    if (/school|church|civic|public|hospital|commercial|retail/.test(k)) return 'loft';
    return R() < 0.62 ? 'brownstone' : 'tenement2';
  }
  building(b, tile) {
    const R = mulberry32((Math.round(b.cx * 13) * 7919 + Math.round(b.cz * 17)) | 0);
    const style = this.styleFor(b, R), f = this.T.facades[style] || this.T.facades.tenement;
    const H = Math.min(140, Math.max(style === 'warehouse' ? 3.4 : 4, b.h));
    const gb = tile.gb, fg = gb('f_' + style), p = b.p, n = p.length;
    const BR = [[1.08, 0.86, 0.78], [0.95, 0.78, 0.7], [1.12, 1.0, 0.86], [0.86, 0.8, 0.76], [1.0, 0.94, 0.9], [1.15, 0.92, 0.8], [0.78, 0.7, 0.66], [1.05, 1.02, 0.98]];
    const br = BR[Math.floor(R() * BR.length)], tint = 0.8 + R() * 0.32, col = [tint * br[0], tint * br[1], tint * br[2]]; // varied brick / paint colours
    const ub = Math.floor(R() * 40), vb = Math.floor(R() * 20);
    // classify edges: which face a street, which get storefronts
    const edges = [];
    let storeAny = false;
    for (let i = 0; i < n; i++) {
      const [ax, az] = p[i], [bx, bz] = p[(i + 1) % n], len = Math.hypot(bx - ax, bz - az);
      const e = { ax, az, bx, bz, len, dx: (bx - ax) / (len || 1), dz: (bz - az) / (len || 1), street: false, store: false, road: null };
      if (len >= 3) {
        const mx = (ax + bx) / 2, mz = (az + bz) / 2, nx = -e.dz, nz = e.dx;
        const hit = this.nearSeg(mx + nx * 3, mz + nz * 3, 14, s => !s.road.svc && Math.abs(s.dx * e.dx + s.dz * e.dz) > 0.75);
        if (hit && hit.d - hit.s.hw < 8 && ((mx + nx * 3 - hit.q.x) * nx + (mz + nz * 3 - hit.q.z) * nz) < 0.5) { e.street = true; e.road = hit.s.road; }
        const nearShop = this.nearShop(mx + nx * 2, mz + nz * 2, 12);
        this.stats.streetEdges += e.street ? 1 : 0;
        if (e.street && H >= 5.5 && H < 40 && style !== 'warehouse' && len >= 4.5 && (e.road.comm || nearShop)) { e.store = true; storeAny = true; this.stats.storeEdges++; }
      }
      edges.push(e);
    }
    // walls
    let u = 0;
    for (const e of edges) {
      const y0 = e.store ? STOREFRONT_H : 0, us = (t) => (u + t) / f.mw + ub, vs = (y) => y / f.mh + vb;
      if (e.len > 0.05) fg.wall(e.ax, e.az, e.bx, e.bz, y0, H, us(0), us(e.len), vs(y0), vs(H), col);
      u += e.len;
    }
    // roof
    const contour = p.map(q => new THREE.Vector2(q[0], q[1]));
    let tris = [];
    try { tris = THREE.ShapeUtils.triangulateShape(contour, []); } catch { tris = []; }
    const rf = gb('roof'), up = [0, 1, 0];
    for (const t of tris) {
      let [a, bb, c] = t.map(i => p[i]);
      const cy = (bb[0] - a[0]) * (c[1] - a[1]) - (bb[1] - a[1]) * (c[0] - a[0]);
      if (cy > 0) [bb, c] = [c, bb]; // three.js front face CCW from +y
      rf.tri([a[0], H, a[1]], [bb[0], H, bb[1]], [c[0], H, c[1]], up, [a[0] / 6, -a[1] / 6, bb[0] / 6, -bb[1] / 6, c[0] / 6, -c[1] / 6], [1, 1, 1]);
    }
    // cornice + parapet
    const tr = gb('trim'), pc = style === 'warehouse' ? [0.36, 0.33, 0.3] : style === 'brownstone' ? [0.3, 0.2, 0.16] : [0.34, 0.29, 0.25];
    const ov = style === 'tenement' || style === 'tenement2' || style === 'brownstone' || style === 'prewar' ? 0.45 : 0.1;
    for (const e of edges) {
      if (e.len < 0.8) continue;
      const big = e.street && e.len > 3;
      tr.obox(e.ax, e.az, e.dx, e.dz, 0, e.len, -0.25, big ? ov : 0.06, H - 0.1, H + (big ? 0.35 : 0.2), pc);
      if (style !== 'warehouse') tr.obox(e.ax, e.az, e.dx, e.dz, 0, e.len, -0.25, 0, H + 0.3, H + 0.9, pc);
    }
    // storefronts: modelled shopfronts (pilasters, sign band, bulkhead, recessed glass over a lit interior box, door,
    // roll-down gates, awnings, window neon). Signs come from SHOP_SIGNS (fictional period businesses).
    if (storeAny) {
      const used = new Set();
      for (const e of edges) {
        if (!e.store) { if (e.len > 0.05) gb('trim').wall(e.ax, e.az, e.bx, e.bz, 0, STOREFRONT_H, 0, 1, 0, 1, [0.3, 0.27, 0.25]); continue; }
        const k = Math.max(1, Math.round(e.len / (5.5 + R() * 2.5)));
        const nx = -e.dz, nz = e.dx;
        for (let q = 0; q < k; q++) {
          const t0 = q / k * e.len, t1 = (q + 1) / k * e.len, w = t1 - t0;
          const mx = e.ax + e.dx * (t0 + t1) / 2 + nx * 2, mz = e.az + e.dz * (t0 + t1) / 2 + nz * 2;
          const shop = this.nearShop(mx, mz, 14);
          let sign;
          if (shop && !shop.used) { shop.used = true; const l = SIGN_FOR[shop.cell] || [0]; sign = l[Math.floor(R() * l.length)]; }
          else { do sign = Math.floor(R() * SHOP_SIGNS.length); while (used.has(sign) && R() < 0.9); }
          used.add(sign);
          this.storeCells.push({ sign, x: mx, z: mz });
          shopfront(gb, tr, e, t0, t1, sign, R, H);
        }
        // vertical neon blade signs sticking out over the sidewalk
        if (H > 4.5 && e.len > 4) for (let t = 1.2 + R() * 2.5; t < e.len - 1.5; t += 5 + R() * 7) {
          if (R() > 0.8) continue;
          const cell = Math.floor(R() * NEON_N), u0 = cell / NEON_N + 0.001, u1 = (cell + 1) / NEON_N - 0.001, y0 = STOREFRONT_H + 0.5, y1 = Math.min(Math.max(H - 0.4, y0 + 2.4), y0 + 3.4 + R() * 1.6);
          const px = e.ax + e.dx * t, pz = e.az + e.dz * t, nx = -e.dz, nz = e.dx, o0 = 0.35, o1 = 1.35;
          gb('neonSign').quad([px + nx * o0, y0, pz + nz * o0], [px + nx * o1, y0, pz + nz * o1], [px + nx * o1, y1, pz + nz * o1], [px + nx * o0, y1, pz + nz * o0], [e.dx, 0, e.dz], [u0, 0, u1, 0, u1, 1, u0, 1], [1, 1, 1]);
          tr.obox(e.ax, e.az, e.dx, e.dz, t - 0.09, t - 0.03, o0 - 0.05, o1 + 0.05, y0 - 0.05, y1 + 0.05, [0.08, 0.07, 0.07]);
          tr.obox(e.ax, e.az, e.dx, e.dz, t - 0.03, t + 0.03, 0, o0, y0 + 0.4, y0 + 0.5, [0.1, 0.1, 0.1]);
          tr.obox(e.ax, e.az, e.dx, e.dz, t - 0.03, t + 0.03, 0, o0, y1 - 0.5, y1 - 0.4, [0.1, 0.1, 0.1]);
          this.neonSpots.push([px + nx * 0.9, pz + nz * 0.9, cell]);
        }
      }
    }
    // modeled street-face detail (fire escapes, AC units, stoops) + graffiti
    for (const e of edges) {
      if (!e.street || e.len < 6) continue;
      streetFaceDetail(gb, [e.ax, e.az, e.bx, e.bz], style, H, e.store, R, { fireP: 0.6 });
      if (R() < 0.3 && e.len > 5) {
        const w = Math.min(e.len - 1, 3 + R() * 3), t = R() * (e.len - w);
        const ax = e.ax + e.dx * t - e.dz * 0.04, az = e.az + e.dz * t + e.dx * 0.04, bx = ax + e.dx * w, bz = az + e.dz * w;
        const cell = Math.floor(R() * 8), cu = (cell % 4) / 4, cv = 1 - (Math.floor(cell / 4) + 1) / 2, yb = 0.3 + R() * 0.4;
        gb(R() < 0.5 ? 'graffiti' : 'graffiti2').wall(ax, az, bx, bz, yb, yb + w * 0.55, cu, cu + 0.25, cv, cv + 0.5, [1, 1, 1]);
      }
    }
    // rooftop: bulkhead, water tower
    if (b.area > 140 && style !== 'warehouse' && R() < 0.55 && inPoly(b.cx, b.cz, p)) gb('trim').box(b.cx - 1.6, b.cx + 1.6, b.cz - 1.4, b.cz + 1.4, H, H + 2.6, [0.42, 0.4, 0.37]);
    if (H > 13 && H < 50 && b.area > 160 && style !== 'warehouse' && R() < 0.4) {
      const x = b.cx + (R() - 0.5) * 4, z = b.cz + (R() - 0.5) * 4;
      if (inPoly(x, z, p)) tile.add('wtower', x, H, z, R() * 6, 0.8 + R() * 0.4, false);
    }
  }

  // ---------------- roads ----------------
  buildRoads(tileOf) {
    const WH = [0.85, 0.84, 0.8], YE = [0.85, 0.66, 0.15], CURB = [0.78, 0.76, 0.73], up = [0, 1, 0];
    const ry = 0.0;
    const quadTop = (g, a, b, c, d, col) => g.quad([a[0], ry, a[1]], [b[0], ry, b[1]], [c[0], ry, c[1]], [d[0], ry, d[1]], up, [a[0] / 9, -a[1] / 9, b[0] / 9, -b[1] / 9, c[0] / 9, -c[1] / 9, d[0] / 9, -d[1] / 9], col);
    for (const r of this.roads) {
      for (const s of r.segs) {
        const t = tileOf((s.ax + s.bx) / 2, (s.az + s.bz) / 2), g = t.gb('road');
        const nx = -s.dz * s.hw, nz = s.dx * s.hw;
        // ribbon (normal up; vertex order gives +y facing)
        const a = [s.ax - nx, s.az - nz], b = [s.bx - nx, s.bz - nz], c = [s.bx + nx, s.bz + nz], d = [s.ax + nx, s.az + nz];
        const cy = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
        if (cy > 0) quadTop(g, a, d, c, b, [1, 1, 1]); else quadTop(g, a, b, c, d, [1, 1, 1]);
      }
      // joint discs to fill gaps at bends and ends
      const Bd = this.bounds;
      for (const [x, z] of r.p) {
        if (x < Bd.x0 - 30 || x > Bd.x1 + 30 || z < Bd.z0 - 30 || z > Bd.z1 + 30) continue;
        const g = tileOf(x, z).gb('road'), N = 10;
        for (let k = 0; k < N; k++) {
          const a0 = k / N * Math.PI * 2, a1 = (k + 1) / N * Math.PI * 2;
          const A = [x, z], B = [x + Math.cos(a1) * r.hw, z + Math.sin(a1) * r.hw], C = [x + Math.cos(a0) * r.hw, z + Math.sin(a0) * r.hw];
          g.tri([A[0], ry - 0.002, A[1]], [B[0], ry - 0.002, B[1]], [C[0], ry - 0.002, C[1]], up, [A[0] / 9, -A[1] / 9, B[0] / 9, -B[1] / 9, C[0] / 9, -C[1] / 9], [1, 1, 1]);
        }
      }
      if (r.svc) continue;
      // markings + curbs, skipping where another road crosses
      const twoWay = !r.o && r.hw >= 4.5;
      for (const s of r.segs) {
        const t = tileOf((s.ax + s.bx) / 2, (s.az + s.bz) / 2), mk = t.gb('mark'), cb = t.gb('sidewalk');
        const nx = -s.dz, nz = s.dx;
        const step = 3;
        // center lines: dashes or double yellow, 3 m pieces
        for (let q = 0; q + step <= s.len + 0.01; q += step) {
          const mx = s.ax + s.dx * (q + step / 2), mz = s.az + s.dz * (q + step / 2);
          if (this.roadDepth(mx, mz, r) > -1.5) continue;
          if (twoWay) for (const o of [-0.13, 0.13]) mk.obox(s.ax + nx * o, s.az + nz * o, s.dx, s.dz, q, q + step, -0.05, 0.05, 0.012, 0.016, YE);
          else if (r.hw >= 4 && (q / step) % 2 < 1) mk.obox(s.ax, s.az, s.dx, s.dz, q, q + step * 0.6, -0.06, 0.06, 0.012, 0.016, WH);
          if (r.hw >= 6.5 && (q / step) % 2 < 1) for (const o of [-r.hw / 2, r.hw / 2]) mk.obox(s.ax + nx * o, s.az + nz * o, s.dx, s.dz, q, q + step * 0.6, -0.06, 0.06, 0.012, 0.016, WH);
        }
        // curbs both sides, run-length merged
        for (const side of [-1, 1]) {
          let run = -1;
          const flush = (q0, q1) => {
            if (q1 - q0 < 0.5) return;
            // vertical face toward the road at offset hw, plus a 0.3 m curb top
            const ox = s.ax + nx * side * s.hw, oz = s.az + nz * side * s.hw;
            if (side > 0) cb.obox(ox, oz, s.dx, s.dz, q0, q1, 0, 0.3, -0.05, L.CURB_H, CURB);
            else cb.obox(ox, oz, s.dx, s.dz, q0, q1, -0.3, 0, -0.05, L.CURB_H, CURB);
          };
          const n = Math.max(1, Math.round(s.len / 2)), st = s.len / n;
          for (let k = 0; k < n; k++) {
            const q = (k + 0.5) * st, x = s.ax + s.dx * q + nx * side * (s.hw + 0.3), z = s.az + s.dz * q + nz * side * (s.hw + 0.3);
            const ok = this.roadDepth(x, z, r) < -0.4;
            if (ok && run < 0) run = k * st;
            if (!ok && run >= 0) { flush(run, k * st); run = -1; }
          }
          if (run >= 0) flush(run, s.len);
        }
      }
    }
    // crosswalks at junctions
    for (const j of this.junctions) {
      for (const r of j.roads) {
        if (r.svc || r.hw < 3.5) continue;
        for (const s of r.segs) {
          for (const [px, pz, dir] of [[s.ax, s.az, 1], [s.bx, s.bz, -1]]) {
            if (Math.hypot(px - j.x, pz - j.z) > 1.5) continue;
            let other = 0; for (const o of j.roads) if (o !== r) other = Math.max(other, o.hw);
            const dist = other + 2.2; if (dist > s.len - 1) continue;
            const cx = px + s.dx * dir * dist, cz = pz + s.dz * dir * dist;
            const mk = tileOf(cx, cz).gb('mark'), nx = -s.dz, nz = s.dx;
            for (let o = -s.hw + 0.6; o < s.hw - 0.6; o += 1.1)
              mk.obox(cx + nx * o, cz + nz * o, s.dx, s.dz, -1.4, 1.4, 0, 0.55, 0.013, 0.017, WH);
          }
        }
      }
    }
  }

  buildParks(tileOf) {
    for (const pk of this.map.parks) {
      const p = pk.p; if (p.length < 3) continue;
      let cx = 0, cz = 0; for (const q of p) { cx += q[0] / p.length; cz += q[1] / p.length; }
      const t = tileOf(cx, cz), g = t.gb('grass'), up = [0, 1, 0], y = L.CURB_H + 0.02;
      let tris = []; try { tris = THREE.ShapeUtils.triangulateShape(p.map(q => new THREE.Vector2(q[0], q[1])), []); } catch { /* skip */ }
      for (const tr of tris) {
        let [a, b, c] = tr.map(i => p[i]);
        if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0) [b, c] = [c, b];
        g.tri([a[0], y, a[1]], [b[0], y, b[1]], [c[0], y, c[1]], up, [a[0] / 5, -a[1] / 5, b[0] / 5, -b[1] / 5, c[0] / 5, -c[1] / 5], [1, 1, 1]);
      }
      const R = mulberry32(Math.round(cx * 31 + cz * 7));
      let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const [x, z] of p) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
      const n = Math.min(40, Math.floor((x1 - x0) * (z1 - z0) / 160));
      for (let k = 0; k < n; k++) {
        const x = x0 + R() * (x1 - x0), z = z0 + R() * (z1 - z0);
        if (inPoly(x, z, p) && !this.isSolid(x, z) && this.roadDepth(x, z) < -1) tileOf(x, z).add('tree', x, L.CURB_H, z, R() * 6, 0.8 + R() * 0.6, false);
      }
    }
  }

  // sodium lamps along the curbs; the same positions drive the shader's lamp grid (render/citylight.js)
  placeLamps(tileOf) {
    const B = this.bounds, nx = Math.ceil((B.x1 - B.x0) / LAMP_CELL), nz = Math.ceil((B.z1 - B.z0) / LAMP_CELL);
    const data = new Uint8Array(nx * nz * 4);
    for (const r of this.roads) {
      if (r.svc) continue;
      const spacing = r.comm ? 28 : 34;
      let acc = hash2(r.id % 9973, 3) * spacing, side = 1;
      for (const s of r.segs) {
        for (let q = acc; q < s.len; q += spacing) {
          side = -side;
          const nx2 = -s.dz * side, nz2 = s.dx * side, off = s.hw + 0.7;
          const x = s.ax + s.dx * q + nx2 * off, z = s.az + s.dz * q + nz2 * off;
          if (this.isSolid(x, z) || this.roadDepth(x, z) > -0.3) continue;
          const hx = x - nx2 * 2.6, hz = z - nz2 * 2.6; // head over the road
          const ci = Math.floor((hx - B.x0) / LAMP_CELL), cj = Math.floor((hz - B.z0) / LAMP_CELL);
          if (ci < 0 || cj < 0 || ci >= nx || cj >= nz) continue;
          const o = (cj * nx + ci) * 4; if (data[o + 3]) continue;
          data[o] = Math.round((hx - B.x0 - ci * LAMP_CELL) / LAMP_CELL * 255); data[o + 1] = Math.round((hz - B.z0 - cj * LAMP_CELL) / LAMP_CELL * 255); data[o + 3] = 255;
          const t = tileOf(x, z);
          t.add('lamp', x, L.CURB_H, z, Math.atan2(nz2, -nx2), 1, false); // arm (+x local) toward the road
          t.halos.push(hx, 7.3, hz); this.lamps.push([hx, hz]);
        }
        acc = ((acc - s.len) % spacing + spacing) % spacing;
      }
    }
    const tex = new THREE.DataTexture(data, nx, nz, THREE.RGBAFormat);
    tex.magFilter = tex.minFilter = THREE.NearestFilter; tex.needsUpdate = true;
    setLampGrid(tex, B.x0, B.z0, LAMP_CELL, nx, nz);
  }

  streetProps(tileOf) {
    this.hydrants = [];
    const y = L.CURB_H;
    const spot = (s, q, side, off) => { const nx = -s.dz * side, nz = s.dx * side; return [s.ax + s.dx * q + nx * (s.hw + off), s.az + s.dz * q + nz * (s.hw + off), nx, nz]; };
    const free = (x, z) => !this.isSolid(x, z) && !this.isSolid(x, z + 0.6) && this.roadDepth(x, z) < -0.5;
    for (const r of this.roads) {
      if (r.svc) continue;
      const R = mulberry32(r.id % 100003);
      for (const s of r.segs) {
        if (s.len < 6) continue;
        for (let q = 2 + R() * 4; q < s.len - 3; q += (r.comm ? 3.5 + R() * 4 : 7 + R() * 8)) {
          const side = R() < 0.5 ? -1 : 1, roll = R();
          if (r.comm) {
            if (roll < 0.14) { const [x, z, nx, nz] = spot(s, q, side, 0.7); if (free(x, z)) { tileOf(x, z).add('hydrant', x, y, z, R() * 6); this.hydrants.push({ x, z, nx: -nx, nz: -nz, open: R() < 0.3 }); } }
            else if (roll < 0.3) { const [x, z] = spot(s, q, side, 0.9); if (free(x, z)) tileOf(x, z).add('trash', x, y, z); }
            else if (roll < 0.48) { const [x, z] = spot(s, q, side, 3.6); if (free(x, z)) tileOf(x, z).add('bags', x, y, z, R() * 6, 0.8 + R() * 0.5); }
            else if (roll < 0.56) { const [x, z, nx, nz] = spot(s, q, side, 2.2); if (free(x, z)) tileOf(x, z).add('news', x, y, z, Math.atan2(-nx, -nz)); }
            else if (roll < 0.66) {
              const [x, z, nx, nz] = spot(s, q, side, 1.6);
              if (free(x, z)) { tileOf(x, z).add('phone', x, y, z, Math.atan2(-nx, -nz)); this.payphones.push({ x: x - nx * 0.7, z: z - nz * 0.7, px: x, pz: z, busy: null }); }
            } else if (roll < 0.7) { const [x, z] = spot(s, q, side, 1.0); if (free(x, z)) tileOf(x, z).add('mail', x, y, z, Math.atan2(-s.dz, s.dx)); }
            else if (roll < 0.76) {
              const [x, z, nx, nz] = spot(s, q, side, 0.8);
              if (free(x, z) && this.callboxes.length < 30) { tileOf(x, z).add('callbox', x, y, z, Math.atan2(nx, nz)); this.callboxes.push({ x: x + nx * 0.6, z: z + nz * 0.6, px: x, pz: z, busy: null, callbox: true }); }
            }
          } else {
            if (roll < 0.55) { const [x, z] = spot(s, q, side, 0.9); if (free(x, z)) tileOf(x, z).add('tree', x, y, z, R() * 6, 0.65 + R() * 0.35, false); }
            else if (roll < 0.68) { const [x, z, nx, nz] = spot(s, q, side, 0.7); if (free(x, z)) { tileOf(x, z).add('hydrant', x, y, z, R() * 6); this.hydrants.push({ x, z, nx: -nx, nz: -nz, open: R() < 0.3 }); } }
            else if (roll < 0.8) { const [x, z] = spot(s, q, side, 3.2); if (free(x, z)) tileOf(x, z).add('bags', x, y, z, R() * 6, 0.7 + R() * 0.4); }
            else if (roll < 0.86) { const [x, z] = spot(s, q, side, 0.9); if (free(x, z)) tileOf(x, z).add('trash', x, y, z); }
          }
        }
        // dense commercial clutter: parking meters along the curb, litter on both sidewalks
        if (r.comm) for (const side of [-1, 1]) {
          for (let q = 2 + R() * 3; q < s.len - 2; q += 5.5 + R() * 2) { if (R() < 0.35) continue; const [x, z, nx, nz] = spot(s, q, side, 0.45); if (free(x, z)) tileOf(x, z).add('meter', x, y, z, Math.atan2(-nx, -nz)); }
        }
        for (let q = 2 + R() * 6; q < s.len - 2; q += (r.comm ? 6 : 12) + R() * 8) { const side = R() < 0.5 ? -1 : 1, [x, z] = spot(s, q, side, 1.2 + R() * 3); if (free(x, z)) tileOf(x, z).add('litter', x, y + 0.002, z, R() * 6, 0.8 + R() * 0.6); }
        if (R() < 0.5) { const q = s.len * R(), o = (R() - 0.5) * s.hw * 1.6; const x = s.ax + s.dx * q - s.dz * o, z = s.az + s.dz * q + s.dx * o; if (this.roadDepth(x, z) > 0.5) tileOf(x, z).add('litter', x, 0.002, z, R() * 6, 0.7); }
        // manholes with steam on the bigger streets
        if (r.hw >= 4.5 && R() < Math.min(0.6, s.len / 120)) {
          const q = s.len * (0.3 + R() * 0.4), o = (R() - 0.5) * s.hw;
          const x = s.ax + s.dx * q - s.dz * o, z = s.az + s.dz * q + s.dx * o;
          if (this.roadDepth(x, z, r) < -1) { tileOf(x, z).add('manhole', x, 0, z); this.vents.push({ x, z, stack: false }); }
        }
      }
    }
    for (const j of this.junctions) if (hash2(Math.round(j.x), Math.round(j.z)) < 0.12) {
      const r = [...j.roads][0], s = r.segs[0];
      const x = j.x - s.dz * 3 + s.dx * (j.maxHw + 5), z = j.z + s.dx * 3 + s.dz * (j.maxHw + 5);
      if (this.roadDepth(x, z) > 0.5 && this.roadDepth(x, z) < 3) { tileOf(x, z).add('stack', x, 0, z, 0, 1, false); this.vents.push({ x, z, stack: true }); }
    }
  }

  // elevated lines (real alignments): steel deck on paired columns
  buildEl(tileOf) {
    const steel = [0.2, 0.25, 0.22], deckY = 9.0;
    this.elColumns = []; this.elLines = [];
    const B = this.bounds;
    for (const e of this.map.el) {
      const pts = e.p; const line = { n: e.n, p: pts }; this.elLines.push(line);
      let acc = 0;
      for (let i = 0; i < pts.length - 1; i++) {
        const [ax, az] = pts[i], [bx, bz] = pts[i + 1], len = Math.hypot(bx - ax, bz - az); if (len < 0.1) continue;
        const dx = (bx - ax) / len, dz = (bz - az) / len, nx = -dz, nz = dx;
        // cut into 15 m pieces, keep only those inside the map
        for (let q = 0; q < len; q += 15) {
          const q1 = Math.min(len, q + 15), mx = ax + dx * (q + q1) / 2, mz = az + dz * (q + q1) / 2;
          if (mx < B.x0 || mx > B.x1 || mz < B.z0 || mz > B.z1) continue;
          const t = tileOf(mx, mz), g = t.gb('trim');
          const box = (t0, t1, o0, o1, y0, y1, c) => g.obox(ax, az, dx, dz, t0, t1, o0, o1, y0, y1, c);
          box(q, q1 + 0.05, -4.2, -3.7, deckY - 1.2, deckY, steel); box(q, q1 + 0.05, 3.7, 4.2, deckY - 1.2, deckY, steel);
          box(q, q1 + 0.05, -1.1, -0.6, deckY - 1.2, deckY, steel); box(q, q1 + 0.05, 0.6, 1.1, deckY - 1.2, deckY, steel);
          box(q, q1 + 0.05, -4.2, 4.2, deckY, deckY + 0.22, [0.17, 0.15, 0.14]);
          for (const o of [-2.6, -1.1, 1.1, 2.6]) box(q, q1 + 0.05, o - 0.06, o + 0.06, deckY + 0.22, deckY + 0.4, [0.42, 0.4, 0.38]);
          for (let w = q; w < q1; w += 2.5) box(w, w + 0.15, -4.0, 4.0, deckY - 1.2, deckY - 1.05, steel); // floor beams
          box(q, q1 + 0.05, -4.3, -4.2, deckY + 0.2, deckY + 1.1, steel); box(q, q1 + 0.05, 4.2, 4.3, deckY + 0.2, deckY + 1.1, steel); // walkway rails
          // column bent
          const cx = ax + dx * q, cz = az + dz * q;
          if (this.roadDepth(cx, cz) > -30) {
            for (const s of [-1, 1]) {
              const px = cx + nx * s * 4.6, pz = cz + nz * s * 4.6;
              if (this.isSolid(px, pz)) continue;
              box(q - 0.3, q + 0.3, s * 4.6 - 0.3, s * 4.6 + 0.3, 0, deckY - 1.2, steel);
              box(q - 0.45, q + 0.45, s * 4.6 - 0.45, s * 4.6 + 0.45, 0, 0.5, [0.3, 0.3, 0.28]);
              this.elColumns.push([px, pz]);
            }
            box(q - 0.25, q + 0.25, -4.9, 4.9, deckY - 1.8, deckY - 1.2, steel);
          }
        }
        acc += len;
      }
    }
    this.elDeckY = deckY;
    this.colGrid = new Grid(B.x0, B.z0, B.x1 - B.x0, B.z1 - B.z0, CELL);
    for (const c of this.elColumns) this.colGrid.addBox(c, c[0] - 0.5, c[1] - 0.5, c[0] + 0.5, c[1] + 0.5);
  }

  buildGround() {
    // one sidewalk-concrete ground at curb height that does not write depth, so the asphalt (y=0) draws over
    // it: streets read as sunk below the curbs without needing block polygons.
    const B = this.bounds, w = B.x1 - B.x0 + 400, d = B.z1 - B.z0 + 400;
    const g = new THREE.PlaneGeometry(w, d, 8, 8); g.rotateX(-Math.PI / 2);
    const uv = g.attributes.uv, pos = g.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (pos.getX(i) + (B.x0 + B.x1) / 2) / 3, -(pos.getZ(i) + (B.z0 + B.z1) / 2) / 3);
    const base = mat('sidewalk'), m = base.clone();
    m.onBeforeCompile = base.onBeforeCompile; m.customProgramCacheKey = base.customProgramCacheKey;
    m.depthWrite = false; m.envReg = false;
    g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(pos.count * 3).fill(1), 3));
    const ground = new THREE.Mesh(g, m); ground.position.set((B.x0 + B.x1) / 2, L.CURB_H, (B.z0 + B.z1) / 2);
    ground.renderOrder = -0.5; // after the sky dome (-1), before everything else ground.receiveShadow = true; ground.matrixAutoUpdate = false; ground.updateMatrix();
    this.scene.add(ground); this.ground = ground;
    // low wall + chain-link fence at the edge of the mapped area
    const gb = new GB(), c = [0.3, 0.3, 0.3], e = 6;
    gb.box(B.x0 - e, B.x0, B.z0 - e, B.z1 + e, 0, 2.2, c); gb.box(B.x1, B.x1 + e, B.z0 - e, B.z1 + e, 0, 2.2, c);
    gb.box(B.x0, B.x1, B.z0 - e, B.z0, 0, 2.2, c); gb.box(B.x0, B.x1, B.z1, B.z1 + e, 0, 2.2, c);
    this.scene.add(new THREE.Mesh(gb.build(), mat('trim')));
    this.water = null;
  }
  buildSkyline() {
    // distant borough: a ring of low silhouettes beyond the mapped area (fog does most of the work)
    const B = this.bounds, gb = new GB(), R = mulberry32(7);
    const cx = (B.x0 + B.x1) / 2, cz = (B.z0 + B.z1) / 2, rx = (B.x1 - B.x0) / 2 + 90, rz = (B.z1 - B.z0) / 2 + 90;
    for (let a = 0; a < Math.PI * 2; a += 0.035) {
      const x = cx + Math.cos(a) * (rx + R() * 150), z = cz + Math.sin(a) * (rz + R() * 150), w = 14 + R() * 24, h = 8 + R() * (R() < 0.1 ? 60 : 18);
      gb.box(x - w / 2, x + w / 2, z - w / 2, z + w / 2, 0, h, [0.8, 0.8, 0.8]);
    }
    const m = new THREE.Mesh(gb.build(), mat('facade', { style: 'tenement' })); this.scene.add(m);
  }

  // ---------------- minimap: real streets baked once (HUD draws it rotated, labels live) ----------------
  miniMap() {
    if (this._mini) return this._mini;
    const B = this.bounds, K = 1.25, cv = document.createElement('canvas');
    cv.width = Math.ceil((B.x1 - B.x0) * K); cv.height = Math.ceil((B.z1 - B.z0) * K);
    const c = cv.getContext('2d'); c.scale(K, K); c.translate(-B.x0, -B.z0);
    c.fillStyle = '#23262c'; c.fillRect(B.x0, B.z0, B.x1 - B.x0, B.z1 - B.z0);
    c.fillStyle = '#2f4a2a'; for (const pk of this.map.parks) { c.beginPath(); pk.p.forEach(([x, z], i) => i ? c.lineTo(x, z) : c.moveTo(x, z)); c.closePath(); c.fill(); }
    c.lineCap = 'round'; c.lineJoin = 'round';
    for (const pass of [0, 1]) for (const r of this.roads) {
      c.strokeStyle = pass ? (r.comm ? '#9a9486' : r.svc ? '#55585e' : '#7d828c') : '#15171a'; c.lineWidth = r.hw * 2 + (pass ? 0 : 2.4);
      c.beginPath(); r.p.forEach(([x, z], i) => i ? c.lineTo(x, z) : c.moveTo(x, z)); c.stroke();
    }
    c.fillStyle = '#4b505a'; c.strokeStyle = '#1b1d21'; c.lineWidth = 0.6;
    for (const b of this.blds) { c.beginPath(); b.p.forEach(([x, z], i) => i ? c.lineTo(x, z) : c.moveTo(x, z)); c.closePath(); c.fill(); c.stroke(); }
    c.strokeStyle = '#8a6a3c'; c.lineWidth = 3; c.setLineDash([5, 3]);
    for (const e of this.elLines) { c.beginPath(); e.p.forEach(([x, z], i) => i ? c.lineTo(x, z) : c.moveTo(x, z)); c.stroke(); }
    c.setLineDash([]);
    // street-name anchors every ~170 m along each named street
    this.labels = [];
    for (const r of this.roads) {
      if (!r.label || r.svc) continue;
      let acc = 60;
      for (const sg of r.segs) {
        for (let q = acc; q < sg.len; q += 220) {
          const x = sg.ax + sg.dx * q, z = sg.az + sg.dz * q;
          if (x > B.x0 && x < B.x1 && z > B.z0 && z < B.z1 && !this.labels.some(l => l.t === r.label && Math.hypot(l.x - x, l.z - z) < 200)) this.labels.push({ t: r.label.toUpperCase(), x, z, a: Math.atan2(sg.dz, sg.dx) });
        }
        acc = Math.max(0, acc - sg.len);
        if (acc === 0) acc = (170 - (sg.len % 170)) % 170;
      }
    }
    this._mini = cv; return cv;
  }

  // ---------------- spatial queries (layout.js delegates here) ----------------
  bldAt(x, z) {
    const b = this.bGrid.at(x, z); if (!b) return null;
    for (const bl of b) if (x >= bl.x0 && x <= bl.x1 && z >= bl.z0 && z <= bl.z1 && inPoly(x, z, bl.p)) return bl;
    return null;
  }
  isSolid(x, z) {
    const B = this.bounds; if (x < B.x0 || x > B.x1 || z < B.z0 || z > B.z1) return true;
    if (this.bldAt(x, z)) return true;
    if (this.colGrid) { const c = this.colGrid.at(x, z); if (c) for (const q of c) if (Math.abs(q[0] - x) < 0.35 && Math.abs(q[1] - z) < 0.35) return true; }
    return false;
  }
  isWater() { return false; }
  solidRectAt(x, z) { const b = this.bldAt(x, z); return b ? { x0: b.x0, x1: b.x1, z0: b.z0, z1: b.z1 } : { x0: x - 0.1, x1: x + 0.1, z0: z - 0.1, z1: z + 0.1 }; }
  surfaceAt(x, z) {
    if (this.isSolid(x, z)) return 'building';
    if (this.roadDepth(x, z) > 0) return 'road';
    return 'sidewalk';
  }
  resolveCircle(x, z, r) {
    const res = this._res ||= { x: 0, z: 0, hit: false, nx: 0, nz: 0 };
    res.hit = false; res.nx = 0; res.nz = 0;
    for (let iter = 0; iter < 2; iter++) {
      for (const bl of this.bGrid.near(x, z, r + 1, this._tmp2)) {
        if (x < bl.x0 - r || x > bl.x1 + r || z < bl.z0 - r || z > bl.z1 + r) continue;
        const p = bl.p, inside = inPoly(x, z, p);
        let bd = 1e9, bx = 0, bz = 0;
        for (let i = 0; i < p.length; i++) {
          const a = p[i], b = p[(i + 1) % p.length], q = segDist(x, z, a[0], a[1], b[0], b[1]);
          if (q.d < bd) { bd = q.d; bx = q.x; bz = q.z; }
        }
        if (inside || bd < r) {
          let nx = x - bx, nz = z - bz, l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
          if (inside) { nx = -nx; nz = -nz; }
          x = bx + nx * r; z = bz + nz * r; res.hit = true; res.nx = nx; res.nz = nz;
        }
      }
      if (this.colGrid) for (const c of this.colGrid.near(x, z, r + 0.5, this._tmp)) {
        const dx = x - c[0], dz = z - c[1], d = Math.hypot(dx, dz), rr = r + 0.32;
        if (d < rr && d > 1e-4) { x = c[0] + dx / d * rr; z = c[1] + dz / d * rr; res.hit = true; res.nx = dx / d; res.nz = dz / d; }
      }
    }
    const B = this.bounds;
    if (x < B.x0 + r) { x = B.x0 + r; res.hit = true; res.nx = 1; }
    if (x > B.x1 - r) { x = B.x1 - r; res.hit = true; res.nx = -1; }
    if (z < B.z0 + r) { z = B.z0 + r; res.hit = true; res.nz = 1; }
    if (z > B.z1 - r) { z = B.z1 - r; res.hit = true; res.nz = -1; }
    res.x = x; res.z = z; return res;
  }
  // "Pitkin Ave & Pennsylvania Ave": the street you're on + the nearest cross street
  locationName(x, z) {
    const near = this.nearSeg(x, z, 60, s => !!s.road.label && !s.road.svc);
    if (!near) return 'East New York';
    const r = near.s.road;
    let best = null, bd = 1e9;
    for (const j of this.junctions) {
      if (!j.roads.has(r)) continue;
      const d = Math.hypot(j.x - x, j.z - z); if (d > 160 || d >= bd) continue;
      const o = [...j.roads].find(q => q !== r && q.label && q.label !== r.label); if (!o) continue;
      bd = d; best = o;
    }
    return best ? `${r.label} & ${best.label}` : r.label;
  }

  // ---------------- navigation for ambient peds & cars ----------------
  prepNav() {
    const B = this.bounds;
    this.walkLanes = []; this.carLanes = [];
    const offsetLine = (r, off) => { // polyline offset to the right by `off`
      const out = [];
      for (let i = 0; i < r.p.length; i++) {
        const a = r.p[Math.max(0, i - 1)], b = r.p[Math.min(r.p.length - 1, i + 1)];
        let dx = b[0] - a[0], dz = b[1] - a[1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
        out.push([r.p[i][0] - dz * off, r.p[i][1] + dx * off]);
      }
      return out;
    };
    const mk = (pts, road) => { const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); return { pts, cum, len: cum[cum.length - 1], road, next: [] }; };
    for (const r of this.roads) {
      if (r.svc) continue;
      for (const side of [-1, 1]) { const l = mk(offsetLine(r, side * (r.hw + 2.1)), r); if (l.len > 8) this.walkLanes.push(l); }
      if (r.hw < 3) continue;
      if (r.o) { const l = mk(offsetLine(r, r.hw * 0.3), r); this.carLanes.push(l); }
      else {
        const off = Math.max(1.8, r.hw * 0.42);
        this.carLanes.push(mk(offsetLine(r, off), r));
        const rev = [...r.p].reverse(); this.carLanes.push(mk(offsetLine({ p: rev }, off), r));
      }
    }
    // connections: lane end -> starts of other lanes within reach
    for (const a of this.carLanes) {
      const e = a.pts[a.pts.length - 1];
      for (const b of this.carLanes) if (b !== a && Math.hypot(b.pts[0][0] - e[0], b.pts[0][1] - e[1]) < 2 * Math.max(a.road.hw, b.road.hw) + 4) a.next.push(b);
    }
    // mid-lane branching for cars: at junctions along the lane, other lanes that start near a junction point
    this.walkGrid = new Grid(B.x0, B.z0, B.x1 - B.x0, B.z1 - B.z0, 30);
    for (const l of this.walkLanes) for (let s = 0; s < l.len; s += 6) { const [x, z] = this.lanePt(l, s); if (!this.isSolid(x, z)) this.walkGrid.addBox({ l, s, x, z }, x, z, x, z); }
    for (const a of this.walkLanes) for (const end of [0, 1]) {
      const e = end ? a.pts[a.pts.length - 1] : a.pts[0];
      a[end ? 'nextE' : 'nextS'] = this.walkLanes.filter(b => b !== a && (Math.hypot(b.pts[0][0] - e[0], b.pts[0][1] - e[1]) < 14 || Math.hypot(b.pts[b.pts.length - 1][0] - e[0], b.pts[b.pts.length - 1][1] - e[1]) < 14));
    }
  }
  lanePt(l, s) {
    s = Math.max(0, Math.min(l.len, s));
    let i = 1; while (i < l.cum.length - 1 && l.cum[i] < s) i++;
    const a = l.pts[i - 1], b = l.pts[i], seg = l.cum[i] - l.cum[i - 1] || 1, t = (s - l.cum[i - 1]) / seg;
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, (b[0] - a[0]) / seg, (b[1] - a[1]) / seg];
  }
  sidewalkSpot(px, pz, rmin, rmax) {
    for (let k = 0; k < 12; k++) {
      const a = Math.random() * 6.283, r = rand(rmin, rmax), x = px + Math.cos(a) * r, z = pz + Math.sin(a) * r;
      const b = this.walkGrid.at(x, z); if (!b || !b.length) continue;
      const c = b[Math.floor(Math.random() * b.length)];
      const d = Math.hypot(c.x - px, c.z - pz); if (d < rmin * 0.7) continue;
      return { x: c.x, z: c.z, nav: { osm: true, l: c.l, s: c.s, dir: Math.random() < 0.5 ? 1 : -1, off: rand(-1, 1) } };
    }
    return null;
  }
  navNear(x, z) {
    let best = null, bd = 1e9;
    for (const c of this.walkGrid.near(x, z, 40, this._tmp)) { const d = Math.hypot(c.x - x, c.z - z); if (d < bd) { bd = d; best = c; } }
    return best ? { osm: true, l: best.l, s: best.s, dir: Math.random() < 0.5 ? 1 : -1, off: rand(-1, 1) } : null;
  }
  walk(p, dt, steerTo) {
    let n = p.nav;
    if (!n || !n.osm) { n = p.nav = this.navNear(p.x, p.z); if (!n) { p.speed = 0; p.vx = p.vz = 0; return; } }
    const sp = p.walkSpeed || 1.3;
    if (n.pause > 0) { n.pause -= dt; p.speed = 0; p.vx = p.vz = 0; return; }
    if (n.to) { // hop to the next lane (crossing)
      const d = steerTo(p, n.to[0], n.to[1], sp * 1.15, dt);
      if (d < 0.5) n.to = null;
      return;
    }
    n.s += n.dir * sp * dt;
    if (n.s < 0 || n.s > n.l.len) {
      const opts = n.s > n.l.len ? n.l.nextE : n.l.nextS;
      const here = n.s > n.l.len ? n.l.pts[n.l.pts.length - 1] : n.l.pts[0];
      if (opts && opts.length && Math.random() < 0.85) {
        const b = opts[Math.floor(Math.random() * opts.length)];
        const atStart = Math.hypot(b.pts[0][0] - here[0], b.pts[0][1] - here[1]) < Math.hypot(b.pts[b.pts.length - 1][0] - here[0], b.pts[b.pts.length - 1][1] - here[1]);
        n.l = b; n.s = atStart ? 0 : b.len; n.dir = atStart ? 1 : -1;
        const [tx, tz] = this.lanePt(b, n.s); n.to = [tx, tz];
      } else { n.dir = -n.dir; n.s = Math.max(0, Math.min(n.l.len, n.s)); }
      if (Math.random() < 0.08) n.pause = rand(2, 6);
      return;
    }
    const [x, z, dx, dz] = this.lanePt(n.l, n.s), ox = -dz * n.off, oz = dx * n.off;
    const tx = x + ox, tz = z + oz, mx = tx - p.x, mz = tz - p.z;
    if (Math.hypot(mx, mz) > 3) { steerTo(p, tx, tz, sp * 1.5, dt); n.s -= n.dir * sp * dt; return; }
    p.h = dampAngle(p.h, Math.atan2(mx, mz), 8, dt);
    p.vx = mx / dt; p.vz = mz / dt; p.speed = sp;
    if (Math.random() < dt * 0.02) n.pause = rand(2, 7);
  }
}
