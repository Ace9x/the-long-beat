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
  markMaterial, sssPatch, upgradeCarPaint,
} from '../render/realism/materials.js';
import { applyPlanar } from '../render/realism/reflect.js';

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
      if (/interior|sign|lamplens/i.test(m.name || '')) {
        m.emissive = m.emissive || new THREE.Color(0xffc078);
        if (/sign/i.test(m.name)) m.emissive.set(0xff4422);
        if (/lamplens/i.test(m.name)) m.emissive.set(0xffc070);
        m.emissiveIntensity = /lamplens/i.test(m.name) ? 1.6 : 1.35;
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

async function addRealBuildings(root, loader) {
  const a = await loadGltf(loader, 'realism/models/tenement_a.glb');
  const b = await loadGltf(loader, 'realism/models/tenement_b.glb');
  const c = await loadGltf(loader, 'realism/models/tenement_c.glb');
  const fe = await loadGltf(loader, 'realism/models/fire_escape.glb');
  const ac = await loadGltf(loader, 'realism/models/wall_ac.glb');
  const variants = [a, b, c, a, b];
  let z = -LEN / 2;
  let i = 0;
  while (z < LEN / 2 - 2) {
    const src = variants[i % variants.length];
    const box = new THREE.Box3().setFromObject(src);
    const size = box.getSize(new THREE.Vector3());
    // facade faces +Z in glTF; rotate onto the street
    const w = size.x;
    for (const side of [-1, 1]) {
      const x = side * (ROAD_W / 2 + WALK + size.z / 2);
      const ry = side < 0 ? -Math.PI / 2 : Math.PI / 2;
      const bld = cloneAt(src, x, 0, z + w / 2, ry);
      root.add(bld);
      if (i % 2 === 0) {
        const esc = cloneAt(fe, side * (ROAD_W / 2 + WALK + 0.15), 4.3, z + w / 2, ry);
        root.add(esc);
      }
      if (i % 2 === 1) root.add(cloneAt(ac, side * (ROAD_W / 2 + WALK - 0.05), 6.4, z + w * 0.35, ry));
    }
    z += w + 0.15; i++;
  }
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
    const spot = new THREE.SpotLight(0xffb060, 3.6, 18, 0.6, 0.58, 1.65);
    spot.position.copy(head);
    spot.target.position.set(head.x * 0.15, 0, head.z);
    spot.castShadow = lamps.indexOf(lamp) < 4;
    if (spot.castShadow) { spot.shadow.mapSize.set(1024, 1024); spot.shadow.bias = -0.0004; spot.shadow.radius = 3; }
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

  const car1 = prepCar(sedan, '#6a1a1a'); car1.position.set(-4.6, 0, -8); car1.rotation.y = Math.PI; root.add(car1);
  const car2 = prepCar(taxi); car2.position.set(4.7, 0, 20); root.add(car2);
  const car3 = prepCar(wagon, '#2a2a2a'); car3.position.set(-4.6, 0, 16); car3.rotation.y = Math.PI; root.add(car3);
  const drive = prepCar(sedan, '#1a2a4a'); drive.position.set(2.2, 0, 6); root.add(drive);

  const p1 = prepHuman(dannyG); p1.position.set(-ROAD_W / 2 - 1.6, CURB, 1.5); p1.rotation.y = 0.4; root.add(p1);
  const p2 = prepHuman(civG, 1.76); p2.position.set(-ROAD_W / 2 - 2.3, CURB, 3.2); p2.rotation.y = 3.4; root.add(p2);
  const p3 = prepHuman(copG); p3.position.set(ROAD_W / 2 + 1.8, CURB, -4); p3.rotation.y = -2.2; root.add(p3);
  drive.userData.mixers = mixers;
  return drive;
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
    const walkMat = wetWalkMaterial(pave);
    walkL = mesh(new THREE.BoxGeometry(WALK, CURB, LEN), walkMat, -(ROAD_W / 2 + WALK / 2), CURB / 2, 0);
    walkR = mesh(new THREE.BoxGeometry(WALK, CURB, LEN), walkMat, ROAD_W / 2 + WALK / 2, CURB / 2, 0);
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
  return { root, road, lamps, driveCar };
}

export const CAMERAS = {
  onfoot: { pos: [-6.4, 1.72, 8.5], look: [1.5, 1.4, -10] },
  curb: { pos: [-7.6, 1.55, -3.2], look: [-2.2, 1.1, -8] },
  drive: { pos: [2.15, 2.05, 13.8], look: [1.6, 1.05, -6] },
};
