// usage: node shot.mjs file-url out-prefix [shots...]   shot = digit 1-6 (viewpoint) or "menu"
import puppeteer from 'puppeteer-core'; import fs from 'fs'; import { fileURLToPath } from 'url'; import path from 'path';
const HERE = path.dirname(fileURLToPath(import.meta.url)), CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const [file, out, ...shots] = process.argv.slice(2);
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new',
  args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=swiftshader', '--no-sandbox'], protocolTimeout: 1800000 });
const p = await b.newPage(); await p.setViewport({ width: 800, height: 450 });
p.on('console', (m) => { const t = m.text(); console.log('[console]', t.slice(0, 200000)); });
p.on('pageerror', (e) => console.log('[err]', e.message));
await p.evaluateOnNewDocument(fs.readFileSync(path.join(HERE, 'shim.js'), 'utf8'));
await p.evaluateOnNewDocument((lv) => { try { localStorage.abyssal = lv; localStorage.abyssalLoad = ''; } catch {} }, process.env.LVS || '2,360000,1');
const t0 = Date.now(), T = () => ((Date.now() - t0) / 1000).toFixed(0) + 's';
await p.goto(file);
for (;;) {
  const st = await p.evaluate(() => [document.body.className, document.getElementById('s').textContent]);
  console.log(T(), st.join(' | '));
  if (st[0] === 'm' || st[0].includes('e')) break;
  await new Promise(r => setTimeout(r, 5000));
}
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
