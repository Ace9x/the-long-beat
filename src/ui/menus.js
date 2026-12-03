// Title screen + pause menu (controls, graphics/gameplay settings, era switch, mission restart, teleports).
import * as L from '../world/layout.js';
import { QUALITY_PRESETS } from '../game/settings.js';

const CONTROLS = [
  ['WASD', 'Move / drive'], ['Mouse', 'Orbit camera'], ['Shift', 'Sprint'], ['Space', 'Jump · handbrake in car'],
  ['LMB', 'Punch (sprint+LMB: tackle) · shoot while aiming'], ['RMB', 'Aim .38 revolver'], ['R', 'Reload'], ['X', 'Holster / draw'],
  ['Q', 'Flash badge & shout · siren / Kojak light in car'], ['E (hold)', 'Cuff · frisk · talk · voucher'], ['G', 'Alt choice (pocket / intimidate / take the pad)'],
  ['F', 'Enter / commandeer / exit car'], ['H', 'Hands up (surrender) · horn in car'], ['Esc / P', 'Pause'], ['F1', 'Hide HUD'], ['F3', 'Debug: vision cones'],
];
const PLACES = [
  ['Times Sq / The Deuce', 4, 18], ["Hell's Kitchen", 2, 15], ['Garment District', 5, 22], ['Central Park South', 6, 2],
  ['3rd Ave El', 10, 15], ['West Side Piers', 0, 12], ['Midtown East', 9, 10],
];

export class Menus {
  constructor(game) {
    this.g = game;
    const t = document.createElement('div'); t.id = 'title'; t.className = 'screen';
    t.innerHTML = `<h1>THE LONG BEAT</h1><h2>NEW YORK · <span id="tera">${game.era}</span></h2>
      <div class="eras">${[1975, 1985, 1995].map(e => `<button data-era="${e}" class="${e === game.era ? 'sel' : ''}">${e}</button>`).join('')}</div>
      <div><button class="go" id="go-story">▶ STORY: BUY AND BUST <small>1985</small></button> <button class="go" id="go-numbers">▶ NUMBERS BANK <small>1975</small></button> <button class="go" id="go-free" style="font-size:18px">FREE PATROL</button></div>
      <div class="keys">WASD move · Mouse look · Shift sprint · RMB aim · LMB shoot/punch · Q badge · F car · E cuff/frisk · Esc pause<br>
      An original prototype. NYMP is a fictional police department. Procedural city &amp; audio.<br>
      Desktop keyboard + mouse. On a modest PC, graphics start on LOW — press Esc after you start to raise them.</div>`;
    document.body.appendChild(t);
    t.querySelectorAll('[data-era]').forEach(b => b.onclick = () => { this.g.setEra(+b.dataset.era); t.querySelectorAll('[data-era]').forEach(x => x.classList.toggle('sel', x === b)); t.querySelector('#tera').textContent = b.dataset.era; });
    t.querySelector('#go-story').onclick = () => this.start(true, 'buybust');
    t.querySelector('#go-numbers').onclick = () => this.start(true, 'numbers');
    t.querySelector('#go-free').onclick = () => this.start(false);
    t.style.display = 'flex';
    this.title = t;
    const p = document.createElement('div'); p.id = 'pause'; p.className = 'screen';
    document.body.appendChild(p); this.pause = p;
    document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && this.g.started && !this.g.paused && !this.g.headless) this.togglePause(true); });
  }
  start(story, id) {
    const g = this.g;
    this.title.style.display = 'none';
    g.audio.init(); g.audio.setVolume(g.settings.volume);
    g.started = true; g.paused = false; g.input.wantLock = true;
    { try { g.renderer.domElement.requestPointerLock?.()?.catch?.(() => {}); } catch (e) { void e; } }
    g.player.camPos.copy(g.camera.position);
    if (story) g.mission.start(id);
    else { g.hud.radio('CENTRAL', 'Detective Quiñones, you are 10-8 in Midtown North. Mulcahy wants you at 9th and 45th when you can.', 'info'); g.mission.toBuy?.(); }
  }
  togglePause(force) {
    const g = this.g;
    if (g.paused && force !== true) { this.pause.style.display = 'none'; g.paused = false; { try { g.renderer.domElement.requestPointerLock?.()?.catch?.(() => {}); } catch (e) { void e; } } return; }
    if (g.paused) return;
    g.paused = true; document.exitPointerLock?.(); this.render(); this.pause.style.display = 'flex';
  }
  render() {
    const g = this.g, s = g.settings;
    const slider = (k, label, min, max, step) => `<label>${label}<input type="range" data-k="${k}" min="${min}" max="${max}" step="${step}" value="${s[k]}"></label>`;
    const check = (k, label) => `<label>${label}<input type="checkbox" data-k="${k}" ${s[k] ? 'checked' : ''}></label>`;
    this.pause.innerHTML = `<div class="menu"><h1>PAUSED</h1>
      <div><button id="resume">RESUME</button><button id="restart">RESTART MISSION</button><button id="m-numbers">PLAY: NUMBERS BANK '75</button><button id="m-buybust">PLAY: BUY AND BUST '85</button><button data-hour="9">MORNING</button><button data-hour="17.5">DUSK</button><button data-hour="22">NIGHT</button>
      ${[1975, 1985, 1995].map(e => `<button data-era="${e}" style="${e === g.era ? 'background:#ffcf6a;color:#111' : ''}">${e}</button>`).join('')}</div>
      <div class="cols">
        <div class="col"><h3>CONTROLS</h3><table>${CONTROLS.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('')}</table>
          <h3>TELEPORT</h3><div>${PLACES.map(([n], i) => `<button data-tp="${i}" style="font-size:12px;padding:5px 9px">${n}</button>`).join('')}</div></div>
        <div class="col"><h3>GRAPHICS</h3>
          <div>${['low','medium','high'].map(q => `<button data-quality="${q}" style="font-size:12px;padding:5px 9px${q === 'high' && s.renderScale === 1 && s.shadows ? ';background:#ffcf6a;color:#111' : q === 'low' && !s.shadows && s.renderScale <= 0.7 ? ';background:#ffcf6a;color:#111' : q === 'medium' && !s.shadows && s.renderScale > 0.7 && s.renderScale < 1 ? ';background:#ffcf6a;color:#111' : ''}">${q.toUpperCase()}</button>`).join(' ')}</div>
          <div><button id="rain" style="font-size:12px;padding:5px 9px">RAIN: ${(s.rain || 'auto').toUpperCase()}</button> ${check('ao', 'Ambient occlusion')}</div>
          ${check('postFX', 'Post-processing (grade/vignette)')}${check('bloom', 'Bloom')}${check('grain', 'Film grain')}${check('shadows', 'Shadows')}
          ${slider('renderScale', 'Render scale', 0.5, 1, 0.05)}${slider('drawDist', 'Draw distance', 250, 900, 25)}${slider('fov', 'Field of view', 50, 85, 1)}
          <h3>GAMEPLAY</h3>${slider('traffic', 'Traffic density', 0.2, 1.3, 0.05)}${slider('peds', 'Pedestrian density', 0.2, 1.4, 0.05)}
          ${slider('timeScale', 'Time speed (x real time)', 0, 240, 10)}${slider('mouseSens', 'Mouse sensitivity', 0.3, 2.5, 0.05)}${check('invertY', 'Invert Y')}${slider('volume', 'Volume', 0, 1, 0.05)}
          <div id="stats">ARRESTS ${g.stats.arrests} · CRIMES STOPPED ${g.stats.crimesStopped} · FRISKS ${g.stats.frisks} · MISSIONS ${g.stats.missions}<br>REPUTATION: ${g.rep.label()} · $${g.money}</div>
        </div></div></div>`;
    const P = this.pause;
    P.querySelector('#resume').onclick = () => this.togglePause();
    P.querySelector('#restart').onclick = () => { this.togglePause(); g.police.clear(null); g.mission.start(); };
    for (const id of ['numbers', 'buybust']) P.querySelector('#m-' + id).onclick = () => { this.togglePause(); g.police.clear(null); g.mission.start(id); };
    P.querySelectorAll('[data-hour]').forEach(b => b.onclick = () => { g.sky.hour = +b.dataset.hour; this.render(); });
    P.querySelectorAll('[data-era]').forEach(b => b.onclick = () => { g.setEra(+b.dataset.era); this.render(); });
    P.querySelectorAll('[data-tp]').forEach(b => b.onclick = () => { const [, i, j] = PLACES[+b.dataset.tp]; g.teleport(L.aveX(i) + L.AW / 2 + 2, L.stZ(j) + 14); this.togglePause(); });
    P.querySelectorAll('[data-quality]').forEach(b => b.onclick = () => {
      const before = s.quality;
      Object.assign(s, QUALITY_PRESETS[b.dataset.quality]); g.applySettings();
      // the tier also picks textures and people models, which load at startup: reload to swap them
      if (before !== s.quality) { location.reload(); return; }
      this.render();
    });
    P.querySelector('#rain').onclick = () => { s.rain = { auto: 'on', on: 'off', off: 'auto' }[s.rain || 'auto']; g.applySettings(); this.render(); };
    P.querySelectorAll('input').forEach(inp => inp.oninput = () => { s[inp.dataset.k] = inp.type === 'checkbox' ? inp.checked : +inp.value; g.applySettings(); });
  }
}
