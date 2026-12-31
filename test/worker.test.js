import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { unstable_startWorker } from 'wrangler';
let worker, base;
before(async () => {
  worker = await unstable_startWorker({ config: 'wrangler.jsonc', dev: { persist: false, server: { port: 0 }, logLevel: 'error', watch: false }, bindings: { DEV_NO_AUTH: { type: 'plain_text', value: 'true' } } });
  base = (await worker.url).origin.replace('127.0.0.1', 'localhost');
});
after(() => worker?.dispose());
const up = (q, body) => fetch(`${base}/api/upload?${q}`, { method: 'POST', body });
test('stores, counts, serves and deletes parts', async () => {
  assert.equal((await up('ext=exe&name=x', 'abc')).status, 415);
  assert.equal((await up('ext=mp3&name=x', Buffer.alloc(25 * 1024 * 1024))).status, 413);
  const a = await (await up('ext=mp3&name=bass', Buffer.alloc(5000, 'a'))).json();
  const b = await (await up(`ext=mp3&name=drums&group=${a.group}`, Buffer.alloc(3000, 'b'))).json();
  assert.equal(a.group, b.group); assert.match(a.key, /^a\/local\/[\w-]{36}\/bass\.mp3$/);
  const r = await fetch(`${base}/api/audio/${a.key}`);
  assert.equal(r.headers.get('content-type'), 'audio/mpeg'); assert.equal((await r.arrayBuffer()).byteLength, 5000);
  assert.equal((await (await fetch(base + '/api/usage')).json()).used, 8000);
  const d = await fetch(base + '/api/audio/delete', { method: 'POST', body: JSON.stringify({ group: a.group }) });
  assert.equal((await d.json()).deleted, 2);
});
test('serves the app, and isolates the split page', async () => {
  assert.match(await (await fetch(base + '/setlists/abc')).text(), /id="app"/);
  const s = await fetch(base + '/split/abc');
  assert.equal(s.headers.get('cross-origin-embedder-policy'), 'require-corp'); assert.match(await s.text(), /id="app"/);
  assert.equal((await fetch(base + '/')).headers.get('cross-origin-embedder-policy'), null);
  assert.equal((await fetch(base + '/api/nope')).status, 404);
});
