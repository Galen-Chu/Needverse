// behavior checks that need no pixel comparison (T-05 collect, T-07 treasure, T-08 plant, F-17 page meta)
// usage: node behavior.mjs [file-url]   (default: dev build, day 0)
import puppeteer from 'puppeteer-core'; import fs from 'fs'; import { fileURLToPath } from 'url'; import path from 'path';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const CHROME = process.env.CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const URL = process.argv[2] || 'file:///D:/Needverse/dist/utage.html?day=0&freeze#test';
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new',
  args: ['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--no-sandbox'], protocolTimeout: 1800000 });
let p = await b.newPage(); await p.setViewport({ width: 800, height: 450 });
p.on('pageerror', (e) => console.log('[err]', e.message));
await p.evaluateOnNewDocument(fs.readFileSync(path.join(HERE, 'shim.js'), 'utf8'));
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS' : 'FAIL'), name, info); if (!cond) fails++; };
const waitForStart = async () => {
  for (;;) {
    const st = await p.evaluate(() => [document.body.className, document.readyState]);
    if (st[0] === 'm' || st[0].includes('e')) return st[0];
    await new Promise((r) => setTimeout(r, 5000));
  }
};

await p.goto(URL);
let st = await waitForStart();
ok('page starts to menu', st === 'm', st);

// ---- F-17: page metadata + menu world label (expectations read from the page's own RUNTIME)
const RT = await p.evaluate(() => window.RUNTIME);
const f17 = await p.evaluate(() => {
  const h = document.documentElement, b = document.body;
  return { theme: h.getAttribute('data-theme') || b.getAttribute('data-theme'), preset: h.getAttribute('data-preset') || b.getAttribute('data-preset'),
    wl: document.getElementById('wl').textContent, title: document.title, day: document.getElementById('y').textContent.split('\n')[0] };
});
ok('F-17 data-theme/preset', f17.theme === RT.theme && f17.preset === RT.preset, JSON.stringify({ theme: f17.theme, preset: f17.preset, want: RT.theme + '/' + RT.preset }));
ok('F-17 world label', f17.wl === RT.label, f17.wl);
ok('F-17 day line', /第 1 天/.test(f17.day), f17.day);

// ---- dive in
await p.evaluate(() => { document.getElementById('d').click(); __step(2); });
const game = () => p.evaluate(() => ({ found: __gift.found(), toast: document.getElementById('t').textContent, toastOn: document.getElementById('t').className, card: document.getElementById('cd').className }));

// ---- T-07a: locked chest before any collecting
const NL = (await p.evaluate(() => __gift.letters())).length;
const tr = await p.evaluate(() => __gift.treasure());
await p.evaluate((x, y, z) => __cam(x, y, z), tr.position[0], tr.position[1], tr.position[2]);
await p.evaluate(() => __step(3));
let g = await game();
ok(`T-07 locked toast (還差 ${NL} 個)`, g.toast.includes(`還差 ${NL} 個`) && g.toast.includes(RT.names.treasure), g.toast);
ok('T-07 card stays closed', !g.card.includes('on'), g.card);

// ---- T-05: near hint for letter 0 (inside hint radius, outside collect radius)
const sc = await p.evaluate(() => __gift.scale());
const L = await p.evaluate(() => __gift.letters());
const off = (sc.collectRadius + Math.min(sc.hintRadius, sc.collectRadius + 8)) / 2;
await p.evaluate((x, y, dy, z) => __cam(x, y + dy, z), L[0][0], L[0][1], off, L[0][2]); // straight above by `off` metres
await p.evaluate(() => __step(3));
g = await game();
ok('T-05 near hint fires', g.toast.includes('附近有一個') && g.toast.includes('你的'), g.toast);
ok('T-05 nothing collected yet', g.found === '', g.found);

// ---- T-05: collect all letters in scrambled order, toast counts down
// the visit order must be a permutation for ANY letter count (gate 4: configs other than 5 letters);
// the old literal [2,0,3,NL-1,1] revisited an index and dropped one when NL=4.
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
let step = 1; for (let s = 2; s < NL; s++) if (gcd(s, NL) === 1) { step = s; break; }
if (NL > 1 && step === 1) step = NL - 1;               // NL-1 is coprime with NL
const order = [...Array(NL).keys()].map((i) => (2 + i * step) % NL);
for (let i = 0; i < order.length; i++) {
  const k = order[i];
  await p.evaluate((x, y, z) => __cam(x, y, z), L[k][0], L[k][1], L[k][2]);
  await p.evaluate(() => __step(3));
  g = await game();
  ok(`T-05 collect ${k} (${L[k][3]})`, g.found.length === i + 1 && g.found.indexOf(String(k)) >= 0, `found=${g.found}`);
  if (i < order.length - 1) ok(`T-05 countdown after ${i + 1}`, g.toast.includes(`還差 ${NL - 1 - i} 個`), g.toast);
}
g = await game();
ok('T-05 all collected', g.found.length === NL, g.found);
ok('T-05 found-all toast', g.toast.includes('全部找齊') && g.toast.includes(RT.names.treasure), g.toast);

// ---- T-07b: chest opens now
await p.evaluate((x, y, z) => __cam(x, y, z), tr.position[0], tr.position[1], tr.position[2]);
await p.evaluate(() => __step(3));
g = await game();
ok('T-07 card opens', g.card.includes('on'), g.card);
const cardTxt = await p.evaluate(() => [document.getElementById('cm').textContent, document.getElementById('cf').textContent]);
ok('T-07 card text filled', cardTxt[0].length > 0 && cardTxt[1].length > 0, JSON.stringify(cardTxt));
const foundSaved = await p.evaluate(() => localStorage[Object.keys(localStorage).find((k) => k.endsWith(':found'))] || '');
ok('T-05 found persisted', foundSaved.length === NL, foundSaved);

// ---- T-08: plant twice at viewpoint 1, storage grows, persists over reload
const pose = (await p.evaluate(() => __gift.poses()))[0];
await p.evaluate((x, y, z) => __cam(x, y, z), pose[0], pose[1], pose[2]);
await p.evaluate(() => __step(2));
for (let i = 1; i <= 2; i++) {
  await p.evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyG', bubbles: true })));
  await p.evaluate(() => __step(2));
  g = await game();
  const n = await p.evaluate(() => JSON.parse(localStorage[Object.keys(localStorage).find((k) => k.endsWith(':plants'))] || '[]').length);
  ok(`T-08 plant #${i} stored`, n === i, `storage=${n} toast=${g.toast}`);
  ok(`T-08 plant #${i} toast`, g.toast.includes(`第 ${i} 株`), g.toast);
}
const pkey = await p.evaluate(() => Object.keys(localStorage).find((k) => k.endsWith(':plants')));
// SwiftShader hangs the renderer when reloading after the heavy stepped-frame session above
// (deterministic on transform presets, fine in isolation) — prove persistence through a fresh
// page instead: same origin, same localStorage (same trick as shot.mjs's SHOT_STORAGE).
await p.close();
p = await b.newPage(); await p.setViewport({ width: 800, height: 450 });
p.on('pageerror', (e) => console.log('[err]', e.message));
await p.evaluateOnNewDocument(fs.readFileSync(path.join(HERE, 'shim.js'), 'utf8'));
await p.goto(URL);
st = await waitForStart();
ok('reload returns to menu', st === 'm', st);
const after = await p.evaluate((k) => ({ n: JSON.parse(localStorage[k] || '[]').length, y: document.getElementById('y').textContent }), pkey);
ok('T-08 plants persist', after.n === 2, `storage=${after.n}`);
ok('T-08 menu shows plant count', after.y.includes('你種了 2 株'), after.y.split('\n')[0]);

console.log(fails ? `\n${fails} FAILURES` : '\nALL PASS');
await b.close();
process.exit(fails ? 1 : 0);
