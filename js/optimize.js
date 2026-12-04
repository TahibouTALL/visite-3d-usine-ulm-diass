// Optimisation du rendu : fusion des géométries statiques par matériau, pour réduire les appels de dessin.
// L'aspect ne change pas : les sommets sont figés en coordonnées monde, les matériaux identiques sont mutualisés
// (et les matériaux standard qui ne diffèrent que par la couleur, la rugosité ou le métal sont réunis, valeurs par sommet),
// les drapeaux d'ombre et de calque sont conservés. Les objets animés, transparents, skinnés ou instanciés restent à part.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// texture : même image (copies partageant la même source) et mêmes réglages -> même signature
const tex = (t) => (t ? [t.source.uuid, t.repeat.x, t.repeat.y, t.offset.x, t.offset.y, t.rotation, t.wrapS, t.wrapT, t.colorSpace, t.flipY].join(',') : '');
// Matériau standard « simple » : sa couleur, sa rugosité et son caractère métallique peuvent être portés par les sommets.
// Des pièces de couleurs différentes partagent alors un seul maillage fusionné et un seul appel de dessin, avec un aspect
// identique (valeurs exactes par sommet, voir rmMaterial).
const loose = (m) => m.type === 'MeshStandardMaterial' && !m.vertexColors && !m.metalnessMap && !m.aoMap && !m.lightMap && !m.alphaMap
  && !m.bumpMap && !m.displacementMap && !m.userData.noLoose;
function signature(m) {
  const base = [m.type, m.emissive && m.emissive.getHex(), m.emissiveIntensity,
    m.opacity, m.side, m.flatShading, m.envMapIntensity, m.clearcoat, m.clearcoatRoughness,
    tex(m.map), tex(m.envMap), tex(m.normalMap), tex(m.roughnessMap), tex(m.emissiveMap), m.normalScale && m.normalScale.x, m.normalScale && m.normalScale.y, m.alphaTest, m.vertexColors];
  return loose(m) ? 'L|' + base.join('|') : [...base, m.color && m.color.getHex(), m.roughness, m.metalness].join('|');
}
// matériau des maillages fusionnés multicolores : couleur (attribut color), rugosité et métal (attribut rm) par sommet
const rmCache = new Map();
function rmMaterial(sig, base) {
  let m = rmCache.get(sig);
  if (m) return m;
  m = base.clone();
  m.vertexColors = true; m.color.set(0xffffff); m.roughness = 1; m.metalness = 1;
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = 'attribute vec2 rm;\nvarying vec2 vRM;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vRM = rm;');
    sh.fragmentShader = 'varying vec2 vRM;\n' + sh.fragmentShader
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vRM.x;\n#ifdef USE_ROUGHNESSMAP\n  vec4 texelRoughness = texture2D( roughnessMap, vRoughnessMapUv );\n  roughnessFactor *= texelRoughness.g;\n#endif')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vRM.y;');
  };
  m.customProgramCacheKey = () => 'rm-par-sommet';
  rmCache.set(sig, m);
  return m;
}
// maillage à plusieurs matériaux (murs : faces intérieure et extérieure) : une pièce par matériau, pour la fusion
function splitMulti(root) {
  const list = [];
  root.traverse(o => { if (o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && Array.isArray(o.material) && o.geometry.groups.length && o.geometry.index) list.push(o); });
  for (const o of list) {
    const g = o.geometry, idx = g.index.array;
    for (const gr of g.groups) {
      const mat = o.material[gr.materialIndex]; if (!mat || gr.count === 0) continue;
      const sub = new THREE.BufferGeometry();
      for (const k in g.attributes) sub.setAttribute(k, g.attributes[k]);
      sub.setIndex(new THREE.BufferAttribute(idx.slice(gr.start, gr.start + gr.count), 1));
      const m = new THREE.Mesh(sub, mat);
      m.position.copy(o.position); m.quaternion.copy(o.quaternion); m.scale.copy(o.scale);
      m.castShadow = o.castShadow; m.receiveShadow = o.receiveShadow; m.layers.mask = o.layers.mask; m.renderOrder = o.renderOrder;
      m.userData = Object.assign({}, o.userData);
      o.parent.add(m);
    }
    o.parent.remove(o);
  }
}

const _v = new THREE.Vector3(), _s = new THREE.Sphere();

export function mergeStatic(root, { skip = [], cell = 22 } = {}) {
  splitMulti(root);
  root.updateMatrixWorld(true);
  const skipSet = new Set();
  for (const o of skip) if (o) o.traverse(x => skipSet.add(x));
  const canon = new Map();       // signature -> matériau commun
  const sigCache = new Map();    // matériau -> signature
  const groups = new Map();      // clé -> { mat, list, flags }
  let before = 0;
  root.traverse(o => {
    if (!o.isMesh || o.isSkinnedMesh || o.isInstancedMesh || skipSet.has(o)) return;
    const mat = o.material;
    if (Array.isArray(mat) || !mat || mat.isShaderMaterial || mat.transparent || mat.map && mat.map.isVideoTexture) return;
    for (let p = o; p; p = p.parent) if (!p.visible) return;
    const g = o.geometry;
    if (!g.attributes.position || !g.attributes.normal || g.morphAttributes.position) return;
    if (o.matrixWorld.determinant() <= 0) return;
    before++;
    let sig = sigCache.get(mat); if (sig === undefined) sigCache.set(mat, sig = signature(mat));
    if (!canon.has(sig)) canon.set(sig, mat);
    const attrs = Object.keys(g.attributes).sort().join(',') + (g.index ? '+i' : '');
    // regroupement par cellule d'espace (les objets cliquables sont fusionnés aussi : une table de correspondance
    // « triangle -> objet » conserve la sélection, voir pickRootAt)
    if (!g.boundingSphere) g.computeBoundingSphere();
    _s.copy(g.boundingSphere).applyMatrix4(o.matrixWorld);
    const where = 'c' + Math.floor(_s.center.x / cell) + '_' + Math.floor(_s.center.z / cell) + '_' + Math.floor(_s.center.y / 8);
    const key = [sig, attrs, o.castShadow, o.receiveShadow, o.layers.mask, o.renderOrder, where].join('#');
    let grp = groups.get(key);
    if (!grp) groups.set(key, grp = { mat: canon.get(sig), sig, list: [], src: [], first: o, looks: new Set() });
    if (sig[0] === 'L') grp.looks.add(mat.color.getHex() + '/' + mat.roughness + '/' + mat.metalness);
    // copie transformée (les volumes englobants ne sont pas recalculés pour chaque pièce, mais une fois après la fusion)
    const c = g.clone(); c.boundingBox = c.boundingSphere = null; c.applyMatrix4(o.matrixWorld);
    grp.list.push(c); grp.src.push(o);
  });
  let after = 0;
  const done = [];
  for (const grp of groups.values()) {
    // un seul maillage dans le groupe : on ne le touche pas
    if (grp.list.length < 2) { grp.list.forEach(g => g.dispose()); continue; }
    // plages de triangles de chaque objet cliquable, dans l'ordre de fusion
    const ranges = []; let tri = 0;
    grp.list.forEach((g, i) => {
      const n = (g.index ? g.index.count : g.attributes.position.count) / 3;
      const root = grp.src[i].userData.pickRoot || null;
      const last = ranges[ranges.length - 1];
      if (last && last[2] === root) last[1] = tri + n; else ranges.push([tri, tri + n, root]);
      tri += n;
    });
    // plusieurs couleurs (ou rugosités) dans le groupe : valeurs portées par les sommets
    const perVertex = grp.looks.size > 1;
    if (perVertex) grp.list.forEach((g, i) => {
      const m = grp.src[i].material, n = g.attributes.position.count, col = new Float32Array(n * 3), rm = new Float32Array(n * 2);
      for (let k = 0; k < n; k++) { col[k * 3] = m.color.r; col[k * 3 + 1] = m.color.g; col[k * 3 + 2] = m.color.b; rm[k * 2] = m.roughness; rm[k * 2 + 1] = m.metalness; }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('rm', new THREE.BufferAttribute(rm, 2));
    });
    const indexed = grp.list.every(g => g.index), mixed = !indexed && grp.list.some(g => g.index);
    const merged = mergeGeometries(mixed ? grp.list.map(g => (g.index ? g.toNonIndexed() : g)) : grp.list, false);
    grp.list.forEach(g => g.dispose());
    if (!merged) continue;
    merged.computeBoundingSphere(); merged.computeBoundingBox();
    // une seule couleur dans le groupe : matériau d'origine de ses pièces (le matériau « commun » d'une signature
    // sans couleur peut avoir une autre couleur)
    const m = new THREE.Mesh(merged, perVertex ? rmMaterial(grp.sig, grp.mat) : (grp.sig[0] === 'L' ? grp.first.material : grp.mat));
    m.castShadow = grp.first.castShadow; m.receiveShadow = grp.first.receiveShadow;
    m.layers.mask = grp.first.layers.mask; m.renderOrder = grp.first.renderOrder;
    m.name = 'fusion';
    if (ranges.length === 1) { if (ranges[0][2]) m.userData.pickRoot = ranges[0][2]; }
    else if (ranges.some(r => r[2])) m.userData.pickRanges = ranges;
    m.matrixAutoUpdate = false;
    done.push([m, grp.src]);
  }
  // les objets d'origine sont retirés de la scène, mais conservés (matrices monde figées) pour la sélection à la souris :
  // un rayon teste ainsi quelques petites pièces au lieu de tous les triangles d'un grand maillage fusionné
  const sources = [];
  for (const [m, src] of done) {
    for (const o of src) { o.parent.remove(o); o.matrixAutoUpdate = false; o.matrixWorldAutoUpdate = false; sources.push(o); }
    root.add(m);
    after++;
  }
  // les maillages restants (groupes d'un seul élément) gardent leur matériau d'origine
  root.updateMatrixWorld(true);
  return { before, after: after + (before - done.reduce((a, d) => a + d[1].length, 0)), sources };
}

// Objet cliquable touché par un rayon dans un maillage fusionné (indice du triangle touché)
export function pickRootAt(mesh, faceIndex) {
  const r = mesh.userData.pickRanges;
  if (!r || faceIndex == null) return mesh.userData.pickRoot || null;
  let lo = 0, hi = r.length - 1;
  while (lo <= hi) { const mid = (lo + hi) >> 1; if (faceIndex < r[mid][0]) hi = mid - 1; else if (faceIndex >= r[mid][1]) lo = mid + 1; else return r[mid][2]; }
  return null;
}

// Fusion des pièces d'un objet animé d'un seul bloc (pale de brasseur, par exemple) dans son propre repère :
// toutes ses pièces deviennent un seul maillage (couleurs, rugosité et métal par sommet), qui tourne avec l'objet.
export function mergeLocal(group) {
  group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert(), mtx = new THREE.Matrix4();
  const parts = [];
  group.traverse(o => { if (o.isMesh && !Array.isArray(o.material) && loose(o.material) && !o.material.map && !o.material.roughnessMap && o.geometry.attributes.normal) parts.push(o); });
  if (parts.length < 2) return null;
  const sig = signature(parts[0].material);
  if (parts.some(o => signature(o.material) !== sig)) return null;
  const geos = parts.map(o => {
    let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    g = new THREE.BufferGeometry().setAttribute('position', g.attributes.position).setAttribute('normal', g.attributes.normal);
    g.applyMatrix4(mtx.multiplyMatrices(inv, o.matrixWorld));
    const m = o.material, n = g.attributes.position.count, col = new Float32Array(n * 3), rm = new Float32Array(n * 2);
    for (let k = 0; k < n; k++) { col[k * 3] = m.color.r; col[k * 3 + 1] = m.color.g; col[k * 3 + 2] = m.color.b; rm[k * 2] = m.roughness; rm[k * 2 + 1] = m.metalness; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('rm', new THREE.BufferAttribute(rm, 2));
    return g;
  });
  const merged = mergeGeometries(geos, false);
  if (!merged) return null;
  merged.computeBoundingSphere();
  const mesh = new THREE.Mesh(merged, rmMaterial(sig, parts[0].material));
  mesh.castShadow = parts.some(o => o.castShadow); mesh.receiveShadow = parts.some(o => o.receiveShadow);
  for (const o of parts) o.parent.remove(o);
  for (const c of [...group.children]) if (c.isGroup && !c.children.length) group.remove(c);
  group.add(mesh);
  return mesh;
}

// Atlas des panneaux : les enseignes, pictogrammes et affiches (textures dessinées dans le navigateur, une par panneau)
// sont regroupés dans quelques grandes textures ; leurs coordonnées de texture sont recalées, et tous les panneaux d'un
// même atlas partagent un matériau : la fusion en fait un seul appel de dessin au lieu d'un par panneau.
export function atlasSigns(root, { size = 4096, pad = 6 } = {}) {
  const cands = [];
  root.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || Array.isArray(o.material)) return;
    const m = o.material, t = m.map;
    if (m.type !== 'MeshStandardMaterial' || !t || !t.isCanvasTexture || !(t.image instanceof HTMLCanvasElement) || m.transparent || m.alphaTest > 0) return;
    if (t.repeat.x !== 1 || t.repeat.y !== 1 || t.offset.x !== 0 || t.offset.y !== 0 || t.wrapS !== THREE.ClampToEdgeWrapping || t.wrapT !== THREE.ClampToEdgeWrapping) return;
    if (m.normalMap || m.roughnessMap || m.side !== THREE.FrontSide || (m.emissiveMap && m.emissiveMap.source !== t.source)) return;
    const uv = o.geometry.attributes.uv; if (!uv) return;
    for (let i = 0; i < uv.count; i++) { const u = uv.getX(i), v = uv.getY(i); if (u < -1e-4 || u > 1.0001 || v < -1e-4 || v > 1.0001) return; }
    if (t.image.width > size - 2 * pad || t.image.height > size / 4) return;
    cands.push(o);
  });
  if (cands.length < 4) return 0;
  // emplacement de chaque image (rangées de hauteur décroissante)
  const srcs = [...new Set(cands.map(o => o.material.map.source))].sort((a, b) => b.data.height - a.data.height);
  const atlases = [], place = new Map();
  let cur = null, x = 0, y = 0, rowH = 0;
  const newAtlas = () => { const c = document.createElement('canvas'); c.width = c.height = size; cur = { canvas: c, ctx: c.getContext('2d'), used: 0 }; atlases.push(cur); x = 0; y = 0; rowH = 0; };
  for (const s of srcs) {
    const w = s.data.width + 2 * pad, h = s.data.height + 2 * pad;
    if (!cur) newAtlas();
    if (x + w > size) { x = 0; y += rowH; rowH = 0; }
    if (y + h > size) { newAtlas(); }
    const ctx = cur.ctx, img = s.data, X = x + pad, Y = y + pad, iw = img.width, ih = img.height;
    // marges : bords de l'image étirés (pas de fuite de couleur voisine dans les niveaux de détail)
    ctx.drawImage(img, 0, 0, iw, 1, X, Y - pad, iw, pad); ctx.drawImage(img, 0, ih - 1, iw, 1, X, Y + ih, iw, pad);
    ctx.drawImage(img, 0, 0, 1, ih, X - pad, Y, pad, ih); ctx.drawImage(img, iw - 1, 0, 1, ih, X + iw, Y, pad, ih);
    ctx.drawImage(img, X, Y);
    place.set(s, { atlas: cur, u0: X / size, v0: 1 - (Y + ih) / size, su: iw / size, sv: ih / size });
    x += w; rowH = Math.max(rowH, h); cur.used++;
  }
  const texOf = new Map(), matOf = new Map();
  for (const a of atlases) {
    const t = new THREE.CanvasTexture(a.canvas); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.needsUpdate = true;
    texOf.set(a, t);
  }
  for (const o of cands) {
    const m = o.material, p = place.get(m.map.source), t = texOf.get(p.atlas);
    const emis = !!m.emissiveMap;
    const key = [p.atlas.canvas.id || atlases.indexOf(p.atlas), emis, m.emissiveIntensity, m.roughness, m.metalness, m.color.getHex(), m.emissive.getHex()].join('|');
    let am = matOf.get(key);
    if (!am) { am = m.clone(); am.map = t; if (emis) am.emissiveMap = t; matOf.set(key, am); }
    const g = o.geometry.clone(), uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, p.u0 + uv.getX(i) * p.su, p.v0 + uv.getY(i) * p.sv);
    uv.needsUpdate = true;
    o.geometry = g; o.material = am;
  }
  return cands.length;
}
