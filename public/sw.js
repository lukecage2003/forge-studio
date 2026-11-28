/*
 * Forge offline worker. It never changes how a publication is picked up:
 * - the page itself (index.html) and version.json always come from the network
 *   when there is one; the cached page is used only when the network fails;
 * - hashed files (assets/*-hash.js) never change, so they are served from the cache
 *   (an open tab keeps its files even after a publication removed them);
 * - libraries and models from the CDNs Forge uses are versioned URLs: cached once.
 * Hugging Face models are left to transformers.js, which keeps its own cache.
 */
const SHELL = 'forge-shell-v1';
const FILES = 'forge-files-v1';
const CDN = 'forge-cdn-v1';
const KEEP = [SHELL, FILES, CDN];
const CDN_HOSTS = ['cdn.jsdelivr.net', 'storage.googleapis.com', 'tessdata.projectnaptha.com'];
const MAX_FILES = 600;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('forge-') && !KEEP.includes(k)) await caches.delete(k);
    await self.clients.claim();
  })());
});

async function put(cacheName, req, res) {
  if (!res || !res.ok) return;
  const c = await caches.open(cacheName);
  await c.put(req, res);
  if (cacheName !== FILES) return;
  // oldest hashed files go first once there are many (a file of a version from months ago)
  const keys = await c.keys();
  for (let i = 0; i < keys.length - MAX_FILES; i++) await c.delete(keys[i]);
}

async function networkFirst(req, cacheName) {
  try {
    const res = await fetch(req);
    if (res.ok) await put(cacheName, req, res.clone());
    return res;
  } catch (err) {
    const hit = await caches.match(req, { ignoreSearch: true }) || (req.mode === 'navigate' ? await caches.match(new URL('./', self.registration.scope).href) : null);
    if (hit) return hit;
    throw err;
  }
}

async function cacheFirst(req, cacheName) {
  const hit = await caches.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  await put(cacheName, req, res.clone());
  return res;
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) {
    if (!url.pathname.startsWith(new URL(self.registration.scope).pathname)) return;
    if (url.pathname.endsWith('/version.json') || url.pathname.endsWith('/sw.js')) return; // always the network
    if (req.mode === 'navigate' || url.pathname.endsWith('/') || url.pathname.endsWith('/index.html')) { e.respondWith(networkFirst(req, SHELL)); return; }
    if (/\/assets\/.+-[\w-]{6,}\.\w+$/.test(url.pathname) || url.pathname.includes('/models/')) { e.respondWith(cacheFirst(req, FILES)); return; }
    e.respondWith(networkFirst(req, SHELL)); // icons, manifest, fonts without hash
    return;
  }
  if (CDN_HOSTS.includes(url.hostname)) e.respondWith(cacheFirst(req, CDN));
});

// the page asks for every file of this version (build manifest) to be stored ahead of time
self.addEventListener('message', (e) => {
  if (e.data?.type !== 'precache') return;
  const urls = e.data.urls || [];
  e.waitUntil((async () => {
    let done = 0, failed = 0;
    for (const u of urls) {
      try { const req = new Request(u); if (!(await caches.match(req))) await put(u.includes('/assets/') ? FILES : SHELL, req, await fetch(req)); done++; }
      catch { failed++; }
    }
    e.source?.postMessage({ type: 'precached', done, failed });
  })());
});
