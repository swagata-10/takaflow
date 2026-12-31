const CACHE_NAME = "takaflow-shell-v2";
const APP_BASE = new URL("./", self.registration.scope);
const appFile = (name) => new URL(name, APP_BASE).href;
const APP_SHELL = [
  APP_BASE.href,
  appFile("index.html"),
  appFile("manifest.webmanifest"),
  appFile("icon.svg"),
  appFile("icon-192.png"),
  appFile("icon-512.png")
];
const ASSET_PATH = new URL("assets/", APP_BASE).pathname;
const MANIFEST_PATH = new URL("manifest.webmanifest", APP_BASE).pathname;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key.startsWith("takaflow-") && key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(appFile("index.html"), copy));
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(appFile("index.html"));
          return cached || caches.match(APP_BASE.href);
        })
    );
    return;
  }

  const isAppAsset = url.pathname.startsWith(ASSET_PATH) ||
    url.pathname === MANIFEST_PATH ||
    url.pathname.startsWith(new URL("icon-", APP_BASE).pathname) ||
    url.pathname === new URL("icon.svg", APP_BASE).pathname;

  if (isAppAsset) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        });
      })
    );
  }
});