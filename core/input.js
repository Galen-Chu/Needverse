// Keyboard / mouse / touch input (core, SA 4). Movement keys write camera state; everything else goes
// through registered hooks (gift: plant + viewpoint names; theme: audio; core: menu, stats).
import { canvas, rot } from './ui.js';
import { IS } from './camera.js';

let hooks = {}; // onSpecial(code), onInteract(), onViewpoint(i), onEscape()
export const setHooks = (h) => { hooks = h; };
const call = (k, ...a) => { if (hooks[k]) hooks[k](...a); };

const key = (e, v) => {
  switch (e.code) {
    case 'KeyW': IS.kf = v; break; case 'KeyS': IS.kb = v; break; case 'KeyA': IS.kl = v; break; case 'KeyD': IS.kr = v; break;
    case 'KeyE': IS.ku = v; break; case 'KeyQ': IS.kd = v; break; case 'ShiftLeft': case 'ShiftRight': IS.ks = v; break;
    default: if (v && !e.repeat) {
      if (e.code === 'KeyH') call('onStats');
      else if (e.code === 'KeyM') call('onMute');
      else if (e.code === 'Escape') call('onEscape');
      else if (e.code >= 'Digit1' && e.code <= 'Digit9') call('onViewpoint', e.code.charCodeAt(5) - 49);
      else if (e.code === 'KeyG') call('onPlant');
    }
  }
};
// behind the menu only the stats and mute keys work
export const attach = (menuOpen) => {
  addEventListener('keydown', (e) => { if (menuOpen() && e.code !== 'KeyH' && e.code !== 'KeyM') return; call('onInteract'); key(e, 1); });
  addEventListener('keyup', (e) => key(e, 0));
  const capture = () => { call('onInteract'); const p = canvas.requestPointerLock({ unadjustedMovement: true }); if (p && p.catch) p.catch(() => canvas.requestPointerLock()).catch(() => 0); };
  canvas.addEventListener('click', capture);
  addEventListener('mousemove', (e) => { if (document.pointerLockElement === canvas) { IS.mdx += e.movementX; IS.mdy += e.movementY; } });
  addEventListener('blur', () => { IS.kf = IS.kb = IS.kl = IS.kr = IS.ku = IS.kd = IS.ks = 0; IS.tId = -1; IS.tN = 0; });
  const touch = (e) => {
    e.preventDefault(); call('onInteract'); IS.tN = e.touches.length;
    let f = null, first = false; for (let i = 0; i < IS.tN; i++) if (e.touches[i].identifier === IS.tId) f = e.touches[i];
    if (!f) { IS.tId = -1; if (IS.tN) { f = e.touches[0]; IS.tId = f.identifier; first = true; } }
    if (f) {
      // the touch axes turn with the page when it lies on its side
      const x = rot.matches ? f.clientY : f.clientX, y = rot.matches ? -f.clientX : f.clientY, s = 1100 / Math.min(innerWidth, innerHeight);
      if (first) { IS.tx0 = x; IS.ty0 = y; } else { IS.mdx += (x - IS.tx) * s; IS.mdy += (y - IS.ty) * s; } // the view follows the finger at once
      IS.tx = x; IS.ty = y;
    }
  };
  for (const n of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) canvas.addEventListener(n, touch, { passive: false });
};
export { key };
