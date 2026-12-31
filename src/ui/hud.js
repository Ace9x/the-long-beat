// DOM HUD: radio pager, heat stars, minimap w/ search circle + cop vision cones, rep bars, prompts, markers.
import * as THREE from 'three';
import * as L from '../world/layout.js';
import { SEARCH_R, EVADE_T, LEVEL_NAME } from '../ai/police.js';
import { wantsTouch } from './touch.js';

const $ = (id) => document.getElementById(id);
export class HUD {
  constructor(game) {
    this.g = game;
    const h = $('hud');
    h.classList.add('boot');
    h.innerHTML = `
      <div id="hurt"></div><div id="markers"></div>
      <div id="loc"><div class="name"></div><div class="sub"></div></div><div id="radio"></div>
      <div id="heat"><div id="stars"></div><div id="heatname"></div><div id="evade"><div></div></div><div id="bolo"></div><div id="clock"></div><div id="money"></div></div>
      <div id="objective" class="panel"></div><div id="toast" class="panel"></div>
      <div id="mini"><canvas width="460" height="460"></canvas></div><div id="hp"><div></div></div><div id="hpst"><div></div></div>
      <div id="weap"></div>
      <div id="rep" class="panel">
        <div class="row"><b>BADGE</b><div class="bar"><div id="rb" style="left:0;background:#4a8cff"></div></div></div>
        <div class="row"><b>STREET</b><div class="bar center"><div id="rs" style="background:#5fd35f"></div></div></div>
        <div class="row"><b>PAD</b><div class="bar"><div id="rp" style="left:0;background:#e0b030"></div></div></div>
        <div class="row"><b>IAD</b><div class="bar"><div id="ri" style="left:0;background:#d23a8a"></div></div></div>
        <div id="replabel"></div></div>
      <div id="replog"></div>
      <div id="cross"></div><div id="prompt" class="panel"></div><div id="sub"></div>
      <div id="choice" class="panel"></div>
      <div id="big"><h1></h1><p></p></div>
      <div id="letterbox" class="always"></div>
      <div id="cut" class="always"><div class="title"></div><div class="stitle"></div><div class="type"></div><div class="skip">${wantsTouch() ? 'TAP TO SKIP' : '[SPACE] SKIP'}</div></div>`;
    this.mini = h.querySelector('#mini canvas').getContext('2d');
    h.querySelector('#cut')?.addEventListener('pointerup', () => { if (this.g.cutscene.active) this.g.input.pressed.add('Space'); });
    this.msgs = []; this.marks = new Map(); this.miniT = 0; this.slowT = 0;
  }
  radio(who, text, kind = 'info') {
    const el = document.createElement('div'); el.className = 'msg panel ' + kind;
    el.innerHTML = `<span class="who">${who}</span><span class="txt"></span>`;
    const box = $('radio'); box.prepend(el);
    const t = el.querySelector('.txt'); let i = 0;
    const tick = () => { t.textContent = text.slice(0, i += 2); if (i < text.length + 2) setTimeout(tick, 16); };
    tick();
    while (box.children.length > 3) box.lastChild.remove();
    setTimeout(() => { el.style.opacity = 0; setTimeout(() => el.remove(), 1000); }, 11000);
    this.g.log?.push(`[${who}] ${text}`);
  }
  toast(t) { const el = $('toast'); el.textContent = t; el.style.opacity = t ? 1 : 0; clearTimeout(this._tt); if (t) this._tt = setTimeout(() => el.style.opacity = 0, 3000); }
  objective(t) { const el = $('objective'); el.textContent = t; el.style.display = t ? 'block' : 'none'; }
  repLog(text, good) { const el = document.createElement('div'); el.textContent = text; el.style.color = good ? '#8f8' : '#f88'; $('replog').prepend(el); setTimeout(() => el.remove(), 3000); }
  hurt() { const el = $('hurt'); el.style.opacity = 1; clearTimeout(this._ht); this._ht = setTimeout(() => el.style.opacity = 0, 250); }
  subtitle(who, text) { $('sub').innerHTML = text ? `<span class="who">${who || ''}</span>${text}` : ''; }
  big(title, text) { const b = $('big'); b.querySelector('h1').textContent = title; b.querySelector('p').textContent = text || ''; b.style.display = title ? 'flex' : 'none'; }
  choice(text, opts) {
    const el = $('choice');
    if (!text) { el.style.display = 'none'; return; }
    const touch = wantsTouch();
    el.innerHTML = `<p>${text}</p>` + opts.map(o => `<button type="button" data-choice="${o.key}">${touch ? '' : `<kbd>${o.key}</kbd>`}${o.text}</button>`).join('');
    el.querySelectorAll('[data-choice]').forEach(btn => {
      btn.onclick = () => this.g.input.pressed.add('Key' + btn.dataset.choice);
    });
    el.style.display = 'block';
  }
  update(dt) {
    const g = this.g, P = g.player, pol = g.police;
    // stars
    this.slowT -= dt;
    if (this.slowT <= 0) {
      this.slowT = 0.1;
      const lvl = pol.level, st = $('stars');
      let html = '';
      for (let i = 1; i <= 5; i++) {
        let cls = '', ch = '★';
        if (lvl >= i) cls = 'on' + (pol.searching ? ' flash' : '');
        else if (lvl === 0.5 && i === 1) { cls = 'hollow'; ch = '☆'; }
        else if (pol.cold && i <= pol.cold.level) { cls = 'on'; }
        html += `<span class="${cls}">${ch}</span>`;
      }
      st.innerHTML = html; st.className = pol.cold && !lvl ? 'cold' : '';
      $('heatname').textContent = lvl ? LEVEL_NAME[lvl] + (pol.searching ? ' — SEARCHING' : '') : pol.cold ? 'COLD — BOLO ACTIVE' : '';
      const ev = $('evade'); ev.style.display = pol.searching ? 'block' : 'none';
      if (pol.searching) ev.firstChild.style.width = Math.max(0, 100 - pol.evadeT / EVADE_T[Math.floor(lvl)] * 100) + '%';
      $('bolo').textContent = lvl >= 1 || pol.cold ? `BOLO: ${pol.descText()}  ·  match ${(pol.matchScore() * 100) | 0}%` : '';
      $('clock').textContent = `${g.dateString()}  ·  ${g.sky.clockString()}`;
      document.querySelector('#loc .sub').textContent = L.MAP ? `Calloway Flats · East New York, Brooklyn ${g.era}  ·  ${g.sky.clockString()}` : `${g.dateString()}  ·  ${g.sky.clockString()}`;
      $('hpst').firstChild.style.width = (P.car ? Math.max(0, P.car.health / (P.car.maxHealth || 100) * 100) : (P.stamina ?? 100)) + '%';
      $('money').textContent = '$' + g.money.toLocaleString();
      $('hp').firstChild.style.width = P.health + '%';
      $('weap').innerHTML = P.car ? `<small>${P.car.type.toUpperCase()} · ${Math.round(P.car.speed * 2.237)} MPH${P.car.siren ? ' · 🚨' : ''}</small>${Math.max(0, Math.round(P.car.health / (P.car.maxHealth || 100) * 100))}%` : `<small>.38 SPECIAL${P.reloadT > 0 ? ' · RELOADING' : ''}</small>${P.clip}<span style="font-size:18px;color:#aaa"> / ${P.reserve}</span>`;
      const R = g.rep;
      $('rb').style.width = R.badge + '%'; $('rp').style.width = R.pad + '%'; $('ri').style.width = Math.min(100, R.iad) + '%';
      const s = R.street; const rs = $('rs'); rs.style.left = (s >= 0 ? 50 : 50 + s / 2) + '%'; rs.style.width = Math.abs(s) / 2 + '%'; rs.style.background = s >= 0 ? '#5fd35f' : '#e05040';
      $('replabel').textContent = R.label(); $('replabel').style.color = R.labelColor();
      // prompt
      const it = P.interact, pr = $('prompt');
      if (it && !g.cutscene.active) {
        const touch = wantsTouch();
        const act = touch ? (it.hold ? 'Hold Act' : 'Act') : (it.hold ? 'HOLD E' : 'E');
        const alt = touch ? 'Alt' : 'G';
        pr.style.display = 'block';
        pr.innerHTML = `<kbd>${act}</kbd>${it.text}${it.alt ? `  &nbsp; <kbd>${alt}</kbd>${it.altText}` : ''}${it.hold ? `<div class="hold" style="width:${(P.holdE / it.hold) * 100}%"></div>` : ''}`;
      }
      else if (pol.carBust) { pr.style.display = 'block'; pr.innerHTML = `<b style="color:#ff6a5a">OUT OF THE CAR!</b> &nbsp;drive off to run · <kbd>${wantsTouch() ? 'Hands' : 'H'}</kbd>step out & surrender<div class="hold" style="width:${(P.carBustProgress || 0) * 100}%;background:#ff4a3a"></div>`; }
      else if (P.surrendering && pol.level) { pr.style.display = 'block'; pr.innerHTML = `<kbd>${wantsTouch() ? 'Hands' : 'H'}</kbd>Surrendering… ${(P.bustProgress * 100) | 0}%`; }
      else pr.style.display = 'none';
    }
    const cr = $('cross');
    cr.style.display = P.aiming ? 'block' : 'none';
    cr.className = P.aimTarget ? (P.aimTarget.role === 'perp' ? 'perp' : 'ped') : '';
    this.miniT -= dt; if (this.miniT <= 0) { this.miniT = 1 / 30; this.drawMini(); }
    this.drawMarkers();
  }
  drawMini() {
    const g = this.g, c = this.mini, P = g.player, pol = g.police;
    const W = 460, S = g.settings.miniZoom || 1.35; // px per meter
    const yaw = g.player.camYaw + Math.PI; // map rotates with camera
    c.save(); c.fillStyle = '#16181c'; c.fillRect(0, 0, W, W);
    c.translate(W / 2, W / 2); c.rotate(yaw - Math.PI); c.scale(S, S); c.translate(-P.pos.x, -P.pos.z);
    const R = W / S * 0.75;
    if (L.MAP) { // real streets (OpenStreetMap)
      const M = L.MAP, B = M.bounds; c.fillStyle = '#1b1d21'; c.fillRect(P.pos.x - R, P.pos.z - R, 2 * R, 2 * R);
      c.drawImage(M.miniMap(), B.x0, B.z0, B.x1 - B.x0, B.z1 - B.z0);
      c.font = `500 ${(11 / S).toFixed(2)}px Oswald`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineWidth = 3 / S; c.strokeStyle = 'rgba(10,10,12,.85)'; c.fillStyle = '#e9e3d2';
      for (const l of M.labels) {
        if (Math.abs(l.x - P.pos.x) > R || Math.abs(l.z - P.pos.z) > R) continue;
        let a = l.a; const sa = a + yaw - Math.PI; if (Math.cos(sa) < 0) a += Math.PI;
        c.save(); c.translate(l.x, l.z); c.rotate(a); c.strokeText(l.t, 0, 0); c.fillText(l.t, 0, 0); c.restore();
      }
    } else {
    // blocks
    const bx0 = Math.max(0, Math.floor((P.pos.x - R) / L.PX)), bx1 = Math.min(L.NBX - 1, Math.floor((P.pos.x + R) / L.PX));
    const bz0 = Math.max(0, Math.floor((P.pos.z - R) / L.PZ)), bz1 = Math.min(L.NBZ - 1, Math.floor((P.pos.z + R) / L.PZ));
    c.fillStyle = '#2c3038';
    c.fillRect(L.CITY_MIN_X, L.CITY_MIN_Z, L.CITY_MAX_X - L.CITY_MIN_X, L.CITY_MAX_Z - L.CITY_MIN_Z);
    for (let bx = bx0; bx <= bx1; bx++) for (let bz = bz0; bz <= bz1; bz++) {
      const r = L.blockRect(bx, bz);
      c.fillStyle = L.isParkBlock(bx, bz) ? '#2f4a2a' : L.district(bx, bz) === 'deuce' ? '#4a3346' : '#545a64';
      c.fillRect(r.x0 + 1, r.z0 + 1, r.x1 - r.x0 - 2, r.z1 - r.z0 - 2);
    }
    // El line
    c.strokeStyle = '#7a6a50'; c.lineWidth = 3; c.setLineDash([6, 4]); c.beginPath(); c.moveTo(L.aveX(L.EL_AVE), 0); c.lineTo(L.aveX(L.EL_AVE), L.stZ(L.NBZ)); c.stroke(); c.setLineDash([]);
    }
    // search circle
    if (pol.level >= 2 && pol.lastSeen) {
      const t = performance.now() / 300;
      c.fillStyle = `rgba(${Math.sin(t) > 0 ? '220,40,40' : '40,80,230'},0.18)`; c.strokeStyle = 'rgba(255,90,80,.8)'; c.lineWidth = 2 / S;
      c.beginPath(); c.arc(pol.lastSeen.x, pol.lastSeen.z, SEARCH_R[Math.floor(pol.level)], 0, 7); c.fill(); c.stroke();
      c.fillStyle = '#ff4'; c.beginPath(); c.arc(pol.lastSeen.x, pol.lastSeen.z, 3, 0, 7); c.fill();
    } else if (pol.level > 0 && pol.incident) {
      c.strokeStyle = 'rgba(255,200,80,.7)'; c.setLineDash([4, 3]); c.lineWidth = 2 / S; c.beginPath(); c.arc(pol.incident.x, pol.incident.z, 30, 0, 7); c.stroke(); c.setLineDash([]);
    }
    // payphones
    c.fillStyle = '#4a8cff';
    for (const ph of g.city.payphones) if (Math.abs(ph.x - P.pos.x) < R && Math.abs(ph.z - P.pos.z) < R) c.fillRect(ph.x - 1.2, ph.z - 1.2, 2.4, 2.4);
    // crimes
    for (const cr of g.crimes.active) { c.fillStyle = (performance.now() / 250 | 0) % 2 ? '#ffb000' : '#ff4000'; c.beginPath(); c.arc(cr.pos.x, cr.pos.z, 5, 0, 7); c.fill(); }
    // cops with light-scaled vision cones
    const lf = 1 - g.sky.night * 0.4;
    const cone = (x, z, h, r, fov, col) => { c.fillStyle = col; c.beginPath(); c.moveTo(x, z); const a0 = Math.PI / 2 - h - fov / 2; c.arc(x, z, r, a0, a0 + fov); c.closePath(); c.fill(); };
    for (const cp of pol.allCops) { if (cp.dead) continue; if (pol.level || g.debug) cone(cp.x, cp.z, cp.h, 60 * lf, 110 * Math.PI / 180, cp.seesPlayer ? 'rgba(255,60,60,.28)' : 'rgba(80,140,255,.16)'); }
    for (const u of pol.units) { if (u.state === 'patrol' && !g.debug && !pol.level) continue; cone(u.car.x, u.car.z, u.car.h, 70 * lf, 160 * Math.PI / 180, u.seesPlayer ? 'rgba(255,60,60,.25)' : 'rgba(80,140,255,.13)'); }
    for (const cp of pol.allCops) { if (cp.dead) continue; c.fillStyle = '#3a7dff'; c.beginPath(); c.arc(cp.x, cp.z, 2.4, 0, 7); c.fill(); }
    for (const u of pol.units) { const blink = (performance.now() / 200 | 0) % 2; c.fillStyle = u.car.siren ? (blink ? '#f33' : '#36f') : '#3a7dff'; c.fillRect(u.car.x - 3, u.car.z - 3, 6, 6); }
    // witnesses heading to phones
    for (const p of g.peds) if (p.state === 'witness' || p.state === 'calling') { c.fillStyle = '#ff66ff'; c.beginPath(); c.arc(p.x, p.z, 3, 0, 7); c.fill(); }
    // mission marker
    const m = g.mission.marker;
    if (m) { c.fillStyle = '#ffcf6a'; c.beginPath(); c.arc(m.x, m.z, 5, 0, 7); c.fill(); }
    c.restore();
    // player arrow (fixed, map rotates)
    c.save(); c.translate(W / 2, W / 2); c.rotate(-(P.yaw - yaw)); c.fillStyle = '#fff'; c.strokeStyle = '#000'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(0, -12); c.lineTo(8, 9); c.lineTo(0, 4); c.lineTo(-8, 9); c.closePath(); c.fill(); c.stroke(); c.restore();
    // compass + off-map objective pointer (angles: world heading h -> canvas angle PI/2 - h, then map rotation)
    const rot = yaw - Math.PI;
    const edge = (h, r) => { const ang = Math.PI / 2 - h + rot; return [W / 2 + Math.cos(ang) * r, W / 2 + Math.sin(ang) * r]; };
    if (m) {
      const dx = m.x - P.pos.x, dz = m.z - P.pos.z, d = Math.hypot(dx, dz);
      if (d * S > W * 0.42) { const [x, y] = edge(Math.atan2(dx, dz), 196); c.fillStyle = '#ffcf6a'; c.font = '26px Bungee'; c.textAlign = 'center'; c.fillText('◆', x, y + 9); }
    }
    { const [x, y] = edge(Math.PI, 205); c.fillStyle = '#ffcf6a'; c.font = '600 20px Oswald'; c.textAlign = 'center'; c.fillText('N', x, y + 7); }
    { const n = L.locationName(P.pos.x, P.pos.z).toUpperCase(), el = this._loc ||= document.querySelector('#loc .name'); if (el.textContent !== n) el.textContent = n; }
    { // district + crime pressure strip (fed by stopped / ignored crimes)
      const D = g.district(P.pos.x, P.pos.z), pr = D.pressure / 100;
      c.fillStyle = 'rgba(0,0,0,.55)'; c.fillRect(0, 0, W, 30); c.font = '500 16px Oswald'; c.textAlign = 'left'; c.fillStyle = '#d8d0c0'; c.fillText(D.label, 10, 21);
      c.fillStyle = 'rgba(255,255,255,.15)'; c.fillRect(W - 118, 10, 108, 10);
      c.fillStyle = pr > 0.66 ? '#e05040' : pr > 0.4 ? '#e0b040' : '#5fd35f'; c.fillRect(W - 118, 10, 108 * pr, 10);
      c.textAlign = 'right'; c.fillStyle = '#d8d0c0'; c.font = '500 13px Oswald'; c.fillText('CRIME', W - 124, 20); c.textAlign = 'center';
    }
  }
  drawMarkers() {
    const g = this.g, cam = g.camera, box = $('markers');
    const W = innerWidth, H = innerHeight, v = new THREE.Vector3();
    const want = new Map();
    const put = (key, x, y, z, cls, html) => {
      v.set(x, y, z).project(cam);
      if (v.z > 1 || v.x < -1.1 || v.x > 1.1 || v.y < -1.1 || v.y > 1.1) return;
      let el = this.marks.get(key);
      if (!el) { el = document.createElement('div'); box.appendChild(el); this.marks.set(key, el); }
      el.className = 'mk ' + cls; if (el._h !== html) { el.innerHTML = html; el._h = html; }
      el.style.left = ((v.x + 1) / 2 * W) + 'px'; el.style.top = ((1 - v.y) / 2 * H) + 'px';
      want.set(key, 1);
    };
    const P = g.player.pos;
    if (!g.cutscene.active) {
      for (const p of g.peds) {
        const d = Math.hypot(p.x - P.x, p.z - P.z);
        if (d > 45) continue;
        if (p.sayT > 0 && p.say) put('s' + p.id, p.x, 2.25, p.z, 'say', p.say);
        if (p.state === 'witness' || p.state === 'calling') {
          const pr = p.state === 'calling' ? p.callT / 6 : 0;
          put('w' + p.id, p.x, 2.3 + (p.sayT > 0 ? 0.35 : 0), p.z, 'phone', `<div class="ring" style="background:conic-gradient(#ff66ff ${pr * 360}deg, rgba(0,0,0,.6) 0)">📞</div>`);
        }
      }
      // suspicion eye over cops (BOLO matching) — hollow at 0.3, filled at 1.0
      const s = g.police.suspicion;
      if (s >= 0.3 || g.police.level >= 2) for (const c of g.police.watchers || []) {
        const x = c.car ? c.car.x : c.x, z = c.car ? c.car.z : c.z;
        if (Math.hypot(x - P.x, z - P.z) > 70) continue;
        put('e' + (c.id || c.car?.id), x, (c.car ? 2.6 : 2.35) + (c.sayT > 0 ? 0.55 : 0), z, 'eye' + (s < 1 && g.police.level < 2 ? ' hollow' : ''), '👁');
      }
      const m = g.mission.marker;
      if (m) put('obj', m.x, 3, m.z, 'obj', `◆ ${Math.round(Math.hypot(m.x - P.x, m.z - P.z))}m`);
    }
    for (const [k, el] of this.marks) if (!want.has(k)) { el.remove(); this.marks.delete(k); }
  }
}
