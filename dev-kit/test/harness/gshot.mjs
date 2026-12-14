// usage: node gshot.mjs url out-prefix view... (view = 0-3, or js:...)
import puppeteer from 'puppeteer-core'; import fs from 'fs'; import { fileURLToPath } from 'url'; import path from 'path';
const HERE = path.dirname(fileURLToPath(import.meta.url)), CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const [url, out, ...shots] = process.argv.slice(2);
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=swiftshader', '--no-sandbox'], protocolTimeout: 1800000 });
const p = await b.newPage(); await p.setViewport({ width: 800, height: 450 });
p.on('console', (m) => console.log('[console]', m.text().slice(0, 400)));
p.on('pageerror', (e) => console.log('[err]', e.message));
await p.evaluateOnNewDocument(fs.readFileSync(path.join(HERE, 'shim.js'), 'utf8'));
const t0 = Date.now(), T = () => ((Date.now() - t0) / 1000).toFixed(0) + 's';
await p.goto(url);
for (let i = 0; i < 200; i++) { if (await p.evaluate(() => !!window.__ready || /需要|找不到|error/.test(document.getElementById('load').textContent))) break; await new Promise(r => setTimeout(r, 2000)); }
console.log(T(), 'ready', await p.evaluate(() => document.getElementById('load').textContent));
for (const s of shots) {
  if (s.startsWith('js:')) { await p.evaluate(s.slice(3)); continue; }
  await p.evaluate((i) => __g.go(+i, true), s);
  await p.evaluate(() => __step(2, 50));
  await p.evaluate(() => __grab()); await p.screenshot({ path: `${out}-${s}.png` }); await p.evaluate(() => __ungrab());
  console.log(T(), 'shot', s);
}
await b.close();
