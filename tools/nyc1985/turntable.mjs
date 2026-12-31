// Close-up turntable stills for the 1985 street assets.
//   node tools/nyc1985/turntable.mjs
import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const OUT = path.join(ROOT, 'screenshots', 'assets');
const BASE = process.env.ASSET_BASE || 'http://127.0.0.1:5185';
const MODELS = (process.env.ASSET_ONLY ? [process.env.ASSET_ONLY] : [
  'cab_1985', 'police_1985', 'rts_bus', 'coin_meter',
  'payphone', 'news_box', 'wire_basket', 'hydrant',
]);
const ANGLES = [0, 60, 120, 180, 240, 300];

fs.mkdirSync(OUT, { recursive: true });

const html = `<!doctype html>
<html><body style="margin:0;background:#14161c">
<canvas id="c" width="640" height="480"></canvas>
<script type="module">
import * as THREE from '/node_modules/three/build/three.module.js';
import { GLTFLoader } from '/node_modules/three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from '/node_modules/three/examples/jsm/libs/meshopt_decoder.module.js';
const params = new URLSearchParams(location.search);
const name = params.get('m');
const yaw = Number(params.get('yaw') || 0) * Math.PI / 180;
const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('c'), antialias: true, preserveDrawingBuffer: true });
renderer.setSize(640, 480, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x14161c);
scene.add(new THREE.HemisphereLight(0xe7eeff, 0x3c342c, 1.15));
const key = new THREE.DirectionalLight(0xfff4e4, 2.4);
key.position.set(4, 7, 3);
scene.add(key);
const fill = new THREE.DirectionalLight(0x9eb6ff, 0.55);
fill.position.set(-4, 2, -2);
scene.add(fill);
const camera = new THREE.PerspectiveCamera(38, 640 / 480, 0.02, 100);
const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);
const gltf = await loader.loadAsync('/models/nyc1985/' + name + '.glb');
scene.add(gltf.scene);
const box = new THREE.Box3().setFromObject(gltf.scene);
const size = box.getSize(new THREE.Vector3());
const center = box.getCenter(new THREE.Vector3());
const radius = Math.max(size.x, size.y, size.z) * 2.15;
camera.position.set(
  center.x + Math.sin(yaw) * radius,
  center.y + radius * 0.28,
  center.z + Math.cos(yaw) * radius,
);
camera.lookAt(center);
renderer.render(scene, camera);
window.__ready = true;
window.__size = size.toArray().map(v => +v.toFixed(3));
</script></body></html>`;

const pagePath = path.join(ROOT, 'asset_turntable.html');
fs.writeFileSync(pagePath, html);

const browser = await chromium.launch({
  executablePath: '/usr/bin/google-chrome',
  args: ['--use-angle=swiftshader'],
});

for (const name of MODELS) {
  const frames = [];
  let size = null;
  for (const yaw of ANGLES) {
    const page = await browser.newPage({ viewport: { width: 640, height: 480 } });
    await page.goto(`${BASE}/asset_turntable.html?m=${name}&yaw=${yaw}`, { waitUntil: 'networkidle', timeout: 60000 });
    await page.waitForFunction(() => window.__ready, null, { timeout: 60000 });
    size = await page.evaluate(() => window.__size);
    const buf = await page.screenshot({ type: 'png' });
    frames.push(buf);
    await page.close();
  }
  const sheet = await sharp({
    create: { width: 640 * 3, height: 480 * 2, channels: 3, background: '#14161c' },
  }).composite(frames.map((input, i) => ({
    input,
    left: (i % 3) * 640,
    top: Math.floor(i / 3) * 480,
  }))).png().toBuffer();
  const dest = path.join(OUT, `${name}_turntable.png`);
  fs.writeFileSync(dest, sheet);
  console.log(name, 'size', size, 'wrote', dest);
}

await browser.close();
fs.unlinkSync(pagePath);
