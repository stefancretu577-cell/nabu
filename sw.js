/* Offline-first service worker. Nabu must keep working with no link to Earth.
   - The app shell (pages, scripts, styles, the features) is cached on install.
   - Everything else the app loads (pictures, video clips, 3D models, the pose model from the CDN) is cached the first
     time it is used, then served from the cache and refreshed in the background when the network is there.
   - /api/ (the live link) is never cached: sync.js keeps its own queue and sends when the link comes back.
   Bump VERSION when the shell changes. */
const VERSION = "nabu-v8";
const SHELL = [
  "./", "index.html", "doctor.html", "styles.css", "app.js", "monitor.js", "journal.js", "guardian.js", "sync.js", "sync-filter.js", "exercise.js",
  "health/index.html", "health/theme.css", "psy/index.html", "ared/index.html", "bodytwin/index.html", "bodytwin/twin.js", "research/scheduler.html",
  "features/index.js", "features/i18n.js", "features/baseline.js", "features/cognition.js", "features/sleep.js", "features/crew.js", "features/sensors.js",
  "features/bodymap.js", "features/quantum.js", "features/countermeasures.js", "features/pitch.js", "features/console.js", "features/features.css", "features/safety/detect.js", "features/safety/watch.js", "features/safety/panel.js", "features/safety/clips.js",
  "assets/map.webp", "assets/base.webp", "assets/corridor.webp", "assets/planet-space.webp", "assets/clouds.webp",
];
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => Promise.all(SHELL.map((u) => c.add(u).catch(() => null)))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.pathname.includes("/api/")) return;          // the live link goes straight to the network
  if (req.headers.has("range")) {                                               // video seeking: network first, the cached full clip offline
    e.respondWith(fetch(req).catch(() => caches.match(url.href, { ignoreSearch: true }).then((r) => r || Response.error())));
    return;
  }
  e.respondWith(caches.open(VERSION).then(async (c) => {
    const hit = await c.match(req, { ignoreSearch: url.origin === location.origin && !url.search.includes("t=") });
    const net = fetch(req).then((res) => { if (res && (res.ok || res.type === "opaque")) c.put(req, res.clone()).catch(() => {}); return res; }).catch(() => null);
    if (hit) { e.waitUntil(net); return hit; }                                   // stale-while-revalidate
    const res = await net; if (res) return res;
    if (req.mode === "navigate") return (await c.match("index.html")) || Response.error();
    return Response.error();
  }));
});
