// Generates tiny glTF fixtures that exercise the model pipeline (not art): a car authored in centimetres facing +X
// with named paint/wheels/lights, and a skinned human with Idle/Walk/Run/Death clips and tintable materials.
// node tools/make-test-models.mjs  ->  public/models/test/{car.glb,human.glb} + public/models/manifest.test.json
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import fs from 'node:fs';
globalThis.FileReader = class { // Node shim for the exporter
  readAsArrayBuffer(b) { b.arrayBuffer().then(r => { this.result = r; this.onloadend?.(); this.onload?.({ target: this }); }); }
  readAsDataURL(b) { b.arrayBuffer().then(r => { this.result = 'data:application/octet-stream;base64,' + Buffer.from(r).toString('base64'); this.onloadend?.(); this.onload?.({ target: this }); }); }
};
const S = (p) => new THREE.MeshStandardMaterial(p);
const exp = (obj, file, animations = []) => new Promise((res, rej) => new GLTFExporter().parse(obj, (buf) => { fs.writeFileSync(file, Buffer.from(buf)); res(); }, rej, { binary: true, animations }));

// --- car: 480 x 190 x 140 cm, nose along +X ---
const car = new THREE.Group(); car.name = 'TestCar';
const paint = S({ color: 0x888888, roughness: 0.3, metalness: 0.6 }); paint.name = 'Paint';
const glass = S({ color: 0x223040, roughness: 0.1, metalness: 0.2 }); glass.name = 'Glass';
const rubber = S({ color: 0x111111, roughness: 0.9 }); rubber.name = 'Rubber';
const head = S({ color: 0xffffee, emissive: 0xffffee }); head.name = 'Headlight';
const tail = S({ color: 0xaa0000 }); tail.name = 'Taillight';
const add = (geo, m, name, x, y, z) => { const o = new THREE.Mesh(geo, m); o.name = name; o.position.set(x, y, z); car.add(o); return o; };
add(new THREE.BoxGeometry(480, 60, 190), paint, 'Body', 0, 60, 0);
add(new THREE.BoxGeometry(240, 50, 170), glass, 'Cabin', -20, 115, 0);
for (const [n, x, z] of [['Wheel_FL', 150, 85], ['Wheel_FR', 150, -85], ['Wheel_RL', -150, 85], ['Wheel_RR', -150, -85]]) {
  const w = add(new THREE.CylinderGeometry(34, 34, 22, 16), rubber, n, x, 34, z); w.rotation.x = Math.PI / 2;
}
add(new THREE.BoxGeometry(4, 14, 30), head, 'Headlight_L', 241, 70, 60); add(new THREE.BoxGeometry(4, 14, 30), head, 'Headlight_R', 241, 70, -60);
add(new THREE.BoxGeometry(4, 12, 40), tail, 'Taillight_L', -241, 72, 60); add(new THREE.BoxGeometry(4, 12, 40), tail, 'Taillight_R', -241, 72, -60);
await exp(car, 'public/models/test/car.glb');

// --- human: 1.8 m skinned, arms hanging ---
const names = ['Hips', 'Spine', 'Head', 'RightArm', 'RightForeArm', 'RightHand', 'LeftArm', 'LeftForeArm', 'LeftHand', 'RightUpLeg', 'RightLeg', 'LeftUpLeg', 'LeftLeg'];
const pos = { Hips: [0, 0.95, 0], Spine: [0, 0.3, 0], Head: [0, 0.4, 0], RightArm: [-0.2, 0.35, 0], RightForeArm: [0, -0.28, 0], RightHand: [0, -0.26, 0],
  LeftArm: [0.2, 0.35, 0], LeftForeArm: [0, -0.28, 0], LeftHand: [0, -0.26, 0], RightUpLeg: [-0.1, -0.05, 0], RightLeg: [0, -0.43, 0], LeftUpLeg: [0.1, -0.05, 0], LeftLeg: [0, -0.43, 0] };
const parent = { Spine: 'Hips', Head: 'Spine', RightArm: 'Spine', RightForeArm: 'RightArm', RightHand: 'RightForeArm', LeftArm: 'Spine', LeftForeArm: 'LeftArm', LeftHand: 'LeftForeArm', RightUpLeg: 'Hips', RightLeg: 'RightUpLeg', LeftUpLeg: 'Hips', LeftLeg: 'LeftUpLeg' };
const bones = {}; for (const n of names) { const b = new THREE.Bone(); b.name = n; b.position.set(...pos[n]); bones[n] = b; }
for (const n of names) if (parent[n]) bones[parent[n]].add(bones[n]);
const bi = Object.fromEntries(names.map((n, i) => [n, i]));
const part = (w, h, d, x, y, z, bone) => { const g = new THREE.BoxGeometry(w, h, d).toNonIndexed(); g.translate(x, y, z); const n = g.attributes.position.count;
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Array(n).fill(0).flatMap(() => [bi[bone], 0, 0, 0]), 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(new Array(n).fill(0).flatMap(() => [1, 0, 0, 0]), 4)); return g; };
const skin = [part(0.2, 0.24, 0.22, 0, 1.6, 0, 'Head'), part(0.08, 0.5, 0.08, -0.2, 1.17, 0, 'RightForeArm'), part(0.08, 0.5, 0.08, 0.2, 1.17, 0, 'LeftForeArm')];
const shirt = [part(0.38, 0.55, 0.22, 0, 1.22, 0, 'Spine')];
const pants = [part(0.36, 0.15, 0.22, 0, 0.92, 0, 'Hips'), part(0.13, 0.85, 0.14, -0.1, 0.45, 0, 'RightUpLeg'), part(0.13, 0.85, 0.14, 0.1, 0.45, 0, 'LeftUpLeg')];
const geo = mergeGeometries([mergeGeometries(skin), mergeGeometries(shirt), mergeGeometries(pants)], true);
const mSkin = S({ color: 0xc68a62 }); mSkin.name = 'Skin'; const mShirt = S({ color: 0xffffff }); mShirt.name = 'Shirt'; const mPants = S({ color: 0xffffff }); mPants.name = 'Pants';
const sm = new THREE.SkinnedMesh(geo, [mSkin, mShirt, mPants]); sm.name = 'Body';
const root = new THREE.Group(); root.name = 'TestHuman'; root.add(bones.Hips); root.add(sm);
root.updateMatrixWorld(true); sm.bind(new THREE.Skeleton(names.map(n => bones[n])));
const qx = (a) => new THREE.Quaternion().setFromEuler(new THREE.Euler(a, 0, 0)).toArray();
const swing = (name, dur, amp) => new THREE.AnimationClip(name, dur, ['LeftUpLeg', 'RightUpLeg', 'LeftArm', 'RightArm'].map((b, i) =>
  new THREE.QuaternionKeyframeTrack(`${b}.quaternion`, [0, dur / 2, dur], [...qx(amp * (i % 2 ? 1 : -1)), ...qx(-amp * (i % 2 ? 1 : -1)), ...qx(amp * (i % 2 ? 1 : -1))])));
const clips = [
  new THREE.AnimationClip('Idle', 2, [new THREE.QuaternionKeyframeTrack('Spine.quaternion', [0, 1, 2], [...qx(0), ...qx(0.04), ...qx(0)])]),
  swing('Walk', 1.0, 0.45), swing('Run', 0.6, 0.9),
  new THREE.AnimationClip('Death', 0.8, [new THREE.QuaternionKeyframeTrack('Hips.quaternion', [0, 0.8], [...qx(0), ...qx(-1.4)])]),
];
await exp(root, 'public/models/test/human.glb', clips);

fs.writeFileSync('public/models/manifest.test.json', JSON.stringify({
  _doc: 'Pipeline fixtures (tools/make-test-models.mjs) loaded with ?models=test. Not game art.',
  vehicles: { sedan: { '*': { url: 'models/test/car.glb', yaw: -Math.PI / 2 } }, police: { '*': { url: 'models/test/car.glb', yaw: -Math.PI / 2 } }, taxi: { '*': { url: 'models/test/car.glb', yaw: -Math.PI / 2 } } },
  humans: { civ: [{ url: 'models/test/human.glb', height: 1.78, clips: { idle: 'Idle', walk: 'Walk', run: 'Run', dead: 'Death' }, walkSpeed: 1.4, runSpeed: 5, tint: { Shirt: 'top', Pants: 'bottom' } }],
    cop: [{ url: 'models/test/human.glb', height: 1.82, clips: { idle: 'Idle', walk: 'Walk', run: 'Run' }, tint: { Shirt: 'top', Pants: 'bottom' } }] },
}, null, 1));
console.log('wrote fixtures', fs.statSync('public/models/test/car.glb').size, fs.statSync('public/models/test/human.glb').size);
