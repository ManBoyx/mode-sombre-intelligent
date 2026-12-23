// Deux petits serveurs locaux : la page (8766) et un « autre site » (8767) qui refuse d'être lu par la page.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, join, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
const site = join(dirname(fileURLToPath(import.meta.url)), 'site');
const TYPES = { html: 'text/html; charset=utf-8', css: 'text/css', png: 'image/png', svg: 'image/svg+xml' };
export const servir = () => [8766, 8767].map((port) => createServer(async (q, r) => {
  const f = basename(q.url.split('?')[0]);
  // Lisible comme feuille de style par le navigateur, mais refusée à l'extension : le moteur principal est aveugle.
  if (f === 'refuse.css') {
    if (q.headers['sec-fetch-dest'] !== 'style') { r.writeHead(403); return r.end(); }
    r.writeHead(200, { 'content-type': 'text/css', 'cache-control': 'no-store' }); return r.end('html,body{background:#fff!important;color:#111!important}.z{background:#f4f4f4!important;padding:40px;height:400px}#zp{color:#222!important}');
  }
  try { const d = await readFile(join(site, f)); r.writeHead(200, { 'content-type': TYPES[f.split('.').pop()] || 'text/plain', 'cache-control': 'no-store' }); r.end(d); } catch { r.writeHead(404); r.end(); }
}).listen(port, '127.0.0.1'));
if (process.argv[1] === fileURLToPath(import.meta.url)) servir();
