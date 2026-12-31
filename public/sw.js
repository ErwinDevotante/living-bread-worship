// Keeps the app itself available offline. Audio is only stored when someone asks for it.
const SHELL = 'livingbread-__BUILD__';
self.addEventListener('install', e => { e.waitUntil(caches.open(SHELL).then(c => c.addAll(['/', '/app.js', '/style.css', '/stretch.mjs', '/logo-small.webp', '/logo.webp'])).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== SHELL && !['livingbread-audio', 'livingbread-model'].includes(k)).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || /^\/(api|split|model|ort|listen)\//.test(u.pathname) || /^\/(splitter|detector).js$/.test(u.pathname)) return;
  const key = e.request.mode === 'navigate' ? '/' : e.request;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(SHELL).then(x => x.put(key, c)); } return r; }).catch(async () => (await caches.match(key)) || Response.error()));
});
