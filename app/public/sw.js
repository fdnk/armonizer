// Guarda la versión completa al instalarse: después la app abre y suena sin conexión.
const CACHE = "armonizer-__VERSION__";
const ARCHIVOS = [/* ARCHIVOS */];
self.addEventListener("install", (e) => e.waitUntil((async () => {
  const c = await caches.open(CACHE);
  await c.addAll(ARCHIVOS.map((a) => new Request(a, { cache: "reload" })));
  await self.skipWaiting();
})()));
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if ((k.startsWith("armonizer-") || k === "prototipo-audio-v1") && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin || u.pathname.includes("/prototipo/")) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    // La página se busca primero en la red, para recibir versiones nuevas; el resto ya tiene nombre propio por versión.
    if (e.request.mode === "navigate") { try { return await fetch(e.request, { cache: "no-cache" }); } catch { return (await c.match(u.origin + u.pathname)) ?? (await c.match("./")) ?? Response.error(); } }
    return (await c.match(u.origin + u.pathname)) ?? fetch(e.request);
  })());
});
