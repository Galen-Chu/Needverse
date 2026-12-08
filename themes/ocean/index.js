// Ocean theme (SA 7): implements the Theme contract of SA 6.1 over the shared layout + this theme's shaders,
// meshes and packing. The build resolves the preset and passes it in ctx.params; ctx.layout is the shared
// layout computed once from the reference (kelp-forest) parameters.
import { INFO } from './info.js';
import { buildOceanWorld } from './world.js';
import { PRESETS } from './presets/index.js';
import * as audio from './audio.js';

export const meta = {
  id: INFO.id,
  names: INFO.names,
  plantKinds: INFO.plantKinds,
  ui: { label: INFO.label, palette: INFO.palette, loading: INFO.loading, visitorLabels: INFO.visitorLabels, enter: INFO.enter },
  scale: { unit: 'm', collectRadius: 9, hintRadius: 30, hintResetRadius: 45, cardRadius: 4.5 },
  presets: PRESETS,
  presetLabel: (id) => INFO.presetLabels[id] ?? id,
};

let world = null, layout = null, presetId = '';

export const theme = {
  meta,
  async build(ctx) {
    layout = ctx.layout; presetId = ctx.preset;
    world = await buildOceanWorld(ctx);
  },
  update() {},               // ocean animation is fully time-driven in the shaders
  renderScene(e, rt) { world.renderScene(e, rt); },
  dispose() { world = null; },
  viewpoints() { return layout.POSES; },
  placeCollectibles(items) { return layout.letters; },  // the golden letters are part of the shared glint buffer
  setCollected() {},                                     // legacy behaviour: collected letters stay visible
  treasure() { const c = layout.chest; return { position: [c.x, c.y, c.z], viewpoint: 1 }; },
  setTreasureState() {},                                 // the chest itself never changes look (legacy behaviour)
  placeAt(x, y, z) { return world.placeAt(x, y, z); },
  setPlants(list, growDays) { world.setPlants(list, growDays); },
  sound: audio.sound,                                     // procedural ambience is ocean-only in v1 (docs/DECISIONS.md)
  mute: audio.mute,
};
