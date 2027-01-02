// The whole server: serves settings, searches chord directories & YouTube, and keeps the band's audio in Workers KV.
// Everything here runs on Cloudflare's Free plan, which stops at its limits and never bills.
import { HttpError, firebaseConfig, requireAllowed, requireUser, resolveAllowed } from './auth.js';
import { fetchChordChart, searchChordDirectories, searchYouTube } from './search.js';

const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers } });
const TYPES = { mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', ogg: 'audio/ogg', flac: 'audio/flac', aac: 'audio/aac' };
const MAX_FILE = 24 * 1024 * 1024; // KV holds up to 25 MB in one value
const MAX_TOTAL = 950 * 1024 * 1024; // KV gives 1 GB free, so stop a little before that

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    try { return await route(req, env, url, ctx); }
    catch (e) { if (!(e instanceof HttpError)) console.error(e); return json({ error: e instanceof HttpError ? e.message : 'Something went wrong. Try again in a minute.' }, e.status || 500); }
  },
};
async function stored(env, prefix = 'a/') {
  const keys = []; let cursor;
  do { const l = await env.AUDIO.list({ prefix, cursor }); keys.push(...l.keys); cursor = l.list_complete ? null : l.cursor; } while (cursor);
  return keys;
}
const USAGE_TTL_MS = 120_000;
let usageCache = { used: 0, at: 0 };
async function cachedUsage(env) {
  if (usageCache.at && Date.now() - usageCache.at < USAGE_TTL_MS) return usageCache.used;
  const used = total(await stored(env));
  usageCache = { used, at: Date.now() };
  return used;
}
function adjustUsage(delta) {
  if (usageCache.at) usageCache.used = Math.max(0, usageCache.used + delta);
}
const total = keys => keys.reduce((a, k) => a + (k.metadata?.size || 0), 0);

async function route(req, env, url, ctx) {
  const path = url.pathname, is = (m, p) => req.method === m && path === p;
  if (is('GET', '/api/config')) return json({ firebase: firebaseConfig(env) });

  if (is('GET', '/api/chord-search')) {
    const q = (url.searchParams.get('q') || '').trim().slice(0, 120);
    const domains = (url.searchParams.get('domains') || '').split(',').filter(Boolean);
    if (q.length < 2) return json({ results: [], searchedDomains: domains });
    const cacheUrl = `${url.origin}/api/chord-search?q=${encodeURIComponent(q.toLowerCase())}&d=${encodeURIComponent(domains.sort().join(','))}`;
    const key = new Request(cacheUrl), hit = await caches.default.match(key);
    if (hit) return hit;
    const payload = await searchChordDirectories(q, domains);
    const res = json(payload, 200, { 'Cache-Control': 'public, max-age=1800' });
    if (payload.results.length) ctx.waitUntil(caches.default.put(key, res.clone()));
    return res;
  }

  if (is('GET', '/api/chord-fetch')) {
    const target = (url.searchParams.get('url') || '').trim();
    if (!target) throw new HttpError(400, 'Missing chord URL.');
    try {
      const chart = await fetchChordChart(target);
      return json(chart);
    } catch (e) {
      throw new HttpError(422, e?.message || 'Could not extract chords from that website.');
    }
  }

  if (is('GET', '/api/yt-search')) {
    const q = (url.searchParams.get('q') || '').trim().slice(0, 120);
    if (q.length < 2) return json({ videos: [] });
    const key = new Request(`${url.origin}/api/yt-search?q=${encodeURIComponent(q.toLowerCase())}`), hit = await caches.default.match(key);
    if (hit) return hit;
    const videos = await searchYouTube(q);
    const res = json({ videos }, 200, { 'Cache-Control': 'public, max-age=1800' });
    if (videos.length) ctx.waitUntil(caches.default.put(key, res.clone()));
    return res;
  }

  if (is('GET', '/api/yt-status')) {
    return json({ search: true, capture: Boolean(env.YT_AUDIO_PROXY), format: 'm4a', bitrate: '128k', mime: 'audio/mp4', reason: env.YT_AUDIO_PROXY ? '' : 'Direct YouTube audio capture requires running the Node server with yt-dlp/ffmpeg or setting YT_AUDIO_PROXY.' });
  }

  if (is('GET', '/api/yt-audio')) {
    const proxy = String(env.YT_AUDIO_PROXY || '').trim().replace(/\/+$/, '');
    const id = (url.searchParams.get('id') || '').trim();
    if (!/^[A-Za-z0-9_-]{11}$/.test(id)) throw new HttpError(400, 'Invalid YouTube video ID.');
    if (!proxy) throw new HttpError(501, 'YouTube audio capture is not configured on this edge worker. Use the church desktop server or drop an audio file.');
    const up = await fetch(`${proxy}?id=${encodeURIComponent(id)}`).catch(() => null);
    if (!up || !up.ok) throw new HttpError(502, 'Could not fetch audio from YouTube proxy.');
    return new Response(up.body, { status: 200, headers: { 'Content-Type': up.headers.get('Content-Type') || 'audio/mp4', 'Cache-Control': 'no-store' } });
  }

  if (is('GET', '/api/split-cloud/status')) {
    return json({ configured: Boolean(env.GPU_SPLITTER_URL) });
  }

  if (is('POST', '/api/split-cloud')) {
    await requireUser(req, env, url);
    const target = String(env.GPU_SPLITTER_URL || '').trim().replace(/\/+$/, '');
    if (!target) throw new HttpError(501, 'Optional Cloud GPU server is not configured yet (set GPU_SPLITTER_URL).');
    const up = await fetch(`${target}/split`, {
      method: 'POST',
      headers: { 'Content-Type': req.headers.get('Content-Type') || 'application/octet-stream' },
      body: req.body,
    }).catch(() => null);
    if (!up) throw new HttpError(502, 'Could not reach Cloud GPU splitter server.');
    if (!up.ok) {
      const errText = await up.text().catch(() => '');
      throw new HttpError(up.status, errText || 'Cloud GPU splitter returned an error.');
    }
    return new Response(up.body, { status: 200, headers: { 'Content-Type': up.headers.get('Content-Type') || 'application/json', 'Cache-Control': 'no-store' } });
  }

  if (is('GET', '/api/usage')) {
    const u = await requireUser(req, env, url);
    const allowed = await resolveAllowed(u, env);
    return json({ used: await cachedUsage(env), limit: MAX_TOTAL, allowed });
  }

  // Keys hold a random id, so only people who were given the address can open a file.
  const audio = path.match(/^\/api\/audio\/(a\/[\w-]+\/[\w-]+\/[\w.-]+)$/);
  if (audio && req.method === 'GET') {
    const { value, metadata } = await env.AUDIO.getWithMetadata(audio[1], { type: 'stream', cacheTtl: 86400 });
    if (!value) throw new HttpError(404, 'That audio file was deleted.');
    return new Response(value, { headers: { 'Content-Type': metadata?.type || 'audio/mpeg', 'Cache-Control': 'private, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' } });
  }

  if (is('POST', '/api/upload')) {
    const u = await requireAllowed(req, env, url);
    const ext = url.searchParams.get('ext') || '', name = (url.searchParams.get('name') || '').replace(/[^\w-]/g, '').slice(0, 40) || 'part', size = Number(req.headers.get('Content-Length') || 0);
    if (!Object.hasOwn(TYPES, ext)) throw new HttpError(415, 'Use an MP3, WAV, M4A, AAC, FLAC or OGG file.');
    if (!size) throw new HttpError(411, 'The file is empty.');
    if (size > MAX_FILE) throw new HttpError(413, 'Each part can be up to 24 MB. Save it as an MP3 first.');
    if (await cachedUsage(env) + size > MAX_TOTAL) throw new HttpError(507, 'The band\'s storage is full. Delete a backing track you no longer use, or keep this one on your device.');
    const group = url.searchParams.get('group'), id = /^[\w-]{36}$/.test(group || '') ? group : crypto.randomUUID(), key = `a/${u.uid}/${id}/${name}.${ext}`;
    try { await env.AUDIO.put(key, req.body, { metadata: { size, type: TYPES[ext] } }); adjustUsage(size); }
    catch (e) { usageCache.at = 0; console.error(e); throw new HttpError(507, 'Today\'s free upload limit is used up. Try again tomorrow, or keep this track on your device.'); }
    return json({ key, group: id });
  }

  if (is('POST', '/api/audio/delete')) {
    const u = await requireAllowed(req, env, url), { group } = await req.json();
    if (!/^[\w-]{36}$/.test(group || '')) throw new HttpError(400, 'Nothing to delete.');
    const keys = await stored(env, `a/${u.uid}/${group}/`);
    let freed = 0;
    for (const k of keys) { freed += k.metadata?.size || 0; await env.AUDIO.delete(k.name); }
    adjustUsage(-freed);
    return json({ deleted: keys.length });
  }
  throw new HttpError(404, 'Not found');
}
