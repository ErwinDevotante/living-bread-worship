// The whole server: serves settings, looks up songs, and keeps the band's audio in Workers KV.
// Everything here runs on Cloudflare's Free plan, which stops at its limits and never bills.
import { HttpError, firebaseConfig, requireAllowed, requireUser } from './auth.js';
import { searchSongs } from './search.js';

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
const total = keys => keys.reduce((a, k) => a + (k.metadata?.size || 0), 0);

async function route(req, env, url, ctx) {
  const path = url.pathname, is = (m, p) => req.method === m && path === p;
  if (is('GET', '/api/config')) return json({ firebase: firebaseConfig(env) });

  if (is('GET', '/api/search')) {
    const q = (url.searchParams.get('q') || '').trim().slice(0, 120);
    if (q.length < 2) return json({ songs: [] });
    const key = new Request(`${url.origin}/api/search?q=${encodeURIComponent(q.toLowerCase())}`), hit = await caches.default.match(key);
    if (hit) return hit;
    const songs = await searchSongs(q), res = json({ songs }, 200, { 'Cache-Control': 'public, max-age=86400' });
    if (songs.length) ctx.waitUntil(caches.default.put(key, res.clone()));
    return res;
  }

  if (is('GET', '/api/usage')) {
    const u = await requireUser(req, env, url);
    return json({ used: total(await stored(env)), limit: MAX_TOTAL, allowed: u.allowed });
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
    if (total(await stored(env)) + size > MAX_TOTAL) throw new HttpError(507, 'The band\'s storage is full. Delete a backing track you no longer use, or keep this one on your device.');
    const group = url.searchParams.get('group'), id = /^[\w-]{36}$/.test(group || '') ? group : crypto.randomUUID(), key = `a/${u.uid}/${id}/${name}.${ext}`;
    try { await env.AUDIO.put(key, req.body, { metadata: { size, type: TYPES[ext] } }); }
    catch (e) { console.error(e); throw new HttpError(507, 'Today\'s free upload limit is used up. Try again tomorrow, or keep this track on your device.'); }
    return json({ key, group: id });
  }

  if (is('POST', '/api/audio/delete')) {
    const u = await requireAllowed(req, env, url), { group } = await req.json();
    if (!/^[\w-]{36}$/.test(group || '')) throw new HttpError(400, 'Nothing to delete.');
    const keys = await stored(env, `a/${u.uid}/${group}/`);
    for (const k of keys) await env.AUDIO.delete(k.name);
    return json({ deleted: keys.length });
  }
  throw new HttpError(404, 'Not found');
}
