// Space preset: black-hole-abyss, mirrors deep-canyon (SA 9.4): the same layout positions, an abyss look.
export default {
  id: 'black-hole-abyss',
  theme: 'space',
  extends: 'nebula-sea',
  mirrors: 'deep-canyon',
  params: {
    medium: { color: [0.01, 0.01, 0.04], density: 0.9, glow: 0.05 },
    light: { color: [0.5, 0.5, 0.9], shafts: 0.2 },
    setpieces: { primary: { kind: 'black-hole', size: 'large' }, secondary: [{ kind: 'white-hole' }, { kind: 'pulsar' }] },
    extra: { blackHole: { size: 'large', lensing: 1.0 } },
  },
  gift: { treasure: { kind: 'star-core-casket', placement: 'between-primary-and-secondary' } },
};
