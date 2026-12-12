/* index.html/manifest/Navigationen network-first mit no-store, Icons cache-first.
   Bei JEDER Auslieferung CACHE_NAME hochzählen. */
const CACHE_NAME = 'campingbuch-v1';
const CORE = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png'];

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE_NAME).then(c => c.addAll(CORE)).catch(() => {}));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
/* Navigationen per URL holen; Safari verweigert umgeleitete Antworten: neu verpacken. */
function freshFetch(url) {
  return fetch(url, { cache: 'no-store', credentials: 'same-origin' }).then(res =>
    res.redirected ? res.blob().then(b => new Response(b, { status: res.status, statusText: res.statusText, headers: res.headers })) : res);
}
function timeout(ms) { return new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms)); }

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (/\.png$/i.test(url.pathname)) {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
      if (res.ok) { const cp = res.clone(); caches.open(CACHE_NAME).then(c => c.put(req, cp)); }
      return res;
    })));
    return;
  }
  e.respondWith(
    Promise.race([freshFetch(url.href), timeout(4000)])
      .then(res => { if (res && res.ok) { const cp = res.clone(); caches.open(CACHE_NAME).then(c => c.put(req, cp)); } return res; })
      .catch(() => caches.match(req).then(hit => hit || (req.mode === 'navigate'
          ? caches.match('./index.html').then(r => r || caches.match('./')) : Response.error()))
        .then(r => r || Response.error()))
  );
});
