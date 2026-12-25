// Every release is saved as one complete set, so a phone never mixes old and new files.
// To release: change the number in CACHE, and add any new file to FILES.
const CACHE = 'moth-court-v9', FILES = ['./', 'style.css', 'manifest.webmanifest', 'js/main.js', 'js/sim.js', 'js/bots.js', 'js/draw.js', 'js/sound.js', 'js/net.js', 'js/relay.js', 'js/scan.js', 'vendor/peerjs.min.js', 'vendor/qrcode.mjs', 'vendor/jsqr.js', 'fonts/lilita.woff2', 'fonts/figtree.woff2', 'icons/icon-192.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('moth-court-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async c => (await c.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true })) || fetch(e.request)));
});
