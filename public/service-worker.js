const IMAGE_CACHE = "cipher-image-cache-v1";
const MAX_IMAGE_AGE_MS = 24 * 60 * 60 * 1000;

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter((key) => key.startsWith("cipher-image-cache-") && key !== IMAGE_CACHE)
        .map((key) => caches.delete(key)),
    );
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (
    request.method !== "GET" ||
    url.origin !== self.location.origin ||
    request.destination !== "image" ||
    !url.pathname.startsWith("/assets/")
  ) return;

  const cachePromise = caches.open(IMAGE_CACHE).catch((error) => {
    console.error("Could not open the image cache", error);
    return null;
  });
  const cachedPromise = cachePromise.then((cache) => cache ? cache.match(request) : null);
  const refresh = cachedPromise.then(async (cached) => {
    const cachedAt = Number(cached?.headers.get("X-Cipher-Image-Cached-At") ?? 0);
    if (cached && Date.now() - cachedAt < MAX_IMAGE_AGE_MS) return undefined;

    const cache = await cachePromise;
    const response = await fetch(request);
    if (cache && response.ok && response.type === "basic") {
      try {
        const headers = new Headers(response.headers);
        headers.set("X-Cipher-Image-Cached-At", String(Date.now()));
        await cache.put(request, new Response(response.clone().body, {
          status: response.status,
          statusText: response.statusText,
          headers,
        }));
      } catch (error) {
        console.warn("Could not save an image to the cache", url.pathname, error);
      }
    }
    return response;
  });

  event.waitUntil(refresh.then(() => undefined).catch((error) => {
    console.warn("Could not refresh a cached image", url.pathname, error);
  }));
  event.respondWith(cachedPromise.then((cached) => cached ?? refresh));
});
