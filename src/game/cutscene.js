// Letterboxed camera shots with typewriter captions (slow push-ins, 1985 grammar).
import * as THREE from 'three';
const $ = (id) => document.getElementById(id);
export class Cutscene {
  constructor(game) { this.g = game; this.active = false; }
  play(shots, done) {
    this.shots = shots; this.i = -1; this.done = done; this.active = true; this.t = 0;
    $('letterbox').classList.add('on'); $('hud').classList.add('cine'); this.next();
  }
  next() {
    this.i++;
    const s = this.shots[this.i];
    const cut = $('cut');
    if (!s) return this.finish();
    this.t = 0; s.onStart?.();
    cut.style.display = 'flex';
    cut.querySelector('.title').textContent = s.style === 'title' ? s.text : '';
    cut.querySelector('.stitle').textContent = s.style === 'title' ? s.sub || '' : '';
    cut.querySelector('.type').textContent = '';
    this.g.hud.subtitle('', '');
    this.typed = 0;
    this.from = new THREE.Vector3(...s.cam); this.look = new THREE.Vector3(...s.look);
    this.to = this.from.clone().lerp(this.look, 0.12); // slow push-in
  }
  update(dt, input) {
    if (!this.active) return;
    const s = this.shots[this.i];
    this.t += dt;
    const k = Math.min(1, this.t / s.dur), e = k * k * (3 - 2 * k);
    const cam = this.g.camera;
    cam.position.lerpVectors(this.from, this.to, e); cam.lookAt(this.look);
    cam.fov = 50; cam.updateProjectionMatrix();
    if (s.style !== 'title') {
      this.typed = Math.min(s.text.length, this.typed + dt * 45);
      const txt = s.text.slice(0, Math.floor(this.typed));
      if (s.style === 'sub') { $('cut').querySelector('.type').innerHTML = `<div style="font:15px Oswald;letter-spacing:2px;color:#ffcf6a">${s.speaker || ''}</div>${txt}`; }
      else $('cut').querySelector('.type').innerHTML = (s.speaker ? `<div style="font:15px Oswald;letter-spacing:2px;color:#ffcf6a">${s.speaker}</div>` : '') + txt;
    }
    if (input.hit('Space') || input.hit('Enter')) { if (s.style !== 'title' && this.typed < s.text.length) this.typed = s.text.length; else this.next(); return; }
    if (this.t >= s.dur) this.next();
  }
  finish() {
    this.active = false; $('cut').style.display = 'none'; $('letterbox').classList.remove('on'); $('hud').classList.remove('cine');
    this.g.player.camPos.copy(this.g.camera.position);
    const d = this.done; this.done = null; d?.();
  }
  skipAll() { if (!this.active) return; const d = this.done; this.shots.slice(this.i + 1).forEach(s => s.onStart?.()); this.active = false; $('cut').style.display = 'none'; $('letterbox').classList.remove('on'); $('hud').classList.remove('cine'); this.done = null; d?.(); }
}
