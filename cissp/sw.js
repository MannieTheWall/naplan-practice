// Offline support for the CISSP edition. App shell: cache-first (bump VERSION when shell files change,
// including the shared ../app.js and ../styles.css). Quiz data: network-first, with cache fallback offline.
const PREFIX = "qqcissp";
const VERSION = PREFIX + "-shell-v1";
const DATA = PREFIX + "-data";
const SHELL = [
  "./", "index.html", "edition.js", "manifest.webmanifest", "../styles.css", "../app.js",
  "../icons/icon.svg", "../icons/icon-192.png", "../icons/icon-512.png", "../icons/apple-touch-icon.png",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  // Only clear this edition's old shell caches; other editions on the same site keep theirs.
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX + "-shell-") && k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;

  if (url.pathname.includes("/data/")) {
    e.respondWith(
      fetch(e.request)
        .then((res) => {
          const copy = res.clone();
          caches.open(DATA).then((c) => c.put(e.request, copy));
          return res;
        })
        .catch(() => caches.match(e.request, { ignoreSearch: true }))
    );
    return;
  }

  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request))
  );
});
