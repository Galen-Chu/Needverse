// Needverse bootstrap (composition root): wires core, params/layout, the gift layer and the active theme
// together in the legacy execution order. The build aliases 'gift-config' and 'active-theme'.
import { STRINGS } from './gift/strings.zh-Hant.js';
import * as ui from './core/ui.js';
import * as gpu from './core/gpu.js';
import * as render from './core/render.js';
import { initRng } from './core/rng.js';
import { initNoise } from './core/noise.js';
import { attach, setHooks, initInput, recenter, activeId, controls, setMode } from './core/input/index.js';
import { lookAt, F } from './core/camera.js';
import { GIFT, GSEED, GOFF, GDAY, GKELP, GLUSH, grown, GSCH, GMAN } from './gift/growth.js';
import { computeLayout, SUN } from './params/layout.js';
import { resolvePreset, layoutOnly } from './params/schema.js';
import { PRESETS as OCEAN_PRESETS } from './themes/ocean/presets/index.js';
import { initGift } from './gift/gift.js';
import * as THEME from 'active-theme';

const $ = (id) => document.getElementById(id);

async function main() {
  ui.setStrings(STRINGS);
  // static menu text (all copy from the string table + theme info)
  $('s').textContent = STRINGS.loadingStart;
  $('cr').textContent = STRINGS.credit;
  $('d').textContent = THEME.meta.ui.enter || STRINGS.enter;
  $('q').firstElementChild.textContent = STRINGS.quality;
  const qbtn = $('q').querySelectorAll('button');
  [STRINGS.qualityLow, STRINGS.qualityMid, STRINGS.qualityHigh].forEach((t, i) => { qbtn[i].textContent = t; });
  $('k').innerHTML = `<p>
          <i><b>W</b><b>A</b><b>S</b><b>D</b></i>${STRINGS.keysMove}
          <i><b>Q</b><b>E</b></i>${STRINGS.keysUpDown}
          <i><b>Shift</b></i>${STRINGS.keysFast}
          <i><b>1</b>–<b>6</b></i>${STRINGS.keysViews}
        </p>
        <p>
          <i><b>G</b></i>${STRINGS.keysPlant.replace('{plant}', THEME.meta.names.plant)}
          <i><b>Esc</b></i>${STRINGS.keysMenu}
          <i><b>M</b></i>${STRINGS.keysMute}
        </p>`;
  $('h').textContent = STRINGS.touchHint;

  $('w').hidden = !!navigator.userAgentData; // only Chromium-based browsers have it
  await gpu.initGPU(ui.canvas);
  gpu.onLost((kind) => {
    if (kind === 'downgrade') { render.keepQualityLevelUp(); location.reload(); return; }
    ui.markDead(); document.body.className = 'l e'; $('s').textContent = STRINGS.deviceLost;
  });
  render.initStatic();
  render.initSun(SUN);
  initRng(GSEED);
  initNoise(GOFF);

  const REGISTRY = { ...OCEAN_PRESETS, ...THEME.meta.presets };
  const params = resolvePreset(GIFT.preset, REGISTRY);
  render.setLookParams(params);
  // the shared layout is always computed from the reference (kelp-forest) parameters (SA 8.1, docs/DECISIONS.md)
  const baseLayoutParams = layoutOnly(resolvePreset('kelp-forest', REGISTRY));
  const L = THEME.meta.ui.loading;
  const PROG = { field: L[1], mesh: L[2], scatter: L[3], pack: L[4] };
  const progress = (key, to, ms) => ui.say(PROG[key] ?? '', to, ms);

  await ui.say(L[0], 0.05, 300);
  const layout = await computeLayout({ params: baseLayoutParams, goff: GOFF, day: GDAY, GKELP, GLUSH, grown, collectItems: GIFT.collect.items, GSCH, GMAN, progress, transform: REGISTRY[GIFT.preset]?.transform ?? REGISTRY[REGISTRY[GIFT.preset]?.mirrors]?.transform ?? null });
  render.setZoneFactor(layout.zoneAt);
  await THEME.theme.build({ layout, params, preset: GIFT.preset, seed: GSEED, goff: GOFF, day: GDAY, growth: { GKELP, GLUSH }, plantMax: GIFT.plant?.max ?? 80, progress });

  const gift = initGift(THEME.theme, layout, {
    isDead: ui.isDead,
    onInteract: () => THEME.theme.sound?.(),
    capture: () => { const p = ui.canvas.requestPointerLock({ unadjustedMovement: true }); if (p && p.catch) p.catch(() => ui.canvas.requestPointerLock()).catch(() => 0); },
  });
  render.setTheme(THEME.theme);
  render.setGiftFrame(gift.giftFrame);
  render.setMenuQuery(gift.isMenu);
  setHooks({
    onStats: () => { render.statsInfo(); render.resetHudTotals(); },
    onMute: () => THEME.theme.mute?.(),
    onEscape: () => gift.ui(true),
    onViewpoint: gift.onViewpoint,
    onPlant: gift.plant,
    onInteract: () => THEME.theme.sound?.(),
    onDive: () => gift.dive(),
  });
  initInput({
    config: GIFT.controls, viewpointCount: () => THEME.theme.viewpoints().length,
    menuOpen: () => gift.isMenu(), onDive: () => gift.dive(),
    say: (key) => { const s = STRINGS[key]; if (s) ui.toast(s, key === 'foundAll' ? 7000 : undefined); },
  });
  attach(() => gift.isMenu());

  lookAt(...layout.POSES[0]);
  // test hooks: #test, only in --dev builds (SA 11.3)
  if (__DEV__ && /(^|#|-)test/.test(location.hash)) {
    window.__g = {
      lookAt, F, plant: gift.plant, POSES: layout.POSES,
      recenter, active: activeId, controls: () => ({ ...controls }), setMode,
      Wd: { chest: layout.chest, letters: layout.letters },
      layout: () => ({
        seed: GSEED,
        poses: layout.POSES,
        landmarks: baseLayoutParams.landmarks,
        setpieces: [
          { kind: baseLayoutParams.setpieces.primary.kind, position: baseLayoutParams.setpieces.primary.position },
          ...baseLayoutParams.setpieces.secondary.map((s) => ({ kind: s.kind, position: s.position ?? [-5, 'fluke'] })),
        ],
        treasure: { position: [layout.chest.x, layout.chest.y, layout.chest.z], viewpoint: 1, yaw: layout.chest.yaw },
        collectibles: layout.letters.map((l) => ({ position: [l[0], l[1], l[2]], char: l[3] })),
      }),
    };
  }
  await ui.say(L[5], 1, 400);
  render.renderNow();
  await gpu.Q.onSubmittedWorkDone();
  setTimeout(render.keepLoadingDone, 15e3); // the load counts as survived after 15 s of frames
  gift.ui(true);
  render.start();
}

main().catch((e) => { console.error(e); document.body.className = 'l e'; document.getElementById('s').textContent = (e.cause ? '' : 'Failed to start: ') + e.message; });
