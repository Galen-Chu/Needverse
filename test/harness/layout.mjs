// T-11: the space world must lay out identically to the ocean (same seed => same JSON), and both must
// match the recorded baseline layout. usage: node layout.mjs a.html b.html [baseline.json]
import puppeteer from 'puppeteer-core'; import fs from 'fs'; import { fileURLToPath } from 'url'; import path from 'path';
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' : '/usr/bin/google-chrome');
const args = process.argv.slice(2);
const grab = async (file) => {
  const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new',
    args: ['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--no-sandbox'], protocolTimeout: 1800000 });
  const p = await b.newPage(); await p.setViewport({ width: 800, height: 450 });
  p.on('pageerror', (e) => console.log('[err]', file, e.message));
  await p.goto(file);
  for (;;) {
    const st = await p.evaluate(() => document.body.className);
    if (st === 'm' || st.includes('e')) break;
    await new Promise((r) => setTimeout(r, 5000));
  }
  const layout = await p.evaluate(() => JSON.stringify(window.__g.layout()));
  await b.close();
  if (typeof layout !== 'string') throw new Error(`no __g.layout() in ${file}`);
  return layout;
};
const A = await grab(args[0]);
console.log(args[0], A.length, 'bytes');
if (args[1]) {
  const B = await grab(args[1]);
  console.log(args[1], B.length, 'bytes');
  if (A === B) console.log('PASS T-11 layouts identical');
  else {
    console.log('FAIL T-11 layouts differ');
    const a = JSON.parse(A), c = JSON.parse(B);
    for (const k of new Set([...Object.keys(a), ...Object.keys(c)])) if (JSON.stringify(a[k]) !== JSON.stringify(c[k])) console.log('  differs:', k);
    process.exit(1);
  }
}
if (args[2]) {
  // test/baseline/layout.json uses the pre-refactor schema ({seed, chest, letters, poses});
  // compare semantically instead of string-matching the new __g.layout() serialization.
  const live = JSON.parse(A), base = JSON.parse(fs.readFileSync(args[2], 'utf8'));
  const near = (a, c) => Math.abs(a - c) < 1e-9;
  const errs = [];
  if (live.seed !== base.seed) errs.push('seed');
  if (!near(live.treasure.position[0], base.chest.x) || !near(live.treasure.position[1], base.chest.y) ||
      !near(live.treasure.position[2], base.chest.z) || !near(live.treasure.yaw, base.chest.yaw)) errs.push('chest');
  if (live.collectibles.length !== base.letters.length) errs.push('letters count');
  else base.letters.forEach((bl, i) => { const cl = live.collectibles[i];
    if (!(near(cl.position[0], bl[0]) && near(cl.position[1], bl[1]) && near(cl.position[2], bl[2]) && cl.char === bl[3])) errs.push(`letter ${i} ${cl.char}`); });
  if (live.poses.length !== base.poses.length) errs.push('poses count');
  else base.poses.forEach((bp, i) => { const pp = live.poses[i]; for (let k = 0; k < 6; k++) if (!near(bp[k], pp[k])) { errs.push(`pose ${i}[${k}]`); break; } });
  console.log(errs.length ? 'FAIL baseline layout differs: ' + errs.join(', ') : 'PASS baseline layout matches (semantic)');
  if (errs.length) process.exit(1);
}
