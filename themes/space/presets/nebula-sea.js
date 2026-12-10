// Space preset: nebula-sea (SA 9.3 / 9.4). Mirrors kelp-forest: the same layout layers (field, landmarks,
// columns, clusters, floaters, visitors, set-piece positions, viewpoints), so F-16 holds. Only look + extra differ.
export default {
  id: 'nebula-sea',
  theme: 'space',
  mirrors: 'kelp-forest',
  params: {
    medium: { color: [0.10, 0.08, 0.22], absorption: [0.020, 0.028, 0.040], scatter: [0.020, 0.024, 0.030], density: 0.5, glow: 0.25 },
    light: { color: [2.3, 1.7, 1.0], intensity: 1, shafts: 0.6, exposure: 1.0 },
    // same positions as the wreck / statue, different look:
    setpieces: { primary: { kind: 'black-hole', size: 'small' }, secondary: [{ kind: 'white-hole' }] },
    particles: { dust: 1.0, bubbles: 0.4, rubble: 0 },   // star dust, ether bubbles
    glints: { density: 1.2 },                            // star points
    backdrop: 'starfield',
    extra: {
      blackHole: { size: 'medium', diskColor: [1.0, 0.62, 0.25], lensing: 0.6 },
      whiteHole: { jetLength: 'long', color: [0.75, 0.95, 1.0] },
      clusterMix: 0.7,          // open : globular
      starPalette: 'seed',
      planet: false,
    },
  },
  // treasure: star-core casket between the black hole and the white hole (decided 2026-12-07)
  gift: { treasure: { kind: 'star-core-casket', placement: 'between-primary-and-secondary' }, collectible: 'constellation-letters', plant: ['protostar'] },
};
