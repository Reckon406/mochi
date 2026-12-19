// Mochi's World service worker: app shell offline, but state.json / art / music always try the network first
const V = 'mochi-v6'; // bump when tex/, models/ or hdri/ files change (they are cache-first)
const SHELL = ['./', './index.html', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(V).then((c) => c.addAll(SHELL)).catch(() => {})); self.skipWaiting(); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
const netFirst = async (req) => { try { const r = await fetch(req); if (r && r.ok && req.method === 'GET') { const c = await caches.open(V); c.put(req, r.clone()); } return r; } catch (e) { const hit = await caches.match(req, { ignoreSearch: true }); if (hit) return hit; throw e; } };
const cacheFirst = async (req) => { const hit = await caches.match(req); if (hit) return hit; const r = await fetch(req); if (r && r.ok) { const c = await caches.open(V); c.put(req, r.clone()); } return r; };
self.addEventListener('fetch', (e) => {
  const req = e.request; if (req.method !== 'GET') return; const url = new URL(req.url); if (url.origin !== location.origin) return;
  const p = url.pathname;
  if (/\/assets\/|\/fonts\/|\/tex\/|\/models\/|\/hdri\//.test(p)) { e.respondWith(cacheFirst(req)); return; } // hashed build files + fonts never change
  e.respondWith(netFirst(req)); // state.json, art, music, html: fresh when online, cached when not
});

// ── Web Push: notifications from mochi-brain (alongside ntfy). Payload: { title, body, url, tag, icon } ──
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: (() => { try { return e.data.text(); } catch { return ''; } })() }; }
  if (!d || typeof d !== 'object') d = { body: String(d) };
  const title = String(d.title || 'Mochi 🥝').slice(0, 80);
  const opts = {
    body: String(d.body || d.message || '').slice(0, 400),
    icon: new URL(d.icon || './icons/icon-192.png', self.registration.scope).href,
    badge: new URL('./icons/icon-192.png', self.registration.scope).href,
    tag: d.tag ? String(d.tag).slice(0, 60) : undefined,
    renotify: !!d.tag,
    data: { url: new URL(typeof d.url === 'string' && d.url && !/^https?:/i.test(d.url) ? d.url : './', self.registration.scope).href },
  };
  e.waitUntil(self.registration.showNotification(title, opts));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const target = (e.notification.data && e.notification.data.url) || self.registration.scope;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) if (c.url.startsWith(self.registration.scope) && 'focus' in c) return c.focus();
    return self.clients.openWindow ? self.clients.openWindow(target) : undefined;
  }).catch(() => (self.clients.openWindow ? self.clients.openWindow('./') : undefined)));
});
