// Gift orchestration (SA 5): menu, day line, the per-frame gift checks, viewpoint jumps and the dive flow.
// Everything visible is filled from strings.zh-Hant.js + the gift config + theme.meta (rule 5: no hardcoded copy).
import { $, toast } from '../core/ui.js';
import { keep, KEY, LV, mob } from '../core/quality.js';
import { lookAt, release } from '../core/camera.js';
import { startGyro, isMobile } from '../core/input/index.js';
import { GIFT, GDAY, GBDAY, GVISIT } from './growth.js';
import { STRINGS, OCCASION, fill } from './strings.zh-Hant.js';
import { makeCollect } from './collect.js';
import { makeTreasure } from './treasure.js';
import { makePlant } from './plant.js';
import { initMobileUI } from './mobile.js';

export function initGift(theme, layout, hooks) {
  const names = theme.meta.names;
  const places = GIFT.places || [];
  const collect = makeCollect(layout, theme, places);
  const treasure = makeTreasure(layout, theme, collect);
  const plant = makePlant(theme);
  const label = window.RUNTIME?.label || '';

  theme.placeCollectibles(GIFT.collect.items);
  plant.restore();

  // ---------------------------------------------------------------- card + menu text
  $('cm').textContent = GIFT.card.message; $('cf').textContent = GIFT.card.from;
  $('n').textContent = GIFT.title;
  $('wl').textContent = fill(STRINGS.worldLabel, { label });
  $('w').textContent = STRINGS.browserHint;

  const nextVisitor = () => GVISIT.find((v) => v[0] > GDAY);
  // rewritten every time the menu opens, so letters found and plants planted during a dive show up
  function dayLine() {
    const occ = OCCASION[GIFT.occasion] || OCCASION.birthday;
    const next = nextVisitor(), vLabels = theme.meta.ui.visitorLabels || [];
    $('y').textContent = (GDAY < 0 ? fill(occ.countdown, { name: GIFT.name, n: -GDAY })
      : (GBDAY ? fill(occ.today, { name: GIFT.name }) + '\n' : '')
      + fill(STRINGS.dayLine, { title: GIFT.title, day: GDAY + 1 })
      + (next ? fill(STRINGS.nextVisitor, { n: next[0] - GDAY, visitor: vLabels[next[1]] ?? '' }) : STRINGS.allGrown)
      + (plant.count ? fill(STRINGS.planted, { n: plant.count }) : ''))
      + '\n'
      + (collect.remaining > 0
        ? fill(STRINGS.collectHint, { collectibleCount: collect.total, collectible: names.collectible, n: collect.remaining, treasure: names.treasure })
        : (() => { const tv = theme.treasure(); return fill(STRINGS.treasureOpenHint, { treasure: names.treasure, k: tv.viewpoint + 1, place: places[tv.viewpoint] }); })());
  }

  // ---------------------------------------------------------------- menu (the scene keeps rendering, blurred, behind it)
  let menu = true;
  const bDive = $('d');
  const ui = (m) => {
    if (hooks.isDead()) return;
    menu = m; document.body.className = m ? 'm' : document.pointerLockElement ? 'g p' : 'g';
    // focus the dive button so Enter works (delayed: it can't take focus while still hidden)
    if (m) { dayLine(); release(); setTimeout(() => menu && bDive.focus(), 100); } else document.activeElement.blur();
  };
  const mobile = initMobileUI();
  const go = () => {
    hooks.onInteract();
    ui(false); bDive.textContent = STRINGS.resume;
    // phones: fullscreen only — portrait stays playable (SA 15.8) — and the gyro permission is
    // requested inside this same click (iOS requirement, SA 15.6)
    if (mob) { document.documentElement.requestFullscreen?.()?.catch(() => 0); startGyro(); mobile?.onDive?.(); }
    if (!mob) hooks.capture();
  };
  bDive.onclick = go; $('o').onclick = () => ui(true);
  // detail buttons: the current level is lit, the others reload the page with theirs.
  // [低,中,高] -> levels [2,1,0]; phones append a fourth button for the mobile tier (3, SA 15.7)
  if (isMobile) { const b = document.createElement('button'); b.textContent = STRINGS.qualityMobile; $('q').appendChild(b); }
  $('q').querySelectorAll('button').forEach((b, i) => {
    const lv = i < 3 ? 2 - i : 3;
    if (LV === lv) b.className = 'on';
    else b.onclick = () => { keep(KEY, lv); location.reload(); };
  });
  document.addEventListener('pointerlockchange', () => ui(!document.pointerLockElement));
  dayLine();

  // ---------------------------------------------------------------- per-frame gift checks (legacy order: chest first, then seek)
  const giftFrame = () => {
    treasure.frame(menu);
    if (!menu) collect.seek();
  };

  // number keys jump to viewpoints; empty names show no toast
  const onViewpoint = (i) => {
    const P = layout.POSES;
    if (i < 0 || i >= P.length) return;
    lookAt(...P[i]);
    if (places[i]) toast(places[i]);
  };

  if (__DEV__) window.__gift = { letters: () => layout.letters, poses: () => layout.POSES, treasure: () => theme.treasure(), scale: () => theme.meta.scale, found: () => collect.found, remaining: () => collect.remaining, plants: () => plant.count };

  return {
    giftFrame, onViewpoint, plant: plant.plant, collect, ui, dayLine, dive: go,
    isMenu: () => menu,
  };
}
