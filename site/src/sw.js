// ClearView & Words of Jesus — Network-First Offline Service Worker.
// Cache name is deterministically stamped by build.py from the build's SHA-256 outputs.

const CACHE_NAME = "clearview-__BUILD_VERSION__";
const PRECACHE_URLS = [
  "./",
  "./index.html",
  "./styles.css?v=__CSS_VERSION__",
  "./app.js?v=__JS_VERSION__",
  "./print.js?v=__PRINT_VERSION__",
  "./manifest.webmanifest",
  "./icon.svg",
  "./icon-192.png",
  "./icon-512.png",
  "./icon-maskable-512.png",
  "./apple-touch-icon.png",
  "./og-card.svg",
  "./og-card.png",
  "./data/site-data.json",
  "./data/audio-manifest.json",
  "./manifest.json",
  "./chapbook.html",
  "./clearview-booklet.html",
  "./recording-kit/cue-sheet.html",
  "./recording-kit/README.txt",
  "./recording-kit/audio-manifest.template.json",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("clearview-") && key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Network-first: always hit the network so rapid iterations appear immediately,
  // refresh the cache on success, and fall back to cache when offline.
  event.respondWith(
    fetch(req, { cache: "no-cache" })
      .then((res) => {
        if (res && res.ok && res.type === "basic") {
          const clone = res.clone();
          event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.put(req, clone)).catch(() => {}));
        }
        return res;
      })
      .catch(async () => {
        const cache = await caches.open(CACHE_NAME);
        const cached = await cache.match(req);
        if (cached) return cached;
        if (req.mode === "navigate" && url.pathname === new URL("./", self.location.href).pathname) {
          const shell = await cache.match("./index.html");
          if (shell) return shell;
        }
        return new Response("Offline — this resource has not been cached yet.", {
          status: 503,
          headers: { "Content-Type": "text/plain; charset=utf-8" },
        });
      })
  );
});
