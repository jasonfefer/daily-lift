// Daily Lift service worker. Classic script. Keep VERSION in step with js/version.js.
// Strategy (CODE_AUDIT section 5): versioned cache, precache every app file bypassing the HTTP cache,
// network first with a short timeout, cache fallback. A new version waits until the page says SKIP_WAITING
// (the page only does that when no workout is in progress).
const VERSION = '3.0.2';
const CACHE = 'daily-lift-' + VERSION;
const PRECACHE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon-180.png',
  './icon-192.png',
  './icon-512.png',
  // css
  './css/fonts.css',
  './css/tokens.css',
  './css/base.css',
  './css/home.css',
  './css/workout.css',
  './css/water.css',
  './css/progress.css',
  './css/settings.css',
  // js: shell
  './js/version.js',
  './js/main.js',
  // js: core
  './js/core/store.js',
  './js/core/schema.js',
  './js/core/migrate.js',
  './js/core/backup.js',
  './js/core/dates.js',
  // js: domain
  './js/domain/program.js',
  './js/domain/session.js',
  './js/domain/records.js',
  './js/domain/equipment.js',
  './js/domain/gym.js',
  './js/domain/schedule.js',
  './js/domain/water.js',
  // js: 3D
  './js/lift3d.js',
  './js/lift2d.js',
  // js: ui
  './js/ui/dom.js',
  './js/ui/feedback.js',
  './js/ui/screens/welcome.js',
  './js/ui/screens/home.js',
  './js/ui/screens/workout.js',
  './js/ui/screens/done.js',
  './js/ui/screens/progress.js',
  './js/ui/screens/exerciseSheet.js',
  './js/ui/screens/swapSheet.js',
  './js/ui/screens/addSheet.js',
  './js/ui/screens/moreSheet.js',
  './js/ui/screens/missedSheet.js',
  './js/ui/screens/breaks.js',
  './js/ui/screens/settings.js',
  './js/ui/screens/import.js',
  './js/ui/components/sheet.js',
  './js/ui/components/toast.js',
  './js/ui/components/weightPicker.js',
  './js/ui/components/setRows.js',
  './js/ui/components/restStrip.js',
  './js/ui/components/hero.js',
  './js/ui/components/gear.js',
  './js/ui/components/heatmap.js',
  './js/ui/components/trendChart.js',
  // vendor
  './vendor/three.module.min.js',
  './vendor/fonts/archivo-latin-wght-normal.woff2',
  './vendor/fonts/big-shoulders-display-latin-700-normal.woff2',
  './vendor/fonts/big-shoulders-display-latin-800-normal.woff2'
];

self.addEventListener('install', e => e.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  // cache:'reload' bypasses the HTTP cache (GitHub Pages max-age=600), so a new version never locks in old files.
  // Each file is added on its own so one missing file cannot fail the whole install.
  await Promise.all(PRECACHE.map(async u => {
    try {
      const res = await fetch(new Request(u, { cache: 'reload' }));
      if (res.ok) await cache.put(u, res);
    } catch (err) { /* offline during install: the fetch handler fills it later */ }
  }));
})()));

self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('daily-lift-') && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));

self.addEventListener('message', e => { if (e.data === 'SKIP_WAITING') self.skipWaiting(); });

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const net = await Promise.race([
        fetch(req, { cache: 'no-cache' }),                                   // revalidate, ignore max-age
        new Promise((_, no) => setTimeout(() => no(new Error('slow')), 2500)) // gym basement: fall back fast
      ]);
      if (net && net.ok && net.type === 'basic') cache.put(req, net.clone()).catch(() => {});
      return net;
    } catch (err) {
      const hit = await cache.match(req, { ignoreSearch: true });
      if (hit) return hit;
      if (req.mode === 'navigate') {
        const shell = (await cache.match('./index.html')) || (await cache.match('./'));
        if (shell) return shell;
      }
      return Response.error();
    }
  })());
});
