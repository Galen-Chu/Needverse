// Ocean preset: kelp-forest (SA 7.2 / 7.3). The reference preset: every value below is copied from the
// current, accepted ocean code (reference/ocean-current/source/src). Refactoring must reproduce the baseline exactly.
export default {
  id: 'kelp-forest',
  theme: 'ocean',
  params: {
    // layer 1: water (shaders.js WCOL, KD, SIG)
    medium: { color: [0.34, 0.62, 0.70], absorption: [0.048, 0.0245, 0.020], scatter: [0.052, 0.0235, 0.0205], density: 0.5, glow: 0 },
    // layer 2: sun (shaders.js SUNC; light shafts tint WCOL + (.30, .10, -.16)); depth = 40 m start
    light: { color: [2.35, 1.66, 0.92], intensity: 1, direction: [0, 1, 0], shafts: 1.0, exposure: 1.0, depth: 40 },
    // layer 3: density field (shaders.js W_DENS); boundary ring = ss(156, 172, rad) rising ~60 m
    field: { roughness: 1.0, warp: 1.0, cells: 1.0, layers: 0.6, boundary: { start: 156, end: 172, height: 60 } },
    // layer 4: hand-authored landmarks (world.js MESAS, ARCHES, HOLES, CLEARS), field order as in world.js comments
    landmarks: {
      pillars: [ // ax, az, bx, bz, radius, top, overhang, waist
        [-37, -42, -33, -22, 9, -7, 3.5, 2], [-29, -15, -33, 5, 12, -14, 3, 2], [-36, 11, -30, 27, 9, -5, 4, 2],
        [30, -45, 35, -27, 9, -9, 4, 2], [37, -20, 31, -3, 11, -16, 3, 2], [32, 5, 35, 9, 7, -8, 4, 2],
        [19, -15, 19, -15, 4.4, -6, 2, 1.5], [6, -88, 6, -88, 10, -34, 0, 0], [0, -106, 0, -106, 8, 3, 2, 2],
        [44, 6, 47, -8, 7, -17, 3, 1], [33, 29, 37, 12, 9, -19, -6.5, 0], [74, 14, 74, 14, 8, -15, 3, 1],
        [-84, -34, -80, -12, 10, -7, 6, 2], [-78, -6, -83, 12, 12, -13, 5, 2], [-82, 18, -79, 32, 9, -8, 6, 2],
        [-17, 62, -19, 78, 10, -6, 9, 3], [-21, 84, -18, 100, 11, -9, 8, 3], [22, 67, 24, 80, 7, -11, 6, 2],
        [-16, 122, 34, 122, 9, -27, 3, 2],
      ],
      arches: [ // cx, cy, cz, yaw, major radius, minor radius, y squash
        [-23, -9.5, -16, 0.3, 4.2, 1.4, 1.2], [0, -45, -34, 1.57, 14, 2.7, 1.2], [-40, -45, 44, 1.57, 10, 2.2, 1.3],
      ],
      tunnels: [[19, -21, -23, 2.5, 19, -21, -7], [9, -37, 108, 4.2, 9, -34, 136]], // ax, ay, az, radius, bx, by, bz
      clearings: [ // ax, az, bx, bz, radius, softness
        [0, -45, 0, 35, 22, 10], [0, -86, 0, -86, 46, 12], [42, 24, 74, 6, 22, 10], [72, -26, 72, -26, 26, 10],
        [-60, -36, -60, 36, 13, 8], [-60, 42, -18, 46, 12, 8], [4, 58, 8, 100, 24, 10], [-34, -74, -56, -46, 11, 8],
      ],
    },
    // layer 5: kelp columns. zones = KELPZ (x, z, radius, density); exclusions = NOKELP (x, z, radius)
    columns: {
      density: 1.0, height: [15, 40], palette: 'green',
      zones: [[-32, -5, 13, 0.85], [0, -86, 46, 1], [72, -26, 27, 0.9], [-60, -4, 11, 0.8], [0, -36, 12, 0.55], [-17, -8, 6, 0.8], [15, -8, 6, 0.8], [-4, 120, 20, 0.4], [-45, -63, 15, 0.9], [62, -26, 12, 0.9], [-100, 70, 30, 0.8], [100, 60, 30, 0.8], [-95, -90, 32, 0.8], [105, -85, 30, 0.7]],
      exclusions: [[-5, -106.5, 8], [4.6, -109.4, 10], [14.2, -112.3, 12], [-26, -100, 6], [-20.5, -101.7, 4.5], [-14.8, -104.5, 6], [-7.5, -107.8, 7], [4, 112, 11], [2, 4, 15], [42, 22, 12], [6, 78, 19], [-58, -16, 8], [9, -66, 9], [8, -76, 8]],
      // framing columns are given relative to viewpoints (rel(i, forward, right)); move the list from world.js
      // makeWorld() "framing" block verbatim (SA 8.3 stream 1). LEGACY: world.js lines ~168-186.
      framing: 'LEGACY',
    },
    // layer 6: hot spots (HOT), magenta carpets (MAGENTA), purple zone (PURPLE), sponge zones (ZS), gardens
    clusters: {
      density: 1.0, size: 1.0, palette: 'magenta-purple', carpet: 1.0, onRock: 1.0, walls: 1.0,
      hotspots: [[0, 5, 30], [42, 30, 24], [6, 82, 34], [-58, 10, 24], [4, -88, 30], [-36, 44, 18], [-46, -60, 20]],
      carpets: [[14, 6, 13], [-4, 20, 9], [6, 84, 30], [-58, 8, 10], [50, 30, 12], [8, -70, 10], [-12, -98, 9], [-36, 44, 9], [-46, -60, 9], [24, 42, 8], [-56, 26, 9], [-44, 38, 8], [-10, 44, 8], [12, 24, 8], [-50, -45, 8]],
      purpleZone: [6, 84],
      spongeZones: [[-58, 8, 30, 1], [0, 0, 30, 0.7], [6, 84, 36, 0.9], [4, -88, 22, 0.6], [44, 20, 24, 0.5]],
      gardens: [[-68, -6, 9, 260], [-66, 6, 7, 160], [16, 72, 7, 200], [-6, 74, 6, 120], [-13, -2, 6, 80], [8, -88, 8, 160], [44, 12, 7, 120], [-62, 22, 6, 140], [-47, 40, 6, 140], [-30, 47, 6, 120], [-12, 48, 5, 100], [14, 28, 6, 140], [28, 45, 6, 120], [-36, -76, 6, 130], [-49, -58, 6, 130], [-58, -38, 6, 120]],
    },
    floaters: { density: 1.0, size: 1.0 },          // layer 7 (rock clusters: LEGACY list in world.js rseed(8) block)
    visitors: { small: 12, large: 6 },               // layers 8-9 (SCH, mantas lists: LEGACY world.js rseed(14) block)
    setpieces: {                                     // layers 10-11
      primary: { kind: 'wreck', position: [59.5, -23, 6], rotation: 'SHIPQ', scale: 1 },
      secondary: [{ kind: 'statue', position: 'LEGACY (world.js fluke placement)' }],
    },
    particles: { dust: 1.0, bubbles: 1.0, rubble: 1.0 },  // layer 12
    glints: { density: 1.0 },                              // layer 13
    backdrop: 'water-surface',                             // layer 14
    viewpoints: [                                          // layer 15 (main.js POSES; y is above the floor)
      [10, 1.3, 7, -9, -31, -10], [50, 1.3, 34, 58, -23, 8], [-26, 2.2, -100, 0, -9, -108],
      [-55, 1.5, -18, -60, -30, 8], [10, 1.2, -62, 6, -22, -90], [3, 1.6, 62, 1, -28, 100],
    ],
    extra: { kelpPalette: ['green', 'magenta', 'purple'], fishSchools: 12, mantas: 6, glow: 0, wreck: true, statue: true },
  },
  // gift elements (SA 7.1): treasure = chest 6.5 m forward / 2.2 m left of viewpoint 2 (rel(1, 6.5, -2.2))
  gift: { treasure: { kind: 'chest', viewpoint: 2, rel: [6.5, -2.2] }, collectible: 'gold-glint-letters', plant: ['sponge', 'coral'] },
};
