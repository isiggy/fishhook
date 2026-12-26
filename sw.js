// Offline copy of the app. Pages open from the cache at once and refresh in the background,
// so a new version pushed to GitHub shows up the next time the app is opened.
const CACHE = 'fishhook-2';
const FILES = ['./', 'index.html', 'app.css', 'manifest.webmanifest',
  'js/main.js', 'js/app.js', 'js/ui.js', 'js/input.js', 'js/tools.js', 'js/push.js', 'js/scene.js', 'js/model.js', 'js/chem.js', 'js/geom.js', 'js/template.js', 'js/metrics.js', 'js/render.js', 'js/export.js', 'js/store.js', 'js/examples.js', 'js/icons.js',
  'fonts/arimo-regular.woff2', 'fonts/arimo-bold.woff2', 'fonts/barlow-500.woff2', 'fonts/barlow-600.woff2', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('fishhook-') && n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async c => {
    const hit = await c.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; });
    if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
    return net.catch(() => c.match('index.html'));
  }));
});
