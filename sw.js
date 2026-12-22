/* index.html/manifest/Navigationen network-first mit no-store, Icons cache-first.
   Bei JEDER Auslieferung CACHE_NAME hochzählen. */
const CACHE_NAME = 'campingbuch-v2';
const NET_WAIT = 1500;
const CORE = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png'];

/* Nur eine vollständig geladene Version darf die alte ablösen: schlägt addAll fehl, bleibt der bisherige Worker samt Cache aktiv. */
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE_NAME)
    .then(c => c.addAll(CORE.map(u => new Request(u, { cache: 'reload' }))))
    .then(() => self.skipWaiting())
    .catch(err => caches.delete(CACHE_NAME).then(() => { throw err; })));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
/* Navigationen per URL holen; Safari verweigert umgeleitete Antworten: neu verpacken. */
function freshFetch(url) {
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), 20000); /* hängende Anfragen beenden, sonst blockieren sie das nächste Update */
  return fetch(url, { cache: 'no-store', credentials: 'same-origin', signal: ac.signal }).finally(() => clearTimeout(t)).then(res =>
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
  /* Netz zuerst. Gibt es eine gespeicherte Version, wird höchstens NET_WAIT ms gewartet; Fehlerseiten des Servers werden nie angezeigt.
     Eine spätere Antwort aktualisiert den Cache trotzdem für den nächsten Start. */
  const net = freshFetch(url.href).then(async res => {
    if (!res.ok) throw new Error('HTTP ' + res.status);
    await (await caches.open(CACHE_NAME)).put(req, res.clone()); return res;
  });
  e.waitUntil(net.catch(() => {}));
  e.respondWith((async () => {
    const hit = await caches.match(req) || (req.mode === 'navigate' ? await caches.match('./index.html') || await caches.match('./') : null);
    try { return await (hit ? Promise.race([net, timeout(NET_WAIT)]) : net); }
    catch (err) { return hit || Response.error(); }
  })());
});
