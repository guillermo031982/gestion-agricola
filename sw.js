// Service worker: app disponible sin conexión + caché de teselas del mapa ya vistas
const VERSION = '1.3.0';
const APP_CACHE = 'mifinca-app-' + VERSION;
const TILE_CACHE = 'mifinca-tiles-v1';
const MAX_TILES = 3000;
const OCR_CACHE = 'mifinca-ocr-v1'; // núcleo y datos de español del escáner (pesados, no cambian)
const APP_FILES = ['./', 'index.html', 'app.css', 'manifest.json', 'js/db.js', 'js/geo.js', 'js/moon.js', 'js/catastro.js', 'js/photos.js', 'js/invoice-parse.js', 'js/ocr.js', 'js/invoices.js', 'js/varieties.js', 'js/app.js', 'vendor/ocr/tesseract.min.js', 'vendor/ocr/worker.min.js',
  'vendor/leaflet.js', 'vendor/leaflet.css', 'vendor/suncalc.js', 'vendor/images/layers.png', 'vendor/images/layers-2x.png',
  'vendor/images/marker-icon.png', 'vendor/images/marker-shadow.png', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(APP_CACHE).then(c => c.addAll(APP_FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('mifinca-app-') && k !== APP_CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
const isTile = u => /ign\.es\/wmts|tile\.openstreetmap\.org|grafcan\.es\/ServicioWMS|Cartografia\/WMS/.test(u);
async function trimTiles() {
  const c = await caches.open(TILE_CACHE); const keys = await c.keys();
  if (keys.length > MAX_TILES) for (const k of keys.slice(0, keys.length - MAX_TILES)) await c.delete(k);
}
self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET') return;
  const url = req.url;
  if (isTile(url)) { // caché primero para teselas (útil en el campo sin cobertura)
    e.respondWith(caches.open(TILE_CACHE).then(async c => {
      const hit = await c.match(req); if (hit) return hit;
      try { const r = await fetch(req); if (r.ok || r.type === 'opaque') { c.put(req, r.clone()); if (Math.random() < 0.02) trimTiles(); } return r; }
      catch (err) { return new Response('', { status: 504 }); }
    }));
    return;
  }
  if (url.includes('/vendor/ocr/') && (url.includes('wasm.js') || url.includes('traineddata'))) {
    e.respondWith(caches.open(OCR_CACHE).then(async c => {
      const hit = await c.match(req); if (hit) return hit;
      const r = await fetch(req); if (r.ok) c.put(req, r.clone()); return r;
    }));
    return;
  }
  if (new URL(url).origin === location.origin) { // red primero para la app, caché si no hay conexión
    e.respondWith(fetch(req, { cache: 'no-cache' }).then(r => { if (r.ok) { const cl = r.clone(); caches.open(APP_CACHE).then(c => c.put(req, cl)); } return r; })
      .catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match('index.html'))));
  }
});
