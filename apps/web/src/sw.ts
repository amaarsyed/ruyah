/// <reference lib="webworker" />

/* Ruyah Offline-First Service Worker (Zero Cloud Inference Requests)
 * - Network-first for HTML navigations & manifest so deployments always surface immediately
 *   (falling back to offline cache when disconnected).
 * - Cache-first for immutable hashed bundles, Qur'an dataset JSON, ONNX WASM, icons, and fonts.
 */
const CACHE_NAME = "ruyah-offline-v4";

const PRECACHE_URLS: readonly string[] = [
  "/manifest.webmanifest",
  "/fonts/AmiriQuran-Regular.woff2",
  "/audio/ruyah-capture-worklet.js",
  "/audio/al-fatihah-alafasy.mp3",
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
      )
      .then(() => sw.clients.claim()),
  );
});

function isNavigationOrShell(request: Request, url: URL): boolean {
  if (request.mode === "navigate") return true;
  if (url.origin !== sw.location.origin) return false;
  return (
    url.pathname === "/" ||
    url.pathname === "/index.html" ||
    url.pathname === "/manifest.webmanifest"
  );
}

sw.addEventListener("fetch", (event: FetchEvent) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);

  // Always network-first for HTML/app shell so new deploys appear immediately, with offline fallback
  if (isNavigationOrShell(event.request, url)) {
    event.respondWith(
      fetch(event.request, { cache: "no-cache" })
        .then((response) => {
          if (response && response.ok && response.status === 200) {
            const clone = response.clone();
            void caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(event.request);
          if (cached) return cached;
          const fallback = await caches.match("/index.html");
          if (fallback) return fallback;
          return new Response("Offline", { status: 503, statusText: "Offline" });
        }),
    );
    return;
  }

  const isCacheableStatic =
    url.origin === sw.location.origin ||
    url.hostname === "fonts.googleapis.com" ||
    url.hostname === "fonts.gstatic.com" ||
    url.hostname === "tilawa.dev";

  if (!isCacheableStatic) return;

  // Never intercept or cache dynamic server-side API routes or the service worker script itself
  if (
    url.origin === sw.location.origin &&
    (url.pathname === "/sw.js" || url.pathname.startsWith("/api/"))
  ) {
    return;
  }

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
