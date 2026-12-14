// Mobile / gamepad harness (SA 15.10, T-12 to T-15). Repo adaptation of the kit's mshot.mjs:
// Windows Chrome path + software-WebGPU flags like shot.mjs, one tool for both modes.
// usage: node mshot.mjs page-url out-prefix [steps...]
//   steps: menu | dive | 1-6 (viewpoint shot) | 0 (shot only) | js:<code> | shot:<name>
//          orient:<alpha>,<beta>,<gamma>   device orientation override (degrees, CDP; mobile mode)
//          pad:connect | pad:disconnect | pad:<json for __pad.set>
//          tap | hold:<ms>                 touch at the screen centre (mobile mode)
//          step:<n>                        advance n frames (100 ms each)
// env: CHROME, MOBILE=0 (desktop pad tests: 800x450, no touch / UA / CDP orientation), PORTRAIT=1, PERM=denied
// Serve the build over http://localhost (secure context) so the permission checks pass (test/harness/serve.mjs).
import puppeteer from 'puppeteer-core'; import fs from 'fs'; import { fileURLToPath } from 'url'; import path from 'path';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' : '/usr/bin/google-chrome');
const MOBILE = process.env.MOBILE !== '0';
const [url, out, ...steps] = process.argv.slice(2);
const land = !process.env.PORTRAIT, W = land ? 844 : 390, H = land ? 390 : 844;
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new',
  args: ['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--no-sandbox'], protocolTimeout: 1800000 });
// sensor events reach the page only after the sensor permissions are granted for its origin
// (insecure origins cannot be pre-granted — exactly what T-15b exercises, so ignore the error there)
try { await b.defaultBrowserContext().overridePermissions(new URL(url).origin, ['accelerometer', 'gyroscope', 'magnetometer', 'clipboard-write']); } catch {}
const p = await b.newPage();
if (MOBILE) {
  await p.setUserAgent(process.env.UA || 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1');
  await p.setViewport({ width: W, height: H, deviceScaleFactor: 1, isMobile: true, hasTouch: true, isLandscape: land });
} else {
  await p.setViewport({ width: 800, height: 450 });
}
var cdp;
if (MOBILE) { cdp = await p.target().createCDPSession(); await cdp.send('DeviceOrientation.setDeviceOrientationOverride', { alpha: 0, beta: 90, gamma: 0 }); }
p.on('console', (m) => { const t = m.text(); if (!/GPU stalls|Preferred format/.test(t)) console.log('[console]', t.slice(0, 4000)); });
p.on('pageerror', (e) => console.log('[err]', e.message));
await p.evaluateOnNewDocument(fs.readFileSync(path.join(HERE, 'shim.js'), 'utf8'));
await p.evaluateOnNewDocument(fs.readFileSync(path.join(HERE, 'input-stubs.js'), 'utf8'));
await p.evaluateOnNewDocument((perm) => { window.__orientPermission = perm; }, process.env.PERM || 'granted');
if (process.env.LS) await p.evaluateOnNewDocument((ls) => { try { for (const k in ls) localStorage.setItem(k, typeof ls[k] === 'string' ? ls[k] : JSON.stringify(ls[k])); } catch {} }, JSON.parse(process.env.LS));
const t0 = Date.now(), T = () => ((Date.now() - t0) / 1000).toFixed(0) + 's';
await p.goto(url);
const ready = () => p.evaluate(() => document.body.className === 'm' || document.body.className.includes('e'));
while (!(await ready())) { await new Promise((r) => setTimeout(r, 3000)); }
console.log(T(), 'ready');
const step = (n = 1) => p.evaluate((n) => window.__step && __step(n, 100), n);
const shot = async (name) => { await p.evaluate(() => window.__grab && __grab()); await p.screenshot({ path: `${out}-${name}.png` }); await p.evaluate(() => window.__ungrab && __ungrab()); console.log(T(), 'shot', name); };
for (const s of steps) {
  if (s === 'menu') { await step(1); await p.screenshot({ path: `${out}-menu.png` }); console.log(T(), 'shot menu'); continue; }
  if (s === 'dive') { await p.evaluate(() => document.getElementById('d').click()); await step(1); continue; }
  if (/^[0-6]$/.test(s)) { if (s !== '0') await p.keyboard.press('Digit' + s); await step(3); await shot(s); continue; }
  if (s.startsWith('orient:')) { const [alpha, beta, gamma] = s.slice(7).split(',').map(Number); await cdp.send('DeviceOrientation.setDeviceOrientationOverride', { alpha, beta, gamma }); await new Promise((r) => setTimeout(r, 500)); await step(2); continue; }
  if (s === 'pad:connect') { await p.evaluate(() => __pad.connect()); continue; }
  if (s === 'pad:disconnect') { await p.evaluate(() => __pad.disconnect()); continue; }
  if (s.startsWith('pad:')) { await p.evaluate((j) => __pad.set(JSON.parse(j)), s.slice(4)); continue; }
  if (s === 'tap') { await p.touchscreen.tap(W / 2, H / 2); await step(1); continue; }
  if (s.startsWith('hold:')) { await p.touchscreen.touchStart(W / 2, H / 2); await step(Math.max(1, Math.round(+s.slice(5) / 100))); await p.touchscreen.touchEnd(); continue; }
  if (s.startsWith('step:')) { await step(+s.slice(5)); continue; }
  if (s.startsWith('shot:')) { await shot(s.slice(5)); continue; }
  if (s.startsWith('js:')) { console.log('[js]', JSON.stringify(await p.evaluate(s.slice(3)))); continue; }
}
await b.close();
