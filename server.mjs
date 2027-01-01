import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createReadStream } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(ROOT, 'dist');
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

// Load optional .env / .dev.vars files without overriding existing process.env values.
for (const envFile of ['.env', '.dev.vars']) {
  const full = path.join(ROOT, envFile);
  if (!existsSync(full)) continue;
  for (const raw of readFileSync(full, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq < 1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = val;
  }
}

// Polyfill Cloudflare Workers Cache API for src/worker/index.js (/api/search).
if (!globalThis.caches) {
  const memCache = new Map();
  globalThis.caches = {
    default: {
      async match(req) {
        const key = typeof req === 'string' ? req : req.url;
        const entry = memCache.get(key);
        if (!entry) return undefined;
        return new Response(entry.body.slice(), { status: entry.status, headers: entry.headers });
      },
      async put(req, res) {
        const key = typeof req === 'string' ? req : req.url;
        const body = new Uint8Array(await res.clone().arrayBuffer());
        memCache.set(key, {
          status: res.status,
          headers: Object.fromEntries(res.headers.entries()),
          body,
        });
      },
      async delete(req) {
        const key = typeof req === 'string' ? req : req.url;
        return memCache.delete(key);
      },
    },
  };
}

// In-memory replacement for Cloudflare Workers KV (env.AUDIO).
function createMemoryKV() {
  const store = new Map();
  return {
    async list({ prefix = '' } = {}) {
      const keys = [];
      for (const [name, entry] of store.entries()) {
        if (name.startsWith(prefix)) keys.push({ name, metadata: entry.metadata });
      }
      return { keys, list_complete: true, cursor: undefined };
    },
    async getWithMetadata(key) {
      const entry = store.get(key);
      if (!entry) return { value: null, metadata: null };
      return { value: new Blob([entry.data]).stream(), metadata: entry.metadata };
    },
    async put(key, value, { metadata = {} } = {}) {
      let data;
      if (value instanceof Uint8Array) data = value;
      else if (value instanceof ArrayBuffer) data = new Uint8Array(value);
      else if (typeof value === 'string') data = new TextEncoder().encode(value);
      else if (value && typeof value.getReader === 'function') {
        const reader = value.getReader();
        const chunks = [];
        let len = 0;
        for (;;) {
          const { done, value: chunk } = await reader.read();
          if (done) break;
          chunks.push(chunk);
          len += chunk.byteLength;
        }
        data = new Uint8Array(len);
        let offset = 0;
        for (const c of chunks) {
          data.set(c, offset);
          offset += c.byteLength;
        }
      } else {
        data = new Uint8Array(0);
      }
      store.set(key, { data, metadata });
    },
    async delete(key) {
      store.delete(key);
    },
  };
}

function resolveFirebaseConfig() {
  if (process.env.FIREBASE_CONFIG) return process.env.FIREBASE_CONFIG;
  if (process.env.FIREBASE_API_KEY && process.env.FIREBASE_PROJECT_ID) {
    return JSON.stringify({
      apiKey: process.env.FIREBASE_API_KEY,
      authDomain: process.env.FIREBASE_AUTH_DOMAIN || `${process.env.FIREBASE_PROJECT_ID}.firebaseapp.com`,
      projectId: process.env.FIREBASE_PROJECT_ID,
      appId: process.env.FIREBASE_APP_ID || '',
    });
  }
  return '';
}

if (!existsSync(path.join(DIST, 'index.html'))) {
  console.log('dist/ not found — running build.mjs...');
  execFileSync(process.execPath, [path.join(ROOT, 'build.mjs')], { cwd: ROOT, stdio: 'inherit' });
}

const { default: worker } = await import('./src/worker/index.js');

const env = {
  AUDIO: createMemoryKV(),
  FIREBASE_CONFIG: resolveFirebaseConfig(),
  ALLOWED_EMAILS: process.env.ALLOWED_EMAILS || '',
  DEV_NO_AUTH: process.env.DEV_NO_AUTH || '',
};

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.wasm': 'application/wasm',
  '.bin': 'application/octet-stream',
  '.onnx': 'application/octet-stream',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.ogg': 'audio/ogg',
  '.flac': 'audio/flac',
  '.aac': 'audio/aac',
};

function applyCustomHeaders(pathname, res) {
  if (pathname.startsWith('/split/')) {
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
  } else if (pathname === '/splitter.js' || pathname === '/detector.js') {
    res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
  } else if (pathname.startsWith('/ort/')) {
    res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
    res.setHeader('Cache-Control', 'public, max-age=31536000');
  } else if (pathname.startsWith('/listen/') || pathname.startsWith('/model/')) {
    res.setHeader('Cache-Control', 'public, max-age=31536000');
  }
}

async function handleApi(req, res, url) {
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) {
    if (v === undefined) continue;
    if (Array.isArray(v)) for (const item of v) headers.append(k, item);
    else headers.set(k, v);
  }
  const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
  const webReq = new Request(url.toString(), {
    method: req.method,
    headers,
    ...(hasBody ? { body: Readable.toWeb(req), duplex: 'half' } : {}),
  });
  const ctx = { waitUntil: p => Promise.resolve(p).catch(() => {}) };
  const webRes = await worker.fetch(webReq, env, ctx);
  res.statusCode = webRes.status;
  webRes.headers.forEach((value, key) => res.setHeader(key, value));
  if (webRes.body) Readable.fromWeb(webRes.body).pipe(res);
  else res.end();
}

function serveFile(filePath, pathname, req, res) {
  const stat = statSync(filePath);
  const ext = path.extname(filePath).toLowerCase();
  res.statusCode = 200;
  res.setHeader('Content-Type', MIME[ext] || 'application/octet-stream');
  res.setHeader('Content-Length', stat.size);
  applyCustomHeaders(pathname, res);
  if (req.method === 'HEAD') return res.end();
  createReadStream(filePath).pipe(res);
}

// In-memory local relay for OBS Studio Browser Source (CEF) & LAN Phone Remotes (/remote).
// Lets /booth talk instantaneously to OBS & phones even with zero internet or Firebase.
const boothRooms = new Map();
function getRoom(id) {
  const safe = String(id || '').slice(0, 80);
  if (!boothRooms.has(safe)) boothRooms.set(safe, { state: null, remotePin: '', sections: [], clients: new Set() });
  return boothRooms.get(safe);
}
function broadcastRoom(room, payload) {
  const msg = `data: ${JSON.stringify(payload)}\n\n`;
  for (const client of room.clients) {
    try { client.write(msg); } catch { room.clients.delete(client); }
  }
}
function readJsonBody(req, maxBytes = 262144) {
  return new Promise((ok, no) => {
    let size = 0;
    const chunks = [];
    req.on('data', c => {
      size += c.length;
      if (size > maxBytes) { req.destroy(); no(new Error('Payload too large')); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      try { ok(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch (e) { no(e); }
    });
    req.on('error', no);
  });
}

async function handleBoothRelay(req, res, pathname) {
  const m = pathname.match(/^\/api\/(booth-state|booth-stream|booth-cmd)\/([^/]+)$/);
  if (!m) return false;
  const [, kind, rawId] = m;
  const id = rawId.replace(/[^A-Za-z0-9_-]/g, '');
  if (!id) { res.statusCode = 400; res.end('Invalid id'); return true; }
  const room = getRoom(id);

  if (kind === 'booth-stream' && req.method === 'GET') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.write(': ok\n\n');
    if (room.state) {
      res.write(`data: ${JSON.stringify({ type: 'state', state: room.state, sections: room.sections })}\n\n`);
    }
    room.clients.add(res);
    const ka = setInterval(() => { try { res.write(': ping\n\n'); } catch {} }, 20000);
    req.on('close', () => { clearInterval(ka); room.clients.delete(res); });
    return true;
  }

  if (kind === 'booth-state' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      if (body.state && typeof body.state === 'object') room.state = body.state;
      if (typeof body.remotePin === 'string' && body.remotePin) room.remotePin = body.remotePin.slice(0, 12);
      if (Array.isArray(body.sections)) room.sections = body.sections.slice(0, 24);
      broadcastRoom(room, { type: 'state', state: room.state, sections: room.sections });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end('{"ok":true}');
    } catch {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end('{"error":"Invalid state payload"}');
    }
    return true;
  }

  if (kind === 'booth-cmd' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req, 16384);
      const isWhisper = body.cmd === 'whisper';
      if (!isWhisper && room.remotePin && String(body.pin || '') !== room.remotePin) {
        res.writeHead(403, { 'Content-Type': 'application/json' });
        res.end('{"error":"Invalid remote PIN"}');
        return true;
      }
      broadcastRoom(room, { type: isWhisper ? 'whisper' : 'cmd', ...body, stamp: Date.now() });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end('{"ok":true}');
    } catch {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end('{"error":"Invalid command payload"}');
    }
    return true;
  }

  res.statusCode = 405;
  res.end('Method Not Allowed');
  return true;
}

const server = http.createServer(async (req, res) => {
  try {
    const hostHeader = req.headers.host || `localhost:${PORT}`;
    const proto = req.headers['x-forwarded-proto'] || 'http';
    const url = new URL(req.url || '/', `${proto}://${hostHeader}`);
    let pathname;
    try { pathname = decodeURIComponent(url.pathname); } catch {
      res.statusCode = 400;
      res.end('Bad Request');
      return;
    }

    if (pathname.startsWith('/api/booth-')) {
      const handled = await handleBoothRelay(req, res, pathname);
      if (handled) return;
    }

    if (pathname.startsWith('/api/')) {
      await handleApi(req, res, url);
      return;
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.statusCode = 405;
      res.end('Method Not Allowed');
      return;
    }

    const safeRel = path.normalize(pathname).replace(/^(\.\.(\/|\\|$))+/, '');
    const candidate = path.resolve(DIST, '.' + path.sep + safeRel);
    if (candidate.startsWith(DIST + path.sep) && existsSync(candidate) && statSync(candidate).isFile()) {
      serveFile(candidate, pathname, req, res);
      return;
    }

    // Do not serve SPA HTML for missing model/ort/listen binary assets.
    if (/^\/(model|ort|listen)\//.test(pathname)) {
      res.statusCode = 404;
      res.end('Not found');
      return;
    }

    const indexHtml = path.join(DIST, 'index.html');
    serveFile(indexHtml, pathname, req, res);
  } catch (err) {
    console.error(err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'Internal server error' }));
    } else {
      res.end();
    }
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Living Bread Worship listening on http://${HOST}:${PORT}`);
});
