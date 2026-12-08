// usage: node compare.mjs a.png b.png [maxDiff]  -> exit 1 if any channel differs by more than maxDiff (default 0)
// Compares with headless Chrome as the PNG decoder (no extra dependency): draws both on canvases, reads pixels.
import puppeteer from 'puppeteer-core'; import { pathToFileURL } from 'url'; import path from 'path';
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' : '/usr/bin/google-chrome');
const [aPath, bPath, maxDiffArg] = process.argv.slice(2);
const maxDiff = Number(maxDiffArg ?? 0);
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--no-sandbox', '--allow-file-access-from-files'] });
const p = await b.newPage();
await p.goto(pathToFileURL(path.resolve(aPath)).href); // a file: origin, so file: images below are same-origin subresources
const res = await p.evaluate(async (au, bu) => {
  const load = (u) => new Promise((r, j) => { const i = new Image(); i.onload = () => { const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; c.getContext('2d').drawImage(i, 0, 0); r(c.getContext('2d').getImageData(0, 0, i.width, i.height)); }; i.onerror = j; i.src = u; });
  const A = await load(au), B = await load(bu);
  if (A.width !== B.width || A.height !== B.height) return { err: `size ${A.width}x${A.height} vs ${B.width}x${B.height}` };
  let diff = 0, maxChannel = 0, sumChannel = 0;
  const da = A.data, db = B.data;
  for (let i = 0; i < da.length; i += 4) {
    const d0 = Math.abs(da[i] - db[i]), d1 = Math.abs(da[i + 1] - db[i + 1]), d2 = Math.abs(da[i + 2] - db[i + 2]);
    const m = Math.max(d0, d1, d2);
    if (m > 0) diff++;
    if (m > maxChannel) maxChannel = m;
    sumChannel += d0 + d1 + d2;
  }
  return { total: da.length / 4, diff, maxChannel, avg: sumChannel / da.length };
}, pathToFileURL(path.resolve(aPath)).href, pathToFileURL(path.resolve(bPath)).href);
await b.close();
if (res.err) { console.log('FAIL', res.err); process.exit(1); }
console.log(JSON.stringify(res));
process.exit(res.maxChannel > maxDiff ? 1 : 0);
