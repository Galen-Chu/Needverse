// Touch source: the legacy core/input.js touch handler. One change for gate 5 (SA 15.8): the page is
// no longer rotated 90° on portrait phones (portrait is played upright), so the axis swap that used
// to compensate the rotation is gone. Landscape behaviour is identical to the legacy build.
import { canvas } from '../ui.js';
import { IS } from '../camera.js';

export function attachTouch(call) {
  const touch = (e) => {
    e.preventDefault(); call('onInteract'); IS.tN = e.touches.length;
    let f = null, first = false; for (let i = 0; i < IS.tN; i++) if (e.touches[i].identifier === IS.tId) f = e.touches[i];
    if (!f) { IS.tId = -1; if (IS.tN) { f = e.touches[0]; IS.tId = f.identifier; first = true; } }
    if (f) {
      const x = f.clientX, y = f.clientY, s = 1100 / Math.min(innerWidth, innerHeight);
      if (first) { IS.tx0 = x; IS.ty0 = y; } else { IS.mdx += (x - IS.tx) * s; IS.mdy += (y - IS.ty) * s; } // the view follows the finger at once
      IS.tx = x; IS.ty = y;
    }
  };
  for (const n of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) canvas.addEventListener(n, touch, { passive: false });
}
