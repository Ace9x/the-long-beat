// Mission director: one active story mission at a time behind a stable interface (Game, HUD, crimes and menus talk to this).
import { Mission as BuyAndBust } from './mission.js';
import { NumbersBank } from './numbers.js';

export const MISSIONS = [
  { id: 'buybust', title: 'BUY AND BUST', era: 1985, cls: BuyAndBust },
  { id: 'numbers', title: 'NUMBERS BANK', era: 1975, cls: NumbersBank },
];
export class Missions {
  constructor(game) {
    this.g = game; this.list = MISSIONS.map(m => ({ ...m, inst: new m.cls(game) }));
    this.cur = this.list[0].inst; this.curId = this.list[0].id;
  }
  get step() { return this.cur.step; }
  get busy() { return this.cur.busy; }
  get marker() { return this.cur.marker; }
  get allowsFire() { return this.cur.allowsFire; }
  get(id) { return this.list.find(m => m.id === id)?.inst; }
  start(id = this.curId) {
    const m = this.list.find(x => x.id === id) || this.list[0];
    if (this.cur !== m.inst) { this.cur.cleanup(); this.cur.step = 'idle'; this.cur.busy = false; this.cur.setObjective(''); }
    this.cur = m.inst; this.curId = m.id; m.inst.start();
  }
  update(dt) { this.cur.update(dt); }
  onArrest(p) { return this.cur.onArrest(p); }
  interaction(p) { return this.cur.interaction?.(p) || null; }
  burn() { return this.cur.burn?.(); }
  toBuy() { this.cur = this.list[0].inst; this.curId = 'buybust'; return this.cur.toBuy(); }
}
