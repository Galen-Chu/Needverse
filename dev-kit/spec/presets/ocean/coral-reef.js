// Ocean preset: coral-reef (SA 7.3). Same layout as kelp-forest (same landmarks, viewpoints, seed streams),
// so every gift keeps the same places across presets; only the look and densities change.
// Landmarks are flattened by `transform` instead of being redesigned. Status: to build in phase 3.
export default {
  id: 'coral-reef',
  theme: 'ocean',
  extends: 'kelp-forest',
  transform: { landmarkTop: -0.5, overhang: 0.4 },  // pillar tops lowered by 50 % of their height, overhangs x0.4
  params: {
    medium: { color: [0.25, 0.75, 0.85], absorption: [0.040, 0.020, 0.016], scatter: [0.030, 0.016, 0.014] },
    light: { color: [2.6, 2.3, 1.8], shafts: 1.4, depth: 12 },
    field: { roughness: 0.5 },
    columns: { density: 0.2 },
    clusters: { density: 2.8, carpet: 1.6, onRock: 1.5 },
    visitors: { small: 18, large: 6 },
    setpieces: { primary: { visible: false } },   // wreck hidden, its position kept so mirrored presets stay aligned
    extra: { fishSchools: 18, glow: 0, wreck: false, statue: true, shallowCaustics: true },
  },
  gift: { treasure: { kind: 'chest', viewpoint: 2, rel: [6.5, -2.2], note: 'between reef rocks' } },
};
