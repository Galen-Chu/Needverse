// Ocean preset: deep-canyon (SA 7.3). Same layout as kelp-forest; walls made taller and steeper by `transform`.
// New elements: bioluminescent life (glow) and hydrothermal vents (secondary set piece). Status: phase 3.
export default {
  id: 'deep-canyon',
  theme: 'ocean',
  extends: 'kelp-forest',
  transform: { landmarkTop: 0.6, overhang: 1.3 },   // pillar tops raised by 60 % of their height, overhangs x1.3
  params: {
    medium: { color: [0.03, 0.10, 0.20], absorption: [0.090, 0.050, 0.030], scatter: [0.060, 0.040, 0.030] },
    light: { color: [0.5, 0.6, 0.9], shafts: 0.2, depth: 75 },
    field: { roughness: 1.8 },
    columns: { density: 0 },
    clusters: { density: 0.4, carpet: 0.3, onRock: 1.2 },
    visitors: { small: 6, large: 6 },
    setpieces: { secondary: [{ kind: 'vent', position: 'at statue position' }] },
    extra: { fishSchools: 6, glow: 1.6, wreck: true, statue: false, largeVisitor: 'jellyfish' },
  },
  gift: { treasure: { kind: 'glowing-chest', viewpoint: 2, rel: [6.5, -2.2], note: 'beside the vent' } },
};
