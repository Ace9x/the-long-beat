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
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'; // one gltf may back several entries: each normalises its own copy

export class ModelLibrary {
  constructor() { this.vehicles = {}; this.humans = {}; this.errors = []; this.loaded = 0; }
  get empty() { return this.loaded === 0; }
  async load(manifestUrl, base, opts = {}) {
    let man = null;
    try {
      const r = await fetch(manifestUrl, { cache: 'no-cache' });
      if (r.ok && (r.headers.get('content-type') || '').includes('json')) man = await r.json();
    } catch (e) { /* no manifest: procedural only */ }
    if (!man) return this;
    const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
    const ktx2 = new KTX2Loader().setTranscoderPath(new URL('basis/', base).href);
    if (opts.renderer) ktx2.detectSupport(opts.renderer);
    loader.setKTX2Loader(ktx2);
    const jobs = [], cache = new Map();
    const get = (url) => { if (!cache.has(url)) cache.set(url, loader.loadAsync(new URL(url, base).href)); return cache.get(url); };
    for (const [type, eras] of Object.entries(man.vehicles || {})) for (const [era, e] of Object.entries(eras || {})) {
      if (!e?.url) continue;
      jobs.push(get(e.url).then(gl => { (this.vehicles[type] ||= {})[era] = { ...e, gltf: gl, template: normalizeVehicle(cloneSkinned(gl.scene), e) }; this.loaded++; })
        .catch(err => this.errors.push(`${e.url}: ${err.message || err}`)));
    }
    const humans = opts.hi && man.humansHi ? { ...man.humans, ...man.humansHi } : man.humans; // Medium/High: the detailed MakeHuman cast
    for (const [role, list] of Object.entries(humans || {})) for (const e of list || []) {
      if (!e?.url) continue;
      jobs.push(Promise.all([get(e.url), e.anims ? get(e.anims) : null]).then(([gl, an]) => { (this.humans[role] ||= []).push({ ...e, gltf: gl, template: normalizeHuman(cloneSkinned(gl.scene), e), animations: an ? an.animations : gl.animations }); this.loaded++; })
        .catch(err => this.errors.push(`${e.url}: ${err.message || err}`)));
    }
    await Promise.all(jobs);
    if (this.errors.length) console.warn('[models] fell back to procedural for:', this.errors);
    return this;
  }
  vehicle(type, era) { const t = this.vehicles[type]; return t ? (t[era] || t['*'] || null) : null; }
  human(role, seed = Math.random(), female) {
    let list = this.humans[role] || (role !== 'cop' && role !== 'player' ? this.humans.civ : null) || this.humans['*'];
    if (list && this.era) { const f = list.filter(e => (!e.era || e.era === this.era) && e.eraNot !== this.era); if (f.length) list = f; }
    if (list && female !== undefined) { const f = list.filter(e => !!e.female === !!female); if (f.length) list = f; }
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
// several skinned parts on one skeleton (body/legs/feet/head) -> one SkinnedMesh = one draw call
// Soft low-poly: smooth the normals of faceted (flat-shaded) models across co-located vertices, keeping UV/palette
// seams and creases sharper than ~65 degrees. Runs once per template at load.
export function smoothNormals(geo, creaseDeg = 65) {
  const pos = geo.attributes.position, idx = geo.index; if (!pos || !idx) return;
  const n = pos.count, cosT = Math.cos(creaseDeg * Math.PI / 180), q = 1e4;
  const key = new Int32Array(n), groups = new Map();
  for (let i = 0; i < n; i++) { const k = `${Math.round(pos.getX(i) * q)},${Math.round(pos.getY(i) * q)},${Math.round(pos.getZ(i) * q)}`; let g = groups.get(k); if (g === undefined) { g = groups.size; groups.set(k, g); } key[i] = g; }
  const I = idx.array, F = I.length / 3, fn = new Float32Array(F * 3), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const vf = Array.from({ length: groups.size }, () => []), own = Array.from({ length: n }, () => []);
  for (let f = 0; f < F; f++) {
    a.fromBufferAttribute(pos, I[f * 3]); b.fromBufferAttribute(pos, I[f * 3 + 1]); c.fromBufferAttribute(pos, I[f * 3 + 2]);
    c.sub(b); a.sub(b); c.cross(a); // area-weighted face normal
    fn[f * 3] = c.x; fn[f * 3 + 1] = c.y; fn[f * 3 + 2] = c.z;
    for (let k = 0; k < 3; k++) { vf[key[I[f * 3 + k]]].push(f); own[I[f * 3 + k]].push(f); }
  }
  const out = new Float32Array(n * 3), n0 = new THREE.Vector3(), t = new THREE.Vector3();
  for (let v = 0; v < n; v++) {
    n0.set(0, 0, 0); for (const f of own[v]) n0.x += fn[f * 3], n0.y += fn[f * 3 + 1], n0.z += fn[f * 3 + 2];
    if (n0.lengthSq() === 0) continue; n0.normalize(); t.set(0, 0, 0);
    for (const f of vf[key[v]]) { const x = fn[f * 3], y = fn[f * 3 + 1], z = fn[f * 3 + 2], l = Math.hypot(x, y, z) || 1; if ((x * n0.x + y * n0.y + z * n0.z) / l >= cosT) t.x += x, t.y += y, t.z += z; }
    t.normalize(); out[v * 3] = t.x; out[v * 3 + 1] = t.y; out[v * 3 + 2] = t.z;
  }
  geo.setAttribute('normal', new THREE.BufferAttribute(out, 3));
}
function mergeSkinnedParts(scene) {
  const parts = []; scene.traverse(o => { if (o.isSkinnedMesh) parts.push(o); });
  if (parts.length < 2) return;
  const main = parts[0], bones = main.skeleton.bones, byName = new Map(bones.map((b, i) => [b.name, i]));
  const geos = [];
  for (const p of parts) {
    if (p.material !== main.material && !(p.material?.map && p.material.map.image === main.material?.map?.image)) return; // different materials: leave as is
    const g = p.geometry.clone();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'skinIndex', 'skinWeight'].includes(k)) g.deleteAttribute(k);
    const remap = p.skeleton.bones.map(b => byName.get(b.name));
    if (remap.some(v => v === undefined)) return;
    const si = g.attributes.skinIndex, arr = new Uint16Array(si.count * 4);
    for (let i = 0; i < si.count * 4; i++) arr[i] = remap[si.array[i]];
    g.setAttribute('skinIndex', new THREE.BufferAttribute(arr, 4));
    for (const k of ['position', 'normal', 'uv', 'skinWeight']) { const a = g.attributes[k]; if (a && (a.normalized || !(a.array instanceof Float32Array))) { const f = new Float32Array(a.count * a.itemSize); for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) f[i * a.itemSize + c] = a.getComponent(i, c); g.setAttribute(k, new THREE.BufferAttribute(f, a.itemSize)); } }
    // bake each part's mesh transform relative to the main part (glTF parts usually share it)
    if (!p.matrix.equals(main.matrix)) g.applyMatrix4(new THREE.Matrix4().copy(main.matrix).invert().multiply(p.matrix));
    geos.push(g);
  }
  const merged = mergeGeometries(geos, false); if (!merged) return;
  merged.computeBoundingSphere();
  const m = new THREE.SkinnedMesh(merged, main.material); m.name = 'Body';
  m.position.copy(main.position); m.quaternion.copy(main.quaternion); m.scale.copy(main.scale);
  main.parent.add(m); m.bind(main.skeleton, main.bindMatrix);
  for (const p of parts) p.removeFromParent();
}
function normalizeHuman(scene, e) {
  if (e.merge !== false) mergeSkinnedParts(scene);
  if (e.smooth !== false) scene.traverse(o => { if (o.isMesh && !o.geometry.userData.smoothed) { smoothNormals(o.geometry, e.smooth || 65); o.geometry.userData.smoothed = true; } });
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
