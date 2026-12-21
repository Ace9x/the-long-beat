// Graphics and gameplay defaults. Kept in its own module so the pause menu can
// import presets without a circular import through game.js.
export const DEFAULTS = { quality: 'high', rain: 'auto', tod: 'auto', weather: 'auto', season: 'auto', ao: true, shadowRes: 2048, postFX: true, bloom: true, grain: true, shadows: true, renderScale: 1, drawDist: 520, traffic: 1, peds: 1, timeScale: 60, fov: 62, mouseSens: 1, invertY: false, volume: 0.8, era: 1985, miniZoom: 1.35 };
// Lean presets for integrated GPUs / 4 GB machines (Intel UHD 610 class). Graphics-only keys; the rest stay at DEFAULTS.
export const QUALITY_PRESETS = {
  low:    { quality: 'low', ao: false, shadowRes: 1024, postFX: false, bloom: false, grain: false, shadows: false, renderScale: 0.65, drawDist: 280, traffic: 0.55, peds: 0.5 },
  medium: { quality: 'medium', ao: false, shadowRes: 1024, postFX: true,  bloom: true, grain: false, shadows: true, renderScale: 0.85, drawDist: 400, traffic: 1.0,  peds: 1.1 },
  high:   { quality: 'high', ao: true, shadowRes: 4096, postFX: true,  bloom: true,  grain: true,  shadows: true,  renderScale: 1,    drawDist: 520, traffic: 1.3,  peds: 1.4 },
};

export function isLowEndGPU() {
  try {
    const mem = navigator.deviceMemory;
    if (mem && mem <= 4) return true;
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '') : '';
    if (/SwiftShader|llvmpipe|Microsoft Basic Render|Softpipe/i.test(renderer)) return true;
    // Older Intel UHD/HD (not Arc / Iris Xe)
    if (/Intel/i.test(renderer) && /UHD|HD Graphics|Intel\(R\) Graphics/i.test(renderer) && !/Arc|Iris Xe|Iris\(TM\) Xe/i.test(renderer)) return true;
    return false;
  } catch {
    return false;
  }
}

function readStoredSettings() {
  try { return JSON.parse(localStorage.getItem('longbeat.settings') || 'null'); }
  catch { return null; }
}

export function initialSettings() {
  const q = (new URLSearchParams(location.search).get('quality') || '').toLowerCase();
  const key = q === 'med' ? 'medium' : (q === 'low' || q === 'medium' || q === 'high') ? q : null;
  const stored = readStoredSettings();
  const autoLow = !key && !stored && isLowEndGPU();
  const preset = key || (autoLow ? 'low' : null);
  const seed = { ...DEFAULTS, ...(preset ? QUALITY_PRESETS[preset] : {}) };
  // settings saved before quality tiers existed: infer the tier from what was stored (a Low machine stays Low)
  if (stored && !stored.quality) {
    stored.quality = !stored.shadows && stored.renderScale <= 0.7 ? 'low' : !stored.shadows ? 'medium' : 'high';
    Object.assign(stored, { ...QUALITY_PRESETS[stored.quality], ...stored });
  }
  return { settings: { ...seed, ...(preset ? {} : (stored || {})) }, autoLow, preset };
}
