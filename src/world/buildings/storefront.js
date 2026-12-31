// Modelled 1985 shopfronts: pilasters, period sign band, recessed glass, lit interior, door, awning.
import { SHOP_SIGNS, SIGN_COLS, SIGN_ROWS, WIN_NEON } from '../textures.js';
const STOREFRONT_H = 4.4;

export const SIGN_FOR = { 0: [1, 6, 23, 45, 47, 43, 29], 1: [0, 34, 48], 2: [3, 52], 3: [7, 22], 4: [15, 53, 54], 5: [27, 28, 63], 6: [38, 61, 5], 7: [11, 26, 56], 8: [8, 42], 9: [41, 57], 10: [9, 10, 13, 25, 36, 46, 49, 60], 11: [12, 32], 12: [35, 57], 13: [18, 44, 50], 14: [1, 6, 40], 15: [33, 62] };
const FRAME_COLS = [[0.16, 0.2, 0.17], [0.28, 0.12, 0.1], [0.14, 0.15, 0.2], [0.32, 0.26, 0.18], [0.1, 0.1, 0.1], [0.42, 0.38, 0.32], [0.18, 0.24, 0.3]];
const AWN_COLS = [[0.55, 0.08, 0.07], [0.08, 0.32, 0.14], [0.1, 0.14, 0.38], [0.6, 0.42, 0.08], [0.12, 0.12, 0.12], [0.5, 0.1, 0.3], [0.85, 0.82, 0.74]];
// Preferred 1985 types for comparison streets: bodega, deli, records, laundromat.
export const GRID_SHOP_PICKS = [1, 6, 0, 8, 33, 49, 14, 3, 11, 45];

// Locked curb camera at (325.91, 851.34) stands 9 cm off the east building line.
// Awnings and proud trim on that face swallow the lens, so that shop stays flush with the wall.
function flushToCurbCam(e, t0, t1) {
  const cx = 325.91, cz = 851.34;
  const ax = e.ax + e.dx * t0, az = e.az + e.dz * t0;
  const bx = e.ax + e.dx * t1, bz = e.az + e.dz * t1;
  const dx = bx - ax, dz = bz - az, len2 = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((cx - ax) * dx + (cz - az) * dz) / len2));
  return Math.hypot(cx - (ax + dx * t), cz - (az + dz * t)) < 1.2;
}

export function shopfront(gb, tr, e, t0, t1, sign, R) {
  const SH = STOREFRONT_H, nx = -e.dz, nz = e.dx, D = 2.4;
  const flush = flushToCurbCam(e, t0, t1);
  const proud = flush ? 0.015 : 1;
  const po = (o) => (o > 0 ? o * proud : o);
  const P = (t, o) => { const oo = po(o); return [e.ax + e.dx * t + nx * oo, e.az + e.dz * t + nz * oo]; };
  const wallAt = (g, ta, tb, o, y0, y1, u0, u1, v0, v1, col = [1, 1, 1]) => { const [ax, az] = P(ta, o), [bx, bz] = P(tb, o); g.wall(ax, az, bx, bz, y0, y1, u0, u1, v0, v1, col); };
  const obox = (ax, az, dx, dz, ta, tb, o0, o1, y0, y1, col) => tr.obox(ax, az, dx, dz, ta, tb, po(o0), po(o1), y0, y1, col);
  const S = SHOP_SIGNS[sign], itype = S[4], fc = FRAME_COLS[Math.floor(R() * FRAME_COLS.length)];
  const gated = R() < 0.2;
  const pw = 0.32, g0 = t0 + pw, g1 = t1 - pw;
  obox(e.ax, e.az, e.dx, e.dz, t0, t0 + pw, -0.02, 0.2, 0, SH - 0.9, fc);
  obox(e.ax, e.az, e.dx, e.dz, t1 - pw, t1, -0.02, 0.2, 0, SH - 0.9, fc);
  obox(e.ax, e.az, e.dx, e.dz, t0 + 0.12, t0 + pw - 0.08, 0.2, 0.26, 0.1, SH - 1.0, [fc[0] * 1.4, fc[1] * 1.4, fc[2] * 1.4]);
  obox(e.ax, e.az, e.dx, e.dz, t1 - pw + 0.08, t1 - 0.12, 0.2, 0.26, 0.1, SH - 1.0, [fc[0] * 1.4, fc[1] * 1.4, fc[2] * 1.4]);
  obox(e.ax, e.az, e.dx, e.dz, t0, t1, -0.02, 0.16, SH - 1.08, SH - 0.08, [0.12, 0.11, 0.1]);
  obox(e.ax, e.az, e.dx, e.dz, t0 - 0.05, t1 + 0.05, -0.02, 0.3, SH - 0.08, SH + 0.12, fc);
  const cu = (sign % SIGN_COLS) / SIGN_COLS, cv = 1 - (Math.floor(sign / SIGN_COLS) + 1) / SIGN_ROWS;
  wallAt(gb('shopSign'), t0 + 0.08, t1 - 0.08, 0.165, SH - 1.0, SH - 0.16, cu + 0.001, cu + 1 / SIGN_COLS - 0.001, cv + 0.002, cv + 1 / SIGN_ROWS - 0.002);
  const top = SH - 1.1;
  if (flush) {
    // Keep the locked curb lens on masonry. A recessed shop here is clipped by the near plane and reads as an open interior.
    wallAt(gb('trim'), t0, t1, 0.01, 0, SH, 0, 1, 0, 1, [0.28, 0.24, 0.2]);
    if (gated) R();
    else {
      R();
      if (R() < 0.6) { R(); R(); R(); }
      if (R() < 0.55) {
        R(); R();
        const strip = Math.max(1, Math.round((t1 - t0) / 0.5));
        for (let k2 = 0; k2 < strip; k2++) R();
      }
    }
    return;
  }
  if (gated) {
    const gc = Math.floor(R() * 4) / 4;
    wallAt(gb('gate'), g0, g1, 0.04, 0, top - 0.3, gc, gc + 0.25, 0, 1);
    obox(e.ax, e.az, e.dx, e.dz, g0, g1, -0.02, 0.32, top - 0.32, top, [0.38, 0.38, 0.36]);
    obox(e.ax, e.az, e.dx, e.dz, g0, g0 + 0.08, 0, 0.1, 0, top - 0.3, [0.25, 0.25, 0.24]); obox(e.ax, e.az, e.dx, e.dz, g1 - 0.08, g1, 0, 0.1, 0, top - 0.3, [0.25, 0.25, 0.24]);
    wallAt(tr, g0, g1, -0.3, 0, top, 0, 1, 0, 1, [0.1, 0.09, 0.08]);
    return;
  }
  const iu = (itype % 4) / 4, iv = 1 - (Math.floor(itype / 4) + 1) / 2, IU = 0.25, IV = 0.5;
  const ig = gb('interior');
  wallAt(ig, g0, g1, -D, 0, top, iu + 0.002, iu + IU - 0.002, iv + 0.004, iv + IV * 0.97);
  { const [ax, az] = P(g0, 0), [bx, bz] = P(g0, -D); ig.wall(ax, az, bx, bz, 0, top, iu + 0.004, iu + 0.03, iv + 0.004, iv + IV * 0.97, [0.8, 0.8, 0.8]); }
  { const [ax, az] = P(g1, -D), [bx, bz] = P(g1, 0); ig.wall(ax, az, bx, bz, 0, top, iu + IU - 0.03, iu + IU - 0.004, iv + 0.004, iv + IV * 0.97, [0.8, 0.8, 0.8]); }
  { const a = P(g0, 0), b = P(g1, 0), c = P(g1, -D), d = P(g0, -D), v = iv + IV * 0.985;
    ig.quad([a[0], top, a[1]], [d[0], top, d[1]], [c[0], top, c[1]], [b[0], top, b[1]], [0, -1, 0], [iu + 0.02, v, iu + 0.02, v - 0.006, iu + IU - 0.02, v - 0.006, iu + IU - 0.02, v], [1.15, 1.12, 1.02]);
    tr.quad([a[0], 0.02, a[1]], [b[0], 0.02, b[1]], [c[0], 0.02, c[1]], [d[0], 0.02, d[1]], [0, 1, 0], [0, 0, 1, 0, 1, 1, 0, 1], [0.32, 0.29, 0.26]); }
  { const mid = (g0 + g1) * 0.5;
    const fa = P(g0 + 0.2, -0.35), fb = P(g1 - 0.2, -0.35), fc2 = P(g1 - 0.2, -0.55), fd = P(g0 + 0.2, -0.55);
    ig.quad([fa[0], top - 0.08, fa[1]], [fd[0], top - 0.08, fd[1]], [fc2[0], top - 0.08, fc2[1]], [fb[0], top - 0.08, fb[1]], [0, -1, 0], [iu + 0.04, iv + IV * 0.96, iu + 0.04, iv + IV * 0.94, iu + IU - 0.04, iv + IV * 0.94, iu + IU - 0.04, iv + IV * 0.96], [1.18, 1.22, 1.08]);
    const tubeA = P(g0 + 0.25, -0.42), tubeB = P(g1 - 0.25, -0.42), tubeC = P(g1 - 0.25, -0.50), tubeD = P(g0 + 0.25, -0.50);
    ig.quad([tubeA[0], top - 0.05, tubeA[1]], [tubeD[0], top - 0.05, tubeD[1]], [tubeC[0], top - 0.05, tubeC[1]], [tubeB[0], top - 0.05, tubeB[1]], [0, -1, 0], [iu + 0.06, iv + IV * 0.97, iu + 0.06, iv + IV * 0.95, iu + IU - 0.06, iv + IV * 0.95, iu + IU - 0.06, iv + IV * 0.97], [1.28, 1.34, 1.16]);
    obox(e.ax, e.az, e.dx, e.dz, g0 + 0.18, g0 + 0.55, -D + 0.08, -D + 0.42, 0.7, 2.15, [0.42, 0.34, 0.24]);
    obox(e.ax, e.az, e.dx, e.dz, g1 - 0.55, g1 - 0.18, -D + 0.08, -D + 0.42, 0.7, 2.15, [0.38, 0.30, 0.22]);
    obox(e.ax, e.az, e.dx, e.dz, mid - 0.7, mid + 0.7, -1.15, -0.55, 0.62, 0.95, [0.36, 0.28, 0.2]);
    for (let row = 0; row < 4; row++) {
      const y0 = 0.78 + row * 0.38, y1 = y0 + 0.05;
      obox(e.ax, e.az, e.dx, e.dz, g0 + 0.22, g1 - 0.22, -D + 0.10, -D + 0.38, y0, y1, [0.34, 0.30, 0.24]);
      for (let k = 0; k < 7; k++) {
        const t = g0 + 0.32 + k * ((g1 - g0 - 0.7) / 7);
        const hue = 0.28 + ((k * 17 + row * 9 + itype * 5) % 10) * 0.05;
        obox(e.ax, e.az, e.dx, e.dz, t, t + 0.16, -D + 0.14, -D + 0.32, y1, y1 + 0.22, [0.55 * hue + 0.2, 0.28 + row * 0.04, 0.16 + (k % 3) * 0.05]);
      }
    }
    obox(e.ax, e.az, e.dx, e.dz, g0 + 0.35, g0 + 1.15, -1.55, -1.15, 0.55, 1.35, [0.48, 0.40, 0.28]);
    obox(e.ax, e.az, e.dx, e.dz, g1 - 1.15, g1 - 0.35, -1.55, -1.15, 0.55, 1.35, [0.40, 0.34, 0.26]);
  }
  obox(e.ax, e.az, e.dx, e.dz, g0 + 0.1, g1 - 0.1, -0.75, -0.2, 0, 0.62, [0.3, 0.24, 0.18]);
  obox(e.ax, e.az, e.dx, e.dz, g0, g1, -0.12, 0.06, 0, 0.55, [fc[0] * 0.8, fc[1] * 0.8, fc[2] * 0.8]);
  obox(e.ax, e.az, e.dx, e.dz, g0, g1, -0.12, 0.05, top - 0.12, top, fc);
  obox(e.ax, e.az, e.dx, e.dz, g0, g1, -0.12, 0.04, top - 0.75, top - 0.68, fc);
  const doorLeft = R() < 0.5, dw = Math.min(1.1, (g1 - g0) * 0.3), d0 = doorLeft ? g0 + 0.15 : g1 - 0.15 - dw, d1 = d0 + dw;
  for (const t of [d0 - 0.05, d1]) obox(e.ax, e.az, e.dx, e.dz, t, t + 0.06, -0.14, 0.04, 0, top - 0.68, fc);
  const mids = Math.max(1, Math.round((g1 - g0 - dw) / 2.4));
  const w0 = doorLeft ? d1 + 0.05 : g0, w1 = doorLeft ? g1 : d0 - 0.05;
  for (let m = 1; m < mids; m++) { const t = w0 + (w1 - w0) * m / mids; obox(e.ax, e.az, e.dx, e.dz, t - 0.03, t + 0.03, -0.14, 0.03, 0.55, top - 0.68, fc); }
  obox(e.ax, e.az, e.dx, e.dz, d0 + 0.05, d1 - 0.05, -0.1, -0.06, 0.95, 1.0, [0.7, 0.68, 0.6]);
  wallAt(gb('glass'), g0, g1, -0.05, 0.55, top - 0.12, 0, 1, 0, 1);
  wallAt(gb('glass'), d0, d1, -0.05, 0.02, 0.55, 0, 1, 0, 1);
  if (R() < 0.6) {
    const wn = Math.floor(R() * WIN_NEON.length), ww = 1.1, t = w0 + 0.3 + R() * Math.max(0.1, w1 - w0 - ww - 0.6), y = 1.6 + R() * 0.8;
    wallAt(gb('winNeon'), t, t + ww, -0.12, y, y + ww * 0.25, 0, 1, 1 - (wn + 1) / 8 + 0.002, 1 - wn / 8 - 0.002);
  }
  if (R() < 0.88) {
    const ac = AWN_COLS[Math.floor(R() * AWN_COLS.length)], out = 1.2 + R() * 0.4, ya = top - 0.05, yb = top - 0.85;
    const strip = Math.max(1, Math.round((t1 - t0) / 0.5));
    for (let k2 = 0; k2 < strip; k2++) {
      const ta = t0 + (t1 - t0) * k2 / strip, tb = t0 + (t1 - t0) * (k2 + 1) / strip, col = k2 % 2 && R() < 0.9 ? [ac[0] * 0.45 + 0.45, ac[1] * 0.45 + 0.43, ac[2] * 0.45 + 0.4] : ac;
      if (flush) continue;
      const A = P(ta, 0), B2 = P(tb, 0), C2 = P(tb, out), D2 = P(ta, out);
      tr.quad([D2[0], yb, D2[1]], [C2[0], yb, C2[1]], [B2[0], ya, B2[1]], [A[0], ya, A[1]], [nx * 0.6, 0.8, nz * 0.6], [0, 0, 1, 0, 1, 1, 0, 1], col);
      tr.quad([D2[0], yb - 0.32, D2[1]], [C2[0], yb - 0.32, C2[1]], [C2[0], yb, C2[1]], [D2[0], yb, D2[1]], [nx, 0, nz], [0, 0, 1, 0, 1, 1, 0, 1], col);
    }
    if (!flush) for (const t of [t0, t1]) { const A = P(t, 0), C2 = P(t, out); const dir = t === t0 ? -1 : 1; tr.quad(...(dir < 0 ? [[C2[0], yb - 0.32, C2[1]], [A[0], ya - 0.32, A[1]], [A[0], ya, A[1]], [C2[0], yb, C2[1]]] : [[A[0], ya - 0.32, A[1]], [C2[0], yb - 0.32, C2[1]], [C2[0], yb, C2[1]], [A[0], ya, A[1]]]), [e.dx * dir, 0, e.dz * dir], [0, 0, 1, 0, 1, 1, 0, 1], [ac[0] * 0.7, ac[1] * 0.7, ac[2] * 0.7]); }
  }
}
