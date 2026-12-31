// Procedural boxy period cars + arcade vehicle physics (drift, collisions, damage).
import * as THREE from 'three';
import { mat, adoptMaterial } from '../render/registry.js';
import { models } from '../render/models.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { resolveCircle } from '../world/layout.js';
import { clamp, angleWrap, pick } from '../core/util.js';
export const ROAD = { grip: 1 }; // surface grip multiplier set each frame by the weather (world/environment.js)

export const CAR_TYPES = {
  sedan: { L: 5.3, W: 1.98, cab: [1.1, 0.35, -0.95, -1.45], roof: 1.42, mass: 1600, accel: 9, top: 44, grip: 8.5 },
  coupe: { L: 5.1, W: 1.95, cab: [0.7, -0.05, -1.05, -1.55], roof: 1.32, mass: 1500, accel: 12, top: 52, grip: 8.0 },
  taxi: { L: 5.2, W: 1.98, cab: [1.15, 0.45, -1.1, -1.4], roof: 1.55, mass: 1600, accel: 8.5, top: 42, grip: 8.5 },
  police: { L: 5.3, W: 1.98, cab: [1.1, 0.35, -0.95, -1.45], roof: 1.42, mass: 1700, accel: 11.5, top: 50, grip: 9.5 },
  wagon: { L: 5.5, W: 2.0, cab: [1.15, 0.4, -2.45, -2.55], roof: 1.45, mass: 1800, accel: 7.5, top: 40, grip: 8 },
  compact: { L: 4.5, W: 1.75, cab: [0.85, 0.2, -0.9, -1.35], roof: 1.4, mass: 1150, accel: 8, top: 40, grip: 9 },
  van: { L: 5.4, W: 2.05, van: true, roof: 2.25, mass: 2300, accel: 6.5, top: 36, grip: 7.5 },
};
export const CIV_COLORS = {
  1975: ['#6b4a2a', '#2f4a2a', '#8a6a2a', '#a33a1a', '#3a4a6a', '#c8b88a', '#5a2a1a', '#7a7a6a', '#d0c8a0'],
  1985: ['#7a1a1a', '#1a2a4a', '#c8c4b8', '#2a2a2a', '#6a5a4a', '#3a5a6a', '#8a8a8a', '#5a1a2a', '#c0b090', '#2a4a3a'],
  1995: ['#1a3a2a', '#4a1a1a', '#c0c0c0', '#1a1a3a', '#e0e0e0', '#2a2a2a', '#5a5a6a', '#0a4a4a'],
};
export const POLICE_LIVERY = {
  1975: { body: '#9fc2e0', stripe: '#ffffff', roof: '#ffffff' },
  1985: { body: '#f2f2f0', stripe: '#1d3f8a', roof: '#1d3f8a' },
  1995: { body: '#f4f4f4', stripe: '#1d3f8a', roof: '#f4f4f4' },
};

// Era silhouettes (design doc §11): '75 land yachts with chrome and vinyl roofs, '85 baseline boxes, '95 shorter aero bodies.
const ERA_STYLE = {
  1975: { len: 1.07, cabShift: -0.18, roof: -0.03, nose: 0, bumper: '#d8d8d0', bumperH: 0.2, bumperD: 0.24, hl: [0.26, 0.2], vinyl: 0.5, wood: true, checker: true },
  1985: { len: 1, cabShift: 0, roof: 0, nose: 0, bumper: '#b8b8b0', bumperH: 0.16, bumperD: 0.18, hl: [0.36, 0.15], vinyl: 0.15, wood: true, checker: true },
  1995: { len: 0.95, cabShift: 0.16, roof: 0.02, nose: 0.22, bumper: '#2a2a2c', bumperH: 0.2, bumperD: 0.1, hl: [0.5, 0.1], vinyl: 0, wood: false, checker: false, rake: 0.12 },
};
// physical + visual definition for a type in an era (physics and mesh always agree on length)
export function eraDef(type, era = 1985) {
  const D = CAR_TYPES[type], E = ERA_STYLE[era] || ERA_STYLE[1985];
  if (D.van) return { ...D, L: D.L * (era === 1995 ? 0.97 : 1), era, E };
  const cs = E.cabShift * (type === 'wagon' ? 0.5 : 1), [a, b, c, d] = D.cab;
  const taxi75 = type === 'taxi' && era === 1975; // Checker-style: tall, upright glasshouse
  return { ...D, L: D.L * E.len, cab: [a + cs, b + cs - (E.rake || 0) + (taxi75 ? 0.12 : 0), c + cs * 0.5, d + cs * 0.5], roof: D.roof + E.roof + (taxi75 ? 0.14 : 0), era, E };
}
const wheelGeo = (() => {
  const t = new THREE.CylinderGeometry(0.36, 0.36, 0.26, 12); t.rotateZ(Math.PI / 2);
  const h = new THREE.CylinderGeometry(0.2, 0.2, 0.27, 10); h.rotateZ(Math.PI / 2);
  const col = (g, c) => { g = g.toNonIndexed(); g.deleteAttribute('uv'); const cc = new THREE.Color(c); const a = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < a.length; i += 3) a.set([cc.r, cc.g, cc.b], i); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
  return mergeGeometries([col(t, '#151515'), col(h, '#9a9a9a')]);
})();
let glowTex = null;
export function setCarGlowTexture(t) { glowTex = t; }

function profileGeo(pts, width) {
  const s = new THREE.Shape(); s.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]);
  const g = new THREE.ExtrudeGeometry(s, { depth: width, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 1 });
  g.translate(0, 0, -width / 2); g.rotateY(-Math.PI / 2);
  return g;
}
function boxAt(w, h, d, x, y, z) { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); return g; }
function vcol(g, c) { g = g.index ? g.toNonIndexed() : g; if (g.attributes.uv) g.deleteAttribute('uv'); const cc = new THREE.Color(c); const a = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < a.length; i += 3) a.set([cc.r, cc.g, cc.b], i); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; }

const geoCache = new Map();
function carGeometries(type, era = 1985) {
  const key = type + ':' + era;
  if (geoCache.has(key)) return geoCache.get(key);
  const D = eraDef(type, era), E = D.E, L = D.L / 2, W = D.W;
  let body, cabin;
  if (D.van) {
    body = profileGeo([[-L, 0.32], [L, 0.32], [L + 0.02, 0.7], [L - 0.2, 0.95], [L - 0.9, 1.25], [L - 1.2, D.roof], [-L, D.roof], [-L - 0.02, 0.6]], W);
    cabin = profileGeo([[L - 0.25, 0.98], [L - 0.95, 1.95], [L - 1.25, 1.95], [L - 1.25, 1.0]], W - 0.1);
  } else {
    const [a, b, c, d] = D.cab;
    const n = E.nose; // '95: sloped nose and raised tail (aero wedge)
    body = profileGeo([[-L, 0.32], [L, 0.32], [L + 0.02, 0.62 - n * 0.3], [L - 0.05 - n, 0.86 - n * 0.12], [a, 0.95], [d, 0.95 + n * 0.12], [-L + 0.05, 0.92 + n * 0.1], [-L - 0.02, 0.6]], W);
    cabin = profileGeo([[a + 0.02, 0.95], [b, D.roof], [c, D.roof], [d, 0.95]], W - 0.16);
  }
  const parts = [];
  parts.push(vcol(boxAt(W + 0.06, E.bumperH, E.bumperD, 0, 0.42, L + E.bumperD / 3), E.bumper)); // front bumper: '75 chrome bar, '95 body plastic
  parts.push(vcol(boxAt(W + 0.06, E.bumperH, E.bumperD, 0, 0.42, -L - E.bumperD / 3), E.bumper));
  parts.push(vcol(boxAt(W * (E.nose ? 0.4 : 0.62), E.nose ? 0.1 : 0.22, 0.05, 0, E.nose ? 0.52 : 0.66, L + 0.04 - (E.nose ? 0.02 : 0)), '#1a1a1a')); // grille
  parts.push(vcol(boxAt(W + 0.03, 0.05, D.L * 0.9, 0, 0.66, 0), '#9a9a95')); // side trim
  for (const zx of [1.62, -1.62]) for (const s of [-1, 1]) parts.push(vcol(boxAt(0.3, 0.32, 0.95, s * (W / 2 - 0.12), 0.36, zx * D.L / 5.3), '#0c0c0c')); // wheel wells
  const details = mergeGeometries(parts);
  // light geometry: headlights (quad style) and taillights
  const [hw, hh] = E.hl, hy = E.nose ? 0.6 : 0.67, hz = L + 0.03 - (E.nose ? E.nose * 0.35 : 0);
  const hl = mergeGeometries([boxAt(hw, hh, 0.04, -W / 2 + 0.06 + hw / 2, hy, hz), boxAt(hw, hh, 0.04, W / 2 - 0.06 - hw / 2, hy, hz)].map(g => { g.deleteAttribute('uv'); return g; }));
  const tl = mergeGeometries([boxAt(0.45, 0.14, 0.04, -W / 2 + 0.32, 0.72, -L - 0.03), boxAt(0.45, 0.14, 0.04, W / 2 - 0.32, 0.72, -L - 0.03)].map(g => { g.deleteAttribute('uv'); return g; }));
  const lod = mergeGeometries([body.clone(), cabin.clone()]); // 1-draw-call far LOD
  const r = { body, cabin, details, hl, tl, lod };
  geoCache.set(key, r);
  return r;
}

// Shared shells for the instanced parked fleet. Paint stays on the body; glass, trim and wheels stay dark.
export function parkedCarParts(type, era = 1985) {
  const G = carGeometries(type, era), D = eraDef(type, era);
  const paint = (g) => {
    const c = g.index ? g.toNonIndexed() : g.clone();
    if (!c.attributes.normal) c.computeVertexNormals();
    const n = c.attributes.position.count, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.set([1, 1, 1], i * 3);
    c.setAttribute('color', new THREE.BufferAttribute(col, 3));
    if (c.attributes.uv) c.deleteAttribute('uv');
    return c;
  };
  const wheels = [];
  const wz = 1.62 * D.L / 5.3;
  for (const [x, z] of [[-1, wz], [1, wz], [-1, -wz], [1, -wz]]) {
    const w = wheelGeo.clone();
    w.translate(x * (D.W / 2 - 0.12), 0.36, z);
    wheels.push(w);
  }
  const body = mergeGeometries([paint(G.body)]);
  const glass = mergeGeometries([paint(G.cabin)]);
  const trim = mergeGeometries([G.details, G.hl, G.tl, ...wheels].map(g => {
    const c = g.index ? g.toNonIndexed() : g.clone();
    if (!c.attributes.color) {
      const n = c.attributes.position.count, col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) col.set([0.08, 0.08, 0.08], i * 3);
      c.setAttribute('color', new THREE.BufferAttribute(col, 3));
    }
    if (c.attributes.uv) c.deleteAttribute('uv');
    return c;
  }));
  const lod = mergeGeometries([paint(G.lod)]);
  return { body, glass, trim, lod, halfL: D.L / 2, halfW: D.W / 2 };
}

export function buildCarMesh(type, color, era = 1985, T = null) {
  const D = eraDef(type, era), E = D.E;
  const G = carGeometries(type, era);
  const g = new THREE.Group();
  const bodyMat = mat('carPaint', { color }), glassMat = mat('carGlass'), darkMat = mat('carTrim'), headMat = mat('carHeadlight');
  const body = new THREE.Mesh(G.body, bodyMat); body.castShadow = true; g.add(body);
  const cabin = new THREE.Mesh(G.cabin, glassMat); cabin.castShadow = true; g.add(cabin);
  if (!D.van) { // roof skin over glass
    const [a, b, c] = D.cab;
    const vinyl = type !== 'police' && type !== 'taxi' && type !== 'compact' && ((parseInt(String(color).slice(1), 16) || 0) % 97) / 97 < E.vinyl; // '70s vinyl landau roofs
    const roof = new THREE.Mesh(new THREE.BoxGeometry(D.W - 0.18, 0.06, b - c + 0.06), vinyl ? mat('vinylRoof') : bodyMat);
    roof.position.set(0, D.roof + 0.03, (b + c) / 2); g.add(roof);
    const bp = new THREE.Mesh(new THREE.BoxGeometry(D.W - 0.14, D.roof - 0.95, 0.12), bodyMat); // B pillar
    bp.position.set(0, (D.roof + 0.95) / 2, (b + c) / 2 + 0.1); g.add(bp);
  }
  g.add(new THREE.Mesh(G.details, darkMat));
  const head = new THREE.Mesh(G.hl, headMat); g.add(head);
  const tailMat = mat('carTaillight');
  g.add(new THREE.Mesh(G.tl, tailMat));
  const extras = addTypeExtras(g, type, era, D, D.roof, bodyMat, T);
  // wheels
  const wheels = [];
  const wz = 1.62 * D.L / 5.3;
  for (const [x, z] of [[-1, wz], [1, wz], [-1, -wz], [1, -wz]]) {
    const w = new THREE.Mesh(wheelGeo, darkMat); w.position.set(x * (D.W / 2 - 0.12), 0.36, z); w.castShadow = false; g.add(w); wheels.push(w);
  }
  // headlight pool on the ground (night)
  let pool = null;
  if (glowTex) {
    pool = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 11), mat('headlightPool'));
    pool.rotation.x = -Math.PI / 2; pool.position.set(0, 0.05, D.L / 2 + 5.5); g.add(pool);
  }
  const near = [...g.children];
  const lod = new THREE.Mesh(G.lod, bodyMat); lod.visible = false; g.add(lod);
  const tailFar = g.children.find(o => o.material === tailMat);
  return { group: g, bodyMat, tailMat, wheels, extras, pool, lod, near, tailFar };
}

// type dressing shared by procedural and glTF cars: taxi roof sign + checker band, police livery/lightbar, wagon wood
function addTypeExtras(g, type, era, D, roofY, bodyMat, T, o = {}) {
  const E = D.E, extras = {};
  D = { ...D, roof: roofY };
  if (type === 'taxi' && o.taxiSign !== false) {
    const sign = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.22, 0.25), mat('taxiSign'));
    sign.position.set(0, D.roof + 0.15, -0.2); g.add(sign); extras.sign = sign;
    if (E.checker) { const ch = new THREE.Mesh(new THREE.BoxGeometry(D.W + 0.05, 0.1, 2.6), mat('taxiChecker')); ch.position.set(0, 0.8, 0); g.add(ch); } // checker band (gone by '95)
  }
  if (type === 'police') {
    const liv = POLICE_LIVERY[era];
    if (bodyMat) bodyMat.color.set(liv.body);
    if (o.lightbar === false) { extras.red = o.red || mat('lightbarRed'); extras.blue = o.blue || mat('lightbarBlue'); return extras; }
    if (!o.model) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(D.W + 0.05, 0.16, D.L * 0.82), mat('policeStripe', { color: liv.stripe }));
    stripe.position.set(0, 0.76, 0); g.add(stripe);
    if (T?.policeDoor) for (const s of [-1, 1]) {
      const d = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.27), mat('policeDoor'));
      d.position.set(s * (D.W / 2 + 0.05), 0.95, 0.05); d.rotation.y = s * Math.PI / 2; g.add(d);
    }
    } // model cars carry their own livery
    const bar = new THREE.Group(); bar.position.set(0, D.roof + 0.1, -0.25);
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.08, 0.3), mat('lightbarBase')); bar.add(base);
    const red = mat('lightbarRed'), blue = mat('lightbarBlue');
    // '75: single gumball pair; '85: bar; '95: full-width low-profile bar
    const bw = era === 1975 ? 0.3 : era === 1995 ? 0.82 : 0.55, bh = era === 1975 ? 0.24 : era === 1995 ? 0.1 : 0.14, bx = era === 1975 ? 0.22 : era === 1995 ? 0.43 : 0.35;
    if (era === 1995) base.scale.set(1.35, 1, 1);
    const lr = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, 0.26), red); lr.position.x = -bx; bar.add(lr);
    const lb = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, 0.26), blue); lb.position.x = bx; bar.add(lb);
    g.add(bar); extras.red = red; extras.blue = blue;
  }
  if (type === 'wagon' && E.wood && !o.model) {
    const wood = new THREE.Mesh(new THREE.BoxGeometry(D.W + 0.04, 0.28, D.L * 0.7), mat('woodPanel'));
    wood.position.set(0, 0.62, -0.2); g.add(wood);
  }
  return extras;
}

// glTF car (models.js manifest) dressed and wired to the same contract as buildCarMesh
const RX = { paint: /paint|body|carpaint/i, wheel: /wheel|tire|tyre/i, head: /head.?(light|lamp)/i, tail: /tail|brake/i };
const nameMatch = (o, list, rx) => { const ns = [o.name, o.material?.name].filter(Boolean); return list ? ns.some(n => list.includes(n)) : ns.some(n => rx.test(n)); };
export function buildModelCarMesh(entry, type, color, era, T = null) {
  const D = eraDef(type, era);
  const g = new THREE.Group(), root = entry.template.clone(true);
  const size = entry.template.userData.size;
  if (entry.fit !== 'none' && size.z > 1e-3) root.scale.setScalar(D.L / size.z);
  g.add(root); root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const tailMat = mat('carTaillight'), headMat = mat('carHeadlight');
  let bodyMat = null, red = null, blue = null; const wheelNodes = [];
  root.traverse(o => {
    if (o !== root && nameMatch(o, entry.wheels, RX.wheel) && !wheelNodes.some(w => isAncestor(w, o))) wheelNodes.push(o);
    if (!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = false;
    const nm = (o.name || '') + ' ' + (o.material?.name || '');
    if (/(lightbar|beacon|siren).*red|red.*(lightbar|beacon)|lamp_r/i.test(nm)) o.material = red ||= mat('lightbarRed');
    else if (/(lightbar|beacon|siren).*blue|blue.*(lightbar|beacon)|lamp_b/i.test(nm)) o.material = blue ||= mat('lightbarBlue');
    else if (nameMatch(o, entry.headlights, RX.head)) o.material = headMat;
    else if (nameMatch(o, entry.taillights, RX.tail)) o.material = tailMat;
    else if (nameMatch(o, entry.paint, RX.paint)) o.material = bodyMat = adoptMaterial(o.material, { role: 'carPaint', color });
    else o.material = adoptMaterial(o.material);
  });
  if (!bodyMat) bodyMat = mat('carPaint', { color }); // nothing paintable: keep a handle so police livery etc. still work
  // re-pivot wheels about their own centres so syncMesh can spin/steer them; front wheels first
  const wheels = wheelNodes.map(w => {
    const wb = new THREE.Box3().setFromObject(w), c = wb.getCenter(new THREE.Vector3());
    const pivot = new THREE.Group(); g.add(pivot); pivot.position.copy(g.worldToLocal(c.clone())); pivot.updateMatrixWorld(true);
    pivot.attach(w); return pivot;
  }).sort((a, b) => b.position.z - a.position.z).slice(0, 4);
  while (wheels.length < 4) { const d = new THREE.Group(); g.add(d); wheels.push(d); }
  const extras = addTypeExtras(g, type, era, D, box.max.y - 0.04, bodyMat, T, { model: true, lightbar: entry.lightbar ?? (red ? false : undefined), taxiSign: entry.taxiSign, red, blue });
  let pool = null;
  if (glowTex) { pool = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 11), mat('headlightPool')); pool.rotation.x = -Math.PI / 2; pool.position.set(0, 0.05, D.L / 2 + 5.5); g.add(pool); }
  // lamps painted into the texture: add lens quads + glow sprites so head/tail/brake lights work at night
  if (!root.getObjectByProperty('material', headMat)) {
    const bb = new THREE.Box3().setFromObject(root), h = bb.max.y - bb.min.y, w = bb.max.x - bb.min.x;
    const L = entry.lamps || {}, hy = bb.min.y + h * (L.headY ?? 0.36), ty = bb.min.y + h * (L.tailY ?? 0.4), hx = w * (L.headX ?? 0.33), tx = w * (L.tailX ?? 0.36);
    const lens = new THREE.PlaneGeometry(0.26, 0.13);
    for (const sx of [-1, 1]) {
      const hm = new THREE.Mesh(lens, headMat); hm.position.set(sx * hx, hy, bb.max.z + 0.012); g.add(hm);
      const tm = new THREE.Mesh(lens, tailMat); tm.position.set(sx * tx, ty, bb.min.z - 0.012); tm.rotation.y = Math.PI; g.add(tm);
      if (glowTex) {
        const hs = new THREE.Sprite(mat('carLampGlow', { color: 0xffe2a8 })); hs.position.set(sx * hx, hy, bb.max.z + 0.15); hs.scale.setScalar(1.1); hs.userData.lampGlow = 'head'; g.add(hs);
        const ts = new THREE.Sprite(mat('carLampGlow', { color: 0xff2010 })); ts.position.set(sx * tx, ty, bb.min.z - 0.15); ts.scale.setScalar(0.7); ts.userData.lampGlow = 'tail'; g.add(ts);
      }
    }
  }
  // LOD: the model itself stays up at distance; only dressing toggles (a manifest lod url can come later)
  const near = g.children.filter(o => o !== root && !wheels.includes(o));
  const lod = new THREE.Group();
  return { group: g, bodyMat, tailMat, wheels, extras, pool, lod, near, tailFar: null, model: entry.url };
}
function isAncestor(a, o) { for (let p = o.parent; p; p = p.parent) if (p === a) return true; return false; }
// Vehicle visual factory: glTF model if the manifest has one for type+era, otherwise the procedural car
export function createVehicleVisual(type, color, era, T) {
  const e = models().vehicle(type, era);
  if (e) { try { return buildModelCarMesh(e, type, color, era, T); } catch (err) { console.warn('[models] car fallback', type, err); } }
  return buildCarMesh(type, color, era, T);
}

let VID = 0;
export class Vehicle {
  constructor(type, color, era, T) {
    this.id = ++VID;
    this.type = type; this.def = eraDef(type, era); this.era = era;
    const m = createVehicleVisual(type, color, era, T); this.model = m.model || null;
    Object.assign(this, { mesh: m.group, bodyMat: m.bodyMat, tailMat: m.tailMat, wheels: m.wheels, extras: m.extras, pool: m.pool, lodMesh: m.lod, nearParts: m.near, tailFar: m.tailFar });
    this.isNear = true;
    this.color = color;
    this.x = 0; this.z = 0; this.h = 0; this.vx = 0; this.vz = 0; this.w = 0;
    this.steer = 0; this.throttle = 0; this.brake = 0; this.handbrake = false; this.spinT = 0;
    this.health = 100; this.dead = false;
    this.driver = null; // 'player' | 'ai' | 'cop' | 'perp' | null
    this.mode = 'parked'; // 'lane' (kinematic traffic) | 'physics' | 'parked'
    this.siren = false; this.sirenT = Math.random() * 10;
    this.halfL = this.def.L / 2; this.halfW = this.def.W / 2;
    this.wheelSpin = 0; this.lastImpact = 0; this.honkT = 0;
    this.smoke = 0;
  }
  get speed() { return Math.hypot(this.vx, this.vz); }
  get fwdSpeed() { return this.vx * Math.sin(this.h) + this.vz * Math.cos(this.h); }
  setLOD(near) { // near: full detail (~12 draws); far: merged body + tail lights (2 draws), no shadow
    if (near === this.isNear) return; this.isNear = near;
    for (const o of this.nearParts) o.visible = near || o === this.tailFar || (this.siren && o.isGroup);
    this.lodMesh.visible = !near;
  }
  setPose(x, z, h) { this.x = x; this.z = z; this.h = h; }
  physics(dt) {
    const D = this.def;
    const fx = Math.sin(this.h), fz = Math.cos(this.h);
    const rx = -Math.cos(this.h), rz = Math.sin(this.h);
    let vf = this.vx * fx + this.vz * fz;
    let vs = this.vx * rx + this.vz * rz;
    const healthK = this.health > 0 ? (this.health < 25 ? 0.55 : 1) : 0;
    const th = this.throttle * healthK;
    if (th > 0) {
      if (vf < -0.5) vf += 18 * th * dt; // braking from reverse
      else vf += D.accel * th * Math.max(0.1, 1 - vf / D.top) * dt;
    } else if (th < 0) {
      if (vf > 0.5) vf += 22 * th * dt; // brake
      else vf = Math.max(-9, vf + 6 * th * dt);
    }
    if (this.brake > 0) vf -= Math.sign(vf) * Math.min(Math.abs(vf), 24 * this.brake * dt);
    // drag
    vf -= vf * (0.08 + (th === 0 ? 0.25 : 0)) * dt;
    if (th === 0 && Math.abs(vf) < 0.3) vf *= 0.9;
    if (this.handbrake) vf -= Math.sign(vf) * Math.min(Math.abs(vf), 6 * dt);
    // lateral grip
    const spin = this.spinT > 0; if (spin) { this.spinT -= dt; vf -= vf * 0.9 * dt; } // PIT: rear breaks loose, car scrubs speed
    const grip = (spin ? 0.9 : this.handbrake ? 1.2 : D.grip * (Math.abs(vs) > 6 ? 0.55 : 1)) * ROAD.grip; // wet / snowy streets slide
    vs *= Math.exp(-grip * dt);
    this.vx = fx * vf + rx * vs; this.vz = fz * vf + rz * vs;
    // steering → yaw rate (bicycle model, speed-limited steering)
    const sp = Math.abs(vf);
    const maxSteer = 0.62 / (1 + sp * 0.045);
    const targetW = (vf * Math.tan(this.steer * maxSteer)) / 2.9 * (this.handbrake ? 1.55 : 1) * (spin ? 0.25 : 1); // spinning: steering barely bites
    const k = spin ? 0.7 : this.handbrake ? 4 : 9;
    this.w += (targetW - this.w) * (1 - Math.exp(-k * dt));
    this.h = angleWrap(this.h + this.w * dt);
    this.x += this.vx * dt; this.z += this.vz * dt;
    this.slip = Math.abs(vs);
    this.collideWorld();
  }
  collideWorld() {
    const fx = Math.sin(this.h), fz = Math.cos(this.h);
    const r = this.halfW + 0.05, off = this.halfL - this.halfW;
    let hit = false, nx = 0, nz = 0;
    for (const o of [-off, 0, off]) {
      const cx = this.x + fx * o, cz = this.z + fz * o;
      const res = resolveCircle(cx, cz, r);
      if (res.hit) {
        this.x += res.x - cx; this.z += res.z - cz;
        hit = true; nx += res.nx; nz += res.nz;
        this.w += o * 0.02 * (res.nx * fz - res.nz * fx) * this.speed * 0.2;
      }
    }
    if (hit) {
      const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
      const vn = this.vx * nx + this.vz * nz;
      if (vn < 0) {
        this.vx -= 1.25 * vn * nx; this.vz -= 1.25 * vn * nz;
        this.vx *= 0.85; this.vz *= 0.85;
        this.impact(-vn);
      }
    }
  }
  impact(s) {
    if (s > 4) { this.health -= (s - 4) * 2.2; this.lastImpact = s; this.impactT = performance.now(); }
    if (this.health <= 0 && !this.dead) { this.health = 0; this.dead = true; }
  }
  syncMesh(dt, night, t) {
    this.mesh.position.set(this.x, 0, this.z);
    this.mesh.rotation.y = this.h;
    const vf = this.fwdSpeed;
    this.wheelSpin += vf * dt / 0.36;
    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i];
      w.rotation.x = this.wheelSpin;
      if (i < 2) w.rotation.y = this.steer * 0.45;
    }
    // body roll / pitch for weight
    const lat = this.w * vf * 0.004;
    this.mesh.rotation.z = clamp(lat, -0.06, 0.06);
    const braking = this.brake > 0 || (this.throttle < 0 && vf > 0.5);
    this.tailMat.color.setRGB(braking ? 2.4 : 0.45 + night * 1.15, 0.03, 0.03);
    if (this.glows === undefined) { this.glows = []; this.mesh.traverse(o => { if (o.userData.lampGlow) this.glows.push(o); }); }
    for (const gl of this.glows) gl.material.opacity = gl.userData.lampGlow === 'head' ? night * 0.9 * (this.health > 0 && this.driver ? 1 : 0) : (this.driver ? (braking ? 0.95 : night * 0.45) : 0);
    if (this.pool) { this.pool.material.opacity = night * 0.04 * (this.health > 0 ? 1 : 0); this.pool.visible = night > 0.05; }
    if (this.extras.red) {
      this.sirenT += dt;
      const on = this.siren;
      const ph = Math.floor(this.sirenT * 6) % 2;
      this.extras.red.color.setRGB(on && ph ? 4 : 0.25, 0, 0);
      this.extras.blue.color.setRGB(0, 0.05, on && !ph ? 4 : 0.25);
    }
    if (this.extras.sign) this.extras.sign.material.emissiveIntensity = 0.2 + night * 1.2;
  }
}
// Street mix per era: '75 land yachts and wagons, '85 baseline, '95 compacts and minivans
const CIV_MIX = {
  1975: [['taxi', 0.3], ['sedan', 0.25], ['wagon', 0.15], ['coupe', 0.15], ['compact', 0.07], ['van', 0.08]],
  1985: [['taxi', 0.28], ['sedan', 0.27], ['wagon', 0.13], ['compact', 0.14], ['van', 0.1], ['coupe', 0.08]],
  1995: [['taxi', 0.28], ['sedan', 0.32], ['compact', 0.2], ['van', 0.14], ['coupe', 0.06]],
};
export function randomCivType(era) {
  let r = Math.random();
  for (const [t, w] of CIV_MIX[era] || CIV_MIX[1985]) { r -= w; if (r <= 0) return t; }
  return 'sedan';
}
export function civColor(type, era) {
  if (type === 'taxi') return '#e8b818';
  return pick(CIV_COLORS[era]);
}
