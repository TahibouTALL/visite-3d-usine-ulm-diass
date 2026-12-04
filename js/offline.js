// Hors ligne : enregistrement du service worker et petit indicateur « Disponible hors ligne ».
const badge = () => document.getElementById('offline-badge');
let shown = false;
function showBadge(text) {
  const b = badge(); if (!b || shown) return; shown = true;
  if (text) b.textContent = text;
  b.classList.remove('hidden', 'fade');
  setTimeout(() => b.classList.add('fade'), 5000);
  setTimeout(() => b.classList.add('hidden'), 5700);
}
export function initOffline() {
  if (!('serviceWorker' in navigator) || !/^https:|^http:\/\/(localhost|127\.0\.0\.1)/.test(location.origin)) return;
  navigator.serviceWorker.addEventListener('message', (e) => {
    const d = e.data || {};
    if (d.type === 'precache-done' || (d.type === 'status' && d.complete)) showBadge(navigator.onLine ? 'Disponible hors ligne' : 'Mode hors ligne');
  });
  navigator.serviceWorker.register('sw.js').then(reg => {
    const ask = () => { const w = navigator.serviceWorker.controller || reg.active; if (w) w.postMessage({ type: 'status' }); };
    if (navigator.serviceWorker.controller) ask();
    else navigator.serviceWorker.ready.then(ask);
    // nouvelle version prête : elle s'active seule (skipWaiting) et sera utilisée au prochain chargement
  }).catch(e => console.warn('Service worker non enregistré', e));
}
