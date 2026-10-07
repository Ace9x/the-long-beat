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

export function lampPole() { // arm points +x, base at origin; head at (2.5, 7.4)
  return merge([
    colored(C(0.09, 0.13, 7.6, 7), '#3d4a44', 0, 3.8, 0),
    colored(C(0.18, 0.2, 0.6, 7), '#3d4a44', 0, 0.3, 0),
    colored(B(2.6, 0.1, 0.1), '#3d4a44', 1.25, 7.5, 0, 0, 0, 0.12),
    colored(B(0.9, 0.22, 0.42), '#4a524c', 2.6, 7.62, 0),
  ]);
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
export function hydrant() {
  return merge([
    colored(C(0.14, 0.16, 0.55, 8), '#b8261e', 0, 0.28, 0),
    colored(C(0.17, 0.12, 0.12, 8), '#b8261e', 0, 0.6, 0),
    colored(C(0.05, 0.05, 0.38, 6), '#9a1e18', 0, 0.38, 0, 0, 0, Math.PI / 2),
    colored(C(0.2, 0.2, 0.06, 8), '#7a1814', 0, 0.03, 0),
  ]);
}
export function payphone() { // faces +z
  return merge([
    colored(C(0.05, 0.05, 1.2, 6), '#888', 0, 0.6, 0),
    colored(B(0.6, 0.9, 0.35), '#b5babd', 0, 1.55, 0),
    colored(B(0.66, 0.22, 0.4), '#1f4f9a', 0, 2.1, 0),
    colored(B(0.4, 0.5, 0.06), '#222', 0, 1.55, 0.18),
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
export function trashCan() {
  return merge([colored(C(0.3, 0.25, 0.85, 9), '#3b5a3a', 0, 0.43, 0), colored(C(0.31, 0.31, 0.05, 9), '#2b3d2a', 0, 0.86, 0)]);
}
export function newsBox() {
  return merge([colored(B(0.5, 0.95, 0.42), '#c62a20', 0, 0.48, 0), colored(B(0.4, 0.3, 0.02), '#ddd', 0, 0.7, 0.22)]);
}
export function mailBox() {
  return merge([colored(B(0.55, 0.8, 0.5), '#24427a', 0, 0.65, 0), colored(C(0.27, 0.27, 0.5, 10, 1), '#24427a', 0, 1.05, 0, Math.PI / 2, 0, 0), colored(B(0.08, 0.25, 0.4), '#1a2e55', 0.22, 0.12, 0), colored(B(0.08, 0.25, 0.4), '#1a2e55', -0.22, 0.12, 0)]);
}
export function bagPile() {
  const ico = new THREE.IcosahedronGeometry(0.4, 0);
  const parts = [];
  const cols = ['#151515', '#1d1d1d', '#2a2a2a', '#3a3426', '#0e0e0e'];
  for (let i = 0; i < 6; i++) parts.push(colored(ico, cols[i % 5], (i % 3) * 0.55 - 0.5, 0.3 + (i > 3 ? 0.4 : 0), ((i / 3) | 0) * 0.5 - 0.25, i, i * 2, 0, 1, 0.8, 1));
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
