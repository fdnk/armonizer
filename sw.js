// Guarda la versión completa al instalarse: después la app abre y suena sin conexión.
const CACHE = "armonizer-ab572de0e869";
const ARCHIVOS = ["./","LICENCIA-spessasynth.txt","LICENCIAS.txt","assets/MotorWeb-DFMRjhdp.js","assets/index-Dqt2qkz7.js","assets/index-fTtnXtwE.css","assets/instrument-sans-latin-ext-wght-normal-8NMZjYNS.woff2","assets/instrument-sans-latin-wght-normal-C3if3YWj.woff2","bancos/generaluser/LICENCIA.txt","bancos/generaluser/lead.sf3","bancos/generaluser/organo.sf3","bancos/generaluser/pad.sf3","bancos/generaluser/piano.sf3","icono-192.png","icono-512.png","icono.svg","index.html","manifest.webmanifest","spessasynth_processor.min.js"];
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
