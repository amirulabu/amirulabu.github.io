/* Offline shell for /sa pages. Served from /sa/sw.js, so its scope is /sa/. */
const CACHE = "sa-shell-v3";
const QUOTE_SHELL = "/sa/";
const EDIT_SHELL = "/sa/edit/";
const HASHED_ASSET = "/_astro/";

/* Each URL falls back to its own shell, never to a shared document. */
const shellFor = (pathname) =>
  pathname === "/sa/edit" || pathname.startsWith("/sa/edit/")
    ? EDIT_SHELL
    : QUOTE_SHELL;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll([QUOTE_SHELL, EDIT_SHELL]))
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
            (await cache.match(request)) ||
            (await cache.match(shellFor(url.pathname)));
          return cached || Response.error();
        }
      })(),
    );
    return;
  }

  // Catalog JSON keeps its URL across edits, so it is network first with an
  // offline fallback rather than cache first like the hashed assets.
  if (url.pathname.startsWith("/sa/catalogs/")) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE);
        try {
          const fresh = await fetch(request);
          if (fresh.ok) await cache.put(request, fresh.clone());
          return fresh;
        } catch {
          const cached = await cache.match(request);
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
