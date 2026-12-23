/*
 * Forge: keeps the local AI models (and the libraries that run them) on this
 * computer, so the tools work offline once they have been downloaded.
 *
 * Only model and library files are handled here: the app's own pages and
 * scripts are never cached by this worker, so a new publication of Forge is
 * always picked up as before. Cache first: a file is fetched once, then read
 * from the cache. Hugging Face files are left to transformers.js, which keeps
 * them in its own cache already.
 */
const CACHE = 'forge-models-v1';

const HOSTS = ['cdn.jsdelivr.net', 'storage.googleapis.com', 'tessdata.projectnaptha.com'];

function handled(req) {
  if (req.method !== 'GET' || req.headers.has('range')) return false;
  const u = new URL(req.url);
  if (u.origin === self.location.origin) return /\/(models|sfx)\/[^/]+$/.test(u.pathname);
  if (!HOSTS.includes(u.hostname)) return false;
  // only the model files on Google storage, never other buckets
  if (u.hostname === 'storage.googleapis.com') return u.pathname.startsWith('/mediapipe-models/');
  return true;
}

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

/*
 * Several processor cores for the local models: the browser only shares memory between threads in an
 * isolated page, and GitHub Pages can't send the header that asks for it. This worker adds it to Forge's
 * own page. « Document-Isolation-Policy » keeps the windows that opened Forge reachable (Encyclopédie);
 * a browser that does not know it ignores it, and Forge works on one core as before.
 */
async function isolated(req) {
  const res = await fetch(req);
  if (res.type !== 'basic' || !res.ok) return res;
  const h = new Headers(res.headers);
  h.set('Document-Isolation-Policy', 'isolate-and-credentialless');
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}

self.addEventListener('fetch', (e) => {
  if (e.request.mode === 'navigate' && new URL(e.request.url).origin === self.location.origin) { e.respondWith(isolated(e.request)); return; }
  if (!handled(e.request)) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    // scripts loaded by workers come as no-cors (opaque) answers: kept under their own key,
    // because an opaque answer can only serve another no-cors request
    // (the cache ignores #fragments, so the key carries a query mark)
    const noCors = e.request.mode === 'no-cors';
    const opaqueKey = e.request.url + (e.request.url.includes('?') ? '&' : '?') + 'forge-no-cors=1';
    const hit = (await cache.match(e.request.url)) || (noCors ? await cache.match(opaqueKey) : undefined);
    if (hit) return hit;
    const res = await fetch(e.request);
    if (res.ok || res.type === 'opaque') {
      try { await cache.put(res.type === 'opaque' ? opaqueKey : e.request.url, res.clone()); } catch { /* storage full: served, not kept */ }
    }
    return res;
  })());
});
