// Input integrator (SA 15.3): every device is a source; sources only turn raw events into shared
// camera state (IS for the legacy keyboard/mouse/touch path) or merged extras (EX for gamepad /
// virtual stick / gyro), and edge actions go through fire() — the same hooks the keyboard uses.
// With no gyro, pad or stick attached, EX stays 0 and the frame path is the legacy one bit-for-bit
// (gate-5 acceptance: T-01..T-11 screenshots unchanged).
import { CONTROLS_DEFAULT, INPUT } from './defaults.js';
import { attachKeyboardMouse } from './keyboard.js';
import { attachTouch } from './touch.js';
import { createGyro } from './gyro.js';
import { createPad } from './pad.js';
import { EX } from '../camera.js';

export const isMobile = INPUT.mobile.isMobile();
const R = (typeof window !== 'undefined' && window.RUNTIME) || { seed: 0 };
const CKEY = `nv:${R.seed}:controls`;

let hooks = {}; // onSpecial(code), onInteract(), onViewpoint(i), onEscape(), onPlant(), onMute(), onDive
export const setHooks = (h) => {
  hooks = h;
  if (h.onViewpoint) { // track the current viewpoint so pad prev/next can step from it
    const raw = h.onViewpoint;
    hooks.onViewpoint = (i) => { vp = i; raw(i); };
  }
};
const call = (k, ...a) => { if (hooks[k]) hooks[k](...a); };

// ---------------------------------------------------------------- controls (nv:<seed>:controls, SA 15.9 / ui-states 7.3)
export const controls = { ...CONTROLS_DEFAULT };
try { Object.assign(controls, JSON.parse(localStorage[CKEY] || '{}')); } catch {}
const persist = () => { try { localStorage[CKEY] = JSON.stringify(controls); } catch {} };

let vp = 0, vpCount = () => 6, menuOpen = () => false, onDive = () => {}, say = () => {}, activeCb = () => {};
let active = isMobile ? 'touch' : 'keyboardMouse';
const setActive = (id) => { if (active !== id) { active = id; activeCb(id); } };
export const setActiveListener = (cb) => { activeCb = cb; };

let gyro = null, pad = null, stick = { on: 0, x: 0, y: 0, up: 0, down: 0 };

export function initInput(opts = {}) {
  Object.assign(controls, CONTROLS_DEFAULT, opts.config || {}, (() => { try { return JSON.parse(localStorage[CKEY] || '{}'); } catch { return {}; } })());
  vpCount = opts.viewpointCount || vpCount;
  menuOpen = opts.menuOpen || menuOpen;
  onDive = opts.onDive || onDive;
  say = opts.say || say;
  activeCb = opts.onActive || activeCb;
  gyro = createGyro({
    controls, say, setActive, persist, isMobile: () => isMobile,
  });
  pad = createPad({
    fire, setActive, menuOpen: () => menuOpen(),
    connected: () => say('padConnected'), disconnected: () => say('padDisconnected'),
    allowed: () => controls.gamepad,
  });
}

// edge actions from pad / mobile HUD buttons — the same hooks the keyboard path uses
export function fire(action) {
  switch (action) {
    case 'plant': menuOpen() ? onDive() : call('onPlant'); break;
    case 'menu': menuOpen() ? onDive() : call('onEscape'); break;
    case 'mute': call('onMute'); break;
    case 'recenter': gyro?.recenter(); say('recentered'); break;
    case 'viewpointNext': fire(`vp${(vp = (vp + 1) % vpCount())}`); break;
    case 'viewpointPrev': fire(`vp${(vp = (vp - 1 + vpCount()) % vpCount())}`); break;
    default: if (action.startsWith('vp')) call('onViewpoint', +action.slice(2));
  }
}
export const startGyro = () => gyro?.start();
export const recenter = () => { gyro?.recenter(); say('recentered'); };
export const setMode = (m) => { gyro?.setMode(m); };
export const setGyroEnabled = (on) => gyro?.setEnabled(on);
export const setVirtualStick = (on) => { controls.virtualStick = on; persist(); if (!on) { stick.on = 0; stick.x = stick.y = 0; stick.up = stick.down = 0; } };
export const setStick = (x, y) => { stick.on = 1; stick.x = x; stick.y = y; };
export const stickEnd = () => { stick.on = 0; stick.x = stick.y = 0; };
export const stickBtn = (up, down) => { stick.up = up; stick.down = down; };
export const activeId = () => active;
export const padAttached = () => pad?.has() ?? false;

// merged per-frame extras, called by the render loop right before camera.step()
export function frame(dt) {
  EX.on = 0; EX.mf = EX.mr = EX.mu = 0; EX.fast = 0; EX.yawD = EX.pitD = 0; EX.abs = null;
  gyro?.frame(dt);
  pad?.poll(dt);
  if (stick.on || stick.up || stick.down) {
    const dz = 0.15; // same radial dead zone as the pad sticks
    const d = (v) => { const a = Math.abs(v); return a < dz ? 0 : (v < 0 ? -(a - dz) : a - dz) / (1 - dz); };
    const x = d(stick.x), y = d(stick.y);
    if (x || y || stick.up || stick.down) { EX.on |= 1; EX.mf += -y; EX.mr += x; EX.mu += stick.up - stick.down; }
  }
}

// legacy attach: keyboard+mouse on window/canvas, touch on canvas (SA 15 rule 8: unchanged)
export const attach = (menuOpenFn) => {
  attachKeyboardMouse(menuOpenFn, call);
  attachTouch(call);
};
