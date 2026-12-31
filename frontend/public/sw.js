const CACHE_NAME = "takaflow-shell-v3";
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

async function precacheApplication(cache) {
  await cache.addAll(APP_SHELL);

  // Vite emits a manifest containing every hashed entry, imported chunk,
  // dynamic chunk, stylesheet and static asset. Precache it during install so
  // the first successful online installation is enough for offline launch.
  const manifestUrl = appFile("build-manifest.json");
  const response = await fetch(manifestUrl, { cache: "no-store" });
  if (!response.ok) throw new Error("Could not load the TakaFlow asset manifest.");

  const manifest = await response.json();
  const files = new Set([manifestUrl]);
  const visited = new Set();

  function collect(key) {
    if (visited.has(key)) return;
    visited.add(key);
    const item = manifest[key];
    if (!item) return;

    if (item.file) files.add(new URL(item.file, APP_BASE).href);
    for (const file of [...(item.css || []), ...(item.assets || [])]) {
      files.add(new URL(file, APP_BASE).href);
    }
    for (const imported of [...(item.imports || []), ...(item.dynamicImports || [])]) {
      collect(imported);
    }
  }

  for (const key of Object.keys(manifest)) collect(key);
  await cache.addAll([...files]);
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => precacheApplication(cache))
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