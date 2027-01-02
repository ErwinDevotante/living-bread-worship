// Keeps the whole app on the device after the first visit. The list below is filled in while building.
const SHELL = 'livingbread-__BUILD__', FILES = ['/', '/app.js', '/style.css', '/stretch.mjs', '/logo-small.webp', '/logo.webp', '/favicon.png', '/manifest.webmanifest'/*__FILES__*/];
self.addEventListener('install', e => { e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== SHELL && !['livingbread-audio', 'livingbread-model'].includes(k)).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || /^\/(api|split|model|ort|listen)\//.test(u.pathname) || /^\/(splitter|detector).js$/.test(u.pathname)) return;
  const page = e.request.mode === 'navigate', key = page ? '/' : u.pathname;
  // The stored copy opens at once, even on weak Wi-Fi. A new version is fetched in the background and offered when it's ready.
  if (page || FILES.includes(key)) return e.respondWith(caches.open(SHELL).then(c => c.match(key)).then(r => r || fetch(e.request)));
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(SHELL).then(x => x.put(e.request, c)); } return r; }).catch(async () => (await caches.match(e.request)) || Response.error()));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = e.notification.data?.url || '/';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    const win = list.find(c => c.url.startsWith(self.location.origin) && 'focus' in c);
    if (win) { win.navigate(url).catch(() => {}); return win.focus(); }
    return self.clients.openWindow(url);
  }));
});
