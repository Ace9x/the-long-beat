// Keyboard + mouse (pointer lock) input, plus virtual keys from the on-screen pad.
export class Input {
  constructor(canvas) {
    this.keys = new Set(); this.pressed = new Set(); this.released = new Set();
    this.mouse = { dx: 0, dy: 0, left: false, right: false, leftPressed: false, wheel: 0 };
    this.canvas = canvas; this.locked = false; this.enabled = true;
    addEventListener('keydown', (e) => {
      if (e.repeat) return;
      this.keys.add(e.code); this.pressed.add(e.code);
      if (['Space', 'Tab', 'AltLeft'].includes(e.code)) e.preventDefault();
    });
    addEventListener('keyup', (e) => { this.keys.delete(e.code); this.released.add(e.code); });
    addEventListener('blur', () => this.keys.clear());
    canvas.addEventListener('mousedown', (e) => {
      if (!this.locked && this.enabled && this.wantLock) { try { canvas.requestPointerLock?.()?.catch?.(() => {}); } catch (e) { void e; } }
      if (e.button === 0) { this.mouse.left = true; this.mouse.leftPressed = true; }
      if (e.button === 2) this.mouse.right = true;
    });
    addEventListener('mouseup', (e) => { if (e.button === 0) this.mouse.left = false; if (e.button === 2) this.mouse.right = false; });
    addEventListener('mousemove', (e) => { if (this.locked) { this.mouse.dx += e.movementX; this.mouse.dy += e.movementY; } });
    addEventListener('wheel', (e) => { this.mouse.wheel += Math.sign(e.deltaY); });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('pointerlockchange', () => { this.locked = document.pointerLockElement === canvas; });
  }
  down(c) { return this.keys.has(c); }
  hit(c) { return this.pressed.has(c); }
  up(c) { return this.released.has(c); }
  press(c) { if (!this.keys.has(c)) this.pressed.add(c); this.keys.add(c); }
  release(c) { if (this.keys.has(c)) this.released.add(c); this.keys.delete(c); }
  look(dx, dy) { this.mouse.dx += dx; this.mouse.dy += dy; }
  setButton(btn, on) {
    if (btn === 0) { if (on && !this.mouse.left) this.mouse.leftPressed = true; this.mouse.left = on; }
    if (btn === 2) this.mouse.right = on;
  }
  endFrame() { this.pressed.clear(); this.released.clear(); this.mouse.dx = 0; this.mouse.dy = 0; this.mouse.leftPressed = false; this.mouse.wheel = 0; }
}
