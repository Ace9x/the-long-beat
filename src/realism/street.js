// One rainy-night block for the isolated realism test. Current look rebuilds the
// prototype's flat facades and primitive props; real look swaps in Blender/CC0 assets.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import * as P from '../world/props.js';
import {
  pbrSet, wetRoadMaterial, wetWalkMaterial, currentRoadMaterial, currentWalkMaterial,
  currentFacadeMaterial, currentWindowMaterial, currentPropMaterial, volumeConeMaterial,
  markMaterial, sssPatch, upgradeCarPaint, rainSplashMaterial,
  interiorWindowMaterial, headlightMaterial,
  awningMaterial, gateMaterial, shopSignMaterial, shopInteriorMaterial,
} from '../render/realism/materials.js';
import cameras from '../../cameras.json';
import { applyPlanar } from '../render/realism/reflect.js';
import { loadTex } from '../render/realism/materials.js';

let brickAo = null;
function loadAo() {
  brickAo ||= loadTex('realism/tex/brick_ao.webp', false);
  return brickAo;
}

const ROAD_W = 16, WALK = 4.2, LEN = 78, CURB = 0.16;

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
      // painted window cards, like the prototype facade atlas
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
  place(P.hydrant(), -ROAD_W / 2 - 1.3, CURB, -6);
  place(P.hydrant(), ROAD_W / 2 + 1.3, CURB, 14);
  place(P.trashCan(), -ROAD_W / 2 - 1.5, CURB, 4);
  place(P.trashCan(), ROAD_W / 2 + 1.6, CURB, -12);
  place(P.payphone(), -ROAD_W / 2 - 1.8, CURB, 18, Math.PI / 2);
  place(P.mailBox(), ROAD_W / 2 + 1.7, CURB, 2, -Math.PI / 2);
  place(P.newsBox(), -ROAD_W / 2 - 1.8, CURB, -18, Math.PI / 2);
  place(P.bagPile(), ROAD_W / 2 + 1.5, CURB, 22);
  place(P.parkingMeter(), -ROAD_W / 2 - 0.7, CURB, -2);
  place(P.parkingMeter(), -ROAD_W / 2 - 0.7, CURB, 8);
  place(P.manhole(), 1.5, 0.02, 3);
}

async function loadGltf(loader, url) {
  const gl = await loader.loadAsync(url);
  gl.scene.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = true;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (!m) continue;
      if (/^brick$/i.test(m.name || '')) {
        m.color = new THREE.Color(0xffffff);
        if (m.normalScale) m.normalScale.set(1.15, 1.15);
        m.envMapIntensity = 0.22;
        m.roughness = Math.max(m.roughness ?? 0.8, 0.78);
        m.aoMap = loadAo();
        m.aoMapIntensity = 0.8;
      }
      if (/^stone$/i.test(m.name || '')) m.color = new THREE.Color(0xc8b8a4);
      if (/^trim$/i.test(m.name || '') || /^frame$/i.test(m.name || '')) m.color = new THREE.Color(0x6a5344);
      if (/^sign/i.test(m.name || '')) {
        m.emissive = m.emissive && m.emissive.getHex() ? m.emissive : new THREE.Color(0xff6030);
        m.emissiveIntensity = 2.4;
      }
      if (/lamplens/i.test(m.name || '')) {
        m.emissive = m.emissive || new THREE.Color(0xffb060);
        m.emissiveIntensity = 3.2;
      }
      if (/^brick$/i.test(m.name || '') && o.geometry?.attributes?.uv && !o.geometry.attributes.uv2) {
        o.geometry.setAttribute('uv1', o.geometry.attributes.uv);
      }
      if (/traffic-light_lens_red/i.test(m.name || '')) {
        m.emissive = new THREE.Color(0xff2a1a); m.emissiveIntensity = 1.4;
      }
      if (/traffic-light_lens_green/i.test(m.name || '')) {
        m.emissive = new THREE.Color(0x1dff6a); m.emissiveIntensity = 0.9;
      }
    }
  });
  return gl.scene;
}

function cloneAt(src, x, y, z, ry = 0, s = 1) {
  const o = src.clone(true);
  o.position.set(x, y, z); o.rotation.y = ry; o.scale.setScalar(s);
  return o;
}

function bodySize(src) {
  const body = src.getObjectByName('body');
  const box = new THREE.Box3().setFromObject(body || src);
  return box.getSize(new THREE.Vector3());
}

function hideBuriedWindows(bld, spots) {
  bld.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(bld.matrixWorld).invert();
  bld.traverse(o => {
    if (!o.isMesh) return;
    const mat = Array.isArray(o.material) ? o.material[0] : o.material;
    const name = mat?.name || '';
    if (name === 'glass' || /^glass_/i.test(o.name)) {
      const p = new THREE.Vector3();
      o.getWorldPosition(p);
      p.applyMatrix4(inv);
      spots.push({ building: bld, local: p });
      o.visible = false;
    } else if (name === 'interior' || name === 'darkin' || /^in_/i.test(o.name) || o.name === 'shopin') {
      o.visible = false;
    }
  });
}

const SHOP_SIGNS = [
  ['RECORDS', '#3a120c', '#ffd2a0'],
  ['DELI', '#102018', '#d8f0c8'],
  ['LAUNDRY', '#1a1428', '#f0d8ff'],
  ['BODEGA', '#2a1808', '#ffe0a8'],
  ['PHARMACY', '#102028', '#c8ecff'],
];

const shopSpots = [];

function dressStorefront(bld, seed, side = -1) {
  const body = bld.getObjectByName('body');
  if (!body) return;
  bld.updateMatrixWorld(true);
  body.updateWorldMatrix(true, false);
  body.geometry.computeBoundingBox();
  const toBuilding = new THREE.Matrix4().copy(bld.matrixWorld).invert().multiply(body.matrixWorld);
  const localBox = body.geometry.boundingBox.clone().applyMatrix4(toBuilding);
  const width = localBox.max.x - localBox.min.x;
  const facadeZ = Math.max(localBox.max.z, localBox.min.z);
  bld.traverse(o => {
    if (!o.isMesh) return;
    const mat = Array.isArray(o.material) ? o.material[0] : o.material;
    if (mat?.name === 'sign' || /^sign/i.test(o.name) || mat?.name === 'storeglass' || /^shopg/i.test(o.name) || /^shopin/i.test(o.name)) o.visible = false;
  });
  const [label, bg, fg] = SHOP_SIGNS[seed % SHOP_SIGNS.length];
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(width * 0.72, 0.85), shopSignMaterial(label, bg, fg));
  sign.position.set(0, 3.55, facadeZ + 0.22);
  sign.material.side = THREE.DoubleSide;
  bld.add(sign);
  const awningColor = seed % 2 ? 0x6a2420 : 0x1e3a32;
  const awning = new THREE.Mesh(new THREE.BoxGeometry(width * 0.7, 0.08, 1.15), awningMaterial(awningColor));
  awning.position.set(0, 3.15, facadeZ + 0.55);
  awning.rotation.x = -0.18;
  bld.add(awning);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(width * 0.7, 0.03, 1.16), awningMaterial(0xd8c8a4));
  stripe.position.set(0, 3.18, facadeZ + 0.56);
  stripe.rotation.x = -0.18;
  bld.add(stripe);
  const shopW = width * 0.28;
  for (const sx of [-width * 0.24, width * 0.24]) {
    if (seed % 3 === 0 && sx < 0) {
      const gate = new THREE.Mesh(new THREE.PlaneGeometry(shopW, 2.35), gateMaterial());
      gate.position.set(sx, 1.55, facadeZ + 0.06);
      bld.add(gate);
    } else {
      shopSpots.push({ building: bld, local: new THREE.Vector3(sx, 1.55, facadeZ + 0.08), w: shopW * 0.92 });
    }
  }
}

function addShopQuads(root, spots) {
  if (!spots.length) return;
  const geo = new THREE.PlaneGeometry(1, 1);
  const lit = new Float32Array(spots.length).fill(1);
  const kind = new Float32Array(spots.length);
  const curtain = new Float32Array(spots.length);
  for (let i = 0; i < spots.length; i++) if (i % 5 === 0) curtain[i] = 1;
  geo.setAttribute('aLit', new THREE.InstancedBufferAttribute(lit, 1));
  geo.setAttribute('aKind', new THREE.InstancedBufferAttribute(kind, 1));
  geo.setAttribute('aCurtain', new THREE.InstancedBufferAttribute(curtain, 1));
  geo.setAttribute('aGain', new THREE.InstancedBufferAttribute(new Float32Array(spots.length).fill(0.42), 1));
  const shops = new THREE.InstancedMesh(geo, interiorWindowMaterial(), spots.length);
  const dummy = new THREE.Object3D();
  const world = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  spots.forEach((spot, i) => {
    spot.building.updateMatrixWorld(true);
    world.copy(spot.local).applyMatrix4(spot.building.matrixWorld);
    spot.building.getWorldQuaternion(quat);
    dummy.position.copy(world);
    dummy.quaternion.copy(quat);
    dummy.scale.set(spot.w, 2.05, 1);
    dummy.updateMatrix();
    shops.setMatrixAt(i, dummy.matrix);
  });
  shops.instanceMatrix.needsUpdate = true;
  root.add(shops);
}

function addWindowQuads(root, spots) {
  if (!spots.length) return;
  const geo = new THREE.PlaneGeometry(1.05, 1.85);
  const lit = new Float32Array(spots.length);
  const kind = new Float32Array(spots.length);
  const curtain = new Float32Array(spots.length);
  const order = spots.map((_, i) => i).sort((a, b) => {
    const ha = Math.sin(a * 12.9898 + 78.233) * 43758.5453;
    const hb = Math.sin(b * 12.9898 + 78.233) * 43758.5453;
    return (ha - Math.floor(ha)) - (hb - Math.floor(hb));
  });
  const litCount = Math.round(spots.length * 0.36);
  for (let i = 0; i < litCount; i++) {
    lit[order[i]] = 1;
    if (i % 6 === 0) kind[order[i]] = 1;
  }
  for (let i = 0; i < spots.length; i++) {
    const h = Math.sin(i * 19.17 + 3.1) * 43758.5453;
    if ((h - Math.floor(h)) > 0.62) curtain[i] = 1;
  }
  geo.setAttribute('aLit', new THREE.InstancedBufferAttribute(lit, 1));
  geo.setAttribute('aKind', new THREE.InstancedBufferAttribute(kind, 1));
  geo.setAttribute('aCurtain', new THREE.InstancedBufferAttribute(curtain, 1));
  geo.setAttribute('aGain', new THREE.InstancedBufferAttribute(new Float32Array(spots.length).fill(1.45), 1));
  const meshWindows = new THREE.InstancedMesh(geo, interiorWindowMaterial(), spots.length);
  meshWindows.castShadow = false;
  meshWindows.receiveShadow = false;
  const dummy = new THREE.Object3D();
  const world = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const normal = new THREE.Vector3();
  spots.forEach((spot, i) => {
    spot.building.updateMatrixWorld(true);
    world.copy(spot.local).applyMatrix4(spot.building.matrixWorld);
    spot.building.getWorldQuaternion(quat);
    normal.set(0, 0, 1).applyQuaternion(quat);
    world.addScaledVector(normal, 0.04);
    dummy.position.copy(world);
    dummy.quaternion.copy(quat);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    meshWindows.setMatrixAt(i, dummy.matrix);
  });
  meshWindows.instanceMatrix.needsUpdate = true;
  root.add(meshWindows);
}

async function placeTenementRow(root, variants, fe, ac, spots, z0, z1, i0) {
  let z = z0;
  let i = i0;
  while (z < z1 - 2) {
    const src = variants[i % variants.length];
    const size = bodySize(src);
    const w = size.x;
    const depth = size.z;
    for (const side of [-1, 1]) {
      // Body depth only. Full bounds include the stoop and fire-escape stairs.
      const x = side * (ROAD_W / 2 + WALK + depth / 2);
      // Facade faces +Z in the glTF. Left side needs +PI/2 so that face looks toward the street.
      const ry = side < 0 ? Math.PI / 2 : -Math.PI / 2;
      const bld = cloneAt(src, x, 0, z + w / 2, ry);
      hideBuriedWindows(bld, spots);
      dressStorefront(bld, i * 2 + (side < 0 ? 0 : 1), side);
      root.add(bld);
      root.add(cloneAt(fe, side * (ROAD_W / 2 + WALK + 0.12), 4.4, z + w * 0.48, ry));
      root.add(cloneAt(ac, side * (ROAD_W / 2 + WALK - 0.02), 7.1, z + w * 0.28, ry));
      root.add(cloneAt(ac, side * (ROAD_W / 2 + WALK - 0.02), 10.2, z + w * 0.68, ry));
    }
    z += w + 0.15; i++;
  }
  return i;
}

async function addRealBuildings(root, loader) {
  const a = await loadGltf(loader, 'realism/models/tenement_a.glb');
  const b = await loadGltf(loader, 'realism/models/tenement_b.glb');
  const c = await loadGltf(loader, 'realism/models/tenement_c.glb');
  const fe = await loadGltf(loader, 'realism/models/fire_escape.glb');
  const ac = await loadGltf(loader, 'realism/models/wall_ac.glb');
  const variants = [a, b, c, a, b];
  const spots = [];
  // Extra rows past both ends so the street canyon does not open onto empty sky.
  let i = await placeTenementRow(root, variants, fe, ac, spots, -LEN / 2 - 28, -LEN / 2, 0);
  i = await placeTenementRow(root, variants, fe, ac, spots, -LEN / 2, LEN / 2, i);
  await placeTenementRow(root, variants, fe, ac, spots, LEN / 2, LEN / 2 + 22, i);
  const closer = cloneAt(a, 0, 0, -LEN / 2 - 34, 0);
  hideBuriedWindows(closer, spots);
  dressStorefront(closer, 9, 1);
  root.add(closer);
  addWindowQuads(root, spots);
  addShopQuads(root, shopSpots);
}

async function addRealProps(root, loader) {
  const lamp = await loadGltf(loader, 'realism/models/cobra_lamp.glb');
  const hydrant = await loadGltf(loader, 'realism/models/hydrant_us.glb');
  const trash = await loadGltf(loader, 'realism/models/trash_can.glb');
  const bags = await loadGltf(loader, 'realism/models/bag_pile.glb');
  const mail = await loadGltf(loader, 'realism/models/mailbox.glb');
  const meter = await loadGltf(loader, 'realism/models/parking_meter.glb');
  const news = await loadGltf(loader, 'realism/models/newsstand.glb');
  const phone = await loadGltf(loader, 'realism/models/phone_booth.glb');
  const manhole = await loadGltf(loader, 'realism/models/manhole.glb');
  const drain = await loadGltf(loader, 'realism/models/storm_drain.glb');
  const util = await loadGltf(loader, 'realism/models/utility_box.glb');
  const crate = await loadGltf(loader, 'realism/models/crate.glb');
  const dump = await loadGltf(loader, 'realism/models/dumpster.glb');
  const bench = await loadGltf(loader, 'realism/models/bench.glb');
  const bollard = await loadGltf(loader, 'realism/models/bollard.glb');
  const bag = await loadGltf(loader, 'realism/models/bag_pile.glb');

  const lamps = [];
  for (let z = -30; z <= 30; z += 20) {
    const L = cloneAt(lamp, -ROAD_W / 2 - 0.7, CURB, z, Math.PI / 2);
    const R = cloneAt(lamp, ROAD_W / 2 + 0.7, CURB, z + 8, -Math.PI / 2);
    root.add(L, R); lamps.push(L, R);
  }
  root.add(cloneAt(hydrant, -ROAD_W / 2 - 1.25, CURB, -6, 0.4));
  root.add(cloneAt(hydrant, ROAD_W / 2 + 1.25, CURB, 14, -0.3));
  root.add(cloneAt(trash, -ROAD_W / 2 - 1.6, CURB, 4));
  root.add(cloneAt(bags, ROAD_W / 2 + 1.7, CURB, 22, 0.5));
  root.add(cloneAt(bag, -ROAD_W / 2 - 1.8, CURB, -10, 0.8));
  root.add(cloneAt(bag, ROAD_W / 2 + 1.9, CURB, 8, -0.4));
  root.add(cloneAt(bag, -ROAD_W / 2 - 1.7, CURB, 28, 1.2));
  root.add(cloneAt(mail, ROAD_W / 2 + 1.7, CURB, 2, -Math.PI / 2));
  root.add(cloneAt(meter, -ROAD_W / 2 - 0.65, CURB, -2));
  root.add(cloneAt(meter, -ROAD_W / 2 - 0.65, CURB, 8));
  root.add(cloneAt(news, -ROAD_W / 2 - 1.9, CURB, -18, Math.PI / 2));
  root.add(cloneAt(phone, -ROAD_W / 2 - 2.0, CURB, 18, Math.PI / 2));
  root.add(cloneAt(manhole, 1.4, 0.01, 3));
  root.add(cloneAt(drain, ROAD_W / 2 - 0.4, 0.01, -8, Math.PI / 2));
  root.add(cloneAt(util, ROAD_W / 2 + 2.4, CURB, -20));
  root.add(cloneAt(crate, -ROAD_W / 2 - 2.2, CURB, 26, 0.4));
  root.add(cloneAt(dump, ROAD_W / 2 + 2.6, CURB, -28, Math.PI));
  root.add(cloneAt(bench, -ROAD_W / 2 - 2.4, CURB, 10, Math.PI / 2));
  root.add(cloneAt(bollard, -ROAD_W / 2 - 0.4, CURB, 30));
  root.add(cloneAt(bollard, ROAD_W / 2 + 0.4, CURB, 30));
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
    const spot = new THREE.SpotLight(0xff9a3c, 1.7, 9.5, 0.34, 0.38, 2.0);
    spot.position.copy(head);
    spot.target.position.set(head.x * 0.05, 0, head.z);
    spot.castShadow = lamps.indexOf(lamp) < 2;
    if (spot.castShadow) { spot.shadow.mapSize.set(1024, 1024); spot.shadow.bias = -0.0004; spot.shadow.radius = 2; }
    root.add(spot); root.add(spot.target);
  }
}

async function addCarsAndPeople(root, look) {
  const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
  const sedan = await loadGltf(loader, 'models/cars/1980s-sedan.glb');
  const taxi = await loadGltf(loader, 'models/cars/1990s-taxi.glb');
  const wagon = await loadGltf(loader, 'models/cars/1980s-station-wagon.glb');
  const dannyG = await loader.loadAsync('models/cast/danny85.glb');
  const civG = await loader.loadAsync('models/cast/m_casual3.glb');
  const civ2G = await loader.loadAsync('models/cast/f_casual1.glb');
  const civ3G = await loader.loadAsync('models/cast/m_sweater.glb');
  const copG = await loader.loadAsync('models/cast/cop_a.glb');
  const coupe = await loadGltf(loader, 'models/cars/1970s-coupe.glb');
  const hatch = await loadGltf(loader, 'models/cars/1980s-hatchback.glb');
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

  const parked = [
    [sedan, '#6a1a1a', -5.5, -14, Math.PI],
    [wagon, '#2a2a2a', -5.5, -4, Math.PI],
    [hatch, '#3a4a3a', -5.5, 12, Math.PI],
    [coupe, '#4a3020', -5.5, 24, Math.PI],
    [taxi, null, 5.5, -18, 0],
    [sedan, '#1c2430', 5.5, -6, 0],
    [wagon, '#5a5048', 5.5, 8, 0],
    [hatch, '#6a2020', 5.5, 22, 0],
  ];
  for (const [src, color, x, z, ry] of parked) {
    const car = prepCar(src, color);
    car.position.set(x, 0, z); car.rotation.y = ry; root.add(car);
  }
  const drive = prepCar(sedan, '#1a2a4a'); drive.position.set(2.2, 0, 4); root.add(drive);
  if (look === 'real') {
    const hl = new THREE.SpotLight(0xdde6f2, 0.55, 18, 0.26, 0.4, 2.0);
    hl.position.set(2.2, 0.7, 6.4);
    hl.target.position.set(2.2, 0.2, 16);
    root.add(hl); root.add(hl.target);
    const lensMat = headlightMaterial();
    for (const x of [1.55, 2.85]) {
      const lens = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.16), lensMat);
      lens.position.set(x, 0.62, 6.55);
      root.add(lens);
    }
  }

  const people = [
    [dannyG, 1.78, -4.4, 5.4, -0.55],
    [civG, 1.76, -10.6, 3.4, 3.3],
    [copG, 1.8, 10.2, -4.0, -2.2],
    [civ2G, 1.66, 10.4, 6.5, -1.4],
    [civ3G, 1.78, -10.3, 14.0, 0.2],
    [civG, 1.74, 10.1, -16.0, 2.6],
    [civ2G, 1.68, -10.5, -20.0, 1.1],
    [copG, 1.8, 10.3, 18.0, -0.6],
  ];
  for (const [g, h, x, z, ry] of people) {
    const p = prepHuman(g, h);
    const onRoad = g === dannyG;
    p.position.set(x, onRoad ? 0 : CURB, z); p.rotation.y = ry; root.add(p);
  }
  drive.userData.mixers = mixers;
  return drive;
}

function addSteam(root) {
  const mat = rainSplashMaterial();
  mat.uniforms.uAmt.value = 0.55;
  for (const [x, z] of [[-2.2, -6], [3.4, 11], [-1.1, 19]]) {
    const geo = new THREE.BufferGeometry();
    const n = 40, pos = new Float32Array(n * 3), seed = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = x + (Math.random() - 0.5) * 0.4;
      pos[i * 3 + 1] = 0.05;
      pos[i * 3 + 2] = z + (Math.random() - 0.5) * 0.4;
      seed[i] = Math.random();
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    const pts = new THREE.Points(geo, mat);
    pts.userData.steam = true;
    root.add(pts);
    root.add(mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.7, 8), markMaterial(), x, 0.35, z));
  }
}

export async function buildStreet(scene, look, reflection) {
  const root = new THREE.Group();
  scene.add(root);
  const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);

  let road, walkL, walkR;
  if (look === 'real') {
    const asphalt = pbrSet('asphalt');
    const pave = pbrSet('pavement');
    for (const t of [...Object.values(asphalt), ...Object.values(pave)]) t.repeat.set(8, 28);
    const roadMat = wetRoadMaterial(asphalt, 1);
    if (reflection) applyPlanar(roadMat, reflection);
    road = mesh(new THREE.PlaneGeometry(ROAD_W, LEN, 1, 1), roadMat, 0, 0, 0);
    road.rotation.x = -Math.PI / 2; road.castShadow = false;
    road.geometry.setAttribute('uv1', road.geometry.attributes.uv);
    roadMat.aoMap = asphalt.aoMap;
    roadMat.aoMapIntensity = 0.65;
    roadMat.lightMap = loadTex('realism/tex/street_lm.webp', true, false);
    roadMat.lightMapIntensity = 0.55;
    const walkMat = wetWalkMaterial(pave);
    walkL = mesh(new THREE.BoxGeometry(WALK, CURB, LEN), walkMat, -(ROAD_W / 2 + WALK / 2), CURB / 2, 0);
    walkR = mesh(new THREE.BoxGeometry(WALK, CURB, LEN), walkMat, ROAD_W / 2 + WALK / 2, CURB / 2, 0);
    for (const wlk of [walkL, walkR]) {
      wlk.geometry.setAttribute('uv1', wlk.geometry.attributes.uv);
    }
    walkMat.aoMap = pave.aoMap;
    walkMat.aoMapIntensity = 0.7;
    const curbMat = wetWalkMaterial(pave);
    curbMat.color = new THREE.Color(0x6e6a64);
    root.add(mesh(new THREE.BoxGeometry(0.18, 0.2, LEN), curbMat, -ROAD_W / 2 - 0.02, 0.1, 0));
    root.add(mesh(new THREE.BoxGeometry(0.18, 0.2, LEN), curbMat, ROAD_W / 2 + 0.02, 0.1, 0));
  } else {
    road = mesh(new THREE.PlaneGeometry(ROAD_W, LEN), currentRoadMaterial(), 0, 0, 0);
    road.rotation.x = -Math.PI / 2;
    walkL = mesh(new THREE.BoxGeometry(WALK, CURB, LEN), currentWalkMaterial(), -(ROAD_W / 2 + WALK / 2), CURB / 2, 0);
    walkR = mesh(new THREE.BoxGeometry(WALK, CURB, LEN), currentWalkMaterial(), ROAD_W / 2 + WALK / 2, CURB / 2, 0);
  }
  root.add(road, walkL, walkR);

  const mark = markMaterial();
  for (let z = -LEN / 2 + 4; z < LEN / 2; z += 8) {
    const m = mesh(new THREE.PlaneGeometry(0.18, 3.2), mark, 0, 0.015, z);
    m.rotation.x = -Math.PI / 2; m.castShadow = false; root.add(m);
  }
  // crosswalk
  for (let i = -4; i <= 4; i++) {
    const bar = mesh(new THREE.PlaneGeometry(0.55, 3.4), mark, i * 0.85, 0.016, 28);
    bar.rotation.x = -Math.PI / 2; bar.castShadow = false; root.add(bar);
  }

  let lamps = [];
  if (look === 'real') {
    await addRealBuildings(root, loader);
    lamps = await addRealProps(root, loader);
    addVolumes(root, lamps);
  } else {
    addCurrentBuildings(root);
    addCurrentProps(root);
  }
  const driveCar = await addCarsAndPeople(root, look);
  if (look === 'real') addSteam(root);
  return { root, road, lamps, driveCar };
}

export const CAMERAS = cameras;
