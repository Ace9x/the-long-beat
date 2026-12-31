// Game: owns the world, runs the simulation loop, routes events between systems.
import * as THREE from 'three';
import * as L from '../world/layout.js';
import { buildTextures, setAniso, setPhotoWalls, setTexDetail } from '../world/textures.js';
import { ModelLibrary, setModels } from '../render/models.js';
import { loadPhotoTextures, PHOTO } from '../render/photo.js';
import { City } from '../world/city.js';
import { OSMWorld, loadMap } from '../world/osmworld.js';
import { MapTraffic } from '../ai/maptraffic.js';
import { MapBeat } from './beat.js';
import { MapDirector } from './firsttour.js';
import { Train } from '../world/train.js';
import { createLook } from '../render/look.js';
import { Input } from '../core/input.js';
import { Audio } from '../core/audio.js';
import { SpatialHash, clamp, rand, pick } from '../core/util.js';
import { Vehicle, setCarGlowTexture } from '../entities/vehicle.js';
import { Player } from './player.js';
import { Combat } from './combat.js';
import { Effects } from './effects.js';
import { Rep } from './rep.js';
import { Missions } from './missions.js';
import { Cutscene } from './cutscene.js';
import { Traffic } from '../ai/traffic.js';
import { Crowd } from '../ai/peds.js';
import { CrowdLod } from '../ai/crowdlod.js';
import { ParkedFleet } from '../world/parkedfleet.js';
import { StreetFill } from '../world/streetfill.js';
import { Police } from '../ai/police.js';
import { Crimes } from '../ai/crimes.js';
import { civThink, civReact, perpThink, sees, lightFactor, say, rejoinRoutine } from '../ai/brain.js';
import { HUD } from '../ui/hud.js';
import { Menus } from '../ui/menus.js';
import { initialSettings } from './settings.js';
import { Environment } from '../world/environment.js';
import { ROAD } from '../entities/vehicle.js';

// ?map=grid|eny (remembered); default: the real East New York map
function chooseMap() {
  const q = new URLSearchParams(location.search).get('map');
  if (q) { const m = q.replace(/[^\w-]/g, ''); try { localStorage.setItem('longbeat.map', m); } catch { /* private mode */ } return m; }
  try { return localStorage.getItem('longbeat.map') || 'eny'; } catch { return 'eny'; }
}
const SPAWN = { x: L.aveX(3) + L.AW / 2 + 2.5, z: L.stZ(18) + 20 }; // 8th Ave & W 42nd St, the Deuce

export class Game {
  constructor() {
    const boot = initialSettings();
    this.settings = boot.settings;
    this._autoLow = boot.autoLow;
    this.era = this.settings.era;
    this.vehicles = []; this.peds = []; this.time = 0; this.paused = true; this.started = false; this.money = 250;
    this.carHash = new SpatialHash(16); this.pedHash = new SpatialHash(8); this.listeners = {};
    this.shake = 0; this.panic = 0; this.stats = { arrests: 0, crimesStopped: 0, missions: 0, frisks: 0 }; this.log = [];
    this.frustum = new THREE.Frustum(); this.debug = false; this.districts = {}; this.frames = 0;
  }
  async init() {
    await Promise.all(['Bungee', 'Oswald', 'VT323', 'Special Elite'].map(f => document.fonts.load(`20px "${f}"`).catch(() => {})));
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.3, 3200);
    this.look = createLook(this); // renderer, sky/lighting, fog, post — swappable (src/render/look.js)
    const r = this.renderer = this.look.renderer;
    this.sky = this.look.sky; this.post = this.look.post;
    this.env = this.look.env = this.sky.env = new Environment(this); // calendar, season, weather
    setAniso(Math.min(8, r.capabilities.getMaxAnisotropy()));
    // CC0 photo detail (brick, stone, asphalt, pavement); normal/roughness maps only above Low
    await loadPhotoTextures(r, { normals: this.settings.quality !== 'low' });
    setPhotoWalls(PHOTO.ready); setTexDetail(this.settings.quality === 'low' ? 1 : 2);
    this.T = buildTextures(); this.look.materials.setTextures(this.T);
    // optional glTF cars/people (public/models/manifest.json, or ?models=<name> for manifest.<name>.json); procedural fallback
    const mq = new URLSearchParams(location.search).get('models');
    this.models = await new ModelLibrary().load(`models/manifest${mq ? '.' + mq.replace(/[^\w-]/g, '') : ''}.json`, document.baseURI, { hi: this.settings.quality !== 'low' && !/[?&]lowpeople/.test(location.search), renderer: r });
    setModels(this.models); this.models.era = this.era;
    setCarGlowTexture(this.T.glow);
    // World: the real East New York street map (OpenStreetMap) by default; ?map=grid = the original Midtown grid
    // the story missions are built on.
    this.mapName = chooseMap();
    if (this.mapName !== 'grid') {
      try { this.city = new OSMWorld(this.scene, this.T, await loadMap(this.mapName)); L.setMap(this.city); this.mapMode = true; }
      catch (e) { console.warn('map load failed, using grid', e); this.mapName = 'grid'; }
    }
    if (!this.mapMode) this.city = new City(this.scene, this.T);
    this.train = this.mapMode ? { update() {}, noiseAt() { return 0; } } : new Train(this.scene, this.city, this.T);
    this.input = new Input(r.domElement);
    this.audio = new Audio();
    this.fx = new Effects(this.scene, this.T);
    this.combat = new Combat(this);
    this.rep = new Rep(this);
    this.hud = new HUD(this);
    this.player = new Player(this);
    this.traffic = this.mapMode ? new MapTraffic(this, this.city) : new Traffic(this);
    this.crowd = new Crowd(this);
    this.crowdLod = new CrowdLod(this);
    this.parkedFleet = new ParkedFleet(this);
    this.streetFill = new StreetFill(this);
    this.police = new Police(this);
    this.crimes = this.mapMode ? { active: [], update() {} } : new Crimes(this); // dispatch calls need the grid (not ported yet)
    this.cutscene = new Cutscene(this);
    this.mission = this.mapMode ? new MapDirector(this, this.city) : new Missions(this);
    this.menus = new Menus(this);
    // the player's unmarked car (a brown Fury-style detective sedan) parked at the curb
    this.headlight = new THREE.SpotLight(0xfff0d0, 0, 42, 0.42, 0.45, 2.0); this.scene.add(this.headlight); this.scene.add(this.headlight.target);
    if (this.mapMode) this.spawnOnMap();
    else { this.player.spawn(SPAWN.x, SPAWN.z, Math.PI); this.spawnPlayerCar(); }
    this.applySettings();
    this.setEra(this.era, true);
    addEventListener('resize', () => this.resize()); this.resize();
    this.last = performance.now();
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }
  // real-map start: on the corner of Pitkin Ave & Pennsylvania Ave, patrol car at the curb
  spawnOnMap() {
    const W = this.city;
    const j = W.junctions.find(q => { const n = [...q.roads].map(r => r.label); return n.includes('Pitkin Ave') && n.includes('Pennsylvania Ave'); }) || W.junctions[0];
    const pen = [...j.roads].find(r => r.label === 'Pennsylvania Ave') || [...j.roads][0];
    // the Pennsylvania Ave segment leaving the junction, and its direction
    let seg = null, dir = 1;
    for (const s of pen.segs) { if (Math.hypot(s.ax - j.x, s.az - j.z) < 2) { seg = s; dir = 1; break; } if (Math.hypot(s.bx - j.x, s.bz - j.z) < 2) { seg = s; dir = -1; break; } }
    seg ||= pen.segs[0];
    const dx = seg.dx * dir, dz = seg.dz * dir, nx = -dz, nz = dx;
    let side = 1;
    const sx = (k) => j.x + dx * 26 + nx * k * (seg.hw + 2.2), sz = (k) => j.z + dz * 26 + nz * k * (seg.hw + 2.2);
    if (L.isSolid(sx(1), sz(1))) side = -1;
    const px = sx(side), pz = sz(side);
    this.player.spawn(px, pz, Math.atan2(-dx, -dz));
    const c = new Vehicle(this.era === 1975 ? 'police' : 'sedan', this.era === 1975 ? '#fff' : '#3b2a1e', this.era, this.T);
    const cx = j.x + dx * 20 + nx * side * (seg.hw - 1.3), cz = j.z + dz * 20 + nz * side * (seg.hw - 1.3);
    c.setPose(cx, cz, side > 0 ? Math.atan2(-dx, -dz) : Math.atan2(dx, dz)); c.mode = 'physics'; c.keep = true; c.health = c.maxHealth = 130;
    this.scene.add(c.mesh); this.vehicles.push(c); this.myCar = c;
    this.mapSpawn = { x: px, z: pz };
  }
  spawnPlayerCar() {
    const c = new Vehicle('sedan', '#3b2a1e', this.era, this.T);
    c.setPose(L.aveX(3) + 8.6, SPAWN.z - 4, L.aveDir(3) > 0 ? 0 : Math.PI); c.mode = 'physics'; c.keep = true; c.health = c.maxHealth = 130;
    this.scene.add(c.mesh); this.vehicles.push(c); this.myCar = c;
  }
  resize() {
    this.look.resize(innerWidth, innerHeight, Math.min(devicePixelRatio, 2) * this.settings.renderScale);
    this.camera.aspect = innerWidth / innerHeight; this.camera.updateProjectionMatrix();
  }
  applySettings() {
    const s = this.settings;
    localStorage.setItem('longbeat.settings', JSON.stringify(s));
    this.look.applySettings(s);
    this.scene.traverse(o => { if (o.material && o.material.needsUpdate !== undefined && o.isMesh) o.material.needsUpdate = true; });
    this.traffic.density = s.traffic; this.crowd.density = s.peds;
    this.audio.setVolume(s.volume);
    this.camera.far = s.drawDist + 2600; this.camera.updateProjectionMatrix();
    if (this.renderer) this.resize();
  }
  setEra(era, initial) {
    this.era = era; this.settings.era = era;
    this.look.setEra(era);
    if (!initial) this.env.setEra(era);
    if (this.models) { this.models.era = era; if (this.player && !initial) this.player.rebuildHuman(); }
    if (!initial) {
      for (const c of [...this.traffic.cars]) if (c.driver !== 'player') this.removeVehicle(c);
      this.traffic.cars.length = 0;
      this.hud.toast(`ERA: ${era} — grade, livery, cars, lamps and graffiti density swapped`);
    }
  }
  // season touches: breath fog in the cold, open hydrants spraying on hot summer days
  seasonFx(dt) {
    const E = this.env, cam = this.camera.position;
    this._breathT = (this._breathT || 0) - dt;
    if (E.S.tempC < 5 && this._breathT <= 0) {
      this._breathT = 0.35;
      const who = [this.player.car ? null : { x: this.player.pos.x, z: this.player.pos.z, h: this.player.yaw }, ...this.nearPeds(cam.x, cam.z, 14)];
      for (const p of who) if (p && !p.dead && Math.random() < 0.3) { const fx = Math.sin(p.h), fz = Math.cos(p.h); this.fx.steam.emit(p.x + fx * 0.25, 1.62, p.z + fz * 0.25, fx * 0.5, 0.15, fz * 0.5, 1.1, 0.1, 0.45, 0.92, 0.93, 0.95, 0.22, 1.2, -0.05); }
    }
    const hot = E.season === 'summer' && E.cur.rain < 0.2 && this.sky.hour > 9 && this.sky.hour < 20;
    if (hot && this.city.hydrants) for (const h of this.city.hydrants) {
      if (!h.open || Math.abs(h.x - cam.x) > 70 || Math.abs(h.z - cam.z) > 70) continue;
      for (let k = 0; k < 3; k++) if (Math.random() < dt * 30) { const sp = 6 + Math.random() * 2.5, j = (Math.random() - 0.5) * 0.35; this.fx.steam.emit(h.x, 0.65, h.z, (h.nx + j * h.nz) * sp, 2.2 + Math.random(), (h.nz - j * h.nx) * sp, 0.9, 0.12, 0.6, 0.8, 0.86, 0.92, 0.5, 0.3, 9.8); }
    }
  }
  dateString() { return this.env.dateString(this.era); }
  // ---------------- spatial helpers ----------------
  nearCars(x, z, r) { return this.carHash.query(x, z, r + 4, []).filter(c => Math.abs(c.x - x) < r + 4 && Math.abs(c.z - z) < r + 4); }
  nearPeds(x, z, r) { return this.pedHash.query(x, z, r, []).filter(p => (p.x - x) ** 2 + (p.z - z) ** 2 < r * r); }
  inView(x, z, r = 2) {
    const d = Math.hypot(x - this.camera.position.x, z - this.camera.position.z);
    if (d > 240) return false;
    if (!this.frustum.intersectsSphere(new THREE.Sphere(new THREE.Vector3(x, 1.5, z), r))) return false;
    return L.hasLOS(this.camera.position.x, this.camera.position.z, x, z, 3);
  }
  removeVehicle(c) {
    this.scene.remove(c.mesh);
    const i = this.vehicles.indexOf(c); if (i >= 0) this.vehicles.splice(i, 1);
    const j = this.traffic.cars.indexOf(c); if (j >= 0) this.traffic.cars.splice(j, 1);
    c.removed = true;
  }
  removePed(p) {
    if (!p) return;
    this.scene.remove(p.human.root);
    for (const arr of [this.peds, this.crowd.peds, this.police.beat]) { const i = arr.indexOf(p); if (i >= 0) arr.splice(i, 1); }
    if (p.phone) { p.phone.busy = null; p.phone = null; }
    p.removed = true;
  }
  // Era phone infrastructure: '75 corner police call boxes ring the precinct directly (short call);
  // payphones are vandalised most in the '80s; by '95 some witnesses carry cell phones (cellRate).
  nearestPhone(x, z, maxD, tried = null) {
    let best = null, bd = maxD;
    const lists = this.era === 1975 ? [this.city.payphones, this.city.callboxes] : [this.city.payphones];
    for (const list of lists) for (const ph of list) {
      if (ph.busy || (tried && tried.has(ph))) continue;
      const d = Math.hypot(ph.x - x, ph.z - z); if (d < bd) { bd = d; best = ph; }
    }
    return best;
  }
  phoneBroken(ph) {
    if (ph.callbox) return false;
    const h = Math.abs(Math.sin(ph.x * 12.9898 + ph.z * 78.233 + this.era * 0.37) * 43758.5453) % 1;
    return h < ({ 1975: 0.15, 1985: 0.25, 1995: 0.08 }[this.era] ?? 0.2);
  }
  cellRate(x, z) {
    if (this.era === 1995) { const k = this.district(x, z).name; return k === 'midtown' || k === 'eastside' || k === 'garment' ? 0.4 : 0.22; }
    if (this.era === 1985) return this.district(x, z).name === 'midtown' ? 0.04 : 0; // the odd yuppie brick phone
    return 0;
  }
  district(x, z) {
    const bx = clamp(Math.floor(x / L.PX), 0, L.NBX - 1), bz = clamp(Math.floor(z / L.PZ), 0, L.NBZ - 1);
    const k = L.MAP ? 'eny' : L.district(bx, bz);
    if (!this.districts[k]) { const D = L.DISTRICTS[k] || { label: k.toUpperCase(), base: 50 }; this.districts[k] = { name: k, label: D.label, base: D.base, pressure: D.base }; }
    return this.districts[k];
  }
  // District crime pressure (0-100): stopped crimes push it down, ignored/escaped ones push it up; it feeds the Dispatch Director.
  addPressure(x, z, delta) { const d = this.district(x, z); d.pressure = clamp(d.pressure + delta, 0, 100); return d; }
  emit(t, d) { (this.listeners[t] || []).forEach(f => f(d)); }
  on(t, f) { (this.listeners[t] = this.listeners[t] || []).push(f); }
  say(p, k) { say(p, k); }
  camShake(k) { this.shake = Math.min(1.5, this.shake + k); }

  // ---------------- stimuli & crimes ----------------
  stimulus(ev) {
    const r = Math.max(ev.radius || 0, 45);
    for (const p of this.nearPeds(ev.x, ev.z, r)) {
      if (p.role === 'civ') civReact(p, ev, this);
      else if (p.role === 'perp' && ev.type === 'gunshot' && p.state === 'act') { p.flags.spooked = true; }
    }
    if (ev.type === 'gunshot') {
      this.panic = 6;
      // officers hear unexplained gunfire and come to look (not heat by itself)
      if (ev.actor === 'player' && this.police.level === 0 && !ev.crime && !this.player.recentThreat() && !this.mission.allowsFire) {
        for (const c of this.police.allCops) if (!c.dead && Math.hypot(c.x - ev.x, c.z - ev.z) < 90 && c.state === 'beat') { c.setState('investigate'); this.police.incident = { x: ev.x, z: ev.z }; }
      }
    }
  }
  // A crime committed by the player. Cops who see it react at once; civilians may become witnesses.
  crimeEvent(crime, x, z, severity = 1, opts = {}) {
    const ev = { type: 'crime', crime, x, z, severity, actor: 'player', victim: opts.victim, misconduct: opts.misconduct };
    if (this.player.isPoliceAction(ev)) return;
    const lf = lightFactor(this);
    let copSaw = null;
    for (const c of this.police.allCops) {
      if (c.dead || c === opts.victim) continue;
      if (sees(c.x, c.z, c.h, x, z, 60 * lf) || Math.hypot(c.x - x, c.z - z) < (opts.noisy ? 40 : 10)) { copSaw = c; break; }
    }
    if (!copSaw) for (const u of this.police.units) {
      if (sees(u.car.x, u.car.z, u.car.h, x, z, 70 * lf, 160) || (opts.noisy && Math.hypot(u.car.x - x, u.car.z - z) < 50)) { copSaw = u.crew[0]?.ped || { sayLine() {} }; break; }
    }
    if (copSaw) this.police.copWitnessed(ev, copSaw);
    if (opts.victim?.role === 'cop' && !copSaw) this.police.copWitnessed(ev, null);
    for (const p of this.nearPeds(x, z, 50)) if (p.role === 'civ' && p !== opts.victim) civReact(p, ev, this);
    this.rep.change({ rogue: severity * 4 }, null);
  }
  // ---------------- player verbs ----------------
  badgeFlash() {
    const P = this.player;
    P.lastBadgeT = this.time;
    this.hud.subtitle('DANNY', pick(['POLICE! NOBODY MOVE!', 'NYMP! FREEZE!', "Police! Hands where I can see 'em!"]));
    clearTimeout(this._subT); this._subT = setTimeout(() => this.hud.subtitle('', ''), 1800);
    // persuade witnesses on their way to a phone ("I'm handling it")
    for (const p of this.nearPeds(P.pos.x, P.pos.z, 7)) if ((p.state === 'witness' || p.state === 'calling') && p.report) {
      p.report.cancelled = true; p.sayLine('Okay, officer... you got it.'); rejoinRoutine(p);
      this.rep.change({ street: -3 }, 'Talked a witness out of calling');
    }
    // fellow officers stand down at REPORTED/BOLO if your badge is good and you're not rogue
    const pol = this.police;
    if (pol.level > 0 && pol.level <= 1 && this.rep.rogue < 100 && this.rep.badge >= 25) {
      const cop = pol.allCops.find(c => !c.dead && Math.hypot(c.x - P.pos.x, c.z - P.pos.z) < 14) || pol.units.find(u => Math.hypot(u.car.x - P.pos.x, u.car.z - P.pos.z) < 16);
      if (cop) { pol.clear('Unit on scene reports: it\'s Det. Quiñones, on the job. Disregard.'); this.rep.change({ iad: 3 }, 'Badge-flashed your way out'); (cop.sayLine ? cop : cop.crew[0]?.ped)?.sayLine?.('Sorry, Detective. Carry on.'); }
    }
    for (const p of this.nearPeds(P.pos.x, P.pos.z, 25)) { if (p.role === 'perp') p.flags.spooked = true; if (p.role === 'civ' && p.state === 'walk' && Math.random() < 0.4) { p.lookAt = { x: P.pos.x, z: P.pos.z }; p.setState('curious', 2); } }
  }
  enterCar(c) {
    const P = this.player;
    if (c.driver === 'perp' || c.dead && c.health <= -50) return;
    if (c.unit) { // any police car (patrol in lane mode, responder, roadblock): detach it from its unit first
      if (this.police.level < 2) this.hud.toast('You borrowed an RMP. The sergeant will hear about this.');
      const u = c.unit; c.unit = null; c.siren = false;
      if (u.cars) u.cars = u.cars.filter(k => k !== c);
      if (u.state === 'roadblock') { if (u.car === c && u.cars.length) u.car = u.cars[0]; }
      else if (u.car === c) { for (const cr of u.crew) if (cr.ped && !cr.ped.dead) cr.ped.setState('return'); u.state = 'leave'; u.remove = true; u.driver = null; }
    } else if (c.driver === 'ai' || c.mode === 'lane') {
      // commandeer with the badge
      const lx = Math.cos(c.h), lz = -Math.sin(c.h);
      const d = this.crowd.spawnCiv(c.x + lx * (c.halfW + 0.8), c.z + lz * (c.halfW + 0.8), null);
      d.h = c.h; d.fleeFrom = { x: c.x, z: c.z };
      if (this.rep.rogue >= 100) { d.setState('flee', 10); d.sayLine('HELP! CARJACKER!'); this.crimeEvent('carjacking', c.x, c.z, 1); }
      else { d.setState('angry', 3); d.sayLine(pick(["Hey! That's my car!", 'You gotta be kiddin’ me!', 'Who pays for the gas?!'])); this.rep.change({ street: -1 }, 'Commandeered a vehicle'); }
      d.p.civic = 0; this.hud.subtitle('DANNY', 'Police emergency! I need your car!');
      clearTimeout(this._subT); this._subT = setTimeout(() => this.hud.subtitle('', ''), 1800);
    }
    const i = this.traffic.cars.indexOf(c); if (i >= 0) this.traffic.cars.splice(i, 1);
    c.driver = 'player'; c.mode = 'physics'; c.keep = true; c.handbrake = false; c.drv = null;
    P.car = c; P.human.root.visible = false; P.aiming = false;
    P.camYaw = c.h + Math.PI;
    this.hud.toast(`${c.type.toUpperCase()} — [Q] siren/light · [Space] handbrake · [H] horn · [F] exit`);
  }
  findInteraction() {
    const P = this.player;
    if (this.choiceActive) return null;
    if (P.car) return null;
    const wi = this.mission.worldInteraction?.(); if (wi) return wi; // story objects (e.g. the hydrant Cadillac)
    let best = null, bd = 2.2;
    for (const p of this.nearPeds(P.pos.x, P.pos.z, 3)) {
      if (p.dead || p.flags.cuffed || p.removed) continue;
      const d = Math.hypot(p.x - P.pos.x, p.z - P.pos.z);
      if (d >= bd) continue;
      bd = d; best = p;
    }
    if (!best) return null;
    const p = best;
    if (p.role === 'perp' && (p.state === 'surrender' || p.state === 'down' || p.flags.found)) return { hold: 1.1, text: 'Cuff suspect', action: () => this.arrest(p) };
    if (p.flags.found && p.role !== 'cop') return { hold: 1.1, text: 'Arrest (contraband found)', action: () => this.arrest(p) };
    if ((p.state === 'witness' || p.state === 'calling') && p.report) return { text: 'Badge: "I\'m handling it"', action: () => this.badgeFlash(), alt: () => this.intimidate(p), altText: 'Intimidate' };
    if (p.flags.cashOffer) return { text: 'Voucher the cash (by the book)', action: () => { p.flags.cashOffer = 0; this.rep.change({ badge: 1 }, 'Vouchered cash'); }, alt: () => { this.money += p.flags.cashOffer; this.rep.change({ pad: 3 }, `Pocketed $${p.flags.cashOffer}`); p.flags.cashOffer = 0; }, altText: 'Pocket it' };
    const mi = this.mission.interaction(p); if (mi) return mi;
    if (p.role === 'civ' || (p.role === 'perp' && p.state !== 'fight' && p.state !== 'flee')) {
      if (p.state === 'frisked' || p.flags.frisked) return null;
      return { text: 'Stop & frisk', action: () => this.frisk(p) };
    }
    return null;
  }
  frisk(p) {
    this.stats.frisks++;
    p.flags.frisked = true; p.setState(p.role === 'perp' ? 'surrender' : 'frisked', 3); if (p.role === 'perp') p.surrT = 0;
    const cause = p.role === 'perp' || p.flags.suspicious;
    const pity = (this.friskPity = (this.friskPity || 0) + 1);
    const r = Math.random() - Math.min(0.3, pity * 0.04);
    let res;
    if (p.role === 'perp') res = p.contraband || 'a weapon';
    else res = r < 0.03 ? 'cash' : r < 0.10 ? 'a lead' : r < 0.20 ? 'a weapon' : r < 0.45 ? 'minor contraband' : null;
    if (res) this.friskPity = 0;
    if (!res) { this.hud.toast('Frisk: nothing. Just a guy going home.'); this.rep.change({ street: cause ? 0 : -2 }, cause ? null : 'Frisk without cause'); say(p, 'frisk'); return; }
    if (res === 'cash') { const amt = Math.round(rand(60, 400)); p.flags.cashOffer = amt; this.hud.toast(`Frisk: $${amt} in a rolled-up sock. [E] voucher · [G] pocket`); return; }
    if (res === 'a lead') { this.hud.toast('Frisk: a matchbook with an address on 11th Ave… "Smoke - Thurs".'); this.rep.change({ badge: 1 }, 'Got a lead'); return; }
    this.hud.toast(`Frisk: found ${res}. [Hold E] to arrest.`);
    p.flags.found = true;
    if (p.role !== 'perp') { p.role = 'perp'; p.p.toughness = rand(0.1, 0.6); p.setState('surrender'); p.surrT = 0; p.contraband = res; }
    this.rep.change({ badge: cause ? 2 : 1 }, `Frisk turned up ${res}`);
    if (p.cash > 300 && Math.random() < 0.6) p.flags.cashOffer = p.cash;
  }
  intimidate(p) {
    if (p.report) p.report.cancelled = true;
    p.sayLine("Okay! Okay! I didn't see nothin'!"); p.fleeFrom = this.player.pos; p.setState('flee', 8);
    this.rep.change({ street: -5, pad: 2, iad: 3 }, 'Intimidated a witness');
  }
  arrest(p) {
    if (p.flags.cuffed) return;
    p.flags.cuffed = true; p.flags.found = false; p.setState('cuffed'); p.human.showGun(false);
    this.audio.click(1200); this.stats.arrests++;
    if (this.mission.onArrest(p)) return;
    // bribe offer: the pad is always one decision away
    if (p.cash > 250 && Math.random() < 0.5) {
      this.choice(`Perp: "Look... there's $${p.cash} in my jacket. You didn't see me, I didn't see you."`, [
        { key: 'E', text: 'Book him. Voucher the cash.', act: () => this.booked(p, false) },
        { key: 'G', text: `Take the $${p.cash}. Let him walk.`, act: () => this.booked(p, true) },
      ]);
    } else this.booked(p, false);
  }
  booked(p, bribe) {
    if (bribe) {
      this.money += p.cash; p.flags.cuffed = false; p.setState('flee'); p.flags.spooked = true; p.flags.keep = false;
      const seen = this.nearPeds(p.x, p.z, 30).some(o => o.role === 'civ' && sees(o.x, o.z, o.h, p.x, p.z, 30));
      this.rep.change({ pad: 8, iad: seen ? 12 : 3 }, `Took a $${p.cash} bribe${seen ? ' — someone saw' : ''}`);
      return;
    }
    this.rep.change({ badge: 4, street: 3 }, `Collar: ${p.contraband ? 'possession of ' + p.contraband : 'street crime'}`);
    this.money += 50;
    this.hud.radio('CENTRAL', `Copy, Detective, one under. RMP en route for transport, ${L.locationName(p.x, p.z)}.`, 'good');
    p.flags.transport = 5;
  }
  choice(text, opts) { this.choiceActive = { opts }; this.hud.choice(text, opts); }
  big(t, s, dur = 5) { this.hud.big(t, s); clearTimeout(this._bigT); this._bigT = setTimeout(() => this.hud.big(''), dur * 1000); }
  busted() {
    if (this.over) return; this.over = true;
    this.big('BOOKED', 'Your own precinct processes you. Badge -10, fine $' + Math.round(this.money * 0.1) + '. The story goes on.');
    this.rep.change({ badge: -10 }, null); this.money = Math.round(this.money * 0.9);
    setTimeout(() => this.mapMode ? this.respawn(this.mapSpawn.x, this.mapSpawn.z) : this.respawn(L.aveX(3) + L.AW / 2 + 2, L.stZ(12) + 14), 4000);
  }
  wasted() {
    if (this.over) return; this.over = true;
    this.big('OFFICER DOWN', '10-13. Danny wakes up at St. Clare\'s. Medical bills: $' + Math.round(this.money * 0.05));
    this.money = Math.round(this.money * 0.95);
    setTimeout(() => this.mapMode ? this.respawn(this.mapSpawn.x, this.mapSpawn.z) : this.respawn(L.aveX(2) + L.AW / 2 + 2, L.stZ(20) + 14), 4000);
  }
  respawn(x, z) {
    this.over = false; this.police.clear(null); this.police.cold = null;
    if (this.player.car) { this.player.car.driver = null; this.player.car = null; }
    this.police.resetPerception();
    this.player.spawn(x, z, 0); this.player.clip = 15; this.player.reserve = Math.max(this.player.reserve, 45); this.player.surrendering = false; this.player.bustProgress = 0;
    this.hud.big('');
  }

  teleport(x, z) {
    const P = this.player;
    if (P.car) { P.car.x = x; P.car.z = z; P.car.vx = P.car.vz = 0; } else P.pos.set(x, L.CURB_H, z);
    P.camPos.set(x, 3, z + 4);
    this.police.resetPerception();
    for (const c of [...this.traffic.cars]) this.removeVehicle(c);
    for (const p of [...this.crowd.peds]) this.removePed(p);
    this.time = Math.max(this.time, 0); this.respawnBurst = 2;
  }
  // ---------------- main loop ----------------
  loop(now) {
    requestAnimationFrame(this.loop);
    if (this.manual) { this.last = now; return; }
    const dt = Math.min(0.05, (now - this.last) / 1000); this.last = now;
    this.frame(dt);
  }
  frame(dt) {
    const I = this.input;
    this.frames++;
    if (I.hit('Escape') || I.hit('KeyP')) { if (this.started) this.menus.togglePause(); }
    if (I.hit('F3')) this.debug = !this.debug;
    if (I.hit('F1')) document.getElementById('hud').classList.toggle('hidden');
    if (this.started && !this.paused) this.step(dt);
    else { this.look.update(0, 0, this.camera.position, this.era); if (!this.started) this.attract(dt); }
    this.render(dt);
    I.endFrame();
  }
  attract(dt) { // title-screen camera drift over the Deuce
    this.attractT = (this.attractT || 0) + dt;
    const t = this.attractT * 0.04;
    this.camera.position.set(L.aveX(4) + Math.cos(t) * 160, 70 + Math.sin(t * 0.7) * 15, L.stZ(16) + Math.sin(t) * 160);
    this.camera.lookAt(L.aveX(4), 10, L.stZ(16));
    this.city.update(this.camera.position, this.time, this.sky.night, this.settings.drawDist, this.era);
    this.train.update(dt, this.sky.night);
    this.look.update(dt, 0, this.camera.position, this.era);
  }
  step(dt) {
    const I = this.input;
    this.time += dt;
    this.camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse));
    this.env.update(dt); ROAD.grip = this.env.grip;
    this.look.update(dt, this.env.timeScale(), this.player.pos, this.era);
    this.respawnBurst = Math.max(0, (this.respawnBurst || 0) - dt);
    this.shake = Math.max(0, this.shake - dt * 3); this.panic = Math.max(0, this.panic - dt);
    // spatial hashes
    this.carHash.clear(); for (const c of this.vehicles) this.carHash.insert(c, c.x, c.z);
    this.pedHash.clear(); for (const p of this.peds) this.pedHash.insert(p, p.x, p.z);
    // choices
    if (this.choiceActive) {
      for (const o of this.choiceActive.opts) if (I.hit('Key' + o.key)) { const a = o.act; this.choiceActive = null; this.hud.choice(null); a(); break; }
    }
    const P = this.player;
    if (this.cutscene.active) { this.cutscene.update(dt, I); if (P.car) { P.car.throttle = 0; P.car.brake = 1; } }
    else if (!this.over && !this.choiceActive) P.update(dt, I);
    else if (P.car) { P.car.throttle = 0; P.car.brake = 1; }
    if (!P.car) this.audio.setEngine(false, 0, 0, 0);
    // AI
    this.police.update(dt);
    this.crimes.update(dt);
    this.mission.update(dt);
    // vehicle physics + collisions
    for (const c of this.vehicles) {
      if (c.mode === 'physics') {
        if (c.driver !== 'player' && !c.unit && !c.drv && c.driver !== 'perp') { c.throttle = 0; c.brake = Math.max(c.brake, 0.4); }
        c.physics(dt);
        if (c === P.car && c.lastImpact > 6 && performance.now() - c.impactT < 50) { this.audio.crash(c.x, c.z, c.lastImpact / 15); this.camShake(Math.min(1, c.lastImpact / 15)); c.lastImpact = 0; }
      }
    }
    this.carCollisions();
    this.traffic.update(dt);
    this.updatePeds(dt);
    this.crowd.update(dt);
    this.crowdLod.update(this.time);
    this.parkedFleet.update(this.camera.position);
    this.streetFill.update(this.camera.position);
    this.rep.update(dt);
    // cars hitting people
    for (const c of this.vehicles) if (c.speed > 3) this.carHitsPeds(c);
    // visuals
    const cp = this.camera.position;
    for (const c of this.vehicles) { c.setLOD(c === P.car || Math.hypot(c.x - cp.x, c.z - cp.z) < 45); c.syncMesh(dt, this.sky.night, this.time); this.fx.carSmoke(c, dt); }
    if (!this.cutscene.active) P.updateCamera(dt);
    this.fx.vents(this.city.vents, this.camera.position, dt, this.sky.night);
    this.fx.update(dt);
    this.train.update(dt, this.sky.night);
    this.city.update(this.camera.position, this.time, this.sky.night, this.settings.drawDist, this.era);
    // player car headlight
    const hl = this.headlight;
    if (P.car && this.sky.night > 0.2) { const c = P.car; hl.intensity = 10 * this.sky.night; hl.position.set(c.x + Math.sin(c.h) * 2.6, 0.8, c.z + Math.cos(c.h) * 2.6); hl.target.position.set(c.x + Math.sin(c.h) * 20, 0, c.z + Math.cos(c.h) * 20); }
    else hl.intensity = 0;
    // audio
    const A = this.audio; A.listener.x = this.camera.position.x; A.listener.z = this.camera.position.z; A.listener.yaw = this.player.camYaw + Math.PI;
    let steam = 0; for (const v of this.city.vents) { const d = Math.hypot(v.x - P.pos.x, v.z - P.pos.z); if (d < 25) steam = Math.max(steam, 1 - d / 25); }
    A.ambience(dt, { night: this.sky.night, steam, rain: Math.max(this.env.cur.rain, this.env.cur.snow * 0.2), train: this.train.noiseAt(P.pos.x, P.pos.z) });
    this.seasonFx(dt);
    this.hud.update(dt);
  }
  carCollisions() {
    const cars = this.vehicles;
    for (const a of cars) {
      if (a.mode === 'parked') continue;
      for (const b of this.nearCars(a.x, a.z, 8)) {
        if (b === a || b.id < a.id && b.mode !== 'parked') continue;
        if (a.mode !== 'physics' && b.mode !== 'physics') continue;
        this.collidePair(a, b);
      }
    }
  }
  collidePair(a, b) {
    const offs = (c) => { const o = c.halfL - c.halfW, fx = Math.sin(c.h), fz = Math.cos(c.h); return [[c.x - fx * o, c.z - fz * o], [c.x, c.z], [c.x + fx * o, c.z + fz * o]]; };
    const pa = offs(a), pb = offs(b), ra = a.halfW + 0.05, rb = b.halfW + 0.05;
    let nx = 0, nz = 0, pen = 0;
    for (const p of pa) for (const q of pb) {
      const dx = q[0] - p[0], dz = q[1] - p[1], d = Math.hypot(dx, dz);
      if (d < ra + rb && d > 1e-4) { const pp = ra + rb - d; if (pp > pen) { pen = pp; nx = dx / d; nz = dz / d; } }
    }
    if (pen <= 0) return;
    const mm = (c) => c.def.mass * (c.mode === 'lane' ? 3 : c.mode === 'parked' ? (c.roadblock ? 6 : 2.5) : 1);
    const ma = mm(a), mb = mm(b);
    const ia = 1 / ma, ib = 1 / mb, sum = ia + ib;
    if (a.mode === 'physics') { a.x -= nx * pen * ia / sum; a.z -= nz * pen * ia / sum; }
    if (b.mode === 'physics') { b.x += nx * pen * ib / sum; b.z += nz * pen * ib / sum; }
    const rel = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
    if (rel >= 0) return;
    const j = -(1.3) * rel / sum;
    const hit = Math.abs(rel);
    for (const [c, s, inv] of [[a, -1, ia], [b, 1, ib]]) {
      if (c.mode === 'lane' && hit > 2) { c.mode = 'physics'; c.recoverT = 0; if (c.unit && c.unit.state === 'patrol') this.police.activate(c.unit); }
      if (c.mode === 'physics') { c.vx += s * nx * j * inv; c.vz += s * nz * j * inv; c.w += (Math.random() - 0.5) * hit * 0.08; }
      c.impact(hit);
    }
    const PC = this.player.car;
    if (PC && (a === PC || b === PC)) { const o = a === PC ? b : a; if (o.unit?.pit && hit > 0.35) { const lat = (o.x - PC.x) * Math.cos(PC.h) - (o.z - PC.z) * Math.sin(PC.h); if (Math.abs(lat) > PC.halfW * 0.55) this.police.onPit(o.unit, PC); } }
    if (hit > 3) {
      const P = this.player;
      this.audio.crash((a.x + b.x) / 2, (a.z + b.z) / 2, hit / 12);
      if (a === P.car || b === P.car) {
        this.camShake(Math.min(1.2, hit / 10));
        const other = a === P.car ? b : a;
        if (other.unit && hit > 4.2 && this.police.level < 2) { // grace: no stars for bumping a cop car under ~15 km/h
          if (this.time - (this.police.lastBumpT || -10) > 3) { this.police.lastBumpT = this.time; } else this.crimeEvent('ramming a police car', other.x, other.z, 1, {});
        } else if (other.driver === 'ai' && hit > 5) {
          if (this.time - (other.honkT || -9) > 2) { other.honkT = this.time; this.audio.honk(other.x, other.z, 0.8); }
          if (hit > 9) this.crimeEvent('reckless driving', other.x, other.z, 0.6, {});
        }
      }
    }
  }
  carHitsPeds(c) {
    const fx = Math.sin(c.h), fz = Math.cos(c.h);
    for (const p of this.nearPeds(c.x, c.z, c.halfL + 1)) {
      if (p.dead || p.hitCd > this.time) continue;
      if (c.unit && p.role === 'cop') continue; // RMPs crawl around their own officers
      const dx = p.x - c.x, dz = p.z - c.z, lf = dx * fx + dz * fz, lr = dx * fz - dz * fx;
      if (Math.abs(lf) > c.halfL + 0.3 || Math.abs(lr) > c.halfW + 0.3) continue;
      const sp = c.speed;
      p.hitCd = this.time + 1;
      p.x += fx * 1.5 + (lr > 0 ? fz : -fz) * 1.2; p.z += fz * 1.5 + (lr > 0 ? -fx : fx) * 1.2;
      this.audio.punch(p.x, p.z);
      p.hurt(sp * 7, c.driver === 'player' ? 'player' : 'car', sp > 13);
      if (!p.dead) p.setState('down', 5);
      if (c.driver === 'player') {
        if (p.role === 'civ') this.crimeEvent(p.dead ? 'vehicular homicide' : 'hit and run', p.x, p.z, p.dead ? 2 : 1, { victim: p });
        else if (p.role === 'cop') this.crimeEvent(p.dead ? 'cop killed' : 'assault on officer', p.x, p.z, 2, { victim: p });
        else if (p.role === 'perp') this.rep.change({ street: -2 }, 'Ran down a suspect');
        this.camShake(0.5);
      }
    }
  }
  updatePeds(dt) {
    const P = this.player.pos, cam = this.camera.position;
    for (let k = this.peds.length - 1; k >= 0; k--) {
      const p = this.peds[k];
      if (p.removed) continue;
      const d = Math.hypot(p.x - P.x, p.z - P.z);
      // AI LOD (design doc §10.1): <40 m every frame, 40-120 m at 5 Hz, beyond at 1 Hz
      p.updateAcc += dt;
      p.x += p.vx * dt; p.z += p.vz * dt; // integrate every frame; think at LOD rate
      const period = d < 40 ? 0 : d < 120 ? 0.2 : 1;
      if (p.updateAcc < period) { this.placePed(p, dt, d, false); continue; }
      const sdt = p.updateAcc; p.updateAcc = 0;
      if (p.rejoin) { p.rejoin = false; rejoinRoutine(p); }
      if (p.sayT > 0) p.sayT -= sdt;
      if (p.flags.transport > 0) { p.flags.transport -= sdt; if (p.flags.transport <= 0) { this.removePed(p); continue; } }
      if (p.dead && p.state !== 'dead') p.setState('dead');
      if (p.state === 'scripted') this.scripted(p, sdt);
      else if (p.role === 'cop') { /* police.copThink runs in police.update */ }
      else if (p.role === 'perp') perpThink(p, sdt, this);
      else civThink(p, sdt, this);
      if (p.removed) continue;
      if (p.state !== 'walk' && p.state !== 'beat') { const r = L.resolveCircle(p.x, p.z, 0.3); p.x = r.x; p.z = r.z; }
      // separation
      if (d < 40 && !p.dead) for (const o of this.nearPeds(p.x, p.z, 0.7)) {
        if (o === p || o.dead) continue;
        const dx = p.x - o.x, dz = p.z - o.z, dd = Math.hypot(dx, dz) || 1, push = (0.6 - dd) * 0.5;
        if (push > 0) { p.x += dx / dd * push; p.z += dz / dd * push; }
      }
      // Keep walkers out of the player's body. The player only shoves people he walks into.
      if (!this.player.car && !p.dead) {
        const dx = p.x - this.player.pos.x, dz = p.z - this.player.pos.z, dd = Math.hypot(dx, dz) || 1;
        const push = 0.92 - dd;
        if (push > 0) { p.x += dx / dd * push; p.z += dz / dd * push; }
      }
      this.placePed(p, sdt, d, true);
    }
    void cam;
  }
  scripted(p, dt) {
    p.anim = p.scriptAnim || p.anim || 'idle'; p.speed = 0; p.vx = p.vz = 0;
    if (p.faceTarget && !p.faceTarget.removed) p.h = Math.atan2(p.faceTarget.x - p.x, p.faceTarget.z - p.z);
    if (p.chase && !p.chase.removed) {
      const dx = p.chase.x - p.x, dz = p.chase.z - p.z, d = Math.hypot(dx, dz);
      if (d > 10) { p.vx = dx / d * 3.2; p.vz = dz / d * 3.2; p.speed = 3.2; p.h = Math.atan2(dx, dz); p.anim = 'run'; } else p.anim = 'idle';
    }
  }
  placePed(p, dt, d, full) {
    const h = p.human;
    const vis = d < 115;
    h.root.visible = vis && !p.hiddenInCar;
    if (!vis) return;
    h.mesh.castShadow = d < 32;
    h.root.position.set(p.x, L.surfaceAt(p.x, p.z) === 'road' ? 0 : L.CURB_H, p.z);
    h.root.rotation.y = p.h;
    if (full && d < 90) h.pose(p.dead ? 'dead' : p.anim, p.animSpeed || p.speed, dt, { cuffed: p.flags.cuffed });
  }
  render(dt) { this.look.render(dt); }
}
