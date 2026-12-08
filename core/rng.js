// Seed streams (SA 5.2 / 8.3): one mutable generator, re-seeded per system with rseed(n).
// The world seed is injected once by the bootstrap (core never reads the gift config).
let WORLD = 0, _seed = 0;
export const initRng = (worldSeed) => { WORLD = worldSeed | 0; _seed = WORLD; };
export const rnd = () => {
  _seed = (_seed + 0x6D2B79F5) | 0;
  let t = Math.imul(_seed ^ (_seed >>> 15), 1 | _seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
export const rr = (a, b) => a + (b - a) * rnd();
// each generator system starts its own random stream, so the systems stay independent;
// the numbers are registered by logical name in params/schema.js STREAMS
export const rseed = (s) => { _seed = (WORLD + Math.imul(s, 7919)) | 0; };
export const rngSeed = () => WORLD;
