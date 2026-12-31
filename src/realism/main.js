// Isolated opt-in realism street test. Does not boot the playable game, HUD or menus.
import * as THREE from 'three';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { Sky } from '../world/sky.js';
import { Post } from '../core/post.js';
import { Rain } from '../render/rain.js';
import { RealPost } from '../render/realism/post.js';
import { StreetReflection } from '../render/realism/reflect.js';
import { skyMaterial, rainSplashMaterial } from '../render/realism/materials.js';
import { buildStreet, CAMERAS } from './street.js';

const params = new URLSearchParams(location.search);
const look = params.get('look') === 'current' ? 'current' : 'real';
const camName = CAMERAS[params.get('cam')] ? params.get('cam') : 'onfoot';
const hideMeta = params.get('clean') === '1';

const renderer = new THREE.WebGLRenderer({ antialias: look === 'real', powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = look === 'real' ? THREE.AgXToneMapping : THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = look === 'real' ? 0.85 : 1.12;
document.getElementById('app').appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 0.15, 240);
const C = CAMERAS[camName];
camera.position.set(...C.pos);
camera.lookAt(...C.look);

const meta = document.getElementById('meta');
if (hideMeta) meta.style.display = 'none';

let post, rain, reflection, street, splash, skyDome, currentSky;
const clock = new THREE.Clock();

async function setupCurrent() {
  currentSky = new Sky(scene, renderer);
  currentSky.hour = 22.4;
  currentSky.update(0, 0, new THREE.Vector3(), 1985);
  scene.fog = new THREE.FogExp2(0x1a1210, 0.012);
  // The prototype lights streets with a city-lamp shader. This isolated block uses
  // matching sodium spots so the current-look comparison is readable at night.
  for (let z = -30; z <= 30; z += 20) {
    for (const x of [-7.2, 7.2]) {
      const spot = new THREE.SpotLight(0xffb060, 48, 30, 0.92, 0.48, 1.2);
      spot.position.set(x, 7.3, z + (x > 0 ? 8 : 0));
      spot.target.position.set(x * 0.2, 0, z + (x > 0 ? 8 : 0));
      scene.add(spot); scene.add(spot.target);
    }
  }
  post = new Post(renderer, scene, camera);
  post.setEra(1985);
  post.setAO(true);
  rain = new Rain(scene, 3500);
}

async function setupReal() {
  scene.fog = new THREE.FogExp2(0x0c1420, 0.016);
  skyDome = new THREE.Mesh(new THREE.SphereGeometry(180, 32, 16), skyMaterial());
  scene.add(skyDome);
  const hemi = new THREE.HemisphereLight(0x4e6a8c, 0x0a1016, 0.12);
  scene.add(hemi);
  const moon = new THREE.DirectionalLight(0x7f94b8, 0.08);
  moon.position.set(-20, 40, 10);
  moon.castShadow = true;
  moon.shadow.mapSize.set(2048, 2048);
  moon.shadow.camera.left = -40; moon.shadow.camera.right = 40;
  moon.shadow.camera.top = 40; moon.shadow.camera.bottom = -40;
  moon.shadow.bias = -0.0003; moon.shadow.radius = 3;
  scene.add(moon);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const hdr = await new RGBELoader().loadAsync('realism/hdri/cobblestone_street_night_1k.hdr');
  const env = pmrem.fromEquirectangular(hdr).texture;
  scene.environment = env;
  scene.environmentIntensity = 0.25;
  // Hidden cool fills keep the street readable without lifting the blacks.
  for (const [x, z] of [[-6, -8], [6, 6], [0, 18]]) {
    const fill = new THREE.PointLight(0x8aa0c4, 0.18, 14, 2);
    fill.position.set(x, 3.2, z);
    scene.add(fill);
  }
  hdr.dispose(); pmrem.dispose();

  reflection = new StreetReflection(renderer);
  post = new RealPost(renderer, scene, camera);
  rain = new Rain(scene, 4200);

  const splashGeo = new THREE.BufferGeometry();
  const n = 700, pos = new Float32Array(n * 3), seed = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    pos[i * 3] = (Math.random() - 0.5) * 16;
    pos[i * 3 + 1] = 0.03;
    pos[i * 3 + 2] = (Math.random() - 0.5) * 70;
    seed[i] = Math.random();
  }
  splashGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  splashGeo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  splash = new THREE.Points(splashGeo, rainSplashMaterial());
  scene.add(splash);
}

async function boot() {
  if (look === 'real') await setupReal();
  else await setupCurrent();
  street = await buildStreet(scene, look, reflection);
  street.mixers = street.driveCar?.userData.mixers || [];
  window.__realism = {
    look, cam: camName, ready: true,
    setCam(name) {
      const k = CAMERAS[name] || CAMERAS.onfoot;
      camera.position.set(...k.pos); camera.lookAt(...k.look);
    },
    info() { return { calls: renderer.info.render.calls, tris: renderer.info.render.triangles, look, cam: camName }; },
  };
  meta.textContent = `realism test · ${look} · ${camName} · 1/2/3 cameras · C toggle via ?look=`;
}

function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, clock.getDelta());
  if (!street) return;
  for (const m of street.mixers || []) m.update(dt);
  if (look === 'current') {
    currentSky.update(dt, 0, camera.position, 1985);
    rain.update(dt, camera, 0.85, 1, new THREE.Color(1, 0.52, 0.18), 0.35);
    post.motionBlur = camName === 'drive' ? 0.35 : 0;
    post.render(dt, 1);
  } else {
    rain.update(dt, camera, 0.9, 1, new THREE.Color(0.55, 0.64, 0.78), 0.4);
    if (splash) splash.material.uniforms.uTime.value += dt;
    street.root.traverse(o => { if (o.userData.steam) o.material.uniforms.uTime.value += dt * 0.35; });
    reflection.render(scene, camera, street.road);
    post.motionAmt = 0.0;
    post.render(dt);
  }
  if (!hideMeta) {
    meta.textContent = `realism test · ${look} · ${camName} · ${renderer.info.render.calls} draws · ${renderer.info.render.triangles} tris`;
  }
}

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  post?.setSize?.(innerWidth, innerHeight, renderer.getPixelRatio());
});
addEventListener('keydown', (e) => {
  if (e.key === '1') location.search = `?look=${look}&cam=onfoot`;
  if (e.key === '2') location.search = `?look=${look}&cam=curb`;
  if (e.key === '3') location.search = `?look=${look}&cam=drive`;
  if (e.key === 'l' || e.key === 'L') location.search = `?look=${look === 'real' ? 'current' : 'real'}&cam=${camName}`;
});

boot().then(frame).catch(err => {
  console.error(err);
  meta.textContent = String(err.stack || err);
});
