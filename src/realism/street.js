// One rainy-night block for the isolated realism test. Current look rebuilds the
// prototype's flat facades and primitive props; real look swaps in 1985 Blender/CC0 assets.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import * as P from '../world/props.js';
import {
  currentRoadMaterial, currentWalkMaterial,
  currentFacadeMaterial, currentWindowMaterial, currentPropMaterial, volumeConeMaterial,
  markMaterial, sssPatch, upgradeCarPaint,
} from '../render/realism/materials.js';
import { applyPlanar } from '../render/realism/reflect.js';
import {
  createWindowBatch, addWindowInstance, finishWindowBatch, updateWindowLod, WINDOW_SIZE,
} from './interiors.js';
import {
  asphaltMaterial, sidewalkMaterial, curbMaterial, lanePaintMaterial,
  graffitiMaterial, steamMaterial, grimeMaterial, wornPaintMaterial, contactShadowMaterial,
  initStreetTextures,
} from '../render/realism/streetGround.js';

// 11.0 m curb to curb: two 10 ft lanes plus two 8 ft parking lanes. Sidewalks 3.6 m.
const ROAD_W = 11.0, WALK = 3.6, LEN = 84, CURB = 0.15;
const CROSS_Z = -27;
const FACADE_X = ROAD_W / 2 + WALK;

function mesh(geo, mat, x, y, z, ry = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z); m.rotation.y = ry;
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

function addCurrentBuildings(root) {
  const colors = [0x6a3a2c, 0x5a3428, 0x7a4a38, 0x4a3028, 0x6a4030];
  const depths = [12, 10.5, 14, 11, 12.5, 10];
  let z = -LEN / 2 + 2;
  let i = 0;
  while (z < LEN / 2 - 4) {
    const w = depths[i % depths.length];
    const h = 14 + (i % 3) * 3.2;
    for (const side of [-1, 1]) {
      const x = side * (ROAD_W / 2 + WALK + 5);
      const b = mesh(new THREE.BoxGeometry(10, h, w), currentFacadeMaterial(colors[i % colors.length]), x, h / 2, z + w / 2);
      root.add(b);
      const cols = 3, rows = Math.max(3, Math.floor((h - 4.4) / 3.1));
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const lit = ((r + c + i) % 3) !== 0;
        const wx = x - side * 5.02;
        const wy = 5.4 + r * 3.05;
        const wz = z + 1.4 + c * ((w - 2.4) / Math.max(1, cols - 1));
        const win = mesh(new THREE.PlaneGeometry(1.05, 1.7), currentWindowMaterial(lit), wx, wy, wz, side < 0 ? Math.PI / 2 : -Math.PI / 2);
        win.castShadow = false;
        root.add(win);
      }
    }
    z += w + 0.4; i++;
  }
}

function addCurrentProps(root) {
  const mat = currentPropMaterial();
  const place = (geo, x, y, z, ry = 0) => root.add(mesh(geo, mat, x, y, z, ry));
  for (let z = -30; z <= 30; z += 20) {
    place(P.lampPole(), -ROAD_W / 2 - 0.6, CURB, z, Math.PI / 2);
    place(P.lampPole(), ROAD_W / 2 + 0.6, CURB, z + 8, -Math.PI / 2);
  }
  place(P.hydrant(), -ROAD_W / 2 - 1.1, CURB, -6);
  place(P.hydrant(), ROAD_W / 2 + 1.1, CURB, 14);
  place(P.trashCan(), -ROAD_W / 2 - 1.3, CURB, 4);
  place(P.trashCan(), ROAD_W / 2 + 1.4, CURB, -12);
  place(P.payphone(), -ROAD_W / 2 - 1.6, CURB, 18, Math.PI / 2);
  place(P.mailBox(), ROAD_W / 2 + 1.5, CURB, 2, -Math.PI / 2);
  place(P.newsBox(), -ROAD_W / 2 - 1.6, CURB, -18, Math.PI / 2);
  place(P.bagPile(), ROAD_W / 2 + 1.3, CURB, 22);
  place(P.parkingMeter(), -ROAD_W / 2 - 0.55, CURB, -2);
  place(P.parkingMeter(), -ROAD_W / 2 - 0.55, CURB, 8);
  place(P.manhole(), 1.2, 0.02, 3);
}

async function loadGltf(loader, url) {
  const gl = await loader.loadAsync(url);
  gl.scene.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = true;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (!m) continue;
      if (/sign|lamplens|headlight|lens/i.test(m.name || '')) {
        m.emissive = m.emissive || new THREE.Color(0xffc078);
        if (/sign/i.test(m.name)) m.emissiveIntensity = Math.max(m.emissiveIntensity || 0, 1.6);
        if (/lamplens|headlight/i.test(m.name)) m.emissiveIntensity = Math.max(m.emissiveIntensity || 0, 1.4);
      }
    }
  });
  gl.scene.traverse(o => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    if (mats.some(m => m && m.name === 'interior')) o.visible = false;
  });
  return gl.scene;
}

function instanceProp(root, src, spots) {
  src.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(src.matrixWorld).invert();
  src.traverse(obj => {
    if (!obj.isMesh) return;
    const local = new THREE.Matrix4().multiplyMatrices(inv, obj.matrixWorld);
    const inst = new THREE.InstancedMesh(obj.geometry, obj.material, spots.length);
    inst.castShadow = true;
    inst.receiveShadow = true;
    spots.forEach((s, i) => {
      const quat = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, s[3] || 0, 0));
      const world = new THREE.Matrix4().compose(new THREE.Vector3(s[0], s[1], s[2]), quat, new THREE.Vector3(1, 1, 1));
      inst.setMatrixAt(i, world.multiply(local));
    });
    root.add(inst);
  });
}

function cloneAt(src, x, y, z, ry = 0, s = 1) {
  const o = src.clone(true);
  o.position.set(x, y, z); o.rotation.y = ry; o.scale.setScalar(s);
  return o;
}

function facadeYaw(side) {
  // GLB facade faces +Z. Left curb faces +X, right curb faces -X.
  return side < 0 ? Math.PI / 2 : -Math.PI / 2;
}

const FACADES = {
  walkup_20: { w: 6.096, floors: 4, win: [0.95, 1.7] },
  walkup_25: { w: 7.62, floors: 4, win: [0.95, 1.7] },
  bodega_20: { w: 6.096, floors: 3, win: [0.95, 1.7] },
  laundry_25: { w: 7.62, floors: 3, win: [0.95, 1.7] },
  corner_25: { w: 7.62, floors: 4, win: [0.95, 1.7] },
};

function muteForeignSigns(scene, keepDeli) {
  if (keepDeli) return;
  scene.traverse(o => {
    if (!o.isMesh || !o.material) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const next = mats.map(m => {
      if (!m) return m;
      const img = m.map?.image;
      const src = img?.currentSrc || img?.src || m.map?.name || '';
      const isSign = /sign/i.test(m.name || '') || /bodega_sign/i.test(src);
      if (!isSign) return m;
      const c = m.clone();
      c.map = null;
      c.emissiveMap = null;
      c.color = new THREE.Color(0x3a2a22);
      c.emissive = new THREE.Color(0x000000);
      c.emissiveIntensity = 0;
      c.needsUpdate = true;
      return c;
    });
    o.material = next.length === 1 ? next[0] : next;
  });
}

function batchVariant(src, placements) {
  const group = new THREE.Group();
    const keepSign = /bodega|laundry|grocery/.test(placements[0]?.name || '');
  src.updateMatrixWorld(true);
  const rootInv = new THREE.Matrix4().copy(src.matrixWorld).invert();
  src.traverse(obj => {
    if (!obj.isMesh || !obj.visible) return;
    const matName = Array.isArray(obj.material) ? obj.material[0]?.name : obj.material?.name;
    if (!keepSign && matName === 'sign') return;
    const local = new THREE.Matrix4().multiplyMatrices(rootInv, obj.matrixWorld);
    const inst = new THREE.InstancedMesh(obj.geometry, obj.material, placements.length);
    inst.castShadow = true;
    inst.receiveShadow = true;
    placements.forEach((p, i) => {
      const world = new THREE.Matrix4().compose(p.pos, p.quat, new THREE.Vector3(1, 1, 1));
      inst.setMatrixAt(i, world.multiply(local));
    });
    inst.instanceMatrix.needsUpdate = true;
    group.add(inst);
  });
  return group;
}

function placeWindows(batch, placement, spec, depth) {
  const cols = spec.w < 8 ? 2 : spec.w < 12.5 ? 3 : 4;
  const quat = placement.quat;
  const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(quat);
  for (let f = 0; f < spec.floors; f++) {
    for (let c = 0; c < cols; c++) {
      const local = new THREE.Vector3(
        -spec.w / 2 + (c + 0.5) * (spec.w / cols),
        3.9 + f * 3.0 + 1.45,
        0.04,
      );
      const world = local.applyQuaternion(quat).add(placement.pos);
      const m = new THREE.Matrix4().compose(world, quat, new THREE.Vector3(spec.win[0] / WINDOW_SIZE.w, spec.win[1] / WINDOW_SIZE.h, 1));
      addWindowInstance(batch, m, world);
    }
  }
  // storefront panes
  for (const sx of [-spec.w * 0.26, spec.w * 0.26]) {
    const local = new THREE.Vector3(sx, 1.7, 0.05);
    const world = local.applyQuaternion(quat).add(placement.pos);
    const m = new THREE.Matrix4().compose(world, quat, new THREE.Vector3(2.4 / WINDOW_SIZE.w, 2.2 / WINDOW_SIZE.h, 1));
    addWindowInstance(batch, m, world.clone().add(normal));
  }
}

async function addRealBuildings(root, loader) {
  const names = ['walkup_25', 'walkup_20', 'bodega_20', 'walkup_25', 'laundry_25', 'walkup_20', 'corner_25', 'walkup_25', 'walkup_20'];
  const right = ['walkup_20', 'laundry_25', 'walkup_25', 'bodega_20', 'walkup_20', 'walkup_25', 'corner_25', 'walkup_20', 'walkup_25'];
  const cache = {};
  async function pair(name) {
    if (!cache[name]) {
      const hi = await loadGltf(loader, `realism/models/${name}.glb`);
      let lo = hi;
      try { lo = await loadGltf(loader, `realism/models/${name}_lod1.glb`); } catch (e) { lo = hi; }
      const keep = name === 'bodega_20' || name === 'laundry_25' || name === 'corner_bodega' || name === 'corner_grocery';
      muteForeignSigns(hi, keep);
      if (lo) muteForeignSigns(lo, keep);
      cache[name] = { hi, lo };
    }
    return cache[name];
  }
  const lamp = await loadGltf(loader, 'realism/models/cobra_lamp.glb');
  const lamps = [];
  const placements = [];

  async function row(side, list) {
    let z = -LEN / 2;
    let i = 0;
    while (z < LEN / 2 - 1 && i < 20) {
      const name = list[i % list.length];
      const src = await pair(name);
      const width = FACADES[name].w;
      const depth = 9.2;
      if (z + width > LEN / 2 + 0.5) break;
      // Leave the cross-street mouth open around z = -27.
      if (z < CROSS_Z + 6 && z + width > CROSS_Z - 6) { z = CROSS_Z + 6; continue; }
      const ry = facadeYaw(side);
      // Pivot is the street face, so the facade sits on the building line.
      const pos = new THREE.Vector3(side * FACADE_X, 0, z + width / 2);
      const quat = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0));
      placements.push({ name, side, pos, quat, depth, far: Math.abs(pos.z) > 26 });
      z += width;
      i++;
    }
  }
  await row(-1, names);
  await row(1, right);
  // 25 ft corner buildings: bodega on the left, grocery on the right, just past the cross-street mouth.
  const cornerZ = CROSS_Z + 5.5 + 7.62 / 2;
  for (const [name, side] of [['corner_bodega', -1], ['corner_grocery', 1]]) {
    const src = await pair(name);
    const quat = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, facadeYaw(side), 0));
    placements.push({
      name, side, quat, depth: 9.2, far: false,
      pos: new THREE.Vector3(side * FACADE_X, 0, cornerZ),
    });
    if (!FACADES[name]) FACADES[name] = { w: 7.62, floors: 3, win: [0.95, 1.7] };
  }

  const windows = createWindowBatch(placements.length * 28);
  for (const name of Object.keys(FACADES)) {
    const near = placements.filter(p => p.name === name && !p.far);
    const far = placements.filter(p => p.name === name && p.far);
    const src = await pair(name);
    if (near.length) root.add(batchVariant(src.hi, near));
    if (far.length) root.add(batchVariant(src.lo, far));
    for (const p of placements.filter(q => q.name === name)) {
      placeWindows(windows, p, FACADES[name], p.depth);
    }
  }
  finishWindowBatch(windows);
  root.add(windows);
  root.userData.windows = windows;

  const lampPlaces = [];
  for (let z = -32; z <= 32; z += 16) {
    lampPlaces.push({ pos: new THREE.Vector3(-ROAD_W / 2 - 0.45, CURB, z), ry: Math.PI / 2 });
    lampPlaces.push({ pos: new THREE.Vector3(ROAD_W / 2 + 0.45, CURB, z + 8), ry: -Math.PI / 2 });
  }
  for (const lp of lampPlaces) {
    const L = cloneAt(lamp, lp.pos.x, lp.pos.y, lp.pos.z, lp.ry);
    root.add(L); lamps.push(L);
  }
  return lamps;
}

function addVolumes(root, lamps) {
  const mat = volumeConeMaterial();
  for (const lamp of lamps) {
    lamp.updateMatrixWorld(true);
    const head = new THREE.Vector3();
    lamp.localToWorld(head.set(2.15, 7.45, 0));
    const cone = new THREE.Mesh(new THREE.ConeGeometry(3.4, 7.2, 20, 1, true), mat);
    cone.position.copy(head); cone.position.y -= 3.5;
    cone.rotation.x = Math.PI;
    root.add(cone);
    const spot = new THREE.SpotLight(0xffb060, 3.6, 18, 0.6, 0.58, 1.65);
    spot.position.copy(head);
    spot.target.position.set(head.x * 0.15, 0, head.z);
    spot.castShadow = lamps.indexOf(lamp) < 4;
    if (spot.castShadow) { spot.shadow.mapSize.set(1024, 1024); spot.shadow.bias = -0.0004; spot.shadow.radius = 3; }
    root.add(spot); root.add(spot.target);
  }
}

async function addRealProps(root, loader) {
  const hydrant = await loadGltf(loader, 'realism/models/hydrant_us.glb');
  const bags = await loadGltf(loader, 'realism/models/bag_pile.glb');
  const mail = await loadGltf(loader, 'realism/models/mailbox.glb');
  const meter = await loadGltf(loader, 'realism/models/coin_meter.glb');
  const stop = await loadGltf(loader, 'realism/models/stop_sign.glb');
  const news = await loadGltf(loader, 'realism/models/news_box.glb');
  const phone = await loadGltf(loader, 'realism/models/payphone_open.glb');
  const manhole = await loadGltf(loader, 'realism/models/manhole_ph.glb');
  const drain = await loadGltf(loader, 'realism/models/storm_drain.glb');
  const dump = await loadGltf(loader, 'realism/models/dumpster.glb');
  const light = await loadGltf(loader, 'realism/models/traffic_light.glb');
  const scaffold = await loadGltf(loader, 'realism/models/scaffolding.glb');
  const vent = await loadGltf(loader, 'realism/models/steam_vent.glb');
  const trash = await loadGltf(loader, 'realism/models/wire_basket.glb');
  const sign = await loadGltf(loader, 'realism/models/street_sign.glb');

  const curbL = -ROAD_W / 2 - 1.15;
  const curbR = ROAD_W / 2 + 1.15;
  const shadow = contactShadowMaterial();
  const dropShadow = (x, z, sx, sz) => {
    const s = mesh(new THREE.PlaneGeometry(sx, sz), shadow, x, 0.03, z);
    s.rotation.x = -Math.PI / 2;
    s.castShadow = false;
    root.add(s);
  };
  const put = (src, x, y, z, ry, shadowSize) => {
    root.add(cloneAt(src, x, y, z, ry));
    if (shadowSize) dropShadow(x, z, shadowSize[0], shadowSize[1]);
  };
  instanceProp(root, hydrant, [
    [-6.2, CURB, 3.4, 0.3], [6.2, CURB, 7.2, -0.2], [-6.2, CURB, CROSS_Z + 5.6, 0.2],
    [-6.35, CURB, 12.4, 0.1], [-6.35, CURB, 9.6, 0.1],
  ]);
  instanceProp(root, bags, [
    [curbR, CURB, 9, 0.4], [-6.4, CURB, 14.2, -0.3], [curbR, CURB, -2, 0.2],
  ]);
  instanceProp(root, meter, [
    [-5.15, CURB, 5.4, 0], [-5.15, CURB, 0.6, 0], [-5.15, CURB, -4.2, 0],
    [-5.15, CURB, 13.0, 0], [-5.15, CURB, 10.2, 0],
    [5.15, CURB, 3.2, 0], [5.15, CURB, -1.4, 0], [5.15, CURB, 9.0, 0],
  ]);
  instanceProp(root, phone, [
    [curbL, CURB, 12, Math.PI / 2], [curbR, CURB, -11, -Math.PI / 2], [curbL, CURB, -18, Math.PI / 2],
  ]);
  instanceProp(root, news, [
    [-6.3, CURB, 4.6, Math.PI / 2], [-6.3, CURB, 5.1, Math.PI / 2], [-6.3, CURB, 5.6, Math.PI / 2],
    [-6.35, CURB, 11.2, Math.PI / 2], [-6.35, CURB, 11.7, Math.PI / 2],
    [6.3, CURB, 4.4, -Math.PI / 2], [6.3, CURB, 4.9, -Math.PI / 2],
    [-6.4, CURB, CROSS_Z + 6.4, Math.PI / 2], [6.4, CURB, CROSS_Z - 6.4, -Math.PI / 2],
  ]);
  instanceProp(root, trash, [
    [curbL, CURB, 3.5, 0], [curbR, CURB, -6, 0], [-6.4, CURB, 13.4, 0],
  ]);
  instanceProp(root, sign, [
    [-FACADE_X + 0.3, CURB, CROSS_Z + 6.2, 0.2], [FACADE_X - 0.3, CURB, CROSS_Z - 6.2, Math.PI],
  ]);
  instanceProp(root, stop, [
    [-6.0, CURB, CROSS_Z + 5.8, 0], [6.0, CURB, CROSS_Z - 5.8, Math.PI],
  ]);
  instanceProp(root, trash, [
    [-6.3, CURB, CROSS_Z + 4.8, 0], [6.3, CURB, CROSS_Z - 4.8, 0],
  ]);
  instanceProp(root, phone, [
    [-6.4, CURB, CROSS_Z + 7.2, Math.PI / 2],
  ]);
  instanceProp(root, manhole, [
    [0.8, 0.02, 4, 0], [-1.1, 0.02, -14, 0],
  ]);
  put(mail, curbR, CURB, 1.5, -Math.PI / 2, [0.8, 0.8]);
  put(drain, ROAD_W / 2 - 0.35, 0.02, -6, Math.PI / 2);
  put(dump, curbR + 0.7, CURB, -26, Math.PI, [2.2, 1.4]);
  put(light, -ROAD_W / 2 - 0.3, CURB, 30, Math.PI / 2);
  put(light, ROAD_W / 2 + 0.3, CURB, 30, -Math.PI / 2);
  put(scaffold, -(ROAD_W / 2 + WALK - 0.2), 0, -2, Math.PI / 2);
  put(vent, 1.6, 0.02, -2, 0);
  dropShadow(curbL, -7, 0.7, 0.7);
  dropShadow(curbR, 16, 0.7, 0.7);
  dropShadow(curbR, 9, 1.4, 1.1);
  dropShadow(curbL, 21, 1.4, 1.1);

  const steam = makeSteam(1.6, -2);
  root.add(steam);

  const graf = graffitiMaterial();
  const tag = mesh(new THREE.PlaneGeometry(3.2, 1.6), graf, -(ROAD_W / 2 + WALK) + 0.04, 1.7, -20, Math.PI / 2);
  tag.castShadow = false;
  root.add(tag);
  const tag2 = mesh(new THREE.PlaneGeometry(2.6, 1.3), graf, ROAD_W / 2 + WALK - 0.04, 1.5, 18, -Math.PI / 2);
  tag2.castShadow = false;
  root.add(tag2);
  const grime = grimeMaterial();
  const worn = wornPaintMaterial();
  for (const [x, z, ry] of [[-(ROAD_W / 2 + WALK) + 0.05, -8, Math.PI / 2], [ROAD_W / 2 + WALK - 0.05, 6, -Math.PI / 2], [-(ROAD_W / 2 + WALK) + 0.05, 14, Math.PI / 2]]) {
    const g = mesh(new THREE.PlaneGeometry(2.4, 1.1), grime, x, 0.7, z, ry);
    g.castShadow = false; root.add(g);
  }
  const paint = mesh(new THREE.PlaneGeometry(1.8, 0.7), worn, ROAD_W / 2 + WALK - 0.05, 2.4, -4, -Math.PI / 2);
  paint.castShadow = false; root.add(paint);
  return steam;
}

function makeSteam(x, z) {
  const n = 180;
  const pos = new Float32Array(n * 3);
  const seed = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    pos[i * 3] = x + (Math.random() - 0.5) * 0.4;
    pos[i * 3 + 1] = 0.05;
    pos[i * 3 + 2] = z + (Math.random() - 0.5) * 0.4;
    seed[i] = Math.random();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  const pts = new THREE.Points(geo, steamMaterial());
  pts.frustumCulled = false;
  return pts;
}

async function addCarsAndPeople(root, look) {
  const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
  const sedan70 = await loadGltf(loader, 'models/cars/1970s-sedan.glb');
  const sedan80 = await loadGltf(loader, 'models/cars/1980s-sedan.glb');
  const wagon = await loadGltf(loader, 'models/cars/1980s-station-wagon.glb');
  const van = await loadGltf(loader, 'models/cars/1980s-van.glb');
  const checker = await loadGltf(loader, 'realism/models/checker_cab.glb');
  const caprice = await loadGltf(loader, 'realism/models/caprice_cab.glb');
  const nypd = await loadGltf(loader, 'realism/models/nypd_1985.glb');
  const bus = await loadGltf(loader, 'realism/models/rts_bus.glb');
  const dannyG = await loader.loadAsync('models/cast/danny85.glb');
  const civG = await loader.loadAsync('models/cast/m_casual3.glb');
  const civ2G = await loader.loadAsync('models/cast/f_casual1.glb');
  const copG = await loader.loadAsync('models/cast/cop_a.glb');
  const mixers = [];

  const prepCar = (src, color) => {
    const o = src.clone(true);
    o.traverse(n => {
      if (!n.isMesh) return;
      n.castShadow = true; n.receiveShadow = true;
      if (look === 'real' && n.material) {
        const mats = Array.isArray(n.material) ? n.material : [n.material];
        const next = mats.map(m => {
          const c = m.clone();
          if (/paint|body/i.test(c.name) || /body/i.test(n.name)) {
            if (color) c.color = new THREE.Color(color);
            return upgradeCarPaint(c);
          }
          return c;
        });
        n.material = next.length === 1 ? next[0] : next;
      } else if (color && n.material && /body/i.test(n.name)) {
        n.material = n.material.clone(); n.material.color = new THREE.Color(color);
      }
    });
    return o;
  };
  const prepHuman = (gltf, h = 1.78) => {
    const o = cloneSkinned(gltf.scene);
    o.traverse(n => {
      if (!n.isMesh) return;
      n.castShadow = true; n.receiveShadow = true;
      if (look === 'real' && n.material) {
        const mats = Array.isArray(n.material) ? n.material : [n.material];
        mats.forEach(m => { if (/body|skin|head/i.test(m.name || '') || /body/i.test(n.name)) sssPatch(m); });
      }
    });
    const box = new THREE.Box3().setFromObject(o);
    const size = box.getSize(new THREE.Vector3());
    o.scale.setScalar(h / Math.max(0.1, size.y));
    const idle = (gltf.animations || []).find(c => /idle/i.test(c.name)) || gltf.animations?.[0];
    if (idle) {
      const mixer = new THREE.AnimationMixer(o);
      mixer.clipAction(idle).play();
      mixers.push(mixer);
    }
    return o;
  };

  // Parked cars on both curbs. Grab3D cars face +Z; left curb faces -Z, right faces +Z.
  const parkX = 4.45;
  const leftCars = [
    [checker, null, -22], [sedan80, '#6a1a1a', -14], [caprice, null, -6],
    [wagon, '#2c2a28', 2], [checker, null, 10], [sedan70, '#1d2c44', 18],
    [caprice, null, 26],
  ];
  const rightCars = [
    [caprice, null, -20], [sedan70, '#243028', -12], [checker, null, -4],
    [nypd, null, 4], [caprice, null, 12], [van, '#3a3a32', 20],
    [checker, null, 28],
  ];
  const shadow = contactShadowMaterial();
  const park = (src, color, x, z, ry) => {
    const c = prepCar(src, color);
    c.position.set(x, 0, z);
    c.rotation.y = ry;
    root.add(c);
    const s = mesh(new THREE.PlaneGeometry(2.1, 4.8), shadow, x, 0.025, z);
    s.rotation.x = -Math.PI / 2;
    s.rotation.z = ry;
    s.castShadow = false;
    root.add(s);
  };
  for (const [src, color, z] of leftCars) park(src, color, -parkX, z, Math.PI);
  for (const [src, color, z] of rightCars) park(src, color, parkX, z, 0);
  const drive = prepCar(sedan80, '#1a2a4a');
  drive.position.set(1.5, 0, 10);
  root.add(drive);
  const cityBus = prepCar(bus, null);
  cityBus.traverse(n => {
    if (!n.isMesh || !n.material) return;
    const mats = Array.isArray(n.material) ? n.material : [n.material];
    mats.forEach(m => { if (m && m.name === 'paint') m.color = new THREE.Color('#1d4f8a'); });
  });
  cityBus.position.set(-1.7, 0, -2);
  cityBus.rotation.y = Math.PI;
  root.add(cityBus);
  const mover = prepCar(caprice, null);
  mover.position.set(1.6, 0, 2.5);
  root.add(mover);
  drive.userData.movers = [cityBus, mover];

  const walkL = -(ROAD_W / 2 + 1.5);
  const walkR = ROAD_W / 2 + 1.6;
  const p1 = prepHuman(dannyG); p1.position.set(walkL, CURB, 4.6); p1.rotation.y = 0.3; root.add(p1);
  const p2 = prepHuman(civG, 1.76); p2.position.set(walkL - 0.45, CURB, 2.4); p2.rotation.y = 3.2; root.add(p2);
  const p3 = prepHuman(copG); p3.position.set(walkR, CURB, 1.0); p3.rotation.y = -2.1; root.add(p3);
  const p4 = prepHuman(civ2G, 1.68); p4.position.set(walkR - 0.2, CURB, 5.2); p4.rotation.y = 2.6; root.add(p4);
  const p5 = prepHuman(civG, 1.8); p5.position.set(walkL + 0.3, CURB, -0.4); p5.rotation.y = 0.2; root.add(p5);
  const extra = [
    [civ2G, walkR, -2.2, 2.4, 1.7],
    [dannyG, walkL, 7.2, 0.1, 1.78],
    [civG, walkR, -6.5, -1.6, 1.74],
    [copG, walkL, -4.2, 0.4, 1.8],
    [civ2G, walkR, 8.4, 3.0, 1.66],
    [civG, walkL, -8.0, 0.2, 1.72],
    [copG, walkR, -9.5, 2.8, 1.8],
  ];
  for (const [gltf, x, z, ry, h] of extra) {
    const p = prepHuman(gltf, h);
    p.position.set(x, CURB, z);
    p.rotation.y = ry;
    root.add(p);
  }
  drive.userData.mixers = mixers;
  return drive;
}

async function addGround(root, look, reflection) {
  let road, walkL, walkR;
  if (look === 'real') {
    const roadMat = await asphaltMaterial();
    if (reflection) applyPlanar(roadMat, reflection);
    road = mesh(new THREE.PlaneGeometry(ROAD_W, LEN, 1, 1), roadMat, 0, 0.01, 0);
    road.rotation.x = -Math.PI / 2; road.castShadow = false;
    const cross = mesh(new THREE.PlaneGeometry(42, 11, 1, 1), roadMat, 0, 0.012, CROSS_Z);
    cross.rotation.x = -Math.PI / 2; cross.castShadow = false;
    root.add(cross);
    const paintX = lanePaintMaterial();
    for (const z of [CROSS_Z - 4.2, CROSS_Z + 4.2]) {
      for (let i = -4; i <= 4; i++) {
        const bar = mesh(new THREE.PlaneGeometry(0.38, 3.0), paintX, i * 0.7, 0.028, z);
        bar.rotation.x = -Math.PI / 2; bar.castShadow = false; root.add(bar);
      }
    }
    // 12 ft corner radius pads and curb ramps at the four corners.
    const curbMatEarly = await curbMaterial();
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const ramp = mesh(new THREE.BoxGeometry(1.4, 0.08, 1.4), curbMatEarly, sx * 6.3, 0.04, CROSS_Z + sz * 6.3);
      ramp.castShadow = false;
      root.add(ramp);
    }

    const walkMat = await sidewalkMaterial();
    const slab = new THREE.BoxGeometry(1.15, CURB, 1.15);
    const count = Math.ceil(WALK / 1.15) * Math.ceil(LEN / 1.15);
    const instL = new THREE.InstancedMesh(slab, walkMat, count);
    const instR = new THREE.InstancedMesh(slab, walkMat, count);
    instL.receiveShadow = instR.receiveShadow = true;
    const dummy = new THREE.Object3D();
    let n = 0;
    for (let z = -LEN / 2 + 0.6; z < LEN / 2; z += 1.18) {
      if (z > CROSS_Z - 5.5 && z < CROSS_Z + 5.5) continue;
      for (let x = 0.6; x < WALK; x += 1.18) {
        dummy.position.set(-(ROAD_W / 2 + x), CURB / 2, z);
        dummy.updateMatrix();
        instL.setMatrixAt(n, dummy.matrix);
        dummy.position.set(ROAD_W / 2 + x, CURB / 2, z);
        dummy.updateMatrix();
        instR.setMatrixAt(n, dummy.matrix);
        n++;
      }
    }
    instL.count = instR.count = n;
    walkL = instL; walkR = instR;

    const curbMat = await curbMaterial();
    const curbL = mesh(new THREE.BoxGeometry(0.18, CURB + 0.04, LEN), curbMat, -ROAD_W / 2, (CURB + 0.04) / 2, 0);
    const curbR = mesh(new THREE.BoxGeometry(0.18, CURB + 0.04, LEN), curbMat, ROAD_W / 2, (CURB + 0.04) / 2, 0);
    root.add(curbL, curbR);

    const paint = lanePaintMaterial();
    for (let z = -LEN / 2 + 3; z < LEN / 2 - 2; z += 7.5) {
      const m = mesh(new THREE.PlaneGeometry(0.16, 3.0), paint, 0, 0.025, z);
      m.rotation.x = -Math.PI / 2; m.castShadow = false; root.add(m);
    }
    for (let i = -3; i <= 3; i++) {
      const bar = mesh(new THREE.PlaneGeometry(0.42, 2.6), paint, i * 0.7, 0.026, 30);
      bar.rotation.x = -Math.PI / 2; bar.castShadow = false; root.add(bar);
    }
  } else {
    road = mesh(new THREE.PlaneGeometry(ROAD_W, LEN), currentRoadMaterial(), 0, 0, 0);
    road.rotation.x = -Math.PI / 2;
    walkL = mesh(new THREE.BoxGeometry(WALK, CURB, LEN), currentWalkMaterial(), -(ROAD_W / 2 + WALK / 2), CURB / 2, 0);
    walkR = mesh(new THREE.BoxGeometry(WALK, CURB, LEN), currentWalkMaterial(), ROAD_W / 2 + WALK / 2, CURB / 2, 0);
    const mark = markMaterial();
    for (let z = -LEN / 2 + 4; z < LEN / 2; z += 8) {
      const m = mesh(new THREE.PlaneGeometry(0.18, 3.2), mark, 0, 0.015, z);
      m.rotation.x = -Math.PI / 2; m.castShadow = false; root.add(m);
    }
  }
  root.add(road, walkL, walkR);
  return road;
}

export async function buildStreet(scene, look, reflection, renderer) {
  if (look === 'real') initStreetTextures(renderer);
  const root = new THREE.Group();
  scene.add(root);
  const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);

  const road = await addGround(root, look, reflection);

  let lamps = [];
  let steam = null;
  if (look === 'real') {
    lamps = await addRealBuildings(root, loader);
    steam = await addRealProps(root, loader);
    addVolumes(root, lamps);
  } else {
    addCurrentBuildings(root);
    addCurrentProps(root);
  }
  const driveCar = await addCarsAndPeople(root, look);
  return {
    root, road, lamps, driveCar, steam,
    update(dt, camera) {
      if (steam?.material?.uniforms?.uTime) steam.material.uniforms.uTime.value += dt;
      if (camera) updateWindowLod(root.userData.windows, camera);
      const movers = driveCar?.userData.movers || [];
      movers.forEach((car, i) => {
        car.position.z -= dt * (i === 0 ? 4.5 : 6.5);
        if (car.position.z < -36) car.position.z = 28;
      });
    },
  };
}

export const CAMERAS = {
  onfoot: { pos: [-6.55, 1.68, 7.2], look: [0.4, 1.45, -8] },
  curb: { pos: [-6.15, 1.66, 9.2], look: [-4.6, 1.35, 1.2] },
  drive: { pos: [1.35, 1.92, 16.6], look: [1.15, 1.15, -2] },
  cab: { pos: [-0.4, 1.85, 14.8], look: [-4.45, 1.05, 10] },
  meter: { pos: [-4.3, 1.35, 6.3], look: [-5.15, 1.15, 5.4] },
  phone: { pos: [-5.3, 1.45, 13.1], look: [-6.55, 1.4, 12] },
  news: { pos: [-5.1, 1.2, 7.6], look: [-6.3, 0.85, 6.7] },
};
