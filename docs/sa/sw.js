/* Offline shell for /sa only. Served from /sa/sw.js, so its scope is /sa/. */
const CACHE = "sa-shell-v1";
const SHELL = ["/sa/"];
const HASHED_ASSET = "/_astro/";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .catch(() => undefined),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith("sa-shell-") && key !== CACHE)
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  const isShell = url.pathname === "/sa" || url.pathname.startsWith("/sa/");
  const isAsset = url.pathname.startsWith(HASHED_ASSET);
  if (!isShell && !isAsset) return;

  // Documents: network first, so a new deploy is picked up, cache when offline.
  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE);
        try {
          const fresh = await fetch(request);
          if (fresh.ok) await cache.put(request, fresh.clone());
          return fresh;
        } catch {
          const cached =
            (await cache.match(request)) || (await cache.match("/sa/"));
          return cached || Response.error();
        }
      })(),
    );
    return;
  }

  // Hashed assets: cache first, they never change under the same name.
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const cached = await cache.match(request);
      if (cached) return cached;
      const fresh = await fetch(request);
      if (fresh.ok) await cache.put(request, fresh.clone());
      return fresh;
    })(),
  );
});
