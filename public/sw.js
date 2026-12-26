const cacheName = "roomvision-demo-v2";
const rooms = ["living-room", "room-corner", "dining-room", "bedroom", "kitchen", "tv-unit"];
const demoFiles = rooms.flatMap((room) => ["before", "product", "after"].map((side) => `/demo/${room}-${side}.webp`));
const publicFiles = [
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-180.png",
  ...demoFiles,
];

async function warmDemo() {
  const cache = await caches.open(cacheName);
  const shell = await fetch("/", { cache: "reload" });
  if (!shell.ok) throw new Error("RoomVision app shell unavailable");
  const html = await shell.clone().text();
  const bundles = [...new Set(html.match(/\/_next\/static\/[^"'\s<>]+\.(?:css|js|woff2)\b/g) || [])];
  await cache.addAll([...publicFiles, ...bundles]);

  const stylesheets = bundles.filter((path) => path.endsWith(".css"));
  const fonts = await Promise.all(stylesheets.map(async (path) => {
    const css = await (await cache.match(path)).text();
    return (css.match(/(?:\/_next\/static\/media\/|\.\.\/media\/|\.\/)[-\w.~]+\.woff2/g) || [])
      .map((font) => new URL(font, new URL(path, self.location.origin)).pathname);
  }));
  await cache.addAll([...new Set(fonts.flat())]);
  await cache.put("/", shell);
}

self.addEventListener("install", (event) => {
  event.waitUntil(warmDemo().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith("roomvision-demo-") && key !== cacheName)
      .map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

async function loadPage(request) {
  const cache = await caches.open(cacheName);
  try {
    const response = await fetch(request);
    if (response.ok) await cache.put("/", response.clone());
    return response;
  } catch {
    return await cache.match("/") || Response.error();
  }
}

async function loadAsset(request) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) await cache.put(request, response.clone());
  return response;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (request.mode === "navigate" && url.pathname === "/") {
    event.respondWith(loadPage(request));
  } else if (url.pathname.startsWith("/_next/static/") || publicFiles.includes(url.pathname)) {
    event.respondWith(loadAsset(request));
  }
});
