// probe WebGPU adapter availability under different Chrome flag combos (v2: real page + retries)
import puppeteer from 'puppeteer-core';
import fs from 'fs'; import path from 'path'; import { fileURLToPath, pathToFileURL } from 'url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const CHROME = process.env.CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const COMBOS = [
  ['kit', ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=swiftshader', '--no-sandbox']],
  ['swiftshader-adapter', ['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--no-sandbox']],
  ['kit+sw-adapter', ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=swiftshader', '--use-webgpu-adapter=swiftshader', '--no-sandbox']],
  ['plain', ['--no-sandbox']],
];
for (const [name, args] of COMBOS) {
  let b;
  try {
    b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args, protocolTimeout: 60000 });
    const p = await b.newPage();
    p.on('console', (m) => console.log(`   [${name}]`, m.text().slice(0, 120)));
    const html = '<!doctype html><script>setTimeout(()=>{},0)</script>';
    fs.writeFileSync(path.join(HERE, 'probe.html'), html);
    await p.goto(pathToFileURL(path.join(HERE, 'probe.html')).href);
    await new Promise((r) => setTimeout(r, 500));
    const r = await p.evaluate(async () => {
      const has = typeof navigator.gpu;
      if (!navigator.gpu) return `navigator.gpu type=${has}`;
      const a = await navigator.gpu.requestAdapter();
      if (!a) return 'null adapter';
      const d = await a.requestDevice();
      return `adapter ok device=${!!d} info=${JSON.stringify(a.info || {})}`.slice(0, 140);
    });
    console.log(name.padEnd(20), r);
  } catch (e) { console.log(name.padEnd(20), 'ERR', e.message.slice(0, 100)); }
  finally { if (b) await b.close(); }
}
