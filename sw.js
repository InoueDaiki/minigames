// ゲームを追加・更新したら VERSION を上げると、利用者側のキャッシュが更新されます
const VERSION = 'v2';
const CACHE = `minigames-${VERSION}`;
const CORE = ['./', 'index.html', 'games.json', 'manifest.webmanifest', 'ds.css',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(CORE);
    // games.json に載っているゲームを全部オフライン用に先読み
    const games = await (await fetch('games.json', { cache: 'no-cache' })).json();
    for (const g of games) {
      const files = g.files || ['index.html'];
      await cache.addAll(files.map((f) => g.path + f));
    }
    self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

// キャッシュ優先 + 裏で更新（次回起動で反映）
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    let hit = await cache.match(e.request, { ignoreSearch: true });
    if (!hit && e.request.mode === 'navigate') {
      const u = new URL(e.request.url);
      if (u.pathname.endsWith('/')) hit = await cache.match(u.pathname + 'index.html');
    }
    const net = fetch(e.request).then((r) => {
      if (r.ok && new URL(e.request.url).origin === location.origin) cache.put(e.request, r.clone());
      return r;
    }).catch(() => null);
    return hit || (await net) || new Response('offline', { status: 503 });
  })());
});
