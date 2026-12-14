// Quality level, chosen before anything is built (core, SA 4 + 15.7).
// LV: 0 High, 1 Medium, 2 Low, 3 Mobile (gate 5: phones auto-select; themes register the extra
// downgrade steps through register(), core never edits theme content). Medium and Low keep every
// 2nd / 4th leaf, glint and pebble and bake fewer shadows; Low also drops anti-aliasing and uses
// coarser meshes, cheaper filtering and fewer light shaft steps. Mobile (3) keeps every 8th leaf
// (≈50 % of Low) and every 4th glint (≈25 % — the space theme's star budget, SA 15.7); the golden
// letters and chest glow are pushed unfiltered, so collectibles never thin out.
// Saved as "level,pixels,detail" under nv:<seed>:quality (SA 5.7); the seed is written into the
// page by the build. nv:<seed>:loading is set while the world is built: still set on the next visit
// means that load crashed the tab, so this one runs a level lower. ?q=low / #low forces Low (SA 11.3).
import { INPUT } from './input/defaults.js';
const R = (typeof window !== 'undefined' && window.RUNTIME) || { seed: 0 };
const KEY = `nv:${R.seed}:quality`, LKEY = `nv:${R.seed}:loading`;
export const mob = matchMedia('(pointer:coarse)').matches, mem = navigator.deviceMemory;
export const isMobile = INPUT.mobile.isMobile();
const keep = (k, v) => { try { localStorage[k] = v; } catch {} };
export const qkeep = keep;
let SV = [], LV, bad;
try { SV = (localStorage[KEY] || '').split(','); bad = localStorage[LKEY]; } catch {}
LV = SV[0] ? +SV[0] : isMobile ? 3 : mob ? (mem > 7 ? 1 : 2) : mem <= 4 ? 2 : 0;
if (bad && LV < 2) { SV = [++LV]; keep(KEY, LV); }
const urlLow = (typeof location !== 'undefined' &&
  ((new URLSearchParams(location.search).get('q') || '').toLowerCase() === 'low' || /(^|#|-)low/.test(location.hash)));
if (urlLow) LV = 2;
export { LV, SV, KEY, LKEY, keep };
export const THIN = 1 << LV, GTHIN = 1 << Math.min(LV, 2), SHADOW = LV ? 2048 : 4096, AA = LV > 1 ? 1 : 4, WATER = LV > 1 ? 256 : 512, RAYN = LV > 1 ? 12 : 34;

// theme-registered downgrade steps (SA 15.7): the theme describes how IT degrades; applied once
// here at startup with the current level (a manual level switch reloads the page, like the menu does).
export const STEPS = [];
export const register = (step) => { STEPS.push(step); step.apply(LV); };
