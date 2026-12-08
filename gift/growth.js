// Seed, day count and growth model (SA 5.2 / 5.3). Derived from the gift config once at startup;
// the seed formula and stream behaviour match the legacy ocean build exactly (gate 1).
import CONFIG from 'gift-config';
import { seedOf, noiseOffsetOf } from '../params/schema.js';

export const GIFT = CONFIG;
export const GSEED = seedOf(CONFIG.name, CONFIG.date, CONFIG.seedSalt || '');
export const GOFF = noiseOffsetOf(GSEED);
const urlDay = () => {
  const q = new URLSearchParams(location.search).get('day') ?? (location.hash.match(/day-(\d+)/) || [])[1];
  return q != null && q !== '' && !isNaN(+q) ? +q : null;
};
export const GDAY = (() => {
  const q = urlDay();
  if (q != null) return q;
  const [y, m, d] = GIFT.date.split('-').map(Number), now = new Date();
  return Math.floor((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - new Date(y, m - 1, d)) / 864e5);
})();
// growth 0..1 over the first year; day 0 is already a young, lovely garden
export const GROW = Math.min(1, Math.max(0, GDAY) / (GIFT.growth?.days ?? 365));
export const GKELP = 0.62 + 0.38 * Math.sqrt(GROW);           // kelp height scale
export const GLUSH = 0.55 + 0.45 * Math.sqrt(GROW);           // share of plants, sponges and corals present
export const GBDAY = (() => { const [, m, d] = GIFT.date.split('-').map(Number), n = new Date(); return n.getMonth() + 1 === m && n.getDate() === d; })() || new URLSearchParams(location.search).has('bday') || /(^|#|-)bday/.test(location.hash);
// visitors that arrive over time: [day, slot]; the label comes from the theme's visitorLabels
export const GVISIT = [[3, 0], [7, 1], [14, 2], [30, 3], [60, 4], [100, 5], [180, 6], [270, 7], [365, 8]];
export const GSCH = [0, 0, 0, 0, 0, 3, 3, 14, 60, 60, 180, 180]; // day each fish school arrives (layout SCH order)
export const GMAN = [0, 0, 7, 30, 100, 270];                   // day each manta arrives
// a stable per-position hash in [0,1): decides which plants exist at a growth level, so a later day only adds
export const gHash = (x, y, z) => {
  let h = (Math.imul(Math.floor(x * 7.31) | 0, 73856093) ^ Math.imul(Math.floor(y * 5.17) | 0, 19349663) ^ Math.imul(Math.floor(z * 7.77) | 0, 83492791) ^ GSEED) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
export const grown = (x, y, z, share = GLUSH) => gHash(x, y, z) < share;
