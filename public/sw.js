// Keep private content and audio out of service worker caches.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) =>
  event.waitUntil(self.clients.claim()),
);
self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (
    request.method !== "GET" ||
    request.mode !== "navigate" ||
    new URL(request.url).origin !== self.location.origin
  )
    return;
  event.respondWith(
    fetch(request).catch(
      () =>
        new Response(
          `<!doctype html>
    <html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>Folio Voice · Offline</title>
    <style>
    :root{color-scheme:light dark}body{margin:0;background:#faf8f4;color:#262624;font:16px/1.55 system-ui;display:grid;min-height:100dvh;place-items:center}
    main{width:min(80vw,380px)}h1{font:42px/1.05 Georgia,serif;letter-spacing:-1px}
    a{display:inline-block;margin-top:1em;color:white;background:#ad421f;padding:14px 24px;text-decoration:none;border-radius:14px;font-weight:600}
    @media(prefers-color-scheme:dark){body{background:#262624;color:#faf8f4}a{background:#ff9871;color:#262624}}
    </style><main><strong>Folio Voice</strong><h1>You’re offline.</h1>
    <p>Reconnect to open the reader. Your saved collections stay in this browser.</p>
    <a href="">Try again</a></main></html>`,
          {
            status: 503,
            headers: {
              "Content-Type": "text/html; charset=utf-8",
              "Cache-Control": "no-store",
            },
          },
        ),
    ),
  );
});
