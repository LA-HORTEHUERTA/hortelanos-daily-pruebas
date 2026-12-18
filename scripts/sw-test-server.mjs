// Servidor de pruebas del service worker (lo arranca scripts/test-sw-browser.mjs): sirve el worktree y deja cortar la conexión o cambiar la versión del pack.
//   /__ctl?offline=1|0  &version=X (contentVersion de dailyred)   /__stats  → contadores
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const ROOT = process.argv[2];
const PORT = Number(process.argv[3] || 8791);
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.gz': 'application/gzip', '.txt': 'text/plain', '.mp4': 'video/mp4', '.webp': 'image/webp', '.gif': 'image/gif', '.ico': 'image/x-icon' };
const state = { offline: false, version: null, romGets: 0, manifestHits: [], swHits: 0 };

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/__ctl') {
    if (url.searchParams.has('offline')) state.offline = url.searchParams.get('offline') === '1';
    if (url.searchParams.has('version')) state.version = url.searchParams.get('version') || null;
    res.end(JSON.stringify(state)); return;
  }
  if (url.pathname === '/__stats') { res.end(JSON.stringify(state)); return; }
  if (state.offline) { req.socket.destroy(); return; }
  let path = decodeURIComponent(url.pathname);
  if (path.endsWith('/')) path += 'index.html';
  const file = normalize(join(ROOT, path));
  if (!file.startsWith(normalize(ROOT))) { res.writeHead(403); res.end(); return; }
  try {
    let body = await readFile(file);
    const headers = { 'Content-Type': MIME[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache', 'Content-Length': undefined };
    if (/\/rom\/[^/]+\.gz$/.test(path) && req.method === 'GET') state.romGets += 1;
    if (path.endsWith('/sw.js')) state.swHits += 1;
    if (path === '/games/dailyred/game.manifest.json') {
      state.manifestHits.push({ cc: req.headers['cache-control'] || null, pragma: req.headers.pragma || null });
      headers['Cache-Control'] = 'max-age=3600'; // caché HTTP larga: solo un fetch con no-store verá la versión nueva
      if (state.version) { const j = JSON.parse(body.toString('utf8')); j.contentVersion = state.version; body = Buffer.from(JSON.stringify(j)); }
    }
    headers['Content-Length'] = body.length;
    res.writeHead(200, headers);
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch {
    res.writeHead(404); res.end('no');
  }
}).listen(PORT, () => console.log(`m8server ${PORT}`));
