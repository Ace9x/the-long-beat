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
function bricks(g, w, h, base, mortar, bw = 16, bh = 6, vary = 22) {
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
    if (m) { m.fillStyle = '#888'; m.fillRect(x, y, w, bh); }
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
  const [c, g] = canvas(S, S);
  const [mc, m] = canvas(S, S);
  m.fillStyle = '#000'; m.fillRect(0, 0, S, S);
  let cols = 4, rows = 4, mw = 12.8, mh = 12.8;
  switch (styleName) {
    case 'tenement': {
      const base = [[128, 58, 42], [110, 52, 40], [140, 78, 55], [96, 60, 48]][(R() * 4) | 0];
      bricks(g, S, S, base, '#6d6458', 14, 6, 18);
      grime(g, S, S, 0.5);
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
      grime(g, S, S, 0.4);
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
      grime(g, S, S, 0.3);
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
      grime(g, S, S, 0.45);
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
      grime(g, S, S, 0.6);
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
      grime(g, S, S, 0.5);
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
function storefronts(era = 1985) {
  const W = 1024, H = 512, cw = 256, ch = 128;
  const shops = SHOPS.map((s, i) => (ERA_SHOPS[era] || {})[i] || s);
  const [c, g] = canvas(W, H), [mc, m] = canvas(W, H);
  m.fillStyle = '#000'; m.fillRect(0, 0, W, H);
  shops.forEach(([name, bg, fg], idx) => {
    const x0 = (idx % 4) * cw, y0 = ((idx / 4) | 0) * ch;
    // stone surround
    g.fillStyle = '#3c3833'; g.fillRect(x0, y0, cw, ch);
    // sign band
    g.fillStyle = bg; g.fillRect(x0 + 6, y0 + 6, cw - 12, 34);
    g.font = `600 ${name.length > 11 ? 22 : 27}px Oswald, Impact, sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = fg; g.fillText(name, x0 + cw / 2, y0 + 24);
    m.font = g.font; m.textAlign = 'center'; m.textBaseline = 'middle';
    m.fillStyle = '#fff'; m.fillText(name, x0 + cw / 2, y0 + 24);
    m.fillStyle = '#333'; m.fillRect(x0 + 6, y0 + 6, cw - 12, 34);
    m.fillStyle = '#fff'; m.fillText(name, x0 + cw / 2, y0 + 24);
    const gated = (era !== 1995 && idx % 5 === 3) || R() < (ERA_GATED[era] ?? 0.15);
    // display windows
    const wy = y0 + 46, wh = ch - 52;
    if (gated) {
      g.fillStyle = '#8b8d8e'; g.fillRect(x0 + 8, wy, cw - 16, wh);
      g.fillStyle = 'rgba(0,0,0,0.25)';
      for (let y = wy; y < wy + wh; y += 4) g.fillRect(x0 + 8, y, cw - 16, 1.5);
      graffitiTag(g, x0 + 20, wy + 10, cw - 40, wh - 16);
    } else {
      const gr = g.createLinearGradient(0, wy, 0, wy + wh);
      gr.addColorStop(0, '#4a4c4c'); gr.addColorStop(1, '#171717');
      g.fillStyle = gr; g.fillRect(x0 + 8, wy, cw - 16, wh);
      for (let k = 0; k < 14; k++) { // products / silhouettes
        g.fillStyle = `hsl(${rr(0, 360)},${rr(20, 60)}%,${rr(20, 45)}%)`;
        g.fillRect(x0 + rr(14, cw - 30), wy + rr(wh * 0.4, wh - 12), rr(6, 18), rr(6, 22));
      }
      m.fillStyle = '#c9a060'; m.fillRect(x0 + 8, wy, cw - 16, wh);
      g.fillStyle = '#5b5047'; g.fillRect(x0 + cw * 0.42, wy, cw * 0.16, wh); // door
      g.fillStyle = '#2a2622'; g.fillRect(x0 + cw * 0.44, wy + 4, cw * 0.12, wh - 8);
      m.fillStyle = '#5a4020'; m.fillRect(x0 + cw * 0.44, wy + 4, cw * 0.12, wh - 8);
      g.strokeStyle = '#999'; g.lineWidth = 2; g.strokeRect(x0 + 8, wy, cw - 16, wh);
      // stickers / hand-written signs
      g.fillStyle = '#fff6a0'; g.fillRect(x0 + 20, wy + 6, 26, 14);
      g.fillStyle = '#f33'; g.font = 'bold 9px sans-serif'; g.fillText('OPEN', x0 + 33, wy + 13);
    }
  });
  return { map: tex(c, true, false), emis: tex(mc, true, false) };
}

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
  T.taxiSign = textTex(['TAXI'], 128, 32, '#f6e7a0', '#222', 'bold 24px Oswald, sans-serif');
  T.policeDoor = textTex(['POLICE'], 256, 64, '#f2f2f2', '#173a8a', '700 40px Oswald, sans-serif');
  T.marquee = textTex(['KUNG FU', 'TRIPLE FEATURE'], 256, 128, '#f6efd0', '#111', '700 34px Oswald, sans-serif');
  return T;
}
