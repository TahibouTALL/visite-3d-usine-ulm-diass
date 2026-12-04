// Ouvriers articulés aux formes organiques (profils de révolution lissés) et chariot élévateur animés.
import * as THREE from 'three';
import { M } from './materials.js';
import { P, makePickable, box, cyl, rod, rand } from './util.js';
import { fabricTextures } from './textures_details.js';

// Membre lissé : profil de révolution (rayons le long de la longueur) avec extrémités arrondies.
// Le membre part de l'origine (articulation) et descend selon -Y.
function limbGeo(radii, len, seg = 14) {
  const pts = [];
  const r0 = radii[0], r1 = radii[radii.length - 1];
  for (let i = 0; i <= 5; i++) { const a = (i / 5) * Math.PI / 2; pts.push(new THREE.Vector2(Math.max(0.0001, r0 * Math.sin(a)), r0 * 0.6 * Math.cos(a))); }
  for (let i = 1; i < radii.length - 1; i++) pts.push(new THREE.Vector2(radii[i], -len * i / (radii.length - 1)));
  for (let i = 0; i <= 5; i++) { const a = (i / 5) * Math.PI / 2; pts.push(new THREE.Vector2(Math.max(0.0001, r1 * Math.cos(a)), -len - r1 * 0.6 * Math.sin(a))); }
  const g = new THREE.LatheGeometry(pts, seg);
  g.computeVertexNormals();
  return g;
}
function lathe(profile, seg = 20) { const g = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(Math.max(0.0001, r), y)), seg); g.computeVertexNormals(); return g; }

const G = {};
function geos() {
  if (G.ready) return G;
  // proportions : 1,75 m ≈ 7,5 têtes ; bassin 0,83–1,02 ; épaules 1,46 ; menton 1,52
  G.pelvis = lathe([[0.0, -0.13], [0.09, -0.12], [0.15, -0.07], [0.168, 0.0], [0.16, 0.06], [0.148, 0.1]]);
  G.torso = lathe([[0.148, -0.02], [0.142, 0.06], [0.15, 0.16], [0.168, 0.28], [0.178, 0.38], [0.17, 0.44], [0.13, 0.5], [0.07, 0.535], [0.0, 0.545]]);
  G.vest = lathe([[0.158, 0.08], [0.163, 0.16], [0.18, 0.28], [0.19, 0.38], [0.182, 0.44], [0.14, 0.5], [0.09, 0.53]]);
  G.neck = lathe([[0.052, 0.0], [0.048, 0.06], [0.05, 0.11]], 12);
  G.head = new THREE.SphereGeometry(1, 24, 18);
  G.jaw = new THREE.SphereGeometry(1, 16, 12);
  G.nose = new THREE.CapsuleGeometry(0.012, 0.025, 4, 8);
  G.ear = new THREE.SphereGeometry(0.022, 10, 8);
  G.hair = new THREE.SphereGeometry(1, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.55);
  G.helmet = lathe([[0.0, 0.135], [0.06, 0.13], [0.105, 0.105], [0.128, 0.06], [0.135, 0.0], [0.137, -0.01]], 28);
  G.ridge = new THREE.BoxGeometry(0.03, 0.02, 0.24);
  G.brim = new THREE.CylinderGeometry(0.155, 0.158, 0.012, 28);
  G.cap = new THREE.SphereGeometry(0.112, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.5);
  G.visor = new THREE.CylinderGeometry(0.09, 0.09, 0.01, 20, 1, false, -Math.PI / 2, Math.PI);
  G.glasses = new THREE.CapsuleGeometry(0.022, 0.12, 4, 8); G.glasses.rotateZ(Math.PI / 2);
  G.earplug = new THREE.SphereGeometry(0.012, 8, 6);
  G.mask = new THREE.SphereGeometry(0.06, 14, 10);
  G.filter = new THREE.CylinderGeometry(0.032, 0.032, 0.035, 14);
  G.uArm = limbGeo([0.058, 0.054, 0.046], 0.28);
  G.fArm = limbGeo([0.046, 0.044, 0.034], 0.24);
  G.palm = new THREE.CapsuleGeometry(0.03, 0.05, 4, 10); G.palm.scale(1.25, 1, 0.65); G.palm.translate(0, -0.045, 0);
  G.thumb = new THREE.CapsuleGeometry(0.012, 0.035, 4, 6);
  G.thigh = limbGeo([0.088, 0.082, 0.07, 0.058], 0.42);
  G.shin = limbGeo([0.058, 0.062, 0.05, 0.04], 0.4);
  G.shoe = new THREE.CapsuleGeometry(0.052, 0.17, 6, 12); G.shoe.rotateX(Math.PI / 2); G.shoe.scale(1, 0.62, 1);
  G.sole = new THREE.BoxGeometry(0.105, 0.025, 0.28);
  G.collar = new THREE.TorusGeometry(0.06, 0.018, 8, 20); G.collar.rotateX(Math.PI / 2);
  G.belt = new THREE.CylinderGeometry(0.152, 0.152, 0.04, 24, 1, true);
  G.ready = true; return G;
}

const MAT = {};
function fabric(hex, kind = 'suit', extra = {}) {
  const t = fabricTextures(hex, kind);
  return new THREE.MeshStandardMaterial(Object.assign({ map: t.map, normalMap: t.normalMap, normalScale: new THREE.Vector2(0.4, 0.4), roughness: 0.88, metalness: 0 }, extra));
}
function mats() {
  if (MAT.ready) return MAT;
  const s = (c, r = 0.75, extra = {}) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: r }, extra));
  MAT.blue = fabric('#26508a'); MAT.grey = fabric('#6f767d'); MAT.white = fabric('#e6e6e1'); MAT.navy = fabric('#232f3d');
  MAT.vestYellow = fabric('#cde23a', 'vest', { emissive: new THREE.Color(0x2a3200), emissiveIntensity: 0.3 });
  MAT.vestOrange = fabric('#ee781e', 'vest', { emissive: new THREE.Color(0x301200), emissiveIntensity: 0.3 });
  MAT.helmetWhite = s(0xf1f1ed, 0.28); MAT.helmetYellow = s(0xf2c21b, 0.3); MAT.helmetBlue = s(0x1f5fae, 0.3);
  MAT.capNavy = fabric('#1b2838', 'plain');
  MAT.glove = s(0x3b3d40, 0.85); MAT.gloveWhite = s(0xdad9d4, 0.7); MAT.gloveOrange = s(0xd9772a, 0.8);
  MAT.shoe = s(0x1c1b1a, 0.45); MAT.sole = s(0x2b2b2b, 0.9);
  MAT.glass = new THREE.MeshPhysicalMaterial({ color: 0x2a3b4a, roughness: 0.05, metalness: 0.2, clearcoat: 1, transparent: true, opacity: 0.75 });
  MAT.earplug = s(0xff8a1e, 0.6);
  MAT.belt = s(0x1a1a1a, 0.6);
  MAT.hair = s(0x111111, 0.9);
  // carnations : majoritairement des peaux noires (Sénégal)
  MAT.skin = [0x3b2417, 0x4a2c1b, 0x2f1d13, 0x5a3a24, 0x45291a, 0x6b4630, 0x362015].map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, metalness: 0 }));
  MAT.ready = true; return MAT;
}

const ROLES = {
  monteur: { suit: 'blue', head: 'cap', glasses: true, plugs: true, label: 'Monteur structure', ppe: 'Casquette anti-heurt, lunettes, bouchons d’oreille, gants' },
  qualite: { suit: 'grey', head: 'helmetWhite', vest: 'vestYellow', label: 'Contrôleur qualité', ppe: 'Casque, gilet haute visibilité, chaussures de sécurité' },
  peintre: { suit: 'white', head: 'hood', mask: true, glasses: true, label: 'Peintre aéronautique', ppe: 'Combinaison antistatique, masque à cartouches ou à adduction d’air, gants nitrile' },
  logistique: { suit: 'navy', head: 'helmetYellow', vest: 'vestOrange', label: 'Agent logistique', ppe: 'Casque, gilet haute visibilité, chaussures de sécurité' },
  mecanicien: { suit: 'blue', head: 'helmetBlue', glasses: true, label: 'Mécanicien GMP', ppe: 'Casque, lunettes, gants mécaniques' },
  chef: { suit: 'navy', head: 'helmetWhite', vest: 'vestYellow', label: "Chef d'équipe", ppe: 'Casque, gilet haute visibilité' }
};

export class Worker {
  constructor({ role = 'monteur', anim = 'idle', x = 0, y = 0, h = 0, face = 0, path = null, speed = 1.1, loop = false, seed = 1, tool = null, name = '', desc = '' }) {
    geos(); mats();
    const R = ROLES[role]; this.role = role; this.anim = anim; this.speed = speed; this.path = path; this.loop = loop;
    this.seedVal = seed * 977 + 13; this.rand = rand(this.seedVal); this.t = this.rand() * 10;
    const suit = MAT[R.suit], skin = MAT.skin[seed % MAT.skin.length];
    const gloves = role === 'peintre' ? MAT.gloveWhite : (role === 'logistique' ? MAT.gloveOrange : MAT.glove);
    const root = this.root = new THREE.Group(); root.position.copy(P(x, y, h)); root.rotation.y = face;
    const mk = (geo, mat, parent, px = 0, py = 0, pz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(px, py, pz); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m; };
    // légère variation de corpulence
    const build = 0.95 + (seed % 5) * 0.025;
    const body = this.body = new THREE.Group(); root.add(body);
    this.pelvisMesh = mk(G.pelvis, suit, body, 0, 0.96, 0); this.pelvisMesh.scale.set(build, 1, 0.75 * build);
    mk(G.belt, MAT.belt, body, 0, 1.0, 0).scale.set(build * 0.985, 1, 0.74 * build);
    const spine = this.spine = new THREE.Group(); spine.position.set(0, 1.0, 0); body.add(spine);
    const chest = this.chest = new THREE.Group(); spine.add(chest);
    const torso = mk(G.torso, suit, chest, 0, 0, 0); torso.scale.set(1.08 * build, 1, 0.66 * build);
    if (R.vest) { const v = mk(G.vest, MAT[R.vest], chest, 0, 0, 0); v.scale.set(1.09 * build, 1, 0.7 * build); }
    mk(G.collar, suit, chest, 0, 0.53, 0);
    const neck = mk(G.neck, skin, chest, 0, 0.5, 0.005);
    const head = this.head = new THREE.Group(); head.position.set(0, 0.64, 0.01); chest.add(head);
    // tête ovale avec nuque et mâchoire
    const cranium = mk(G.head, skin, head, 0, 0.01, -0.005); cranium.scale.set(0.088, 0.108, 0.1);
    const jaw = mk(G.jaw, skin, head, 0, -0.045, 0.02); jaw.scale.set(0.068, 0.07, 0.075);
    const nose = mk(G.nose, skin, head, 0, -0.005, 0.098); nose.rotation.x = 0.25;
    for (const sx of [-1, 1]) mk(G.ear, skin, head, sx * 0.088, 0.0, -0.005).scale.set(0.5, 1, 0.8);
    if (R.head !== 'hood') { const hair = mk(G.hair, MAT.hair, head, 0, 0.018, -0.008); hair.scale.set(0.091, 0.105, 0.103); }
    if (R.head === 'cap') {
      mk(G.cap, MAT.capNavy, head, 0, 0.035, -0.005);
      const v = mk(G.visor, MAT.capNavy, head, 0, 0.04, 0.06); v.rotation.x = 0.12;
    } else if (R.head === 'hood') {
      const hd = mk(G.head, MAT.white, head, 0, 0.015, -0.015); hd.scale.set(0.102, 0.124, 0.113);
    } else {
      mk(G.helmet, MAT[R.head], head, 0, 0.045, 0);
      mk(G.brim, MAT[R.head], head, 0, 0.045, 0.012);
      mk(G.ridge, MAT[R.head], head, 0, 0.18, 0);
    }
    if (R.glasses) mk(G.glasses, MAT.glass, head, 0, 0.022, 0.09);
    if (R.plugs) for (const sx of [-1, 1]) mk(G.earplug, MAT.earplug, head, sx * 0.093, 0.0, 0.0);
    if (R.mask) {
      const m = mk(G.mask, MAT.navy, head, 0, -0.045, 0.085); m.scale.set(1.1, 0.9, 0.7);
      for (const sx of [-1, 1]) { const f = mk(G.filter, MAT.navy, head, sx * 0.06, -0.06, 0.11); f.rotation.x = Math.PI / 2; f.rotation.z = sx * 0.4; }
    }
    // bras
    this.arms = [];
    for (const s of [-1, 1]) {
      const sh = new THREE.Group(); sh.position.set(s * 0.2 * build, 0.45, -0.005); chest.add(sh);
      const shoulder = mk(G.jaw, suit, sh, 0, 0.0, 0); shoulder.scale.set(0.065, 0.06, 0.06);
      mk(G.uArm, suit, sh);
      const el = new THREE.Group(); el.position.set(0, -0.29, 0); sh.add(el);
      mk(G.fArm, suit, el);
      const hand = new THREE.Group(); hand.position.set(0, -0.255, 0); el.add(hand);
      mk(G.palm, gloves, hand);
      const th = mk(G.thumb, gloves, hand, -s * 0.028, -0.03, 0.018); th.rotation.z = s * 0.6; th.rotation.x = 0.4;
      this.arms.push({ sh, el, hand });
    }
    // jambes
    this.legs = [];
    for (const s of [-1, 1]) {
      const hp = new THREE.Group(); hp.position.set(s * 0.092 * build, 0.92, 0); body.add(hp);
      mk(G.thigh, suit, hp);
      const kn = new THREE.Group(); kn.position.set(0, -0.44, 0.005); hp.add(kn);
      mk(G.shin, suit, kn);
      const ft = new THREE.Group(); ft.position.set(0, -0.43, 0); kn.add(ft);
      mk(G.shoe, MAT.shoe, ft, 0, -0.02, 0.045);
      mk(G.sole, MAT.sole, ft, 0, -0.05, 0.045);
      this.legs.push({ hp, kn, ft });
    }
    // outils
    const R_hand = this.arms[1].hand, L_hand = this.arms[0].hand;
    if (tool === 'riveteuse') { const t = new THREE.Group(); t.position.y = -0.06; R_hand.add(t); this.toolMesh = t; box(t, 0.045, 0.13, 0.05, 0, -0.03, 0.02, M.darkGrey); const c = cyl(t, 0.028, 0.2, 0, 0.02, 0.12, M.galva, 12); c.rotation.x = Math.PI / 2; const hose = rod(t, new THREE.Vector3(0, -0.09, 0.02), new THREE.Vector3(0, -0.5, -0.1), 0.008, M.safetyYellow, 6); this.tool = t; }
    if (tool === 'tablette') { const t = box(L_hand, 0.2, 0.012, 0.28, 0, -0.06, 0.06, M.black); t.rotation.x = 0.2; }
    if (tool === 'pistolet') { const t = new THREE.Group(); t.position.y = -0.06; R_hand.add(t); this.toolMesh = t; box(t, 0.035, 0.11, 0.04, 0, -0.02, 0.02, M.galva); const c = cyl(t, 0.018, 0.13, 0, 0.02, 0.1, M.galva, 10); c.rotation.x = Math.PI / 2; cyl(t, 0.045, 0.1, 0, 0.09, 0.03, M.white, 14); }
    if (tool === 'caisse') { this.carry = box(root, 0.5, 0.3, 0.4, 0, 1.06, 0.36, M.cardboard); }
    if (tool === 'cle') { box(R_hand, 0.025, 0.025, 0.24, 0, -0.07, 0.08, M.galva); }
    this.info = { title: R.label + (name ? ' : ' + name : ''), code: 'OP', tasks: [], safety: 'Équipements de protection individuelle (EPI) : ' + R.ppe.charAt(0).toLowerCase() + R.ppe.slice(1) + '.', extra: desc || this.describe() };
    makePickable(root, this.info);
    // trajet
    if (path) {
      this.pts = path.map(([px, py]) => P(px, py, h));
      this.seg = 0; this.dir = 1; this.u = 0; this.pause = 0;
      root.position.copy(this.pts[0]);
    }
    this.phase = this.rand() * Math.PI * 2;
    this.baseFace = face;
    this.home = this.root.position.clone();
  }

  // Remise à l'état initial (rendu déterministe image par image)
  reset() {
    this.rand = rand(this.seedVal); this.t = this.rand() * 10;
    if (this.path) { this.seg = 0; this.dir = 1; this.u = 0; this.pause = 0; }
    this.root.position.copy(this.home); this.root.rotation.y = this.baseFace;
    this.phase = this.rand() * Math.PI * 2;
    if (this.gltf) this.gltf.reset();
  }

  describe() {
    return {
      rivet: 'Rivetage en cours (riveteuse pneumatique et tas).', inspect: 'Inspection, saisie des relevés sur tablette.', walk: 'Déplacement sur le cheminement piéton.',
      carry: 'Approvisionnement des postes en lots kittés.', paint: 'Application de la peinture au pistolet HVLP (haut volume, basse pression).', sand: 'Ponçage et préparation de surface.',
      drive: 'Conduite du chariot élévateur par un conducteur titulaire du CACES.', wrench: 'Préparation du moteur Rotax 912 sur banc.', pick: 'Préparation des lots de pièces pour chaque poste.', idle: ''
    }[this.anim] || '';
  }

  setPose(o) {
    if (this.gltf) return;   // personnage riggé : le corps procédural, masqué, n'est plus animé
    const [L, R] = this.arms; const [LL, RL] = this.legs;
    L.sh.rotation.set(o.lsx || 0, 0, o.lsz || 0.1); R.sh.rotation.set(o.rsx || 0, 0, o.rsz || -0.1);
    L.el.rotation.set(o.lex || -0.2, 0, 0); R.el.rotation.set(o.rex || -0.2, 0, 0);
    L.hand.rotation.set(o.lwx || 0.1, 0, 0); R.hand.rotation.set(o.rwx || 0.1, 0, 0);
    LL.hp.rotation.set(o.lhx || 0, 0, o.lhz || 0.02); RL.hp.rotation.set(o.rhx || 0, 0, o.rhz || -0.02);
    LL.kn.rotation.set(o.lkx || 0, 0, 0); RL.kn.rotation.set(o.rkx || 0, 0, 0);
    // pieds à plat (compensation hanche + genou)
    LL.ft.rotation.x = -((o.lhx || 0) + (o.lkx || 0)) * 0.85; RL.ft.rotation.x = -((o.rhx || 0) + (o.rkx || 0)) * 0.85;
    this.spine.rotation.set(o.spx || 0, o.spy || 0, o.spz || 0);
    this.head.rotation.set(o.hx || 0, o.hy || 0, o.hz || 0);
    // respiration et report du poids du corps
    const br = Math.sin(this.t * 1.7);
    this.chest.scale.set(1 + br * 0.008, 1 + br * 0.005, 1 + br * 0.02);
    this.chest.position.y = br * 0.003;
    const sway = o.bz !== undefined ? o.bz : Math.sin(this.t * 0.37) * 0.018;
    this.body.rotation.z = sway; this.body.position.x = o.bx !== undefined ? o.bx : -sway * 0.4;
    this.body.position.y = o.by || 0;
  }

  walkPose(dt, carrying) {
    this.phase += dt * this.speed * Math.PI * 2 / 1.35;
    const s = Math.sin(this.phase), c = Math.cos(this.phase);
    const o = {
      lhx: -0.42 * s, rhx: 0.42 * s,
      lkx: 0.12 + 0.55 * Math.max(0, c), rkx: 0.12 + 0.55 * Math.max(0, -c),
      lsx: carrying ? -0.75 : 0.35 * s, rsx: carrying ? -0.75 : -0.35 * s,
      lex: carrying ? -0.9 : -0.25, rex: carrying ? -0.9 : -0.25,
      lsz: carrying ? -0.15 : 0.08, rsz: carrying ? 0.15 : -0.08,
      by: 0.028 * Math.abs(c) - 0.022, spx: 0.05, spy: -0.1 * s, hy: 0.06 * s,
      bz: 0.035 * s, bx: 0.02 * s, lwx: 0.2, rwx: 0.2
    };
    this.setPose(o);
  }

  followPath(dt) {
    if (this.pause > 0) { this.pause -= dt; this.setPose({ by: 0, lsx: 0.05, rsx: 0.05, hy: Math.sin(this.t * 0.8) * 0.4, ...(this.carry ? { lsx: -0.75, rsx: -0.75, lex: -0.9, rex: -0.9, lsz: -0.15, rsz: 0.15 } : {}) }); return; }
    const a = this.pts[this.seg], b = this.pts[this.seg + this.dir];
    const d = a.distanceTo(b);
    this.u += (this.speed * dt) / Math.max(d, 0.001);
    if (this.u >= 1) {
      this.u = 0; this.seg += this.dir;
      const next = this.seg + this.dir;
      if (next < 0 || next >= this.pts.length) {
        if (this.loop) { this.seg = 0; }
        else { this.dir *= -1; this.pause = 2 + this.rand() * 3; }
      }
      return;
    }
    const p = a.clone().lerp(b, this.u);
    this.root.position.x = p.x; this.root.position.z = p.z;
    const target = Math.atan2(b.x - a.x, b.z - a.z);
    let dy = target - this.root.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    this.root.rotation.y += dy * Math.min(1, dt * 6);
    this.walkPose(dt, !!this.carry);
  }

  update(dt) {
    this._update(dt);
    if (this.gltf) {
      const moving = !!this.path && (this.pause || 0) <= 0;
      // personnage hors du champ de vue : son squelette n'est pas animé (le temps écoulé est rattrapé à son retour)
      if (this.culled) this.gltfDt = (this.gltfDt || 0) + dt;
      else { this.gltf.update(dt + (this.gltfDt || 0), moving, this.t); this.gltfDt = 0; }
    }
  }

  _update(dt) {
    this.t += dt; const t = this.t;
    switch (this.anim) {
      case 'walk': case 'carry': this.followPath(dt); break;
      case 'inspect':
        if (this.path) { this.followPath(dt); if (this.pause <= 0) return; }
        this.setPose({ lsx: -0.9, lex: -1.2, lsz: 0.25, rsx: -0.4 + 0.2 * Math.sin(t * 0.7), rex: -0.6, hy: Math.sin(t * 0.45) * 0.5, hx: 0.25 + 0.1 * Math.sin(t * 0.3), spy: Math.sin(t * 0.3) * 0.15 });
        break;
      case 'rivet': {
        const on = (t % 3.2) < 1.8;
        const j = on ? Math.sin(t * 60) * 0.03 : 0;
        const reach = Math.sin(t * 0.35) * 0.15;
        this.setPose({ rsx: -1.25 + reach + j, rex: -0.55 + j, rsz: -0.1, lsx: -1.05 + reach, lex: -0.7, lsz: 0.15, spx: 0.12, hx: -0.1 + reach * 0.5, hy: Math.sin(t * 0.2) * 0.1 });
        break;
      }
      case 'riveth': { // rivetage en hauteur (aile verticale)
        const on = (t % 3.0) < 1.6; const j = on ? Math.sin(t * 55) * 0.03 : 0;
        const reach = Math.sin(t * 0.3) * 0.2;
        this.setPose({ rsx: -2.0 + reach + j, rex: -0.4, lsx: -1.8 + reach, lex: -0.5, hx: -0.35, spx: -0.05 });
        break;
      }
      case 'paint': {
        const sw = Math.sin(t * 1.6);
        this.setPose({ rsx: -1.3 + 0.15 * Math.sin(t * 0.4), rex: -0.2, rsz: -0.1 + sw * 0.35, lsx: -0.4, lex: -0.9, spy: sw * 0.35, hy: sw * 0.3, spx: 0.08 });
        break;
      }
      case 'sand': {
        const a = t * 4.5;
        this.setPose({ rsx: -0.95 + 0.15 * Math.sin(a), rex: -0.5 + 0.15 * Math.cos(a), rsz: -0.1 + 0.12 * Math.cos(a), lsx: -0.7, lex: -0.6, spx: 0.35, hx: 0.3, lkx: 0.15, rkx: 0.15, lhx: -0.1, rhx: -0.1, by: -0.02 });
        break;
      }
      case 'pick': {
        const a = Math.sin(t * 1.3);
        this.setPose({ rsx: -0.8 + 0.3 * a, rex: -0.4, lsx: -0.6 - 0.2 * a, lex: -0.7, spx: 0.25 + 0.1 * a, spy: a * 0.25, hx: 0.35 });
        break;
      }
      case 'wrench': {
        const a = Math.sin(t * 2.2);
        this.setPose({ rsx: -1.1, rex: -0.6 + 0.25 * a, rsz: 0.2 * a, lsx: -1.0, lex: -0.8, spx: 0.2, hx: 0.25 });
        break;
      }
      case 'drive':
        this.setPose({ lhx: -1.45, rhx: -1.45, lkx: 1.35, rkx: 1.35, lsx: -0.9, rsx: -0.9, lex: -0.5, rex: -0.5, by: -0.42, hy: Math.sin(t * 0.5) * 0.3 });
        break;
      default:
        this.setPose({ hy: Math.sin(t * 0.4) * 0.4 });
    }
  }
}

// ---------------------------------------------------------------- Chariot élévateur
export class Forklift {
  constructor(points, speed = 1.35) {
    const g = this.root = new THREE.Group();
    const body = new THREE.MeshStandardMaterial({ color: 0xf2a90f, roughness: 0.45, metalness: 0.2 });
    const add = (sx, sy, sz, x, y, z, m) => box(g, sx, sy, sz, x, y, z, m);
    // repère local : avant (fourches) vers +z
    add(1.1, 0.5, 1.8, 0, 0.55, -0.1, body);              // châssis
    add(1.12, 0.65, 0.5, 0, 0.75, -0.95, M.darkGrey);      // contrepoids
    add(0.5, 0.12, 0.45, 0, 1.0, -0.35, M.black);          // siège
    add(0.5, 0.5, 0.08, 0, 1.25, -0.57, M.black);          // dossier
    // protège-conducteur
    for (const [x, z] of [[-0.5, 0.45], [0.5, 0.45], [-0.5, -0.75], [0.5, -0.75]]) rod(g, new THREE.Vector3(x, 0.8, z), new THREE.Vector3(x, 2.1, z), 0.035, M.black);
    add(1.05, 0.05, 1.3, 0, 2.12, -0.15, M.black);
    // volant
    const sw = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.02, 6, 16), M.black); sw.position.set(0, 1.25, 0.25); sw.rotation.x = -1.0; g.add(sw);
    // mât + fourches
    for (const x of [-0.32, 0.32]) add(0.08, 2.3, 0.12, x, 1.2, 0.75, M.darkGrey);
    add(0.75, 0.08, 0.1, 0, 2.3, 0.75, M.darkGrey);
    const carriage = this.carriage = new THREE.Group(); carriage.position.set(0, 0.12, 0.83); g.add(carriage);
    box(carriage, 0.8, 0.45, 0.05, 0, 0.25, 0, M.darkGrey);
    for (const x of [-0.25, 0.25]) box(carriage, 0.1, 0.04, 1.1, x, 0.0, 0.55, M.darkGrey);
    // charge : caisse de kit
    box(carriage, 1.0, 0.7, 1.1, 0, 0.4, 0.6, M.wood);
    // roues
    for (const [x, z, r] of [[-0.52, 0.45, 0.3], [0.52, 0.45, 0.3], [-0.5, -0.7, 0.24], [0.5, -0.7, 0.24]]) { const w = cyl(g, r, 0.22, x, r, z, M.rubber, 16); w.rotation.z = Math.PI / 2; }
    // gyrophare
    this.beacon = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), new THREE.MeshStandardMaterial({ color: 0xff8a00, emissive: 0xff7a00, emissiveIntensity: 2 }));
    this.beacon.position.set(0.4, 2.2, -0.7); g.add(this.beacon);
    g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    // cariste assis
    this.driver = new Worker({ role: 'logistique', anim: 'drive', x: 0, y: 0, seed: 42, name: 'cariste' });
    this.driver.root.position.set(0, 0.55, -0.35); g.add(this.driver.root);
    this.curve = new THREE.CatmullRomCurve3(points.map(([x, y]) => P(x, y, 0)), true, 'catmullrom', 0.3);
    this.len = this.curve.getLength(); this.s = 0; this.speed = speed; this.t = 0;
    makePickable(g, { title: 'Chariot élévateur 2,5 t', subtitle: 'Logistique : circuit horaire dans l’allée principale', code: 'A', tasks: [], safety: "Vitesse limitée à 5 km/h, sens de circulation horaire, gyrophare et avertisseur de recul, cariste titulaire de l'autorisation de conduite.", extra: 'Transfert des caisses de kits entre la réception, le magasin et les postes.' });
  }
  reset() { this.s = 0; this.t = 0; this.driver.reset(); this.driver.root.position.set(0, 0.55, -0.35); this.driver.root.rotation.y = 0; }
  update(dt) {
    this.t += dt;
    this.s = (this.s + this.speed * dt / this.len) % 1;
    const p = this.curve.getPointAt(this.s), tg = this.curve.getTangentAt(this.s);
    this.root.position.copy(p);
    this.root.rotation.y = Math.atan2(tg.x, tg.z);
    this.beacon.material.emissiveIntensity = (Math.sin(this.t * 8) > 0) ? 3 : 0.2;
    this.driver.update(dt);
  }
}

// ---------------------------------------------------------------- Population de l'usine
export function populate(scene) {
  const W = [];
  const add = (o) => { const w = new Worker(o); scene.add(w.root); W.push(w); return w; };
  const N = 0, S = Math.PI, E = Math.PI / 2, O = -Math.PI / 2;
  // face : 0 = regarde vers le sud (+z monde) ; PI = vers le nord
  // Réception / kitting / empennage (P1+P2 : 2 polyvalents + logistique)
  add({ role: 'logistique', anim: 'pick', x: 2.1, y: 13.3, face: 0, seed: 1, name: 'déballage' });
  add({ role: 'qualite', anim: 'inspect', x: 5.6, y: 15.2, face: 0, seed: 2, tool: 'tablette', name: 'QC1' });
  add({ role: 'monteur', anim: 'pick', x: 3.2, y: 4.9, face: 0, seed: 3, name: 'kitting' });
  add({ role: 'monteur', anim: 'rivet', x: 10.5, y: 3.75, face: 0, seed: 4, tool: 'riveteuse', name: 'empennage' });
  // P3 ailes (4)
  add({ role: 'monteur', anim: 'rivet', x: 11.0, y: 21.3, face: S, seed: 5, tool: 'riveteuse', name: 'aile D' });
  add({ role: 'monteur', anim: 'rivet', x: 13.4, y: 23.6, face: 0, seed: 6, tool: 'riveteuse', name: 'aile D' });
  add({ role: 'monteur', anim: 'riveth', x: 10.6, y: 26.5, face: S, seed: 7, tool: 'riveteuse', name: 'aile G' });
  add({ role: 'monteur', anim: 'riveth', x: 13.2, y: 28.4, face: 0, seed: 8, tool: 'riveteuse', name: 'aile G' });
  // P4 fuselage (4)
  add({ role: 'monteur', anim: 'rivet', x: 19.6, y: 3.3, face: S, seed: 9, tool: 'riveteuse', name: 'fuselage' });
  add({ role: 'monteur', anim: 'rivet', x: 22.6, y: 2.75, h: 0.83, face: S, seed: 10, tool: 'riveteuse', name: 'fuselage' });
  add({ role: 'monteur', anim: 'wrench', x: 19.9, y: 6.25, face: 0, seed: 11, tool: 'cle', name: 'systèmes', desc: 'Pose des commandes de vol et du câblage.' });
  add({ role: 'monteur', anim: 'pick', x: 17.6, y: 8.0, face: S, seed: 12, name: 'établi' });
  // QC2
  add({ role: 'qualite', anim: 'inspect', x: 24.7, y: 23.0, face: O, seed: 13, tool: 'tablette', name: 'QC2' });
  // P5 peinture (2)
  add({ role: 'peintre', anim: 'paint', x: 32.4, y: 28.5, face: 0, seed: 14, tool: 'pistolet', name: 'cabine' });
  add({ role: 'peintre', anim: 'sand', x: 31.6, y: 23.3, face: 0, seed: 15, name: 'préparation' });
  // P6 jonction (3) + préparation moteur
  add({ role: 'monteur', anim: 'riveth', x: 38.2, y: 17.75, h: 1.33, face: 0, seed: 16, tool: 'riveteuse', name: 'jonction aile' });
  add({ role: 'mecanicien', anim: 'wrench', x: 42.8, y: 15.3, face: 0.4, seed: 17, tool: 'cle', name: 'installation GMP' });
  add({ role: 'qualite', anim: 'inspect', x: 41.2, y: 11.6, face: S, seed: 18, tool: 'tablette', name: 'QC3' });
  add({ role: 'mecanicien', anim: 'wrench', x: 40.1, y: 3.3, face: S, seed: 19, tool: 'cle', name: 'banc moteur' });
  // Marcheurs sur les cheminements
  add({ role: 'logistique', anim: 'carry', path: [[6.6, 20.6], [7.6, 19.2], [14, 19.15], [21.5, 19.15], [22, 17], [22, 13], [21.5, 10.9], [14, 10.9], [9, 10.9], [7.4, 9.8]], speed: 1.0, seed: 20, tool: 'caisse', name: 'approvisionnement' });
  add({ role: 'qualite', anim: 'inspect', path: [[26.6, 22.2], [27.8, 19.2], [33.0, 19.2], [34.6, 18.6], [35.6, 16.6], [35.6, 12.2]], speed: 0.9, seed: 21, tool: 'tablette', name: 'contrôleur itinérant' });
  add({ role: 'chef', anim: 'walk', path: [[8.6, 10.9], [20, 10.9], [33.5, 10.9], [34.2, 9.0]], speed: 1.05, seed: 22, tool: 'tablette', name: 'ligne' });
  const fork = new Forklift([[4, 16.9], [10, 17.4], [20, 17.4], [30.5, 17.3], [32.6, 15], [30.5, 12.6], [20, 12.6], [10, 12.6], [4.4, 13.1], [3.3, 15]]);
  scene.add(fork.root);
  return { workers: W, forklift: fork };
}
