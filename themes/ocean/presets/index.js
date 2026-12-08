// Ocean preset registry (pure data; safe to import from the build script and from layout resolution).
import kelpForest from './kelp-forest.js';
import coralReef from './coral-reef.js';
import deepCanyon from './deep-canyon.js';
export const PRESETS = { [kelpForest.id]: kelpForest, [coralReef.id]: coralReef, [deepCanyon.id]: deepCanyon };
export const PRESET_LABELS = { 'kelp-forest': '海帶森林', 'coral-reef': '珊瑚礁', 'deep-canyon': '深海峽谷' };
