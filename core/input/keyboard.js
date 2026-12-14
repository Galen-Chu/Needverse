// Keyboard + mouse source: the legacy core/input.js key/mouse handlers, verbatim (SA 15 rule 8:
// keyboard/mouse behaviour and numbers must not change). Movement keys write camera state (IS);
// everything else goes through the shared action dispatcher.
import { canvas } from '../ui.js';
import { IS } from '../camera.js';

export const key = (e, v, call) => {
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
export function attachKeyboardMouse(menuOpen, call) {
  addEventListener('keydown', (e) => { if (menuOpen() && e.code !== 'KeyH' && e.code !== 'KeyM') return; call('onInteract'); key(e, 1, call); });
  addEventListener('keyup', (e) => key(e, 0, call));
  const capture = () => { call('onInteract'); const p = canvas.requestPointerLock({ unadjustedMovement: true }); if (p && p.catch) p.catch(() => canvas.requestPointerLock()).catch(() => 0); };
  canvas.addEventListener('click', capture);
  addEventListener('mousemove', (e) => { if (document.pointerLockElement === canvas) { IS.mdx += e.movementX; IS.mdy += e.movementY; } });
  addEventListener('blur', () => { IS.kf = IS.kb = IS.kl = IS.kr = IS.ku = IS.kd = IS.ks = 0; IS.tId = -1; IS.tN = 0; });
}
