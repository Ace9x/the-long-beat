// Title screen + pause menu (controls, graphics/gameplay settings, era switch, mission restart, teleports).
import * as L from '../world/layout.js';
import { QUALITY_PRESETS } from '../game/settings.js';
import { installTouch, wantsTouch } from './touch.js';

const CONTROLS = [
  ['WASD', 'Move / drive'], ['Mouse', 'Orbit camera'], ['Shift', 'Sprint'], ['Space', 'Jump · handbrake in car'],
  ['LMB', 'Punch (sprint+LMB: tackle) · shoot while aiming'], ['RMB', 'Aim .38 revolver'], ['R', 'Reload'], ['X', 'Holster / draw'],
  ['Q', 'Flash badge & shout · siren / Kojak light in car'], ['E (hold)', 'Cuff · frisk · talk · voucher'], ['G', 'Alt choice (pocket / intimidate / take the pad)'],
  ['F', 'Enter / commandeer / exit car'], ['H', 'Hands up (surrender) · horn in car'], ['Esc / P', 'Pause'], ['F1', 'Hide HUD'], ['F3', 'Debug: vision cones'],
];
const TOUCH_CONTROLS = [
  ['Left stick', 'Move / drive'], ['Right side', 'Look'], ['Sprint', 'Sprint'], ['Jump', 'Jump · handbrake in car'],
  ['Fire', 'Punch · shoot while aiming'], ['Aim', 'Aim .38 revolver'], ['Reload', 'Reload'], ['Gun', 'Holster / draw'],
  ['Badge', 'Flash badge & shout · siren / Kojak light in car'], ['Act', 'Cuff · frisk · talk · voucher'], ['Alt', 'Alt choice (pocket / intimidate / take the pad)'],
  ['Car', 'Enter / commandeer / exit car'], ['Hands', 'Hands up (surrender) · horn in car'], ['Pause', 'Pause'],
];
const PLACES = [
  ['Times Sq / The Deuce', 4, 18], ["Hell's Kitchen", 2, 15], ['Garment District', 5, 22], ['Central Park South', 6, 2],
  ['3rd Ave El', 10, 15], ['West Side Piers', 0, 12], ['Midtown East', 9, 10],
];

// real-map teleports: [label, street A, street B]
const MAP_PLACES = [
  ['Pitkin & Pennsylvania', 'Pitkin Ave', 'Pennsylvania Ave'], ['Liberty & Pennsylvania', 'Liberty Ave', 'Pennsylvania Ave'],
  ['Atlantic & Pennsylvania', 'Atlantic Ave', 'Pennsylvania Ave'], ['Fulton St under the El', 'Fulton St', 'Pennsylvania Ave'],
  ['Pitkin & Van Siclen', 'Pitkin Ave', 'Van Siclen Ave'], ['Blake & Alabama', 'Blake Ave', 'Alabama Ave'], ['Sutter & Georgia', 'Sutter Ave', 'Georgia Ave'],
];
const OSM_ATTR = 'Street map: <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a> (ODbL)';
function mapJunction(g, a, b) {
  const W = g.city; if (!W.junctions) return null;
  return W.junctions.find(j => { const n = [...j.roads].map(r => r.label); return n.includes(a) && n.includes(b); }) || null;
}
const goMap = (m, extra = '') => { const u = new URL(location.href); u.searchParams.set('map', m); for (const k of ['story']) u.searchParams.delete(k); if (extra) u.searchParams.set('story', extra); location.href = u.toString(); };
const hudEl = () => document.getElementById('hud');

export class Menus {
  constructor(game) {
    this.g = game;
    hudEl()?.classList.add('boot');
    const t = document.createElement('div'); t.id = 'title'; t.className = 'screen';
    const touch = wantsTouch();
    t.innerHTML = `<div class="title-card">
      <h1>THE LONG BEAT</h1><h2>New York, <span id="tera">${game.era}</span></h2>
      <div class="eras">${[1975, 1985, 1995].map(e => `<button type="button" data-era="${e}" class="${e === game.era ? 'sel' : ''}">${e}</button>`).join('')}</div>
      <div class="actions">${game.mapMode ? `<button type="button" class="go primary" id="go-ch1">▶ CHAPTER 1: FIRST TOUR <small>January 1975 · Seven-Four</small></button>
      <button type="button" class="go" id="go-free">▶ WALK THE BEAT: EAST NEW YORK <small>real streets</small></button>
      <div class="story-row"><button type="button" class="go" id="go-story">STORY: BUY AND BUST <small>Midtown map</small></button> <button type="button" class="go" id="go-numbers">NUMBERS BANK <small>Midtown map</small></button></div>`
      : `<button type="button" class="go primary" id="go-story">▶ STORY: BUY AND BUST <small>1985</small></button>
      <button type="button" class="go" id="go-numbers">▶ NUMBERS BANK <small>1975</small></button>
      <div class="story-row"><button type="button" class="go" id="go-free">FREE PATROL</button> <button type="button" class="go" id="go-map">REAL MAP: EAST NEW YORK</button></div>`}</div>
      <div class="keys">${touch
        ? 'Left stick moves. Drag the right side to look. Use the on-screen buttons to act, drive, and pause.'
        : 'WASD move · Mouse look · Shift sprint · RMB aim · LMB shoot/punch · Q badge · F car · E cuff/frisk · Esc pause'}<br>
      An original prototype. NYMP is a fictional police department. ${game.mapMode ? 'Streets, footprints and shop locations from OpenStreetMap; stylized buildings, period signs.' : 'Procedural city &amp; audio.'}<br>
      ${game.mapMode ? OSM_ATTR + '<br>' : ''}
      ${touch ? 'On-screen controls appear after you start. A keyboard and mouse still work.' : 'Desktop keyboard + mouse. On a modest PC, graphics start on LOW — press Esc after you start to raise them.'}</div>
    </div>`;
    document.body.appendChild(t);
    t.querySelectorAll('[data-era]').forEach(b => b.onclick = () => { this.g.setEra(+b.dataset.era); t.querySelectorAll('[data-era]').forEach(x => x.classList.toggle('sel', x === b)); t.querySelector('#tera').textContent = b.dataset.era; });
    t.querySelector('#go-story').onclick = () => game.mapMode ? goMap('grid', 'buybust') : this.start(true, 'buybust');
    t.querySelector('#go-numbers').onclick = () => game.mapMode ? goMap('grid', 'numbers') : this.start(true, 'numbers');
    t.querySelector('#go-map')?.addEventListener('click', () => goMap('eny'));
    t.querySelector('#go-free').onclick = () => this.start(false, game.mapMode ? 'beat' : undefined);
    t.querySelector('#go-ch1')?.addEventListener('click', () => this.start(true, 'firsttour'));
    t.style.display = 'flex';
    this.title = t;
    const p = document.createElement('div'); p.id = 'pause'; p.className = 'screen';
    document.body.appendChild(p); this.pause = p;
    document.addEventListener('pointerlockchange', () => {
      if (wantsTouch()) return;
      if (!document.pointerLockElement && this.g.started && !this.g.paused && !this.g.headless) this.togglePause(true);
    });
    installTouch(game);
  }
  start(story, id) {
    const g = this.g;
    this.title.style.display = 'none';
    hudEl()?.classList.remove('boot');
    g.audio.init(); g.audio.setVolume(g.settings.volume);
    g.started = true; g.paused = false; g.input.wantLock = !wantsTouch();
    { try { if (!wantsTouch()) g.renderer.domElement.requestPointerLock?.()?.catch?.(() => {}); } catch (e) { void e; } }
    g.player.camPos.copy(g.camera.position);
    if (g.mapMode) { g.hud.radio('CENTRAL', 'Officer Quiñones, you are 10-8 in the Seven-Four. Sgt. Mulcahy has the beat with you on Pitkin.', 'info'); g.mission.start(id === 'firsttour' ? 'firsttour' : undefined); }
    else if (story) g.mission.start(id);
    else { g.hud.radio('CENTRAL', 'Detective Quiñones, you are 10-8 in Midtown North. Mulcahy wants you at 9th and 45th when you can.', 'info'); g.mission.toBuy?.(); }
  }
  togglePause(force) {
    const g = this.g;
    if (g.paused && force !== true) { this.pause.style.display = 'none'; hudEl()?.classList.remove('paused'); g.paused = false; { try { if (!wantsTouch()) g.renderer.domElement.requestPointerLock?.()?.catch?.(() => {}); } catch (e) { void e; } } return; }
    if (g.paused) return;
    g.paused = true; document.exitPointerLock?.(); this.render(); this.pause.style.display = 'flex'; hudEl()?.classList.add('paused');
  }
  render() {
    const g = this.g, s = g.settings;
    const slider = (k, label, min, max, step) => `<label>${label}<input type="range" data-k="${k}" min="${min}" max="${max}" step="${step}" value="${s[k]}"></label>`;
    const check = (k, label) => `<label>${label}<input type="checkbox" data-k="${k}" ${s[k] ? 'checked' : ''}></label>`;
    const chip = (attr, val, label, on) => `<button type="button" data-${attr}="${val}" class="${on ? 'sel' : ''}">${label}</button>`;
    this.pause.innerHTML = `<div class="menu"><h1>PAUSED</h1>
      <div class="menu-actions"><button type="button" id="resume">RESUME</button><button type="button" id="restart">RESTART ${g.mapMode ? 'BEAT' : 'MISSION'}</button>${g.mapMode ? '<button type="button" id="m-ch1">PLAY: CHAPTER 1 FIRST TOUR 1975</button>' : ''}<button type="button" id="m-numbers">PLAY: NUMBERS BANK '75${g.mapMode ? ' (MIDTOWN)' : ''}</button><button type="button" id="m-buybust">PLAY: BUY AND BUST '85${g.mapMode ? ' (MIDTOWN)' : ''}</button><button type="button" id="m-map">${g.mapMode ? 'MIDTOWN GRID MAP' : 'REAL MAP: EAST NEW YORK'}</button>
      ${[1975, 1985, 1995].map(e => `<button type="button" data-era="${e}" class="${e === g.era ? 'sel' : ''}">${e}</button>`).join('')}</div>
      <div class="cols">
        <div class="col"><h3>Controls</h3><table>${(wantsTouch() ? TOUCH_CONTROLS : CONTROLS).map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('')}</table>
          <h3>Teleport</h3><div class="tp-row chip-row">${(g.mapMode ? MAP_PLACES : PLACES).map(([n], i) => `<button type="button" data-tp="${i}">${n}</button>`).join('')}</div>
          ${g.mapMode ? `<p class="fine">${OSM_ATTR}. Real streets, building footprints/heights and shop locations of East New York, Brooklyn; buildings and signs are stylized, shop names are generic period signs.</p>` : ''}</div>
        <div class="col"><h3>Graphics</h3>
          <div class="chip-row">${['low','medium','high'].map(q => chip('quality', q, q.toUpperCase(), q === 'high' && s.renderScale === 1 && s.shadows || q === 'low' && !s.shadows && s.renderScale <= 0.7 || q === 'medium' && !s.shadows && s.renderScale > 0.7 && s.renderScale < 1)).join('')}</div>
          <div>${check('ao', 'Ambient occlusion')}</div>
          ${check('postFX', 'Post-processing (grade/vignette)')}${check('bloom', 'Bloom')}${check('grain', 'Film grain')}${check('shadows', 'Shadows')}
          ${slider('renderScale', 'Render scale', 0.5, 1, 0.05)}${slider('drawDist', 'Draw distance', 250, 900, 25)}${slider('fov', 'Field of view', 50, 85, 1)}
          <h3>Time, weather, season</h3>
          <div class="chip-row">${['auto', 'dawn', 'day', 'sunset', 'night'].map(t => chip('tod', t, t === 'auto' ? 'Auto cycle' : t, (s.tod || 'auto') === t)).join('')}</div>
          <div class="chip-row">${['auto', 'clear', 'overcast', 'rain', 'storm', 'fog', 'snow'].map(t => chip('weather', t, t, (s.weather || 'auto') === t)).join('')}</div>
          <div class="chip-row">${['auto', 'winter', 'spring', 'summer', 'fall'].map(t => chip('season', t, t, (s.season || 'auto') === t)).join('')}</div>
          <div class="fine">${g.dateString()} · ${g.env.season.toUpperCase()} · ${g.env.weather.toUpperCase()} · ${g.sky.clockString()} (auto: 24 real minutes per day)</div>
          <h3>Gameplay</h3>${slider('traffic', 'Traffic density', 0.2, 1.3, 0.05)}${slider('peds', 'Pedestrian density', 0.2, 1.4, 0.05)}
          ${slider('timeScale', 'Time speed (x real time)', 0, 240, 10)}${slider('mouseSens', 'Mouse sensitivity', 0.3, 2.5, 0.05)}${check('invertY', 'Invert Y')}${slider('volume', 'Volume', 0, 1, 0.05)}
          <div id="stats">ARRESTS ${g.stats.arrests} · CRIMES STOPPED ${g.stats.crimesStopped} · FRISKS ${g.stats.frisks} · MISSIONS ${g.stats.missions}<br>REPUTATION: ${g.rep.label()} · $${g.money}</div>
        </div></div></div>`;
    const P = this.pause;
    P.querySelector('#resume').onclick = () => this.togglePause();
    const ch1 = P.querySelector('#m-ch1'); if (ch1) ch1.onclick = () => { this.togglePause(); g.police.clear(null); g.mission.start('firsttour'); };
    P.querySelector('#restart').onclick = () => { this.togglePause(); g.police.clear(null); g.mission.start(); };
    for (const id of ['numbers', 'buybust']) P.querySelector('#m-' + id).onclick = () => { if (g.mapMode) return goMap('grid', id); this.togglePause(); g.police.clear(null); g.mission.start(id); };
    P.querySelector('#m-map').onclick = () => goMap(g.mapMode ? 'grid' : 'eny');
    P.querySelectorAll('[data-era]').forEach(b => b.onclick = () => { g.setEra(+b.dataset.era); this.render(); });
    P.querySelectorAll('[data-tp]').forEach(b => b.onclick = () => {
      if (g.mapMode) { const [, a, c] = MAP_PLACES[+b.dataset.tp], j = mapJunction(g, a, c); if (j) { const p = L.MAP.navNear(j.x, j.z); const s = p ? L.MAP.lanePt(p.l, p.s) : [j.x, j.z]; g.teleport(s[0], s[1]); } this.togglePause(); return; }
      const [, i, j] = PLACES[+b.dataset.tp]; g.teleport(L.aveX(i) + L.AW / 2 + 2, L.stZ(j) + 14); this.togglePause(); });
    P.querySelectorAll('[data-quality]').forEach(b => b.onclick = () => {
      const before = s.quality;
      Object.assign(s, QUALITY_PRESETS[b.dataset.quality]); g.applySettings();
      // the tier also picks textures and people models, which load at startup: reload to swap them
      if (before !== s.quality) { location.reload(); return; }
      this.render();
    });
    P.querySelectorAll('[data-tod]').forEach(b => b.onclick = () => { s.tod = b.dataset.tod; g.env.applyTod(); g.applySettings(); this.render(); });
    P.querySelectorAll('[data-weather]').forEach(b => b.onclick = () => { s.weather = b.dataset.weather; g.env.weatherT = 0; g.env.update(0); g.applySettings(); this.render(); });
    P.querySelectorAll('[data-season]').forEach(b => b.onclick = () => { s.season = b.dataset.season; g.env.update(0); g.applySettings(); this.render(); });
    P.querySelectorAll('input').forEach(inp => inp.oninput = () => { s[inp.dataset.k] = inp.type === 'checkbox' ? inp.checked : +inp.value; g.applySettings(); });
  }
}
