// Modèles procéduraux du Zenith STOL CH 750 (envergure 9,09 m, longueur 6,65 m, corde 1,5 m).
// Repère local : x vers l'avant (nez), y vers le haut, z latéral.
import * as THREE from 'three';
import { M } from './materials.js';
import * as TX from './textures.js';
import { rod, box } from './util.js';

const SPAN = 9.09, CHORD = 1.5;

// Stations du fuselage (x, demi-largeur, demi-hauteur, y centre, exposant superellipse)
const STATIONS = [
  [3.02, 0.06, 0.06, 1.00, 2.2],
  [2.95, 0.24, 0.24, 1.00, 2.4],
  [2.55, 0.40, 0.38, 1.02, 3.0],
  [2.00, 0.48, 0.48, 1.06, 3.4],
  [1.55, 0.54, 0.56, 1.13, 3.8],
  [1.10, 0.565, 0.66, 1.24, 4.2],
  [0.40, 0.57, 0.67, 1.25, 4.4],
  [-0.40, 0.56, 0.62, 1.30, 4.2],
  [-1.10, 0.44, 0.47, 1.40, 3.6],
  [-1.90, 0.30, 0.33, 1.50, 3.0],
  [-2.70, 0.17, 0.22, 1.58, 2.6],
  [-3.25, 0.08, 0.13, 1.62, 2.4],
  [-3.30, 0.01, 0.02, 1.62, 2.2]
];

function sampleStations(n = 48) {
  const cA = new THREE.CatmullRomCurve3(STATIONS.map(s => new THREE.Vector3(s[0], s[1], s[2])), false, 'centripetal');
  const cB = new THREE.CatmullRomCurve3(STATIONS.map(s => new THREE.Vector3(s[0], s[3], s[4])), false, 'centripetal');
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n; const a = cA.getPoint(t), b = cB.getPoint(t);
    out.push({ x: a.x, w: Math.max(0.005, a.y), h: Math.max(0.005, a.z), yc: b.y, e: b.z });
  }
  return out;
}

// Coque lissée par superellipses. Options : plage angulaire, plage en x, facteur d'échelle
export function loftGeometry({ th0 = 0, th1 = Math.PI * 2, xMin = -99, xMax = 99, scale = 1, seg = 40, rings = 56 } = {}) {
  const st = sampleStations(rings).filter(s => s.x >= xMin && s.x <= xMax);
  const pos = [], uv = [], idx = [];
  const xs = STATIONS.map(s => s[0]); const X0 = Math.min(...xs), X1 = Math.max(...xs);
  const Y0 = 0.45, Y1 = 1.95;
  for (let i = 0; i < st.length; i++) {
    const s = st[i];
    for (let j = 0; j <= seg; j++) {
      const th = th0 + (th1 - th0) * j / seg;
      const c = Math.cos(th), sn = Math.sin(th);
      const z = s.w * scale * Math.sign(c) * Math.pow(Math.abs(c), 2 / s.e);
      const y = s.yc + s.h * scale * Math.sign(sn) * Math.pow(Math.abs(sn), 2 / s.e);
      pos.push(s.x, y, z);
      uv.push((s.x - X0) / (X1 - X0), (y - Y0) / (Y1 - Y0));
    }
  }
  for (let i = 0; i < st.length - 1; i++) for (let j = 0; j < seg; j++) {
    const a = i * (seg + 1) + j, b = a + seg + 1;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

// Profil NACA 4 chiffres (bord d'attaque en 0, bord de fuite en -chord selon x)
function airfoilShape(chord, m = 0.04, p = 0.4, t = 0.15, n = 28) {
  const up = [], lo = [];
  for (let i = 0; i <= n; i++) {
    const b = (i / n) * Math.PI; const xc = (1 - Math.cos(b)) / 2;
    const yt = 5 * t * (0.2969 * Math.sqrt(xc) - 0.126 * xc - 0.3516 * xc ** 2 + 0.2843 * xc ** 3 - 0.1036 * xc ** 4);
    const yc = xc < p ? m / (p * p) * (2 * p * xc - xc * xc) : m / ((1 - p) ** 2) * ((1 - 2 * p) + 2 * p * xc - xc * xc);
    up.push([-xc * chord, (yc + yt) * chord]); lo.push([-xc * chord, (yc - yt) * chord]);
  }
  const s = new THREE.Shape();
  s.moveTo(up[n][0], up[n][1]);
  for (let i = n - 1; i >= 0; i--) s.lineTo(up[i][0], up[i][1]);
  for (let i = 1; i <= n; i++) s.lineTo(lo[i][0], lo[i][1]);
  s.closePath();
  return s;
}
export function wingGeometry(chord, span, t = 0.15) {
  const g = new THREE.ExtrudeGeometry(airfoilShape(chord, 0.04, 0.4, t), { depth: span, bevelEnabled: false, curveSegments: 4 });
  g.translate(0, 0, -span / 2); g.computeVertexNormals();
  return g;
}

function propeller(mat) {
  const g = new THREE.Group();
  const blade = new THREE.BoxGeometry(0.03, 0.82, 0.11); blade.translate(0, 0.47, 0);
  for (let k = 0; k < 3; k++) {
    const piv = new THREE.Group(); piv.rotation.x = k * Math.PI * 2 / 3; const bb = new THREE.Mesh(blade, mat);
    bb.rotation.y = 0.25; bb.castShadow = true; piv.add(bb); g.add(piv);
  }
  const sp = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.36, 24), M.paintBlue); sp.rotation.z = -Math.PI / 2; sp.position.x = 0.12; sp.castShadow = true;
  g.add(sp);
  return g;
}

function wheel(r, w) {
  const g = new THREE.Group();
  const tire = new THREE.Mesh(new THREE.TorusGeometry(r * 0.72, r * 0.3, 12, 28), M.rubber); tire.castShadow = true;
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.45, r * 0.45, w * 0.8, 20), M.lightGrey); hub.rotation.x = Math.PI / 2;
  tire.scale.z = w / (r * 0.6);
  g.add(tire, hub);
  return g;
}

// ------------------- Avion complet (livrée blanche, liseré, 6V-FAL) -------------------
export function buildAircraft({ registration = '6V-FAL' } = {}) {
  const ac = new THREE.Group(); ac.name = 'CH750';
  const livery = new THREE.MeshPhysicalMaterial({ map: TX.liveryTexture(), roughness: 0.25, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.08 });
  const body = new THREE.Mesh(loftGeometry(), livery); body.castShadow = true; body.receiveShadow = true; ac.add(body);
  // verrière (portes vitrées bombées, pare-brise, toit transparent)
  const glass = new THREE.Mesh(loftGeometry({ th0: 0.22, th1: Math.PI - 0.22, xMin: -0.5, xMax: 1.62, scale: 1.012, seg: 30 }), M.glassTint);
  ac.add(glass);
  // montants de porte
  for (const s of [-1, 1]) {
    box(ac, 0.05, 0.62, 0.02, 0.42, 1.6, s * 0.585, M.paintWhite);
    box(ac, 0.05, 0.62, 0.02, -0.45, 1.6, s * 0.575, M.paintWhite);
  }
  // aile haute à corde constante + becs fixes + saumons
  const wing = new THREE.Mesh(wingGeometry(CHORD, SPAN), M.paintWhite);
  wing.position.set(1.15, 1.92, 0); wing.castShadow = true; wing.receiveShadow = true; ac.add(wing);
  const slatG = wingGeometry(0.26, SPAN - 1.4, 0.12);
  const slat = new THREE.Mesh(slatG, M.paintWhite); slat.position.set(1.36, 1.86, 0); slat.rotation.z = 0.18; slat.castShadow = true; ac.add(slat);
  for (const s of [-1, 1]) {
    const tip = new THREE.Mesh(wingGeometry(CHORD, 0.08), M.paintBlue); tip.position.set(1.15, 1.92, s * (SPAN / 2 + 0.04)); ac.add(tip);
    // haubans en V
    const top = new THREE.Vector3(0.45, 1.92, s * 2.6);
    const st1 = rod(ac, new THREE.Vector3(0.75, 0.75, s * 0.5), top, 0.035, M.paintWhite);
    const st2 = rod(ac, new THREE.Vector3(-0.15, 0.78, s * 0.5), new THREE.Vector3(0.1, 1.92, s * 2.6), 0.03, M.paintWhite);
    st1.scale.x = 1.6; st2.scale.x = 1.6;
    // train principal (lame ressort) + roue
    const leg = rod(ac, new THREE.Vector3(0.25, 0.62, s * 0.42), new THREE.Vector3(0.2, 0.32, s * 0.98), 0.04, M.darkGrey);
    leg.scale.z = 2;
    const w = wheel(0.3, 0.17); w.position.set(0.2, 0.3, s * 1.06); ac.add(w);
    // carénage de roue principale
    const pant = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.62), M.paintWhite);
    pant.scale.set(0.44, 0.34, 0.11); pant.position.set(0.18, 0.29, s * 1.06); pant.castShadow = true; ac.add(pant);
  }
  // train avant
  rod(ac, new THREE.Vector3(2.05, 0.7, 0), new THREE.Vector3(2.25, 0.25, 0), 0.04, M.darkGrey);
  const nw = wheel(0.2, 0.12); nw.position.set(2.25, 0.2, 0); ac.add(nw);
  const npant = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.62), M.paintWhite);
  npant.scale.set(0.3, 0.24, 0.085); npant.position.set(2.24, 0.2, 0); npant.castShadow = true; ac.add(npant);
  // empennage : stabilisateur monobloc, dérive + gouverne bleue
  const stab = new THREE.Mesh(wingGeometry(0.9, 2.8, 0.1), M.paintWhite); stab.position.set(-2.45, 1.62, 0); stab.rotation.z = -0.05; stab.castShadow = true; ac.add(stab);
  const finS = new THREE.Shape(); finS.moveTo(-2.1, 1.7); finS.lineTo(-2.85, 2.55); finS.lineTo(-3.02, 2.62); finS.lineTo(-3.05, 1.65); finS.closePath();
  const fin = new THREE.Mesh(new THREE.ExtrudeGeometry(finS, { depth: 0.06, bevelEnabled: false }), M.paintWhite); fin.position.z = -0.03; fin.castShadow = true; ac.add(fin);
  const rudS = new THREE.Shape(); rudS.moveTo(-3.07, 1.35); rudS.lineTo(-3.07, 2.64); rudS.lineTo(-3.3, 2.6); rudS.lineTo(-3.45, 2.25); rudS.lineTo(-3.45, 1.45); rudS.closePath();
  const rud = new THREE.Mesh(new THREE.ExtrudeGeometry(rudS, { depth: 0.05, bevelEnabled: false }), M.paintBlue); rud.position.z = -0.025; rud.castShadow = true; ac.add(rud);
  // immatriculation fictive sur le cône arrière (deux côtés lisibles)
  const regMat = new THREE.MeshStandardMaterial({ map: TX.registrationTexture(registration), transparent: true, roughness: 0.3, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  for (const s of [-1, 1]) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 0.27), regMat);
    p.position.set(-1.5, 1.42, s * 0.405); p.rotation.y = s > 0 ? 0 : Math.PI; p.rotation.z = 0;
    // inclinaison suivant la conicité
    p.rotation.y += -s * 0.16;
    ac.add(p);
  }
  // hélice tripale
  const prop = propeller(M.darkGrey); prop.position.set(3.0, 1.0, 0); ac.add(prop); ac.userData.prop = prop;
  ac.traverse(o => { if (o.isMesh) { o.castShadow = o.material !== M.glassTint; o.receiveShadow = true; } });
  return ac;
}

// ------------------- Fuselage en cours d'assemblage (P4) -------------------
export function buildFuselageInProgress() {
  const g = new THREE.Group();
  // peau inférieure et flancs bas posés (aluminium)
  const skin = new THREE.Mesh(loftGeometry({ th0: Math.PI + 0.05, th1: Math.PI * 2 - 0.05, xMin: -3.0, xMax: 1.6 }), M.alu);
  skin.castShadow = true; g.add(skin);
  // un flanc gauche partiellement posé
  const side = new THREE.Mesh(loftGeometry({ th0: Math.PI * 0.55, th1: Math.PI * 1.02, xMin: -2.2, xMax: 0.3 }), M.alu); side.castShadow = true; g.add(side);
  // cadres (couples) visibles en apprêt vert
  const st = sampleStations(24).filter(s => s.x > -3.0 && s.x < 1.62);
  for (let i = 0; i < st.length; i += 2) {
    const s = st[i]; const pts = [];
    for (let j = 0; j <= 40; j++) {
      const th = j / 40 * Math.PI * 2; const c = Math.cos(th), sn = Math.sin(th);
      pts.push(new THREE.Vector3(s.x, s.yc + s.h * Math.sign(sn) * Math.pow(Math.abs(sn), 2 / s.e), s.w * Math.sign(c) * Math.pow(Math.abs(c), 2 / s.e)));
    }
    const curve = new THREE.CatmullRomCurve3(pts, true);
    const ring = new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.018, 4, true), M.primer); ring.castShadow = true; g.add(ring);
  }
  // lisses longitudinales
  for (const [yy, zz] of [[1.85, 0.5], [1.85, -0.5], [1.25, 0.57], [1.25, -0.57]]) {
    rod(g, new THREE.Vector3(1.5, yy - 0.02, zz), new THREE.Vector3(-1.0, yy + 0.05, zz * 0.8), 0.015, M.primer);
  }
  // cloison pare-feu
  const fw = new THREE.Mesh(new THREE.BoxGeometry(0.02, 1.0, 1.0), M.galva); fw.position.set(1.6, 1.12, 0); g.add(fw);
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

// Demi-aile nue (aluminium), envergure ~4,3 m, nervures visibles en bout
export function buildHalfWing() {
  const g = new THREE.Group();
  const w = new THREE.Mesh(wingGeometry(CHORD, 4.2), M.alu); w.castShadow = true; w.receiveShadow = true; g.add(w);
  const slat = new THREE.Mesh(wingGeometry(0.26, 4.0, 0.12), M.alu); slat.position.set(0.2, -0.06, 0); slat.rotation.z = 0.18; g.add(slat);
  return g;
}

// Stabilisateur et gouverne de direction nus
export function buildStab() {
  const m = new THREE.Mesh(wingGeometry(0.9, 2.8, 0.1), M.alu); m.castShadow = true; return m;
}
export function buildRudder() {
  const s = new THREE.Shape(); s.moveTo(0, 0); s.lineTo(0, 1.3); s.lineTo(-0.25, 1.26); s.lineTo(-0.4, 0.9); s.lineTo(-0.4, 0.1); s.closePath();
  const m = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: false }), M.alu); m.castShadow = true; return m;
}

// Moteur Rotax 912 (4 cylindres à plat, réducteur, radiateur)
export function buildRotax() {
  const g = new THREE.Group();
  const crank = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.22, 0.26), M.aluDark); crank.position.set(0, 0.0, 0); g.add(crank);
  const cylMat = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.4, metalness: 0.8 });
  for (const sx of [-0.1, 0.1]) for (const sz of [-1, 1]) {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.16, 16), cylMat); c.rotation.x = Math.PI / 2; c.position.set(sx, 0.02, sz * 0.21); g.add(c);
    for (let k = 0; k < 5; k++) { const f = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.008, 16), cylMat); f.rotation.x = Math.PI / 2; f.position.set(sx, 0.02, sz * (0.15 + k * 0.025)); g.add(f); }
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.1, 0.06), M.black); head.position.set(sx, 0.03, sz * 0.31); g.add(head);
  }
  const gear = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.16, 20), M.aluDark); gear.rotation.z = Math.PI / 2; gear.position.set(0.28, 0.08, 0); g.add(gear);
  const flange = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.03, 20), M.black); flange.rotation.z = Math.PI / 2; flange.position.set(0.37, 0.1, 0); g.add(flange);
  for (const sz of [-1, 1]) { const carb = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.1, 12), M.aluDark); carb.position.set(-0.05, 0.17, sz * 0.12); g.add(carb); }
  const airbox = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.06, 0.32), M.black); airbox.position.set(-0.05, 0.24, 0); g.add(airbox);
  const rad = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.2, 0.3), M.black); rad.position.set(-0.28, -0.08, 0); g.add(rad);
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}
