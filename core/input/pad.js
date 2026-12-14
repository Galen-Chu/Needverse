// Gamepad source (SA 15.4, Gamepad API standard mapping). Polls navigator.getGamepads() once per
// frame, merges movement/look into EX and fires edge-triggered actions through the shared dispatcher
// — it never touches camera or game state directly, so pad, keyboard and touch play identically.
import { INPUT, PAD_MAP } from './defaults.js';
import { EX } from '../camera.js';

const D2R = Math.PI / 180;

export function createPad(opts) {
  const { fire, setActive, menuOpen, connected, disconnected, allowed } = opts;
  const dz = INPUT.pad.stickDeadZone, look = INPUT.pad.lookSpeedDeg * D2R;
  let pad = null, prev = new Set();

  const onConnect = (e) => {
    if (!allowed()) return;
    pad = e.gamepad || navigator.getGamepads()[0];
    connected?.();
    setActive('gamepad');
  };
  const onDisconnect = () => { pad = null; prev.clear(); disconnected?.(); setActive('keyboardMouse'); };
  addEventListener('gamepadconnected', onConnect);
  addEventListener('gamepaddisconnected', onDisconnect);

  const dead = (v) => { const a = Math.abs(v); return a < dz ? 0 : (v < 0 ? -(a - dz) : a - dz) / (1 - dz); };

  function poll(dt) {
    if (!pad || !pad.connected) { pad = null; return; }
    const gp = navigator.getGamepads ? navigator.getGamepads()[pad.index] : null;
    if (!gp) return;
    const ax = gp.axes, move = dead(ax[PAD_MAP.axes.moveX] || 0), fwd = dead(ax[PAD_MAP.axes.moveZ] || 0);
    const lookX = dead(ax[PAD_MAP.axes.lookX] || 0), lookY = dead(ax[PAD_MAP.axes.lookY] || 0);
    let any = move || fwd || lookX || lookY;
    // held buttons: LB/RB dive/rise, RT/L3 fast
    let up = 0, down = 0, fast = 0;
    const pressed = new Set();
    for (const [i, name] of Object.entries(PAD_MAP.buttons)) {
      const b = gp.buttons[i];
      if (!b || !b.pressed && b.value < INPUT.pad.triggerThreshold) continue;
      if (name === 'up') up = 1; else if (name === 'down') down = 1; else if (name === 'fast') fast = 1;
      else if (name === 'plant' || name === 'mute' || name === 'menu' || name === 'recenter' || name === 'viewpointPrev' || name === 'viewpointNext') pressed.add(name);
    }
    if (up || down || fast || pressed.size) any = 1;
    if (any) setActive('gamepad');
    if (move || fwd || up || down || fast) { EX.on |= 1; EX.mf += -fwd; EX.mr += move; EX.mu += up - down; EX.fast ||= fast; }
    if (lookX || lookY) { EX.on |= 2; EX.yawD += lookX * look * dt; EX.pitD += (INPUT.pad.invertY ? -1 : 1) * lookY * dt; }
    for (const a of pressed) if (!prev.has(a)) fire(a);
    prev = pressed;
    void menuOpen; // actions route through fire(), which knows the menu state
  }
  return { poll, has: () => !!pad };
}
