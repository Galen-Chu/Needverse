// Save data (SA 5.7): progress lives only in the recipient's browser, under nv:<seed>: keys.
// Every read and write is wrapped: a failing store never stops the game.
import { GSEED } from './growth.js';

const KEY = (k) => `nv:${GSEED}:${k}`;
export const load = (k, dflt) => { try { const v = localStorage[KEY(k)]; return v === undefined ? dflt : v; } catch { return dflt; } };
export const save = (k, v) => { try { localStorage[KEY(k)] = v; } catch {} };
export const PLANT_MAX = 80;
