// usage: node diffmap.mjs a.png b.png  -> coarse ASCII map of per-block max channel diff (blocks of 40px)
import puppeteer from 'puppeteer-core'; import { pathToFileURL } from 'url'; import path from 'path';
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' : '/usr/bin/google-chrome');
const [aPath, bPath] = process.argv.slice(2);
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--no-sandbox', '--allow-file-access-from-files'] });
const p = await b.newPage();
await p.goto(pathToFileURL(path.resolve(aPath)).href);
const grid = await p.evaluate(async (au, bu) => {
  const load = (u) => new Promise((r, j) => { const i = new Image(); i.onload = () => { const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; c.getContext('2d').drawImage(i, 0, 0); r(c.getContext('2d').getImageData(0, 0, i.width, i.height)); }; i.onerror = j; i.src = u; });
  const A = await load(au), B = await load(bu);
  const W = A.width, H = A.height, Bk = 40, gw = Math.ceil(W / Bk), gh = Math.ceil(H / Bk);
  const g = new Array(gw * gh).fill(0);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4;
    const m = Math.max(Math.abs(A.data[i] - B.data[i]), Math.abs(A.data[i + 1] - B.data[i + 1]), Math.abs(A.data[i + 2] - B.data[i + 2]));
    const gi = ((y / Bk) | 0) * gw + ((x / Bk) | 0);
    if (m > g[gi]) g[gi] = m;
  }
  return { gw, gh, g };
}, pathToFileURL(path.resolve(aPath)).href, pathToFileURL(path.resolve(bPath)).href);
await b.close();
console.log('grid', JSON.stringify({ gw: grid?.gw, gh: grid?.gh, n: grid?.g?.length }));
const RAMP = ' .:-=+*#%@';
for (let y = 0; y < grid.gh; y++) {
  let row = '';
  for (let x = 0; x < grid.gw; x++) { const v = grid.g[y * grid.gw + x]; row += RAMP[Math.min(9, (v / 26) | 0)]; }
  console.log(row);
}
