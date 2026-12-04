// Construction procédurale du hall FAL-ZESID à partir de zones.json (plan masse du projet).
import * as THREE from 'three';
import { M, textMaterial } from './materials.js';
import * as TX from './textures.js';
import { P, boxAt, boxGeo, box, cyl, beam, rod, iBeam, addCollider, makePickable, plane, rand } from './util.js';
import { zoneInfo, DATA, SAFETY } from './data.js';
import { EXTINGUISHERS, RIA, EXITS, ASSEMBLY_POINTS, POINT_FIXE, DOORS } from './hse.js';
import { buildDetails } from './details.js';
import { concreteNormal } from './textures_details.js';
import * as AC from './aircraft.js';
import { mergeLocal } from './optimize.js';

const ROOF = 1; // calque des éléments de toiture (masqués en vue d'ensemble, mais portant ombre)
const HALL_H = 8, RIDGE_H = 9.2;

export const animated = { props: [], blink: [], cabinLight: null, hoists: [] };

function uvScale(geo, su, sv) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  uv.needsUpdate = true; return geo;
}

// Panneau mural avec face intérieure et face extérieure différentes
function wall(parent, x, y, L, l, z0, h, inner, outer, innerFace) {
  const geo = uvScale(new THREE.BoxGeometry(L, h, l), Math.max(L, l) / 1.2, h / 1.2);
  // ordre des faces : +x, -x, +y, -y, +z, -z
  const mats = [M.lightGrey, M.lightGrey, M.lightGrey, M.lightGrey, M.lightGrey, M.lightGrey];
  const map = { '+x': 0, '-x': 1, '+z': 4, '-z': 5 };
  const opp = { '+x': '-x', '-x': '+x', '+z': '-z', '-z': '+z' };
  mats[map[innerFace]] = inner; mats[map[opp[innerFace]]] = outer;
  const m = new THREE.Mesh(geo, mats);
  m.position.set(x + L / 2, z0 + h / 2, -(y + l / 2));
  m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
}

function onRoofLayer(o) { o.traverse(c => c.layers.set(ROOF)); }

// ---------------------------------------------------------------- HALL
function buildHall(root, data, quality) {
  const hall = new THREE.Group(); hall.name = 'hall'; root.add(hall);
  const L = data.hall.L, W = data.hall.l;

  // Sol béton + marquages
  const floorMat = new THREE.MeshStandardMaterial({ map: TX.floorTexture(data, quality), roughness: 0.68, metalness: 0.0, roughnessMap: TX.concreteRoughness(), normalMap: concreteNormal(), normalScale: new THREE.Vector2(0.55, 0.55) });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(L, W), floorMat);
  floor.rotation.x = -Math.PI / 2; floor.position.set(L / 2, 0.005, -W / 2); floor.receiveShadow = true; floor.name = 'sol';
  hall.add(floor);

  // Murs (bardage double peau : tôle intérieure / bardage extérieur)
  const T = 0.2;
  // mur sud percé de la porte du personnel de B1 (x 46,2 à 47,8), hauteur libre 2,1 m
  const SD0 = 46.2, SD1 = 47.8;
  // un seul panneau au-dessus de 2,1 m sur toute la longueur : le bardage reste continu au-dessus de la porte (pas de bande d'aspect différent)
  wall(hall, 0, -T, L, T, 2.1, HALL_H - 2.1, M.wallInner, M.cladding, '-z');
  wall(hall, 0, -T, SD0, T, 0, 2.1, M.wallInner, M.cladding, '-z');
  wall(hall, SD1, -T, L - SD1, T, 0, 2.1, M.wallInner, M.cladding, '-z');
  boxAt(hall, SD0 - 0.06, -T - 0.02, 0.06, T + 0.04, 0, 2.15, M.steelGrey);
  boxAt(hall, SD1, -T - 0.02, 0.06, T + 0.04, 0, 2.15, M.steelGrey);
  boxAt(hall, SD0 + 0.02, 0.02, 0.04, SD1 - SD0 - 0.1, 0.02, 2.06, M.lightGrey);          // vantail ouvert vers l'intérieur (contre le mur ouest du sas)
  boxAt(hall, SD0 + 0.06, 0.9, 0.03, 0.5, 1.0, 0.05, M.galva);                             // poignée barre
  boxAt(hall, SD0 - 0.2, -T - 0.9, SD1 - SD0 + 0.4, 0.9, 2.45, 0.06, M.steelGrey);         // auvent
  // porte ouverte : passage libre (pas d'obstacle dans l'embrasure)
  wall(hall, 0, W, L, T, 0, HALL_H, M.wallInner, M.cladding, '+z');       // nord
  // porte 1 (ouest) de y 9 à 21, porte 2 (est) de y 8 à 20 : alignée sur la baie Z6/Z7
  for (const [x, face, d0] of [[-T, '+x', DOORS.west], [L, '-x', DOORS.east]]) {
    wall(hall, x, 0, T, d0, 0, HALL_H, M.wallInner, M.cladding, face);
    wall(hall, x, d0 + 12, T, W - d0 - 12, 0, HALL_H, M.wallInner, M.cladding, face);
    wall(hall, x, d0, T, 12, 6.5, HALL_H - 6.5, M.wallInner, M.cladding, face); // linteau
    // pignon triangulaire
    const s = new THREE.Shape(); s.moveTo(0, HALL_H); s.lineTo(W / 2, RIDGE_H); s.lineTo(W, HALL_H); s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: T, bevelEnabled: false });
    const gm = new THREE.Mesh(g, M.cladding); gm.rotation.y = Math.PI / 2; gm.position.set(x, 0, 0);
    gm.castShadow = true; hall.add(gm);
    addCollider(x, 0, T, d0); addCollider(x, d0 + 12, T, W - d0 - 12);
  }
  addCollider(0, -T, SD0, T); addCollider(SD1, -T, L - SD1, T); addCollider(0, W, L, T);
  // soubassement béton intérieur (1,2 m) + bande bleue extérieure
  for (const [x, y, l1, l2] of [[0, 0, SD0, 0.06], [SD1, 0, L - SD1, 0.06], [0, W - 0.06, L, 0.06], [0, 0, 0.06, 9], [0, 21, 0.06, 9], [L - 0.06, 0, 0.06, 8], [L - 0.06, 20, 0.06, 10]]) {
    boxAt(hall, x, y, l1, l2, 0, 1.2, M.concreteWall, { cast: false });
  }
  const navy = new THREE.MeshStandardMaterial({ color: 0x1F3B73, roughness: 0.5, metalness: 0.3 });
  for (const [x, y, l1, l2] of [[-0.06, -0.3, SD0 + 0.06, 0.1], [SD1, -0.3, L + 0.06 - SD1, 0.1], [-0.06, W + 0.2, L + 0.12, 0.1], [-0.3, -0.06, 0.1, 9.06], [-0.3, 21, 0.1, 9.06], [L + 0.2, -0.06, 0.1, 8.06], [L + 0.2, 20, 0.1, 10]]) {
    boxAt(hall, x, y, l1, l2, 0, 1.0, navy, { cast: false });
  }

  // Portiques acier (trame 10 m) : poteaux IPE + traverses jusqu'au faîtage
  const cols = new THREE.Group(); hall.add(cols);
  for (let x = 0; x <= L; x += 10) {
    const xx = Math.min(Math.max(x, 0.25), L - 0.25);
    for (const y of [0.22, W - 0.22]) {
      iBeam(cols, P(xx, y, 0), P(xx, y, HALL_H), 0.4, 0.18, M.steelFrame);
      // platine
      boxAt(cols, xx - 0.25, y - 0.2, 0.5, 0.4, 0, 0.03, M.steelFrame);
    }
    iBeam(cols, P(xx, 0.2, HALL_H - 0.1), P(xx, W / 2, RIDGE_H - 0.1), 0.45, 0.18, M.steelFrame);
    iBeam(cols, P(xx, W / 2, RIDGE_H - 0.1), P(xx, W - 0.2, HALL_H - 0.1), 0.45, 0.18, M.steelFrame);
    // jarrets
    beam(cols, P(xx, 0.25, HALL_H - 1.2), P(xx, 1.6, HALL_H - 0.05), 0.12, M.steelFrame);
    beam(cols, P(xx, W - 0.25, HALL_H - 1.2), P(xx, W - 1.6, HALL_H - 0.05), 0.12, M.steelFrame);
  }
  // potelets de pignon
  for (const x of [0.15, L - 0.15]) for (const y of [4.5, 25.5]) iBeam(cols, P(x, y, 0), P(x, y, HALL_H + (y < 15 ? y : W - y) * 0.08), 0.3, 0.15, M.steelFrame);
  // contreventement en croix (travées d'extrémité)
  // côté sud, la croix de la travée est s'arrête avant la porte du personnel de B1 (x 46,2) pour ne pas passer devant
  for (const y of [0.12, W - 0.12]) for (const [x0, x1] of [[0.3, 10], [40, y < 1 ? 46 : L - 0.3]]) {
    rod(cols, P(x0, y, 0.5), P(x1, y, HALL_H - 0.4), 0.018, M.steelGrey, 6, false);
    rod(cols, P(x1, y, 0.5), P(x0, y, HALL_H - 0.4), 0.018, M.steelGrey, 6, false);
  }
  // lisses de bardage
  for (const y of [0.05, W - 0.05]) for (const h of [3, 5.5]) boxAt(cols, 0, y - 0.04, L, 0.08, h, 0.16, M.galva, { cast: false });

  // Toiture : bacs acier + bandes éclairantes (polycarbonate)
  const slope = Math.atan2(RIDGE_H - HALL_H, W / 2); const sl = (W / 2) / Math.cos(slope) + 0.6;
  const roof = new THREE.Group(); hall.add(roof);
  for (const side of [0, 1]) {
    const g = new THREE.Group();
    g.position.set(0, HALL_H + 0.25, side === 0 ? 0.5 : -W - 0.5);
    g.rotation.x = side === 0 ? slope : -slope;
    const dir = side === 0 ? -1 : 1;
    // segments opaques et lanterneaux
    const strips = [];
    for (let c = 2.5; c < L; c += 5) strips.push(c);
    let x0 = -0.6;
    for (const c of strips) {
      const a = c - 0.7, b = c + 0.7;
      addRoofPanel(g, x0, a, 0, sl, dir, M.roof);
      addRoofPanel(g, a, b, 0, 3.5, dir, M.roof);
      addRoofPanel(g, a, b, 3.5, 12, dir, M.skylight, false);
      addRoofPanel(g, a, b, 12, sl, dir, M.roof);
      x0 = b;
    }
    addRoofPanel(g, x0, L + 0.6, 0, sl, dir, M.roof);
    // pannes
    for (let v = 0.6; v < sl - 0.3; v += 1.6) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(L, 0.18, 0.07), M.galva);
      p.position.set(L / 2, -0.15, dir * v); p.castShadow = false; g.add(p);
    }
    roof.add(g);
  }
  onRoofLayer(roof);

  // Chemins de câbles et réseau d'air comprimé
  for (const y of [10, 20]) boxAt(hall, 0.3, y - 0.2, L - 0.6, 0.4, 6.3, 0.08, M.galva, { cast: false });
  const airMat = new THREE.MeshStandardMaterial({ color: 0x2a6fb5, roughness: 0.35, metalness: 0.5 });
  rod(hall, P(0.3, 0.35, 3.6), P(L - 0.3, 0.35, 3.6), 0.035, airMat, 8, false);
  rod(hall, P(0.3, W - 0.35, 3.6), P(L - 0.3, W - 0.35, 3.6), 0.035, airMat, 8, false);
  for (const x of [10, 14, 18, 22, 26]) rod(hall, P(x, W - 0.35, 3.6), P(x, W - 0.35, 1.3), 0.02, airMat, 6, false);
  for (const x of [10, 13, 18, 22, 25]) rod(hall, P(x, 0.35, 3.6), P(x, 0.35, 1.3), 0.02, airMat, 6, false);

  // Éclairage LED en hauteur (cloches industrielles)
  const nx = 9, ny = 4; const count = nx * ny;
  const body = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.2, 0.3, 0.18, 20), M.darkGrey, count);
  const lens = new THREE.InstancedMesh(new THREE.CircleGeometry(0.27, 20), M.ledPanel, count);
  const cable = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.006, 0.006, 1, 4), M.black, count);
  // le disque lumineux regarde vers le bas (rotation de +90° autour de x) : avec -90°, il tournait sa face vers la toiture
  // et, vu du sol, chaque cloche n'était qu'un disque noir
  const mtx = new THREE.Matrix4(); const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)); let k = 0;
  const lamps = [];
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const x = 5 + i * 5, y = [4, 11.5, 18.5, 26][j];
    lamps.push([x, y]);
    const h = 6.9;
    mtx.compose(P(x, y, h), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1)); body.setMatrixAt(k, mtx);
    mtx.compose(P(x, y, h - 0.092), q, new THREE.Vector3(1, 1, 1)); lens.setMatrixAt(k, mtx);
    const top = HALL_H + (y < 15 ? y : W - y) * 0.08;
    const len = top - h; mtx.compose(P(x, y, h + len / 2), new THREE.Quaternion(), new THREE.Vector3(1, len, 1)); cable.setMatrixAt(k, mtx);
    k++;
  }
  hall.add(body, lens, cable);
  // Grandes portes sectionnelles (ouvertes, tablier relevé sous la toiture)
  for (const [x, dir, name, d0] of [[0, 1, 'Porte 1 : réception des kits (12 m)', DOORS.west], [L, -1, 'Porte 2 : sortie des avions (12 m)', DOORS.east]]) {
    const door = new THREE.Group(); hall.add(door);
    const yc = d0 + 6;
    const panel = new THREE.Mesh(uvScale(new THREE.BoxGeometry(6.2, 0.06, 12), 5, 10), M.cladding);
    panel.position.set(x + dir * 3.3, 6.75, -yc); panel.castShadow = false; panel.layers.set(ROOF); door.add(panel);
    for (const y of [d0, d0 + 12]) {
      rod(door, P(x + dir * 0.15, y, 0), P(x + dir * 0.15, y, 6.6), 0.05, M.galva);
      rod(door, P(x + dir * 0.15, y, 6.7), P(x + dir * 6.4, y, 6.7), 0.04, M.galva);
      // poteaux de protection jaune/noir
      for (const d of [-1, 1]) {
        if (x === L && y === d0 && d < 0) continue;   // côté intérieur du jambage sud de la porte 2 : c'est l'intérieur de B1
        const bol = cyl(door, 0.1, 1.2, x + d * 0.6, 0.6, -(y + (y === d0 ? -0.25 : 0.25)), M.safetyYellow, 14);
        cyl(door, 0.102, 0.12, x + d * 0.6, 0.9, -(y + (y === d0 ? -0.25 : 0.25)), M.black, 14);
      }
    }
    box(door, 0.4, 0.5, 0.6, x + dir * 0.4, 6.95, -(d0 - 0.6), M.darkGrey);
    // enseigne au-dessus de la porte (intérieur)
    const s = plane(door, 4.2, 0.55, textMaterial(TX.signTexture({ title: name, code: x === 0 ? 'P1' : 'P2', bg: '#0f8a46', accent: '#ffffff', w: 1024, h: 140 })), x + dir * 0.12, 7.2, -yc, dir > 0 ? Math.PI / 2 : -Math.PI / 2);
  }
  // Issues de secours (plan HSE) : portes + blocs autonomes
  const exitTex = TX.exitSignTexture();
  const exitMat = new THREE.MeshStandardMaterial({ map: exitTex, emissive: 0xffffff, emissiveMap: exitTex, emissiveIntensity: 0.9 });
  for (const [x, y] of EXITS) {
    const inward = y === 0 ? 1 : -1;
    const g = new THREE.Group(); hall.add(g);
    boxAt(g, x - 0.65, y + (inward > 0 ? 0 : -0.08), 1.3, 0.08, 0, 2.25, M.green);
    boxAt(g, x - 0.5, y + (inward > 0 ? 0.08 : -0.12), 1.0, 0.04, 0.02, 2.1, M.lightGrey);
    boxAt(g, x - 0.45, y + (inward > 0 ? 0.12 : -0.16), 0.9, 0.04, 1.0, 0.06, M.galva); // barre anti-panique
    const sign = plane(g, 0.6, 0.3, exitMat, x, 2.55, -(y + inward * 0.1), inward > 0 ? 0 : Math.PI);
    makePickable(g, { title: 'Issue de secours', subtitle: 'Sécurité incendie', safety: "Cette issue s'ouvre de l'intérieur grâce à une barre anti-panique, et un bloc autonome d'éclairage de sécurité la signale. Le hall compte 5 issues de secours, auxquelles s'ajoutent les portillons des 2 grandes portes. La distance maximale à parcourir pour sortir est de 40 m.", tasks: [], code: 'HSE' });
  }
  // Panneaux d'issue au-dessus des grandes portes
  for (const [x, ry] of [[0.15, Math.PI / 2], [L - 0.15, -Math.PI / 2]]) plane(hall, 0.6, 0.3, exitMat, x, 6.2, -((x < 1 ? DOORS.west : DOORS.east) + 0.5), ry);

  return { floor, roof, lamps };
}

function addRoofPanel(g, x0, x1, v0, v1, dir, mat, cast = true) {
  const geo = uvScale(new THREE.BoxGeometry(x1 - x0, 0.05, v1 - v0), (x1 - x0) / 1.2, (v1 - v0) / 1.2);
  const m = new THREE.Mesh(geo, mat);
  m.position.set((x0 + x1) / 2, 0, dir * (v0 + v1) / 2);
  m.castShadow = cast; m.receiveShadow = true; g.add(m);
}

// ---------------------------------------------------------------- EXTÉRIEUR
function buildOutside(root, data, ulmMesh) {
  const g = new THREE.Group(); g.name = 'exterieur'; root.add(g);
  const sandMat = new THREE.MeshStandardMaterial({ map: TX.groundTexture(), roughness: 0.95 });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(800, 800), sandMat);
  ground.rotation.x = -Math.PI / 2; ground.position.set(25, -0.1, -15); ground.receiveShadow = true; g.add(ground);
  const asphalt = new THREE.MeshStandardMaterial({ map: TX.asphaltTexture(), roughness: 0.85 });
  const apronTex = TX.asphaltTexture(); apronTex.repeat.set(6, 6);
  const concrete = new THREE.MeshStandardMaterial({ color: 0x9a958b, roughness: 0.8, roughnessMap: TX.concreteRoughness() });
  // aire bétonnée autour du hall + aire avion à l'est + voirie
  const slab = (x, y, L, l, mat, h = 0) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(L, l), mat); m.rotation.x = -Math.PI / 2; m.position.set(x + L / 2, h, -(y + l / 2)); m.receiveShadow = true; g.add(m); return m; };
  // implantation de la 3D du dossier (scripts/hall_3d.py) : les surfaces ne se recouvrent pas (pas de scintillement)
  slab(-2, -2, 52, 36, concrete, -0.04);                 // trottoir béton autour du hall
  slab(-24, 1, 22, 28, concrete, -0.04);                 // aire de livraison devant la porte 1
  slab(50, -2, 18, 36, concrete, -0.04);                 // aire avion (sortie, point fixe)
  const roadTex = TX.asphaltTexture(); roadTex.repeat.set(18, 1);
  slab(-60, -25.5, 180, 7, new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.85 }), -0.04);   // route de la ZES
  slab(-20, -18.5, 8, 19.5, asphalt, -0.04);             // voie d'accès des camions
  slab(-12, -12, 12, 7, asphalt, -0.04);                 // voie vers le parking
  slab(0, -15, 56, 13, asphalt, -0.04);                  // parking du personnel
  const white = new THREE.MeshStandardMaterial({ color: 0xeeeeea, roughness: 0.7 });
  const lineMat = new THREE.MeshStandardMaterial({ color: 0xe0aa16, roughness: 0.6 });
  slab(-60, -18.75, 180, 0.12, white, -0.02); slab(-60, -25.37, 180, 0.12, white, -0.02);
  for (let x = -58; x < 118; x += 8) slab(x, -22.07, 3, 0.14, white, -0.02);
  for (let y = -17.5; y < 0; y += 4.5) slab(-16.07, y, 0.14, 2.5, lineMat, -0.02);
  slab(-20, -17.9, 3.9, 0.25, white, -0.02);            // ligne d'arrêt (stop)
  for (let i = 0; i < 17; i++) slab(1.46 + 2.5 * i, -13.6, 0.08, 4.7, white, -0.02);   // places de stationnement
  slab(1.46, -13.64, 41.2, 0.08, white, -0.02);
  slab(45.6, -16.5, 2.8, 14.5, new THREE.MeshStandardMaterial({ color: 0xd2d0c8, roughness: 0.85 }), -0.02);   // cheminement piétons vers B1
  for (let y = -8.4; y <= -3.5; y += 0.8) slab(45.7, y, 2.6, 0.3, white, -0.01);       // passage piétons
  slab(-22, 1.4, 20, 1.2, new THREE.MeshStandardMaterial({ color: 0x2f9e5b, roughness: 0.7 }), -0.02);   // allée piétonne de l'aire de livraison
  slab(-22.5, 12.84, 20.3, 0.12, white, -0.02); slab(-22.5, 17.04, 20.3, 0.12, white, -0.02);           // couloir de recul du camion
  // marquages de l'aire avion (ligne de guidage jaune)
  slab(50, 13.9, 18, 0.2, lineMat, -0.02);
  // aire de point fixe 10 × 10 m (essai moteur) : cadre vert au sol et écriteau
  {
    const pf = new THREE.MeshStandardMaterial({ color: 0x2e8b57, roughness: 0.6 }); const { x: fx, y: fy, L: fL, l: fl } = POINT_FIXE;
    slab(fx, fy, fL, 0.2, pf, 0.001); slab(fx, fy + fl - 0.2, fL, 0.2, pf, 0.001); slab(fx, fy, 0.2, fl, pf, 0.001); slab(fx + fL - 0.2, fy, 0.2, fl, pf, 0.001);
    const lab = plane(g, 5, 0.55, textMaterial(TX.signTexture({ title: 'POINT FIXE 10 × 10 m', bg: '#0f8a46', accent: '#ffffff', w: 1024, h: 110 })), fx + fL / 2, 0.012, -(fy + 1.0), 0);
    lab.rotation.set(-Math.PI / 2, 0, 0);
  }
    // Avion livré sur l'aire de point fixe (même modèle procédural que la jonction)
  {
    const ulm = AC.buildAircraft({ registration: '6V-FAK' });
    const ax = POINT_FIXE.x + POINT_FIXE.L / 2, ay = POINT_FIXE.y + POINT_FIXE.l / 2;
    ulm.position.copy(P(ax, ay, 0)); ulm.rotation.y = Math.PI * 0.82; g.add(ulm);
    // extincteur sur roues de 50 kg (le 15e du site), au bord de l'aire de point fixe
    {
      const ex = new THREE.Group(); ex.position.copy(P(POINT_FIXE.x + 0.6, POINT_FIXE.y - 0.7, 0)); g.add(ex);
      cyl(ex, 0.17, 0.75, 0, 0.55, 0, M.red, 16); cyl(ex, 0.05, 0.12, 0, 0.98, 0, M.black, 8);
      for (const s of [-1, 1]) { const w = cyl(ex, 0.17, 0.06, s * 0.22, 0.17, 0.1, M.rubber, 14); w.rotation.z = Math.PI / 2; }
      rod(ex, new THREE.Vector3(-0.2, 0.17, 0.1), new THREE.Vector3(0.2, 0.17, 0.1), 0.02, M.darkGrey, 6);
      rod(ex, new THREE.Vector3(-0.15, 0.2, -0.15), new THREE.Vector3(-0.15, 1.05, -0.2), 0.015, M.darkGrey, 6); rod(ex, new THREE.Vector3(0.15, 0.2, -0.15), new THREE.Vector3(0.15, 1.05, -0.2), 0.015, M.darkGrey, 6);
      rod(ex, new THREE.Vector3(-0.15, 1.05, -0.2), new THREE.Vector3(0.15, 1.05, -0.2), 0.015, M.darkGrey, 6);
      addCollider(POINT_FIXE.x + 0.3, POINT_FIXE.y - 1.0, 0.6, 0.6);
      makePickable(ex, { title: 'Extincteur sur roues 50 kg', subtitle: 'Aire de point fixe : 15e extincteur du site', code: 'HSE', tasks: [], safety: "Pendant le point fixe du moteur, un opérateur se tient près de cet extincteur à poudre de 50 kg, prêt à intervenir. Il complète les 14 extincteurs du hall." });
    }
    // cales de roues
    for (const s of [-1, 1]) boxAt(g, ax + 0.1 + s * 0.2, ay - 1.15 + s * 0.15, 0.25, 0.15, 0, 0.12, M.safetyYellow);
    makePickable(ulm, { title: 'Avion livré : point fixe', subtitle: 'Aire de point fixe de 10 × 10 m, après la sortie Z7', code: 'Z7', tasks: [], safety: "Le point fixe du moteur (essai moteur avion immobile) et le vol de réception se font à l'extérieur uniquement. La zone est balisée autour de l'hélice.", extra: "Après l'inspection finale QC3 et la pesée-centrage, l'avion passe le point fixe, puis le vol de réception, et le dossier est remis à l'ANACIM." });
  }
  // Conteneur 40' de kits devant la porte ouest
  const ct = TX.containerTexture('#2f5f8f');
  const ctMat = new THREE.MeshStandardMaterial({ map: ct.map, normalMap: ct.normalMap, roughness: 0.55, metalness: 0.4 });
  const cont = boxAt(g, -22, 3.6, 12.19, 2.44, 0.15, 2.59, ctMat);
  boxAt(g, -22, 3.4, 0.1, 2.84, 0, 0.15, M.darkGrey);
  makePickable(cont, { title: "Conteneur 40' de kits", subtitle: 'Arrivée maritime : réception Z1a', code: 'Z1a', tasks: [], safety: "Déchargement au chariot élévateur, zone balisée, personne entre le conteneur et le chariot." });
  // palettes
  for (let i = 0; i < 3; i++) boxAt(g, -6 - i * 1.4, 22.5, 1.2, 0.8, 0, 0.14, M.plywood);
  // Local solvants extérieur REI 120
  const ls = new THREE.Group(); g.add(ls);
  boxAt(ls, 30, 30.5, 4, 3, 0, 3, M.concreteWall);
  boxAt(ls, 29.9, 30.4, 4.2, 3.2, 3, 0.15, M.darkGrey);
  boxAt(ls, 31.3, 33.5, 1.4, 0.06, 0, 2.1, M.red);
  plane(ls, 0.5, 0.5, textMaterial(TX.pictoTexture('Ex', '#f2c018', '#111', 'triangle')), 32.0, 2.5, -33.58, Math.PI);
  plane(ls, 2.6, 0.4, textMaterial(TX.signTexture({ title: 'LOCAL SOLVANTS : REI 120', bg: '#c0181d', accent: '#ffffff', w: 1024, h: 150 })), 32, 2.75, -33.57, Math.PI);
  addCollider(30, 30.5, 4, 3);
  makePickable(ls, { title: 'Local solvants extérieur (REI 120)', subtitle: 'Hors hall : 12 m²', code: 'S', tasks: [], safety: "Stockage des solvants hors du hall : REI 120, rétention 100 %, ventilation haute et basse, à plus de 5 m des issues. Une zone ATEX 2 est tracée autour du local, car des vapeurs de solvant peuvent s'y échapper en cas d'incident." });
  // Points de rassemblement (plan HSE : 54 ; 3 et 44 ; 32,5)
  ASSEMBLY_POINTS.forEach(([px, py], pi) => {
  const pr = new THREE.Group(); g.add(pr);
  rod(pr, P(px, py, 0), P(px, py, 2.6), 0.04, M.galva);
  const prTex = TX.signTexture({ title: 'POINT DE RASSEMBLEMENT', sub: 'Évacuation : attendre le chef d’équipe', bg: '#0f8a46', accent: '#ffffff', w: 1024, h: 300 });
  const prMat = textMaterial(prTex);
  plane(pr, 1.6, 0.47, prMat, px, 2.3, -py - 0.03, 0); plane(pr, 1.6, 0.47, prMat, px, 2.3, -py + 0.03, Math.PI);
  const ring = new THREE.Mesh(new THREE.RingGeometry(2.2, 2.45, 48), new THREE.MeshStandardMaterial({ color: 0x0f8a46, roughness: 0.6 }));
  ring.rotation.x = -Math.PI / 2; ring.position.copy(P(px, py, 0.01)); g.add(ring);
  makePickable(pr, { title: 'Point de rassemblement', subtitle: pi === 0 ? 'Extérieur, angle sud-est' : 'Extérieur, côté nord', code: 'HSE', tasks: [], safety: "En cas d'évacuation, tout le personnel se retrouve ici. Le chef d'équipe fait l'appel nominatif, et l'accès reste dégagé pour les secours." });
  });
  // Enseignes de façade
  const logoTex = TX.signTexture({ title: 'FAL-ZESID', sub: "Assemblage final d'avions légers, Zone économique spéciale de Diass", bg: '#1F3B73', accent: '#e3a72f', w: 2048, h: 360 });
  plane(g, 10, 1.76, textMaterial(logoTex), 25, 6.4, 0.25, 0);
  plane(g, 8, 1.4, textMaterial(logoTex), 50.25, 7.4, -14, Math.PI / 2);
  // Clôture et arbres (baobabs, acacias)
  const r = rand(5);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x8a7a6a, roughness: 0.95 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x5d7a3a, roughness: 0.9, flatShading: true });
  const leafGeo = new THREE.IcosahedronGeometry(1, 0);
  const trees = [[-30, 40], [-12, 48], [10, 55], [70, -30], [95, 10], [90, 45], [-45, -10], [40, 60], [-40, 25]];
  trees.forEach(([x, y], i) => {
    const t = new THREE.Group(); t.position.copy(P(x, y, 0)); g.add(t);
    if (i % 3 === 0) {
      // baobab
      const tr = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.7, 7, 12), trunkMat); tr.position.y = 3.5; tr.castShadow = true; t.add(tr);
      for (let b = 0; b < 6; b++) { const a = b / 6 * Math.PI * 2; rod(t, new THREE.Vector3(0, 6.5, 0), new THREE.Vector3(Math.cos(a) * 3, 9 + r() * 1.5, Math.sin(a) * 3), 0.25, trunkMat, 6); const l = new THREE.Mesh(leafGeo, leafMat); l.scale.setScalar(1.4 + r()); l.position.set(Math.cos(a) * 3, 9.6 + r(), Math.sin(a) * 3); l.castShadow = true; t.add(l); }
    } else {
      const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.25, 3, 8), trunkMat); tr.position.y = 1.5; tr.castShadow = true; t.add(tr);
      const l = new THREE.Mesh(leafGeo, leafMat); l.scale.set(3.2, 0.9, 3.2); l.position.y = 3.4; l.castShadow = true; t.add(l);
    }
  });
  buildSiteFurniture(g);
  return g;
}

// Clôture d'enceinte, portail et poste de garde, parking et ombrières photovoltaïques, poste Senelec, éclairage
// (positions de la 3D du dossier, scripts/hall_3d.py ; repère du plan, en m)
function buildSiteFurniture(g) {
  const navy = new THREE.MeshStandardMaterial({ color: 0x1f3b73, roughness: 0.5, metalness: 0.3 });
  const post = new THREE.MeshStandardMaterial({ color: 0x6d7a86, roughness: 0.45, metalness: 0.6 });
  const pierre = new THREE.MeshStandardMaterial({ color: 0x8d8f90, roughness: 0.85 });
  // --- clôture : grillage rigide sur poteaux tous les 2,5 m, portail camions (x -20 à -12) et portillon piétons (x 45,6 à 48,4) au sud
  const SX0 = -28, SX1 = 70, SY0 = -16.5, SY1 = 40;
  const fenceTex = TX.meshFenceTexture('#c4ccd2');   // grillage rigide galvanisé gris
  const fenceMat = new THREE.MeshStandardMaterial({ map: fenceTex, transparent: true, alphaTest: 0.4, side: THREE.DoubleSide, color: 0xffffff, metalness: 0.5, roughness: 0.45 });
  const fence = (x0, y0, x1, y1) => {
    const len = Math.hypot(x1 - x0, y1 - y0), horiz = y0 === y1;
    const t = fenceTex.clone(); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(len / 2, 1); t.needsUpdate = true;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(len, 1.9), fenceMat.clone()); m.material.map = t;
    m.position.copy(P((x0 + x1) / 2, (y0 + y1) / 2, 1.07)); m.rotation.y = horiz ? 0 : Math.PI / 2; g.add(m);
    for (let q = 0; q <= len + 1e-6; q += len / Math.max(1, Math.round(len / 2.5))) {
      const x = horiz ? x0 + q : x0, y = horiz ? y0 : y0 + q;
      boxAt(g, x - 0.04, y - 0.04, 0.08, 0.08, 0, 2.2, post);
    }
    for (const z of [0.1, 2.0]) boxAt(g, horiz ? x0 : x0 - 0.025, horiz ? y0 - 0.025 : y0, horiz ? len : 0.05, horiz ? 0.05 : len, z, 0.05, post, { cast: false });
    addCollider(horiz ? x0 : x0 - 0.05, horiz ? y0 - 0.05 : y0, horiz ? len : 0.1, horiz ? 0.1 : len);
  };
  fence(SX0, SY0, -20.4, SY0); fence(-11.6, SY0, 45.4, SY0); fence(48.6, SY0, SX1, SY0);
  fence(SX0, SY1, SX1, SY1); fence(SX0, SY0, SX0, SY1); fence(SX1, SY0, SX1, SY1);
  // portail : piliers, portique avec enseigne, vantail coulissant ouvert (rangé derrière la clôture, à l'ouest)
  for (const x of [-20.35, -11.65]) { boxAt(g, x - 0.2, SY0 - 0.25, 0.4, 0.5, 0, 2.6, pierre); boxAt(g, x - 0.25, SY0 - 0.3, 0.5, 0.6, 2.6, 0.1, navy); boxAt(g, x - 0.04, SY0 - 0.04, 0.08, 0.08, 2.7, 1.4, navy); addCollider(x - 0.2, SY0 - 0.25, 0.4, 0.5); }
  boxAt(g, -20.35, SY0 - 0.04, 8.7, 0.08, 4.1, 0.8, navy);
  plane(g, 7.2, 0.6, textMaterial(TX.signTexture({ title: 'FAL-ZESID · ENTRÉE CAMIONS', bg: '#1F3B73', accent: '#e3a72f', w: 1024, h: 86 })), -16, 4.5, -(SY0 - 0.09), 0);
  boxAt(g, -28.0, SY0 + 0.15, 7.6, 0.06, 0.1, 0.07, M.galva); boxAt(g, -28.0, SY0 + 0.15, 7.6, 0.06, 2.15, 0.07, M.galva);
  for (let x = -27.9; x < -20.4; x += 0.25) boxAt(g, x, SY0 + 0.16, 0.03, 0.04, 0.15, 2.0, M.galva, { cast: false });
  // portillon piétons ouvert, enseigne « Entrée personnel »
  for (const x of [45.4, 48.4]) { boxAt(g, x, SY0 - 0.1, 0.2, 0.2, 0, 2.3, pierre); addCollider(x, SY0 - 0.1, 0.2, 0.2); }
  plane(g, 2.6, 0.32, textMaterial(TX.signTexture({ title: 'ENTRÉE PERSONNEL', bg: '#1F3B73', accent: '#e3a72f', w: 1024, h: 126 })), 47.0, 2.5, -(SY0 - 0.12), 0);
  // poste de garde et barrière levante
  {
    const pg = new THREE.Group(); g.add(pg);
    const GX0 = -26.2, GY0 = -15.9, GL = 3.6, GW = 3.0;
    boxAt(pg, GX0 - 0.02, GY0 - 0.02, GL + 0.04, GW + 0.04, 0, 0.5, pierre);
    boxAt(pg, GX0, GY0, GL, GW, 0.5, 2.2, new THREE.MeshStandardMaterial({ color: 0xe6e2d6, roughness: 0.8 }));
    boxAt(pg, GX0 + 0.5, GY0 - 0.02, 2.6, 0.03, 1.1, 1.1, M.glassTint, { cast: false });
    boxAt(pg, GX0 + GL - 0.01, GY0 + 0.4, 0.03, 2.2, 1.1, 1.1, M.glassTint, { cast: false });
    boxAt(pg, GX0 + GL - 0.02, GY0 + 0.3, 0.05, 0.9, 0, 2.1, post);
    boxAt(pg, GX0 - 0.4, GY0 - 0.9, GL + 0.8, GW + 1.2, 2.7, 0.18, navy);
    boxAt(pg, GX0 + 0.4, GY0 + GW, 0.8, 0.28, 1.6, 0.5, M.white);
    plane(pg, 3.0, 0.3, textMaterial(TX.signTexture({ title: 'ACCUEIL · GARDE', bg: '#1F3B73', accent: '#e3a72f', w: 1024, h: 102 })), GX0 + GL / 2, 2.35, -(GY0 - 0.04), 0);
    boxAt(pg, -20.9, -12.4, 0.35, 0.35, 0, 1.0, M.safetyYellow);
    const lisse = new THREE.Group(); lisse.position.copy(P(-20.72, -12.22, 1.0)); lisse.rotation.z = -0.8; pg.add(lisse);   // barrière levée
    for (let k = 0; k < 7; k++) box(lisse, 0.1, 0.5, 0.1, 0, 0.25 + k * 0.5, 0, k % 2 ? M.red : M.white);
    addCollider(GX0, GY0, GL, GW); addCollider(-20.9, -12.4, 0.35, 0.35);
    makePickable(pg, { title: 'Poste de garde', subtitle: 'Accueil des visiteurs et contrôle des camions', code: 'EXT', tasks: [], safety: "Les camions entrent par le portail ouest et reculent à 10 km/h, guidés, jusqu'à la porte 1. Les piétons passent par le portillon du personnel et le cheminement balisé jusqu'à l'entrée de B1." });
  }
  // --- ombrières photovoltaïques du parking (x 0,9 à 42,1 ; y -13,9 à -8,7) et voitures
  {
    const om = new THREE.Group(); g.add(om);
    const pv = TX.pvTexture(); pv.wrapS = pv.wrapT = THREE.RepeatWrapping; pv.repeat.set(41.2 / 2.1, 5.3 / 2.1);
    const pvMat = new THREE.MeshStandardMaterial({ map: pv, roughness: 0.25, metalness: 0.5, side: THREE.DoubleSide });
    const ZA = 2.45, ZB = 3.1, CPA = -13.9, CPB = -8.7;
    const w = Math.hypot(CPB - CPA, ZB - ZA);
    const roof = new THREE.Mesh(boxGeo(41.2, 0.06, w), pvMat); roof.position.copy(P(21.5, (CPA + CPB) / 2, (ZA + ZB) / 2 + 0.1));
    roof.rotation.x = Math.atan2(ZB - ZA, CPB - CPA); roof.castShadow = true; roof.receiveShadow = true; om.add(roof);
    boxAt(om, 0.9, CPA - 0.04, 41.2, 0.06, ZA - 0.12, 0.28, navy);
    for (let i = 0; i < 9; i++) { const x = 1.5 + 5 * i; boxAt(om, x - 0.08, -8.93, 0.16, 0.16, 0, ZB, M.lightGrey); beam(om, P(x, CPB - 0.1, ZB + 0.02), P(x, CPA + 0.3, ZA + 0.06), 0.1, M.lightGrey); addCollider(x - 0.08, -8.93, 0.16, 0.16); }
    makePickable(om, { title: 'Ombrières photovoltaïques du parking', subtitle: 'Option étudiée hors CAPEX', code: 'EXT', tasks: ["Abritent les voitures du personnel, comme sur la 3D du dossier.", "Leurs modules photovoltaïques font partie de l'option solaire étudiée à part, hors CAPEX : 80 kWc au total, environ 89 400 kWh autoconsommés par an, retour sur investissement de 2,9 ans."] });
    const cars = [[0, 0xf4f4f2, 0], [1, 0xb9bec3, 1], [3, 0x1f3b73, 0], [4, 0xc8161d, 0], [6, 0xf4f4f2, 1], [9, 0x2d2f33, 0], [10, 0xee7d1c, 0], [12, 0x8e969c, 1], [14, 0xf4f4f2, 0]];
    const glassCar = new THREE.MeshStandardMaterial({ color: 0x2b3b4d, roughness: 0.15, metalness: 0.6 });
    for (const [i, col, suv] of cars) {
      const x = 2.75 + 2.5 * i, y = -11.35, body = new THREE.MeshStandardMaterial({ color: col, roughness: 0.35, metalness: 0.5 });
      boxAt(om, x - 0.9, y - 2.15, 1.8, 4.3, 0.26, 0.55, body);
      const cl = suv ? 2.7 : 2.3, ch = suv ? 0.62 : 0.5;
      boxAt(om, x - 0.78, y - cl / 2 + 0.25, 1.56, cl, 0.81, ch, body);
      boxAt(om, x - 0.79, y - cl / 2 + 0.24, 1.58, cl + 0.02, 0.9, ch - 0.17, glassCar);
      for (const yy of [y - 1.35, y + 1.35]) for (const xx of [x - 0.81, x + 0.81]) { const r = cyl(om, 0.31, 0.22, xx, 0.31, -yy, M.rubber, 14); r.rotation.z = Math.PI / 2; }
      addCollider(x - 0.95, y - 2.2, 1.9, 4.4);
    }
  }
  // --- poste de distribution Senelec HTA/BT (réseau public) : branchement BT de 150 kVA vers le TGBT du local T2
  {
    const ps = new THREE.Group(); g.add(ps);
    const TX0 = 57.5, TY0 = -10.5, TX1 = 64.5, TY1 = -3.5;
    const gravier = new THREE.Mesh(new THREE.PlaneGeometry(TX1 - TX0, TY1 - TY0), new THREE.MeshStandardMaterial({ color: 0xa9a59b, roughness: 0.95 }));
    gravier.rotation.x = -Math.PI / 2; gravier.position.copy(P((TX0 + TX1) / 2, (TY0 + TY1) / 2, -0.03)); gravier.receiveShadow = true; ps.add(gravier);
    const grill = new THREE.MeshStandardMaterial({ map: TX.meshFenceTexture('#c4ccd2'), transparent: true, alphaTest: 0.4, side: THREE.DoubleSide, color: 0xffffff, metalness: 0.5, roughness: 0.45 });
    for (const [x0, y0, x1, y1] of [[TX0, TY0, TX1, TY0], [TX0, TY1, TX1, TY1], [TX0, TY0, TX0, TY1], [TX1, TY0, TX1, TY1]]) {
      const len = Math.hypot(x1 - x0, y1 - y0), horiz = y0 === y1;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(len, 1.9), grill); m.position.copy(P((x0 + x1) / 2, (y0 + y1) / 2, 1.05)); m.rotation.y = horiz ? 0 : Math.PI / 2; ps.add(m);
      boxAt(ps, horiz ? x0 : x0 - 0.03, horiz ? y0 - 0.03 : y0, horiz ? len : 0.06, horiz ? 0.06 : len, 2.0, 0.05, M.safetyYellow);
      addCollider(horiz ? x0 : x0 - 0.05, horiz ? y0 - 0.05 : y0, horiz ? len : 0.1, horiz ? 0.1 : len);
    }
    for (const [x, y] of [[TX0, TY0], [TX1, TY0], [TX0, TY1], [TX1, TY1], [(TX0 + TX1) / 2, TY0]]) boxAt(ps, x - 0.05, y - 0.05, 0.1, 0.1, 0, 2.1, post);
    boxAt(ps, 58.75, -9.65, 4.1, 2.7, 0, 0.3, pierre);
    boxAt(ps, 58.8, -9.6, 4.0, 2.6, 0.3, 2.5, new THREE.MeshStandardMaterial({ color: 0xb8bcbf, roughness: 0.6, metalness: 0.3 }));
    boxAt(ps, 58.5, -9.9, 4.6, 3.2, 2.8, 0.2, M.darkGrey);
    for (const x of [59.2, 61.5]) { boxAt(ps, x, -9.64, 1.5, 0.05, 0.3, 2.1, post); for (let k = 0; k < 8; k++) boxAt(ps, x + 0.12, -9.67, 1.26, 0.03, 0.6 + 0.1 * k, 0.04, M.darkGrey, { cast: false }); }
    plane(ps, 3.4, 0.3, textMaterial(TX.signTexture({ title: 'POSTE SENELEC HTA/BT', bg: '#e9c31c', fg: '#1d1d1b', accent: '#1d1d1b', w: 1024, h: 90 })), 61.0, 2.6, 9.68, 0);
    plane(ps, 0.45, 0.45, textMaterial(TX.pictoTexture('⚡', '#f2c018', '#111', 'triangle')), 58.6, 1.6, 9.68, 0);
    // ligne HTA aérienne sur poteaux depuis la route
    const bois = new THREE.MeshStandardMaterial({ color: 0x7a6048, roughness: 0.9 });
    for (const y of [-7.0, -28.5]) {
      cyl(ps, 0.16, 9.0, 66.5, 4.5, -y, bois, 10); boxAt(ps, 65.3, y - 0.1, 2.4, 0.2, 8.3, 0.12, post);
      for (const x of [65.5, 66.5, 67.5]) cyl(ps, 0.05, 0.28, x, 8.56, -y, M.lightGrey, 8);
    }
    for (const x of [65.5, 66.5, 67.5]) rod(ps, P(x, -28.5, 8.7), P(x, -7.0, 8.7), 0.025, M.black, 4, false);
    rod(ps, P(66.5, -7.2, 8.0), P(66.5, -7.2, 1.0), 0.04, M.black, 6); rod(ps, P(66.5, -7.2, 1.0), P(63.1, -7.2, 1.0), 0.04, M.black, 6);
    addCollider(66.34, -7.16, 0.32, 0.32);
    // caniveau de câbles BT vers le local T2 (TGBT)
    const can = new THREE.Mesh(new THREE.PlaneGeometry(24, 0.4), new THREE.MeshStandardMaterial({ color: 0x6a7077, roughness: 0.8 }));
    can.rotation.x = -Math.PI / 2; can.position.copy(P(45.5, -2.25, -0.035)); ps.add(can);
    makePickable(ps, { title: 'Poste Senelec', subtitle: 'Poste de distribution HTA/BT du réseau public', code: 'EXT', tasks: ["Le poste appartient au réseau public. L'usine y est raccordée par un branchement basse tension de 150 kVA, qui alimente le TGBT du local T2 par un caniveau de câbles.", "Puissance appelée en pointe : 109 kW, soit 136 kVA, grâce au délestage pendant l'étuvage de la cabine (climatisation, brasseurs et la moitié de l'éclairage). Le compresseur reste en marche."], safety: "Enceinte grillagée fermée à clé : accès réservé à la Senelec et aux électriciens habilités." });
  }
  // --- éclairage extérieur : mâts de 9 m sur les aires, candélabres le long des voies
  const lamp = (x, y, h, dx, dy) => {
    cyl(g, 0.09, h, x, h / 2, -y, M.galva, 10); cyl(g, 0.18, 0.3, x, 0.15, -y, pierre, 10);
    const ex = x + dx * 1.4, ey = y + dy * 1.4;
    rod(g, P(x, y, h - 0.1), P(ex, ey, h + 0.1), 0.05, M.galva, 6);
    boxAt(g, ex - 0.45, ey - 0.25, 0.9, 0.5, h + 0.05, 0.1, M.darkGrey); boxAt(g, ex - 0.4, ey - 0.2, 0.8, 0.4, h + 0.02, 0.03, M.ledCool, { cast: false });
    addCollider(x - 0.18, y - 0.18, 0.36, 0.36);
  };
  for (const [x, y, dx, dy] of [[-23, 3, 1, 0], [-23, 27, 1, 0], [-3, 28.4, -1, 0], [67.5, 4, -1, 0], [67.5, 26, -1, 0], [55, 31, 0, -1]]) lamp(x, y, 9, dx, dy);
  for (const [x, y, dy] of [[-10.3, -13, 1], [-10.3, -1, 1], [10, 36.5, -1], [40, 36.5, -1], [4, -5.6, -1], [9, -5.6, -1], [43, -5.6, -1]]) lamp(x, y, 6, 0, dy);
}

// ---------------------------------------------------------------- ÉQUIPEMENTS
function hangingSign(parent, code, title, x, y, ry = 0, h = 5.4) {
  const tex = TX.signTexture({ title, code, w: 1024, h: 200 });
  const mat = textMaterial(tex);
  const g = new THREE.Group(); g.position.copy(P(x, y, h)); g.rotation.y = ry; parent.add(g);
  const front = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 0.7), mat); front.position.z = 0.03; g.add(front);
  const back = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 0.7), mat); back.position.z = -0.03; back.rotation.y = Math.PI; g.add(back);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(3.66, 0.76, 0.05), M.darkGrey); g.add(frame);
  for (const sx of [-1.6, 1.6]) rod(g, new THREE.Vector3(sx, 0.38, 0), new THREE.Vector3(sx, HALL_H + 0.6 - h, 0), 0.008, M.black, 4, false);
  return g;
}

function table(parent, x, y, L, l, h = 0.9, top = M.worktop, frame = M.steelGrey) {
  const g = new THREE.Group(); parent.add(g);
  boxAt(g, x, y, L, l, h - 0.05, 0.05, top);
  for (const [dx, dy] of [[0.05, 0.05], [L - 0.1, 0.05], [0.05, l - 0.1], [L - 0.1, l - 0.1]]) boxAt(g, x + dx, y + dy, 0.05, 0.05, 0, h - 0.05, frame);
  boxAt(g, x + 0.05, y + 0.05, L - 0.1, l - 0.1, 0.15, 0.03, frame);
  return g;
}

function rackKits(parent, x, y, L, l) {
  const g = new THREE.Group(); parent.add(g);
  const h = 4.8;
  for (let yy = y; yy <= y + l + 0.01; yy += l / 3) {
    for (const xx of [x, x + L - 0.09]) boxAt(g, xx, yy - 0.045, 0.09, 0.09, 0, h, M.rackBlue);
    // diagonales de l'échelle
    rod(g, P(x + 0.05, yy, 0.3), P(x + L - 0.05, yy, 1.4), 0.015, M.rackBlue, 4, false);
    rod(g, P(x + 0.05, yy, 1.6), P(x + L - 0.05, yy, 2.8), 0.015, M.rackBlue, 4, false);
    rod(g, P(x + 0.05, yy, 3.2), P(x + L - 0.05, yy, 4.4), 0.015, M.rackBlue, 4, false);
  }
  for (const lv of [0.12, 1.72, 3.32]) for (const xx of [x, x + L - 0.09]) boxAt(g, xx - 0.02, y, 0.12, l, lv, 0.12, M.rackOrange);
  return g;
}

function binRack(parent, x, y, L, l, quarantaine = false) {
  const g = new THREE.Group(); parent.add(g);
  const h = 2.2;
  for (let xx = x; xx <= x + L + 0.01; xx += L / 4) for (const yy of [y, y + l - 0.05]) boxAt(g, xx - 0.025, yy, 0.05, 0.05, 0, h, M.rackBlue);
  const shelves = [0.1, 0.62, 1.14, 1.66];
  for (const s of shelves) boxAt(g, x, y, L, l, s, 0.03, M.galva, { cast: false });
  // bacs (instanciés)
  const n = Math.floor(L / 0.35) * shelves.length;
  const binGeo = new THREE.BoxGeometry(0.3, 0.2, 0.45);
  const inst = new THREE.InstancedMesh(binGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55 }), n);
  const red = new THREE.Color(0xc23b22), blue = new THREE.Color(0x2c66b3), yellow = new THREE.Color(0xe3b11a);
  const mtx = new THREE.Matrix4(); let k = 0;
  shelves.forEach((s, si) => {
    for (let i = 0; i < Math.floor(L / 0.35); i++) {
      const px = x + 0.2 + i * 0.35;
      mtx.makeTranslation(px, s + 0.13, -(y + l / 2)); inst.setMatrixAt(k, mtx);
      const c = quarantaine && i > Math.floor(L / 0.35) - 6 ? red : (si === 3 ? yellow : blue);
      inst.setColorAt(k, c); k++;
    }
  });
  inst.castShadow = true; inst.receiveShadow = true; g.add(inst);
  return g;
}

function crate(parent, x, y, z0, L, l, h) {
  return boxAt(parent, x, y, L, l, z0, h, M.wood);
}

function stepPlatform(parent, x, y, ry = 0, h = 1.2) {
  const g = new THREE.Group(); g.position.copy(P(x, y, 0)); g.rotation.y = ry; parent.add(g);
  box(g, 0.8, 0.05, 0.8, 0, h, 0, M.safetyYellow);
  for (const [dx, dz] of [[-0.38, -0.38], [0.38, -0.38], [-0.38, 0.38], [0.38, 0.38]]) box(g, 0.05, h, 0.05, dx, h / 2, dz, M.safetyYellow);
  for (let s = 1; s <= 4; s++) box(g, 0.8, 0.04, 0.25, 0, h * s / 5, 0.4 + (5 - s) * 0.22, M.safetyYellow);
  rod(g, new THREE.Vector3(-0.4, h, -0.4), new THREE.Vector3(-0.4, h + 1.0, -0.4), 0.02, M.safetyYellow);
  rod(g, new THREE.Vector3(0.4, h, -0.4), new THREE.Vector3(0.4, h + 1.0, -0.4), 0.02, M.safetyYellow);
  rod(g, new THREE.Vector3(-0.4, h + 1.0, -0.4), new THREE.Vector3(0.4, h + 1.0, -0.4), 0.02, M.safetyYellow);
  for (const dx of [-0.35, 0.35]) for (const dz of [-0.35, 1.3]) { const w = cyl(g, 0.06, 0.04, dx, 0.06, dz, M.rubber, 10); w.rotation.z = Math.PI / 2; }
  return g;
}

function gantry(parent, x, y, span, h, ry = 0, label = 'Portique de levage 1 t') {
  const g = new THREE.Group(); g.position.copy(P(x, y, 0)); g.rotation.y = ry; parent.add(g);
  for (const s of [-1, 1]) {
    const zx = s * span / 2;
    beam(g, new THREE.Vector3(zx, 0.15, -0.9), new THREE.Vector3(zx, h, 0), 0.1, M.safetyYellow);
    beam(g, new THREE.Vector3(zx, 0.15, 0.9), new THREE.Vector3(zx, h, 0), 0.1, M.safetyYellow);
    box(g, 0.12, 0.12, 1.9, zx, 0.15, 0, M.safetyYellow);
    for (const dz of [-0.9, 0.9]) cyl(g, 0.07, 0.06, zx, 0.07, dz, M.rubber, 10).rotation.z = Math.PI / 2;
  }
  iBeam(g, new THREE.Vector3(-span / 2 - 0.2, h + 0.15, 0), new THREE.Vector3(span / 2 + 0.2, h + 0.15, 0), 0.3, 0.15, M.safetyYellow);
  // palan à chaîne
  const hoist = new THREE.Group(); hoist.position.set(0.3, h - 0.1, 0); g.add(hoist);
  box(hoist, 0.25, 0.3, 0.25, 0, -0.1, 0, M.red);
  const chain = rod(hoist, new THREE.Vector3(0, -0.25, 0), new THREE.Vector3(0, -1.4, 0), 0.012, M.black, 4);
  const hook = box(hoist, 0.08, 0.15, 0.04, 0, -1.48, 0, M.safetyYellow);
  animated.hoists.push({ hoist, chain, hook, base: h, t: animated.hoists.length * 4.3, t0: animated.hoists.length * 4.3 });
  const s = plane(g, 0.8, 0.2, textMaterial(TX.signTexture({ title: 'CMU 1000 kg', bg: '#f0b81c', fg: '#111', accent: '#111', w: 512, h: 128 })), 0, h - 0.15, 0.09);
  return g;
}

function extinguisher(parent, x, y, z0, ry) {
  const g = new THREE.Group(); g.position.copy(P(x, y, z0)); g.rotation.y = ry; parent.add(g);
  cyl(g, 0.085, 0.5, 0, 0.25, 0.1, M.red, 14);
  cyl(g, 0.03, 0.08, 0, 0.53, 0.1, M.black, 8);
  box(g, 0.3, 0.3, 0.01, 0, 0.85, 0.005, textMaterial(TX.pictoTexture('EXTINCTEUR\n6 kg ABC')));
  return g;
}

export async function buildFactory(scene, data, quality, meshes) {
  const root = new THREE.Group(); root.name = 'usine'; scene.add(root);
  const Z = (c) => data.zones.find(z => z.code === c);
  const EQ = (n) => data.equipements.filter(e => e.nom === n);
  const hall = buildHall(root, data, quality);
  buildOutside(root, data, meshes.ulm);
  const eq = new THREE.Group(); eq.name = 'equipements'; root.add(eq);

  // ===== Z1a Réception / QC1
  {
    const g = new THREE.Group(); eq.add(g);
    crate(g, 1.0, 16.6, 0.12, 2.2, 1.2, 1.2); boxAt(g, 0.9, 16.5, 2.4, 1.4, 0, 0.12, M.plywood);
    // caisse ouverte en cours de déballage
    const op = new THREE.Group(); g.add(op);
    boxAt(op, 1.0, 11.2, 2.2, 1.2, 0.12, 0.05, M.wood); boxAt(op, 1.0, 11.2, 2.2, 0.05, 0.12, 0.8, M.wood); boxAt(op, 1.0, 12.35, 2.2, 0.05, 0.12, 0.8, M.wood);
    boxAt(op, 1.0, 11.2, 0.05, 1.2, 0.12, 0.8, M.wood); boxAt(op, 3.15, 11.2, 0.05, 1.2, 0.12, 0.8, M.wood);
    for (let i = 0; i < 6; i++) boxAt(op, 1.15 + i * 0.32, 11.4, 0.25, 0.8, 0.2, 0.3 + (i % 3) * 0.1, i % 2 ? M.alu : M.cardboard);
    boxAt(op, 0.9, 11.1, 2.4, 1.4, 0, 0.12, M.plywood);
    const lid = boxAt(op, 1.0, 13.0, 2.2, 1.2, 0.0, 0.05, M.wood); lid.rotation.z = 0.0;
    const qt = table(g, 4.8, 13.6, 2.0, 1.0, 0.9, new THREE.MeshStandardMaterial({ color: 0x2b2d30, roughness: 0.3 }));
    boxAt(g, 5.2, 13.9, 0.4, 0.3, 0.9, 0.02, M.white);
    makePickable(g, zoneInfo('Z1a', 'Réception, déballage et contrôle QC1'));
    addCollider(0.9, 16.5, 2.4, 1.4); addCollider(0.9, 11.1, 2.4, 1.4); addCollider(4.8, 13.6, 2.0, 1.0);
    hangingSign(eq, 'Z1a', 'Réception / QC1 : contrôle d’entrée', 3, 15, Math.PI / 2)   // x 3 : hors du disque du brasseur (7,2 ; 17);
  }
  // ===== Z1b Magasin kits : 2 racks × 3 niveaux, 12 caisses de 4,3 m (7 kits et moteurs)
  {
    const g = new THREE.Group(); eq.add(g);
    for (const e of EQ('Racks kits')) {
      rackKits(g, e.x, e.y, e.L, e.l); addCollider(e.x, e.y, e.L, e.l);
      // 2 caisses de 4,3 m par niveau, posées sur les lisses (dessus à 0,24 ; 1,84 ; 3,44 m)
      for (const lvl of [0, 1, 2]) for (const k of [0, 1]) crate(g, e.x + 0.1, e.y + 0.05 + k * 4.35, 0.24 + lvl * 1.6, 1.2, 4.3, 1.2);
    }
    makePickable(g, zoneInfo('Z1b', 'Magasin kits : 12 caisses de 4,3 m sur 2 racks de 3 niveaux'));
    hangingSign(eq, 'Z1b', 'Magasin kits : 2 racks × 3 niveaux', 4, 20.6, 0);
  }
  // ===== Z1c Kitting & consommables
  {
    const g = new THREE.Group(); eq.add(g);
    const racks = EQ('Racks bacs');
    racks.forEach((e, i) => { binRack(g, e.x, e.y, e.L, e.l, i === 0); addCollider(e.x, e.y, e.L, e.l); });
    table(g, 1.5, 3.4, 2.4, 0.9); table(g, 4.4, 3.4, 2.4, 0.9);
    addCollider(1.5, 3.4, 5.3, 0.9);
    for (let i = 0; i < 8; i++) boxAt(g, 1.6 + i * 0.6, 3.55, 0.3, 0.45, 0.9, 0.18, i % 3 ? M.binBlue : M.binYellow);
    // chariots de kitting
    for (const [x, y] of [[2, 5.4], [5, 5.4]]) {
      const c = new THREE.Group(); g.add(c);
      for (const s of [0.25, 0.65, 1.0]) boxAt(c, x, y, 1.0, 0.6, s, 0.03, M.galva);
      for (const [dx, dy] of [[0, 0], [0.97, 0], [0, 0.57], [0.97, 0.57]]) boxAt(c, x + dx, y + dy, 0.03, 0.03, 0.1, 1.0, M.galva);
      for (let i = 0; i < 3; i++) boxAt(c, x + 0.05 + i * 0.32, y + 0.08, 0.28, 0.42, 0.68, 0.17, M.binBlue);
      addCollider(x, y, 1.0, 0.6);
    }
    // cage de quarantaine
    boxAt(g, 6.3, 1.6, 1.2, 1.2, 0, 0.9, new THREE.MeshStandardMaterial({ color: 0xc23b22, roughness: 0.5, transparent: true, opacity: 0.85 }));
    plane(g, 1.0, 0.25, textMaterial(TX.signTexture({ title: 'QUARANTAINE', bg: '#c23b22', accent: '#ffffff', w: 512, h: 128 })), 6.9, 1.1, -2.81, 0);
    makePickable(g, zoneInfo('Z1c', 'Kitting et consommables : rivets, visserie, quarantaine'));
    hangingSign(eq, 'Z1c', 'Kitting et consommables', 4, 9.4, 0);
  }
  // ===== Z2 Empennage : 2 tables
  {
    const g = new THREE.Group(); eq.add(g);
    const tabs = EQ('Table empennage');
    tabs.forEach((e, i) => {
      table(g, e.x, e.y, e.L, e.l, 0.9);
      addCollider(e.x, e.y, e.L, e.l);
      if (i === 0) { const s = AC.buildStab(); s.rotation.y = Math.PI / 2; s.position.copy(P(e.x + 1.5, e.y + e.l - 0.15, 0.95)); g.add(s); }
      else { const r = AC.buildRudder(); r.rotation.x = -Math.PI / 2; r.position.copy(P(e.x + 1.0, e.y + 0.3, 0.92)); g.add(r); const r2 = AC.buildRudder(); r2.scale.set(0.8, 0.7, 1); r2.rotation.x = -Math.PI / 2; r2.position.copy(P(e.x + 2.4, e.y + 0.3, 0.92)); g.add(r2); }
    });
    // servante d'outillage
    boxAt(g, 13, 4.2, 0.8, 0.5, 0.1, 0.9, M.red); boxAt(g, 13, 4.2, 0.8, 0.5, 1.0, 0.04, M.darkGrey);
    addCollider(13, 4.2, 0.8, 0.5);
    makePickable(g, zoneInfo('Z2', 'Poste P2 : tables d’empennage'));
    hangingSign(eq, 'P2', 'Empennage et petits sous-ensembles', 12, 9.4, 0);
  }
  // ===== Z3 Ailes : 2 bâtis rotatifs (maillages CAO)
  {
    const g = new THREE.Group(); eq.add(g);
    const jigs = EQ('Bâti aile G').concat(EQ('Bâti aile D'));
    jigs.forEach((e, i) => {
      const src = i === 0 ? meshes.jig90 : meshes.jig;
      const m = src.clone(true);
      m.position.copy(P(e.x + e.L / 2, e.y + e.l / 2, 0));
      g.add(m);
      const sub = new THREE.Group(); sub.add(m); g.add(sub);
      makePickable(sub, Object.assign(zoneInfo('Z3', e.nom + (i === 0 ? ' : berceau à 90° (bord de fuite en haut)' : ' : berceau à 0° (extrados accessible)')), { extra: "Le berceau est un tube carré de 80 mm porté par un châssis bleu. Les 5 bras de nervure tiennent l'aile par un berceau inférieur profilé, qui épouse l'intrados (le dessous de l'aile), et par un collier supérieur en U, qui ferme l'extrados (le dessus). Le collier se verrouille avec une sauterelle GN 810 et une charnière : une fois fermé, l'aile ne peut pas tomber. La rotation se fait au volant de 300 mm, relié à un réducteur roue et vis de rapport 1:60. Ce réducteur est irréversible : même si l'opérateur lâche le volant, l'aile ne tourne pas toute seule, ce qui supprime le risque d'écrasement. L'effort au volant reste inférieur à 100 N, soit environ 93 N dans le pire cas (120 kg mal centrés). Une butée mécanique limite la rotation de 0 à 180°, le bord de fuite passant par le haut : au-delà, le bord de fuite heurterait le châssis. Le plateau se verrouille dans 5 positions, 0, 45, 90, 135 et 180°, par un doigt d'indexage. Des vérins règlent le calage du châssis et des contrepoids équilibrent le berceau." }));
      addCollider(e.x - 0.2, e.y - 0.3, e.L + 0.4, e.l + 0.6);
    });
    // chariot de nervures et pièces
    const c = new THREE.Group(); g.add(c);
    table(c, 17.5, 22.5, 2.0, 0.9, 0.85, M.galva);
    for (let i = 0; i < 9; i++) { const rb = new THREE.Mesh(new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(1.4, 0), new THREE.Vector2(1.2, 0.18), new THREE.Vector2(0.3, 0.2)]), { depth: 0.01, bevelEnabled: false }), M.alu); rb.position.copy(P(17.8, 22.6 + i * 0.08, 0.86)); rb.rotation.x = 0; c.add(rb); }
    addCollider(17.5, 22.5, 2, 0.9);
    stepPlatform(g, 15.4, 24.6, Math.PI / 2, 0.6);
    makePickable(c, zoneInfo('Z3', 'Pièces d’aile : nervures, longerons'));
    hangingSign(eq, 'P3', 'Ailes : 2 bâtis rotatifs (gauche et droite)', 15, 20.6, 0);
  }
  // ===== Z4 Fuselage : bâti + fuselage en cours + établi + portique
  {
    const g = new THREE.Group(); eq.add(g);
    const e = EQ('Bâti fuselage')[0];
    const jig = new THREE.Group(); g.add(jig);
    boxAt(jig, e.x, e.y + 0.1, e.L, 0.12, 0, 0.12, M.jigRed); boxAt(jig, e.x, e.y + e.l - 0.22, e.L, 0.12, 0, 0.12, M.jigRed);
    for (let i = 0; i < 4; i++) {
      const xx = e.x + 0.4 + i * 1.8;
      boxAt(jig, xx, e.y + 0.1, 0.12, e.l - 0.2, 0, 0.12, M.jigRed);
      boxAt(jig, xx, e.y + 0.2, 0.1, 0.1, 0.12, 0.55 - i * 0.03, M.jigRed); boxAt(jig, xx, e.y + e.l - 0.3, 0.1, 0.1, 0.12, 0.55 - i * 0.03, M.jigRed);
      boxAt(jig, xx - 0.05, e.y + 0.2, 0.2, e.l - 0.4, 0.62 - i * 0.03, 0.06, M.safetyYellow);
    }
    for (const [dx, dy] of [[0.1, 0], [e.L - 0.3, 0], [0.1, e.l - 0.1], [e.L - 0.3, e.l - 0.1]]) cyl(jig, 0.06, 0.05, e.x + dx, 0.06, -(e.y + dy), M.rubber, 10).rotation.x = Math.PI / 2;
    const fus = AC.buildFuselageInProgress(); fus.position.copy(P(e.x + e.L / 2 + 0.6, e.y + e.l / 2, 0.08)); g.add(fus);
    addCollider(e.x - 0.1, e.y - 0.1, e.L + 0.2, e.l + 0.2);
    stepPlatform(g, 21.2, 6.6, Math.PI, 0.8);
    stepPlatform(g, 22.6, 2.8, 0, 0.8);
    gantry(g, 18.6, e.y + e.l / 2, 4.2, 3.3, Math.PI / 2);
    const et = EQ('Établi')[0];
    table(g, et.x, et.y, et.L, et.l, 0.9, M.worktop, M.jigBlue);
    // panneau d'outils
    boxAt(g, et.x, et.y + et.l - 0.04, et.L, 0.03, 0.95, 0.9, M.mdfGrey);
    for (let i = 0; i < 10; i++) boxAt(g, et.x + 0.2 + i * 0.37, et.y + et.l - 0.08, 0.06, 0.03, 1.2 + (i % 3) * 0.15, 0.3, i % 2 ? M.red : M.black);
    addCollider(et.x, et.y, et.L, et.l);
    // touret de câblage, trains
    const harness = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.08, 10, 24), new THREE.MeshStandardMaterial({ color: 0x1b4e8f, roughness: 0.6 }));
    harness.position.copy(P(26.5, 6.5, 0.9)); harness.castShadow = true; g.add(harness);
    table(g, 25.8, 6.0, 1.4, 1.0, 0.75, M.galva);
    addCollider(25.8, 6.0, 1.4, 1.0);
    makePickable(g, zoneInfo('Z4', 'Poste P4 : bâti fuselage et fuselage en cours'));
    hangingSign(eq, 'P4', 'Fuselage et systèmes', 22, 9.4, 0);
  }
  // ===== QC2 : contrôle structure + tampon ailes
  {
    const g = new THREE.Group(); eq.add(g);
    boxAt(g, 23, 21, 1.2, 4.3, 0.15, 0.35, M.jigBlue);
    for (const [dx, dy] of [[0.1, 0.2], [1.0, 0.2], [0.1, 4.0], [1.0, 4.0]]) cyl(g, 0.08, 0.06, 23 + dx, 0.08, -(21 + dy), M.rubber, 10).rotation.x = Math.PI / 2;
    for (const dx of [0.35, 0.85]) {
      const w = AC.buildHalfWing(); w.rotation.z = Math.PI / 2; w.position.copy(P(23 + dx, 23.15, 2.05)); g.add(w);
    }
    for (const dy of [0.3, 2.15, 4.0]) boxAt(g, 23.1, 21 + dy, 1.0, 0.08, 0.5, 1.4, M.jigBlue);
    addCollider(22.9, 20.9, 1.4, 4.5);
    table(g, 25.2, 26.6, 1.8, 0.8, 0.9, new THREE.MeshStandardMaterial({ color: 0x2b2d30, roughness: 0.25 }));
    addCollider(25.2, 26.6, 1.8, 0.8);
    // projecteur sur trépied
    rod(g, P(26.8, 23.2, 0), P(26.8, 23.2, 1.8), 0.02, M.black);
    const fl = box(g, 0.35, 0.25, 0.08, 26.8, 1.9, -23.2, M.black); fl.rotation.x = -0.5;
    box(g, 0.3, 0.2, 0.01, 26.8, 1.88, -23.14, M.ledCool, false);
    makePickable(g, zoneInfo('Z3b', 'QC2 : contrôle structure avant peinture'));
    hangingSign(eq, 'QC2', 'Contrôle structure avant peinture', 25.5, 20.6, 0);
  }
  // ===== Bloc peinture REI 60 (x 29 à 44, y 20 à 30) : Z5a préparation, Z5b cabine, Z5c mélange, Z5e sas, Z5t local technique
  {
    const g = new THREE.Group(); eq.add(g);
    const wallH = 4.2, T = 0.15;
    const fw = (x, y, L, l, z0 = 0, h = wallH) => boxAt(g, x, y, L, l, z0, h, M.fireWall);
    // cloison pleine avec baies : axis 'x' (mur le long de x à y = fixed) ou 'y' (mur le long de y à x = fixed)
    const partition = (axis, fixed, a0, a1, gaps) => {
      const cuts = [a0, ...gaps.flat(), a1];
      for (let i = 0; i < cuts.length; i += 2) {
        const s0 = cuts[i], e0 = cuts[i + 1]; if (e0 - s0 < 0.01) continue;
        if (axis === 'x') { fw(s0, fixed, e0 - s0, T); addCollider(s0, fixed, e0 - s0, T); }
        else { fw(fixed, s0, T, e0 - s0); addCollider(fixed, s0, T, e0 - s0); }
      }
      for (const [s0, e0] of gaps) {
        if (axis === 'x') boxAt(g, s0, fixed, e0 - s0, T, 2.1, wallH - 2.1, M.fireWall);
        else boxAt(g, fixed, s0, T, e0 - s0, 2.1, wallH - 2.1, M.fireWall);
      }
    };
    const eiSign = (x, y, ry, w = 0.9) => plane(g, w, 0.22, textMaterial(TX.signTexture({ title: 'EI 60', bg: '#6a3d7a', accent: '#ffffff', w: 256, h: 64 })), x, 2.3, -y, ry);
    // cloison ouest (x = 29), vitrée dans sa partie haute
    boxAt(g, 29, 20, 0.15, 10, 0, 1.1, M.fireWall); boxAt(g, 29, 20, 0.15, 10, 3.0, wallH - 3.0, M.fireWall);
    boxAt(g, 29.05, 20, 0.05, 10, 1.1, 1.9, M.glass, { cast: false });
    for (let y = 20; y <= 30; y += 2.5) boxAt(g, 28.98, y - 0.04, 0.19, 0.08, 1.1, 1.9, M.steelGrey);
    addCollider(29, 20, 0.15, 10);
    // façade sur l'allée (y = 20) : porte coupe-feu EI 60 de 8 m (x 29 à 37), ouverte ; mur plein de x 37 à 44
    fw(37, 20, 7, T); addCollider(37, 20, 7, T);
    boxAt(g, 29, 20, 8, 0.3, 3.4, 0.8, M.fireWall);                                  // caisson du rideau relevé
    for (const x of [29.0, 36.85]) boxAt(g, x, 19.95, 0.15, 0.3, 0, 3.4, M.steelGrey);   // montants de la porte
    plane(g, 4.6, 0.5, textMaterial(TX.signTexture({ title: 'PORTE COUPE-FEU EI 60 : 8 m', sub: 'Bloc peinture : accès réglementé', bg: '#6a3d7a', accent: '#ffffff', w: 1024, h: 150 })), 33, 3.8, -19.94, 0);
    plane(g, 2.8, 0.45, textMaterial(TX.signTexture({ title: 'BLOC PEINTURE : ATEX', sub: 'Cloisonnement REI 60', bg: '#e2731c', fg: '#111', accent: '#111', w: 1024, h: 170 })), 40.5, 3.2, -19.94, 0);
    plane(g, 0.45, 0.45, textMaterial(TX.pictoTexture('Ex', '#f2c018', '#111', 'triangle')), 30.3, 2.2, -19.9, 0);
    // mur est (x = 43,85), côté bureaux B2
    fw(43.85, 20, 0.15, 10); addCollider(43.85, 20, 0.15, 10);
    // cloisons internes et portes de 1,2 m : Z5a-Z5c (x 37, y 21 à 22,2), Z5c-Z5e (x 41), Z5e-Z5t (y 25, x 42 à 43,2), cabine-Z5t (x 37, y 26,2 à 27,4)
    partition('y', 37, 20, 30, [[21, 22.2], [26.2, 27.4]]);
    partition('y', 41, 20, 25, [[21, 22.2]]);
    partition('x', 25, 37, 43.85, [[42, 43.2]]);
    eiSign(37.08, 21.6, Math.PI / 2, 0.9); eiSign(41.08, 21.6, Math.PI / 2, 0.9);
    // Z5a : tréteaux + stabilisateur en apprêt, bras d'aspiration
    for (const x of [30.2, 32.6]) { boxAt(g, x, 21.6, 0.08, 1.2, 0, 0.85, M.steelGrey); }
    const st = AC.buildStab(); st.material = M.primer; st.position.copy(P(31.6, 22.6, 0.9)); st.rotation.y = Math.PI / 2; g.add(st);
    rod(g, P(29.7, 23.7, 0), P(29.7, 23.7, 2.5), 0.05, M.galva); rod(g, P(29.7, 23.7, 2.5), P(30.6, 22.9, 1.5), 0.08, M.safetyYellow);
    addCollider(30.1, 21.5, 2.7, 1.4);
    // Z5b : cabine 8 × 5 m × 3,5 m (plan : x 29 à 37, y 24,5 à 29,5)
    const e = EQ('Cabine')[0];
    const cab = new THREE.Group(); g.add(cab);
    const ch = 3.5;
    const panel = new THREE.MeshStandardMaterial({ color: 0xc9d0d4, roughness: 0.5, metalness: 0.15 });
    boxAt(cab, e.x, e.y + e.l - 0.1, e.L, 0.1, 0, ch, panel);              // fond
    boxAt(cab, e.x, e.y, 0.1, e.l, 0, ch, panel);                          // côté ouest
    // côté est avec la porte de service vers le local technique (y 26,2 à 27,4)
    boxAt(cab, e.x + e.L - 0.1, e.y, 0.1, 26.2 - e.y, 0, ch, panel); boxAt(cab, e.x + e.L - 0.1, 27.4, 0.1, e.y + e.l - 27.4, 0, ch, panel);
    boxAt(cab, e.x + e.L - 0.1, 26.2, 0.1, 1.2, 2.1, ch - 2.1, panel);
    boxAt(cab, e.x, e.y, e.L, e.l, ch, 0.25, panel);                       // plafond filtrant
    // façade côté allée : porte pliante pleine largeur (8 m), ouverte, vantaux repliés aux deux extrémités
    boxAt(cab, e.x, e.y - 0.02, e.L, 0.12, 2.9, ch - 2.9, panel);
    for (const side of [-1, 1]) for (let i = 0; i < 6; i++) {
      const lx = side < 0 ? e.x + 0.2 + i * 0.26 : e.x + e.L - 0.2 - i * 0.26;
      const lf = box(cab, 0.5, 2.85, 0.03, lx, 1.45, -(e.y + 0.05 + (i % 2) * 0.18), panel);
      lf.rotation.y = (i % 2 ? 1 : -1) * 0.95;
    }
    boxAt(cab, e.x, e.y - 0.03, e.L, 0.03, 2.9, 0.06, M.safetyYellow, { cast: false }); // rail de la porte
    plane(cab, 2.4, 0.3, textMaterial(TX.signTexture({ title: 'CABINE 8 × 5 m : ATEX 1', bg: '#c8261c', accent: '#ffffff', w: 1024, h: 130 })), e.x + e.L / 2, 3.25, -(e.y - 0.06), 0);
    // grilles filtrantes (bandes sombres) sur le fond
    for (let i = 0; i < 6; i++) boxAt(cab, e.x + 1.0 + i * 1.2, e.y + e.l - 0.12, 0.8, 0.02, 0.4, 0.5, M.darkGrey, { cast: false });
    // caissons lumineux internes
    for (const yy of [e.y + 0.3, e.y + e.l - 0.45]) boxAt(cab, e.x + 0.3, yy, e.L - 0.6, 0.15, ch - 0.25, 0.12, M.ledCool, { cast: false });
    for (const xx of [e.x + 0.12]) boxAt(cab, xx, e.y + 0.4, 0.15, e.l - 0.8, 2.2, 0.8, M.ledCool, { cast: false });
    // grille de sol
    boxAt(cab, e.x + 0.1, e.y + 0.1, e.L - 0.2, e.l - 0.2, 0.0, 0.03, M.darkGrey, { cast: false });
    // groupe d'extraction + cheminée jusqu'au-dessus de la toiture
    boxAt(cab, e.x + e.L - 2.8, e.y + 1.2, 2.0, 2.0, ch + 0.25, 1.1, M.galva);
    cyl(cab, 0.45, 7.0, e.x + e.L - 1.8, ch + 1.35 + 3.5, -(e.y + 2.2), M.galva, 24);
    cyl(cab, 0.55, 0.5, e.x + e.L - 1.8, ch + 1.35 + 7.0, -(e.y + 2.2), M.galva, 24);
    // fuselage blanc en cours de peinture sur chariot
    const fus = new THREE.Mesh(AC.loftGeometry(), M.paintWhite); fus.castShadow = true;
    fus.position.copy(P(e.x + e.L / 2 + 0.2, e.y + e.l / 2 + 0.2, 0.25)); cab.add(fus);
    boxAt(cab, e.x + 1.6, e.y + e.l / 2 - 0.2, 4, 0.8, 0.1, 0.4, M.jigBlue);
    // lumière interne de la cabine
    const cl = new THREE.PointLight(0xf3f6ff, 18, 9, 1.6); cl.position.copy(P(e.x + e.L / 2, e.y + e.l / 2, 2.9)); cab.add(cl);
    animated.cabinLight = cl;
    addCollider(e.x + 0.3, e.y + 0.3, e.L - 0.6, e.l - 0.3);
    makePickable(cab, zoneInfo('Z5b', 'Cabine de peinture 8 × 5 m (ATEX zone 1 : 85 kW)'));
    makePickable(st, zoneInfo('Z5a'));

    // Z5c : mélange (x 37 à 41, y 20 à 25) : poste de mélange sous hotte (zone ATEX 1), 2 armoires EN 14470-1 (stock jour)
    const z5c = new THREE.Group(); g.add(z5c);
    table(z5c, 37.5, 22.8, 1.6, 0.9, 0.9, M.galva);
    for (const [dx, dy] of [[0.3, 0.25], [0.8, 0.6], [1.25, 0.3]]) cyl(z5c, 0.12, 0.2, 37.5 + dx, 1.0, -(22.8 + dy), M.binYellow, 14);
    boxAt(z5c, 37.4, 22.7, 1.8, 1.1, 2.1, 0.5, M.galva);                             // hotte aspirante
    rod(z5c, P(38.3, 23.25, 2.6), P(38.3, 23.25, 4.2), 0.18, M.galva, 12);
    boxAt(z5c, 37.4, 22.6, 2.0, 0.12, 0.0, 0.1, M.safetyYellow);                     // bac de rétention
    for (let i = 0; i < 2; i++) {
      boxAt(z5c, 38.0 + i * 1.15, 20.2, 1.1, 0.6, 0, 1.95, M.safetyYellow);
      boxAt(z5c, 38.55 + i * 1.15, 20.78, 0.02, 0.02, 0.3, 1.5, M.black);
      plane(z5c, 0.3, 0.3, textMaterial(TX.pictoTexture('!', '#f2c018', '#111', 'triangle')), 38.55 + i * 1.15, 1.6, -20.81, 0);
    }
    plane(z5c, 1.8, 0.35, textMaterial(TX.signTexture({ title: 'MÉLANGE PEINTURE : ATEX', bg: '#c8261c', accent: '#ffffff', w: 1024, h: 180 })), 39.0, 3.4, -24.9, 0).rotation.y = 0;
    plane(z5c, 1.8, 0.35, textMaterial(TX.signTexture({ title: 'ARMOIRES PEINTURE DU JOUR', bg: '#e2731c', fg: '#111', accent: '#111', w: 1024, h: 180 })), 39.0, 2.45, -20.3, Math.PI);
    addCollider(37.4, 22.7, 1.8, 1.1); addCollider(38.0, 20.2, 2.25, 0.6);
    makePickable(z5c, zoneInfo('Z5c', 'Local mélange peinture, 2 armoires de stock du jour (Z5c)'));

    // Z5e : sas des peintres (x 41 à 44, y 20 à 25) : casiers, banc, douche
    const z5e = new THREE.Group(); g.add(z5e);
    for (let i = 0; i < 4; i++) { boxAt(z5e, 43.3, 20.4 + i * 0.55, 0.5, 0.5, 0, 1.9, i % 2 ? M.rackBlue : M.steelGrey); }
    boxAt(z5e, 41.5, 20.3, 1.4, 0.35, 0.42, 0.05, M.plywood); boxAt(z5e, 41.6, 20.35, 0.05, 0.25, 0, 0.42, M.galva); boxAt(z5e, 42.8, 20.35, 0.05, 0.25, 0, 0.42, M.galva);
    glassRoom(z5e, 42.7, 22.7, 1.0, 1.1, 2.4, ['s', 'w', 'e', 'n']);
    boxAt(z5e, 42.9, 22.9, 0.04, 0.04, 1.2, 1.2, M.galva); cyl(z5e, 0.1, 0.03, 43.2, 2.35, -23.25, M.galva, 12);
    plane(z5e, 2.0, 0.35, textMaterial(TX.signTexture({ title: 'SAS PEINTRES : EPI, DOUCHE', bg: '#1f5fae', accent: '#ffffff', w: 1024, h: 180 })), 42.5, 3.2, -24.9, 0);
    addCollider(43.3, 20.4, 0.5, 2.2); addCollider(42.7, 22.7, 1.0, 1.1);
    makePickable(z5e, zoneInfo('Z5e', 'Sas des peintres (EPI et douche)'));

    // Z5t : local technique de la cabine (x 37 à 44, y 25 à 30) : 2 ventilateurs de 11 kW, batterie de chauffage de 60 kW, issue nord (x 40,5)
    const z5t = new THREE.Group(); g.add(z5t);
    for (const y of [26.2, 27.7]) {
      boxAt(z5t, 41.8, y, 1.8, 1.2, 0, 1.2, M.lightGrey); boxAt(z5t, 41.8, y, 1.8, 0.04, 0.9, 0.2, M.rackBlue);
      cyl(z5t, 0.28, 0.1, 42.7, 1.25, -(y + 0.6), M.darkGrey, 20);
    }
    boxAt(z5t, 37.4, 28.4, 1.8, 1.0, 0, 1.2, M.steelGrey); boxAt(z5t, 37.4, 28.4, 1.8, 0.04, 0.8, 0.3, M.jigRed);
    boxAt(z5t, 42.4, 25.3, 0.9, 0.3, 0.2, 1.8, M.partition);                          // armoire électrique
    rod(z5t, P(42.7, 27.0, 1.3), P(42.7, 27.0, 3.9), 0.22, M.galva, 12); rod(z5t, P(42.7, 28.5, 1.3), P(42.7, 28.5, 3.9), 0.22, M.galva, 12);
    plane(z5t, 2.6, 0.35, textMaterial(TX.signTexture({ title: 'LOCAL TECHNIQUE CABINE : ISSUE NORD', bg: '#6a3d7a', accent: '#ffffff', w: 1024, h: 150 })), 39.8, 3.2, -25.2, Math.PI);
    addCollider(41.8, 26.2, 1.8, 2.7); addCollider(37.4, 28.4, 1.8, 1.0);
    makePickable(z5t, zoneInfo('Z5t', 'Local technique de la cabine (ventilation et chauffage)'));
    hangingSign(eq, 'P5', 'Peinture : préparation et cabine', 33, 19.4, 0, 5.0);
  }
  // ===== Z6 Jonction finale : avion complet 6V-FAL, balances, portique, plateformes
  let aircraft;
  {
    const g = new THREE.Group(); eq.add(g);
    aircraft = AC.buildAircraft({ registration: '6V-FAL' });
    aircraft.position.copy(P(40, 14, 0)); g.add(aircraft);
    animated.props.push(aircraft.userData.prop);
    addCollider(36.6, 13.4, 6.6, 1.2); addCollider(38.7, 9.3, 1.7, 9.4); addCollider(36.4, 12.5, 1.1, 3.0);
    makePickable(aircraft, Object.assign(zoneInfo('Z6', 'Zenith STOL CH 750 : 6V-FAL (immatriculation fictive)'), { extra: 'Envergure 9,09 m · longueur 6,65 m · aile haute à corde constante 1,5 m · train tricycle · Rotax 912 à l’avant.' }));
    // balances de pesée (3)
    const b = EQ('Balances (3)')[0];
    const bal = new THREE.Group(); g.add(bal);
    for (let k2 = 0; k2 < 3; k2++) { boxAt(bal, b.x + k2 * 1.5 - 1.5, b.y, 0.6, 0.6, 0, 0.08, M.darkGrey); boxAt(bal, b.x + k2 * 1.5 - 1.45, b.y + 0.05, 0.5, 0.5, 0.08, 0.01, M.galva); }
    boxAt(bal, b.x + 1.8, b.y, 0.4, 0.3, 0, 1.0, M.lightGrey);
    makePickable(bal, zoneInfo('Z6', 'Balances de pesée-centrage (3)'));
    gantry(g, 42.6, 14, 5.2, 3.6, 0);
    stepPlatform(g, 38.2, 17.9, Math.PI, 1.3);
    stepPlatform(g, 38.2, 10.1, 0, 1.3);
    // servantes et chariot avionique
    boxAt(g, 42.9, 18.6, 0.9, 0.5, 0.1, 0.95, M.red); addCollider(42.9, 18.6, 0.9, 0.5);
    table(g, 35, 17.5, 1.2, 0.8, 0.85, M.galva); boxAt(g, 35.2, 17.7, 0.4, 0.3, 0.85, 0.25, M.black); addCollider(35, 17.5, 1.2, 0.8);
    hangingSign(eq, 'P6', 'Moteur, jonction finale, QC3 et pesée', 40, 19.6, 0, 5.4);
    hangingSign(eq, 'Z7', 'Sortie avion : corridor 12 m', 48, 14, Math.PI / 2, 5.6);
  }
  // ===== Z6b Préparation moteur + magasin outillage
  {
    const g = new THREE.Group(); eq.add(g);
    const e = EQ('Banc moteur')[0];
    table(g, e.x, e.y, e.L, e.l, 0.85, M.worktop, M.steelGrey);
    // bâti moteur avec Rotax
    const stand = new THREE.Group(); g.add(stand);
    boxAt(stand, 39.6, 4.0, 1.0, 0.8, 0, 0.08, M.jigBlue);
    rod(stand, P(40.1, 4.4, 0.08), P(40.1, 4.4, 0.95), 0.05, M.jigBlue);
    const eng = AC.buildRotax(); eng.position.copy(P(40.1, 4.4, 1.15)); eng.scale.setScalar(1.15); stand.add(eng);
    const eng2 = AC.buildRotax(); eng2.position.copy(P(40.4, 1.6, 1.05)); g.add(eng2);
    addCollider(e.x, e.y, e.L, e.l); addCollider(39.5, 3.9, 1.2, 1.0);
    // armoires d'outillage
    for (let i = 0; i < 5; i++) { boxAt(g, 43.25, 0.6 + i * 1.3, 0.6, 1.2, 0, 1.9, i % 2 ? M.red : M.rackBlue); }
    addCollider(43.2, 0.5, 0.7, 6.6);
    makePickable(g, zoneInfo('Z6b', 'Préparation du moteur : Rotax 912 sur banc'));
    hangingSign(eq, 'Z6b', 'Préparation moteur et outillage', 41, 7.6, 0, 5.0);
  }
  // ===== D Parc chariots / dollies
  {
    const g = new THREE.Group(); eq.add(g);
    for (const x of [28.6, 31.0]) {
      boxAt(g, x, 4.4, 2.0, 0.9, 0.15, 0.1, M.jigBlue);
      rod(g, P(x + 0.2, 4.85, 0.25), P(x + 1.0, 4.85, 1.6), 0.04, M.jigBlue); rod(g, P(x + 1.8, 4.85, 0.25), P(x + 1.0, 4.85, 1.6), 0.04, M.jigBlue);
      for (const dx of [0.15, 1.85]) for (const dy of [4.5, 5.2]) cyl(g, 0.07, 0.05, x + dx, 0.07, -dy, M.rubber, 10).rotation.x = Math.PI / 2;
      addCollider(x, 4.4, 2.0, 0.9);
    }
    boxAt(g, 33.6, 4.5, 3.6, 1.2, 0.2, 0.12, M.jigRed); for (const dx of [0.2, 3.3]) boxAt(g, 33.6 + dx, 4.6, 0.12, 1.0, 0.32, 0.5, M.jigRed);
    addCollider(33.6, 4.5, 3.6, 1.2);
    makePickable(g, zoneInfo('D', 'Parc chariots / dollies (ailes, fuselage)'));
  }
  // ===== Locaux techniques T1 compresseur, T2 TGBT, T3 déchets chimiques
  {
    const g = new THREE.Group(); eq.add(g);
    for (const x of [28, 32, 35, 38]) boxAt(g, x - 0.06, 0, 0.12, 4, 0, 3, M.partition);
    const fenceTex = TX.meshFenceTexture(); fenceTex.repeat.set(10, 3);
    const fenceMat = new THREE.MeshStandardMaterial({ map: fenceTex, transparent: true, alphaTest: 0.4, side: THREE.DoubleSide, metalness: 0.5, roughness: 0.4 });
    const fence = new THREE.Mesh(new THREE.PlaneGeometry(10, 3), fenceMat); fence.position.copy(P(33, 4, 1.5)); g.add(fence);
    boxAt(g, 28, 3.96, 10, 0.08, 2.95, 0.08, M.safetyYellow);
    // portes grillagées des trois locaux (positions de la 3D du dossier), fermées à clé : accès réservé
    const resTex = textMaterial(TX.signTexture({ title: 'ACCÈS RÉSERVÉ', bg: '#c0181d', accent: '#ffffff', w: 512, h: 110 }));
    for (const [x0, w] of [[29.5, 1.2], [33.9, 0.9], [36.2, 1.2]]) {
      for (const x of [x0 - 0.04, x0 + w - 0.02]) boxAt(g, x, 3.95, 0.06, 0.1, 0, 2.15, M.steelGrey);
      boxAt(g, x0, 3.95, w, 0.1, 2.1, 0.06, M.steelGrey); boxAt(g, x0, 3.97, w, 0.06, 0.05, 0.05, M.steelGrey);
      boxAt(g, x0 + w - 0.12, 3.9, 0.04, 0.04, 1.0, 0.14, M.black);
      plane(g, Math.min(0.9, w - 0.1), 0.19, resTex, x0 + w / 2, 1.55, -3.88, 0);
    }
    addCollider(28, 0, 10, 4.05);   // locaux techniques fermés à clé (portes grillagées) : on ne peut pas y entrer
    const c = EQ('Compresseur')[0];
    boxAt(g, c.x, c.y, c.L, c.l, 0, 1.6, new THREE.MeshStandardMaterial({ color: 0x3c6e8f, roughness: 0.45, metalness: 0.3 }));
    for (let i = 0; i < 6; i++) boxAt(g, c.x + 0.2 + i * 0.28, c.y + c.l, 0.18, 0.02, 0.9, 0.5, M.darkGrey, { cast: false });
    cyl(g, 0.4, 1.9, 31.2, 0.95, -1.2, M.galva, 20);
    boxAt(g, 29, 2.6, 0.8, 0.6, 0, 1.2, M.lightGrey);
    for (let i = 0; i < 4; i++) boxAt(g, 32.15 + i * 0.7, 0.1, 0.65, 0.5, 0, 2.0, M.lightGrey);
    plane(g, 0.4, 0.4, textMaterial(TX.pictoTexture('⚡', '#f2c018', '#111', 'triangle')), 33.5, 2.4, -4.05, 0);
    boxAt(g, 35.3, 0.3, 2.4, 1.6, 0, 0.2, M.safetyYellow);
    for (let i = 0; i < 6; i++) cyl(g, 0.29, 0.88, 35.7 + (i % 3) * 0.75, 0.64, -(0.75 + Math.floor(i / 3) * 0.7), i % 2 ? M.binBlue : M.binYellow, 18);
    makePickable(g, zoneInfo('T2', 'Locaux techniques : compresseur, TGBT 150 kVA, déchets chimiques'));
    plane(g, 3.6, 0.5, textMaterial(TX.signTexture({ title: 'Compresseur · TGBT 150 kVA · Déchets', code: 'T', w: 1024, h: 140 })), 33, 3.4, -4.06, 0);
  }
  // ===== B1 Vestiaires / sanitaires / infirmerie
  {
    const g = new THREE.Group(); eq.add(g);
    boxAt(g, 44, 0, 0.12, 8, 0, 3, M.partition);                                                   // cloison ouest (côté magasin outillage)
    // cloison nord : porte des vestiaires x 44,4 à 45,6 vers la baie P6, bandeau vitré x 46,5 à 49,5 (comme la 3D du dossier)
    boxAt(g, 44.12, 7.9, 0.28, 0.12, 0, 3, M.partition); boxAt(g, 45.6, 7.9, 4.4, 0.12, 0, 1.2, M.partition); boxAt(g, 45.6, 7.9, 0.9, 0.12, 1.2, 1.2, M.partition);
    boxAt(g, 49.5, 7.9, 0.5, 0.12, 1.2, 1.2, M.partition); boxAt(g, 45.6, 7.9, 4.4, 0.12, 2.4, 0.6, M.partition);
    boxAt(g, 46.5, 7.92, 3.0, 0.08, 1.2, 1.2, M.glass, { cast: false });
    boxAt(g, 44.4, 7.9, 1.2, 0.12, 2.1, 0.9, M.partition);                                          // linteau
    boxAt(g, 44.35, 7.88, 0.05, 0.16, 0, 2.1, M.steelGrey); boxAt(g, 45.6, 7.88, 0.05, 0.16, 0, 2.1, M.steelGrey);
    boxAt(g, 44.42, 6.72, 0.04, 1.18, 0, 2.05, M.lightGrey);                                          // vantail ouvert contre la cloison ouest
    boxAt(g, 44, 0, 6, 8, 3, 0.12, M.lightGrey);
    // 9 casiers contre la cloison ouest (x 44,14 à 44,64 ; y 0,85 à 4,88), entre l'extincteur du mur sud (x 44,5),
    // qui reste dégagé, et le vantail de la porte des vestiaires. La porte du personnel de la façade sud (x 46,2 à 47,8)
    // garde devant elle un passage libre sur toute sa largeur, jusqu'au banc (y 4,5).
    for (let i = 0; i < 9; i++) boxAt(g, 44.14, 0.85 + i * 0.45, 0.5, 0.43, 0, 1.9, i % 3 === 0 ? M.binBlue : M.steelGrey);
    boxAt(g, 46, 4.5, 2.5, 0.4, 0, 0.45, M.worktop);
    // sanitaires : 2 cabines de WC contre le mur est (x 48,6 à 50 ; y 0 à 3), portes vers l'ouest, lavabo et miroir
    {
      const faience = new THREE.MeshStandardMaterial({ color: 0xdfe6e8, roughness: 0.35 });
      const cab = new THREE.MeshStandardMaterial({ color: 0x5f8fa8, roughness: 0.5 });
      boxAt(g, 48.6, 0.02, 0.04, 2.98, 0.12, 2.0, cab);                                    // façade des cabines
      boxAt(g, 48.6, 1.5, 1.4, 0.04, 0.12, 2.0, cab); boxAt(g, 48.6, 2.98, 1.4, 0.04, 0.12, 2.0, cab);
      for (const y0 of [0.2, 1.7]) {
        boxAt(g, 48.58, y0 + 0.1, 0.03, 0.75, 0.13, 1.85, new THREE.MeshStandardMaterial({ color: 0x4d7a92, roughness: 0.5 }));   // porte
        boxAt(g, 48.55, y0 + 0.75, 0.03, 0.05, 1.0, 0.03, M.galva);
        boxAt(g, 49.45, y0 + 0.35, 0.4, 0.55, 0, 0.42, faience); boxAt(g, 49.8, y0 + 0.4, 0.18, 0.45, 0.42, 0.4, faience);   // cuvette, réservoir
      }
      plane(g, 0.5, 0.18, textMaterial(TX.signTexture({ title: 'WC', bg: '#1F3B73', accent: '#ffffff', w: 256, h: 92 })), 48.56, 2.25, -1.5, -Math.PI / 2);
      boxAt(g, 47.95, 0.12, 0.6, 0.45, 0.82, 0.06, faience); boxAt(g, 48.05, 0.12, 0.4, 0.35, 0, 0.82, M.lightGrey);   // lavabo
      cyl(g, 0.02, 0.18, 48.25, 0.97, -0.2, M.galva, 6);
      boxAt(g, 47.97, 0.02, 0.56, 0.02, 1.1, 0.7, new THREE.MeshStandardMaterial({ color: 0xcfd8dc, roughness: 0.05, metalness: 0.9 }));   // miroir
      addCollider(48.6, 0, 1.4, 3.02); addCollider(47.95, 0.12, 0.6, 0.45);
    }
    // infirmerie : lit d'examen, armoire à pharmacie, douche oculaire, contre le mur est (x 49 à 50 ; y 5,3 à 7,8)
    {
      boxAt(g, 49.1, 5.4, 0.85, 1.9, 0.62, 0.12, new THREE.MeshStandardMaterial({ color: 0x2f7d6d, roughness: 0.6 }));   // matelas
      boxAt(g, 49.15, 5.45, 0.75, 1.8, 0.25, 0.37, M.lightGrey);
      for (const [dx, dy] of [[0.05, 0.05], [0.7, 0.05], [0.05, 1.75], [0.7, 1.75]]) boxAt(g, 49.15 + dx, 5.45 + dy, 0.05, 0.05, 0, 0.25, M.galva);
      boxAt(g, 49.2, 7.05, 0.6, 0.28, 0.74, 0.12, M.white);                                 // oreiller
      boxAt(g, 49.7, 3.6, 0.28, 0.9, 1.1, 0.75, M.white);                                   // armoire à pharmacie murale
      plane(g, 0.3, 0.3, textMaterial(TX.pictoTexture('+', '#0f8a46', '#ffffff')), 49.69, 1.5, -4.05, -Math.PI / 2);
      plane(g, 1.4, 0.24, textMaterial(TX.signTexture({ title: 'Infirmerie · premiers secours', bg: '#0f8a46', accent: '#ffffff', w: 1024, h: 176 })), 49.97, 2.4, -6.35, -Math.PI / 2);
      addCollider(49.1, 5.4, 0.9, 1.9); addCollider(49.7, 3.6, 0.3, 0.9);
    }
    plane(g, 2.4, 0.4, textMaterial(TX.signTexture({ title: 'Vestiaires · Sanitaires · Infirmerie', code: 'B1', w: 1024, h: 170 })), 43.92, 2.6, -4, -Math.PI / 2);
    addCollider(44, 0, 0.12, 8); addCollider(44, 7.9, 0.4, 0.12); addCollider(45.6, 7.9, 4.4, 0.12);   // cloisons (porte des vestiaires x 44,4 à 45,6)
    addCollider(44.42, 6.72, 0.04, 1.18);                                                               // vantail ouvert
    addCollider(44.14, 0.85, 0.5, 4.05); addCollider(46, 4.5, 2.5, 0.4);                            // casiers, banc
    makePickable(g, zoneInfo('B1'));
  }
  // ===== B2 Bureaux vitrés
  {
    const g = new THREE.Group(); eq.add(g);
    glassRoom(g, 44, 21, 6, 9, 3.0, ['s'], { s: [[44.2, 45.1]] });                 // porte d'entrée vitrée côté hall (x 44,2 à 45,1)
    // cloison vitrée intérieure x 46,5, avec deux passages : bureau qualité (y 23 à 23,9) et salle de réunion (y 27,6 à 28,6)
    for (const [y0, y1] of [[21, 23.0], [23.9, 27.6], [28.6, 30]]) { boxAt(g, 46.5, y0, 0.1, y1 - y0, 0, 3, M.glass, { cast: false }); addCollider(46.5, y0, 0.1, y1 - y0); }
    desk(g, 44.85, 22.0, 0); desk(g, 44.85, 24.4, 0);
    // bureau qualité : poste de travail, armoires de dossiers et cloison vitrée (x 46,5 à 50, y 21 à 24,7)
    const q = new THREE.Group(); g.add(q);
    boxAt(q, 46.5, 24.7, 3.5, 0.08, 0, 3, M.glass, { cast: false }); boxAt(q, 46.5, 24.7, 3.5, 0.08, 0, 0.9, M.partitionBlue);
    desk(q, 47.0, 22.2, 0);
    for (let i = 0; i < 4; i++) boxAt(q, 49.3, 21.4 + i * 0.85, 0.5, 0.8, 0, 2.0, M.mdfGrey);
    plane(q, 1.8, 0.3, textMaterial(TX.signTexture({ title: 'BUREAU QUALITÉ : ANACIM', bg: '#1F3B73', accent: '#ffffff', w: 1024, h: 150 })), 48.2, 2.6, -24.6, 0);
    addCollider(49.3, 21.4, 0.5, 3.3);
    makePickable(q, Object.assign(zoneInfo('B2', 'Bureau qualité et documentation ANACIM'), { safety: SAFETY.Q }));
    // salle de réunion
    boxAt(g, 47.4, 25.5, 2.2, 1.2, 0.72, 0.04, M.worktop); boxAt(g, 48.3, 25.9, 0.4, 0.4, 0, 0.72, M.darkGrey);
    for (const [x, y] of [[47.6, 25.1], [48.6, 25.1], [47.6, 26.9], [48.6, 26.9]]) chair(g, x, y);
    boxAt(g, 49.8, 25.3, 0.05, 1.6, 1.0, 0.9, new THREE.MeshStandardMaterial({ map: TX.screenTexture(3), emissive: 0xffffff, emissiveMap: TX.screenTexture(3), emissiveIntensity: 0.5 }));
    plane(g, 2.4, 0.4, textMaterial(TX.signTexture({ title: 'Bureaux · Production · Qualité', code: 'B2', w: 1024, h: 170 })), 47, 3.35, -20.9, 0);
    addCollider(44.85, 22.0, 1.6, 0.8); addCollider(44.85, 24.4, 1.6, 0.8); addCollider(47.0, 22.2, 1.6, 0.8);   // bureaux
    addCollider(47.4, 25.5, 2.2, 1.2); addCollider(46.6, 24.66, 3.4, 0.12);                               // table de réunion, cloison du bureau qualité
    makePickable(g, zoneInfo('B2'));
  }
  // ===== Brasseurs d'air HVLS (Ø 7,3 m) suspendus sous la toiture, mêmes positions que la 3D du dossier (hall_3d.py)
  {
    const g = new THREE.Group(); eq.add(g);
    const blanc = new THREE.MeshStandardMaterial({ color: 0xe6e9ec, roughness: 0.45, metalness: 0.35 });
    const bout = new THREE.MeshStandardMaterial({ color: 0xeb6834, roughness: 0.5 });
    const marine = new THREE.MeshStandardMaterial({ color: 0x1f3b73, roughness: 0.5 });
    // le brasseur de la réception est décalé de 5 à 7,2 m vers l'est : à x = 5, sa tige traverserait le tablier relevé de la porte 1 (x 0,2 à 6,4 ; à 6,75 m)
    for (const [fx, fy] of [[7.2, 17], [15, 5], [25, 5], [15, 15], [25, 15], [15, 25]]) {
      const x0 = 10 * Math.floor(fx / 10), zb = fx < 10 ? 6.95 : 6.72;                     // au-dessus du tablier de la porte 1
      boxAt(g, x0 + 0.12, fy - 0.1, 9.76, 0.2, zb, 0.17, M.steelGrey, { cast: false });     // poutre entre deux fermes
      cyl(g, 0.05, zb - 5.92, fx, (zb + 5.92) / 2, -fy, M.galva, 10, false);                // tige
      cyl(g, 0.3, 0.33, fx, 5.78, -fy, blanc, 24, false);                                     // moteur
      const rotor = new THREE.Group(); rotor.position.set(fx, 5.56, -fy); g.add(rotor);
      cyl(rotor, 0.22, 0.12, 0, 0, 0, marine, 24, false);
      for (let i = 0; i < 6; i++) {
        const bras = new THREE.Group(); bras.rotation.y = i * Math.PI / 3; rotor.add(bras);
        const pale = new THREE.Mesh(boxGeo(3.3, 0.035, 0.4), blanc); pale.position.set(1.95, 0, 0); pale.rotation.x = 0.12; bras.add(pale);
        const tip = new THREE.Mesh(boxGeo(0.3, 0.04, 0.4), bout); tip.position.set(3.5, 0, 0); tip.rotation.x = 0.12; bras.add(tip);
      }
      const ph = Math.random() * 6;
      const one = mergeLocal(rotor);   // moyeu, pales et embouts : un seul maillage (un appel de dessin par brasseur)
      (one || rotor.children[0]).onBeforeRender = () => { rotor.rotation.y = ph + performance.now() / 1000 * 0.9; };   // rotation lente (≈ 9 tr/min)
      animated.props.push(rotor);   // exclu de la fusion des géométries (pièce mobile)
    }
    makePickable(g, { title: "Brasseurs d'air HVLS", subtitle: '6 ventilateurs de plafond de 7,3 m de diamètre', code: 'V',
      tasks: ["Brassent l'air du hall pour le confort des opérateurs (sensation de fraîcheur de 3 à 4 °C).", 'Délestables en cas de pointe électrique, comme la climatisation.'] });
  }
  // ===== Extincteurs, RIA (positions du plan HSE, lues dans hse.js)
  {
    const g = new THREE.Group(); eq.add(g);
    // fixation murale face à la pièce : mur sud (y 0), nord (y 30), ouest (x 0) ou est (x 50)
    const mount = (x, y) => {
      if (y <= 1.5) return { x, y: 0.02, ry: Math.PI };
      if (y >= 28.5) return { x, y: 29.98, ry: 0 };
      if (x <= 1) return { x: 0.02, y, ry: Math.PI / 2 };
      if (x >= 49) return { x: 49.98, y, ry: -Math.PI / 2 };
      return null;
    };
    for (const [x, y] of EXTINGUISHERS) {
      const m = mount(x, y);
      const e = m ? extinguisher(g, m.x, m.y, 0.4, m.ry) : extinguisher(g, x, y, 0, 0);
      if (!m) { rod(e, new THREE.Vector3(0, 0, -0.02), new THREE.Vector3(0, 1.0, -0.02), 0.025, M.red, 8); box(e, 0.35, 0.03, 0.35, 0, 0.015, 0.05, M.red); }
      makePickable(e, { title: 'Extincteur 6 kg ABC', subtitle: 'Moyens de secours : plan HSE', code: 'HSE', tasks: [], safety: "Le site compte 15 extincteurs. Les 14 du hall, placés à moins de 15 m de tous les postes, sont 13 extincteurs à poudre de 6 kg, qui couvrent les feux de solides, de liquides et de gaz (classes ABC), et un extincteur à CO2 de 5 kg au TGBT. Le quinzième, sur roues (50 kg de poudre), est sur l'aire de point fixe. Tous sont vérifiés une fois par an." });
    }
    const riaTex = textMaterial(TX.pictoTexture('RIA\nDN 25'));
    for (const [x, y] of RIA) {
      const r = new THREE.Group(); g.add(r);
      // le RIA proche des bureaux B2 est fixé sur la cloison sud de B2 (y 21), face à l'allée
      const m = (x > 44 && y > 20 && y < 22) ? { x, y: 20.98, ry: 0 } : mount(x, y);
      r.position.copy(P(m.x, m.y, 1.2)); r.rotation.y = m.ry;
      box(r, 0.75, 0.75, 0.25, 0, 0, 0.12, M.red);
      const lab = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5), riaTex); lab.position.set(0, 0, 0.251); r.add(lab);
      makePickable(r, { title: "Robinet d'incendie armé (RIA DN 25)", subtitle: 'Moyens de secours : plan HSE', code: 'HSE', tasks: [], safety: "Les 4 RIA couvrent la totalité du hall avec 30 m de tuyau chacun, et une détection incendie généralisée complète le dispositif." });
    }
  }

  buildDetails(eq, data, DATA.bal);
  return { root, hall, aircraft };
}

function glassRoom(g, x, y, L, l, h, glazed, doors = {}) {
  const sides0 = { s: [x, y, L, 0.08], n: [x, y + l - 0.08, L, 0.08], w: [x, y, 0.08, l], e: [x + L - 0.08, y, 0.08, l] };
  // découpe des parois autour des portes ; chaque tronçon est aussi un obstacle (les portes restent franchissables)
  const segs = [];
  for (const k of Object.keys(sides0)) {
    const [a, b, c, d] = sides0[k]; const horiz = c > d; let pos = horiz ? a : b; const fin = horiz ? a + c : b + d;
    for (const [d0, d1] of (doors[k] || []).slice().sort((u, v) => u[0] - v[0])) {
      if (d0 > pos) segs.push([k, horiz ? [pos, b, d0 - pos, d] : [a, pos, c, d0 - pos]]);
      boxAt(g, horiz ? d0 - 0.05 : a - 0.01, horiz ? b - 0.01 : d0 - 0.05, horiz ? 0.05 : c + 0.02, horiz ? d + 0.02 : 0.05, 0, 2.2, M.steelGrey);
      boxAt(g, horiz ? d1 : a - 0.01, horiz ? b - 0.01 : d1, horiz ? 0.05 : c + 0.02, horiz ? d + 0.02 : 0.05, 0, 2.2, M.steelGrey);
      boxAt(g, horiz ? d0 : a, horiz ? b : d0, horiz ? d1 - d0 : c, horiz ? d : d1 - d0, 2.2, h - 2.2, M.glass, { cast: false });   // imposte vitrée
      if (horiz) {   // vantail vitré ouvert à 90° vers l'intérieur, contre le montant de départ
        const yy = k === 's' ? b + d : b - (d1 - d0) + 0.05, ll = d1 - d0 - 0.05;
        boxAt(g, d0, yy, 0.04, ll, 0.02, 2.13, M.glassTint, { cast: false });
        boxAt(g, d0 - 0.005, yy, 0.05, ll, 0.02, 0.1, M.steelGrey); boxAt(g, d0 - 0.005, yy, 0.05, ll, 2.05, 0.1, M.steelGrey);
        boxAt(g, d0 - 0.03, yy + ll * 0.75, 0.1, 0.03, 0.95, 0.3, M.galva);
        addCollider(d0, yy, 0.04, ll);
      }
      pos = d1;
    }
    if (fin > pos) segs.push([k, horiz ? [pos, b, fin - pos, d] : [a, pos, c, fin - pos]]);
  }
  for (const [k, [a, b, c, d]] of segs) addCollider(a, b, c, d);
  for (const [k, [a, b, c, d]] of segs) {
    if (glazed.includes(k)) {
      boxAt(g, a, b, c, d, 0, 0.9, M.partitionBlue);
      boxAt(g, a, b, c, d, 0.9, h - 0.9, M.glass, { cast: false });
      const n = Math.max(1, Math.round(Math.max(c, d) / 1.5));   // au moins 1 (tronçon court près d'une porte)
      for (let i = 0; i <= n; i++) {
        if (c > d) boxAt(g, a + i * c / n - 0.03, b, 0.06, d + 0.02, 0.9, h - 0.9, M.steelGrey);
        else boxAt(g, a, b + i * d / n - 0.03, c + 0.02, 0.06, 0.9, h - 0.9, M.steelGrey);
      }
    } else boxAt(g, a, b, c, d, 0, h, M.partition);
  }
  boxAt(g, x, y, L, l, h, 0.12, M.lightGrey);
  // dalles LED
  for (let i = 0.8; i < L; i += 1.8) for (let j = 0.8; j < l; j += 1.8) boxAt(g, x + i - 0.3, y + j - 0.3, 0.6, 0.6, h - 0.02, 0.02, M.ledPanel, { cast: false });
}

function chair(g, x, y) {
  boxAt(g, x - 0.22, y - 0.22, 0.44, 0.44, 0.45, 0.06, M.black);
  boxAt(g, x - 0.22, y + 0.18, 0.44, 0.05, 0.5, 0.45, M.black);
  cyl(g, 0.025, 0.42, x, 0.22, -y, M.galva, 6);
}
function desk(g, x, y) {
  boxAt(g, x, y, 1.6, 0.8, 0.72, 0.04, M.white);
  boxAt(g, x, y, 0.04, 0.8, 0, 0.72, M.midGrey); boxAt(g, x + 1.56, y, 0.04, 0.8, 0, 0.72, M.midGrey);
  const scr = new THREE.MeshStandardMaterial({ map: TX.screenTexture(Math.floor(x * 7 + y)), emissive: 0xffffff, emissiveMap: TX.screenTexture(Math.floor(x * 7 + y)), emissiveIntensity: 0.6 });
  boxAt(g, x + 0.55, y + 0.6, 0.55, 0.03, 0.85, 0.34, scr);
  boxAt(g, x + 0.8, y + 0.62, 0.05, 0.05, 0.76, 0.1, M.black);
  chair(g, x + 0.8, y - 0.4);
}
