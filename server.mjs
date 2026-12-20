import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)));
const DEFAULT_PUBLIC = path.join(ROOT, 'public');
const DEFAULT_SRC = path.join(ROOT, 'src');

const MIME = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.mjs', 'text/javascript; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.webp', 'image/webp'],
  ['.gif', 'image/gif'],
  ['.svg', 'image/svg+xml'],
  ['.ttf', 'font/ttf'],
  ['.otf', 'font/otf'],
  ['.woff', 'font/woff'],
  ['.woff2', 'font/woff2'],
  ['.txt', 'text/plain; charset=utf-8'],
  ['.ico', 'image/x-icon'],
]);

function sendJson(response, status, body) {
  const payload = JSON.stringify(body);
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
    'Cache-Control': 'no-store',
  });
  response.end(payload);
}

function sendText(response, status, body) {
  response.writeHead(status, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  response.end(body);
}

function isInside(base, candidate) {
  const resolvedBase = path.resolve(base);
  const resolvedCandidate = path.resolve(candidate);
  return resolvedCandidate === resolvedBase || resolvedCandidate.startsWith(`${resolvedBase}${path.sep}`);
}

function resolveRequestPath(pathname, publicDir, srcDir) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (decoded.includes('\0') || decoded.split('/').includes('..')) return null;
  if (decoded === '/') return { base: publicDir, relative: 'index.html' };
  if (decoded === '/src' || decoded.startsWith('/src/')) {
    return { base: srcDir, relative: decoded.slice('/src'.length).replace(/^\/+/, '') };
  }
  return { base: publicDir, relative: decoded.replace(/^\/+/, '') };
}

export function createServer({ publicDir = DEFAULT_PUBLIC, srcDir = DEFAULT_SRC } = {}) {
  return http.createServer(async (request, response) => {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.setHeader('Allow', 'GET, HEAD');
      sendText(response, 405, 'Method not allowed');
      return;
    }

    let url;
    try {
      url = new URL(request.url ?? '/', 'http://127.0.0.1');
    } catch {
      sendText(response, 400, 'Bad request');
      return;
    }

    if (url.pathname === '/api/health') {
      sendJson(response, 200, { ok: true, app: 'emoji-atlas', grid: 8, cells: 64 });
      return;
    }

    const resolved = resolveRequestPath(url.pathname, publicDir, srcDir);
    if (!resolved || !resolved.relative) {
      sendText(response, 404, 'Not found');
      return;
    }
    const filePath = path.resolve(resolved.base, resolved.relative);
    if (!isInside(resolved.base, filePath)) {
      sendText(response, 404, 'Not found');
      return;
    }

    try {
      const stat = await fs.promises.stat(filePath);
      if (!stat.isFile()) {
        sendText(response, 404, 'Not found');
        return;
      }
      const type = MIME.get(path.extname(filePath).toLowerCase()) ?? 'application/octet-stream';
      response.writeHead(200, {
        'Content-Type': type,
        'Content-Length': stat.size,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
      });
      if (request.method === 'HEAD') {
        response.end();
        return;
      }
      fs.createReadStream(filePath).pipe(response);
    } catch {
      sendText(response, 404, 'Not found');
    }
  });
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();

if (isMain) {
  const host = process.env.HOST || '127.0.0.1';
  const port = Number.parseInt(process.env.PORT || '4173', 10);
  const server = createServer();
  server.on('error', (error) => {
    if (error.code === 'EADDRINUSE') {
      console.error(`Port ${port} is already in use. Set PORT to another value.`);
    } else {
      console.error(error);
    }
    process.exitCode = 1;
  });
  server.listen(port, host, () => {
    console.log(`Emoji Atlas is running at http://${host}:${port}`);
    console.log('Press Ctrl+C to stop.');
  });
}
