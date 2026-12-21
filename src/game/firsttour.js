// Chapter 1 "THE HOLLOW", mission M2: FIRST TOUR — January 1975 (story doc §6.2).
// Playable on the real East New York map (fictional Seven-Four precinct, Calloway Flats).
// Beats: Mulcahy's walk-and-talk → purse snatcher (sprint, tackle, cuff) → badge to calm the crowd →
// frisk the nervous kid outside the bodega → the hydrant ticket (write it / leave it) → free beat.
// Start it from the title screen or with ?story=firsttour. Fictional characters only.
import { Ped, moveAway, steerTo } from '../ai/peds.js';
import { faceTo } from '../ai/brain.js';
import { randomLook } from '../entities/human.js';
import { Vehicle } from '../entities/vehicle.js';
import { MapBeat } from './beat.js';
import { dampAngle, pick } from '../core/util.js';

const WALK_LINES = [
  'Morning, kid. Bitter one. Half the streetlights are out again, service cuts. City\'s broke.',
  'Every store on this strip knows your face by Friday. Make it a good one.',
  'You walk the beat, you learn the beat. Who\'s open early, who\'s sleeping in a doorway, who owes who.',
  'There\'s the law, and there\'s the job, kid. The job feeds your mother.',
];

export class FirstTour {
  constructor(game, world) {
    this.g = game; this.w = world; this.step = 'idle'; this.busy = false; this.allowsFire = false; this.marker = null;
    this.objective = ''; this.t = 0; this.cast = []; this.flags = {}; this.beat = null;
  }
  setObjective(t) { this.objective = t; this.g.hud.objective(t); }
  get(id) { void id; return null; }
  get P() { const p = this.g.player; return p.car ? p.car : p.pos; }

  mk(look, role, x, z, name) {
    const p = new Ped(this.g, look, role); p.x = x; p.z = z; p.flags.keep = true; p.flags.mission = true; p.name = name;
    this.g.peds.push(p); this.cast.push(p); return p;
  }
  // a sidewalk point dmin..dmax metres from (x,z), preferring the direction (dx,dz) when given
  sidewalk(x, z, dmin, dmax, dx = 0, dz = 0) {
    const W = this.w; let best = null, bs = -1e9;
    for (let k = 0; k < 40; k++) {
      const s = W.sidewalkSpot(x, z, dmin, dmax); if (!s) continue;
      const d = Math.hypot(s.x - x, s.z - z), dot = dx || dz ? ((s.x - x) * dx + (s.z - z) * dz) / (d || 1) : 0;
      const sc = dot * 10 - Math.abs(d - (dmin + dmax) / 2) * 0.05;
      if (sc > bs) { bs = sc; best = s; }
    }
    return best || { x: x + dmin, z };
  }
  follow(m, dt, side = 1.4) {
    const P = this.g.player; if (!m || m.dead || m.removed) return;
    const px = P.car ? P.car.x : P.pos.x, pz = P.car ? P.car.z : P.pos.z, yaw = P.car ? P.car.h : P.yaw;
    m.hiddenInCar = !!P.car;
    const tx = px + Math.cos(yaw) * side - Math.sin(yaw) * 0.6 * side, tz = pz - Math.sin(yaw) * side - Math.cos(yaw) * 0.6 * side;
    const dx = tx - m.x, dz = tz - m.z, d = Math.hypot(dx, dz);
    if (P.car || d > 40) { m.x = tx; m.z = tz; m.vx = m.vz = 0; m.speed = 0; m.anim = 'idle'; }
    else if (d > 0.8) { const s = Math.min(d > 6 ? 4.2 : P.speed > 2.5 ? 3.6 : 1.5, d / Math.max(dt, 1e-3)); m.vx = dx / d * s; m.vz = dz / d * s; m.speed = s; m.h = dampAngle(m.h, Math.atan2(dx, dz), 8, dt); m.anim = s > 2.5 ? 'run' : 'walk'; m.animSpeed = s; }
    else { m.vx = m.vz = 0; m.speed = 0; m.anim = 'idle'; m.h = dampAngle(m.h, yaw, 4, dt); }
  }
  stand(p, face, dt) { if (!p || p.removed || p.downed || p.state !== 'scripted') return; p.vx = p.vz = 0; p.speed = 0; p.anim = 'idle'; if (face) faceTo(p, face.x, face.z, dt); }
  dist(a, b = this.P) { return Math.hypot(a.x - b.x, a.z - b.z); }

  start() {
    const g = this.g; this.cleanup();
    if (g.era !== 1975) g.setEra(1975);
    // January 1975, a cold overcast morning
    g.env.month = 1; g.env.day = 15; g.env.season = g.settings.season && g.settings.season !== 'auto' ? g.settings.season : 'winter';
    if (!g.settings.weather || g.settings.weather === 'auto') g.settings.weather = 'overcast';
    g.env.snapNext = true; g.env.update(0);
    if (!g.settings.tod || g.settings.tod === 'auto') g.sky.hour = 8.2;
    const P = g.player.pos, yaw = g.player.yaw, fx = Math.sin(yaw), fz = Math.cos(yaw);
    this.step = 'intro'; this.busy = true; this.flags = {}; this.hinted = false;
    const s = this.sarge = this.mk(randomLook('cop'), 'cop', P.x + Math.cos(yaw) * 1.5, P.z - Math.sin(yaw) * 1.5, 'Sgt. Mulcahy');
    s.walkSpeed = 1.4; s.health = 300; s.state = 'escort';
    const t = this.teddy = this.mk(randomLook('cop'), 'cop', P.x - Math.cos(yaw) * 1.6, P.z + Math.sin(yaw) * 1.6, 'Officer Teddy');
    t.walkSpeed = 1.4; t.health = 300; t.state = 'escort';
    const c = this.sidewalk(P.x, P.z, 35, 70, fx, fz); this.corner = { x: c.x, z: c.z };
    const cam = (ox, oy, oz) => [P.x + ox, oy, P.z + oz];
    g.cutscene.play([
      { cam: cam(0, 120, 60), look: [P.x, 0, P.z - 40], dur: 5.5, text: 'THE LONG BEAT', sub: 'CHAPTER 1: THE HOLLOW  ·  JANUARY 1975', style: 'title' },
      { cam: cam(-30, 16, 45), look: [P.x, 3, P.z], dur: 6, text: 'New York. Nineteen seventy-five. The city was broke... and everybody had a price.', speaker: 'NARRATION', style: 'type' },
      { cam: cam(fx * 3 + 4, 2.2, fz * 3 + 4), look: [P.x, 1.5, P.z], dur: 6.5, text: 'I was twenty-four. A fresh shield. I thought I could stay clean.', speaker: 'DANNY QUIÑONES', style: 'type' },
      { cam: [s.x + 2.5, 1.9, s.z + 2.5], look: [s.x, 1.6, s.z], dur: 6.5, text: 'First tour in the Seven-Four, kid. Calloway Flats. Stick with me and Teddy and keep your eyes open.', speaker: 'SGT. MULCAHY', style: 'sub' },
    ], () => this.toWalk());
  }
  toWalk() {
    this.step = 'walk'; this.busy = false; this.walkT = 0; this.lineI = 0; this.walked = 0;
    this.marker = { ...this.corner };
    this.setObjective('Walk the beat with Sgt. Mulcahy — follow the marker');
    this.g.hud.radio('MULCAHY', WALK_LINES[0], 'story');
  }
  startSnatch() {
    const g = this.g, P = g.player.pos, yaw = g.player.yaw, fx = Math.sin(yaw), fz = Math.cos(yaw);
    const v = this.sidewalk(P.x, P.z, 16, 30, fx, fz);
    const vl = randomLook('civ'); vl.female = true;
    this.victim = this.mk(vl, 'civ', v.x, v.z, 'Mrs. Alvarez'); this.victim.setState('scripted');
    const sn = this.sidewalk(v.x, v.z, 3, 6);
    this.snatcher = this.mk(randomLook('perp'), 'perp', sn.x, sn.z, 'Purse snatcher');
    this.snatcher.runSpeed = 5.6; this.snatcher.p.toughness = 0.3; this.snatcher.contraband = 'a stolen purse';
    this.crowd = [];
    for (let i = 0; i < 3; i++) { const c = this.sidewalk(v.x, v.z, 3, 8); const p = this.mk(randomLook('civ'), 'civ', c.x, c.z, 'Bystander'); p.setState('scripted'); this.crowd.push(p); }
    this.step = 'snatch'; this.marker = null;
    g.audio.radio();
    g.hud.radio('CENTRAL', 'Seven-Four units, purse snatch in progress near your post. Suspect on foot. See the complainant.', 'alert');
    this.setObjective('Stop the purse snatcher — sprint [Shift] and tackle [LMB]');
    this.victim.sayLine('MY PURSE! HE TOOK MY PURSE!', 4);
    this.snatcher.setState('flee'); this.snatcher.sayLine('Out the way!', 2);
  }
  onCuffed() {
    const g = this.g;
    const P = g.player.pos;
    this.step = 'crowd'; this.crowdT = 0; this.badgeAt = g.player.lastBadgeT || -1; this.marker = null;
    g.rep.change({ badge: 3, street: 2 }, 'First collar: purse snatcher');
    this.teddy.sayLine('Nice collar, Danny! First one!', 4);
    this.sarge.sayLine('Not bad, kid. Now the crowd. Everybody\'s got an opinion.', 4);
    // bystanders come over from wherever the chase ended: put them on the sidewalk a few metres off, out of arm's reach
    for (const p of this.crowd) { if (this.dist(p) > 12) { const c = this.sidewalk(P.x, P.z, 6, 11); p.x = c.x; p.z = c.z; p.nav = null; } }
    for (const p of this.crowd) { p.setState('scripted'); p.sayLine(pick(['He didn\'t do nothin\'!', 'Cops!', 'That boy\'s just a kid!', 'Leave him alone!']), 4); }
    if (this.victim) { this.victim.setState('scripted'); this.victim.sayLine('Thank you, officer. Thank you.', 4); }
    this.setObjective('A crowd is gathering — flash your badge and shout [Q] to calm them');
    if (this.crowd[0]) this.marker = this.crowd[0];
  }
  toFrisk() {
    const g = this.g, P = g.player.pos;
    const k = this.sidewalk(P.x, P.z, 18, 34);
    this.teen = this.mk(randomLook('civ'), 'civ', k.x, k.z, 'Nervous kid'); this.teen.setState('scripted'); this.teen.flags.suspicious = true;
    this.step = 'frisk'; this.marker = { x: k.x, z: k.z };
    this.sarge.sayLine('See that kid by the bodega? Keeps looking over his shoulder. Go talk to him.', 5);
    this.setObjective('Talk to the nervous kid outside the bodega — stop & frisk [E]');
  }
  afterFrisk() {
    if (this.step !== 'frisk') return;
    const g = this.g;
    this.step = 'friskTalk'; this.busy = true; this.marker = null;
    g.cutscene.play([
      { cam: [this.teen.x + 3, 2, this.teen.z + 3], look: [this.teen.x, 1.4, this.teen.z], dur: 5, text: 'Cause, kid. You need a reason. Or a good story. Remember that.', speaker: 'SGT. MULCAHY', style: 'sub' },
    ], () => this.toTicket());
  }
  toTicket() {
    const g = this.g, W = this.w, P = g.player.pos;
    let hy = null, bd = 1e9;
    for (const h of W.hydrants || []) { const d = Math.hypot(h.x - P.x, h.z - P.z); if (d > 12 && d < bd) { bd = d; hy = h; } }
    if (!hy) hy = { x: P.x + 20, z: P.z, nx: 1, nz: 0 };
    this.hydrant = hy;
    const hit = W.nearSeg(hy.x, hy.z, 20, s => !s.road.svc);
    let cx = hy.x + (hy.nx || 1) * 4, cz = hy.z + (hy.nz || 0) * 4, ch = 0;
    if (hit) { // in the road, a lane out from the hydrant, pointing along the street: double-parked
      const q = hit.q, s = hit.s, ox = hy.x - q.x, oz = hy.z - q.z, ol = Math.hypot(ox, oz) || 1;
      cx = hy.x - ox / ol * 3.2; cz = hy.z - oz / ol * 3.2; ch = Math.atan2(s.dx, s.dz);
    }
    const car = this.cad = new Vehicle('sedan', '#efe9dc', g.era, g.T);
    car.setPose(cx, cz, ch); car.mode = 'parked'; car.keep = true; g.scene.add(car.mesh); g.vehicles.push(car);
    this.step = 'ticket'; this.busy = false; this.marker = { x: cx, z: cz };
    g.hud.radio('MULCAHY', 'Look at that. A Cadillac, double-parked at the hydrant like it owns the block.', 'story');
    this.setObjective('The Cadillac at the hydrant — walk up to it');
  }
  ticketChoice() {
    const g = this.g; this.step = 'ticketChoice'; this.busy = true; this.marker = null;
    g.choice('Mulcahy: "Nobody writes tickets in this house, kid. Tickets are favors."', [
      { key: 'E', text: 'Write the ticket anyway.', act: () => this.ticket('write') },
      { key: 'G', text: 'Leave it. Walk on.', act: () => this.ticket('leave') },
    ]);
  }
  ticket(choice) {
    const g = this.g; this.flags.ticket = choice; this.busy = true; this.step = 'ticketResult';
    try { localStorage.setItem('tlb_ch1_ticket', choice); } catch (e) { void e; }
    const car = [this.cad.x + 4, 2.2, this.cad.z + 5], look = [this.cad.x, 1, this.cad.z];
    const sg = [this.sarge.x + 2.5, 1.9, this.sarge.z + 2.5], sl = [this.sarge.x, 1.6, this.sarge.z];
    if (choice === 'write') {
      g.rep.change({ badge: 2, pad: -2 }, 'Wrote the hydrant ticket');
      g.cutscene.play([
        { cam: car, look, dur: 6, text: 'You write it. Mulcahy takes the book out of your hand, tears the ticket in half, and smiles.', speaker: 'NARRATION', style: 'type' },
        { cam: sg, look: sl, dur: 6, text: 'That Caddy belongs to Sonny Bats, kid. Some favors you don\'t know you\'re doing.', speaker: 'SGT. MULCAHY', style: 'sub' },
      ], () => this.finish());
    } else {
      g.rep.change({ pad: 2 }, 'Left the hydrant ticket unwritten');
      g.cutscene.play([
        { cam: car, look, dur: 6, text: 'You walk on. Mulcahy pats your shoulder. "Smart kid."', speaker: 'NARRATION', style: 'type' },
        { cam: sg, look: sl, dur: 5.5, text: 'That Caddy belongs to Sonny Bats. See? You\'re learning the neighborhood already.', speaker: 'SGT. MULCAHY', style: 'sub' },
      ], () => this.finish());
    }
  }
  finish() {
    const g = this.g; this.step = 'done'; this.busy = true; this.marker = null;
    g.stats.missions++;
    g.cutscene.play([
      { cam: [g.player.pos.x, 90, g.player.pos.z + 70], look: [g.player.pos.x, 0, g.player.pos.z - 30], dur: 7, text: 'FIRST TOUR — COMPLETE', sub: 'The beat goes on. Walk Calloway Flats with Sgt. Mulcahy.', style: 'title' },
    ], () => {
      // hand over to the free beat, keeping Mulcahy at Danny's shoulder
      const beat = this.beat = new MapBeat(g, this.w), sarge = this.sarge;
      this.releaseCast(p => p === sarge);
      g.mission.cur = beat;
      beat.start();
      if (sarge && !sarge.removed) { if (beat.sarge && beat.sarge !== sarge) g.removePed(beat.sarge); beat.sarge = sarge; sarge.state = 'escort'; }
      g.hud.toast(`Chapter 1: hydrant ticket ${this.flags.ticket === 'write' ? 'written' : 'left unwritten'}`);
    });
  }

  onArrest(p) {
    if (p !== this.snatcher || !['snatch', 'chase', 'down'].includes(this.step)) return false;
    this.onCuffed(); return true;
  }
  interaction(p) {
    if (p === this.sarge || p === this.teddy) return { text: p === this.sarge ? 'Talk to Mulcahy' : 'Talk to Teddy', action: () => p.sayLine(p === this.sarge ? pick(WALK_LINES) : 'Long night last night. Coffee first, kid.', 4) };
    if (p === this.teen && this.step === 'frisk') return { text: 'Stop & frisk the kid', action: () => { this.g.frisk(p); this.afterFrisk(); } };
    if (p === this.victim && ['snatch', 'chase', 'down'].includes(this.step)) return { text: 'Ask what happened', action: () => p.sayLine('He grabbed it and ran! Get him, officer!', 3) };
    if (p.flags.mission) return { text: 'Talk', action: () => p.sayLine(pick(['Morning, officer.', 'Cold one today.', 'Keep the street safe, okay?']), 3) };
    return null;
  }
  worldInteraction() {
    if (this.step !== 'ticket' || !this.cad || this.g.player.car) return null;
    const P = this.g.player.pos; if (Math.hypot(this.cad.x - P.x, this.cad.z - P.z) > 4.2) return null;
    return { text: 'Check the Cadillac at the hydrant', action: () => this.ticketChoice() };
  }

  update(dt) {
    const g = this.g, P = g.player.pos; this.t += dt;
    const st = this.step;
    if (['walk', 'snatch', 'chase', 'down', 'crowd', 'frisk', 'ticket'].includes(st)) { this.follow(this.sarge, dt, 1.4); this.follow(this.teddy, dt, -1.5); }
    switch (st) {
      case 'walk': {
        this.walkT += dt;
        if (this.walkT > 7 * (this.lineI + 1) && this.lineI < WALK_LINES.length - 1) { this.lineI++; g.hud.radio('MULCAHY', WALK_LINES[this.lineI], 'story'); }
        this.walked += g.player.speed * dt;
        if (this.dist(this.corner) < 9 || this.walked > 55) this.startSnatch();
        break;
      }
      case 'snatch': case 'chase': case 'down': {
        const s = this.snatcher; if (!s) break;
        this.stand(this.victim, s, dt);
        for (const p of this.crowd) this.stand(p, s, dt);
        if (s.dead) { s.dead = false; s.health = 1; s.setState('down', 4); }
        if (s.flags.cuffed) { this.onCuffed(); break; }
        if (s.state === 'down' || s.state === 'surrender') {
          this.step = 'down'; this.marker = { x: s.x, z: s.z };
          this.setObjective(s.state === 'down' ? 'Snatcher is down — cuff him [hold E]' : 'Snatcher gave up — cuff him [hold E]');
          // a downed perp gets back up after a while; keep him down until cuffed so the beat can't stall
          if (s.state === 'down' && s.stateT < 3) s.stateT = 6;
          break;
        }
        this.step = 'chase';
        if (s.state !== 'flee') s.setState('flee');
        const d = this.dist(s);
        if (d > 70) { steerTo(s, P.x, P.z, 3.2, dt, 6); s.anim = 'run'; } // tired: drifts back toward the block
        else { const sp = d > 25 ? 5.0 : 5.6; moveAway(s, P.x, P.z, sp, dt); s.anim = 'run'; s.animSpeed = s.speed; }
        this.marker = { x: s.x, z: s.z };
        break;
      }
      case 'crowd': {
        // the bystanders drift over and gather around Danny and the collar
        for (const p of this.crowd) { if (!p || p.removed || p.downed) continue; const d = this.dist(p);
          if (d > 3.2) { steerTo(p, P.x, P.z, 1.6, dt, 8); p.anim = 'walk'; p.animSpeed = p.speed; } else this.stand(p, P, dt); }
        this.stand(this.victim, this.snatcher, dt);
        this.crowdT += dt;
        const near = this.crowd.some(p => this.dist(p) < 9);
        if ((g.player.lastBadgeT || -1) > this.badgeAt && near) {
          for (const p of this.crowd) p.sayLine('Alright, alright...', 3);
          g.rep.change({ street: 2 }, 'Calmed the crowd');
          this.teddy.sayLine('That\'s how you do it.', 3);
          this.toFrisk();
        } else if (this.crowdT > 25) { g.hud.radio('MULCAHY', 'Let \'em yell, kid. Come on.', 'story'); this.toFrisk(); }
        break;
      }
      case 'frisk': {
        this.stand(this.teen, P, dt);
        if (this.teen?.flags.frisked) this.afterFrisk();
        break;
      }
      case 'ticket': {
        if (this.cad && this.dist(this.cad) < 4.2 && !this.hinted) { this.hinted = true; this.setObjective('The Cadillac at the hydrant — [E] to check it'); }
        break;
      }
    }
  }

  releaseCast(keep = () => false) {
    for (const p of this.cast) if (p && !p.removed && !keep(p)) this.g.removePed(p);
    this.cast = this.cast.filter(p => p && !p.removed);
  }
  cleanup() {
    this.releaseCast();
    if (this.beat) { this.beat.cleanup(); this.beat = null; }
    if (this.cad) { const i = this.g.vehicles.indexOf(this.cad); if (i >= 0) this.g.vehicles.splice(i, 1); this.g.scene.remove(this.cad.mesh); this.cad = null; }
    if (this.g.choiceActive && this.step === 'ticketChoice') { this.g.choiceActive = null; this.g.hud.choice(null); }
    this.marker = null; this.setObjective('');
  }
}

// Map-mode director: free beat by default, Chapter 1 FIRST TOUR when chosen (?story=firsttour or the title button).
export class MapDirector {
  constructor(game, world) {
    this.g = game; this.w = world; this.beat = new MapBeat(game, world); this.story = null; this.cur = this.beat;
    this.wantStory = new URLSearchParams(location.search).get('story');
  }
  get step() { return this.cur.step; } get busy() { return this.cur.busy; } get marker() { return this.cur.marker; }
  get allowsFire() { return this.cur.allowsFire; } get objective() { return this.cur.objective; }
  get(id) { return id === 'firsttour' ? this.story : null; }
  start(id) {
    const want = id || (this.cur === this.story ? 'firsttour' : this.wantStory);
    this.wantStory = null;
    if (want === 'firsttour') {
      if (this.cur !== this.story) this.cur.cleanup();
      this.story ||= new FirstTour(this.g, this.w); this.cur = this.story; this.story.start();
    } else { if (this.cur !== this.beat) this.cur.cleanup(); this.cur = this.beat; this.beat.start(); }
  }
  update(dt) { this.cur.update(dt); }
  onArrest(p) { return this.cur.onArrest(p); }
  interaction(p) { return this.cur.interaction?.(p) || null; }
  worldInteraction() { return this.cur.worldInteraction?.() || null; }
  burn() { return null; }
  toBuy() { return this.start(); }
}
