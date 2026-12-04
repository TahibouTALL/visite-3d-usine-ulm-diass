// Service worker : précache complet à la première visite, puis « cache d'abord » avec mise à jour en arrière-plan.
// Ce fichier est généré par tools/build_sw.py (version = empreinte du contenu du site).
const VERSION = '38c08e56f9';
const CACHE = 'falzesid-' + VERSION;
const FILES = [
 "./",
 "favicon.ico",
 "index.html",
 "manifest.webmanifest",
 "assets/data/balancing.json",
 "assets/data/zones.json",
 "assets/mesh/wing_jig.bin",
 "assets/mesh/wing_jig_rot90.bin",
 "assets/personnages/manifest.json",
 "assets/personnages/ouvrier_quaternius.glb",
 "assets/tex/manifest.json",
 "assets/tex/t04465781_map.webp",
 "assets/tex/t04465781_normalMap.webp",
 "assets/tex/t05ca2a06.webp",
 "assets/tex/t1835093a_map.webp",
 "assets/tex/t1835093a_normalMap.webp",
 "assets/tex/t1ca06000_map.webp",
 "assets/tex/t1ca06000_normalMap.webp",
 "assets/tex/t1d073bae.webp",
 "assets/tex/t2ef0e06a.webp",
 "assets/tex/t46167b42.webp",
 "assets/tex/t494cf059_map.webp",
 "assets/tex/t494cf059_normalMap.webp",
 "assets/tex/t5dd0f8a6.webp",
 "assets/tex/t5efab564.webp",
 "assets/tex/t626229f7_map.webp",
 "assets/tex/t626229f7_normalMap.webp",
 "assets/tex/t70ec302d_map.webp",
 "assets/tex/t70ec302d_normalMap.webp",
 "assets/tex/t71328717.webp",
 "assets/tex/t750de997_map.webp",
 "assets/tex/t750de997_normalMap.webp",
 "assets/tex/t8b5e44d4_map.webp",
 "assets/tex/t8b5e44d4_normalMap.webp",
 "assets/tex/tb87967a3_map.webp",
 "assets/tex/tb87967a3_normalMap.webp",
 "assets/tex/tbc302769_map.webp",
 "assets/tex/tbc302769_normalMap.webp",
 "assets/tex/tcbc4ea9f.webp",
 "assets/tex/td34fd86f_map.webp",
 "assets/tex/td34fd86f_normalMap.webp",
 "css/style.css",
 "icons/apple-touch-icon.png",
 "icons/favicon-32.png",
 "icons/icon-192.png",
 "icons/icon-512.png",
 "icons/icon-maskable-512.png",
 "icons/icon.svg",
 "js/aircraft.js",
 "js/characters.js",
 "js/data.js",
 "js/details.js",
 "js/effects.js",
 "js/factory.js",
 "js/hse.js",
 "js/main.js",
 "js/materials.js",
 "js/offline.js",
 "js/optimize.js",
 "js/postfx.js",
 "js/textures.js",
 "js/textures_details.js",
 "js/timeline.js",
 "js/ui.js",
 "js/util.js",
 "js/workers.js",
 "vendor/three/LICENSE",
 "vendor/three/three.module.min.js",
 "vendor/three/addons/controls/OrbitControls.js",
 "vendor/three/addons/controls/PointerLockControls.js",
 "vendor/three/addons/environments/RoomEnvironment.js",
 "vendor/three/addons/loaders/GLTFLoader.js",
 "vendor/three/addons/math/SimplexNoise.js",
 "vendor/three/addons/objects/Sky.js",
 "vendor/three/addons/postprocessing/BokehPass.js",
 "vendor/three/addons/postprocessing/EffectComposer.js",
 "vendor/three/addons/postprocessing/GTAOPass.js",
 "vendor/three/addons/postprocessing/MaskPass.js",
 "vendor/three/addons/postprocessing/OutputPass.js",
 "vendor/three/addons/postprocessing/Pass.js",
 "vendor/three/addons/postprocessing/RenderPass.js",
 "vendor/three/addons/postprocessing/ShaderPass.js",
 "vendor/three/addons/postprocessing/UnrealBloomPass.js",
 "vendor/three/addons/shaders/BokehShader.js",
 "vendor/three/addons/shaders/CopyShader.js",
 "vendor/three/addons/shaders/GTAOShader.js",
 "vendor/three/addons/shaders/LuminosityHighPassShader.js",
 "vendor/three/addons/shaders/OutputShader.js",
 "vendor/three/addons/shaders/PoissonDenoiseShader.js",
 "vendor/three/addons/utils/BufferGeometryUtils.js",
 "vendor/three/addons/utils/SkeletonUtils.js"
];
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
