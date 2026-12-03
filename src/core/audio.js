// Procedural WebAudio: gunshots, sirens, engine, horns, punches, screams, radio squelch, city ambience.
export class Audio {
  constructor() { this.ctx = null; this.listener = { x: 0, z: 0, yaw: 0 }; this.volume = 0.8; this.sirens = []; }
  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const c = this.ctx = new AC();
    this.master = c.createGain(); this.master.gain.value = this.volume; this.master.connect(c.destination);
    const comp = c.createDynamicsCompressor(); comp.connect(this.master); this.out = comp;
    // noise buffers
    const n = c.sampleRate * 2;
    this.white = c.createBuffer(1, n, c.sampleRate);
    const d = this.white.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    this.brown = c.createBuffer(1, n, c.sampleRate);
    const b = this.brown.getChannelData(0); let last = 0;
    for (let i = 0; i < n; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; b[i] = last * 3.5; }
    this.startAmbience();
    this.startEngine();
    for (let i = 0; i < 2; i++) this.sirens.push(this.makeSiren());
  }
  resume() { this.ctx?.resume(); }
  setVolume(v) { this.volume = v; if (this.master) this.master.gain.value = v; }
  spatial(x, z, ref = 30) { // returns [gain, pan]
    const dx = x - this.listener.x, dz = z - this.listener.z;
    const d = Math.hypot(dx, dz);
    const g = 1 / (1 + (d / ref) * (d / ref));
    const ang = Math.atan2(dx, dz) - this.listener.yaw;
    return [g, Math.max(-1, Math.min(1, -Math.sin(ang)))];
  }
  chain(gain, pan) {
    const c = this.ctx, g = c.createGain(); g.gain.value = gain;
    const p = c.createStereoPanner ? c.createStereoPanner() : null;
    if (p) { p.pan.value = pan; g.connect(p); p.connect(this.out); } else g.connect(this.out);
    return g;
  }
  noise(buf = this.white) { const s = this.ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.loopStart = Math.random(); return s; }
  gunshot(x, z, loud = 1) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime;
    const [g, p] = this.spatial(x, z, 60); if (g < 0.01) return;
    const out = this.chain(g * loud, p);
    const s = this.noise(); const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(6000, t); f.frequency.exponentialRampToValueAtTime(300, t + 0.25);
    const e = c.createGain(); e.gain.setValueAtTime(1.2, t); e.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    s.connect(f); f.connect(e); e.connect(out); s.start(t); s.stop(t + 0.4);
    const o = c.createOscillator(); o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.15);
    const oe = c.createGain(); oe.gain.setValueAtTime(1.0, t); oe.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    o.connect(oe); oe.connect(out); o.start(t); o.stop(t + 0.25);
    // urban echo tail
    const s2 = this.noise(); const f2 = c.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = 500;
    const e2 = c.createGain(); e2.gain.setValueAtTime(0.0001, t); e2.gain.linearRampToValueAtTime(0.25, t + 0.12); e2.gain.exponentialRampToValueAtTime(0.001, t + 1.2);
    s2.connect(f2); f2.connect(e2); e2.connect(out); s2.start(t); s2.stop(t + 1.3);
  }
  punch(x, z) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime; const [g, p] = this.spatial(x, z, 15);
    const out = this.chain(g, p);
    const o = c.createOscillator(); o.frequency.setValueAtTime(180, t); o.frequency.exponentialRampToValueAtTime(50, t + 0.1);
    const e = c.createGain(); e.gain.setValueAtTime(0.9, t); e.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    o.connect(e); e.connect(out); o.start(t); o.stop(t + 0.2);
    const s = this.noise(); const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1500;
    const e2 = c.createGain(); e2.gain.setValueAtTime(0.6, t); e2.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    s.connect(f); f.connect(e2); e2.connect(out); s.start(t); s.stop(t + 0.1);
  }
  crash(x, z, k = 1) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime; const [g, p] = this.spatial(x, z, 40);
    const out = this.chain(g * Math.min(1.5, k), p);
    const s = this.noise(); const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(3000, t); f.frequency.exponentialRampToValueAtTime(200, t + 0.5);
    const e = c.createGain(); e.gain.setValueAtTime(1, t); e.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
    s.connect(f); f.connect(e); e.connect(out); s.start(t); s.stop(t + 0.7);
    for (const fr of [310, 467, 733]) { const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = fr * (0.9 + Math.random() * 0.2); const oe = c.createGain(); oe.gain.setValueAtTime(0.12, t); oe.gain.exponentialRampToValueAtTime(0.001, t + 0.5); o.connect(oe); oe.connect(out); o.start(t); o.stop(t + 0.5); }
  }
  honk(x, z, len = 0.4) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime; const [g, p] = this.spatial(x, z, 35); if (g < 0.02) return;
    const out = this.chain(g * 0.35, p);
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1800; f.connect(out);
    for (const fr of [392, 494]) { const o = c.createOscillator(); o.type = 'square'; o.frequency.value = fr; const e = c.createGain(); e.gain.setValueAtTime(0.0001, t); e.gain.linearRampToValueAtTime(0.4, t + 0.02); e.gain.setValueAtTime(0.4, t + len); e.gain.linearRampToValueAtTime(0.0001, t + len + 0.05); o.connect(e); e.connect(f); o.start(t); o.stop(t + len + 0.1); }
  }
  scream(x, z, female = false) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime; const [g, p] = this.spatial(x, z, 25); if (g < 0.03) return;
    const out = this.chain(g * 0.3, p);
    const base = female ? 520 : 300;
    const o = c.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(base, t); o.frequency.linearRampToValueAtTime(base * 1.6, t + 0.15); o.frequency.linearRampToValueAtTime(base * 1.2, t + 0.9);
    const vib = c.createOscillator(); vib.frequency.value = 7; const vg = c.createGain(); vg.gain.value = 18; vib.connect(vg); vg.connect(o.frequency);
    const f1 = c.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = female ? 1100 : 800; f1.Q.value = 4;
    const e = c.createGain(); e.gain.setValueAtTime(0.0001, t); e.gain.linearRampToValueAtTime(0.9, t + 0.05); e.gain.linearRampToValueAtTime(0.0001, t + 1.0);
    o.connect(f1); f1.connect(e); e.connect(out); o.start(t); vib.start(t); o.stop(t + 1.05); vib.stop(t + 1.05);
  }
  alarmBell(x, z, len = 1.6) { // 1970s storefront burglar-alarm bell: clanging square wave, amplitude-modulated
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime; const [g, p] = this.spatial(x, z, 45); if (g < 0.02) return;
    const out = this.chain(g * 0.22, p);
    const o = c.createOscillator(); o.type = 'square'; o.frequency.value = 1180;
    const am = c.createGain(); am.gain.value = 0.5; const lfo = c.createOscillator(); lfo.frequency.value = 21; const lg = c.createGain(); lg.gain.value = 0.5; lfo.connect(lg); lg.connect(am.gain);
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2300; f.Q.value = 2;
    const e = c.createGain(); e.gain.setValueAtTime(0.0001, t); e.gain.linearRampToValueAtTime(1, t + 0.02); e.gain.setValueAtTime(1, t + len); e.gain.linearRampToValueAtTime(0.0001, t + len + 0.08);
    o.connect(am); am.connect(f); f.connect(e); e.connect(out); o.start(t); lfo.start(t); o.stop(t + len + 0.1); lfo.stop(t + len + 0.1);
  }
  radio() {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime;
    const out = this.chain(0.15, 0);
    const s = this.noise(); const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2500; f.Q.value = 0.8;
    const e = c.createGain(); e.gain.setValueAtTime(0.8, t); e.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
    s.connect(f); f.connect(e); e.connect(out); s.start(t); s.stop(t + 0.3);
    const o = c.createOscillator(); o.frequency.value = 1400; const oe = c.createGain(); oe.gain.setValueAtTime(0.0001, t + 0.25); oe.gain.linearRampToValueAtTime(0.3, t + 0.26); oe.gain.linearRampToValueAtTime(0.0001, t + 0.36);
    o.connect(oe); oe.connect(out); o.start(t); o.stop(t + 0.4);
  }
  click(freq = 900) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime; const out = this.chain(0.1, 0);
    const o = c.createOscillator(); o.frequency.value = freq; const e = c.createGain(); e.gain.setValueAtTime(0.5, t); e.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    o.connect(e); e.connect(out); o.start(t); o.stop(t + 0.08);
  }
  makeSiren() {
    const c = this.ctx;
    const o = c.createOscillator(); o.type = 'sawtooth';
    const lfo = c.createOscillator(); lfo.frequency.value = 0.25; const lg = c.createGain(); lg.gain.value = 380;
    lfo.connect(lg); lg.connect(o.frequency); o.frequency.value = 1000;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2400;
    const g = c.createGain(); g.gain.value = 0; const p = c.createStereoPanner ? c.createStereoPanner() : null;
    o.connect(f); f.connect(g); if (p) { g.connect(p); p.connect(this.out); } else g.connect(this.out);
    o.start(); lfo.start();
    return { o, lfo, g, p };
  }
  setSirens(list) { // list of {x,z} sorted by distance; use up to 2 voices
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.sirens.forEach((s, i) => {
      const src = list[i];
      if (!src) { s.g.gain.setTargetAtTime(0, t, 0.2); return; }
      const [g, p] = this.spatial(src.x, src.z, 70);
      s.g.gain.setTargetAtTime(g * 0.09, t, 0.1); if (s.p) s.p.pan.setTargetAtTime(p, t, 0.1);
      s.lfo.frequency.setTargetAtTime(src.yelp ? 3.2 : 0.25, t, 0.3);
      s.lg = s.lg;
    });
  }
  startEngine() {
    const c = this.ctx;
    this.eng = c.createOscillator(); this.eng.type = 'sawtooth'; this.eng.frequency.value = 40;
    this.eng2 = c.createOscillator(); this.eng2.type = 'square'; this.eng2.frequency.value = 20;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 500; this.engF = f;
    this.engG = c.createGain(); this.engG.gain.value = 0;
    const g2 = c.createGain(); g2.gain.value = 0.5;
    this.eng.connect(f); this.eng2.connect(g2); g2.connect(f); f.connect(this.engG); this.engG.connect(this.out);
    this.eng.start(); this.eng2.start();
    // tire squeal
    this.sq = this.noise(); const sf = c.createBiquadFilter(); sf.type = 'bandpass'; sf.frequency.value = 2200; sf.Q.value = 6;
    this.sqG = c.createGain(); this.sqG.gain.value = 0; this.sq.connect(sf); sf.connect(this.sqG); this.sqG.connect(this.out); this.sq.start();
  }
  setEngine(on, rpm, throttle, slip) {
    if (!this.ctx) return; const t = this.ctx.currentTime;
    const f = 30 + rpm * 90;
    this.eng.frequency.setTargetAtTime(f, t, 0.05); this.eng2.frequency.setTargetAtTime(f / 2, t, 0.05);
    this.engF.frequency.setTargetAtTime(300 + throttle * 900 + rpm * 400, t, 0.05);
    this.engG.gain.setTargetAtTime(on ? 0.06 + throttle * 0.06 : 0, t, 0.1);
    this.sqG.gain.setTargetAtTime(on ? Math.min(0.12, Math.max(0, slip - 3) * 0.02) : 0, t, 0.05);
  }
  startAmbience() {
    const c = this.ctx;
    const s = this.noise(this.brown); const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 400;
    this.ambG = c.createGain(); this.ambG.gain.value = 0.18; s.connect(f); f.connect(this.ambG); this.ambG.connect(this.out); s.start();
    const h = this.noise(); const hf = c.createBiquadFilter(); hf.type = 'highpass'; hf.frequency.value = 4000;
    this.hissG = c.createGain(); this.hissG.gain.value = 0; h.connect(hf); hf.connect(this.hissG); this.hissG.connect(this.out); h.start();
    this.trainG = c.createGain(); this.trainG.gain.value = 0;
    const tr = this.noise(this.brown); const tf = c.createBiquadFilter(); tf.type = 'lowpass'; tf.frequency.value = 900; tr.connect(tf); tf.connect(this.trainG); this.trainG.connect(this.out); tr.start();
  }
  thunder(k = 1) { // rolling low rumble with a sharp crack at the front
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime, out = this.chain(0.9 * k, (Math.random() - 0.5) * 0.6);
    const s = this.noise(this.brown); const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(900, t); f.frequency.exponentialRampToValueAtTime(90, t + 3.5);
    const e = c.createGain(); e.gain.setValueAtTime(0.0001, t); e.gain.linearRampToValueAtTime(1.4, t + 0.08); e.gain.exponentialRampToValueAtTime(0.001, t + 4.5);
    s.connect(f); f.connect(e); e.connect(out); s.start(t); s.stop(t + 4.6);
  }
  ambience(dt, { night, steam, train, rain = 0, distantRate = 1 }) {
    if (!this.ctx) return; const t = this.ctx.currentTime;
    this.hissG.gain.setTargetAtTime(steam * 0.05 + rain * 0.09, t, 0.3);
    this.trainG.gain.setTargetAtTime(train * 0.5 * (0.7 + 0.3 * Math.sin(t * 23)), t, 0.05);
    this.ambT = (this.ambT || 0) - dt;
    if (this.ambT < 0) {
      this.ambT = 2 + Math.random() * 6 / distantRate;
      const a = Math.random() * 6.28, d = 80 + Math.random() * 150;
      const x = this.listener.x + Math.cos(a) * d, z = this.listener.z + Math.sin(a) * d;
      const r = Math.random();
      if (r < 0.5) this.honk(x, z, 0.2 + Math.random() * 0.5);
      else if (r < 0.62 && night > 0.5) this.distantSiren(x, z);
      else if (r < 0.7) this.honk(x, z, 0.12);
    }
  }
  distantSiren(x, z) {
    const c = this.ctx, t = c.currentTime; const [g, p] = this.spatial(x, z, 120);
    const out = this.chain(g * 0.05, p);
    const o = c.createOscillator(); o.type = 'triangle';
    o.frequency.setValueAtTime(700, t); for (let k = 0; k < 3; k++) { o.frequency.linearRampToValueAtTime(1300, t + k * 2 + 1); o.frequency.linearRampToValueAtTime(700, t + k * 2 + 2); }
    const e = c.createGain(); e.gain.setValueAtTime(0.0001, t); e.gain.linearRampToValueAtTime(1, t + 1); e.gain.linearRampToValueAtTime(0.0001, t + 6);
    o.connect(e); e.connect(out); o.start(t); o.stop(t + 6.1);
  }
}
