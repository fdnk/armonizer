// Caché para uso sin conexión. Agrega COOP/COEP para que el navegador permita medir memoria.
const CACHE = "prototipo-audio-v1";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
const aislar = (r) => {
  if (!r || r.type === "opaque" || r.status === 0) return r;
  const h = new Headers(r.headers);
  h.set("Cross-Origin-Opener-Policy", "same-origin");
  h.set("Cross-Origin-Embedder-Policy", "require-corp");
  h.set("Cross-Origin-Resource-Policy", "same-origin");
  return new Response(r.body, { status: r.status, statusText: r.statusText, headers: h });
};
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const clave = u.origin + u.pathname; // los parámetros no cambian el contenido
    // Los bancos no cambian: primero caché. El resto: primero red, así se ven las versiones nuevas.
    if (u.pathname.includes("/bancos/")) {
      const g = await c.match(clave);
      if (g) return aislar(g);
    }
    try {
      const r = await fetch(e.request);
      if (r.ok) e.waitUntil(c.put(clave, r.clone()));
      return aislar(r);
    } catch (err) {
      const g = await c.match(clave);
      if (g) return aislar(g);
      throw err;
    }
  })());
});
