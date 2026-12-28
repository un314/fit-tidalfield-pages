const CACHE = 'liftlog-v10';
const CORE = [
  './',
  './index.html',
  './manifest.webmanifest?v=4',
  './favicon.svg?v=4',
  './icons/icon-192.png?v=4',
  './icons/icon-512.png?v=4',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await cache.addAll(CORE);
      try {
        const html = await (await fetch('./index.html')).text();
        const assets = Array.from(html.matchAll(/(?:src|href)="(\.\/assets\/[^"]+)"/g)).map((m) => m[1]);
        if (assets.length) await cache.addAll(assets);
      } catch (err) {
        // 首次安装时拿不到资源清单也没关系，后续运行时会补缓存
      }
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // API 与视频分段请求直接走网络，不进缓存
  if (url.pathname.startsWith('/api/') || url.pathname.includes('/demo-pose/')) return;
  // 带 Range 头的视频分段请求交给浏览器原生处理，避免缓存 206 分段响应导致播放异常
  if (req.headers.has('range')) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const fresh = await fetch(req);
          const cache = await caches.open(CACHE);
          cache.put('./index.html', fresh.clone());
          return fresh;
        } catch (err) {
          const cache = await caches.open(CACHE);
          return (await cache.match('./index.html')) || (await cache.match('./')) || Response.error();
        }
      })(),
    );
    return;
  }

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const hit = await cache.match(req);
      if (hit) return hit;
      try {
        const fresh = await fetch(req);
        // 只缓存完整的 200 响应，绝不缓存 206 分段响应
        if (fresh && fresh.ok && fresh.status === 200) cache.put(req, fresh.clone());
        return fresh;
      } catch (err) {
        return Response.error();
      }
    })(),
  );
});
