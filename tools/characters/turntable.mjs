// Close-up turntable of a cast GLB. node tools/characters/turntable.mjs <glb-url-path> <out.png>
import { chromium } from 'playwright';
import fs from 'fs';
const [glb = 'models/cast/det_rocket_m.glb', out = '/tmp/cast_turntable.png', base = 'http://127.0.0.1:5199/'] = process.argv.slice(2);
const html = `<!doctype html><html><body style="margin:0;background:#1a1c20">
<canvas id="c" width="1280" height="720"></canvas>
<script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script>
<script type="module">
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setSize(1280, 720, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1a1c20);
scene.add(new THREE.HemisphereLight(0xc5d0e0, 0x2a241c, 0.7));
const key = new THREE.DirectionalLight(0xfff1dc, 2.2); key.position.set(2.2, 3.2, 2.4); scene.add(key);
const rim = new THREE.DirectionalLight(0x9eb6ff, 1.4); rim.position.set(-2.4, 2.2, -2.0); scene.add(rim);
const camera = new THREE.PerspectiveCamera(32, 1280/720, 0.05, 20);
const ktx2 = new KTX2Loader().setTranscoderPath('/basis/').detectSupport(renderer);
const loader = new GLTFLoader().setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder);
const gltf = await loader.loadAsync('/${glb}');
const root = gltf.scene;
scene.add(root);
root.updateMatrixWorld(true);
root.updateMatrixWorld(true);
const box = new THREE.Box3().setFromObject(root);
const h = Math.max(0.5, box.max.y - box.min.y);
root.position.y -= box.min.y;
root.position.x -= (box.min.x + box.max.x) * 0.5;
root.position.z -= (box.min.z + box.max.z) * 0.5;
const mixer = new THREE.AnimationMixer(root);
const idle = gltf.animations.find(a => a.name === 'Idle');
if (idle) mixer.clipAction(idle).play();
mixer.update(0.4);
root.updateMatrixWorld(true);
// 2.35 m cropped a 1.8 m figure at this field of view. Fit the whole body, beanie to shoes.
const dist = (h * 0.54) / Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));
const shots = [];
for (let i = 0; i < 6; i++) {
  const a = i / 6 * Math.PI * 2;
  camera.position.set(Math.sin(a) * dist, h * 0.50, Math.cos(a) * dist);
  camera.lookAt(0, h * 0.50, 0);
  renderer.render(scene, camera);
  shots.push(canvas.toDataURL('image/png'));
}
window.__shots = shots;
window.__ready = true;
</script></body></html>`;
fs.writeFileSync('/tmp/cast_turntable.html', html);
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errs = [];
page.on('pageerror', e => errs.push(e.message));
page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
await page.goto(base + 'tools/characters/turntable-page.html').catch(() => {});
// serve the page from the vite origin via a data route: write into public temporarily
fs.mkdirSync('/agent/repos/the-long-beat/public/_cast', { recursive: true });
fs.writeFileSync('/agent/repos/the-long-beat/public/_cast/turntable.html', html);
await page.goto(base + '_cast/turntable.html');
await page.waitForFunction(() => window.__ready || window.__err, null, { timeout: 60000 });
const shots = await page.evaluate(() => window.__shots);
if (!shots) throw new Error('turntable failed: ' + errs.join(' | '));
// stitch 6 views into one sheet with the browser canvas
const sheet = await page.evaluate(async (shots) => {
  const imgs = await Promise.all(shots.map(src => new Promise(res => { const i = new Image(); i.onload = () => res(i); i.src = src; })));
  const c = document.createElement('canvas'); c.width = 1280 * 3; c.height = 720 * 2;
  const g = c.getContext('2d');
  imgs.forEach((im, i) => g.drawImage(im, (i % 3) * 1280, Math.floor(i / 3) * 720));
  return c.toDataURL('image/png');
}, shots);
fs.writeFileSync(out, Buffer.from(sheet.split(',')[1], 'base64'));
console.log('wrote', out, 'errors', errs.slice(0, 4));
await browser.close();
