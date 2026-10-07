// Three-axis reputation (design doc §8.2): BADGE, STREET, PAD + IAD heat and hidden rogue meter.
import { clamp } from '../core/util.js';
export class Rep {
  constructor(game) { this.g = game; this.badge = 50; this.street = 0; this.pad = 0; this.iad = 0; this.rogue = 0; }
  change(d, reason) {
    for (const k of ['badge', 'pad', 'iad', 'rogue']) if (d[k]) this[k] = clamp(this[k] + d[k], 0, 100);
    if (d.street) this.street = clamp(this.street + d.street, -100, 100);
    if (reason) {
      const good = (d.badge || 0) + (d.street || 0) - (d.pad || 0) - (d.iad || 0) >= 0;
      const parts = Object.entries(d).filter(([k, v]) => v && k !== 'rogue').map(([k, v]) => `${k.toUpperCase()} ${v > 0 ? '+' : ''}${v}`).join('  ');
      this.g.hud.repLog(`${reason}${parts ? '  ·  ' + parts : ''}`, good);
    }
    if (this.rogue >= 100 && !this.wasRogue) { this.wasRogue = true; this.g.hud.radio('CENTRAL', 'All units: Det. Quiñones is to be considered armed and dangerous. He is NOT on the job.', 'alert'); this.g.police.escalate(3, 'going rogue', true); }
  }
  update(dt) { this.rogue = Math.max(0, this.rogue - dt * 0.15); this.iad = Math.max(0, this.iad - dt * 0.02); if (this.rogue < 60) this.wasRogue = false; }
  get goodness() { return (this.badge - 50) + this.street * 0.5 - this.pad - this.iad * 0.5; }
  label() {
    if (this.rogue >= 100) return 'ROGUE';
    if (this.pad > 40) return 'ON THE PAD';
    const gdn = this.goodness;
    if (gdn > 30) return 'STRAIGHT ARROW'; if (gdn > 8) return 'GOOD COP'; if (gdn < -25) return 'BAD COP'; if (gdn < -8) return 'GRASS-EATER';
    return 'ON THE FENCE';
  }
  labelColor() { const g = this.goodness; return this.rogue >= 100 ? '#ff3030' : g > 8 ? '#7ab8ff' : g < -8 ? '#ff7a5a' : '#ffcf6a'; }
}
