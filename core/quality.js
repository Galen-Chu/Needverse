// Quality level, chosen before anything is built (core, SA 4).
// LV: 0 High, 1 Medium, 2 Low. Medium and Low keep every 2nd / 4th leaf, glint and pebble and bake fewer shadows;
// Low also drops anti-aliasing and uses coarser meshes, cheaper filtering and fewer light shaft steps.
// Saved as "level,pixels,detail" under nv:<seed>:quality (SA 5.7); the seed is written into the page by the build.
// nv:<seed>:loading is set while the world is built: still set on the next visit means that load crashed the tab,
// so this one runs a level lower. ?q=low / #low forces Low for one visit (SA 11.3).
const R = (typeof window !== 'undefined' && window.RUNTIME) || { seed: 0 };
const KEY = `nv:${R.seed}:quality`, LKEY = `nv:${R.seed}:loading`;
const urlLow = (typeof location !== 'undefined' &&
  ((new URLSearchParams(location.search).get('q') || '').toLowerCase() === 'low' || /(^|#|-)low/.test(location.hash)));
export const mob = matchMedia('(pointer:coarse)').matches, mem = navigator.deviceMemory;
const keep = (k, v) => { try { localStorage[k] = v; } catch {} };
export const qkeep = keep;
let SV = [], LV, bad;
try { SV = (localStorage[KEY] || '').split(','); bad = localStorage[LKEY]; } catch {}
LV = SV[0] ? +SV[0] : mob ? (mem > 7 ? 1 : 2) : mem <= 4 ? 2 : 0;
if (bad && LV < 2) { SV = [++LV]; keep(KEY, LV); }
if (urlLow) LV = 2;
export { LV, SV, KEY, LKEY, keep };
export const THIN = 1 << LV, SHADOW = LV ? 2048 : 4096, AA = LV > 1 ? 1 : 4, WATER = LV > 1 ? 256 : 512, RAYN = LV > 1 ? 12 : 34;
