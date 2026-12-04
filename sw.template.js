// Service worker : précache complet à la première visite, puis « cache d'abord » avec mise à jour en arrière-plan.
// Ce fichier est généré par tools/build_sw.py (version = empreinte du contenu du site).
const VERSION = '__VERSION__';
const CACHE = 'falzesid-' + VERSION;
const FILES = __FILES__;
const DONE_KEY = './__precache-complete';

async function broadcast(msg) {
  for (const c of await self.clients.matchAll({ includeUncontrolled: true })) c.postMessage(msg);
}

// Précache complet : à l'installation, puis de nouveau si le cache a été vidé (pression de stockage, nettoyage)
async function precache() {
  const cache = await caches.open(CACHE);
  let n = 0;
  // 6 téléchargements en parallèle ; cache: 'reload' évite de remplir le cache avec une copie HTTP périmée
  const queue = FILES.slice();
  const worker = async () => {
    while (queue.length) {
      const f = queue.shift();
      const res = await fetch(new Request(f, { cache: 'reload' }));
      if (!res.ok) throw new Error(f + ' : ' + res.status);
      await cache.put(f, res);
      broadcast({ type: 'precache-progress', done: ++n, total: FILES.length });
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  await cache.put(DONE_KEY, new Response('ok'));
  broadcast({ type: 'precache-done', version: VERSION });
}
let repairing = null;

self.addEventListener('install', (event) => {
  event.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('falzesid-') && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (!event.data || event.data.type !== 'status') return;
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const complete = !!(await cache.match(DONE_KEY));
    if (event.source) event.source.postMessage({ type: 'status', complete, version: VERSION });
    // cache incomplet ou vidé sans changement de version : le précache est relancé (une seule fois à la fois) ;
    // hors ligne, il échoue sans bruit et sera retenté à la visite suivante
    if (!complete && !repairing) repairing = precache().catch(() => null).finally(() => { repairing = null; });
    if (repairing) await repairing;
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    // les paramètres (?tour=auto…) n'ont pas d'incidence sur le fichier servi
    const key = req.mode === 'navigate' ? './' : new Request(url.origin + url.pathname);
    const hit = await cache.match(key, { ignoreSearch: true });
    // mise à jour en arrière-plan (hors ligne : échec silencieux)
    const refresh = fetch(req.mode === 'navigate' ? new Request('./', { cache: 'no-cache' }) : new Request(req.url, { cache: 'no-cache' }))
      .then(async (res) => { if (res && res.ok && res.type === 'basic') await cache.put(key, res.clone()); return res; })
      .catch(() => null);
    if (hit) { event.waitUntil(refresh); return hit; }
    const res = await refresh;
    return res || new Response('Hors ligne', { status: 503, statusText: 'Hors ligne' });
  })());
});
