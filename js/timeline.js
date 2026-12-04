// Visite guidée automatique : trajectoire de caméra cinématographique déterministe et sous-titres.
// Utilisée par ?tour=auto (lecture en temps réel) et ?tour=auto&capture=1 (rendu image par image).
// Les plans sont des travellings (position et cible interpolées par Catmull-Rom, accélérations douces).
import * as THREE from 'three';
import { P } from './util.js';
import { tourSteps, DATA } from './data.js';

const smoother = (s) => s * s * s * (s * (s * 6 - 15) + 10);

// Plans par étape : a = début du travelling, b = fin, t = cible ; via = points de passage avant l'arrivée
const SHOTS = [
  { a: [-7.5, 12.6, 1.7], b: [-4.6, 16.6, 1.8], ta: [4, 14.2, 1.2], tb: [4, 15.6, 1.3] },                               // réception
  { a: [8.8, 17.2, 1.9], b: [8.3, 19.3, 1.75], ta: [3, 24.5, 1.4], tb: [2.6, 26, 1.5] },                                 // magasin
  { a: [7.0, 11.8, 1.55], b: [5.4, 12.0, 1.6], ta: [3.2, 4.9, 1.15], tb: [3.4, 4.6, 1.1] },                              // kitting
  { via: [[8.3, 9.4, 1.8], [8.4, 2.4, 1.5]], a: [9.6, 0.95, 1.35], b: [11.7, 1.05, 1.45], ta: [10.5, 3.8, 1.35], tb: [10.4, 3.9, 1.3] }, // empennage
  { via: [[13.6, 9.6, 1.9]], a: [12.9, 19.4, 1.3], b: [15.2, 19.9, 1.5], ta: [11.3, 22.4, 1.25], tb: [11.8, 23.4, 1.15] },   // ailes
  { a: [24.3, 8.0, 1.55], b: [24.9, 6.9, 1.5], ta: [21.2, 4.6, 1.25], tb: [21.6, 4.3, 1.2] },                            // fuselage
  { a: [26.5, 24.9, 1.5], b: [26.7, 22.4, 1.55], ta: [23.8, 23.0, 1.3], tb: [23.7, 23.4, 1.3] },                           // QC2
  { via: [[28.0, 18.8, 1.8]], a: [33.4, 17.6, 2.0], b: [33.4, 18.7, 1.8], ta: [33.2, 26, 1.3], tb: [32.8, 26, 1.3] },     // peinture
  { a: [36.6, 10.3, 1.25], b: [35.8, 12.1, 1.5], ta: [40.4, 14, 1.4], tb: [41.2, 14.2, 1.3] },                           // jonction
  { via: [[41.0, 8.6, 1.9], [47.0, 10.6, 2.1], [52.5, 15.5, 2.0]], a: [61.5, 15, 2.0], b: [63.5, 17.5, 2.3], ta: [55.4, 25, 1.3], tb: [55.4, 25, 1.2] } // sortie
];

export function buildTimeline() {
  const st = tourSteps();
  const b = DATA.bal;
  const K = [];      // { t, pos, tgt, stop }
  const SUB = [];
  const HOLD = 5.4, MOVE = 3.0;

  // Plan large d'ouverture : descente vers la porte ouest
  K.push({ t: 0, pos: [-58, -6, 24], tgt: [10, 15, 2], stop: true });
  K.push({ t: 5, pos: [-32, 8, 8], tgt: [4, 15, 2], stop: false });
  SUB.push({ t0: 0.4, t1: 7.6, kind: 'card', title: 'FAL-ZESID', text: `Assemblage final du Zenith STOL CH 750, ${b.target} avions légers de catégorie ULM par an, sur une ligne pulsée où tous les avions avancent d'un poste chaque semaine, avec ${b.n_ops} opérateurs directs. Zone économique spéciale de Diass, Sénégal.` });
  let t = 9;

  st.forEach((s, i) => {
    const sh = SHOTS[i];
    if (sh.via) sh.via.forEach((v, k) => K.push({ t: t - MOVE + (k + 1) * MOVE / (sh.via.length + 1), pos: v, tgt: k === sh.via.length - 1 ? sh.ta : null, stop: false }));
    K.push({ t, pos: sh.a, tgt: sh.ta, stop: true });
    K.push({ t: t + HOLD, pos: sh.b, tgt: sh.tb, stop: true });
    SUB.push({ t0: t - 0.6, t1: t + HOLD + 1.0, kind: 'step', index: i + 1, title: s.title, text: s.text });
    t += HOLD + MOVE;
  });
  // les cibles manquantes des points de passage : interpolées entre voisins
  for (let i = 0; i < K.length; i++) if (!K[i].tgt) {
    let j = i + 1; while (!K[j].tgt) j++;
    const a = K[i - 1].tgt, c = K[j].tgt, k = (i - (i - 1)) / (j - (i - 1));
    K[i].tgt = a.map((v, n) => v + (c[n] - v) * k);
  }
  // Plan large final : vue aérienne avec le titre
  K.push({ t: t + 0.5, pos: [80, 34, 14], tgt: [40, 15, 3], stop: false });
  t += 4;
  K.push({ t, pos: [95, -40, 50], tgt: [25, 15, 0], stop: true });
  K.push({ t: t + 9, pos: [74, -56, 62], tgt: [25, 15, 0], stop: true });
  SUB.push({ t0: t - 1, t1: t + 9, kind: 'card', title: 'FAL-ZESID', text: `Hall de ${DATA.zones.hall.L} × ${DATA.zones.hall.l} × ${DATA.zones.hall.h} m. La ligne livre 1 avion par semaine : ${Math.round(b.hours_year / b.cycle)} créneaux par an, dont ${b.target} pour l'objectif et ${Math.round(b.hours_year / b.cycle) - b.target} de réserve. Visite 3D réalisée à partir du plan masse du projet.` });
  const total = t + 9;

  const pos = new THREE.CatmullRomCurve3(K.map(k => P(...k.pos)), false, 'centripetal');
  const tgt = new THREE.CatmullRomCurve3(K.map(k => P(...k.tgt)), false, 'centripetal');
  const stops = K.map((k, i) => ({ i, t: k.t, stop: k.stop })).filter(k => k.stop);
  const n = K.length - 1;
  const tmp = new THREE.Vector3();

  // place la caméra à l'instant t et renvoie la distance de mise au point
  function cameraAt(time, camera) {
    time = Math.max(0, Math.min(total, time));
    let a = stops[0], c = stops[stops.length - 1];
    for (let j = 0; j < stops.length - 1; j++) if (time >= stops[j].t && time <= stops[j + 1].t) { a = stops[j]; c = stops[j + 1]; break; }
    let u;
    if (time >= c.t) u = c.i; else {
      const s = (time - a.t) / Math.max(1e-6, c.t - a.t);
      const hold = c.i - a.i === 1 && K[a.i].stop && K[c.i].stop && (c.t - a.t) > 5; // travelling lent pendant le commentaire
      u = a.i + (hold ? (0.15 * s + 0.85 * smoother(s)) : smoother(Math.min(1, Math.max(0, s)))) * (c.i - a.i);
    }
    camera.position.copy(pos.getPoint(u / n));
    tgt.getPoint(u / n, tmp);
    camera.lookAt(tmp);
    return camera.position.distanceTo(tmp);
  }
  function subtitleAt(time) { return SUB.find(s => time >= s.t0 && time <= s.t1) || null; }
  return { total, cameraAt, subtitleAt, count: st.length };
}
