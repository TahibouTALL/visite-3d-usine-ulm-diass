// Petits détails crédibles : enrouleurs et flexibles d'air jaunes, servantes rouges, poubelles de tri,
// affiches de sécurité, tableau de suivi de production, horloge, drapeau du Sénégal.
import * as THREE from 'three';
import { M, textMaterial } from './materials.js';
import { P, boxAt, box, cyl, rod, addCollider, makePickable, plane } from './util.js';
import * as TD from './textures_details.js';

const hoseMat = () => new THREE.MeshStandardMaterial({ color: 0xf2c21b, roughness: 0.45 });

// Flexible spiralé suspendu (air comprimé)
function coiledHose(parent, x, y, top, bottom, mat) {
  const pts = []; const turns = 9;
  for (let i = 0; i <= turns * 16; i++) {
    const a = (i / 16) * Math.PI * 2, k = i / (turns * 16);
    pts.push(new THREE.Vector3(x + Math.cos(a) * 0.06, top - (top - bottom) * k, -y + Math.sin(a) * 0.06));
  }
  const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), turns * 16, 0.008, 5, false);
  const m = new THREE.Mesh(g, mat); m.castShadow = true; parent.add(m);
  // coupleur rapide
  cyl(parent, 0.018, 0.08, x, bottom - 0.04, -y, M.galva, 10);
  return m;
}

function reel(parent, x, y, z, ry, mat) {
  const g = new THREE.Group(); g.position.copy(P(x, y, z)); g.rotation.y = ry; parent.add(g);
  const drum = cyl(g, 0.24, 0.16, 0, 0, 0.12, mat, 24); drum.rotation.x = Math.PI / 2;
  const core = cyl(g, 0.12, 0.17, 0, 0, 0.12, M.darkGrey, 16); core.rotation.x = Math.PI / 2;
  box(g, 0.08, 0.3, 0.04, 0, 0, 0.02, M.darkGrey);
  return g;
}

function servante(parent, x, y, ry = 0) {
  const g = new THREE.Group(); g.position.copy(P(x, y, 0)); g.rotation.y = ry; parent.add(g);
  const red = new THREE.MeshStandardMaterial({ color: 0xb3171b, roughness: 0.35, metalness: 0.35 });
  box(g, 0.72, 0.82, 0.48, 0, 0.55, 0, red);
  for (let i = 0; i < 6; i++) { box(g, 0.66, 0.008, 0.005, 0, 0.22 + i * 0.13, 0.243, M.black, false); box(g, 0.3, 0.018, 0.02, 0, 0.27 + i * 0.13, 0.25, M.galva, false); }
  box(g, 0.74, 0.03, 0.5, 0, 0.975, 0, M.black);
  rod(g, new THREE.Vector3(-0.38, 0.85, -0.2), new THREE.Vector3(-0.38, 0.85, 0.2), 0.012, M.galva, 8);
  for (const [dx, dz] of [[-0.3, -0.18], [0.3, -0.18], [-0.3, 0.18], [0.3, 0.18]]) { const w = cyl(g, 0.05, 0.035, dx, 0.06, dz, M.rubber, 12); w.rotation.z = Math.PI / 2; }
  // quelques outils sur le plateau
  box(g, 0.25, 0.03, 0.04, -0.15, 1.0, 0.05, M.galva); box(g, 0.05, 0.04, 0.18, 0.18, 1.01, -0.08, M.darkGrey);
  return g;
}

function bins(parent, x, y, ry = 0) {
  const g = new THREE.Group(); g.position.copy(P(x, y, 0)); g.rotation.y = ry; parent.add(g);
  const cols = [[0xf2c21b, 'Emballages'], [0x1f5fae, 'Papier'], [0x5a5f63, 'Métaux'], [0x3a7d44, 'Copeaux alu']];
  cols.forEach(([c, label], i) => {
    const mat = new THREE.MeshStandardMaterial({ color: c, roughness: 0.6 });
    const b = cyl(g, 0.21, 0.72, (i - 1.5) * 0.46, 0.36, 0, mat, 20);
    const lid = cyl(g, 0.225, 0.04, (i - 1.5) * 0.46, 0.74, 0, mat, 20);
  });
  return g;
}

export function buildDetails(root, data, bal) {
  const g = new THREE.Group(); g.name = 'details'; root.add(g);
  const yellow = hoseMat();
  // enrouleurs d'air comprimé et flexibles spiralés aux postes (descentes du réseau)
  for (const x of [10, 14, 18, 22, 26]) { reel(g, x + 0.35, 29.7, 2.3, Math.PI, yellow); coiledHose(g, x + 0.35, 29.55, 2.1, 1.0, yellow); }
  for (const x of [10, 13, 18, 22, 25]) { reel(g, x + 0.35, 0.3, 2.3, 0, yellow); coiledHose(g, x + 0.35, 0.45, 2.1, 1.0, yellow); }
  // flexibles descendant du chemin de câbles vers les bâtis d'aile et le fuselage
  for (const [x, y] of [[12, 21.2], [12, 26.1], [21, 3.0], [23.5, 6.6], [41.5, 16.8]]) {
    rod(g, P(x, y, 6.3), P(x, y, 2.6), 0.012, yellow, 6, false);
    coiledHose(g, x, y, 2.6, 1.35, yellow);
  }
  // servantes à outils rouges
  for (const [x, y, ry] of [[15.0, 25.6, 0], [15.0, 21.0, Math.PI], [26.6, 8.6, 0], [16.2, 6.2, Math.PI / 2], [36.4, 7.4, 0], [43.6, 10.2, -Math.PI / 2]]) {
    const s = servante(g, x, y, ry); addCollider(x - 0.4, y - 0.4, 0.8, 0.8);
    makePickable(s, { title: 'Servante d’atelier', subtitle: 'Outillage du poste', code: 'OP', tasks: [], safety: 'Outillage contrôlé et étiqueté ; clés dynamométriques étalonnées.' });
  }
  // poubelles de tri sélectif
  for (const [x, y, ry] of [[14.8, 9.5, 0], [27.2, 9.6, 0], [20.8, 20.4, Math.PI], [36.4, 20.6, Math.PI]]) { bins(g, x, y, ry); addCollider(x - 1, y - 0.3, 2, 0.6); }
  // affiches de sécurité
  const posters = [['epi', 18.5, 29.88, Math.PI], ['bruit', 20.2, 29.88, Math.PI], ['ligne', 15.2, 0.12, 0], ['epi', 26.6, 0.12, 0], ['bruit', 6.2, 0.12, 0], ['atex', 39.5, 19.82, 0]];
  for (const [k, x, y, ry] of posters) plane(g, 0.6, 0.85, textMaterial(TD.posterTexture(k)), x, 1.65, -y, ry);
  // tableau de suivi de production (tableau blanc mobile)
  const bd = new THREE.Group(); bd.position.copy(P(17.4, 20.35, 0)); bd.rotation.y = 0; g.add(bd);
  const bm = new THREE.MeshStandardMaterial({ map: TD.boardTexture(bal), roughness: 0.35 });
  const face = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 1.0), bm); face.position.set(0, 1.45, 0.03); bd.add(face);
  box(bd, 2.06, 1.06, 0.04, 0, 1.45, 0, M.galva);
  for (const sx of [-0.95, 0.95]) { rod(bd, new THREE.Vector3(sx, 0, 0), new THREE.Vector3(sx, 2.0, 0), 0.02, M.galva, 8); box(bd, 0.05, 0.03, 0.6, sx, 0.05, 0, M.galva); }
  box(bd, 1.9, 0.03, 0.06, 0, 0.92, 0.05, M.galva);
  addCollider(16.3, 20.0, 2.2, 0.7);
  makePickable(bd, { title: 'Tableau de suivi de production', subtitle: 'Management visuel de la ligne pulsée', code: 'A', tasks: [], safety: '', extra: `Charge par poste issue de l'équilibrage : ${bal.stations.map(s => s.poste + ' ' + String(s.charge_pct).replace('.', ',') + ' %').join(' · ')}.` });
  // horloges murales
  const clockMat = new THREE.MeshStandardMaterial({ map: TD.clockTexture(), roughness: 0.3 });
  // le cadran regarde l'intérieur du hall (mur sud : vers le nord ; mur nord : vers le sud) ; le boîtier noir reste
  // derrière le cadran (auparavant, le cadran tournait le dos à la salle et l'on ne voyait qu'un disque noir)
  for (const [x, y, ry] of [[25, 0.12, Math.PI], [25, 29.88, 0]]) {
    const c = new THREE.Mesh(new THREE.CircleGeometry(0.3, 32), clockMat); c.position.copy(P(x, y, 4.3)); c.rotation.y = ry; g.add(c);
    const rim = cyl(g, 0.32, 0.05, x, 4.3, -y, M.black, 32); rim.rotation.x = Math.PI / 2; rim.position.z += ry ? 0.03 : -0.03;
  }
  // drapeau du Sénégal sur la table de réunion (bureaux B2)
  const flag = new THREE.Group(); flag.position.copy(P(48.4, 26.0, 0.76)); g.add(flag);
  rod(flag, new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0.45, 0), 0.006, M.galva, 6);
  cyl(flag, 0.04, 0.015, 0, 0.008, 0, M.black, 16);
  const fm = new THREE.MeshStandardMaterial({ map: TD.senegalFlagTexture(), side: THREE.DoubleSide, roughness: 0.8 });
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.16, 6, 1), fm);
  const fp = fl.geometry.attributes.position; for (let i = 0; i < fp.count; i++) fp.setZ(i, Math.sin((fp.getX(i) + 0.12) * 14) * 0.012);
  fl.geometry.computeVertexNormals(); fl.position.set(0.12, 0.37, 0); flag.add(fl);
  return g;
}
