import { createReadStream, statSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:http';

const root = join(fileURLToPath(new URL('.', import.meta.url)), 'game');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };

createServer((req, res) => {
  const url = new URL(req.url || '/', 'http://localhost');
  const clean = url.pathname === '/' ? '/index.html' : url.pathname;
  const file = join(root, clean.replace(/^\/+/, ''));
  try {
    const stat = statSync(file);
    if (!stat.isFile() || !file.startsWith(root)) throw new Error('invalid path');
    res.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
    createReadStream(file).pipe(res);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  }
}).listen(8080, '127.0.0.1', () => {
  console.log('Emberfall Deck at http://localhost:8080');
});
