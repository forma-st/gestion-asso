// Service worker : pointage des présences et espace adhérent utilisables sans réseau.
const CACHE = "asso-v2"; // à changer quand la stratégie de cache change : purge l'ancien cache
const SHELL = ["/pointage", "/espace"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(SHELL.map((u) => c.add(u).catch(() => null)))));
  self.skipWaiting();
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))));
  self.clients.claim();
});

const networkFirst = async (req) => {
  const c = await caches.open(CACHE);
  try {
    const res = await fetch(req);
    if (res.ok && res.type === "basic") c.put(req, res.clone());
    return res;
  } catch {
    const hit = await c.match(req, { ignoreSearch: req.mode === "navigate" });
    if (hit) return hit;
    throw new Error("offline");
  }
};
const cacheFirst = async (req) => {
  const c = await caches.open(CACHE);
  const hit = await c.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) c.put(req, res.clone());
  return res;
};

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  if (url.pathname.startsWith("/_next/static/") || url.pathname === "/icon.svg") return e.respondWith(cacheFirst(e.request));
  // le logo peut changer (dépôt dans les réglages) : réseau d'abord, cache seulement hors ligne
  if (url.pathname.startsWith("/api/logo")) return e.respondWith(networkFirst(e.request));
  if (e.request.mode === "navigate" && SHELL.some((p) => url.pathname === p)) return e.respondWith(networkFirst(e.request));
  if (url.pathname === "/api/pointage/data" || url.pathname === "/api/espace/data") return e.respondWith(networkFirst(e.request));
});
