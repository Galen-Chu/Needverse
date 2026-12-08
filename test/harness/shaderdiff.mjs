// temp: compare legacy composed WGSL vs mine, both under the gate-1 parameters (LV=2)
import { readFileSync, writeFileSync } from 'fs';
import vm from 'vm';
import { spawnSync } from 'child_process';
import path from 'path';

const KIT = 'C:/Users/a25002/OneDrive - 德安資訊/桌面/needverse-dev-kit/reference/ocean-current/source/src';
const SEED = 1246926515;
const GOFF = [((SEED & 1023) / 1023) * 400 + 37, (((SEED >>> 10) & 1023) / 1023) * 400 + 59, (((SEED >>> 20) & 1023) / 1023) * 400 + 83];
const sandbox = {
  GOFF, RAYN: 12, SHADOW: 2048, WATER: 256, AA: 1, LV: 2,
  console, Math, Number, String, Array, Object, JSON,
};
vm.createContext(sandbox);
const KEYS = ['W_NOISE', 'W_DENS', 'W_FS', 'W_DETAIL', 'W_BLIT', 'W_WATER', 'S_G', 'S_B', 'W_SOLID', 'W_LEAF', 'W_ANIM', 'W_SURF', 'W_SPR', 'W_RAYS', 'W_RBLUR', 'W_POST'];
const legacy = vm.runInContext(readFileSync(path.join(KIT, 'shaders.js'), 'utf8') + '\n;({' + KEYS.join(',') + '})', sandbox);

const r = spawnSync('node', ['tmp-shader-entry.mjs'], { cwd: path.resolve('.'), encoding: 'utf8', shell: true });
const mine = JSON.parse(r.stdout.split('@@MINE@@')[1]);

// the scene shaders are <prologue> + <tail>; compare the tails after each side's own prologue
const mySB = mine.W_SOLID.slice(0, mine.W_SOLID.indexOf('struct VI'));
for (const k of ['W_SOLID', 'W_LEAF', 'W_ANIM', 'W_SURF', 'W_SPR', 'W_RAYS']) {
  const tailA = legacy[k].slice(legacy.S_B.length);
  const ok = mine[k].endsWith(tailA);
  console.log(k, 'tail-after-prologue', ok ? 'IDENTICAL' : 'DIFFERS');
  if (!ok) {
    const i = mine[k].indexOf(tailA.slice(0, 40));
    console.log('  mine prologue len', mine[k].indexOf('struct VI'), 'legacy prologue len', legacy.S_B.length, 'mine len', mine[k].length, 'legacy len', legacy[k].length);
  }
}

// normalize: strip leading zeros/zero-padding of decimals so .052 == 0.05200
const norm = (s) => s.replace(/(\d)\.(\d*?)0+(?=\D|$)/g, (m, a, b) => (b ? a + '.' + b : a)).replace(/0\.(\d)/g, '.\$1');
for (const k of Object.keys(mine)) {
  const A = legacy[k], B = mine[k];
  if (A === undefined) { console.log(k, 'missing in legacy'); continue; }
  if (A === B) { console.log(k, 'IDENTICAL', A.length); continue; }
  if (norm(A) === norm(B)) { console.log(k, 'SAME-modulo-number-format', A.length, B.length); continue; }
  console.log(k, 'DIFFERS', 'legacy', A.length, 'mine', B.length);
  // word diff, first 30
  const wa = A.split(/(\s+)/), wb = B.split(/(\s+)/);
  let shown = 0;
  for (let i = 0; i < Math.max(wa.length, wb.length) && shown < 30;) {
    if (wa[i] === wb[i]) { i++; continue; }
    let j = i;
    while (j < Math.max(wa.length, wb.length) && wa[j] !== wb[j]) j++;
    console.log('  @chunk', JSON.stringify(wa.slice(i, j).join('').slice(0, 160)), '\n     -> ', JSON.stringify(wb.slice(i, j).join('').slice(0, 160)));
    shown++; i = j;
  }
}
