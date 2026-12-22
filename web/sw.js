// Met en cache uniquement la coquille de l'app. Aucune requête API/Supabase n'est jamais mise en cache.
const V = "jarvis-v9", SHELL = ["./", "index.html", "hud.js", "app.js", "manager.js", "screen.js", "improve.js", "style.css", "mobile.css", "mobile.js", "speech-shim.js", "config.js", "icon.svg", "manifest.webmanifest", "fx.js",
  "vendor/fonts/rajdhani-500.woff2", "vendor/fonts/rajdhani-700.woff2", "vendor/fonts/orbitron-500.woff2", "vendor/fonts/orbitron-700.woff2", "vendor/fonts/sharetech-400.woff2"];
self.addEventListener("install", (e) => e.waitUntil(caches.open(V).then((c) => c.addAll(SHELL))));
self.addEventListener("activate", (e) => e.waitUntil(
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V).map((k) => caches.delete(k))))));
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request).catch(() => caches.match(e.request)));
});
