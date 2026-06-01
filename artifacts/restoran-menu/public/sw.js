const CACHE = "al-risala-v3";

self.addEventListener("install", e => {
  e.waitUntil(
    caches.open(CACHE).then(c =>
      c.addAll([
        "/images/banner-bg.webp",
        "/images/mercimek.webp",
        "/images/humus.webp",
        "/images/cacik.webp",
        "/images/sigara-boregi.webp",
        "/images/adana-kebap.webp",
        "/images/kofte.webp",
        "/images/baklava.webp",
        "/images/kunefe.webp",
        "/images/sutlac.webp",
        "/images/dondurma.webp",
        "/images/manti.webp",
        "/images/karniyarik.webp",
        "/images/imam-bayildi.webp",
        "/images/kuzu-guvec.webp",
        "/images/ayran.webp",
        "/images/turk-cayi.webp",
        "/images/turk-kahvesi.webp",
        "/images/limonata.webp",
        "/logo.png",
      ]).catch(() => {})
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);

  if (e.request.method !== "GET") return;
  if (url.pathname.startsWith("/api")) return;

  /* --- Vite JS/CSS bundles + images: Cache-first (immutable assets) --- */
  if (
    url.pathname.startsWith("/assets/") ||
    url.pathname.startsWith("/images/") ||
    url.pathname.endsWith(".webp") ||
    url.pathname.endsWith(".png") ||
    url.pathname.endsWith(".jpg") ||
    url.pathname.endsWith(".svg") ||
    url.pathname.endsWith(".ico")
  ) {
    e.respondWith(
      caches.open(CACHE).then(async cache => {
        const cached = await cache.match(e.request);
        if (cached) return cached;
        const res = await fetch(e.request);
        if (res.ok) cache.put(e.request, res.clone());
        return res;
      })
    );
    return;
  }

  /* --- HTML / navigation: Network-first, fall back to cache --- */
  e.respondWith(
    fetch(e.request)
      .then(res => {
        if (res.ok) {
          const clone = res.clone();
          caches.open(CACHE).then(c => c.put(e.request, clone));
        }
        return res;
      })
      .catch(() => caches.match(e.request))
  );
});
