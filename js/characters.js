// Personnages riggés glTF/GLB (CC0) en remplacement des ouvriers procéduraux.
// Les fichiers sont décrits par assets/personnages/manifest.json ; si ce fichier est absent ou si le
// chargement échoue, les ouvriers procéduraux restent en place (repli).
//
// manifest.json :
// {
//   "modeles": [ { "fichier": "homme.glb", "genre": "h" }, { "fichier": "femme.glb", "genre": "f" } ],
//   "animations": "animations.glb",            // facultatif : clips communs au même squelette
//   "clips": { "marche": "Walk", "repos": "Idle", "travail": "Interact" }   // facultatif : noms exacts
// }
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const BASE = 'assets/personnages/';
const SKIN = [0x3b2417, 0x4a2c1b, 0x2f1d13, 0x5a3a24, 0x45291a, 0x6b4630, 0x362015];
const SUIT = { monteur: 0x26508a, qualite: 0x6f767d, peintre: 0xe6e6e1, logistique: 0x232f3d, mecanicien: 0x26508a, chef: 0x232f3d };
const VEST = { qualite: 0xcde23a, logistique: 0xee781e, chef: 0xcde23a };
const HEAD = { monteur: 'cap', qualite: 0xf1f1ed, peintre: 'hood', logistique: 0xf2c21b, mecanicien: 0x1f5fae, chef: 0xf1f1ed };

function findClip(clips, wanted, patterns) {
  if (wanted) { const c = clips.find(c => c.name === wanted); if (c) return c; }
  for (const re of patterns) { const c = clips.find(c => re.test(c.name)); if (c) return c; }
  return null;
}
function findBone(root, patterns) {
  let found = null;
  for (const re of patterns) { root.traverse(o => { if (!found && o.isBone && re.test(o.name)) found = o; }); if (found) return found; }
  return null;
}

// Mesh.clone() copie userData par JSON.stringify : l'outil porte une référence circulaire (pickRoot), il faut la retirer avant le clonage
function cloneNoUserData(obj) {
  const saved = [];
  obj.traverse(o => { saved.push([o, o.userData]); o.userData = {}; });
  try { return obj.clone(); } finally { for (const [o, u] of saved) o.userData = u; }
}

export async function loadCharacters() {
  let man;
  try {
    const r = await fetch(BASE + 'manifest.json', { cache: 'no-cache' });
    if (!r.ok) return null;
    man = await r.json();
  } catch (e) { return null; }
  const loader = new GLTFLoader();
  const models = [];
  for (const m of man.modeles || []) {
    try { const g = await loader.loadAsync(BASE + m.fichier); models.push({ scene: g.scene, clips: g.animations || [], genre: m.genre || 'h' }); }
    catch (e) { console.warn('Personnage non chargé :', m.fichier, e); }
  }
  if (!models.length) return null;
  let shared = [];
  if (man.animations) {
    try { shared = (await loader.loadAsync(BASE + man.animations)).animations || []; } catch (e) { console.warn('Animations non chargées', e); }
  }
  return { models, shared, clips: man.clips || {} };
}

// Remplace l'apparence de chaque ouvrier procédural par un personnage riggé
export function applyCharacters(workers, lib) {
  let n = 0;
  workers.forEach((w, i) => {
    try { attach(w, lib, i); n++; } catch (e) { console.warn('Repli procédural pour un ouvrier', e); }
  });
  return n;
}

// Fusionne les maillages skinnés d'un même personnage (corps, tête, gilet, chaussures…) en un seul maillage :
// la couleur de chaque partie est portée par les sommets, et un seul matériau sert à tout le personnage.
// Un ouvrier passe ainsi d'environ 8 appels de dessin à 1, dans la vue et dans chaque carte d'ombre.
let sharedSkinMat = null;
// copie d'un attribut de sommets, entrelacé ou non, en tableau simple (valeurs brutes, normalisation conservée)
function plainAttr(at) {
  if (!at.isInterleavedBufferAttribute) return at.clone();
  const n = at.count, k = at.itemSize, src = at.data.array, st = at.data.stride, off = at.offset;
  const arr = new src.constructor(n * k);
  for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) arr[i * k + j] = src[i * st + off + j];
  return new THREE.BufferAttribute(arr, k, at.normalized);
}
const ACC = {};   // matériaux des accessoires, partagés entre les ouvriers
function mergeSkinned(obj) {
  // les parties masquées (casque ou moustache absents) sont retirées
  const hidden = []; obj.traverse(o => { if (o.isSkinnedMesh && !o.visible) hidden.push(o); });
  hidden.forEach(o => o.parent.remove(o));
  const groups = new Map();
  obj.traverse(o => {
    if (!o.isSkinnedMesh || Array.isArray(o.material)) return;
    const m = o.material;
    if (m.map || m.transparent || !o.geometry.attributes.normal || !o.geometry.attributes.skinIndex) return;
    const sk = o.skeleton, mw = o.parent ? o.parent.matrixWorld.elements.join(',') : '';
    // chaque partie a son propre objet squelette, mais toutes partagent les mêmes os et la même pose de liaison
    const key = [sk.bones.map(b => b.uuid).join(','), sk.boneInverses.map(m => m.elements.map(v => v.toFixed(5)).join(',')).join(';'), mw, o.bindMatrix.elements.map(v => v.toFixed(5)).join(',')].join('|');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(o);
  });
  if (!sharedSkinMat) sharedSkinMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.74, metalness: 0 });
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const anyIndexed = list.some(o => o.geometry.index), allIndexed = list.every(o => o.geometry.index);
    const geos = list.map(o => {
      let g = new THREE.BufferGeometry();
      for (const a of ['position', 'normal', 'skinIndex', 'skinWeight']) g.setAttribute(a, plainAttr(o.geometry.attributes[a]));
      if (o.geometry.index) g.setIndex(o.geometry.index.clone());
      if (anyIndexed && !allIndexed && g.index) g = g.toNonIndexed();
      const n = g.attributes.position.count, c = new Float32Array(n * 3), col = o.material.color;
      for (let i = 0; i < n; i++) { c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b; }
      g.setAttribute('color', new THREE.BufferAttribute(c, 3));
      return g;
    });
    const merged = mergeGeometries(geos, false);
    if (!merged) continue;
    const first = list[0];
    const sm = new THREE.SkinnedMesh(merged, sharedSkinMat);
    sm.castShadow = true; sm.receiveShadow = true; sm.frustumCulled = false;
    sm.userData.pickRoot = first.userData.pickRoot; sm.name = first.name;
    sm.position.copy(first.position); sm.quaternion.copy(first.quaternion); sm.scale.copy(first.scale);
    first.parent.add(sm);
    sm.bind(first.skeleton, first.bindMatrix);
    list.forEach(o => o.parent.remove(o));
  }
}

function attach(w, lib, i) {
  const model = lib.models[i % lib.models.length];
  const obj = SkeletonUtils.clone(model.scene);
  // mise à l'échelle : 1,62 à 1,85 m selon le personnage
  obj.updateMatrixWorld(true);
  const bb = new THREE.Box3().setFromObject(obj); const hgt = bb.max.y - bb.min.y;
  const target = 1.68 + ((w.seedVal % 7) / 7) * 0.14;
  const k = hgt > 0 ? target / hgt : 1;
  obj.scale.multiplyScalar(k);
  obj.position.y = -bb.min.y * k;
  // couleurs selon le métier
  const role = w.role; const skin = new THREE.Color(SKIN[w.seedVal % SKIN.length]);
  const helmetCol = typeof HEAD[role] === 'number' ? HEAD[role] : null;
  const suit = new THREE.Color(SUIT[role]), suitDark = suit.clone().multiplyScalar(0.82);
  const vestCol = role === 'peintre' ? 0xf2f2ee : (VEST[role] || null);
  const moustache = (w.seedVal % 3) === 0;
  obj.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
    o.userData.pickRoot = w.root;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    if (/^(eye|eyebrow|moustache)/i.test(mats[0].name || '')) o.castShadow = false;   // détails trop petits pour projeter une ombre visible
    const out = mats.map(m0 => {
      const m = m0.clone(); const nm = (m.name || '').toLowerCase(); const mesh = (o.name || '').toLowerCase();
      // matériaux du modèle « Worker » de Quaternius (et noms génériques)
      if (/skin|face|hand/.test(nm)) { m.color = skin.clone(); m.roughness = 0.55; }
      else if (/eyebrow|hair|beard/.test(nm)) m.color = new THREE.Color(0x0e0e0e);
      else if (/moustache/.test(nm)) { m.color = new THREE.Color(0x0e0e0e); if (!moustache) o.visible = false; }
      else if (/^eye/.test(nm)) { /* inchangé */ }
      else if (nm === 'worker_yellow' && /head/.test(mesh)) {           // casque de chantier
        if (helmetCol !== null) { m.color = new THREE.Color(helmetCol); m.roughness = 0.3; } else o.visible = false;
      }
      else if (nm === 'worker_yellow') m.color = vestCol ? new THREE.Color(0xc9cdd0) : suit.clone();   // bandes du gilet
      else if (/vest/.test(nm)) m.color = vestCol ? new THREE.Color(vestCol) : suit.clone();
      else if (/lightbrown|shirt|top|jacket/.test(nm)) m.color = suit.clone();
      else if (/brown|leg|pant|trouser/.test(nm)) m.color = suitDark.clone();
      else if (/black|shoe|boot|feet|foot/.test(nm)) m.color = new THREE.Color(0x1c1b1a);
      else if (/grey|gray/.test(nm)) m.color = new THREE.Color(0x2b2b2b);
      else m.color = suit.clone();
      if (!/skin/.test(nm)) m.roughness = Math.max(m.roughness ?? 0.8, 0.75);
      m.metalness = 0;
      if (vestCol && /vest/.test(nm)) { m.emissive = new THREE.Color(vestCol); m.emissiveIntensity = 0.05; }
      return m;
    });
    o.material = Array.isArray(o.material) ? out : out[0];
  });
  mergeSkinned(obj);
  // animations
  const clips = model.clips.concat(lib.shared);
  const mixer = new THREE.AnimationMixer(obj);
  const walk = findClip(clips, lib.clips.marche, [/^walk$/i, /walk/i, /run/i]);
  const idle = findClip(clips, lib.clips.repos, [/^idle$/i, /idle/i, /stand/i]);
  const work = findClip(clips, lib.clips.travail, [/interact/i, /work/i, /punch/i, /use/i, /hammer/i]);
  const actWalk = walk && mixer.clipAction(walk), actIdle = idle && mixer.clipAction(idle);
  const actWork = work && ['rivet', 'riveth', 'wrench', 'sand', 'pick'].includes(w.anim) ? mixer.clipAction(work) : null;
  for (const a of [actWalk, actIdle, actWork]) if (a) { a.play(); a.setEffectiveWeight(0); }
  // os pour les gestes procéduraux superposés
  const bones = {
    head: findBone(obj, [/^head$/i, /head/i]),
    armR: findBone(obj, [/^upperarmr$/i, /upperarm.*r$/i, /upperarm_r/i, /arm\.r$/i, /rightarm$/i, /shoulder.*r/i]),
    armL: findBone(obj, [/^upperarml$/i, /upperarm.*l$/i, /upperarm_l/i, /arm\.l$/i, /leftarm$/i, /shoulder.*l/i]),
    foreR: findBone(obj, [/lowerarm.*r/i, /forearm.*r/i, /rightforearm/i]),
    foreL: findBone(obj, [/lowerarm.*l/i, /forearm.*l/i, /leftforearm/i]),
    handR: findBone(obj, [/^wrist.*r$/i, /hand.*r$/i, /hand_r/i, /righthand$/i, /hand\.r/i]),
    spine: findBone(obj, [/spine.*2/i, /chest/i, /spine/i])
  };
  // accessoires attachés aux os (dimensions en mètres, compensation de l'échelle de l'os)
  const attachTo = (bone, mesh, offset) => {
    if (!bone) return;
    obj.updateMatrixWorld(true);
    const s = new THREE.Vector3(); bone.getWorldScale(s);
    const holder = new THREE.Group(); holder.scale.setScalar(1 / (s.x || 1)); holder.add(mesh);
    if (offset) mesh.position.copy(offset);
    bone.add(holder);
  };
  const std = (c, r = 0.35) => ACC[c + '_' + r] || (ACC[c + '_' + r] = new THREE.MeshStandardMaterial({ color: c, roughness: r }));
  const head = HEAD[role];
  const hasHelmet = !!obj.getObjectByName('Worker_Head_1');
  if (typeof head === 'number' && !hasHelmet) {
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.135, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), std(head, 0.28));
    helmet.castShadow = true; attachTo(bones.head, helmet, new THREE.Vector3(0, 0.1, 0.01));
  } else if (head === 'cap') {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.118, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), std(0x1b2838, 0.7));
    attachTo(bones.head, cap, new THREE.Vector3(0, 0.09, 0));
  } else if (head === 'hood') {
    const hood = new THREE.Mesh(new THREE.SphereGeometry(0.13, 20, 14), std(0xe6e6e1, 0.85)); hood.scale.set(1, 1.1, 1.05);
    attachTo(bones.head, hood, new THREE.Vector3(0, 0.06, -0.015));
  }
  // petits accessoires (lunettes, bouchons d'oreille, outil) : masqués quand le personnage est loin (niveau de détail)
  const small = w.smallAcc = [];
  if (['monteur', 'mecanicien', 'peintre'].includes(role)) {
    const gl = new THREE.Mesh(new THREE.CapsuleGeometry(0.022, 0.12, 4, 8), ACC.glasses || (ACC.glasses = new THREE.MeshStandardMaterial({ color: 0x1e2a35, roughness: 0.08, metalness: 0.4 })));
    gl.rotation.z = Math.PI / 2; attachTo(bones.head, gl, new THREE.Vector3(0, 0.07, 0.1)); small.push(gl);
  }
  if (role === 'monteur') for (const sx of [-1, 1]) { const ep = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), std(0xff8a1e, 0.6)); attachTo(bones.head, ep, new THREE.Vector3(sx * 0.085, 0.05, 0)); small.push(ep); }
  if (VEST[role] && !hasHelmet) {
    const vest = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.18, 0.42, 20, 1, true), new THREE.MeshStandardMaterial({ color: VEST[role], roughness: 0.6, side: THREE.DoubleSide, emissive: VEST[role], emissiveIntensity: 0.06 }));
    vest.scale.z = 0.7; attachTo(bones.spine, vest, new THREE.Vector3(0, 0.05, 0));
  }
  if (w.toolMesh && bones.handR) { const tl = cloneNoUserData(w.toolMesh); attachTo(bones.handR, tl, new THREE.Vector3(0, 0.08, 0.02)); small.push(tl); }
  // remplacement visuel
  w.body.visible = false;
  // corps procédural masqué : ses matrices ne sont plus recalculées à chaque image
  w.body.matrixAutoUpdate = false; w.body.matrixWorldAutoUpdate = false;
  if (w.carry) w.carry.position.y = 1.0;
  w.root.add(obj);
  const base = new Map(); for (const b of Object.values(bones)) if (b) base.set(b, b.rotation.clone());
  w.gltf = {
    obj, mixer, bones,
    reset() { mixer.setTime(0); },
    update(dt, moving, t) {
      for (const [b, r] of base) b.rotation.copy(r);
      const wk = moving ? 1 : 0;
      if (actWalk) actWalk.setEffectiveWeight(wk);
      if (actWork) { actWork.setEffectiveWeight(1 - wk); if (actIdle) actIdle.setEffectiveWeight(0); }
      else if (actIdle) actIdle.setEffectiveWeight(1 - wk);
      if (actWalk) actWalk.timeScale = w.speed / 1.2;
      mixer.update(dt);
      if (moving || actWork) return;
      // gestes de travail superposés à l'animation de repos
      const a = w.anim;
      const add = (b, x, y, z) => { if (b) { b.rotation.x += x; b.rotation.y += y || 0; b.rotation.z += z || 0; } };
      if (a === 'rivet' || a === 'riveth') {
        const j = (t % 3.2) < 1.8 ? Math.sin(t * 60) * 0.03 : 0; const up = a === 'riveth' ? -1.9 : -1.2;
        add(bones.armR, up + j, 0, 0); add(bones.armL, up + 0.2, 0, 0); add(bones.foreR, -0.5, 0, 0); add(bones.foreL, -0.6, 0, 0);
      } else if (a === 'inspect') {
        add(bones.armL, -0.9, 0, 0); add(bones.foreL, -1.2, 0, 0); add(bones.head, 0.25, Math.sin(t * 0.45) * 0.5, 0);
      } else if (a === 'paint') {
        const sw = Math.sin(t * 1.6); add(bones.armR, -1.3, 0, sw * 0.35); add(bones.spine, 0, sw * 0.3, 0);
      } else if (a === 'sand' || a === 'pick' || a === 'wrench') {
        const s = Math.sin(t * (a === 'sand' ? 4.5 : 1.5)); add(bones.armR, -0.9 + 0.15 * s, 0, 0); add(bones.foreR, -0.5, 0, 0); add(bones.spine, 0.25, 0, 0);
      }
    }
  };
}
