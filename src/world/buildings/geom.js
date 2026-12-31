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

const STONE = [0.42, 0.37, 0.31], STONE_DK = [0.20, 0.17, 0.14], IRON = [0.22, 0.20, 0.18], FRAME = [0.16, 0.14, 0.12], FRAME_DK = [0.07, 0.06, 0.05], REVEAL = [0.055, 0.045, 0.038], REVEAL_DK = [0.010, 0.008, 0.007];

export function windowFrameGeo() {
  const m = new MB();
  // Local units: opening is tall once the instance is scaled by (width, height). +Z is out from the wall.
  // The facade wall is solid, so the sash sits in a masonry tunnel in front of the brick.
  // Glass is at the back of that tunnel; the frame, sill and lintel sit at the mouth and throw a contact shadow.
  const o = 0.50, i = 0.40, zBack = 0.00, zMouth = 0.34, zFace = 0.385;
  m.box(-0.49, 0.49, -0.49, 0.49, zBack, zBack + 0.012, REVEAL_DK); // back of the reveal
  m.box(-0.64, -o, -0.64, 0.64, -0.01, 0.03, REVEAL_DK); m.box(o, 0.64, -0.64, 0.64, -0.01, 0.03, REVEAL_DK);
  m.box(-o, o, o, 0.64, -0.01, 0.03, REVEAL_DK); m.box(-o, o, -0.64, -o, -0.01, 0.03, REVEAL_DK); // dark masonry ring around the opening
  m.box(-o, -i, -o, o, zBack, zMouth, REVEAL); m.box(i, o, -o, o, zBack, zMouth, REVEAL);
  m.box(-i, i, i, o, zBack, zMouth, REVEAL); m.box(-i, i, -o, -i, zBack, zMouth, REVEAL_DK); // darker head jamb
  m.box(-o, -i, -o, o, zMouth, zFace, FRAME); m.box(i, o, -o, o, zMouth, zFace, FRAME);
  m.box(-i, i, i, o, zMouth, zFace, FRAME); m.box(-i, i, -o, -i, zMouth, zFace, FRAME);
  m.box(-0.62, 0.62, -0.62, -0.48, 0.00, 0.42, STONE); // projecting sill
  m.box(-0.62, 0.62, -0.54, -0.44, 0.00, 0.38, REVEAL_DK); // contact shadow under the sill
  m.box(-0.60, 0.60, 0.48, 0.62, 0.00, 0.26, STONE_DK); // lintel
  m.box(-0.60, 0.60, 0.38, 0.49, 0.02, 0.34, REVEAL_DK); // contact shadow under the lintel
  m.box(-0.56, 0.56, 0.60, 0.72, 0.00, 0.18, STONE); // lintel hood
  m.box(-0.07, 0.07, 0.60, 0.74, 0.08, 0.22, STONE); // keystone
  m.box(-i, i, -0.020, 0.020, zBack + 0.04, zBack + 0.07, FRAME_DK); // meeting rail, recessed with the sash
  m.box(-0.016, 0.016, -i, i, zBack + 0.04, zBack + 0.068, FRAME_DK); // mullion
  return m.build();
}
export function windowGlassGeo() {
  const g = new THREE.PlaneGeometry(0.78, 0.78);
  g.translate(0, 0, 0.042);
  g.setAttribute('aWin', new THREE.InstancedBufferAttribute(new Float32Array([0, 1, 0, 0]), 4));
  return g;
}
export function windowBlindsGeo() {
  const m = new MB();
  for (let k = 0; k < 9; k++) {
    const y = 0.38 - k * 0.085;
    m.box(-0.40, 0.40, y - 0.018, y + 0.018, 0.055, 0.072, [0.42, 0.38, 0.32]);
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
  m.box(-0.24, -0.12, -0.5, 0.5, -0.055, 0.055, IRON);
  m.box(0.12, 0.24, -0.5, 0.5, -0.055, 0.055, IRON);
  for (let y = -0.42; y <= 0.42; y += 0.11) m.box(-0.24, 0.24, y - 0.028, y + 0.028, -0.036, 0.036, IRON);
  return m.build();
}
export function fireDeckGeo() {
  const m = new MB();
  m.box(-0.5, 0.5, -0.07, 0.07, 0.02, 1.32, IRON);
  for (let z = 0.08; z < 1.26; z += 0.08) m.box(-0.5, 0.5, 0.07, 0.102, z, z + 0.046, [0.28, 0.25, 0.22]);
  m.box(-0.52, -0.40, 0.04, 1.18, 1.20, 1.36, IRON);
  m.box(0.40, 0.52, 0.04, 1.18, 1.20, 1.36, IRON);
  m.box(-0.52, 0.52, 1.06, 1.18, 1.20, 1.36, IRON);
  m.box(-0.52, 0.52, 0.52, 0.64, 1.20, 1.36, IRON);
  for (let x = -0.42; x <= 0.42; x += 0.085) m.box(x - 0.030, x + 0.030, 0.04, 1.14, 1.21, 1.35, IRON);
  m.box(-0.58, -0.44, 0.04, 1.18, 0.02, 0.16, IRON);
  m.box(0.44, 0.58, 0.04, 1.18, 0.02, 0.16, IRON);
  m.box(-0.5, 0.5, -0.04, 0.06, 0.00, 0.12, IRON); // wall bracket
  return m.build();
}
export function fireStairGeo() {
  const m = new MB();
  const steps = 11;
  for (let k = 0; k < steps; k++) {
    const t = k / steps, z = 0.10 + t * 0.96, y = t * 1.0;
    m.box(-0.34, 0.34, y, y + 0.052, z, z + 0.14, IRON);
  }
  m.box(-0.40, -0.26, 0.0, 1.18, 0.06, 1.18, IRON);
  m.box(0.26, 0.40, 0.0, 1.18, 0.06, 1.18, IRON);
  m.box(-0.40, 0.40, 1.06, 1.18, 0.06, 1.18, IRON);
  m.box(-0.36, 0.36, 0.48, 0.58, 0.50, 0.64, IRON);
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
