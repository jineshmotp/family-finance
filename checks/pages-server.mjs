// Serves dist-pages under /family-finance/ the way GitHub Pages does: plain files, nothing else. This Mac only.
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { pathToFileURL } from 'node:url';

const BASE = '/family-finance/';
const dir = join(import.meta.dirname, '..', 'dist-pages');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };

export async function servePages(port = 0) {
  const seen = [];
  const server = createServer(async (req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
    seen.push(path);
    if (path === BASE.slice(0, -1)) return res.writeHead(301, { Location: BASE }).end();
    const file = path.startsWith(BASE) ? path.slice(BASE.length) || 'index.html' : null;
    const body = file && (await readFile(join(dir, file)).catch(() => null));
    res.writeHead(body ? 200 : 404, { 'Content-Type': body ? (TYPES[extname(file)] ?? 'application/octet-stream') : 'text/plain' }).end(body || 'Not found');
  });
  await new Promise((done, fail) => server.once('error', fail).listen(port, '127.0.0.1', done));
  return {
    url: `http://127.0.0.1:${server.address().port}${BASE}`,
    seen,
    stop: () => (server.closeAllConnections(), server.close())
  };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) console.log(`Sample version: ${(await servePages(5236)).url}`);
