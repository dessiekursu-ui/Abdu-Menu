const CACHE = "al-risala-v2";
const PRECACHE = [
  "/",
  "/garson",
  "/admin",
  "/logo.png",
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
  "/images/limonata.webp"
];

self.addEventListener("install", e => {
  e.waitUntil(
    caches.open(CACHE).then(c => c.addAll(PRECACHE)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (url.pathname.startsWith("/api")) return;
  if (e.request.method !== "GET") return;
  e.respondWith(
    caches.match(e.request).then(cached => {
      const network = fetch(e.request).then(res => {
        if (res.ok && res.status < 400) {
          const clone = res.clone();
          caches.open(CACHE).then(c => c.put(e.request, clone));
        }
        return res;
      }).catch(() => cached);
      return cached || network;
    })
  );
});
