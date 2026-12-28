const CACHE = 'liftlog-v12';
const CORE = [
  './',
  './manifest.webmanifest?v=4',
  './favicon.svg?v=4',
  './icons/icon-192.png?v=4',
  './icons/icon-512.png?v=4',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await cache.addAll(CORE).catch(() => {});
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

  // API、后台控制台、机位大屏、视频分段请求一律直走网络，不经 SW 缓存
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/ops') ||
    url.pathname.startsWith('/gym') ||
    url.pathname.startsWith('/station') ||
    url.pathname.startsWith('/vision') ||
    url.pathname.includes('/demo-pose/')
  ) {
    return;
  }
  if (req.headers.has('range')) return;

  // 导航请求优先联网，避免发布更新后卡旧版 HTML
  if (req.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const fresh = await fetch(req, { cache: 'no-cache' });
          return fresh;
        } catch {
          const cache = await caches.open(CACHE);
          return (await cache.match('./')) || Response.error();
        }
      })(),
    );
    return;
  }

  // 仅对带内容哈希的 /assets/* 静态资源做 Cache-First
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE);
        const hit = await cache.match(req);
        if (hit) return hit;
        const fresh = await fetch(req);
        if (fresh && fresh.ok && fresh.status === 200) cache.put(req, fresh.clone());
        return fresh;
      })(),
    );
  }
});
