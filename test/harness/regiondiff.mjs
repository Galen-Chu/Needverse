// temp: per-rseed-region strict token diff (legacy world.js vs params/layout.js), identifiers normalized
import { readFileSync } from 'fs';
const A = readFileSync('C:/Users/a25002/OneDrive - 德安資訊/桌面/needverse-dev-kit/reference/ocean-current/source/src/world.js', 'utf8');
const B = readFileSync('params/layout.js', 'utf8');

const regions = (src) => {
  const out = new Map();
  const re = /rseed\((\d+)\)/g;
  let m, prev = null;
  const marks = [];
  while ((m = re.exec(src))) marks.push([m[1], m.index]);
  for (let i = 0; i < marks.length; i++) {
    const end = i + 1 < marks.length ? marks[i + 1][1] : src.length;
    out.set(marks[i][0], src.slice(marks[i][1], end));
  }
  return out;
};
const norm = (s) => s
  .replace(/\/\/[^\n]*/g, '')
  .replace(/const [A-Za-z_$][\w$]* = (\[[^[\]]*\]|P\.[\w.]+)/g, '') // drop inline const array defs (verified separately)
  .replace(/ctx\./g, '').replace(/T\.wp/g, 'wp').replace(/T\.wn/g, 'wn').replace(/P\.clusters\.\w+/g, 'LIST').replace(/P\.columns\.\w+/g, 'LIST')
  .split(/[\s,;()]+/).filter(Boolean);
const ra = regions(A), rb = regions(B);
for (const k of [...new Set([...ra.keys(), ...rb.keys()])].sort((x, y) => +x - +y).map(String)) {
  const a = ra.get(k), b = rb.get(k);
  if (!a || !b) { console.log('region', k, a ? 'missing in MINE' : 'missing in LEGACY'); continue; }
  const wa = norm(a), wb = norm(b);
  if (wa.join(' ') === wb.join(' ')) { console.log('region', k, 'OK', wa.length, 'tokens'); continue; }
  console.log('region', k, 'DIFFERS (leg', wa.length, 'mine', wb.length, 'tokens)');
  let i = 0, shown = 0;
  while (i < Math.max(wa.length, wb.length) && shown < 4) {
    if (wa[i] === wb[i]) { i++; continue; }
    let j = i;
    while (j < Math.max(wa.length, wb.length) && wa[j] !== wb[j]) j++;
    console.log('  LEG:', JSON.stringify(wa.slice(i, Math.min(j, i + 24)).join(' ')).slice(0, 260));
    console.log('  MIN:', JSON.stringify(wb.slice(i, Math.min(j, i + 24)).join(' ')).slice(0, 260));
    shown++; i = j;
  }
}
