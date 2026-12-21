// Low-poly prop geometries assembled from primitives, vertex colored, ready for instancing.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export function colored(geo, color, tx = 0, ty = 0, tz = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  let g = geo.index ? geo.toNonIndexed() : geo.clone();
  g.deleteAttribute('uv');
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(tx, ty, tz),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(sx, sy, sz));
  g.applyMatrix4(m);
  const c = new THREE.Color(color);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}
export const merge = (list) => mergeGeometries(list, false);
const B = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const C = (rt, rb, h, s = 8) => new THREE.CylinderGeometry(rt, rb, h, s);

export function lampPole() { // arm points +x, base at origin; head at (2.5, 7.4): fluted base, tapered shaft, curved davit, cobra head
  const dk = '#34403a', parts = [
    colored(C(0.22, 0.26, 0.12, 10), '#2c3631', 0, 0.06, 0), colored(C(0.17, 0.22, 0.9, 10), dk, 0, 0.55, 0),
    colored(C(0.2, 0.17, 0.1, 10), '#2c3631', 0, 1.05, 0), colored(C(0.075, 0.12, 6.3, 8), dk, 0, 4.2, 0),
    colored(C(0.1, 0.1, 0.16, 8), '#2c3631', 0, 2.2, 0), colored(B(0.16, 0.28, 0.1), '#4a5a50', 0, 1.5, 0.12), // access door
  ];
  for (let k = 0; k < 6; k++) { const a = k / 6, x = Math.sin(a * Math.PI / 2) * 2.0, y = 7.0 + Math.cos(a * Math.PI / 2) * 0.55 - 0.1; parts.push(colored(C(0.055, 0.06, 0.48, 6), dk, x * 1.05 + 0.02, y + 0.1, 0, 0, 0, -Math.PI / 2 + (1 - a) * Math.PI / 2.2)); }
  parts.push(colored(C(0.06, 0.06, 0.5, 6), dk, 0.04, 7.25, 0, 0, 0, 0.5));
  parts.push(colored(B(1.0, 0.16, 0.42), '#56605a', 2.55, 7.62, 0), colored(B(0.8, 0.08, 0.34), '#3b4440', 2.6, 7.74, 0), colored(B(0.3, 0.12, 0.3), '#56605a', 2.0, 7.6, 0));
  return merge(parts);
}

export function trafficPole() { // mast arm along +x, 6m long; head positions returned by headOffsets
  return merge([
    colored(C(0.12, 0.15, 6.4, 7), '#2f3a2c', 0, 3.2, 0),
    colored(B(6.5, 0.14, 0.14), '#2f3a2c', 3.2, 6.1, 0),
  ]);
}
export function signalHead() { // housing, faces +z, bulbs at y=+0.35,0,-0.35 z=0.18
  return merge([
    colored(B(0.38, 1.05, 0.3), '#c9a51e', 0, 0, 0),
    colored(B(0.42, 0.05, 0.3), '#222', 0, 0.55, 0.05),
  ]);
}
export function hydrant() { // NYC-style: flange base, barrel, bonnet, operating nut, two hose nozzles + pumper cap, chains
  const r = '#b42a1e', d = '#8a1e16', s = '#c8c2b0';
  return merge([
    colored(C(0.21, 0.23, 0.07, 10), d, 0, 0.035, 0), colored(C(0.16, 0.17, 0.06, 10), r, 0, 0.1, 0),
    colored(C(0.13, 0.14, 0.5, 10), r, 0, 0.38, 0), colored(C(0.17, 0.17, 0.06, 10), d, 0, 0.64, 0),
    colored(new THREE.SphereGeometry(0.14, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), r, 0, 0.66, 0), colored(C(0.035, 0.05, 0.08, 5), s, 0, 0.82, 0),
    colored(C(0.055, 0.06, 0.12, 8), r, 0.15, 0.48, 0, 0, 0, Math.PI / 2), colored(C(0.065, 0.065, 0.04, 6), s, 0.22, 0.48, 0, 0, 0, Math.PI / 2),
    colored(C(0.055, 0.06, 0.12, 8), r, -0.15, 0.48, 0, 0, 0, Math.PI / 2), colored(C(0.065, 0.065, 0.04, 6), s, -0.22, 0.48, 0, 0, 0, Math.PI / 2),
    colored(C(0.08, 0.085, 0.1, 8), r, 0, 0.42, 0.16, Math.PI / 2, 0, 0), colored(C(0.09, 0.09, 0.05, 6), s, 0, 0.42, 0.22, Math.PI / 2, 0, 0),
    colored(B(0.012, 0.012, 0.2), '#555', 0.2, 0.4, 0.07, 0.6, 0, 0), colored(B(0.012, 0.012, 0.2), '#555', -0.2, 0.4, 0.07, 0.6, 0, 0),
  ]);
}

export function payphone() { // faces +z: pedestal with a three-sided shelter, lit TELEPHONE header, steel phone with handset + cord
  const st = '#9aa0a4', dk = '#2a2e32';
  return merge([
    colored(B(0.24, 0.06, 0.24), dk, 0, 0.03, 0), colored(B(0.12, 1.05, 0.1), st, 0, 0.55, -0.05),
    colored(B(0.82, 1.0, 0.03), '#8a9296', 0, 1.6, -0.2), colored(B(0.03, 0.9, 0.42), '#c8d0d4', -0.41, 1.65, 0.05), colored(B(0.03, 0.9, 0.42), '#c8d0d4', 0.41, 1.65, 0.05), colored(B(0.04, 2.2, 0.04), '#6a7074', -0.41, 1.1, 0.26), colored(B(0.04, 2.2, 0.04), '#6a7074', 0.41, 1.1, 0.26),
    colored(B(0.9, 0.22, 0.58), '#1f4f9a', 0, 2.24, 0.05), colored(B(0.86, 0.12, 0.02), '#e8eef2', 0, 2.24, 0.345),
    colored(B(0.42, 0.62, 0.14), '#7d8286', 0, 1.5, -0.12), colored(B(0.3, 0.2, 0.02), '#202426', 0, 1.62, -0.05),
    colored(B(0.08, 0.32, 0.09), '#111', -0.16, 1.48, -0.02), colored(B(0.18, 0.1, 0.06), '#5a5e62', 0.08, 1.3, -0.04), colored(B(0.02, 0.3, 0.02), '#9a9a9a', -0.12, 1.25, -0.03),
    colored(B(0.4, 0.04, 0.22), dk, 0, 1.12, -0.05),
  ]);
}

export function callBox() { // 1975 police call box on a corner post (direct line to the precinct); faces +z
  return merge([
    colored(C(0.07, 0.08, 1.5, 8), '#1f3f6a', 0, 0.75, 0),
    colored(B(0.42, 0.62, 0.3), '#1f5a8a', 0, 1.78, 0),
    colored(C(0.12, 0.16, 0.14, 8), '#1f3f6a', 0, 2.16, 0),
    colored(B(0.3, 0.12, 0.02), '#e8e4d0', 0, 1.95, 0.16), // POLICE plate
    colored(B(0.2, 0.22, 0.03), '#16293f', 0, 1.7, 0.16), // door
  ]);
}
export function trashCan() { // wire-mesh litter basket: hoops, uprights, dark liner, overflowing trash on top
  const w = '#4a5a48', parts = [colored(C(0.27, 0.23, 0.8, 10), '#1b1d1a', 0, 0.42, 0)];
  for (let k = 0; k < 5; k++) parts.push(colored(C(0.29 - k * 0.012, 0.29 - k * 0.012, 0.03, 12), w, 0, 0.88 - k * 0.2, 0));
  for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2; parts.push(colored(B(0.025, 0.85, 0.025), w, Math.cos(a) * 0.27, 0.44, Math.sin(a) * 0.27, 0, 0, Math.cos(a) * 0.05)); }
  parts.push(colored(new THREE.IcosahedronGeometry(0.2, 0), '#d8d2c4', 0.05, 0.9, 0, 1, 2, 0, 1, 0.5, 1), colored(B(0.18, 0.04, 0.12), '#c43d2a', -0.1, 0.94, 0.08, 0.3, 0.6, 0.2), colored(B(0.14, 0.2, 0.1), '#e8e0c0', 0.1, 0.95, -0.1, 0.4, 0.2, 0.2));
  return merge(parts);
}

export function newsBox() { // a row of three coin-op newspaper boxes on legs, each with a window, coin slot and masthead
  const parts = [], cols = ['#c62a20', '#1f4f9a', '#e2c22a'];
  cols.forEach((c, i) => {
    const x = (i - 1) * 0.5;
    parts.push(colored(B(0.44, 0.62, 0.4), c, x, 0.68, 0), colored(B(0.46, 0.06, 0.42), '#2a2a2a', x, 1.0, 0));
    parts.push(colored(B(0.34, 0.22, 0.02), '#e4e4dc', x, 0.76, 0.205), colored(B(0.3, 0.12, 0.02), '#202020', x, 0.6, 0.205), colored(B(0.34, 0.07, 0.02), '#f4f4f0', x, 0.92, 0.205));
    parts.push(colored(B(0.08, 0.06, 0.03), '#999', x + 0.13, 0.95, 0.21));
    for (const lx of [-0.18, 0.18]) for (const lz of [-0.15, 0.15]) parts.push(colored(B(0.035, 0.38, 0.035), '#333', x + lx, 0.19, lz));
  });
  return merge(parts);
}

export function mailBox() { // USPS-style collection box: domed top, pull-down chute, legs, white eagle panel + red stripe
  const b = '#22407a', d = '#182e58';
  return merge([
    colored(B(0.5, 0.82, 0.5), b, 0, 0.75, 0), colored(C(0.25, 0.25, 0.5, 14, 1, false, 0, Math.PI), b, 0, 1.16, 0, Math.PI / 2, Math.PI / 2, 0),
    colored(B(0.38, 0.12, 0.08), '#3a5aa0', 0, 1.05, 0.27), colored(B(0.32, 0.05, 0.03), '#0f1a33', 0, 1.0, 0.29),
    colored(B(0.3, 0.2, 0.02), '#eeeeee', 0, 0.75, 0.255), colored(B(0.3, 0.035, 0.02), '#c4161c', 0, 0.62, 0.256),
    colored(B(0.3, 0.2, 0.02), '#eeeeee', 0, 0.75, -0.255),
    colored(B(0.06, 0.34, 0.06), d, 0.2, 0.17, 0.2), colored(B(0.06, 0.34, 0.06), d, -0.2, 0.17, 0.2), colored(B(0.06, 0.34, 0.06), d, 0.2, 0.17, -0.2), colored(B(0.06, 0.34, 0.06), d, -0.2, 0.17, -0.2),
    colored(B(0.2, 0.05, 0.02), '#ccc', 0, 0.45, 0.255),
  ]);
}

export function bagPile() { // black and white trash bags (tied tops), a cardboard box and a crate at the curb
  const ico = new THREE.IcosahedronGeometry(0.21, 1), knot = C(0.015, 0.06, 0.12, 5);
  const parts = [], cols = ['#141414', '#1d1d1d', '#262626', '#d8d6cc', '#101010', '#3a3426'];
  for (let i = 0; i < 7; i++) {
    const x = (i % 3) * 0.4 - 0.4, y = 0.19 + (i > 4 ? 0.28 : 0), z = ((i / 3) | 0) * 0.34 - 0.3, sy = 0.9 + (i % 2) * 0.2;
    parts.push(colored(ico, cols[i % 6], x, y, z, i, i * 2, 0, 1 - (i % 2) * 0.12, sy, 0.95));
    parts.push(colored(knot, cols[i % 6], x, y + 0.21 * sy + 0.04, z));
  }
  parts.push(colored(B(0.45, 0.32, 0.38), '#9a7a4a', 0.75, 0.16, 0.15, 0, 0.4, 0), colored(B(0.42, 0.25, 0.3), '#6a4a2a', -0.85, 0.125, -0.1, 0, -0.3, 0));
  return merge(parts);
}

export function tree(scale = 1) {
  const ico = new THREE.IcosahedronGeometry(1.6, 1);
  return merge([
    colored(C(0.12, 0.2, 3.2, 6), '#4b3b2a', 0, 1.6, 0),
    colored(ico, '#3f5f2c', 0, 4.2, 0, 0, 0, 0, 1.2, 1, 1.2),
    colored(ico, '#4c6d33', 0.8, 5.0, 0.3, 1, 0, 0, 0.9, 0.8, 0.9),
    colored(ico, '#35522a', -0.7, 4.8, -0.4, 0, 1, 0, 0.9, 0.9, 0.9),
    colored(B(1.2, 0.04, 1.2), '#2b2622', 0, 0.02, 0),
  ]);
}
export function steamStack() { // Con Ed orange & white striped chimney
  const parts = [];
  for (let i = 0; i < 4; i++) parts.push(colored(C(0.32, 0.36, 0.45, 10), i % 2 ? '#f2f0ea' : '#e2581d', 0, 0.23 + i * 0.45, 0));
  parts.push(colored(C(0.25, 0.3, 0.12, 10), '#333', 0, 1.86, 0));
  return merge(parts);
}
export function manhole() { return colored(C(0.45, 0.45, 0.03, 12), '#2a2622', 0, 0.015, 0); }
export function bench() {
  return merge([colored(B(1.8, 0.07, 0.5), '#5a3f26', 0, 0.45, 0), colored(B(1.8, 0.45, 0.06), '#5a3f26', 0, 0.75, -0.24, -0.15), colored(B(0.06, 0.45, 0.5), '#222', -0.8, 0.22, 0), colored(B(0.06, 0.45, 0.5), '#222', 0.8, 0.22, 0)]);
}
export function waterTower() {
  const parts = [colored(C(1.6, 1.6, 2.8, 12), '#6b5236', 0, 3.6, 0), colored(C(0.1, 1.75, 1.0, 12), '#3a3530', 0, 5.5, 0)];
  for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + Math.PI / 4; parts.push(colored(B(0.14, 2.2, 0.14), '#2a2522', Math.cos(a) * 1.2, 1.1, Math.sin(a) * 1.2)); }
  parts.push(colored(B(2.8, 0.12, 2.8), '#2a2522', 0, 2.2, 0));
  for (let k = 0; k < 3; k++) parts.push(colored(C(1.63, 1.63, 0.06, 12), '#2a2522', 0, 2.6 + k * 0.9, 0));
  return merge(parts);
}
export function subwayEntrance() { // stairs opening along +z, globes on posts
  return merge([
    colored(B(0.06, 1.0, 4.2), '#1f4a2e', -0.95, 0.5, 0), colored(B(0.06, 1.0, 4.2), '#1f4a2e', 0.95, 0.5, 0),
    colored(B(1.96, 1.0, 0.06), '#1f4a2e', 0, 0.5, -2.1),
    colored(B(1.8, 0.02, 4.0), '#090909', 0, 0.01, 0),
    colored(C(0.05, 0.05, 2.2, 6), '#1f4a2e', -0.95, 1.1, 2.1), colored(C(0.05, 0.05, 2.2, 6), '#1f4a2e', 0.95, 1.1, 2.1),
  ]);
}
export function barrier() { return merge([colored(B(0.08, 1.0, 0.08), '#555', 0, 0.5, 0)]); }

export function parkingMeter() { // single-head 70s/80s meter on a post
  return merge([
    colored(C(0.04, 0.045, 1.05, 6), '#55595c', 0, 0.52, 0), colored(B(0.18, 0.28, 0.14), '#3a3f42', 0, 1.18, 0),
    colored(new THREE.SphereGeometry(0.1, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), '#3a3f42', 0, 1.32, 0, 0, 0, 0, 0.9, 0.8, 0.7),
    colored(B(0.12, 0.09, 0.02), '#d8dcc8', 0, 1.24, 0.072), colored(B(0.04, 0.05, 0.03), '#b0b0a0', 0.05, 1.1, 0.07),
  ]);
}
export function litter() { // scattered paper, cups, a flattened carton and a bottle (flat on the ground, ~2 m patch)
  const parts = [], R = (i) => Math.sin(i * 12.9898) * 43758.5453 % 1;
  const cols = ['#e8e4d8', '#d8d0b8', '#f0f0f0', '#c8b898', '#b02a20', '#2a6a30', '#e0c040'];
  for (let i = 0; i < 9; i++) { const a = Math.abs(R(i + 1)), b = Math.abs(R(i + 7)); parts.push(colored(B(0.12 + a * 0.18, 0.006, 0.09 + b * 0.14), cols[i % 7], (a - 0.5) * 2.0, 0.004 + i * 0.0004, (b - 0.5) * 1.6, 0, a * 6, 0)); }
  parts.push(colored(C(0.035, 0.03, 0.09, 6), '#eeeeee', 0.4, 0.035, -0.3, Math.PI / 2, 0, 0.4), colored(C(0.03, 0.03, 0.22, 6), '#2a5a2a', -0.5, 0.03, 0.4, Math.PI / 2, 0, 1.2));
  return merge(parts);
}
