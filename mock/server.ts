// Development and test server: the built UI (dist/) plus a stand-in for the
// Worker's API over placeholder events (mock/api.ts). Not used in production.
//   npx tsx mock/server.ts [--port 8788] [--dist dist]
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { mockApi } from './api';

const args = process.argv.slice(2);
if (args.includes('--help')) {
  console.log('Usage: tsx mock/server.ts [--port 8788] [--dist dist]\nServes the built UI and a placeholder API (no real events).');
  process.exit(0);
}
const arg = (k: string, d: string) => (args.includes(k) ? args[args.indexOf(k) + 1]! : d);
const port = Number(arg('--port', process.env['PORT'] ?? '8788'));
const dist = resolve(arg('--dist', 'dist'));
const api = mockApi();

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8',
};

createServer((req, res) => {
  void (async () => {
    const url = new URL(req.url ?? '/', `http://localhost:${port}`);
    if (url.pathname.startsWith('/api/reactions/v1/')) {
      let body = '';
      for await (const c of req) body += c;
      console.log('reaction', url.pathname, body);
      res.writeHead(202, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ id: 'x' }));
      return;
    }
    if (url.pathname.startsWith('/api/')) {
      const testNow = Number(req.headers['x-test-now']);
      const now = Number.isFinite(testNow) && testNow > 0 ? testNow : Date.now();
      // Drain the body (join sends {turnstile}).
      for await (const _ of req) void _;
      const r = api.handle(req.method ?? 'GET', url, now, String(req.headers['authorization'] ?? ''));
      res.writeHead(r.status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
      res.end(JSON.stringify(r.body));
      return;
    }
    if (url.pathname === '/meta/run.json') {
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(api.run.meta));
      return;
    }
    let path = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '');
    if (path.endsWith('/')) path += 'index.html';
    if (path === '/terms' || path === '/over-capacity') path += '.html';
    const file = join(dist, path);
    try {
      if (!file.startsWith(dist) || !(await stat(file)).isFile()) throw new Error('not found');
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
      res.end(body);
    } catch {
      const stub = path === '/over-capacity.html' || path === '/terms.html';
      res.writeHead(stub ? 200 : 404, { 'content-type': 'text/html; charset=utf-8' });
      res.end(stub ? `<!DOCTYPE html><title>${path}</title><p id="stub">${path} (served by the Worker in production)</p>` : 'Not found');
    }
  })();
}).listen(port, () => console.log(`mock: http://localhost:${port} (UI from ${dist}, placeholder events)`));
