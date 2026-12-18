const prefix = "pdf-scanner-";
const name = prefix + "666d8b15180f0df8";
const assets = ["/pdf-scanner/","/css/mirul.min.css","/js/mirul.js","/favicon.svg","/pdf-scanner/192.png","/pdf-scanner/512.png","/pdf-scanner/manifest.webmanifest","/_astro/Scanner.CGLOsKUP.js","/_astro/client.D1litgKZ.js","/_astro/es.BO84glSI.js","/_astro/hooks.Dz9CMawW.js","/_astro/jsxRuntime.HNOs_QXv.js","/_astro/pdf.B6WRkujM.js","/_astro/pdf.worker.min.DNdqkcCX.js","/_astro/preact.dwOctywI.js","/_astro/preload-helper.C_TS3VOc.js","/_astro/signals.module.DLPHaHh0.js","/_astro/pdf.worker.min.CIqJB0yW.mjs"];
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(name)
      .then((cache) =>
        cache.addAll(
          assets.map((url) => new Request(url, { cache: "reload" })),
        ),
      ),
  );
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith(prefix) && key !== name) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (
    event.request.method !== "GET" ||
    url.origin !== self.location.origin ||
    !assets.includes(url.pathname)
  )
    return;
  event.respondWith(
    caches
      .open(name)
      .then(
        async (cache) =>
          (await cache.match(url.pathname)) || fetch(event.request),
      ),
  );
});
