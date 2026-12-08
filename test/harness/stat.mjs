// usage: node stat.mjs a.png b.png -> per-channel means, signed diff means, and row/col diff profile
import puppeteer from 'puppeteer-core'; import { pathToFileURL } from 'url'; import path from 'path';
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' : '/usr/bin/google-chrome');
const [aPath, bPath] = process.argv.slice(2);
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--no-sandbox', '--allow-file-access-from-files'] });
const p = await b.newPage();
await p.goto(pathToFileURL(path.resolve(aPath)).href);
const out = await p.evaluate(async (au, bu) => {
  const load = (u) => new Promise((r, j) => { const i = new Image(); i.onload = () => { const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; c.getContext('2d').drawImage(i, 0, 0); r(c.getContext('2d').getImageData(0, 0, i.width, i.height)); }; i.onerror = j; i.src = u; });
  const A = await load(au), B = await load(bu);
  const W = A.width, H = A.height;
  const mean = (d) => { let r = 0, g = 0, bl = 0; for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; bl += d[i + 2]; } const n = d.length / 4; return [r / n, g / n, bl / n]; };
  const rows = [];
  for (let y = 0; y < H; y += 45) { let s = 0, n = 0; for (let yy = y; yy < Math.min(y + 45, H); yy++) for (let x = 0; x < W; x++) { const i = (yy * W + x) * 4; s += (B.data[i] + B.data[i + 1] + B.data[i + 2]) / 3 - (A.data[i] + A.data[i + 1] + A.data[i + 2]) / 3; n++; } rows.push((s / n).toFixed(1)); }
  return { meanA: mean(A.data).map((v) => v.toFixed(1)), meanB: mean(B.data).map((v) => v.toFixed(1)), rowDiffBminusA: rows };
}, pathToFileURL(path.resolve(aPath)).href, pathToFileURL(path.resolve(bPath)).href);
await b.close();
console.log(JSON.stringify(out, null, 1));
