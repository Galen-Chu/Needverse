// usage: node serve.mjs [rootDir] [port] — tiny static server for the mobile tests.
// The build must come from http://localhost (a secure context) for the gyro permission flow (SA 15.10).
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
const root = normalize(process.argv[2] || '.'), port = +(process.argv[3] || 8123);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png' };
createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const file = join(root, normalize(p).replace(/^([.][.][/\\])+/, ''));
    const data = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' });
    res.end(data);
  } catch { res.writeHead(404); res.end(); }
}).listen(port, process.argv[4] || '127.0.0.1', () => console.log(`serving ${root} at http://${process.argv[4] || 'localhost'}:${port}/`));
