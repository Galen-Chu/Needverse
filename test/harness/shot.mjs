// usage: node shot.mjs file-url out-prefix [shots...]   shot = digit 1-9 (viewpoint) or "menu" or "dive" or "js:..."
// Headless Chrome + software WebGPU; frames advance only when asked (see shim.js). Add ?q=low to force Low quality.
import puppeteer from 'puppeteer-core'; import fs from 'fs'; import { fileURLToPath } from 'url'; import path from 'path';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' : '/usr/bin/google-chrome');
const [file, out, ...shots] = process.argv.slice(2);
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new',
  args: process.platform === 'win32'
    ? ['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--no-sandbox']
    : ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=swiftshader', '--no-sandbox'], protocolTimeout: 1800000 });
const p = await b.newPage(); await p.setViewport({ width: 800, height: 450 });
p.on('console', (m) => { const t = m.text(); if (!/GPU stalls|Preferred format/.test(t)) console.log('[console]', t.slice(0, 4000)); });
p.on('pageerror', (e) => console.log('[err]', e.message));
await p.evaluateOnNewDocument(fs.readFileSync(path.join(HERE, 'shim.js'), 'utf8'));
// optional pre-seeded localStorage for a run: KV=1,KV2=2 (card test: nv:<seed>:found=01234)
if (process.env.WIPE) await p.evaluateOnNewDocument(() => { try { localStorage.clear(); } catch {} }); // file:// pages share ONE origin: without this, a production run's dynamic-resolution keep() poisons the next run's pix/det
if (process.env.SHOT_STORAGE) for (const kv of process.env.SHOT_STORAGE.split(',')) { const i = kv.indexOf('='); await p.evaluateOnNewDocument(([k, v]) => { localStorage[k] = v; }, [kv.slice(0, i), kv.slice(i + 1)]); }
const t0 = Date.now(), T = () => ((Date.now() - t0) / 1000).toFixed(0) + 's';
await p.goto(file);
for (;;) {
  const st = await p.evaluate(() => [document.body.className, document.getElementById('s').textContent]);
  console.log(T(), st.join(' | '));
  if (st[0] === 'm' || st[0].includes('e')) break;
  await new Promise((r) => setTimeout(r, 5000));
}
if ((await p.evaluate(() => document.body.className)).includes('e')) { console.log('page failed to start; aborting shots'); await b.close(); process.exit(1); }
await p.evaluate(() => __step(2));
for (const s of shots) {
  if (s === 'menu') { await p.evaluate(() => __step(1)); await p.screenshot({ path: `${out}-menu.png` }); console.log(T(), 'shot menu'); continue; }
  if (s === 'dive') { await p.evaluate(() => document.getElementById('d').click()); continue; }
  if (s.startsWith('js:')) { await p.evaluate(s.slice(3)); continue; }
  await p.keyboard.press('Digit' + s);
  await p.evaluate(() => __step(3, 400));
  await p.evaluate(() => __grab()); await p.screenshot({ path: `${out}-${s}.png` }); await p.evaluate(() => __ungrab());
  console.log(T(), 'shot', s);
}
await b.close();
