// Offline support. App shell is cached on install; course content is
// stale-while-revalidate so learners can keep studying without a connection.
// Bump VERSION whenever shell files change.
const VERSION = "trcn-v24";
// Course content lives in its own cache, kept across versions, so a learner who saved the course for
// offline use keeps it. It refreshes at most every 12 hours, and not at all when Data Saver is on.
const CONTENT = "trcn-offline-content";
const REFRESH_MS = 12 * 3600_000;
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
  "assets/js/voice.js",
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
      .then(keys => Promise.all(keys.filter(k => k !== VERSION && k !== CONTENT).map(k => caches.delete(k))))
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
      caches.open(CONTENT).then(async c => {
        const key = url.origin + url.pathname;
        const cached = await c.match(key) || await caches.match(req, { ignoreSearch: true });
        const age = cached ? Date.now() - (Number(cached.headers.get("x-saved-at")) || 0) : Infinity;
        const saveData = self.navigator?.connection?.saveData;
        if (cached && (age < REFRESH_MS || saveData)) return cached;
        const net = fetch(req).then(async r => {
          if (r.ok) { const h = new Headers(r.headers); h.set("x-saved-at", String(Date.now())); await c.put(key, new Response(await r.clone().blob(), { status: 200, headers: h })); }
          return r;
        }).catch(() => cached || Response.error());
        if (cached) { e.waitUntil(net.catch(() => {})); return cached; }
        return net;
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
