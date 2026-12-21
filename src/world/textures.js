// Procedurally painted canvas textures (no external image assets needed).
import * as THREE from 'three';
import { mulberry32 } from '../core/util.js';

let R = mulberry32(7);
const rr = (a = 0, b = 1) => a + R() * (b - a);
let maxAniso = 4;
export function setAniso(n) { maxAniso = n; }

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}
function tex(c, srgb = true, repeat = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = maxAniso;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}
function speckle(g, w, h, n, colors, smin = 1, smax = 3, amin = 0.05, amax = 0.25) {
  for (let i = 0; i < n; i++) {
    g.globalAlpha = rr(amin, amax);
    g.fillStyle = colors[(R() * colors.length) | 0];
    const s = rr(smin, smax);
    g.fillRect(rr(0, w), rr(0, h), s, s);
  }
  g.globalAlpha = 1;
}
function grime(g, w, h, strength = 0.35) {
  // vertical soot streaks + darker bottom
  for (let i = 0; i < 40; i++) {
    const x = rr(0, w), ww = rr(4, 30), y = rr(0, h * 0.8), hh = rr(h * 0.1, h * 0.6);
    const gr = g.createLinearGradient(0, y, 0, y + hh);
    gr.addColorStop(0, `rgba(20,15,10,${rr(0.05, strength * 0.5)})`);
    gr.addColorStop(1, 'rgba(20,15,10,0)');
    g.fillStyle = gr; g.fillRect(x, y, ww, hh);
  }
}
// Photo walls: the facade canvas only holds the wall's tint + grime + all trim/windows; brick/stone detail
// comes from a tiling CC0 photo in the shader. The emissive canvas G channel marks bare wall (R = windows).
let photoWalls = false;
export function setPhotoWalls(v) { photoWalls = v; }
const MIRROR = new Set(['beginPath', 'moveTo', 'lineTo', 'arc', 'rect', 'closePath', 'fill', 'stroke', 'fillRect', 'strokeRect', 'bezierCurveTo', 'quadraticCurveTo', 'ellipse']);
function wallMasked(g, m, S) {
  if (!photoWalls) return g;
  m.fillStyle = '#00ff00'; m.fillRect(0, 0, S, S);
  return new Proxy(g, {
    get(t, k) {
      const v = t[k];
      if (typeof v !== 'function') return v;
      if (!MIRROR.has(k)) return v.bind(t);
      return (...a) => {
        if (k === 'fill' || k === 'stroke' || k === 'fillRect' || k === 'strokeRect') {
          const fs = m.fillStyle, ss = m.strokeStyle, lw = m.lineWidth, ga = m.globalAlpha;
          m.fillStyle = '#000'; m.strokeStyle = '#000'; m.lineWidth = t.lineWidth; m.globalAlpha = Math.min(1, t.globalAlpha * 1.5);
          m[k](...a); m.fillStyle = fs; m.strokeStyle = ss; m.lineWidth = lw; m.globalAlpha = ga;
        } else m[k](...a);
        return v.apply(t, a);
      };
    },
    set(t, k, v) { t[k] = v; return true; },
  });
}
function wallBase(g, w, h, rgb) { g.fillStyle = `rgb(${rgb})`; g.fillRect(0, 0, w, h); }
function bricks(g, w, h, base, mortar, bw = 16, bh = 6, vary = 22) {
  if (photoWalls) return wallBase(g, w, h, base.join(','));
  g.fillStyle = mortar; g.fillRect(0, 0, w, h);
  for (let y = 0, row = 0; y < h; y += bh, row++) {
    for (let x = (row % 2) * -bw / 2; x < w; x += bw) {
      const v = rr(-vary, vary);
      g.fillStyle = `rgb(${base[0] + v | 0},${base[1] + v * 0.6 | 0},${base[2] + v * 0.5 | 0})`;
      g.fillRect(x + 1, y + 1, bw - 1.5, bh - 1.5);
    }
  }
}
function stone(g, w, h, base, vary = 10, blocks = 0) {
  if (photoWalls) return wallBase(g, w, h, base);
  g.fillStyle = `rgb(${base})`; g.fillRect(0, 0, w, h);
  speckle(g, w, h, 4000, ['#000', '#fff', '#553'], 1, 3, 0.02, 0.08);
  if (blocks) {
    g.strokeStyle = 'rgba(0,0,0,0.12)'; g.lineWidth = 1;
    for (let y = 0; y < h; y += blocks) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
  }
}
// A window: glass with sky reflection gradient, frame, maybe blinds / AC unit.
function windowPane(g, m, x, y, w, h, opt = {}) {
  const frame = opt.frame || '#ddd8cc';
  g.fillStyle = opt.recess || 'rgba(0,0,0,0.55)';
  g.fillRect(x - 2, y - 2, w + 4, h + 4);
  const gr = g.createLinearGradient(x, y, x + w * 0.4, y + h);
  const tint = opt.glass || [70, 85, 100];
  gr.addColorStop(0, `rgb(${tint[0] + 50},${tint[1] + 50},${tint[2] + 55})`);
  gr.addColorStop(0.5, `rgb(${tint[0]},${tint[1]},${tint[2]})`);
  gr.addColorStop(1, `rgb(${tint[0] * 0.5 | 0},${tint[1] * 0.5 | 0},${tint[2] * 0.6 | 0})`);
  g.fillStyle = gr; g.fillRect(x, y, w, h);
  // emissive mask
  if (m) { m.fillStyle = '#fff'; m.fillRect(x, y, w, h); }
  // blinds / curtains
  if (R() < 0.45) {
    const bh = h * rr(0.15, 0.7);
    g.fillStyle = ['#cbb994', '#e0d6c0', '#9a8a6a', '#b7a07a', '#d8c9a8'][(R() * 5) | 0];
    g.globalAlpha = 0.85; g.fillRect(x, y, w, bh); g.globalAlpha = 1;
    if (m) { m.fillStyle = '#880000'; m.fillRect(x, y, w, bh); }
  }
  g.strokeStyle = frame; g.lineWidth = opt.fw || 2.5;
  g.strokeRect(x, y, w, h);
  if (opt.sash !== false) { g.beginPath(); g.moveTo(x, y + h / 2); g.lineTo(x + w, y + h / 2); g.stroke(); }
  if (opt.mullion) { g.beginPath(); g.moveTo(x + w / 2, y); g.lineTo(x + w / 2, y + h); g.stroke(); }
  // window AC unit, very 1985
  if (opt.ac !== false && R() < 0.12) {
    g.fillStyle = '#b9b4a6'; g.fillRect(x + w * 0.1, y + h * 0.55, w * 0.8, h * 0.28);
    g.fillStyle = '#6f6b60';
    for (let k = 0; k < 4; k++) g.fillRect(x + w * 0.15, y + h * (0.6 + k * 0.05), w * 0.7, 1);
    if (m) { m.fillStyle = '#000'; m.fillRect(x + w * 0.1, y + h * 0.55, w * 0.8, h * 0.28); }
  }
}

function facade(styleName) {
  const S = 512;
  const [c, g0] = canvasK(S, S); let g = g0;
  const [mc, m] = canvasK(S, S);
  m.fillStyle = '#000'; m.fillRect(0, 0, S, S);
  let cols = 4, rows = 4, mw = 12.8, mh = 12.8;
  switch (styleName) {
    case 'tenement': {
      const base = [[128, 58, 42], [110, 52, 40], [140, 78, 55], [96, 60, 48]][(R() * 4) | 0];
      bricks(g, S, S, base, '#6d6458', 14, 6, 18);
      grime(g, S, S, 0.5); g = wallMasked(g0, m, S);
      const cw = S / cols, ch = S / rows;
      for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) {
        const x = k * cw + cw * 0.28, y = r * ch + ch * 0.2, w = cw * 0.44, h = ch * 0.6;
        g.fillStyle = '#b8ab92'; g.fillRect(x - 5, y - 9, w + 10, 7); // lintel
        g.fillRect(x - 4, y + h + 2, w + 8, 5); // sill
        windowPane(g, m, x, y, w, h, { frame: R() < 0.5 ? '#e8e2d0' : '#2a2a28' });
      }
      // fire escape over the two middle bays
      const fx0 = cw * 0.9, fx1 = cw * 3.1;
      g.strokeStyle = '#1c1a18'; g.fillStyle = '#1c1a18';
      for (let r = 0; r < rows; r++) {
        const py = r * ch + ch * 0.86;
        g.fillRect(fx0, py, fx1 - fx0, 5);
        g.lineWidth = 1.5;
        g.beginPath(); g.moveTo(fx0, py - ch * 0.28); g.lineTo(fx1, py - ch * 0.28); g.stroke();
        for (let x = fx0; x <= fx1; x += 9) { g.beginPath(); g.moveTo(x, py); g.lineTo(x, py - ch * 0.28); g.stroke(); }
        g.lineWidth = 3; g.beginPath();
        const flip = r % 2 === 0;
        g.moveTo(flip ? fx0 + 20 : fx1 - 20, py); g.lineTo(flip ? fx0 + cw * 0.9 : fx1 - cw * 0.9, py + ch * 0.98); g.stroke();
        g.lineWidth = 1;
        for (let s = 0; s < 10; s++) {
          const t = s / 10;
          const sx = (flip ? fx0 + 20 : fx1 - 20) + ((flip ? 1 : -1) * (cw * 0.9 - 20)) * t, sy = py + ch * 0.98 * t;
          g.beginPath(); g.moveTo(sx - 6, sy); g.lineTo(sx + 6, sy); g.stroke();
        }
      }
      break;
    }
    case 'brownstone': {
      cols = 3; rows = 4; mw = 9; mh = 13.6;
      stone(g, S, S, '96,62,48', 10, 32);
      grime(g, S, S, 0.4); g = wallMasked(g0, m, S);
      const cw = S / cols, ch = S / rows;
      for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) {
        const x = k * cw + cw * 0.27, y = r * ch + ch * 0.16, w = cw * 0.46, h = ch * 0.66;
        g.fillStyle = '#7a4c3a'; g.fillRect(x - 10, y - 16, w + 20, 12);
        g.fillStyle = '#5c3a2c'; g.fillRect(x - 6, y - 5, w + 12, 3);
        g.fillStyle = '#86584a'; g.fillRect(x - 6, y + h + 3, w + 12, 7);
        windowPane(g, m, x, y, w, h, { frame: '#e9e3d4', fw: 3 });
      }
      break;
    }
    case 'prewar': {
      const base = [[176, 150, 112], [190, 170, 135], [160, 128, 96]][(R() * 3) | 0];
      bricks(g, S, S, base, '#9a917f', 14, 6, 12);
      grime(g, S, S, 0.3); g = wallMasked(g0, m, S);
      const cw = S / cols, ch = S / rows;
      for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) {
        const x = k * cw + cw * 0.22, y = r * ch + ch * 0.22, w = cw * 0.56, h = ch * 0.56;
        g.fillStyle = '#d8d0bd'; g.fillRect(x - 4, y + h + 2, w + 8, 5);
        windowPane(g, m, x, y, w, h, { frame: '#efe9dc', mullion: true });
      }
      g.fillStyle = 'rgba(230,222,205,0.6)';
      for (let r = 0; r < rows; r++) g.fillRect(0, r * ch + 2, S, 4);
      break;
    }
    case 'deco': {
      stone(g, S, S, '168,162,150', 8, 0);
      grime(g, S, S, 0.45); g = wallMasked(g0, m, S);
      const cw = S / cols, ch = S / rows;
      for (let k = 0; k <= cols; k++) { // piers
        g.fillStyle = 'rgba(255,255,250,0.13)'; g.fillRect(k * cw - 10, 0, 20, S);
        g.fillStyle = 'rgba(0,0,0,0.15)'; g.fillRect(k * cw + 8, 0, 4, S);
      }
      for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) {
        const x = k * cw + cw * 0.2, y = r * ch + ch * 0.12, w = cw * 0.6, h = ch * 0.62;
        g.fillStyle = '#4b4842'; g.fillRect(x, y + h + 4, w, ch * 0.18);
        windowPane(g, m, x, y, w, h, { frame: '#3a3833', mullion: true, glass: [60, 70, 80] });
      }
      break;
    }
    case 'modern': {
      cols = 6; rows = 6; mw = 18; mh = 21;
      g.fillStyle = '#1d2228'; g.fillRect(0, 0, S, S);
      const cw = S / cols, ch = S / rows;
      for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) {
        const x = k * cw + 2, y = r * ch + 2, w = cw - 4, h = ch * 0.72;
        const gr = g.createLinearGradient(0, y, 0, y + h);
        gr.addColorStop(0, '#5d6f80'); gr.addColorStop(1, '#25303b');
        g.fillStyle = gr; g.fillRect(x, y, w, h);
        m.fillStyle = '#fff'; m.fillRect(x, y, w, h);
        g.fillStyle = '#2c3138'; g.fillRect(x, y + h, w, ch * 0.28 - 4);
        if (R() < 0.3) { g.fillStyle = 'rgba(220,210,180,0.25)'; g.fillRect(x, y, w, h * rr(0.2, 0.5)); }
      }
      g.fillStyle = '#9aa0a8';
      for (let k = 0; k <= cols; k++) g.fillRect(k * cw - 1.5, 0, 3, S);
      break;
    }
    case 'warehouse': {
      cols = 2; rows = 3; mw = 10; mh = 13.5;
      bricks(g, S, S, [120, 66, 50], '#5d554c', 16, 7, 20);
      grime(g, S, S, 0.6); g = wallMasked(g0, m, S);
      const cw = S / cols, ch = S / rows;
      for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) {
        const x = k * cw + cw * 0.12, y = r * ch + ch * 0.18, w = cw * 0.76, h = ch * 0.62;
        g.fillStyle = '#3a3330'; g.fillRect(x - 6, y - 8, w + 12, 8);
        windowPane(g, m, x, y, w, h, { frame: '#2d3a2f', sash: false, ac: false, glass: [70, 80, 70] });
        g.strokeStyle = '#2d3a2f'; g.lineWidth = 2;
        for (let a = 1; a < 6; a++) { g.beginPath(); g.moveTo(x + w * a / 6, y); g.lineTo(x + w * a / 6, y + h); g.stroke(); }
        for (let a = 1; a < 4; a++) { g.beginPath(); g.moveTo(x, y + h * a / 4); g.lineTo(x + w, y + h * a / 4); g.stroke(); }
        // broken panes
        for (let a = 0; a < 3; a++) { g.fillStyle = '#111'; g.fillRect(x + ((R() * 6) | 0) * w / 6 + 2, y + ((R() * 4) | 0) * h / 4 + 2, w / 6 - 4, h / 4 - 4); }
      }
      break;
    }
    case 'loft': {
      cols = 3; rows = 4; mw = 12; mh = 16;
      stone(g, S, S, '150,140,128', 8, 0);
      grime(g, S, S, 0.5); g = wallMasked(g0, m, S);
      const cw = S / cols, ch = S / rows;
      for (let k = 0; k <= cols; k++) { g.fillStyle = '#6e6a64'; g.fillRect(k * cw - 7, 0, 14, S); }
      for (let r = 0; r < rows; r++) {
        g.fillStyle = '#7d786f'; g.fillRect(0, r * ch, S, 10);
        for (let k = 0; k < cols; k++) {
          const x = k * cw + 14, y = r * ch + 20, w = cw - 28, h = ch - 36;
          windowPane(g, m, x, y, w, h, { frame: '#2a2a2a', mullion: true, glass: [65, 72, 80] });
        }
      }
      break;
    }
  }
  const map = tex(c), emis = tex(mc, false);
  return { map, emis, cols, rows, mw, mh };
}

export const STYLES = ['tenement', 'brownstone', 'prewar', 'deco', 'modern', 'warehouse', 'loft'];

const SHOPS = [
  ['DELI & GROCERY', '#1d6b3a', '#ffe36b'], ['PIZZA', '#b5121b', '#fff3c4'], ['LIQUORS', '#13294b', '#ff4f6d'],
  ['PAWN SHOP', '#5a3d12', '#ffd27a'], ['CHECK CASHING', '#f2c230', '#1a1a1a'], ['BAR', '#2b0c0c', '#ff3b3b'],
  ['SHOE REPAIR', '#3b3b3b', '#f6f6f6'], ['CHINESE FOOD', '#a3121b', '#ffd400'], ['RECORDS', '#200d3d', '#ff5fd2'],
  ['ARCADE', '#060624', '#4ff0ff'], ['DINER', '#c9c9c9', '#c4161c'], ['HARDWARE', '#0f3b6b', '#ffffff'],
  ['XXX  PEEP SHOW', '#120012', '#ff2bd6'], ['ELECTRONICS', '#111', '#5fd3ff'], ['BODEGA', '#f5d01f', '#c4161c'],
  ['LAUNDROMAT', '#d7e4ea', '#1d4f91'],
];
// Era signage: same atlas layout (cells stay put so UVs never change), different businesses per era.
const ERA_SHOPS = {
  1975: { 9: ['AUTOMAT', '#3a2a10', '#ffd27a'], 13: ['TV REPAIR', '#2a2a2a', '#ffb347'], 3: ['PAWN • LOANS', '#5a3d12', '#ffd27a'] },
  1985: {},
  1995: { 3: ['NAIL SALON', '#f2c6d8', '#8a1650'], 6: ['COFFEE BAR', '#3b2416', '#f6e3c0'], 8: ['CD WAREHOUSE', '#0a2a5a', '#ffe000'],
    9: ['CELL PHONES', '#0b4a8a', '#ffffff'], 12: ['GIFT SHOP', '#c4161c', '#ffffff'], 13: ['VIDEO RENTAL', '#002b6b', '#ffcc00'] },
};
const ERA_GATED = { 1975: 0.22, 1985: 0.15, 1995: 0.06 };
let texK = 1; // canvas resolution multiplier (1 = Low, 2 = Medium/High): same layout, sharper pixels
export function setTexDetail(k) { texK = k; }
function canvasK(w, h) { const [c, g] = canvas(w * texK, h * texK); g.scale(texK, texK); return [c, g]; }
const POSTERS = { 1975: ['COLD BEER', 'LOTTO', 'CIGARS', 'SALE', 'OPEN 24 HRS', 'WE CASH CHECKS'], 1985: ['COLD BEER', 'LOTTO', 'SALE', 'OPEN 24 HRS', 'VIDEO GAMES', 'NO LOITERING'], 1995: ['ATM INSIDE', 'LOTTO', 'PHONE CARDS', 'SALE', 'OPEN 24 HRS', 'COLD BEER'] };
function storefronts(era = 1985) {
  const W = 1024, H = 512, cw = 256, ch = 128;
  const shops = SHOPS.map((s, i) => (ERA_SHOPS[era] || {})[i] || s);
  const [c, g] = canvasK(W, H), [mc, m] = canvasK(W, H);
  m.fillStyle = '#000'; m.fillRect(0, 0, W, H);
  g.textAlign = 'center'; g.textBaseline = 'middle'; m.textAlign = 'center'; m.textBaseline = 'middle';
  shops.forEach(([name, bg, fg], idx) => {
    const x0 = (idx % 4) * cw, y0 = ((idx / 4) | 0) * ch;
    // surround: painted cast iron or brick, with pilasters and a cornice
    const iron = R() < 0.5;
    g.fillStyle = iron ? ['#2d3a33', '#3a2a24', '#2a2d36', '#45392c'][(R() * 4) | 0] : '#5a3a2c'; g.fillRect(x0, y0, cw, ch);
    if (!iron) { g.fillStyle = 'rgba(0,0,0,0.25)'; for (let y = y0; y < y0 + ch; y += 3) g.fillRect(x0, y, cw, 0.6); }
    g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(x0 + 2, y0 + 2, 6, ch - 4); g.fillRect(x0 + cw - 8, y0 + 2, 6, ch - 4);
    g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(x0 + 8, y0 + 2, 1.5, ch - 4); g.fillRect(x0 + cw - 9.5, y0 + 2, 1.5, ch - 4);
    g.fillStyle = '#26221e'; g.fillRect(x0, y0, cw, 4); g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(x0, y0 + 4, cw, 1);
    // sign band: painted panel with border, drop-shadowed lettering; some are box signs that glow
    const sx = x0 + 10, sy = y0 + 7, sw = cw - 20, sh = 32;
    const sgr = g.createLinearGradient(0, sy, 0, sy + sh); sgr.addColorStop(0, bg); sgr.addColorStop(1, shade(bg, -0.25));
    g.fillStyle = sgr; g.fillRect(sx, sy, sw, sh);
    g.strokeStyle = shade(fg, -0.1); g.lineWidth = 1.5; g.strokeRect(sx + 2.5, sy + 2.5, sw - 5, sh - 5);
    g.font = `700 ${name.length > 11 ? 21 : 26}px Oswald, Impact, sans-serif`; m.font = g.font;
    g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillText(name, x0 + cw / 2 + 1.5, sy + sh / 2 + 1.5);
    g.fillStyle = fg; g.fillText(name, x0 + cw / 2, sy + sh / 2);
    const boxSign = R() < 0.55;
    m.fillStyle = boxSign ? '#2a2a2a' : '#000'; m.fillRect(sx, sy, sw, sh);
    m.fillStyle = '#fff'; m.fillText(name, x0 + cw / 2, sy + sh / 2);
    // grime under the sign
    g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(sx, sy + sh, sw, 3);
    const gated = (era !== 1995 && idx % 5 === 3) || R() < (ERA_GATED[era] ?? 0.15);
    const wy = y0 + 44, wh = ch - 46, bulk = 12; // display window over a kick-plate bulkhead
    if (gated) { // roll-down security gate, tagged, padlocked
      const gg = g.createLinearGradient(0, wy, 0, wy + wh); gg.addColorStop(0, '#9a9c9c'); gg.addColorStop(1, '#6e7070');
      g.fillStyle = gg; g.fillRect(x0 + 10, wy, cw - 20, wh);
      for (let y = wy; y < wy + wh; y += 3.2) { g.fillStyle = 'rgba(0,0,0,0.28)'; g.fillRect(x0 + 10, y, cw - 20, 1.1); g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(x0 + 10, y + 1.2, cw - 20, 0.6); }
      g.fillStyle = 'rgba(80,50,20,0.25)'; for (let k = 0; k < 6; k++) g.fillRect(x0 + rr(12, cw - 30), wy + rr(0, wh - 20), rr(2, 5), rr(10, 30)); // rust runs
      graffitiTag(g, x0 + 18, wy + 8, cw - 36, wh - 18);
      g.fillStyle = '#3a3a3a'; g.fillRect(x0 + 10, wy + wh - 5, cw - 20, 5);
      g.fillStyle = '#c9a227'; g.fillRect(x0 + cw / 2 - 4, wy + wh - 9, 8, 7);
    } else {
      const gx = x0 + 10, gw = cw - 20, gh = wh - bulk;
      // interior: back wall, lit ceiling, shelving rows with goods
      const ig = g.createLinearGradient(0, wy, 0, wy + gh); ig.addColorStop(0, '#6a6458'); ig.addColorStop(0.5, '#3a352e'); ig.addColorStop(1, '#1e1b18');
      g.fillStyle = ig; g.fillRect(gx, wy, gw, gh);
      for (let k = 0; k < 4; k++) { g.fillStyle = 'rgba(255,250,220,0.5)'; g.fillRect(gx + 8 + k * gw / 4, wy + 2, gw / 4 - 16, 2); } // fluorescent tubes
      g.fillStyle = 'rgba(20,16,12,0.55)'; g.fillRect(gx, wy + gh * 0.62, gw, gh * 0.38); // counter / displays in front
      for (let row = 0; row < 5; row++) { // back-wall shelving, small goods
        const rh = (gh * 0.62 - 8) / 5, ry = wy + 6 + row * rh;
        g.fillStyle = '#2a2622'; g.fillRect(gx + 4, ry + rh - 1.5, gw - 8, 1.2);
        for (let x = gx + 6; x < gx + gw - 8; x += rr(2.2, 4.2)) { g.fillStyle = `hsl(${rr(0, 360) | 0},${rr(10, 45) | 0}%,${rr(22, 52) | 0}%)`; const hh = rr(rh * 0.35, rh * 0.8); g.fillRect(x, ry + rh - 1.5 - hh, rr(1.4, 3.2), hh); }
      }
      for (let k = 0; k < 6; k++) { g.fillStyle = `hsl(${rr(0, 360) | 0},${rr(15, 50) | 0}%,${rr(25, 50) | 0}%)`; g.fillRect(gx + rr(4, gw - 20), wy + gh * 0.62 - rr(3, 9), rr(6, 14), rr(3, 9)); } // window display
      m.drawImage(c, gx * texK, wy * texK, gw * texK, gh * texK, gx, wy, gw, gh); // lit interior glows in its own colours
      m.fillStyle = 'rgba(255,214,150,0.22)'; m.fillRect(gx, wy, gw, gh);
      // glass: sky/street reflection streaks
      g.save(); g.beginPath(); g.rect(gx, wy, gw, gh); g.clip();
      for (let k = 0; k < 5; k++) { const x = gx + rr(-40, gw); g.fillStyle = `rgba(200,215,230,${rr(0.06, 0.16)})`; g.beginPath(); g.moveTo(x, wy); g.lineTo(x + rr(18, 40), wy); g.lineTo(x + rr(-10, 10), wy + gh); g.lineTo(x - rr(15, 35), wy + gh); g.fill(); }
      g.restore();
      // emissive: interior glows at night
      // door (glass, push bar) in a bay, mullions
      const dx = x0 + cw * (R() < 0.5 ? 0.12 : 0.62), dw = cw * 0.17;
      g.fillStyle = '#1a1714'; g.fillRect(dx - 2, wy - 1, dw + 4, wh + 1);
      g.fillStyle = '#2e3a40'; g.fillRect(dx + 3, wy + 4, dw - 6, wh - 18);
      g.fillStyle = 'rgba(200,215,230,0.12)'; g.fillRect(dx + 5, wy + 6, (dw - 10) * 0.4, wh - 22);
      g.fillStyle = '#b0b0a8'; g.fillRect(dx + 4, wy + wh * 0.55, dw - 8, 2.5);
      m.fillStyle = '#4a3418'; m.fillRect(dx + 3, wy + 4, dw - 6, wh - 18);
      g.fillStyle = '#8a8a84'; for (const fx of [gx, gx + gw - 2.5]) g.fillRect(fx, wy, 2.5, gh);
      g.fillRect(gx, wy, gw, 2); g.fillRect(gx, wy + gh - 2, gw, 2);
      g.fillRect(gx + gw * 0.5 - 1, wy, 2, gh);
      // bulkhead
      g.fillStyle = iron ? '#2a2420' : '#4a4038'; g.fillRect(gx, wy + gh, gw, bulk);
      g.fillStyle = 'rgba(255,255,255,0.1)'; g.fillRect(gx, wy + gh, gw, 1);
      // window posters / stickers
      const P = POSTERS[era] || POSTERS[1985];
      for (let k = 0; k < 2 + ((R() * 2) | 0); k++) {
        const px = gx + 8 + k * 46 + rr(0, 10), py = wy + 6 + rr(0, 10), pw = 38, ph = 16;
        if (px + pw > dx - 2 && px < dx + dw + 2) continue;
        g.fillStyle = ['#fff6a0', '#ffffff', '#ffcf40', '#ff6060'][(R() * 4) | 0]; g.fillRect(px, py, pw, ph);
        g.fillStyle = '#b01818'; g.font = 'bold 7px Oswald, sans-serif'; g.fillText(P[(R() * P.length) | 0], px + pw / 2, py + ph / 2);
        m.fillStyle = '#806040'; m.fillRect(px, py, pw, ph);
      }
      if (R() < 0.6) { g.fillStyle = '#e0263a'; g.font = 'bold 10px Oswald, sans-serif'; g.fillText('OPEN', gx + gw - 22, wy + gh - 10); m.fillStyle = '#fff'; m.font = g.font; m.fillText('OPEN', gx + gw - 22, wy + gh - 10); }
    }
  });
  return { map: tex(c, true, false), emis: tex(mc, true, false) };
}
function shade(hex, k) { const c = new THREE.Color(hex); c.offsetHSL(0, 0, k * 0.5); return '#' + c.getHexString(); }

export function graffitiTag(g, x, y, w, h) {
  const words = ['SKEME', 'DONDI', 'ZEPHYR', 'KASE2', 'NOC', 'SEEN', 'LADY', 'IZ', 'CRASH', 'DAZE', 'RAMMEL', 'FUTURA', 'TKID', 'BLADE', 'KOOL', 'ZORRO', 'NYC', 'TOXIC', 'RIP'];
  const word = words[(R() * words.length) | 0];
  g.save();
  g.translate(x + w / 2, y + h / 2);
  g.rotate(rr(-0.15, 0.15));
  const fs = Math.min(h * 0.75, (w / word.length) * 1.5);
  g.font = `${fs}px Bungee, Impact, sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const hue = rr(0, 360);
  g.lineJoin = 'round';
  g.lineWidth = fs * 0.22; g.strokeStyle = '#111'; g.strokeText(word, 0, 0);
  g.lineWidth = fs * 0.1; g.strokeStyle = `hsl(${(hue + 180) % 360},90%,60%)`; g.strokeText(word, 0, 0);
  const gr = g.createLinearGradient(0, -fs / 2, 0, fs / 2);
  gr.addColorStop(0, `hsl(${hue},95%,65%)`); gr.addColorStop(1, `hsl(${(hue + 40) % 360},95%,45%)`);
  g.fillStyle = gr; g.fillText(word, 0, 0);
  // drips
  g.fillStyle = `hsl(${hue},90%,50%)`;
  for (let i = 0; i < 6; i++) g.fillRect(rr(-w * 0.4, w * 0.4), fs * 0.3, 2, rr(4, h * 0.4));
  g.restore();
}
function graffitiAtlas() {
  const W = 1024, H = 512;
  const [c, g] = canvas(W, H);
  g.clearRect(0, 0, W, H);
  for (let i = 0; i < 8; i++) {
    const x = (i % 4) * 256, y = ((i / 4) | 0) * 256;
    if (i % 3 === 2) { // scribble tags
      g.strokeStyle = ['#111', '#e11', '#13d', '#fff', '#2b2'][(R() * 5) | 0];
      g.lineWidth = rr(3, 6); g.lineCap = 'round';
      for (let t = 0; t < 3; t++) {
        g.beginPath();
        let px = x + 20, py = y + 70 + t * 55;
        g.moveTo(px, py);
        for (let k = 0; k < 14; k++) { px += rr(8, 18); g.quadraticCurveTo(px - 6, py + rr(-40, 40), px, py + rr(-12, 12)); }
        g.stroke();
      }
    } else graffitiTag(g, x + 8, y + 40, 240, 170);
  }
  const t = tex(c, true, false);
  return t;
}

function asphalt() {
  const S = 512;
  const [c, g] = canvas(S, S);
  g.fillStyle = '#3a3a3c'; g.fillRect(0, 0, S, S);
  speckle(g, S, S, 30000, ['#222', '#555', '#4a4844', '#2c2c2c'], 1, 2, 0.2, 0.6);
  for (let i = 0; i < 10; i++) { // patches
    g.fillStyle = `rgba(${R() < 0.5 ? '25,25,27' : '70,68,64'},${rr(0.2, 0.5)})`;
    g.fillRect(rr(0, S), rr(0, S), rr(30, 140), rr(20, 90));
  }
  g.strokeStyle = 'rgba(15,15,15,0.7)'; g.lineWidth = 1.5; // cracks
  for (let i = 0; i < 18; i++) {
    g.beginPath(); let x = rr(0, S), y = rr(0, S); g.moveTo(x, y);
    for (let k = 0; k < 8; k++) { x += rr(-20, 20); y += rr(-20, 20); g.lineTo(x, y); }
    g.stroke();
  }
  for (let i = 0; i < 12; i++) { // oil stains
    const x = rr(0, S), y = rr(0, S), r = rr(8, 30);
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(10,10,12,0.5)'); gr.addColorStop(1, 'rgba(10,10,12,0)');
    g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  return tex(c);
}
function sidewalk() {
  const S = 256;
  const [c, g] = canvas(S, S);
  g.fillStyle = '#8f8b84'; g.fillRect(0, 0, S, S);
  speckle(g, S, S, 6000, ['#666', '#aaa', '#7a756c'], 1, 2, 0.1, 0.4);
  g.strokeStyle = 'rgba(40,38,35,0.6)'; g.lineWidth = 2;
  for (let k = 0; k <= 2; k++) { g.beginPath(); g.moveTo(k * 128, 0); g.lineTo(k * 128, S); g.stroke(); g.beginPath(); g.moveTo(0, k * 128); g.lineTo(S, k * 128); g.stroke(); }
  for (let i = 0; i < 40; i++) { g.fillStyle = 'rgba(30,30,30,0.5)'; g.beginPath(); g.arc(rr(0, S), rr(0, S), rr(1, 2.5), 0, 7); g.fill(); } // gum
  for (let i = 0; i < 5; i++) {
    const x = rr(0, S), y = rr(0, S), r = rr(10, 30);
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(50,45,35,0.35)'); gr.addColorStop(1, 'rgba(50,45,35,0)');
    g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  return tex(c);
}
function grass() {
  const S = 256;
  const [c, g] = canvas(S, S);
  g.fillStyle = '#3f5a2a'; g.fillRect(0, 0, S, S);
  speckle(g, S, S, 9000, ['#2d4520', '#5a7438', '#6b6b3a', '#4b3a26'], 1, 3, 0.2, 0.6);
  return tex(c);
}
function roof() {
  const S = 256;
  const [c, g] = canvas(S, S);
  g.fillStyle = '#3b3936'; g.fillRect(0, 0, S, S);
  speckle(g, S, S, 6000, ['#222', '#555', '#4a4030'], 1, 3, 0.1, 0.4);
  g.strokeStyle = 'rgba(0,0,0,0.3)';
  for (let y = 0; y < S; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(S, y); g.stroke(); }
  return tex(c);
}
function radial(inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)', S = 128) {
  const [c, g] = canvas(S, S);
  const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  gr.addColorStop(0, inner); gr.addColorStop(0.35, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, outer);
  g.fillStyle = gr; g.fillRect(0, 0, S, S);
  return tex(c, false, false);
}
function smoke() {
  const S = 128;
  const [c, g] = canvas(S, S);
  for (let i = 0; i < 30; i++) {
    const x = S / 2 + rr(-25, 25), y = S / 2 + rr(-25, 25), r = rr(15, 40);
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(255,255,255,0.18)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, S, S);
  }
  return tex(c, false, false);
}
// vertical neon blade signs (8 cells across): dark enamel box, glowing tube letters with a halo; the material
// multiplies by the night factor so letters read unlit by day and blaze (and bloom) after dark
export const NEON_WORDS = [['LIQUORS', '#ff3a3a'], ['BAR', '#ff4fd8'], ['PAWN', '#3ae0ff'], ['HOTEL', '#ff5a2a'], ['DELI', '#7aff6a'], ['DISCO', '#c06aff'], ['RECORDS', '#ffd23a'], ['BODEGA', '#3aff9a'],
  ['PIZZA', '#ff6a2a'], ['LOUNGE', '#ff3ab0'], ['CHINESE', '#ff2a2a'], ['JEWELRY', '#6ad8ff'], ['CAFE', '#ffb03a'], ['POOL', '#3aff6a'], ['SHOES', '#ff4a8a'], ['GRILL', '#ffd84a']];
export const NEON_N = NEON_WORDS.length;
function neonSigns() {
  const W = 128, H = 512, [c, g] = canvas(W * NEON_WORDS.length, H);
  NEON_WORDS.forEach(([w, col], i) => {
    const x0 = i * W;
    g.fillStyle = '#120e10'; g.fillRect(x0, 0, W, H);
    g.strokeStyle = col; g.globalAlpha = 0.55; g.lineWidth = 4; g.strokeRect(x0 + 8, 8, W - 16, H - 16); g.globalAlpha = 1;
    const n = w.length, step = (H - 40) / n, fs = Math.min(84, step * 0.95);
    g.font = `${fs}px Bungee, Impact, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let k = 0; k < n; k++) {
      const y = 20 + step * (k + 0.5);
      g.shadowColor = col; g.shadowBlur = 22; g.fillStyle = col; g.fillText(w[k], x0 + W / 2, y);
      g.shadowBlur = 0; g.fillStyle = '#fff6f0'; g.globalAlpha = 0.75; g.fillText(w[k], x0 + W / 2, y); g.globalAlpha = 1;
    }
  });
  return tex(c, false, false);
}
function textTex(lines, w, h, bg, fg, font) {
  const [c, g] = canvas(w, h);
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.fillStyle = fg; g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
  lines.forEach((l, i) => g.fillText(l, w / 2, h * (i + 1) / (lines.length + 1)));
  return tex(c, true, false);
}
const ERA_ADS = {
  1975: [
    ['NOVA COLA', "IT'S THE REAL ONE", '#c4161c', '#fff'], ['DISCO 2000', 'DANCE TILL DAWN', '#1a0f2e', '#ffb0ff'],
    ['BIG APPLE', 'BURGERS 39¢', '#f5c400', '#b00'], ['HOTEL ROYALE', 'COLOR TV IN EVERY ROOM', '#1a0f2e', '#ff4fd8'],
    ['GOTHAM GIN', 'THE SMOOTH ONE', '#0d3b25', '#f2e6b3'], ['KODAMAX', 'INSTAMATIC FILM', '#ffd400', '#c00'],
    ['WRXX 66 AM', 'TOP 40 ALL DAY', '#000', '#ff6a00'], ['SOLARIS', 'CIGARETTES • 55¢', '#e8e2d0', '#a3121b'],
  ],
  1995: [
    ['NOVA COLA', 'ALWAYS COLD', '#c4161c', '#fff'], ['CELLULINK', 'GO WIRELESS', '#0b4a8a', '#ffffff'],
    ['BIG APPLE', 'VALUE MEAL $2.99', '#f5c400', '#b00'], ['NETZONE', 'GET ONLINE TODAY', '#111', '#3fff7a'],
    ['SNEAKZ', 'JUST RUN IT', '#ffffff', '#111'], ['KODAMAX', '1-HOUR PHOTO', '#ffd400', '#c00'],
    ['MEGAPLEX 12', 'NOW SHOWING', '#000', '#ff6a00'], ['HURT? CALL', '1-800-555-LAWS', '#f2f2f2', '#173a8a'],
  ],
};
function billboards(era = 1985) {
  const W = 1024, H = 512;
  const [c, g] = canvas(W, H);
  const ads = ERA_ADS[era] || [
    ['NOVA COLA', 'TASTE THE CITY', '#c4161c', '#fff'], ['CHROMA TV', 'SEE IT ALL', '#0b0b2a', '#5ff'],
    ['BIG APPLE', 'BURGERS 99¢', '#f5c400', '#b00'], ['HOTEL ROYALE', 'VACANCY', '#1a0f2e', '#ff4fd8'],
    ['GOTHAM GIN', 'DRINK RESPONSIBLY', '#0d3b25', '#f2e6b3'], ['KODAMAX', 'FILM • 24 EXP', '#ffd400', '#c00'],
    ['WRXX 101.1', 'ROCK OF THE CITY', '#000', '#ff6a00'], ['SOLARIS', 'CIGARETTES', '#e8e2d0', '#a3121b'],
  ];
  ads.forEach(([a, b, bg, fg], i) => {
    const x = (i % 4) * 256, y = ((i / 4) | 0) * 256;
    g.fillStyle = bg; g.fillRect(x, y, 256, 256);
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '700 46px Oswald, Impact, sans-serif'; g.fillText(a, x + 128, y + 100);
    g.font = '400 24px Oswald, Impact, sans-serif'; g.fillText(b, x + 128, y + 160);
    g.strokeStyle = fg; g.lineWidth = 6; g.strokeRect(x + 10, y + 10, 236, 236);
  });
  return tex(c, true, false);
}

// Per-era signage atlases (storefronts + billboards), built lazily and cached; reseeded per era so they're stable.
const _eraSign = {};
export function eraSignage(era) {
  if (!_eraSign[era]) { const keep = R; R = mulberry32(era * 7 + 3); _eraSign[era] = { store: storefronts(era), billboards: billboards(era) }; R = keep; }
  return _eraSign[era];
}


// ---------------- modelled storefronts (src/world/osmworld.js) ----------------
// Fictional period businesses: [name, sub-line, bg, fg, interior type, lit box sign?]
// interior types: 0 grocery shelves, 1 liquor, 2 pizza/diner counter, 3 clothing racks, 4 barber/salon, 5 electronics/TV, 6 laundromat, 7 bar/lounge
export const SHOP_SIGNS = [
  ["ROSARIO'S PIZZERIA", 'SLICES • HEROES • CALZONES', '#b5121b', '#fff3c4', 2, 1], ['LA CANDELA', 'GROCERY • BODEGA', '#f5d01f', '#c4161c', 0, 1], ['KINGS DISCOUNT', 'EVERYTHING MUST GO', '#1d3f8a', '#ffe36b', 3, 0],
  ['ATLANTIC LIQUORS', 'WINES & SPIRITS', '#13294b', '#ff4f6d', 1, 1], ['DELUXE CLEANERS', 'TAILORING • ONE HOUR', '#e8e4d8', '#1d4f91', 3, 0], ['SUPREME SHOES', 'MEN • WOMEN • CHILDREN', '#2a2a2a', '#f6d23a', 3, 1],
  ['MI TIERRA', 'MEAT • GROCERY • CERVEZA', '#1d6b3a', '#fff', 0, 1], ['ACE PAWN & LOAN', 'WE BUY GOLD', '#5a3d12', '#ffd27a', 5, 1], ['CARIBE RECORDS', 'SALSA • MERENGUE • DISCO', '#200d3d', '#ff5fd2', 5, 1],
  ['EL BOHIO', 'RESTAURANT • COMIDA CRIOLLA', '#8a1a10', '#ffe08a', 2, 1], ['FAMOUS FISH FRY', 'SHRIMP • WHITING • CHIPS', '#0b4a8a', '#fff', 2, 1], ['LUCKY STAR', 'CHINESE KITCHEN • TAKE OUT', '#a3121b', '#ffd400', 2, 1],
  ['PITKIN HARDWARE', 'PAINT • KEYS • PLUMBING', '#0f3b6b', '#fff', 0, 0], ['SUNRISE BAKERY', 'BREAD • CAKES • PASTELITOS', '#f2c6a0', '#7a2a10', 2, 0], ['NEW HOPE PHARMACY', 'PRESCRIPTIONS', '#ffffff', '#1a5a2a', 0, 1],
  ['TOWN CHECK CASHING', 'MONEY ORDERS • FOOD STAMPS', '#f2c230', '#1a1a1a', 5, 1], ['EMPIRE FURNITURE', 'EASY CREDIT • NO MONEY DOWN', '#7a1a1a', '#fff', 3, 0], ['MODERN BRIDAL', 'GOWNS • TUXEDO RENTAL', '#f2e8f0', '#8a1650', 3, 0],
  ['STAR TV REPAIR', 'RCA • ZENITH • SONY', '#2a2a2a', '#ffb347', 5, 0], ["JOE'S BARBER SHOP", 'HAIRCUTS • SHAVES', '#d8e4ee', '#b01818', 4, 0], ['QUISQUEYA TRAVEL', 'SANTO DOMINGO • SAN JUAN', '#1a6aa8', '#ffe36b', 5, 0],
  ['LIBERTY OPTICAL', 'EYES EXAMINED', '#e8e8e0', '#0a3a6a', 5, 0], ['GOLD CHAIN JEWELERS', '14K • 18K • LAYAWAY', '#111', '#e8c040', 5, 1], ["SAM'S MEAT MARKET", 'PORK • CHICKEN • BEEF', '#a81010', '#fff', 0, 0],
  ['BROADWAY DISCOUNT', 'CLOTHING • LINENS', '#3a1a5a', '#ffe36b', 3, 0], ['CUCHIFRITOS', 'ALCAPURRIAS • MORCILLA', '#f0d020', '#b01010', 2, 1], ['WING HING', 'KITCHEN • CHOW MEIN', '#c4161c', '#ffe08a', 2, 1],
  ["THE HOLLOW BAR & GRILL", 'COCKTAILS • DANCING', '#2b0c0c', '#ff3b3b', 7, 1], ['CALLOWAY LOUNGE', 'LIVE MUSIC FRI • SAT', '#120024', '#ff6ad8', 7, 1], ['ESPERANZA BOTANICA', 'VELAS • HIERBAS', '#5a1a7a', '#ffe36b', 0, 0],
  ['FULTON FASHIONS', 'LADIES • JUNIORS', '#e84a8a', '#fff', 3, 1], ['KICKS & MORE', 'SNEAKERS • SWEATS', '#111', '#3ae0ff', 3, 1], ['RIVERA AUTO PARTS', 'MUFFLERS • BRAKES', '#1a1a1a', '#ff8a1a', 0, 0],
  ['EXPRESS LAUNDROMAT', 'WASH • DRY • FOLD', '#d7e4ea', '#1d4f91', 6, 1], ['MAMA LUCIA', 'ITALIAN RESTAURANT', '#1d5a2a', '#fff3c4', 2, 1], ['DOMINO SOCIAL CLUB', 'MEMBERS ONLY', '#1a1a2a', '#ffd23a', 7, 0],
  ['LA PRIMERA', 'PANADERIA • REPOSTERIA', '#f6e8b0', '#a01a1a', 2, 0], ['CITY LINE FURNITURE', 'BEDROOM • LIVING ROOM', '#0a2a5a', '#fff', 3, 0], ["ALBERTO'S SHOE REPAIR", 'HATS CLEANED', '#3b3b3b', '#f6f6f6', 4, 0],
  ["KAY'S BEAUTY SALON", 'PERMS • RELAXERS • NAILS', '#f2a6c8', '#6a1040', 4, 1], ['SUPER 99 CENTS', 'NOTHING OVER 99¢', '#ff2a2a', '#ffe000', 0, 1], ['GAMEROOM', 'PAC • GALAGA • PINBALL', '#060624', '#4ff0ff', 5, 1],
  ['DISCO FEVER', 'RECORDS • TAPES • 12"', '#1a0030', '#ff2bd6', 5, 1], ['PLAZA VARIETY', 'TOYS • GIFTS • CARDS', '#ffd23a', '#1a3a8a', 0, 0], ['UNIVERSAL ELECTRONICS', 'STEREO • VCR • RADIO', '#111', '#5fd3ff', 5, 1],
  ['NEW LOTS MARKET', 'SUPERMARKET', '#c4161c', '#fff', 0, 1], ['TROPICAL ICES', 'COCO • MANGO • CHERRY', '#2ab0c0', '#fff', 2, 0], ["CHARLIE'S CANDY STORE", 'NEWSPAPERS • EGG CREAMS', '#f2f2e8', '#1a5a1a', 0, 0],
  ['HOT BAGELS', 'OPEN 24 HOURS', '#7a3a10', '#ffe08a', 2, 1], ["MIKE'S HERO SHOP", 'COLD CUTS • SALADS', '#1a5a1a', '#ffe36b', 2, 0], ['VIDEO WORLD', 'BETA • VHS • RENTALS', '#002b6b', '#ffcc00', 5, 1],
  ['BARGAIN TOWN', 'CLOSEOUTS', '#ff8a1a', '#1a1a1a', 3, 0], ['STAR LIQUORS', 'COLD BEER', '#0a1a3a', '#ffd23a', 1, 1], ['JUSTICE BAIL BONDS', '24 HRS • SE HABLA ESPAÑOL', '#f2f2f2', '#1a1a1a', 5, 0],
  ['ORTIZ INSURANCE', 'AUTO • HOME • NOTARY', '#e8e8e0', '#1a3a7a', 5, 0], ['DR. LEVINE D.D.S.', 'DENTIST', '#f4f4f0', '#1a3a6a', 5, 0], ['NUMBER 1 CHINESE', 'FREE DELIVERY', '#ffd400', '#c4161c', 2, 1],
  ['ROYAL PALACE', 'BILLIARDS • 2ND FL', '#0a3a1a', '#7aff6a', 7, 1], ['FANTASIA FABRICS', 'REMNANTS • NOTIONS', '#8a3a8a', '#fff', 3, 0], ['GOLDEN HANGER', 'MENSWEAR • SUITS', '#1a1a1a', '#e8c040', 3, 0],
  ['NEW YORK FRIED CHICKEN', 'BUCKETS • BISCUITS', '#c4161c', '#fff', 2, 1], ['LUIGI SHOE STORE', 'ITALIAN LEATHER', '#3a2416', '#f6e3c0', 3, 0], ['SUNSHINE LAUNDRY', 'COIN OP', '#ffe36b', '#1d4f91', 6, 0],
  ['EL CONQUISTADOR', 'BAR • RESTAURANT', '#3a0a0a', '#ffd23a', 7, 1],
];
export const SIGN_COLS = 4, SIGN_ROWS = 16;
function shopSigns() { // 4 x 16 painted / box signs, 256 x 64 each; emissive marks back-lit box signs
  const cw = 256, ch = 64, [c, g] = canvasK(cw * SIGN_COLS, ch * SIGN_ROWS), [mc, m] = canvasK(cw * SIGN_COLS, ch * SIGN_ROWS);
  m.fillStyle = '#000'; m.fillRect(0, 0, cw * SIGN_COLS, ch * SIGN_ROWS);
  g.textAlign = m.textAlign = 'center'; g.textBaseline = m.textBaseline = 'middle';
  SHOP_SIGNS.forEach(([name, sub, bg, fg, , lit], i) => {
    const x0 = (i % SIGN_COLS) * cw, y0 = Math.floor(i / SIGN_COLS) * ch;
    const gr = g.createLinearGradient(0, y0, 0, y0 + ch); gr.addColorStop(0, shade(bg, 0.12)); gr.addColorStop(1, shade(bg, -0.2));
    g.fillStyle = gr; g.fillRect(x0, y0, cw, ch);
    g.strokeStyle = shade(fg, -0.15); g.lineWidth = 2; g.strokeRect(x0 + 3, y0 + 3, cw - 6, ch - 6);
    let fs = 30; g.font = `700 ${fs}px Oswald, Impact, sans-serif`; while (g.measureText(name).width > cw - 22 && fs > 14) { fs--; g.font = `700 ${fs}px Oswald, Impact, sans-serif`; }
    g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillText(name, x0 + cw / 2 + 1.5, y0 + 24 + 1.5);
    g.fillStyle = fg; g.fillText(name, x0 + cw / 2, y0 + 24);
    g.font = '600 11px Oswald, sans-serif'; g.fillStyle = shade(fg, -0.05); g.fillText(sub, x0 + cw / 2, y0 + 50);
    if (R() < 0.5) { g.fillStyle = 'rgba(30,20,10,0.25)'; for (let k = 0; k < 6; k++) g.fillRect(x0 + rr(0, cw), y0 + rr(ch * 0.6, ch), rr(2, 6), rr(4, 14)); } // rust/grime
    if (lit) { m.fillStyle = shade(bg, -0.1); m.fillRect(x0, y0, cw, ch); m.font = `700 ${fs}px Oswald, Impact, sans-serif`; m.fillStyle = fg; m.fillText(name, x0 + cw / 2, y0 + 24); m.font = '600 11px Oswald, sans-serif'; m.fillText(sub, x0 + cw / 2, y0 + 50); }
    else { m.fillStyle = 'rgba(255,220,170,0.08)'; m.fillRect(x0, y0, cw, ch); }
  });
  return { map: tex(c, true, false), emis: tex(mc, true, false) };
}
function goods(g, x, y, w, h, sat = 45, lmin = 25, lmax = 60, minW = 2, maxW = 5) { for (let px = x; px < x + w - 2; px += rr(minW, maxW) + 0.6) { const hh = rr(h * 0.45, h * 0.95); g.fillStyle = `hsl(${rr(0, 360) | 0},${rr(15, sat) | 0}%,${rr(lmin, lmax) | 0}%)`; g.fillRect(px, y + h - hh, rr(minW, maxW), hh); } }
function interiors() { // 4 x 2 back-wall paintings (256 x 256): shop interiors seen through the glass
  const S = 256, [c, g] = canvasK(S * 4, S * 2);
  for (let t = 0; t < 8; t++) {
    const x0 = (t % 4) * S, y0 = Math.floor(t / 4) * S;
    const wall = ['#d8d0b8', '#2a2018', '#e8dcc0', '#c8c0b8', '#d8e4e8', '#3a3a40', '#e0e8ec', '#3a1a18'][t];
    const wg = g.createLinearGradient(0, y0, 0, y0 + S); wg.addColorStop(0, shade(wall, 0.15)); wg.addColorStop(1, shade(wall, -0.25)); g.fillStyle = wg; g.fillRect(x0, y0, S, S);
    g.fillStyle = 'rgba(255,250,225,0.9)'; for (let k = 0; k < 3; k++) g.fillRect(x0 + 20 + k * 80, y0 + 6, 56, 4); // fluorescent tubes
    if (t === 0 || t === 1) { // shelving
      for (let row = 0; row < 6; row++) { const ry = y0 + 24 + row * 30; g.fillStyle = t ? '#3a2a1a' : '#8a8a84'; g.fillRect(x0 + 6, ry + 26, S - 12, 3); goods(g, x0 + 8, ry + 2, S - 16, 24, t ? 70 : 55, t ? 20 : 30, t ? 55 : 65, t ? 2 : 3, t ? 3.5 : 7); }
      g.fillStyle = t ? '#4a3018' : '#9a9a90'; g.fillRect(x0, y0 + 196, S, 60); g.fillStyle = 'rgba(255,255,255,0.15)'; g.fillRect(x0, y0 + 196, S, 3); // counter
      g.fillStyle = '#d8d0c0'; g.fillRect(x0 + 150, y0 + 176, 40, 22); g.fillStyle = '#222'; g.fillRect(x0 + 154, y0 + 180, 32, 10); // register
      goods(g, x0 + 10, y0 + 176, 120, 20, 70, 35, 65, 4, 8);
    } else if (t === 2 || t === 7) { // counter, menu board, stools / bar with bottles + mirror
      if (t === 2) { g.fillStyle = '#1a1a1a'; g.fillRect(x0 + 20, y0 + 22, S - 40, 70); g.fillStyle = '#fff6d0'; g.font = '700 9px Oswald, sans-serif'; for (let k = 0; k < 12; k++) g.fillRect(x0 + 28 + (k % 3) * 70, y0 + 30 + ((k / 3) | 0) * 15, rr(30, 55), 4);
        g.fillStyle = '#c8c8c0'; g.fillRect(x0 + 10, y0 + 110, S - 20, 40); g.fillStyle = '#b87a3a'; for (let k = 0; k < 4; k++) { g.beginPath(); g.ellipse(x0 + 40 + k * 56, y0 + 125, 22, 8, 0, 0, 7); g.fill(); } }
      else { g.fillStyle = 'rgba(200,210,230,0.35)'; g.fillRect(x0 + 16, y0 + 30, S - 32, 70); for (let row = 0; row < 3; row++) { g.fillStyle = '#2a1a10'; g.fillRect(x0 + 16, y0 + 56 + row * 24, S - 32, 2); goods(g, x0 + 18, y0 + 36 + row * 24, S - 36, 20, 80, 30, 60, 2, 4); }
        g.fillStyle = '#ff3ab0'; g.globalAlpha = 0.8; g.font = '700 20px Bungee, sans-serif'; g.fillText ? g.fillText('', 0, 0) : 0; g.globalAlpha = 1; }
      g.fillStyle = t === 2 ? '#8a2a1a' : '#4a2a14'; g.fillRect(x0, y0 + 160, S, 96); g.fillStyle = 'rgba(255,255,255,0.2)'; g.fillRect(x0, y0 + 160, S, 4);
      for (let k = 0; k < 5; k++) { g.fillStyle = '#c0c0c8'; g.fillRect(x0 + 24 + k * 48, y0 + 200, 3, 56); g.fillStyle = t === 2 ? '#c4161c' : '#2a1a3a'; g.beginPath(); g.ellipse(x0 + 25 + k * 48, y0 + 198, 14, 5, 0, 0, 7); g.fill(); }
    } else if (t === 3) { // clothing racks + mannequins
      for (let r2 = 0; r2 < 2; r2++) { const ry = y0 + 40 + r2 * 90; g.fillStyle = '#888'; g.fillRect(x0 + 10, ry, S - 20, 3); for (let px = x0 + 14; px < x0 + S - 16; px += rr(6, 10)) { g.fillStyle = `hsl(${rr(0, 360) | 0},${rr(30, 70) | 0}%,${rr(25, 60) | 0}%)`; g.fillRect(px, ry + 3, rr(6, 9), rr(40, 70)); } }
      for (const mx of [60, 196]) { g.fillStyle = '#e8dcd0'; g.beginPath(); g.arc(x0 + mx, y0 + 150, 10, 0, 7); g.fill(); g.fillStyle = `hsl(${rr(0, 360) | 0},60%,45%)`; g.fillRect(x0 + mx - 16, y0 + 160, 32, 60); g.fillStyle = '#2a2a3a'; g.fillRect(x0 + mx - 12, y0 + 220, 24, 36); }
    } else if (t === 4) { // barber/salon: mirrors, chairs, pole
      g.fillStyle = 'rgba(200,220,235,0.6)'; for (let k = 0; k < 3; k++) g.fillRect(x0 + 16 + k * 80, y0 + 40, 64, 80);
      g.fillStyle = '#e8e0d0'; g.fillRect(x0, y0 + 124, S, 10);
      for (let k = 0; k < 3; k++) { g.fillStyle = '#8a1a1a'; g.fillRect(x0 + 26 + k * 80, y0 + 150, 44, 50); g.fillStyle = '#c0c0c8'; g.fillRect(x0 + 44 + k * 80, y0 + 200, 8, 40); }
      g.fillStyle = '#b8b0a0'; for (let k = 0; k < 8; k++) g.fillRect(x0 + k * 32, y0 + 240, 16, 16);
    } else if (t === 5) { // electronics / pawn: glass cases, TVs, stereo stacks, guitars
      for (let k = 0; k < 6; k++) { const tx = x0 + 14 + (k % 3) * 80, ty = y0 + 26 + ((k / 3) | 0) * 62; g.fillStyle = '#2a2622'; g.fillRect(tx, ty, 66, 52); g.fillStyle = `hsl(${rr(180, 260) | 0},40%,${rr(30, 60) | 0}%)`; g.fillRect(tx + 6, ty + 6, 44, 36); g.fillStyle = '#888'; g.fillRect(tx + 54, ty + 10, 6, 6); }
      g.fillStyle = 'rgba(190,210,220,0.45)'; g.fillRect(x0 + 6, y0 + 170, S - 12, 50); g.fillStyle = '#d8c060'; for (let k = 0; k < 20; k++) g.fillRect(x0 + rr(12, S - 20), y0 + rr(180, 210), rr(4, 10), 3);
      g.fillStyle = '#3a2a1a'; g.fillRect(x0, y0 + 220, S, 36);
    } else if (t === 6) { // laundromat: rows of machines
      for (let k = 0; k < 5; k++) { const mx = x0 + 8 + k * 50; g.fillStyle = '#e8ecee'; g.fillRect(mx, y0 + 120, 44, 110); g.fillStyle = '#2a3a4a'; g.beginPath(); g.arc(mx + 22, y0 + 160, 15, 0, 7); g.fill(); g.fillStyle = 'rgba(160,200,230,0.6)'; g.beginPath(); g.arc(mx + 22, y0 + 160, 11, 0, 7); g.fill(); g.fillStyle = '#c8ccd0'; g.fillRect(mx, y0 + 40, 44, 74); g.fillStyle = '#2a2a2a'; g.beginPath(); g.arc(mx + 22, y0 + 76, 13, 0, 7); g.fill(); }
      g.fillStyle = '#8a8a80'; g.fillRect(x0, y0 + 232, S, 24);
    }
    // floor + vignette for depth
    const fv = g.createLinearGradient(0, y0 + S * 0.6, 0, y0 + S); fv.addColorStop(0, 'rgba(0,0,0,0)'); fv.addColorStop(1, 'rgba(0,0,0,0.45)'); g.fillStyle = fv; g.fillRect(x0, y0, S, S);
    const sv = g.createLinearGradient(x0, 0, x0 + S, 0); sv.addColorStop(0, 'rgba(0,0,0,0.35)'); sv.addColorStop(0.15, 'rgba(0,0,0,0)'); sv.addColorStop(0.85, 'rgba(0,0,0,0)'); sv.addColorStop(1, 'rgba(0,0,0,0.35)'); g.fillStyle = sv; g.fillRect(x0, y0, S, S);
  }
  return tex(c, true, false);
}
function gates() { // 4 roll-down security gates (256 x 256): corrugated steel, rust, tags, padlock
  const S = 256, [c, g] = canvasK(S * 4, S);
  for (let k = 0; k < 4; k++) {
    const x0 = k * S, base = ['#9a9c9c', '#8a8c8a', '#a8a49a', '#7a7e80'][k];
    const gg = g.createLinearGradient(0, 0, 0, S); gg.addColorStop(0, shade(base, 0.1)); gg.addColorStop(1, shade(base, -0.2)); g.fillStyle = gg; g.fillRect(x0, 0, S, S);
    for (let y = 0; y < S; y += 5) { g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(x0, y, S, 1.6); g.fillStyle = 'rgba(255,255,255,0.22)'; g.fillRect(x0, y + 2, S, 1); }
    g.fillStyle = 'rgba(90,50,20,0.3)'; for (let r2 = 0; r2 < 10; r2++) g.fillRect(x0 + rr(0, S), rr(0, S - 40), rr(2, 6), rr(10, 50));
    graffitiTag(g, x0 + 14, 30 + rr(0, 30), S - 28, 150);
    if (R() < 0.6) graffitiTag(g, x0 + rr(10, 120), rr(140, 180), 110, 60);
    g.fillStyle = '#3a3a3a'; g.fillRect(x0, S - 10, S, 10); g.fillStyle = '#c9a227'; g.fillRect(x0 + S / 2 - 7, S - 22, 14, 12);
  }
  return tex(c, true, false);
}
export const WIN_NEON = [['OPEN', '#ff2a3a'], ['LOTTO', '#3ae0ff'], ['COLD BEER', '#ffd23a'], ['24 HRS', '#ff4fd8'], ['CHECKS CASHED', '#7aff6a'], ['PIZZA', '#ff8a2a'], ['ICE COLD', '#3a9aff'], ['OPEN', '#ff4fd8']];
function windowNeon() { // 1 x 8 small neon window signs (256 x 64)
  const W = 256, H = 64, [c, g] = canvas(W, H * 8);
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H * 8); g.textAlign = 'center'; g.textBaseline = 'middle';
  WIN_NEON.forEach(([w, col], i) => {
    const y = i * H + H / 2; g.font = `${w.length > 8 ? 26 : 36}px Bungee, Impact, sans-serif`;
    g.strokeStyle = col; g.lineWidth = 3; g.shadowColor = col; g.shadowBlur = 14; g.strokeRect(10, i * H + 8, W - 20, H - 16);
    g.fillStyle = col; g.fillText(w, W / 2, y); g.shadowBlur = 0; g.fillStyle = '#fff4f0'; g.globalAlpha = 0.6; g.fillText(w, W / 2, y); g.globalAlpha = 1;
  });
  return tex(c, false, false);
}
export function buildTextures(seed = 1985) {
  R = mulberry32(seed);
  const T = {};
  T.facades = {};
  for (const s of STYLES) T.facades[s] = facade(s);
  // second brick variants for variety
  T.facades.tenement2 = facade('tenement');
  T.facades.prewar2 = facade('prewar');
  T.store = storefronts();
  T.graffiti = graffitiAtlas();
  T.asphalt = asphalt();
  T.sidewalk = sidewalk();
  T.grass = grass();
  T.roof = roof();
  T.glow = radial();
  T.smoke = smoke();
  T.billboards = billboards();
  T.neonSigns = neonSigns();
  T.shopSigns = shopSigns(); T.interiors = interiors(); T.gates = gates(); T.winNeon = windowNeon();
  T.taxiSign = textTex(['TAXI'], 128, 32, '#f6e7a0', '#222', 'bold 24px Oswald, sans-serif');
  T.policeDoor = textTex(['POLICE'], 256, 64, '#f2f2f2', '#173a8a', '700 40px Oswald, sans-serif');
  T.marquee = textTex(['KUNG FU', 'TRIPLE FEATURE'], 256, 128, '#f6efd0', '#111', '700 34px Oswald, sans-serif');
  return T;
}
