/*
 * SynqAI service worker: makes the installed app's pages open quickly and
 * show a friendly "can't reach SynqAI" screen without internet. Account data
 * comes from /api/data and is never cached here.
 *
 * What it caches: the app's pages (the same HTML for everyone: nothing personal
 * is in them), and Next.js's static files.
 * What it never touches: /api/ (accounts, data and the relay). Keys and
 * messages pass straight to the network and are never stored here.
 */
const CACHE = "synqai-v5";
const PAGES = ["/", "/chat", "/setup", "/settings", "/dashboard", "/memory", "/leaderboard", "/privacy", "/login", "/signup", "/forgot-password", "/reset-password", "/verify-email"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => Promise.all(PAGES.map((p) => cache.add(p).catch(() => undefined)))),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return; // the relay: always the network, never cached

  // Pages: try the network first (so updates show), fall back to the saved copy offline.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok && response.type === "basic") {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(url.pathname, copy));
          }
          return response;
        })
        .catch(async () => (await caches.match(url.pathname)) ?? (await caches.match("/chat")) ?? Response.error()),
    );
    return;
  }

  // Built files have a content hash in their name, so a saved copy is always right.
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(
      caches.match(request).then(
        (hit) =>
          hit ??
          fetch(request).then((response) => {
            if (response.ok) {
              const copy = response.clone();
              caches.open(CACHE).then((cache) => cache.put(request, copy));
            }
            return response;
          }),
      ),
    );
  }
  // Everything else (page data for in-app navigation) goes to the network as usual.
});
