// ============================================================================
// Needverse shared parameter skeleton (SA v1.0 section 8)
// Target location in the project: needverse/params/schema.js
//
// Three things live here:
//   1. STREAMS: the seed-stream numbers. They are the CURRENT ocean code's rseed(n) numbers and must not be
//      renumbered, otherwise the refactored ocean world differs from the baseline (gate 1).
//   2. LAYERS: the 15 shared layers, their keys, ranges and kelp-forest defaults.
//   3. resolvePreset(): turns a preset file (which may extend / mirror another preset) into full SharedParams.
// ============================================================================

// ---------------------------------------------------------------------------- 1. seed streams (SA 8.3)
// rng.fork(STREAMS['columns.random']) must give exactly what rseed(2) gives in the current world.js:
//   legacy: _seed = (GSEED + Math.imul(n, 7919)) | 0, then mulberry-style rnd() from math.js.
export const STREAMS = Object.freeze({
  'columns.framing': 1,     // framing kelp columns around viewpoints
  'columns.random': 2,      // random kelp columns across the world
  'clusters.hotspots': 3,   // plant clusters in hot spots
  'clusters.carpet': 4,     // magenta carpets
  'clusters.tufts': 5,      // ground-cover tufts
  'clusters.onRock': 6,     // sponges and coral on rock
  'clusters.gardens': 7,    // dense sponge / coral gardens
  'floaters.clusters': 8,   // floating boulder clusters
  'floaters.ground': 9,     // scattered ground rocks
  'clusters.walls': 10,     // growth on rock walls
  'particles.rubble': 11,   // pebbles and rubble
  'setpieces.dressing': 12, // barrel sponges etc. in front of viewpoints
  'particles.bubbles': 13,
  'visitors': 14,           // fish schools + mantas (comets + far galaxies in space)
  'treasure': 15,           // chest position + gold glints around it
  'collectibles': 16,       // letter positions
  // 100 and above: theme-only detail (mesh shapes etc.). Themes must never use 1-99.
});
export const THEME_STREAM_MIN = 100;

// legacy seed + noise offset (SA 5.2): identical to the current gift.js
export function seedOf(name, date, salt = '') {
  let h = 0x811c9dc5;
  for (const c of name + '|' + date + (salt ? '|' + salt : '')) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
export function noiseOffsetOf(seed) {
  return [((seed & 1023) / 1023) * 400 + 37, (((seed >>> 10) & 1023) / 1023) * 400 + 59, (((seed >>> 20) & 1023) / 1023) * 400 + 83];
}

// ---------------------------------------------------------------------------- 2. layers (SA 8.2)
// range: [min, max] for numbers; 'rgb' = 3 numbers; 'list' = array; 'enum' = string. seeded: whether the seed
// decides positions in this layer (false = fixed lists in the preset file).
export const LAYERS = [
  { layer: 1, name: 'medium', seeded: false, keys: {
    color: 'rgb', absorption: 'rgb', scatter: 'rgb', density: [0, 1], glow: [0, 1] } },
  { layer: 2, name: 'light', seeded: false, keys: {
    color: 'rgb', intensity: [0, 3], direction: 'rgb', shafts: [0, 2], exposure: [0.5, 2] } },
  { layer: 3, name: 'field', seeded: true, keys: {
    roughness: [0, 2], warp: [0, 2], cells: [0, 2], layers: [0, 1], boundary: 'object' } },
  { layer: 4, name: 'landmarks', seeded: false, keys: { pillars: 'list', arches: 'list', tunnels: 'list', clearings: 'list' } },
  { layer: 5, name: 'columns', seeded: true, streams: ['columns.framing', 'columns.random'], keys: {
    density: [0, 2], height: [5, 45], zones: 'list', palette: 'enum' } },
  { layer: 6, name: 'clusters', seeded: true, streams: ['clusters.hotspots', 'clusters.carpet', 'clusters.tufts', 'clusters.onRock', 'clusters.gardens', 'clusters.walls'], keys: {
    density: [0, 3], size: [0.5, 2], palette: 'enum', carpet: [0, 2], onRock: [0, 3], walls: [0, 2] } },
  { layer: 7, name: 'floaters', seeded: true, streams: ['floaters.clusters', 'floaters.ground'], keys: { density: [0, 2], size: [0.5, 2] } },
  { layer: 8, name: 'visitors.small', seeded: true, streams: ['visitors'], keys: { small: [0, 20] } },
  { layer: 9, name: 'visitors.large', seeded: true, streams: ['visitors'], keys: { large: [0, 8] } },
  { layer: 10, name: 'setpieces.primary', seeded: false, keys: { primary: 'object' } },
  { layer: 11, name: 'setpieces.secondary', seeded: false, keys: { secondary: 'list' } },
  { layer: 12, name: 'particles', seeded: true, streams: ['particles.rubble', 'particles.bubbles'], keys: { dust: [0, 2], bubbles: [0, 2], rubble: [0, 2] } },
  { layer: 13, name: 'glints', seeded: true, keys: { density: [0, 2] } },
  { layer: 14, name: 'backdrop', seeded: false, keys: { backdrop: 'enum' } },
  { layer: 15, name: 'viewpoints', seeded: false, keys: { viewpoints: 'list' } },
];

// ---------------------------------------------------------------------------- 3. presets
// A preset file exports { id, theme, extends?, mirrors?, transform?, params }.
//   extends: another preset of the same theme; its params are deep-merged under this one.
//   mirrors: (space only) the ocean preset whose LAYOUT layers (3-15 positions) are reused unchanged, so F-16 holds.
//   transform: optional landmark transform applied to the inherited lists (see presets/ocean/*.js).
export function deepMerge(base, over) {
  if (Array.isArray(over) || typeof over !== 'object' || over === null) return over === undefined ? base : over;
  const out = { ...(base || {}) };
  for (const k of Object.keys(over)) out[k] = deepMerge(base ? base[k] : undefined, over[k]);
  return out;
}
export function resolvePreset(id, registry) {
  const p = registry[id];
  if (!p) throw new Error(`unknown preset ${id}`);
  let base = {};
  if (p.extends) base = resolvePreset(p.extends, registry);
  if (p.mirrors) { const m = resolvePreset(p.mirrors, registry); base = deepMerge(base, layoutOnly(m)); }
  return deepMerge(base, p.params);
}
// the parts of a preset that decide positions: everything a mirrored theme must share
const LAYOUT_KEYS = ['field', 'landmarks', 'columns', 'clusters', 'floaters', 'visitors', 'setpieces', 'viewpoints'];
export function layoutOnly(params) {
  const o = {};
  for (const k of LAYOUT_KEYS) if (params[k] !== undefined) o[k] = params[k];
  return o;
}

// validation used by the build script (prints warnings, never throws for range issues)
export function validate(params) {
  const warn = [];
  const chk = (path, v, r) => {
    if (r === 'rgb' && !(Array.isArray(v) && v.length === 3)) warn.push(`${path}: expected [r, g, b]`);
    else if (Array.isArray(r) && typeof v === 'number' && (v < r[0] || v > r[1])) warn.push(`${path}=${v} outside ${r}`);
  };
  for (const L of LAYERS) {
    const top = L.name.split('.')[0], obj = params[top];
    if (obj === undefined) { warn.push(`missing layer ${L.layer} ${top}`); continue; }
    if (typeof obj !== 'object') continue;
    for (const [k, r] of Object.entries(L.keys)) if (obj[k] !== undefined) chk(`${top}.${k}`, obj[k], r);
  }
  return warn;
}
