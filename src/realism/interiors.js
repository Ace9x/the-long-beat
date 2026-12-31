// Interior-mapped windows via three-fenestra (MIT). One instanced draw for the block.
import * as THREE from 'three';
import { InteriorMappingMaterial } from 'three-fenestra';

const WIN_W = 1.05;
const WIN_H = 1.75;

export function createWindowBatch(count) {
  const rooms = new THREE.TextureLoader().load('realism/fenestra/rooms.webp');
  rooms.colorSpace = THREE.SRGBColorSpace;
  rooms.wrapS = rooms.wrapT = THREE.ClampToEdgeWrapping;
  rooms.anisotropy = 8;
  const curtains = new THREE.TextureLoader().load('realism/fenestra/overlay.webp');
  curtains.colorSpace = THREE.SRGBColorSpace;
  curtains.wrapS = curtains.wrapT = THREE.ClampToEdgeWrapping;

  const material = new InteriorMappingMaterial({
    backAtlas: rooms,
    backAtlasCols: 4,
    backAtlasRows: 4,
    depth: 1.15,
    backScale: 0.66,
    planeSize: new THREE.Vector2(WIN_W, WIN_H),
    instanced: true,
    roughness: 0.12,
    metalness: 0.0,
    glassFresnelStrength: 0.55,
    glassFresnelColor: new THREE.Color(0.75, 0.82, 0.95),
    glassThickness: 0.03,
    frontTransmission: 0.18,
    emissiveVariation: {
      litRatio: 0.62,
      warm: new THREE.Color(1.85, 1.4, 0.95),
      cool: new THREE.Color(0.85, 1.15, 1.55),
      coolChance: 0.28,
      brightMin: 0.45,
      brightRange: 0.7,
      dim: new THREE.Color(0.05, 0.055, 0.07),
    },
  });
  material.setFrontAtlas(curtains, 4, 4);

  const geom = new THREE.PlaneGeometry(WIN_W, WIN_H);
  const mesh = new THREE.InstancedMesh(geom, material, count);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  const ids = new Float32Array(count * 3);
  const lods = new Float32Array(count).fill(1);
  const fades = new Float32Array(count).fill(1);
  geom.setAttribute('instanceWindowId', new THREE.InstancedBufferAttribute(ids, 3));
  geom.setAttribute('instanceLod', new THREE.InstancedBufferAttribute(lods, 1));
  geom.setAttribute('instanceFade', new THREE.InstancedBufferAttribute(fades, 1));
  mesh.userData.ids = ids;
  mesh.userData.lods = lods;
  mesh.userData.countUsed = 0;
  return mesh;
}

export function addWindowInstance(batch, matrix, seed) {
  const i = batch.userData.countUsed++;
  batch.setMatrixAt(i, matrix);
  batch.userData.ids[i * 3] = seed.x;
  batch.userData.ids[i * 3 + 1] = seed.y;
  batch.userData.ids[i * 3 + 2] = seed.z;
  batch.userData.lods[i] = 1;
}

export function finishWindowBatch(batch) {
  batch.count = batch.userData.countUsed;
  batch.instanceMatrix.needsUpdate = true;
  batch.geometry.getAttribute('instanceWindowId').needsUpdate = true;
  batch.geometry.getAttribute('instanceLod').needsUpdate = true;
}

export function updateWindowLod(batch, camera) {
  if (!batch) return;
  const lods = batch.geometry.getAttribute('instanceLod');
  const m = new THREE.Matrix4();
  const p = new THREE.Vector3();
  for (let i = 0; i < batch.count; i++) {
    batch.getMatrixAt(i, m);
    p.setFromMatrixPosition(m);
    const d = camera.position.distanceTo(p);
    lods.array[i] = THREE.MathUtils.clamp(1 - (d - 18) / 22, 0.15, 1);
  }
  lods.needsUpdate = true;
}

export const WINDOW_SIZE = { w: WIN_W, h: WIN_H };
