// Service Worker für Glücksmomente Website
// Optimiert für mobile Performance und Network-Probleme

const API_CACHE = 'gluecksmomente-api-v5';
const IMAGE_CACHE = 'gluecksmomente-images-v2';

// Bilder: sofort aus dem Cache, im Hintergrund aktualisieren (Produktbilder können ausgetauscht werden)
const istBildAnfrage = (pathname) => /\/api\/portfolio\/[^/]+\/(image\/|hauptbild|galerie)/.test(pathname);
// Daten: immer frisch vom Server, Cache nur als Offline-Fallback (sonst sieht z. B. das Lager neue Produkte erst beim zweiten Laden)
const istDatenAnfrage = (pathname) => pathname.includes('/api/portfolio') || pathname.includes('/api/company-info');

// Install event - Cache vorbereiten
self.addEventListener('install', (event) => {
  event.waitUntil(
    Promise.all([
      caches.open(API_CACHE),
      caches.open(IMAGE_CACHE)
    ]).then(() => self.skipWaiting()) // Erzwinge sofortige Aktivierung
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  if (istBildAnfrage(url.pathname)) {
    event.respondWith(
      caches.open(IMAGE_CACHE).then((cache) => cache.match(request).then((cachedResponse) => {
        const fetchPromise = fetch(request).then((networkResponse) => {
          if (networkResponse && networkResponse.ok) cache.put(request, networkResponse.clone());
          return networkResponse;
        }).catch(() => cachedResponse || new Response('', { status: 404 }));
        return cachedResponse || fetchPromise;
      }))
    );
    return;
  }

  // Angemeldete Anfragen (Admin) nie zwischenspeichern
  if (istDatenAnfrage(url.pathname) && !request.headers.has('Authorization')) {
    event.respondWith(
      caches.open(API_CACHE).then((cache) => fetch(request).then((networkResponse) => {
        if (networkResponse && networkResponse.ok) cache.put(request, networkResponse.clone());
        return networkResponse;
      }).catch(() => cache.match(request).then((cachedResponse) => {
        if (cachedResponse) return cachedResponse;
        throw new Error('Network error and no cache available');
      })))
    );
  }

  // Alle anderen Requests normal weiterleiten
});

// Activate event - Bereinige alte Caches
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => Promise.all(
      cacheNames
        .filter((cacheName) => cacheName !== API_CACHE && cacheName !== IMAGE_CACHE)
        .map((cacheName) => caches.delete(cacheName))
    )).then(() => self.clients.claim())
  );
});
