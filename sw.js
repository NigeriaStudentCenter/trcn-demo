// Offline support. App shell is cached on install; course content is
// stale-while-revalidate so learners can keep studying without a connection.
// Bump VERSION whenever shell files change.
const VERSION = "trcn-v17";
const SHELL = [
  "./",
  "index.html",
  "config.js",
  "manifest.webmanifest",
  "assets/css/main.css",
  "assets/js/app.js",
  "assets/js/store.js",
  "assets/js/ai.js",
  "assets/js/tilt.js",
  "assets/js/lite.js",
  "assets/js/classroom2d.js",
  "assets/js/howto.js",
  "assets/js/lms.js",
  "assets/vendor/qrcode.esm.js",
  "assets/vendor/marked.esm.js",
  "assets/vendor/purify.es.mjs",
  "assets/img/favicon.svg",
  "assets/img/icon-192.png",
];
// Large 3D files: cached the first time they are used, not on install,
// so Lite-mode users never download them.
const LAZY = /assets\/(js\/(scene3d|classroom3d)\.js|vendor\/three\.module\.min\.js)$/;

self.addEventListener("install", e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return; // fonts, AI endpoint: network only

  // Pages: network first, fall back to cached shell.
  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req).then(r => { put(req, r.clone()); return r; })
        .catch(() => caches.match(req).then(r => r || caches.match("index.html")))
    );
    return;
  }

  // Course data: serve cached copy at once, refresh in the background.
  if (/\/content\/.*\.json$/.test(url.pathname)) {
    e.respondWith(
      caches.match(req, { ignoreSearch: true }).then(cached => {
        const net = fetch(req).then(r => { if (r.ok) put(req, r.clone()); return r; }).catch(() => cached);
        return cached || net;
      })
    );
    return;
  }

  // Static assets: cache first.
  e.respondWith(
    caches.match(req).then(cached => cached || fetch(req).then(r => {
      if (r.ok && (LAZY.test(url.pathname) || url.pathname.includes("/assets/"))) put(req, r.clone());
      return r;
    }))
  );
});

function put(req, res) {
  caches.open(VERSION).then(c => c.put(req, res)).catch(() => {});
}
