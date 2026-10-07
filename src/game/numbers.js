// Story mission (design doc §7 #5): "NUMBERS BANK" — July 1975, Chapter 1. Raid Sonny's spot or warn him.
// Short and choice-driven: drive → talk to Sonny → RAID (catch the bagman with the day's take) or WARN (take the envelope).
import * as L from '../world/layout.js';
import { randomLook } from '../entities/human.js';
import { faceTo, say } from '../ai/brain.js';
import { Mission } from './mission.js';

const SPOT = { i: 1, j: 11 }; // 10th Ave & W 49th St (street number = 60 - j)
export class NumbersBank extends Mission {
  constructor(game) {
    super(game);
    this.spot = { x: L.aveX(SPOT.i) + L.AW / 2 + 2.4, z: L.stZ(SPOT.j) + L.SWD / 2 + 12 };
  }
  get cast() { return [this.sonny, this.ray, this.bagman, ...(this.runners || [])].filter(Boolean); }
  start() {
    const g = this.g;
    this.cleanup();
    if (g.era !== 1975) g.setEra(1975);
    this.step = 'intro'; this.busy = true; this.t = 0; this.allowsFire = false; this.outcome = null;
    g.crimes.active.length = 0;
    const P = g.player.pos;
    g.cutscene.play([
      { cam: [L.aveX(2), 150, L.stZ(25)], look: [L.aveX(1), 0, L.stZ(18)], dur: 5.5, text: 'NEW YORK CITY', sub: 'JULY 1975 — "FEAR CITY"', style: 'title' },
      { cam: [this.spot.x + 26, 9, this.spot.z + 30], look: [this.spot.x, 3, this.spot.z], dur: 6, text: 'The city is broke. Cops are laid off by the thousand. On the West Side the numbers still pay out every afternoon.', style: 'type' },
      { cam: [P.x + 6, 3, P.z + 6], look: [P.x, 1.5, P.z], dur: 5, text: 'Ptl. Danny Quiñones. Eleven months on the job.', speaker: 'NARRATION', style: 'type' },
      { cam: [P.x - 5, 2.2, P.z + 4], look: [P.x, 1.6, P.z], dur: 7, text: "Kid. Sonny Bats' numbers bank, back of the candy store on 10th and 49th. Downtown wants it raided at six. Sonny's been good to this precinct… Get there ahead of the team. Use your head.", speaker: 'SGT. MULCAHY (radio)', style: 'sub' },
    ], () => this.toSpot());
  }
  toSpot() {
    const g = this.g, s = this.spot;
    this.step = 'drive'; this.busy = false;
    this.setObjective("Get to Sonny's numbers bank — 10th Ave & W 49th St");
    this.setMarker(s.x, s.z);
    const mk = (role, x, z, name, tough) => { const p = this.mk(randomLook(role === 'perp' ? 'perp' : 'civ'), role, x, z); p.name = name; p.p.toughness = tough; p.setState('scripted'); p.flags.keep = true; p.flags.mission = true; return p; };
    this.sonny = mk('perp', s.x + 0.6, s.z, 'Sonny "Bats" Battaglia', 0.05); this.sonny.contraband = 'policy slips'; this.sonny.cash = 0;
    this.bagman = mk('perp', s.x + 0.4, s.z + 2.2, 'Tiny (bagman)', 0.4); this.bagman.cash = 3400; this.bagman.contraband = "the day's take"; this.bagman.runSpeed = 6.7;
    this.runners = [mk('perp', s.x - 0.6, s.z - 2.4, 'Numbers runner', 0.2), mk('perp', s.x + 0.8, s.z - 3.6, 'Numbers runner', 0.25)];
    for (const r of this.runners) { r.contraband = 'policy slips'; r.cash = 120; r.flags.minor = true; }
    this.ray = mk('perp', s.x - 1, s.z + 13, 'Little Ray (lookout)', 0.15); this.ray.flags.minor = true;
    this.sonny.scriptFace = null; this.bagman.scriptFace = this.sonny; this.runners[0].scriptFace = this.runners[1]; this.runners[1].scriptFace = this.runners[0];
    g.hud.radio('SGT. MULCAHY', "Sonny's the one in the camel coat. Be respectful.", 'story');
  }
  interaction(p) {
    if (p === this.sonny && (this.step === 'drive' || this.step === 'door')) return { text: 'Talk to Sonny', action: () => this.talk() };
    return null;
  }
  update(dt) {
    const g = this.g; this.t += dt;
    if (this.ring.visible) { this.ring.scale.setScalar(1 + Math.sin(this.t * 4) * 0.08); this.beam.material.opacity = 0.12 + Math.sin(this.t * 3) * 0.05; }
    const P = g.player.pos;
    switch (this.step) {
      case 'drive': case 'door': {
        this.idle(dt);
        // a fight or a shot before the talk turns it into a raid on its own
        if (this.cast.some(p => p.state !== 'scripted' || p.dead)) return this.raid(true);
        const d = Math.hypot(P.x - this.sonny.x, P.z - this.sonny.z);
        if (this.step === 'drive' && d < 16) {
          this.step = 'door'; this.setMarker(this.sonny.x, this.sonny.z); this.setObjective('Talk to Sonny [E]');
          this.ray.sayLine("Yo Sonny — it's the kid from the Five-Oh.", 3);
        }
        break;
      }
      case 'raid': {
        const b = this.bagman;
        if (!b.flags.cuffed) this.setMarker(b.x, b.z);
        if (b.dead) return this.done('raid-dead');
        if (b.escaped) return this.done('raid-lost');
        break;
      }
      case 'warned': {
        this.idle(dt);
        this.warnT -= dt;
        if (this.warnT <= 0) this.done('warn');
        break;
      }
    }
  }
  idle(dt) {
    for (const p of this.cast) {
      if (p.state !== 'scripted') continue;
      if (p.scriptFace) faceTo(p, p.scriptFace.x, p.scriptFace.z, dt);
      p.anim = p.walkOff ? 'walk' : 'idle'; p.speed = 0; p.vx = p.vz = 0;
      if (p.walkOff) { p.x += Math.sin(p.h) * 1.3 * dt; p.z += Math.cos(p.h) * 1.3 * dt; p.speed = 1.3; p.animSpeed = 1.3; }
    }
    if (this.ray?.state === 'scripted' && !this.ray.walkOff) this.ray.h += dt * 0.5;
    if (this.sonny?.state === 'scripted' && !this.sonny.walkOff) faceTo(this.sonny, this.g.player.pos.x, this.g.player.pos.z, dt);
  }
  talk() {
    const g = this.g;
    this.step = 'choice'; this.busy = true; this.setMarker(null);
    this.sonny.sayLine('Danny boy.', 2);
    g.choice('Sonny: "Your sergeant\'s been here. His sergeant\'s been here. Now you. So what\'s it gonna be, kid?"', [
      { key: 'E', text: "It's a raid. Everybody on the wall.", act: () => this.raid(false) },
      { key: 'G', text: 'Close up early, Sonny. Six o\'clock.', act: () => this.warn() },
    ]);
  }
  raid(forced) {
    const g = this.g, P = g.player.pos;
    g.choiceActive = null; g.hud.choice?.('', []);
    this.step = 'raid'; this.busy = false; this.choiceMade = 'raid';
    this.sonny.setState('surrender'); this.sonny.surrT = 0; this.sonny.flags.spooked = true; this.sonny.sayLine("You're makin' a mistake, kid.", 3);
    for (const p of [this.bagman, this.ray, ...this.runners]) if (!p.dead && !p.flags.cuffed) { p.flags.spooked = true; p.fleeFrom = P; p.evalT = 0; p.setState('flee'); say(p, 'flee'); }
    this.bagman.p.toughness = 0.4;
    this.setObjective("Tiny's running with the day's take — run him down (sprint + LMB tackle), cuff him [hold E]");
    g.hud.radio('CENTRAL', `${forced ? 'Shots and a scuffle' : 'Officer reports a raid in progress'} at ${L.locationName(this.spot.x, this.spot.z)}. Raid team rolling.`, 'alert');
    g.audio.radio();
  }
  warn() {
    const g = this.g;
    g.choiceActive = null; g.hud.choice?.('', []);
    this.step = 'warned'; this.busy = true; this.warnT = 7; this.choiceMade = 'warn';
    this.sonny.sayLine("You're a good kid, Danny. Your father'd be proud.", 4);
    for (const p of [this.bagman, ...this.runners, this.ray]) { p.scriptFace = null; p.h = Math.atan2(p.x - this.spot.x + 0.01, p.z - this.spot.z - 3); p.walkOff = true; }
    this.setObjective('Sonny closes up. Walk away.');
  }
  onArrest(p) {
    const g = this.g;
    if (this.step !== 'raid' || p !== this.bagman) return false;
    this.step = 'choice2'; this.busy = true; this.setMarker(null);
    g.choice(`Tiny: "That's thirty-four hundred of Sonny's money, man. Count it light — eight hunnert — nobody knows."`, [
      { key: 'E', text: 'Voucher every dollar.', act: () => this.done('raid') },
      { key: 'G', text: 'Count it light. Pocket $800.', act: () => this.done('raid-skim') },
    ]);
    return true;
  }
  done(how) {
    const g = this.g;
    this.step = 'done'; this.busy = false; this.setMarker(null); this.allowsFire = false; this.outcome = how;
    this.setObjective('');
    const R = g.rep;
    if (how === 'raid' || how === 'raid-skim') {
      if (!this.sonny.flags.cuffed && !this.sonny.dead) { this.sonny.flags.cuffed = true; this.sonny.setState('cuffed'); }
      this.sonny.flags.transport = 4; this.bagman.flags.transport = 4;
      if (how === 'raid') { R.change({ badge: 10, street: -3 }, 'Raided Sonny Bats\' numbers bank'); g.money += 300; g.big('NUMBERS BANK — RAIDED', 'Sonny and his bagman booked. $3,400 vouchered. Badge +10  Street −3 (the block liked Sonny)'); }
      else { R.change({ badge: 6, pad: 8, street: -3, iad: 4 }, 'Raided Sonny — skimmed the take'); g.money += 1100; g.big('NUMBERS BANK — RAIDED', 'You vouchered $2,600 of $3,400. Pad +8. Tiny will remember the number.'); }
      g.hud.radio('SGT. MULCAHY', "You made the collar, kid. Sonny won't forget it. Neither will I.", 'story');
    } else if (how === 'raid-lost') {
      R.change({ badge: 4, street: -3 }, 'Raid: the bagman got away'); g.big('NUMBERS BANK', 'Sonny booked, but Tiny vanished with the take. The raid team finds slips and an empty cash box.');
      g.hud.radio('SGT. MULCAHY', 'Half a raid is a whole problem, kid.', 'story');
    } else if (how === 'raid-dead') {
      R.change({ badge: -6, street: -8, iad: 10 }, 'A numbers bagman killed — IAD review'); g.big('NUMBERS BANK?', 'A bagman is dead over policy slips. The block will remember your face.');
    } else {
      R.change({ pad: 12, street: 4, iad: 6 }, 'Tipped off Sonny Bats'); g.money += 500;
      g.big('THE ENVELOPE', 'Sonny presses $500 into your hand. At six the raid team finds an empty candy store. Pad +12  Street +4');
      g.hud.radio('SGT. MULCAHY', 'Funny thing. Nobody home at Sonny\'s. …Smart kid.', 'story');
      for (const p of this.cast) { p.walkOff = false; p.flags.keep = false; p.rejoin = true; }
    }
    g.stats.missions++;
    setTimeout(() => g.hud.radio('CENTRAL', 'All units, resume patrol. Dispatch Director back online.', 'info'), 6000);
  }
  cleanup() {
    const g = this.g;
    for (const p of this.cast) g.removePed(p);
    this.sonny = this.ray = this.bagman = null; this.runners = []; this.setMarker(null);
  }
}
