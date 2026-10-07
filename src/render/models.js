// Model library: optional glTF/GLB models for vehicles and humans, described by a manifest
// (public/models/manifest.json; ?models=<name> loads models/manifest.<name>.json). Anything missing or
// failing to load falls back to the procedural meshes, so models can be dropped in one at a time.
//
// Manifest format (all fields optional except url):
// {
//   "vehicles": {
//     "<type: sedan|coupe|taxi|police|wagon|compact|van>": {
//        "<era 1975|1985|1995 or *>": { "url": "models/cars/sedan75.glb",
//            "yaw": 0,            // radians to turn the model so it faces +z (forward)
//            "fit": "length",     // scale uniformly to the gameplay length (default) | "none"
//            "paint": ["Paint"],  // material or mesh names repainted per car (default /paint|body/i)
//            "wheels": ["Wheel_FL","Wheel_FR","Wheel_RL","Wheel_RR"], // front first (default /wheel|tire|tyre/i)
//            "headlights": ["Headlight"], "taillights": ["Taillight"], // default /head.?(light|lamp)/i, /tail|brake/i
//            "lightbar": false, "taxiSign": false } } },  // false = model has its own, true/omitted = add procedural
//   "humans": { "<role: civ|cop|perp|player|*>": [ { "url": "models/people/civ_a.glb",
//            "height": 1.78, "yaw": 0,
//            "clips": { "idle": "Idle", "walk": "Walk", "run": "Run", "aim": "Pistol_Aim", "dead": "Death", ... },
//            "walkSpeed": 1.4, "runSpeed": 5.5,  // m/s the walk/run clips were authored at (timeScale)
//            "bones": { "uArmR": "RightArm", "uArmL": "LeftArm", "hand": "RightHand", "head": "Head" },
//            "tint": { "Shirt": "top", "Pants": "bottom" } } ] }   // material name -> look colour field
// }
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js'; // one gltf may back several entries: each normalises its own copy

export class ModelLibrary {
  constructor() { this.vehicles = {}; this.humans = {}; this.errors = []; this.loaded = 0; }
  get empty() { return this.loaded === 0; }
  async load(manifestUrl, base) {
    let man = null;
    try {
      const r = await fetch(manifestUrl, { cache: 'no-cache' });
      if (r.ok && (r.headers.get('content-type') || '').includes('json')) man = await r.json();
    } catch (e) { /* no manifest: procedural only */ }
    if (!man) return this;
    const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
    const jobs = [], cache = new Map();
    const get = (url) => { if (!cache.has(url)) cache.set(url, loader.loadAsync(new URL(url, base).href)); return cache.get(url); };
    for (const [type, eras] of Object.entries(man.vehicles || {})) for (const [era, e] of Object.entries(eras || {})) {
      if (!e?.url) continue;
      jobs.push(get(e.url).then(gl => { (this.vehicles[type] ||= {})[era] = { ...e, gltf: gl, template: normalizeVehicle(cloneSkinned(gl.scene), e) }; this.loaded++; })
        .catch(err => this.errors.push(`${e.url}: ${err.message || err}`)));
    }
    for (const [role, list] of Object.entries(man.humans || {})) for (const e of list || []) {
      if (!e?.url) continue;
      jobs.push(get(e.url).then(gl => { (this.humans[role] ||= []).push({ ...e, gltf: gl, template: normalizeHuman(cloneSkinned(gl.scene), e), animations: gl.animations }); this.loaded++; })
        .catch(err => this.errors.push(`${e.url}: ${err.message || err}`)));
    }
    await Promise.all(jobs);
    if (this.errors.length) console.warn('[models] fell back to procedural for:', this.errors);
    return this;
  }
  vehicle(type, era) { const t = this.vehicles[type]; return t ? (t[era] || t['*'] || null) : null; }
  human(role, seed = Math.random()) {
    const list = this.humans[role] || (role !== 'cop' && role !== 'player' ? this.humans.civ : null) || this.humans['*'];
    return list?.length ? list[Math.floor(seed * list.length) % list.length] : null;
  }
}

// wrap the glTF scene so the model faces +z, sits on y=0 and is centred (vehicle length fit happens per car)
function normalizeVehicle(scene, e) {
  const pivot = new THREE.Group(); pivot.name = 'modelPivot';
  scene.rotation.y += e.yaw || 0; pivot.add(scene);
  pivot.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(pivot), c = box.getCenter(new THREE.Vector3());
  scene.position.x -= c.x; scene.position.z -= c.z; scene.position.y -= box.min.y;
  pivot.updateMatrixWorld(true);
  pivot.userData.size = box.getSize(new THREE.Vector3());
  return pivot;
}
function normalizeHuman(scene, e) {
  const pivot = new THREE.Group(); pivot.name = 'modelPivot';
  scene.rotation.y += e.yaw || 0; pivot.add(scene);
  pivot.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(pivot, true), h = box.max.y - box.min.y;
  const k = h > 1e-3 ? (e.height || 1.78) / h : 1;
  pivot.scale.setScalar(k); pivot.position.y = -box.min.y * k;
  pivot.updateMatrixWorld(true);
  return pivot;
}

let LIB = new ModelLibrary();
export function setModels(lib) { LIB = lib; }
export function models() { return LIB; }
