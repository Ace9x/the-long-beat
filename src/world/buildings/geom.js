// Tiny mesh builder for kit pieces. Local space: +Z is outward from the facade, +Y up, origin at piece centre.
import * as THREE from 'three';

export class MB {
  constructor() { this.p = []; this.n = []; this.uv = []; this.c = []; this.i = []; this.v = 0; }
  quad(a, b, c, d, n, col, uvs = [0, 0, 1, 0, 1, 1, 0, 1]) {
    const v = this.v;
    for (const q of [a, b, c, d]) { this.p.push(q[0], q[1], q[2]); this.n.push(n[0], n[1], n[2]); this.c.push(col[0], col[1], col[2]); }
    this.uv.push(...uvs); this.i.push(v, v + 1, v + 2, v, v + 2, v + 3); this.v += 4;
  }
  box(x0, x1, y0, y1, z0, z1, col) {
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], col);
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], col);
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], col);
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], col);
    this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], col);
    this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], col);
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.v > 65535 ? new THREE.Uint32BufferAttribute(this.i, 1) : new THREE.Uint16BufferAttribute(this.i, 1));
    g.computeBoundingSphere();
    return g;
  }
}

const STONE = [0.62, 0.56, 0.48], STONE_DK = [0.42, 0.36, 0.3], IRON = [0.16, 0.15, 0.14], FRAME = [0.82, 0.78, 0.70], FRAME_DK = [0.22, 0.18, 0.14], REVEAL = [0.07, 0.06, 0.055];

export function windowFrameGeo() {
  const m = new MB();
  // Local units: opening is tall once the instance is scaled by (width, height). +Z is out from the wall.
  const o = 0.50, i = 0.43, z0 = 0.00, z1 = 0.055;
  m.box(-0.49, 0.49, -0.49, 0.49, -0.012, 0.002, REVEAL); // dark reveal so the sash sits in a hole, not on the brick
  m.box(-o, -i, -o, o, z0, z1, FRAME); m.box(i, o, -o, o, z0, z1, FRAME);
  m.box(-i, i, i, o, z0, z1, FRAME); m.box(-i, i, -o, -i, z0, z1, FRAME);
  m.box(-0.58, 0.58, -0.58, -0.48, 0.00, 0.16, STONE); // projecting sill
  m.box(-0.56, 0.56, 0.48, 0.58, 0.00, 0.10, STONE_DK); // lintel
  m.box(-0.52, 0.52, 0.56, 0.64, 0.00, 0.08, STONE); // lintel hood
  m.box(-0.06, 0.06, 0.56, 0.66, 0.04, 0.12, STONE); // keystone
  m.box(-i, i, -0.018, 0.018, 0.02, 0.05, FRAME_DK); // meeting rail
  m.box(-0.014, 0.014, -i, i, 0.02, 0.048, FRAME_DK); // mullion
  return m.build();
}
export function windowGlassGeo() {
  const g = new THREE.PlaneGeometry(0.86, 0.86);
  g.translate(0, 0, 0.012);
  g.setAttribute('aWin', new THREE.InstancedBufferAttribute(new Float32Array([0, 1, 0, 0]), 4));
  return g;
}
export function windowBlindsGeo() {
  const m = new MB();
  for (let k = 0; k < 9; k++) {
    const y = 0.38 - k * 0.085;
    m.box(-0.40, 0.40, y - 0.018, y + 0.018, 0.018, 0.032, [0.82, 0.78, 0.68]);
  }
  return m.build();
}
export function acUnitGeo() {
  const m = new MB();
  m.box(-0.28, 0.28, -0.16, 0.16, 0.02, 0.28, [0.72, 0.70, 0.64]);
  m.box(-0.24, 0.24, -0.12, 0.12, 0.28, 0.30, [0.38, 0.38, 0.36]);
  for (let k = 0; k < 5; k++) m.box(-0.22, 0.22, -0.10 + k * 0.045, -0.085 + k * 0.045, 0.295, 0.305, [0.22, 0.22, 0.21]);
  return m.build();
}
export function corniceGeo() {
  const m = new MB();
  m.box(-0.5, 0.5, -0.34, 0.00, -0.04, 0.34, STONE_DK);
  m.box(-0.5, 0.5, 0.00, 0.20, -0.02, 0.52, STONE);
  m.box(-0.5, 0.5, 0.20, 0.40, 0.00, 0.66, STONE);
  for (let x = -0.42; x <= 0.42; x += 0.12) m.box(x - 0.035, x + 0.035, -0.30, 0.04, 0.28, 0.50, STONE_DK);
  return m.build();
}
export function stringCourseGeo() {
  const m = new MB();
  m.box(-0.5, 0.5, -0.06, 0.06, -0.02, 0.10, STONE);
  return m.build();
}
export function dropLadderGeo() {
  const m = new MB();
  m.box(-0.16, -0.13, -0.5, 0.5, -0.02, 0.02, IRON);
  m.box(0.13, 0.16, -0.5, 0.5, -0.02, 0.02, IRON);
  for (let y = -0.42; y <= 0.42; y += 0.14) m.box(-0.16, 0.16, y - 0.012, y + 0.012, -0.015, 0.015, IRON);
  return m.build();
}
export function fireDeckGeo() {
  const m = new MB();
  m.box(-0.5, 0.5, -0.035, 0.035, 0.02, 1.18, IRON);
  for (let z = 0.08; z < 1.14; z += 0.11) m.box(-0.5, 0.5, 0.035, 0.05, z, z + 0.03, [0.20, 0.19, 0.18]);
  m.box(-0.5, -0.455, 0.03, 1.02, 1.12, 1.20, IRON);
  m.box(0.455, 0.5, 0.03, 1.02, 1.12, 1.20, IRON);
  m.box(-0.5, 0.5, 0.96, 1.03, 1.12, 1.20, IRON);
  m.box(-0.5, 0.5, 0.48, 0.54, 1.12, 1.20, IRON);
  for (let x = -0.42; x <= 0.42; x += 0.14) m.box(x - 0.016, x + 0.016, 0.03, 0.98, 1.13, 1.19, IRON);
  m.box(-0.53, -0.46, 0.03, 1.02, 0.02, 0.10, IRON);
  m.box(0.46, 0.53, 0.03, 1.02, 0.02, 0.10, IRON);
  return m.build();
}
export function fireStairGeo() {
  const m = new MB();
  const steps = 10;
  for (let k = 0; k < steps; k++) {
    const t = k / steps, z = 0.12 + t * 0.92, y = t * 1.0;
    m.box(-0.26, 0.26, y, y + 0.03, z, z + 0.11, IRON);
  }
  m.box(-0.28, -0.24, 0.0, 1.08, 0.10, 1.08, IRON);
  m.box(0.24, 0.28, 0.0, 1.08, 0.10, 1.08, IRON);
  m.box(-0.28, 0.28, 1.02, 1.08, 0.10, 1.08, IRON);
  return m.build();
}
export function stoopStepGeo() {
  const m = new MB();
  m.box(-0.5, 0.5, -0.5, 0.5, -0.5, 0.5, [0.40, 0.28, 0.22]);
  return m.build();
}
export function railPostGeo() {
  const m = new MB();
  m.box(-0.5, 0.5, -0.5, 0.5, -0.5, 0.5, IRON);
  return m.build();
}
export function doorGeo() {
  const m = new MB();
  m.box(-0.5, 0.5, -0.5, 0.5, -0.04, 0.04, [0.18, 0.09, 0.06]);
  m.box(-0.42, 0.42, -0.08, 0.08, 0.04, 0.06, [0.12, 0.06, 0.04]);
  m.box(-0.08, 0.08, -0.42, 0.18, 0.045, 0.055, [0.55, 0.42, 0.18]);
  return m.build();
}
export function pierGeo() {
  const m = new MB();
  m.box(-0.5, 0.5, -0.5, 0.5, -0.04, 0.08, [0.48, 0.40, 0.34]);
  return m.build();
}
