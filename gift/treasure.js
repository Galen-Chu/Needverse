// Treasure (SA 5.5): locked -> unlocked -> opened, never backwards. The card opens within the card radius
// once every collectible has been found; the locked toast fires once per approach.
import { toast, card } from '../core/ui.js';
import { F, CX, CY, CZ } from '../core/camera.js';
import { STRINGS, fill } from './strings.zh-Hant.js';

export function makeTreasure(layout, theme, collect) {
  const names = theme.meta.names, sc = theme.meta.scale;
  const t = theme.treasure();
  let cardOn = false, lockNear = false, state = collect.remaining === 0 ? 'unlocked' : 'locked';
  theme.setTreasureState(state);   // a restored save must light the casket up without a transition (no-op in ocean)
  const frame = (inMenu) => {
    const dx = F[CX] - t.position[0], dy = F[CY] - t.position[1], dz = F[CZ] - t.position[2];
    const near = dx * dx + dy * dy + dz * dz < (cardOn || lockNear ? (sc.cardRadius * 1.556) ** 2 : (sc.cardRadius * 0.994) ** 2) && !inMenu;
    if (state === 'unlocked' && collect.remaining === 0) state = 'unlocked';
    const open = near && collect.remaining === 0, shut = near && !open;
    if (open !== cardOn) { cardOn = open; card(open); if (open) { state = 'opened'; theme.setTreasureState('opened'); } }
    if (shut !== lockNear) { lockNear = shut; if (shut) toast(fill(STRINGS.locked, { treasure: names.treasure, n: collect.remaining, collectible: names.collectible })); }
  };
  return { frame };
}
