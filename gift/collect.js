// Collectibles (SA 5.5): swim within the collect radius to collect; the hint radius says roughly where
// the nearest one is, once per approach until the reset radius is reached again.
import { sin, cos, abs } from '../core/math.js';
import { toast } from '../core/ui.js';
import { F, CX, CY, CZ, YAW } from '../core/camera.js';
import { STRINGS, fill } from './strings.zh-Hant.js';
import { GIFT } from './growth.js';
import * as store from './storage.js';

export function makeCollect(layout, theme, places) {
  const letters = layout.letters, NL = letters.length;
  const names = theme.meta.names, sc = theme.meta.scale;
  const items = GIFT.collect.items;
  const r2c = sc.collectRadius * sc.collectRadius, r2h = sc.hintRadius * sc.hintRadius, r2r = sc.hintResetRadius * sc.hintResetRadius;
  let found = store.load('found', '');
  const hinted = new Uint8Array(NL);
  const collectAt = (k) => {
    found += k; store.save('found', found);
    if (found.length < NL) {
      toast(fill(STRINGS.found, { collectible: names.collectible, x: letters[k][3], n: NL - found.length }));
    } else {
      const tv = theme.treasure();
      toast(fill(STRINGS.foundAll, { items: [...items].join(' · '), treasure: names.treasure, k: tv.viewpoint + 1, place: places[tv.viewpoint] }), 7000);
      theme.setTreasureState('unlocked');
    }
    theme.setCollected(k);
  };
  const seek = () => {
    for (let k = 0; k < NL; k++) {
      const l = letters[k], dx = F[CX] - l[0], dy = F[CY] - l[1], dz = F[CZ] - l[2];
      const d2 = dx * dx + dy * dy + dz * dz;
      // within the hint radius of an unfound letter: say roughly where it is (once, until you swim away again)
      if (d2 < r2h && d2 >= r2c && !hinted[k] && !found.includes(k)) {
        hinted[k] = 1;
        const fx = sin(F[YAW]), fz = -cos(F[YAW]), ahead = -(dx * fx + dz * fz), side = -(dx * -fz + dz * fx), up = -dy;
        const h = abs(ahead) > abs(side) * 1.4 ? (ahead > 0 ? STRINGS.dir.front : STRINGS.dir.back)
          : abs(side) > abs(ahead) * 1.4 ? (side > 0 ? STRINGS.dir.right : STRINGS.dir.left)
          : (ahead > 0 ? side > 0 ? STRINGS.dir.frontRight : STRINGS.dir.frontLeft : side > 0 ? STRINGS.dir.backRight : STRINGS.dir.backLeft);
        toast(fill(STRINGS.near, { collectible: names.collectible, dir: h + (up > 4 ? STRINGS.dir.up : up < -4 ? STRINGS.dir.down : '') }));
      } else if (d2 > r2r) hinted[k] = 0;
      if (d2 < r2c && !found.includes(k)) collectAt(k);
    }
  };
  return {
    seek,
    get found() { return found; },
    get remaining() { return NL - found.length; },
    get total() { return NL; },
  };
}
