// Utilitaires : conversion plan -> monde, primitives, registre de collisions et d'objets cliquables.
import * as THREE from 'three';

// Repère du plan : x vers l'est (0..50), y vers le nord (0..30). Monde Three.js : X = x, Z = -y, Y = hauteur.
export const P = (x, y, h = 0) => new THREE.Vector3(x, h, -y);

export const colliders = [];   // AABB en coordonnées plan {x0,y0,x1,y1}
export const pickables = [];   // objets interactifs (userData.info)

export function addCollider(x, y, L, l) {
  colliders.push({ x0: Math.min(x, x + L), y0: Math.min(y, y + l), x1: Math.max(x, x + L), y1: Math.max(y, y + l) });
}

const boxGeoCache = new Map();
export function boxGeo(a, b, c) {
  const k = `${a.toFixed(3)}_${b.toFixed(3)}_${c.toFixed(3)}`;
  if (!boxGeoCache.has(k)) boxGeoCache.set(k, new THREE.BoxGeometry(a, b, c));
  return boxGeoCache.get(k);
}

// Boîte posée au sol : rectangle du plan (x, y, L, l), altitude z0, hauteur h
export function boxAt(parent, x, y, L, l, z0, h, mat, { cast = true, receive = true } = {}) {
  const m = new THREE.Mesh(boxGeo(L, h, l), mat);
  m.position.set(x + L / 2, z0 + h / 2, -(y + l / 2));
  m.castShadow = cast; m.receiveShadow = receive;
  parent.add(m);
  return m;
}

// Boîte centrée en coordonnées locales (X, Y, Z monde)
export function box(parent, sx, sy, sz, px, py, pz, mat, cast = true) {
  const m = new THREE.Mesh(boxGeo(sx, sy, sz), mat);
  m.position.set(px, py, pz); m.castShadow = cast; m.receiveShadow = true;
  parent.add(m); return m;
}

const cylCache = new Map();
export function cylGeo(rt, rb, h, seg = 16) {
  const k = `${rt}_${rb}_${h}_${seg}`;
  if (!cylCache.has(k)) cylCache.set(k, new THREE.CylinderGeometry(rt, rb, h, seg));
  return cylCache.get(k);
}
export function cyl(parent, r, h, px, py, pz, mat, seg = 16, cast = true) {
  const m = new THREE.Mesh(cylGeo(r, r, h, seg), mat);
  m.position.set(px, py, pz); m.castShadow = cast; m.receiveShadow = true;
  parent.add(m); return m;
}

// Tube carré (profilé) entre deux points
export function beam(parent, a, b, size, mat, cast = true) {
  const d = new THREE.Vector3().subVectors(b, a); const len = d.length();
  const m = new THREE.Mesh(boxGeo(size, len, size), mat);
  m.position.copy(a).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  m.castShadow = cast; m.receiveShadow = true; parent.add(m); return m;
}
export function rod(parent, a, b, r, mat, seg = 8, cast = true) {
  const d = new THREE.Vector3().subVectors(b, a); const len = d.length();
  const m = new THREE.Mesh(cylGeo(r, r, len, seg), mat);
  m.position.copy(a).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  m.castShadow = cast; m.receiveShadow = true; parent.add(m); return m;
}

// Profilé en I (poutre IPE) extrudé selon Y local
export function iBeamGeo(h, b, tw, tf, len) {
  const s = new THREE.Shape();
  s.moveTo(-b / 2, -h / 2); s.lineTo(b / 2, -h / 2); s.lineTo(b / 2, -h / 2 + tf); s.lineTo(tw / 2, -h / 2 + tf);
  s.lineTo(tw / 2, h / 2 - tf); s.lineTo(b / 2, h / 2 - tf); s.lineTo(b / 2, h / 2); s.lineTo(-b / 2, h / 2);
  s.lineTo(-b / 2, h / 2 - tf); s.lineTo(-tw / 2, h / 2 - tf); s.lineTo(-tw / 2, -h / 2 + tf); s.lineTo(-b / 2, -h / 2 + tf);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: false });
  return g; // extrudé selon +Z local
}
export function iBeam(parent, a, b, h, bw, mat) {
  const d = new THREE.Vector3().subVectors(b, a); const len = d.length();
  const g = iBeamGeo(h, bw, h * 0.06, h * 0.09, len);
  const m = new THREE.Mesh(g, mat);
  m.position.copy(a);
  m.lookAt(b.clone().add(new THREE.Vector3(0, 0, 0)));
  // lookAt oriente -Z vers la cible pour les objets ; on corrige pour extrusion +Z
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), d.clone().normalize());
  m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
}

// Rend un groupe « cliquable » avec ses informations
export function makePickable(obj, info) {
  obj.userData.info = info;
  obj.traverse(o => { if (o.isMesh) o.userData.pickRoot = obj; });
  pickables.push(obj);
  return obj;
}

// Plan texturé (panneau)
export function plane(parent, w, h, mat, px, py, pz, ry = 0) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.position.set(px, py, pz); m.rotation.y = ry; parent.add(m); return m;
}

export function rand(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
