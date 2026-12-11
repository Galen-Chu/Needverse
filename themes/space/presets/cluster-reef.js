// Space preset: cluster-reef, mirrors coral-reef (SA 9.4): the same layout positions, a star-cluster look.
export default {
  id: 'cluster-reef',
  theme: 'space',
  extends: 'nebula-sea',
  mirrors: 'coral-reef',
  params: {
    medium: { color: [0.08, 0.14, 0.28], density: 0.2, glow: 0.4 },
    light: { color: [2.6, 2.4, 2.2], shafts: 1.4 },
    setpieces: { primary: { kind: 'black-hole', size: 'small' }, secondary: [{ kind: 'pulsar' }] },
  },
  gift: { treasure: { kind: 'star-core-casket', placement: 'cluster-center' } },
};
