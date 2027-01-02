import { execFileSync, spawn } from 'node:child_process';
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { unlink } from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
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

if (['index.html', 'app.js', 'style.css'].some(f => !existsSync(path.join(DIST, f)))) {
  console.log('dist/ incomplete — running build.mjs...');
  execFileSync(process.execPath, [path.join(ROOT, 'build.mjs')], {
    cwd: ROOT,
    stdio: 'inherit',
    env: { ...process.env, SKIP_DOWNLOADS: process.env.SKIP_DOWNLOADS ?? '1' },
  });
}

const { default: worker } = await import('./src/worker/index.js');

const env = {
  AUDIO: createMemoryKV(),
  FIREBASE_CONFIG: resolveFirebaseConfig(),
  ALLOWED_EMAILS: process.env.ALLOWED_EMAILS || '',
  DEV_NO_AUTH: process.env.DEV_NO_AUTH || '',
  GPU_SPLITTER_URL: process.env.GPU_SPLITTER_URL || '',
  YT_AUDIO_PROXY: process.env.YT_AUDIO_PROXY || '',
};

function findBinary(name) {
  for (const p of [
    path.join('/opt/homebrew/bin', name),
    path.join('/usr/local/bin', name),
    path.join('/usr/bin', name),
    path.join('/bin', name),
  ]) {
    if (existsSync(p)) return p;
  }
  try {
    return execFileSync('which', [name], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
}
const FFMPEG_BIN = findBinary('ffmpeg');
const YTDLP_BIN = findBinary('yt-dlp');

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
  } else if (pathname === '/splitter.js' || pathname === '/detector.js' || pathname.startsWith('/js/')) {
    res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    if (pathname.startsWith('/js/')) res.setHeader('Cache-Control', 'public, max-age=31536000');
  } else if (pathname.startsWith('/ort/')) {
    res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('Cache-Control', 'public, max-age=31536000');
  } else if (pathname.startsWith('/listen/') || pathname.startsWith('/model/')) {
    res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('Cache-Control', 'public, max-age=31536000');
  } else {
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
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
      if (room.remotePin && String(body.pin || body.remotePin || '') !== room.remotePin) {
        res.writeHead(403, { 'Content-Type': 'application/json' });
        res.end('{"error":"Invalid remote PIN"}');
        return true;
      }
      if (body.state && typeof body.state === 'object') room.state = body.state;
      if (typeof body.remotePin === 'string' && body.remotePin && !room.remotePin) room.remotePin = body.remotePin.slice(0, 12);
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

async function resolveInnertubeAudioUrl(videoId) {
  const clients = [
    {
      name: 'IOS',
      ua: 'com.google.ios.youtube/19.45.4 (iPhone16,2; U; CPU iOS 18_1_0 like Mac OS X; en_US)',
      ctx: { clientName: 'IOS', clientVersion: '19.45.4', deviceMake: 'Apple', deviceModel: 'iPhone16,2', osName: 'iPhone', osVersion: '18.1.0.22B83', hl: 'en', gl: 'US' },
    },
    {
      name: 'ANDROID',
      ua: 'com.google.android.youtube/19.09.37 (Linux; U; Android 11) gzip',
      ctx: { clientName: 'ANDROID', clientVersion: '19.09.37', androidSdkVersion: 30, hl: 'en', gl: 'US' },
    },
  ];
  for (const c of clients) {
    try {
      const r = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'User-Agent': c.ua },
        body: JSON.stringify({ videoId, context: { client: c.ctx }, contentCheckOk: true, racyCheckOk: true }),
        signal: AbortSignal.timeout(7000),
      });
      if (!r.ok) continue;
      const j = await r.json();
      const fmts = (j?.streamingData?.adaptiveFormats || [])
        .filter(f => /^audio\//.test(f.mimeType || '') && f.url)
        .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));
      if (fmts[0]?.url) {
        try {
          const mediaUrl = new URL(fmts[0].url);
          if (mediaUrl.protocol === 'https:' && /(?:^|\.)(googlevideo\.com|youtube\.com)$/i.test(mediaUrl.hostname)) {
            return { url: mediaUrl.toString(), ua: c.ua };
          }
        } catch { /* ignore invalid media URL */ }
      }
    } catch { /* try next client */ }
  }
  return null;
}

async function handleYouTubeAudio(req, res, url, pathname) {
  if (pathname === '/api/yt-status' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({
      search: true,
      capture: Boolean(FFMPEG_BIN),
      hasFfmpeg: Boolean(FFMPEG_BIN),
      hasYtDlp: Boolean(YTDLP_BIN),
      proxyConfigured: Boolean(env.YT_AUDIO_PROXY),
      localRelayOnly: !env.FIREBASE_CONFIG,
      format: 'm4a',
      bitrate: '128k',
      mime: 'audio/mp4',
      reason: FFMPEG_BIN ? '' : 'ffmpeg is not available on this host.',
    }));
    return true;
  }
  if (pathname !== '/api/yt-audio' || req.method !== 'GET') return false;

  const id = (url.searchParams.get('id') || '').trim();
  if (!/^[A-Za-z0-9_-]{11}$/.test(id)) {
    res.writeHead(400, { 'Content-Type': 'application/json' });
    res.end('{"error":"Invalid YouTube video ID."}');
    return true;
  }
  if (!FFMPEG_BIN) {
    res.writeHead(501, { 'Content-Type': 'application/json' });
    res.end('{"error":"ffmpeg is required on the server to encode 128 kbps M4A audio."}');
    return true;
  }

  const tmpOut = path.join(os.tmpdir(), `lbw-yt-${id}-${Date.now()}.m4a`);
  try {
    if (env.YT_AUDIO_PROXY) {
      const up = await fetch(`${env.YT_AUDIO_PROXY.replace(/\/+$/, '')}?id=${id}`);
      if (!up.ok) throw new Error('YT proxy failed with ' + up.status);
      const buf = Buffer.from(await up.arrayBuffer());
      res.writeHead(200, { 'Content-Type': up.headers.get('Content-Type') || 'audio/mp4', 'Content-Length': buf.length, 'Cache-Control': 'no-store' });
      res.end(buf);
      return true;
    }

    if (YTDLP_BIN) {
      await new Promise((ok, no) => {
        const ytdlp = spawn(YTDLP_BIN, ['-f', 'bestaudio[ext=m4a]/bestaudio', '--no-playlist', '-o', '-', `https://www.youtube.com/watch?v=${id}`]);
        const ff = spawn(FFMPEG_BIN, ['-y', '-hide_banner', '-loglevel', 'error', '-t', '900', '-i', 'pipe:0', '-vn', '-c:a', 'aac', '-b:a', '128k', '-ac', '2', '-ar', '44100', '-movflags', '+faststart', '-f', 'ipod', tmpOut]);
        let ffErr = '';
        ff.stderr.on('data', d => { ffErr += d.toString(); });
        ytdlp.stdout.pipe(ff.stdin);
        ytdlp.on('error', no);
        ff.on('error', no);
        ff.on('close', code => (code === 0 ? ok() : no(new Error(ffErr || `ffmpeg exited ${code}`))));
      });
    } else {
      const streamInfo = await resolveInnertubeAudioUrl(id);
      if (!streamInfo?.url) {
        res.writeHead(422, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'YouTube blocked direct server capture from this IP. Install yt-dlp on your host or upload an audio file instead.' }));
        return true;
      }
      await new Promise((ok, no) => {
        const ff = spawn(FFMPEG_BIN, ['-y', '-hide_banner', '-loglevel', 'error', '-protocol_whitelist', 'https,tcp,tls,crypto', '-user_agent', streamInfo.ua, '-t', '900', '-i', streamInfo.url, '-vn', '-c:a', 'aac', '-b:a', '128k', '-ac', '2', '-ar', '44100', '-movflags', '+faststart', '-f', 'ipod', tmpOut]);
        let ffErr = '';
        ff.stderr.on('data', d => { ffErr += d.toString(); });
        ff.on('error', no);
        ff.on('close', code => (code === 0 ? ok() : no(new Error(ffErr || `ffmpeg exited ${code}`))));
      });
    }

    const stat = statSync(tmpOut);
    if (!stat.size) throw new Error('Captured audio file was empty.');
    res.writeHead(200, {
      'Content-Type': 'audio/mp4',
      'Content-Length': stat.size,
      'Content-Disposition': `attachment; filename="${id}.m4a"`,
      'Cache-Control': 'no-store',
    });
    const stream = createReadStream(tmpOut);
    stream.on('close', () => { unlink(tmpOut).catch(() => {}); });
    stream.pipe(res);
    return true;
  } catch (err) {
    await unlink(tmpOut).catch(() => {});
    res.writeHead(502, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: err?.message || 'Could not capture YouTube audio.' }));
    return true;
  }
}

const server = http.createServer(async (req, res) => {
  const origin = req.headers.origin;
  const host = req.headers.host || '';
  const rawUrlPath = (req.url || '/').split('?')[0];
  const isRelayOrStatus = rawUrlPath.startsWith('/api/booth-') || rawUrlPath === '/api/yt-status';
  if (isRelayOrStatus) {
    // Local Church Companion relay & status endpoint must be reachable from https://lbw.tulpho.workers.dev/ and OBS CEF.
    res.setHeader('Access-Control-Allow-Origin', origin || '*');
    if (origin) res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.headers['access-control-request-private-network'] === 'true') {
      res.setHeader('Access-Control-Allow-Private-Network', 'true');
    }
  } else if (origin) {
    try {
      const o = new URL(origin);
      if (o.host === host || ['localhost', '127.0.0.1'].includes(o.hostname)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      }
    } catch { /* ignore malformed origin */ }
  }
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }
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

    if (pathname === '/api/yt-status' || pathname === '/api/yt-audio') {
      const handled = await handleYouTubeAudio(req, res, url, pathname);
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

    // Do not serve SPA HTML for missing model/ort/listen or code/style assets.
    if (/^\/(model|ort|listen)\//.test(pathname) || /\.(js|mjs|css|wasm|bin|onnx|json|map)$/i.test(pathname)) {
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
  console.log(`Living Bread Worship listening on http://localhost:${PORT} (bound to ${HOST}:${PORT} for LAN devices)`);
  if (!env.FIREBASE_CONFIG) {
    console.log('Notice: No FIREBASE_CONFIG found — running in local relay mode (cloud songs & setlists are unavailable here; use https://lbw.tulpho.workers.dev/ for cloud data).');
  }
});
