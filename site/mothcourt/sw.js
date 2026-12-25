// Fresh copy when online, saved copy when not.
const CACHE = 'moth-court-v7', FILES = ['./', 'style.css', 'manifest.webmanifest', 'js/main.js', 'js/sim.js', 'js/bots.js', 'js/draw.js', 'js/sound.js', 'js/net.js', 'vendor/peerjs.min.js', 'vendor/qrcode.mjs', 'js/scan.js', 'fonts/lilita.woff2', 'fonts/figtree.woff2', 'icons/icon-192.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('moth-court-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE), saved = () => c.match(e.request, { ignoreSearch: true });
    try { const slow = new Promise((_, no) => setTimeout(no, 4000, new Error('slow'))), net = fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; }); net.catch(() => {}); return await Promise.race([net, (async () => { await slow.catch(() => {}); return (await saved()) || net; })()]); }
    catch { return (await saved()) || (e.request.mode === 'navigate' && (await c.match('./'))) || Response.error(); }
  })());
});
