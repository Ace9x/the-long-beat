// On-screen pad for phones and coarse pointers. Maps to the same keys and mouse buttons as desktop.
const KEYS = [
  ['ShiftLeft', 'Sprint'], ['Space', 'Jump'], ['KeyE', 'Act'], ['KeyF', 'Car'],
  ['KeyQ', 'Badge'], ['KeyR', 'Reload'], ['KeyX', 'Gun'], ['KeyG', 'Alt'], ['KeyH', 'Hands'],
];

export function wantsTouch() {
  return matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
}

export function installTouch(game) {
  if (!wantsTouch() || document.getElementById('touch')) return;
  const root = document.createElement('div');
  root.id = 'touch';
  root.innerHTML = `
    <button type="button" class="touch-pause" id="touch-pause" aria-label="Pause">Pause</button>
    <div class="stick" id="stick" aria-hidden="true"><div class="knob"></div></div>
    <div class="lookpad" id="lookpad" aria-hidden="true"></div>
    <div class="touch-actions">
      <button type="button" data-mouse="2">Aim</button>
      <button type="button" data-mouse="0">Fire</button>
      ${KEYS.map(([code, label]) => `<button type="button" data-key="${code}">${label}</button>`).join('')}
    </div>`;
  document.body.appendChild(root);

  const input = game.input;
  const hold = (el, on, off) => {
    const start = (e) => { e.preventDefault(); e.stopPropagation(); el.classList.add('held'); on(); };
    const end = (e) => { e.preventDefault(); el.classList.remove('held'); off(); };
    el.addEventListener('pointerdown', start);
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('pointerleave', (e) => { if (el.classList.contains('held')) end(e); });
  };

  root.querySelectorAll('[data-key]').forEach((btn) => {
    hold(btn, () => input.press(btn.dataset.key), () => input.release(btn.dataset.key));
  });
  root.querySelectorAll('[data-mouse]').forEach((btn) => {
    const b = +btn.dataset.mouse;
    hold(btn, () => input.setButton(b, true), () => input.setButton(b, false));
  });
  root.querySelector('#touch-pause').onclick = () => { if (game.started) game.menus.togglePause(); };

  const stick = root.querySelector('#stick');
  const knob = stick.querySelector('.knob');
  const held = { KeyW: false, KeyA: false, KeyS: false, KeyD: false };
  const setMove = (x, y) => {
    const next = { KeyW: y < -0.28, KeyS: y > 0.28, KeyA: x < -0.28, KeyD: x > 0.28 };
    for (const k of Object.keys(held)) {
      if (next[k] && !held[k]) input.press(k);
      if (!next[k] && held[k]) input.release(k);
      held[k] = next[k];
    }
  };
  const stickAt = (e) => {
    const r = stick.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    let dx = e.clientX - cx, dy = e.clientY - cy;
    const max = r.width * 0.36, len = Math.hypot(dx, dy) || 1;
    if (len > max) { dx = dx / len * max; dy = dy / len * max; }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    setMove(dx / max, dy / max);
  };
  const stickEnd = () => { knob.style.transform = ''; setMove(0, 0); };
  let stickId = null;
  stick.addEventListener('pointerdown', (e) => { e.preventDefault(); stickId = e.pointerId; try { stick.setPointerCapture(e.pointerId); } catch { /* synthetic events */ } stickAt(e); });
  stick.addEventListener('pointermove', (e) => { if (stickId === e.pointerId) stickAt(e); });
  const endStick = (e) => { if (stickId !== e.pointerId) return; stickId = null; stickEnd(); };
  stick.addEventListener('pointerup', endStick);
  stick.addEventListener('pointercancel', endStick);

  const look = root.querySelector('#lookpad');
  let lookId = null, lx = 0, ly = 0;
  look.addEventListener('pointerdown', (e) => { lookId = e.pointerId; lx = e.clientX; ly = e.clientY; look.setPointerCapture(e.pointerId); });
  look.addEventListener('pointermove', (e) => {
    if (lookId !== e.pointerId) return;
    input.look(e.clientX - lx, e.clientY - ly);
    lx = e.clientX; ly = e.clientY;
  });
  const lookEnd = (e) => { if (lookId === e.pointerId) lookId = null; };
  look.addEventListener('pointerup', lookEnd);
  look.addEventListener('pointercancel', lookEnd);

  const sync = () => {
    const play = game.started && !game.paused && !game.cutscene?.active;
    root.classList.toggle('on', play);
    document.body.classList.toggle('touch-play', wantsTouch());
  };
  sync();
  setInterval(sync, 200);
}
