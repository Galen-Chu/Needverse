// T-08 persistence half: pre-seed 2 plants into storage, load the page, verify the menu reads them back
import puppeteer from 'puppeteer-core'; import fs from 'fs'; import { fileURLToPath } from 'url'; import path from 'path';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const CHROME = process.env.CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const URL = process.argv[2] || 'file:///D:/Needverse/dist/utage.html?day=0&freeze#test';
const PLANTS = JSON.stringify([[10.5, -40.2, 7.3, 0, 1.52, 0.48, 0.71, 1733616000000], [12.1, -41.0, 9.4, 3, 2.13, 0.25, 1.06, 1733616000000]]);
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new',
  args: ['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--no-sandbox'], protocolTimeout: 1800000 });
const p = await b.newPage(); await p.setViewport({ width: 800, height: 450 });
p.on('pageerror', (e) => console.log('[err]', e.message));
await p.evaluateOnNewDocument(fs.readFileSync(path.join(HERE, 'shim.js'), 'utf8'));
await p.evaluateOnNewDocument(([k, v]) => { localStorage[k] = v; }, ['nv:1246926515:plants', PLANTS]);
await p.goto(URL, { waitUntil: 'domcontentloaded', timeout: 600000 });
for (;;) {
  const st = await p.evaluate(() => document.body.className);
  if (st === 'm' || st.includes('e')) break;
  await new Promise((r) => setTimeout(r, 5000));
}
const r = await p.evaluate(() => ({ n: __gift.plants(), y: document.getElementById('y').textContent, key: Object.keys(localStorage).find((k) => k.endsWith(':plants')) }));
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS' : 'FAIL'), name, info); if (!cond) fails++; };
ok('T-08 plants restored', r.n === 2, `count=${r.n}`);
ok('T-08 menu shows plant count', r.y.includes('你種了 2 株'), r.y.split('\n')[0]);
ok('T-08 storage key', !!r.key, r.key || '');
console.log(fails ? `\n${fails} FAILURES` : '\nALL PASS');
await b.close();
process.exit(fails ? 1 : 0);
