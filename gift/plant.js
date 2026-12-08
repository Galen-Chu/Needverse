// Planting (SA 5.6): press G to place one plant a few metres ahead; kept in this browser, growing to full
// size over plant.growDays days. The only place Math.random() is allowed: the recipient's own interaction.
import { sin, cos, min } from '../core/math.js';
import { toast } from '../core/ui.js';
import { F, CX, CY, CZ, YAW } from '../core/camera.js';
import { STRINGS, fill } from './strings.zh-Hant.js';
import { GIFT } from './growth.js';
import * as store from './storage.js';

export function makePlant(theme) {
  const names = theme.meta.names;
  const PMAX = GIFT.plant?.max ?? 80, growDays = GIFT.plant?.growDays ?? 14;
  let plants = [];
  try { plants = JSON.parse(store.load('plants', '[]')).slice(0, PMAX); } catch {}
  const kinds = theme.meta.plantKinds ?? { 0: names.plant, 1: names.plant, 2: names.plant, 3: names.plant, 4: names.plant, 5: names.plant };
  const plant = () => {
    if (GIFT.plant && GIFT.plant.enabled === false) return;
    if (plants.length >= PMAX) { toast(STRINGS.plantFull); return; }
    const x = F[CX] + sin(F[YAW]) * 3.5, z = F[CZ] - cos(F[YAW]) * 3.5, y = F[CY];
    const spot = theme.placeAt(x, y, z);
    if (!spot) { toast(STRINGS.plantTooFar); return; }
    const type = (Math.random() * 6) | 0;
    plants.push([+spot.position[0].toFixed(2), +spot.position[1].toFixed(2), +spot.position[2].toFixed(2), type, +(Math.random() * 6.28).toFixed(2), +Math.random().toFixed(3), +(type > 2 ? 0.8 + Math.random() * 0.7 : 0.6 + Math.random() * 0.5).toFixed(2), Date.now()]);
    store.save('plants', JSON.stringify(plants));
    theme.setPlants(plants, growDays);
    toast(fill(STRINGS.plantOk, { n: plants.length, plant: kinds[type] ?? names.plant }));
  };
  const restore = () => { if (plants.length) theme.setPlants(plants, growDays); };
  return { plant, restore, get count() { return plants.length; } };
}
