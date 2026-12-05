// Minimal WebAPK service worker for Folio Voice PWA installability & Android Share Target.
// Intentionally delegates network fetches directly so auth cookies, API calls, and streaming audio
// are never served stale.
self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  event.respondWith(fetch(event.request));
});
