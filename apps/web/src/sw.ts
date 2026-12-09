/// <reference lib="webworker" />

/* Ruyah Offline-First Service Worker (Zero Cloud Inference Requests) */
const CACHE_NAME = "ruyah-offline-v1";

const PRECACHE_URLS: readonly string[] = [
  "/",
  "/index.html",
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/ruyah-logo.png",
  "/icons/icon-512.png",
  "/icons/icon-maskable-512.png",
  "/quran/dataset-manifest.json",
  "/quran/surahs.json",
  "/quran/uthmani-hafs.json",
  "/quran/translations/en-saheeh.json",
  "/quran/translations/en-pickthall.json",
];

const sw = self as unknown as ServiceWorkerGlobalScope;

sw.addEventListener("install", (event: ExtendableEvent) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll([...PRECACHE_URLS]))
      .catch(() => {}),
  );
  void sw.skipWaiting();
});

sw.addEventListener("activate", (event: ExtendableEvent) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))),
      ),
  );
  void sw.clients.claim();
});

sw.addEventListener("fetch", (event: FetchEvent) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  const isStaticAsset =
    url.origin === sw.location.origin ||
    url.hostname === "fonts.googleapis.com" ||
    url.hostname === "fonts.gstatic.com" ||
    url.hostname === "tilawa.dev";

  if (!isStaticAsset) return;

  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).then((response) => {
        if (response && response.ok && response.status === 200) {
          const clone = response.clone();
          void caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return response;
      });
    }),
  );
});

export {};
