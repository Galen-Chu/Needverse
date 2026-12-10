// Space theme (SA 9): implements the Theme contract of SA 6.1 over the shared layout + this theme's
// shaders and meshes. The build resolves the preset (which mirrors kelp-forest) and passes it in ctx.params;
// ctx.layout is the shared layout computed once from the reference parameters, so every position —
// viewpoints, letters, the casket, the set pieces — matches the ocean build exactly (F-16, T-11).
import { INFO } from './info.js';
import { buildSpaceWorld } from './world.js';
import { PRESETS } from './presets/index.js';

export const meta = {
  id: INFO.id,
  names: INFO.names,
  plantKinds: INFO.plantKinds,
  ui: { label: INFO.label, palette: INFO.palette, loading: INFO.loading, visitorLabels: INFO.visitorLabels, enter: INFO.enter },
  scale: { unit: 'm', collectRadius: 9, hintRadius: 30, hintResetRadius: 45, cardRadius: 4.5 },  // same layout, same thresholds (SA 9.6)
  presets: PRESETS,
  presetLabel: (id) => INFO.presetLabels[id] ?? id,
};

let world = null, layout = null, presetId = '';

export const theme = {
  meta,
  async build(ctx) {
    layout = ctx.layout; presetId = ctx.preset;
    world = await buildSpaceWorld(ctx);
  },
  update() {},               // everything animates from the frame time in the shaders
  renderScene(e, rt) { world.renderScene(e, rt); },
  dispose() { world = null; },
  viewpoints() { return layout.POSES; },
  placeCollectibles(items) { return layout.letters; },  // the constellation letters are part of the shared glint buffer
  setCollected() {},                                     // collected letters stay visible, like the ocean's (docs/DECISIONS.md)
  treasure() { const c = layout.chest; return { position: [c.x, c.y, c.z], viewpoint: 1 }; },
  setTreasureState(s) { world.setTreasureState(s); },    // the casket lights up when unlocked
  placeAt(x, y, z) { return world.placeAt(x, y, z); },
  setPlants(list, growDays) { world.setPlants(list, growDays); },
  // procedural ambience is ocean-only in v1 (docs/DECISIONS.md D-3): no sound, the mute key does nothing
};
