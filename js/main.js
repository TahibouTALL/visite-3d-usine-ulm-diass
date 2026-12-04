// FAL-ZESID : visite 3D : moteur de rendu, modes de visite, boucle d'animation.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { buildEffects } from './effects.js';
import { loadCharacters, applyCharacters } from './characters.js';
import { mergeStatic, pickRootAt, atlasSigns } from './optimize.js';

import { loadData, DATA, tourSteps, zoneInfo, zoneAt } from './data.js';
import { initMaterials, M } from './materials.js';
import { preloadBaked, exportBaked, floorTexture } from './textures.js';
import { buildFactory, animated } from './factory.js';
import { populate } from './workers.js';
import { buildTimeline } from './timeline.js';
import { colliders, pickables, P } from './util.js';
import { initOffline } from './offline.js';
import { showInfo, hideInfo, isInfoOpen, renderGlossary, zoneLabel, MiniMap } from './ui.js';

const $ = (id) => document.getElementById(id);
window.__fzStarted = true;   // le module principal a démarré (voir la garde de index.html)
const PARAMS = new URLSearchParams(location.search);
const AUTO = PARAMS.get('tour') === 'auto';
const CAPTURE = AUTO && PARAMS.get('capture') === '1';
if (AUTO) document.body.classList.add('auto');
const isTouch = matchMedia('(pointer: coarse)').matches;
const ROOF = 1;

// ---------------------------------------------------------------- Qualité
let quality = 'haute';
let renderScale = 1;   // résolution de rendu en qualité basse : réduite automatiquement si la carte graphique peine
try { quality = localStorage.getItem('falzesid-q') || (isTouch ? 'basse' : 'haute'); } catch (e) { quality = isTouch ? 'basse' : 'haute'; }
function setQualityChips() { $('q-label').textContent = quality; }
setQualityChips();
// Paliers de la qualité haute : la qualité reste « haute » (ombres, occlusion ambiante, halo, anticrénelage), mais son coût
// s'adapte à la carte graphique. Le palier baisse seulement si l'image devient saccadée.
// (sans multi-échantillonnage, l'anticrénelage est fait par FXAA dans la passe finale)
const HI_TIERS = [
  { prMax: 1.5, scale: 1, msaa: 4, ao: 16, pd: 8, aoScale: 0.5 },
  { prMax: 1.25, scale: 1, msaa: 2, ao: 12, pd: 6, aoScale: 0.5 },
  { prMax: 1, scale: 1, msaa: 0, ao: 12, pd: 4, aoScale: 0.5 },
  { prMax: 1, scale: 0.85, msaa: 0, ao: 8, pd: 4, aoScale: 0.4 },
  { prMax: 1, scale: 0.75, msaa: 0, ao: 8, pd: 4, aoScale: 0.35 },
  { prMax: 1, scale: 0.67, msaa: 0, ao: 8, pd: 4, aoScale: 0.35 }
];
let hiTier = Math.min(HI_TIERS.length - 1, +(PARAMS.get('tier') || 0)), hiTierStart = hiTier;

// ---------------------------------------------------------------- Rendu
const canvas = $('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: CAPTURE });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.82;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
// Ombres pré-calculées : le décor est immobile, ses cartes d'ombre sont calculées une fois (après le chargement et à chaque
// changement de qualité), puis réutilisées à chaque image. Les personnages et le chariot, qui bougent, ont une ombre de contact.
renderer.shadowMap.autoUpdate = false;
let shadowDirty = 2;   // nombre d'images à venir dont les cartes d'ombre doivent être recalculées
renderer.setSize(Math.max(1, innerWidth), Math.max(1, innerHeight));
renderer.info.autoReset = true;
// Rendu logiciel (sans carte graphique) : qualité basse par défaut, sauf choix déjà enregistré
try {
  const gl = renderer.getContext(); const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const gpu = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
  let stored = null; try { stored = localStorage.getItem('falzesid-q'); } catch (e) {}
  if (!stored && /swiftshader|llvmpipe|software|basic render/i.test(gpu)) { quality = 'basse'; setQualityChips(); }
  // palier de départ de la qualité haute selon la carte graphique et le nombre de pixels à dessiner : une carte intégrée
  // commence directement au palier adapté (sans quelques secondes saccadées), puis la régulation affine
  if (!PARAMS.has('tier')) {
    const px = innerWidth * innerHeight * Math.min(devicePixelRatio, 1.5) ** 2;
    if (/intel/i.test(gpu) && !/iris|arc/i.test(gpu)) hiTier = px > 1.6e6 ? 4 : px > 0.95e6 ? 3 : 2;   // Intel HD / UHD
    else if (/intel/i.test(gpu) || /radeon\(tm\) graphics|radeon graphics|vega \d|mali|adreno|powervr|apple gpu/i.test(gpu)) hiTier = px > 1.6e6 ? 2 : 1;   // Iris Xe, Radeon intégrées, mobiles
  }
  if (CAPTURE) hiTier = 0;   // capture vidéo : pleine qualité, quel que soit le temps de calcul
  hiTierStart = hiTier;
} catch (e) {}

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(68, innerWidth / innerHeight, 0.1, 3000);   // plan proche à 10 cm : meilleure précision de profondeur (pas de scintillement des marquages au sol)
camera.position.set(70, 45, 40);
camera.layers.enable(ROOF);

// Environnement (réflexions) + ciel physique
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.24;

const sky = new Sky(); sky.scale.setScalar(4000); scene.add(sky);
const sunDir = new THREE.Vector3();
{
  const u = sky.material.uniforms;
  u.turbidity.value = 6.5; u.rayleigh.value = 1.4; u.mieCoefficient.value = 0.006; u.mieDirectionalG.value = 0.82;
  // soleil d'après-midi à Dakar (14,7° N) : ouest-sud-ouest, hauteur ~40°
  const elev = THREE.MathUtils.degToRad(40), az = THREE.MathUtils.degToRad(248);
  sunDir.set(Math.sin(az) * Math.cos(elev), Math.sin(elev), -Math.cos(az) * Math.cos(elev)).normalize();
  u.sunPosition.value.copy(sunDir);
}
scene.fog = new THREE.Fog(0xcfc6b6, 160, 900);
// Ciel pré-calculé : le soleil ne bouge pas, le ciel physique (calcul de diffusion coûteux à chaque pixel) est rendu une fois
// dans une texture cubique, qui sert ensuite de fond de scène (une simple lecture de texture par pixel).
function bakeSky() {
  try {
    const rt = new THREE.WebGLCubeRenderTarget(512, { type: THREE.HalfFloatType, generateMipmaps: false });
    const cc = new THREE.CubeCamera(1, 6000, rt);
    const tmp = new THREE.Scene(); tmp.add(sky);
    cc.update(renderer, tmp);
    tmp.remove(sky);
    scene.background = rt.texture;
  } catch (e) { console.warn('Ciel pré-calculé indisponible', e); if (!sky.parent) scene.add(sky); }
}

const hemi = new THREE.HemisphereLight(0xdfe8f2, 0x6e6152, 0.3); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffd9a6, 4.6);
sun.position.copy(P(25, 15, 0)).addScaledVector(sunDir, 90); sun.target.position.copy(P(25, 15, 0));
sun.castShadow = true;
Object.assign(sun.shadow.camera, { left: -62, right: 62, top: 50, bottom: -50, near: 10, far: 220 });
sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.025; sun.shadow.radius = 2;
sun.shadow.camera.layers.enable(ROOF);
scene.add(sun, sun.target);
// Éclairage LED de la nef (lumière zénithale diffuse) : ombres sous les équipements
const nave = new THREE.DirectionalLight(0xfff4e4, 1.15);
nave.position.set(26.5, 7.45, -13.5); nave.target.position.set(25, 0, -15);
nave.castShadow = true;
nave.shadow.camera.up.set(0, 0, -1);
Object.assign(nave.shadow.camera, { left: -27, right: 27, top: 17, bottom: -17, near: 0.05, far: 10 });
nave.shadow.bias = -0.0005; nave.shadow.normalBias = 0.05;   // 0,05 : supprime l'acné d'ombre (rayures) des façades éclairées en incidence rasante
scene.add(nave, nave.target);

let composer = null, gtao = null, bloom = null, bokeh = null, finalPass = null, effects = null;
// les effets volumétriques sont masqués pendant les passes de profondeur (flou de la capture vidéo)
function hideFx(pass) { const r = pass.render.bind(pass); pass.render = (...a) => { const v = effects && effects.root.visible; if (effects) effects.root.visible = false; r(...a); if (effects) effects.root.visible = v; }; }
let PP = null, ppPromise = null;   // passes de post-traitement : chargées à la demande
function loadPP() {
  if (PP) return Promise.resolve();
  if (ppPromise) return ppPromise;
  return ppPromise = import('./postfx.js').then((m) => { PP = m; applyQuality(); })
    .catch(e => { console.warn('Post-traitement indisponible', e); quality = 'basse'; setQualityChips(); });
}
function applyQuality() {
  const hi = quality === 'haute', T = HI_TIERS[hiTier];
  // qualité haute : l'écran garde sa pleine résolution ; seule l'image intermédiaire est calculée à l'échelle du palier
  // (agrandie et renforcée par la passe finale) ; la capture vidéo et le rendu direct utilisent la même résolution partout
  const hiDirect = hi && (!PP || CAPTURE);
  renderer.setPixelRatio(hi ? Math.min(devicePixelRatio, T.prMax) * (hiDirect ? T.scale : 1) : (isTouch ? 1 : Math.min(devicePixelRatio, 1)) * renderScale);
  nave.castShadow = !isTouch;   // sur mobile : une seule carte d'ombre (soleil)
  for (const [l, s] of [[sun, hi ? 4096 : (isTouch ? 2048 : 2048)], [nave, hi ? 4096 : 2048]]) {
    if (l.shadow.mapSize.x !== s) { l.shadow.mapSize.set(s, s); if (l.shadow.map) { l.shadow.map.dispose(); l.shadow.map = null; } }
  }
  shadowDirty = 2;
  // aucune cible de rendu n'est créée tant que la fenêtre n'a pas de taille valide
  const W = innerWidth, H = innerHeight;
  if (!W || !H) { $('q-label').textContent = quality; return; }
  renderer.setSize(W, H);
  if (hi && !PP) loadPP();
  if (hi && PP) {
    const { EffectComposer, RenderPass, DepthAOPass, OutputPass, LightBloomPass, BokehPass, FinalPass } = PP;
    try {
      if (!composer) {
        // la profondeur de la passe principale sert à l'occlusion ambiante (pas de seconde passe de la scène)
        const rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: T.msaa, depthTexture: new THREE.DepthTexture(W, H) });
        composer = new EffectComposer(renderer, rt);
        composer.addPass(new RenderPass(scene, camera));
        // capture vidéo (flou de profondeur) : occlusion et halo mélangés à l'image, comme les passes d'origine
        gtao = new DepthAOPass(scene, camera, W, H, 0.5, CAPTURE);
        gtao.updateGtaoMaterial({ radius: 0.7, distanceExponent: 1.6, thickness: 1.5, scale: 1.25, samples: T.ao });
        gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 4, rings: 2, samples: T.pd });
        gtao.blendIntensity = 1.0;
        composer.addPass(gtao);
        bloom = new LightBloomPass(new THREE.Vector2(W, H), 0.32, 0.55, 2.4, 0.5, CAPTURE);
        composer.addPass(bloom);
        if (CAPTURE) {
          bokeh = new BokehPass(scene, camera, { focus: 6.0, aperture: 0.0016, maxblur: 0.0045 });
          hideFx(bokeh); composer.addPass(bokeh);
          composer.addPass(new OutputPass());
        } else composer.addPass(finalPass = new FinalPass(gtao, bloom));
        // qualité haute choisie après le chargement : occlusion et halo préparés en arrière-plan
        if (window.__fzReady) { fxReady = false; prepareFx(); }
      }
      // anticrénelage du palier : le changement du nombre d'échantillons recrée les cibles de rendu
      for (const rt of [composer.renderTarget1, composer.renderTarget2]) if (rt.samples !== T.msaa) { rt.samples = T.msaa; rt.dispose(); }
      gtao.updateGtaoMaterial({ samples: T.ao }); gtao.updatePdMaterial({ samples: T.pd }); gtao.aoScale = T.aoScale;
      composer.setPixelRatio(Math.min(devicePixelRatio, T.prMax) * (CAPTURE ? 1 : T.scale));
      composer.setSize(W, H);
      if (finalPass) finalPass.sharpen = T.scale < 1 ? 0.6 : 0;
    } catch (e) { console.warn('Post-traitement indisponible', e); composer = null; }
  }
  $('q-label').textContent = quality;
}
applyQuality();

// ---------------------------------------------------------------- Maillages
// Lecture d'un fichier avec suivi réel de l'avancement (octets reçus), décompression gzip si nécessaire
async function fetchBytes(url, onBytes) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(url + ' : ' + r.status);
  let buf;
  if (r.body && onBytes) {
    const rd = r.body.getReader(), chunks = []; let n = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; chunks.push(value); n += value.length; onBytes(value.length); }
    buf = new Uint8Array(n); let o = 0; for (const c of chunks) { buf.set(c, o); o += c.length; }
  } else buf = new Uint8Array(await r.arrayBuffer());
  if (buf[0] === 0x1f && buf[1] === 0x8b && typeof DecompressionStream !== 'undefined') {
    buf = new Uint8Array(await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  }
  return buf.buffer.byteLength === buf.length ? buf.buffer : buf.slice().buffer;
}

// Maillage binaire compact (tools/convert_mesh.py) : positions quantifiées sur 16 bits, indices 16 bits
async function loadMesh(url, matFor, { scale = 1, onBytes } = {}) {
  const ab = await fetchBytes(url, onBytes);
  const hl = new DataView(ab).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(ab, 4, hl)));
  const base = 4 + hl;
  const grp = new THREE.Group();
  for (const h of head) {
    const q = new Uint16Array(ab, base + h.po, h.nv * 3);
    const pos = new Float32Array(h.nv * 3);
    for (let i = 0; i < pos.length; i++) pos[i] = h.mn[i % 3] + q[i] / 65535 * h.ext[i % 3];
    let geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setIndex(new THREE.BufferAttribute(new Uint16Array(ab.slice(base + h.io, base + h.io + h.ni * 2)), 1));
    geo.rotateX(-Math.PI / 2); // repère CAO z vers le haut -> y vers le haut
    if (scale !== 1) geo.scale(scale, scale, scale);
    const smooth = /aile|ulm/.test(h.n);
    if (!smooth) geo = geo.toNonIndexed();
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, matFor(h.n, h.c));
    m.castShadow = true; m.receiveShadow = true; m.name = h.n;
    grp.add(m);
  }
  return grp;
}
// Révision B du bâti : préfixes des noms de pièces du maillage.
// Le maillage CAO n'a pas de coordonnées de texture : ses matériaux sont unis (une carte de rugosité y serait lue
// en un seul point et, selon la carte graphique, rendrait le bâti brillant, presque blanc).
// Couleurs : piétement et chevalets bleu RAL 5010, pièces mobiles rouge RAL 3020, volant noir, aile gris clair.
const JM = {};
function jigMat(k, o) {
  if (JM[k]) return JM[k];
  const m = JM[k] = new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.55, metalness: 0.15 }, o));
  if (m.metalness >= 0.5) { m.envMap = scene.environment; m.envMapIntensity = 0.6; }   // plateau et pièces en acier nu
  return m;
}
function jigMaterial(name) {
  const k = name.slice(0, 3);
  if (k === '01_' || k === '03_' || k === '13_' || k === '19_' || k === '25_' || k === '27_' || k === '29_') return jigMat('bleu', { color: 0x0e4f86 });   // RAL 5010
  if (k === '06_' || k === '24_' || k === '26_') return jigMat('rouge', { color: 0xbb1e10 });                                                    // RAL 3020
  if (k === '07_' || k === '08_') return jigMat('jaune', { color: 0xf0b81c });
  if (k === '17_' || k === '10_') return jigMat('orange', { color: 0xe2731c });
  if (k === '14_' || k === '16_' || k === '21_' || k === '02_') return jigMat('noir', { color: 0x1b1c1e, roughness: 0.7 });
  if (k === '99_') return jigMat('aile', { color: 0xc4c9ce, roughness: 0.42, metalness: 0.35, side: THREE.DoubleSide });       // aile : gris clair
  if (k === '11_') return jigMat('plateau', { color: 0xc9cdd1, roughness: 0.35, metalness: 0.6 });
  if (k === '04_') return jigMat('palier', { color: 0x3a3d40, roughness: 0.6, metalness: 0.3 });
  if (k === '23_') return jigMat('frein', { color: 0xbb1e10 });
  return jigMat('acier', { color: 0x9ea3a8, roughness: 0.4, metalness: 0.6 });
}

// ---------------------------------------------------------------- Chargement
let world = null, people = null, minimap = null, steps = [], loaded = false;
// avancement : « Chargement de l'usine en 3D… n % », avec l'étape en cours en plus petit
const progress = (p, t) => {
  const pc = (p * 100).toFixed(0); $('progress-bar').style.width = pc + '%'; $('progress-bar').parentElement.setAttribute('aria-valuenow', pc);
  const el = $('progress-text'); el.textContent = '';
  if (p >= 1 || p <= 0) { el.textContent = t; return; }
  const sp = document.createElement('span'); sp.className = 'spinner'; sp.setAttribute('aria-hidden', 'true');
  const st = document.createElement('span'); st.className = 'progress-step'; st.textContent = t;
  el.append(sp, `Chargement de l’usine en 3D… ${pc} %`, st);
};
const tick = () => new Promise(r => setTimeout(r, 16));

// Objets immobiles : leurs matrices sont calculées une fois, puis ne sont plus parcourues à chaque image
function freezeStatic(root, dynamic) {
  root.updateMatrixWorld(true);
  const dyn = new Set(), path = new Set();
  for (const d of dynamic) if (d) { d.traverse(x => dyn.add(x)); for (let p = d.parent; p; p = p.parent) path.add(p); }
  root.traverse(o => {
    if (dyn.has(o)) return;
    o.matrixAutoUpdate = false;
    if (!path.has(o)) o.matrixWorldAutoUpdate = false;   // sous-arbre entièrement immobile : plus parcouru
  });
}

// Un même matériau partagé par des objets aux réglages différents (réception des ombres, instanciation, squelette)
// obligeait le moteur à réévaluer son programme à chaque appel de dessin : chaque variante reçoit sa propre copie.
function splitMaterialVariants(root) {
  const seen = new Map();   // matériau -> Map(clé de variante -> matériau)
  root.traverse(o => {
    if (o.isMesh && Array.isArray(o.material)) for (const m of o.material) if (m.transparent && m.side === THREE.DoubleSide) m.forceSinglePass = true;
    if (!o.isMesh || Array.isArray(o.material) || !o.material) return;
    const m = o.material, g = o.geometry;
    // matériau transparent à deux faces : le moteur le dessine en deux passes et réévalue son programme à chaque fois.
    // Découpe nette (grillages, seuil alphaTest) : matériau opaque découpé ; verre et halos : une seule passe
    // (aspect inchangé : vitrages très clairs, halos additifs indépendants de l'ordre de dessin).
    if (m.transparent && m.side === THREE.DoubleSide && !m.forceSinglePass) {
      if (m.alphaTest > 0 && m.opacity >= 1) m.transparent = false; else m.forceSinglePass = true;
    }
    const key = [o.receiveShadow, !!o.isInstancedMesh, !!(o.isInstancedMesh && o.instanceColor), !!o.isSkinnedMesh, !!(g && g.morphAttributes && g.morphAttributes.position)].join('');
    let v = seen.get(m);
    if (!v) { v = new Map([[key, m]]); seen.set(m, v); return; }
    let mm = v.get(key);
    if (!mm) { mm = m.clone(); v.set(key, mm); }
    o.material = mm;
  });
}

// Ombres de contact des personnages et du chariot : un disque sombre et flou sous chacun (un seul appel de dessin)
let blobs = null;
function contactShadows(pop) {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(0,0,0,0.62)'); gr.addColorStop(0.45, 'rgba(0,0,0,0.38)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const geo = new THREE.PlaneGeometry(1, 1); geo.rotateX(-Math.PI / 2);
  const list = [...pop.workers.map(w => [w.root, 0.95, 0.95]), [pop.forklift.root, 1.7, 2.9]];
  const mesh = new THREE.InstancedMesh(geo, mat, list.length);
  mesh.frustumCulled = false; mesh.renderOrder = 1; mesh.raycast = () => {};
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(mesh);
  const q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), mtx = new THREE.Matrix4(), up = new THREE.Vector3(0, 1, 0);
  return {
    update() {
      list.forEach(([o, sx, sz], i) => {
        p.set(o.position.x, o.position.y + 0.012, o.position.z); q.setFromAxisAngle(up, o.rotation.y); s.set(sx, 1, sz);
        mesh.setMatrixAt(i, mtx.compose(p, q, s));
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
  };
}

// Préparation de l'affichage : les programmes de rendu de la scène sont compilés en parallèle, sans bloquer la page
// (extension KHR_parallel_shader_compile), pour la cible réellement utilisée (image intermédiaire en qualité haute) ;
// les textures sont transmises à la carte graphique une à une, puis une première image calcule les cartes d'ombre.
// L'occlusion ambiante et le halo sont préparés ensuite, en arrière-plan : ils apparaissent en fondu dès qu'ils sont prêts.
const T0 = performance.now();
const compiling = [];
function precompile(root) {
  try {
    renderer.setRenderTarget(quality === 'haute' && composer ? composer.readBuffer : null);
    compiling.push(renderer.compileAsync(root, camera).catch(() => null));
  } catch (e) { /* la compilation se fera au premier affichage */ }
  renderer.setRenderTarget(null);
}
const stamp = (what) => { if (PARAMS.has('debug')) console.info(what, Math.round(performance.now() - T0), 'ms'); };
let fxReady = false, fxFade = 1;
async function warmUp() {
  const hi = quality === 'haute' && composer;
  camera.position.set(25 + Math.cos(0.6) * 62, 30, -15 + Math.sin(0.6) * 46); camera.lookAt(27, 0, -15);
  const roof0 = roofVisible; setRoof(true);
  try {
    precompile(scene);
    await Promise.all(compiling);
  } catch (e) { console.warn('Compilation anticipée incomplète', e); }
  stamp('programmes de la scène prêts (' + renderer.info.programs.length + ')');
  // textures : envoi à la carte graphique avant la première image (sinon tout est envoyé d'un bloc à la première image)
  const texs = new Set();
  scene.traverse(o => { const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : []; for (const m of ms) for (const k in m) { const v = m[k]; if (v && v.isTexture && !v.isRenderTargetTexture) texs.add(v); } });
  let n = 0, tt = performance.now();
  for (const t of texs) { renderer.initTexture(t); if (++n % 6 === 0 && performance.now() - tt > 30) { await tick(); tt = performance.now(); } }
  stamp('textures envoyées (' + texs.size + ')');
  setRoof(roof0);
  if (hi) { gtao.enabled = false; bloom.enabled = false; }
  renderFrame(0);
  stamp('première image');
  if (hi) prepareFx(); else fxReady = true;
}
async function prepareFx() {
  try {
    gtao._useDepth(composer.readBuffer.depthTexture);
    const tmp = new THREE.Scene(), quad = new THREE.PlaneGeometry(2, 2);
    const mats = [gtao.nrmMaterial, gtao.gtaoMaterial, gtao.pdMaterial, bloom.materialHighPassFilter, ...bloom.separableBlurMaterials, bloom.compositeMaterial];
    if (CAPTURE) mats.push(gtao.blendMaterial, bloom.blendMaterial);
    for (const m of mats) if (m) { const q = new THREE.Mesh(quad, m); q.frustumCulled = false; tmp.add(q); }
    renderer.setRenderTarget(gtao.gtaoRenderTarget);
    await renderer.compileAsync(tmp, camera);
  } catch (e) { console.warn('Post-traitement : compilation anticipée incomplète', e); }
  renderer.setRenderTarget(null);
  stamp('post-traitements prêts');
  fxReady = true; fxFade = CAPTURE ? 1 : 0;
}
// fondu d'apparition de l'occlusion ambiante et du halo
function updateFx(dt) {
  if (!composer || !gtao) return;
  const on = fxReady && quality === 'haute';
  gtao.enabled = bloom.enabled = on;
  if (!on || fxFade >= 1) return;
  fxFade = Math.min(1, fxFade + dt / 1.2);
  gtao.blendIntensity = fxFade; bloom.strength = 0.32 * fxFade;
}

async function init() {
  try {
    const t0 = performance.now();
    // avancement réel : octets reçus des maillages binaires, puis étapes de construction
    const dl = { got: 0, total: 0 };
    const onBytes = (n) => { dl.got += n; progress(0.1 + 0.35 * Math.min(1, dl.got / (dl.total || 1)), 'Téléchargement du bâti d’aile…'); };
    progress(0.04, 'Lecture du plan masse et de l’équilibrage…');
    // passes de post-traitement de la qualité haute : chargées tout de suite (la cible de rendu doit exister pour compiler)
    const ppP = (AUTO || quality === 'haute') ? loadPP() : Promise.resolve();
    // textures pré-calculées (sol, tôles, béton, tissus) : téléchargées et décodées en parallèle du reste
    const bakedP = preloadBaked(quality).catch(() => 0);
    await loadData();
    bakeSky();
    const z = DATA.zones, b = DATA.bal;
    dl.total = 2 * 475000;   // taille approximative des deux maillages compressés
    // les téléchargements partent tout de suite, en parallèle de la génération des matériaux
    const meshP = Promise.all([
      loadMesh('assets/mesh/wing_jig.bin', jigMaterial, { onBytes }),
      loadMesh('assets/mesh/wing_jig_rot90.bin', jigMaterial, { onBytes })
    ]);
    const libP = loadCharacters().catch(e => { console.warn('Personnages riggés indisponibles, repli procédural', e); return null; });
    const nb = await bakedP;
    stamp('textures pré-calculées : ' + nb);
    progress(0.08, 'Génération des matériaux PBR…');
    initMaterials();
    // métaux nus (aluminium des avions, acier galvanisé) : reflets d'environnement plus présents que sur les surfaces
    // peintes, sinon ils paraissent presque noirs sous l'éclairage du hall
    for (const [m, k] of [[M.alu, 0.85], [M.aluDark, 0.7], [M.galva, 0.65]]) { m.envMap = scene.environment; m.envMapIntensity = k; m.needsUpdate = true; }
    // la compilation des programmes de rendu commence dès maintenant, en parallèle des téléchargements et de la construction
    await ppP;
    await tick();
    const [jig, jig90] = await meshP;
    progress(0.5, 'Construction du hall et des postes…'); await tick();
    world = await buildFactory(scene, z, quality, { jig, jig90 });
    precompile(scene);   // le hall vient d'être ajouté à la scène
    progress(0.68, 'Fusion des géométries statiques…'); await tick();
    // les très petites pièces (boulons, voyants, poignées) ne projettent pas d'ombre visible : elles sortent des cartes d'ombre
    world.root.updateMatrixWorld(true);
    const _sc = new THREE.Vector3();
    world.root.traverse(o => {
      if (!o.isMesh || !o.castShadow || o.isInstancedMesh) return;
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
      o.getWorldScale(_sc);
      if (o.geometry.boundingSphere.radius * Math.max(_sc.x, _sc.y, _sc.z) < 0.09) o.castShadow = false;
    });
    const skip = [...animated.props, ...animated.hoists.flatMap(h => [h.hoist, h.chain, h.hook])];
    const nAtlas = atlasSigns(world.root);   // panneaux réunis dans quelques textures (fusionnables)
    const mstat = mergeStatic(world.root, { skip, cell: 1000 });
    pickProxies = mstat.sources;
    console.info('Géométries fusionnées :', mstat.before, 'maillages ->', mstat.after, '; panneaux en atlas :', nAtlas);
    freezeStatic(world.root, skip);
    progress(0.76, 'Arrivée des opérateurs…'); await tick();
    const pop = populate(scene);
    // personnages riggés CC0 (assets/personnages/manifest.json) ; repli : ouvriers procéduraux
    try {
      progress(0.84, 'Chargement des personnages…');
      const lib = await libP;
      if (lib) console.info('Personnages riggés :', applyCharacters(pop.workers, lib));
    } catch (e) { console.warn('Personnages riggés indisponibles, repli procédural', e); }
    people = pop;
    // les personnages et le chariot bougent : ils ne sont pas dans les cartes d'ombre (calculées une fois), mais ont une ombre de contact
    for (const o of [...pop.workers.map(w => w.root), pop.forklift.root]) o.traverse(m => { if (m.isMesh) m.castShadow = false; });
    blobs = contactShadows(pop);
    effects = buildEffects(scene, sunDir, world.hall.lamps, quality);
    freezeStatic(effects.root, []);
    minimap = new MiniMap($('minimap-canvas'), onMiniMapClick);
    steps = tourSteps();
    $('tour-count').textContent = steps.length;
    buildTourDots();
    splitMaterialVariants(scene);
    progress(0.95, 'Préparation de l’affichage 3D…'); await tick();
    await warmUp();
    progress(1, 'Prêt.');
    loaded = true; clock.getDelta(); document.body.classList.add('scene-ready');
    window.__fzReady = true;
    $('welcome').classList.add('ready');
    for (const id of ['btn-enter', 'btn-enter-orbit', 'btn-enter-tour']) $(id).disabled = false;
    try { $('btn-enter').focus({ preventScroll: true }); } catch (e) {}
    $('btn-enter').querySelector('.btn__label').textContent = 'Entrer dans l’usine';
    buildPickList();
    initOffline();   // service worker : précache différé, après le premier affichage
    console.info('Chargement complet en', Math.round(performance.now() - t0), 'ms');
    // outil de pré-calcul des textures (tools/bake_textures.py)
    if (PARAMS.has('bake')) window.__fzBake = () => exportBaked(() => floorTexture(DATA.zones, quality === 'haute' ? 'basse' : 'haute'));
    if (AUTO) {
      quality = 'haute'; setQualityChips(); applyQuality();
      startAuto();
    }
  } catch (e) {
    console.error(e);
    progress(0, 'Erreur de chargement : ' + e.message);
    if (window.__fzFail) window.__fzFail('Une erreur a interrompu le chargement de la visite (' + e.message + ').');
  }
}

// ---------------------------------------------------------------- Modes de visite
let mode = 'intro';
const orbit = new OrbitControls(camera, canvas);
orbit.enableDamping = true; orbit.dampingFactor = 0.08;
orbit.target.set(25, 0, -15); orbit.maxPolarAngle = Math.PI * 0.47; orbit.minDistance = 6; orbit.maxDistance = 160;
orbit.enabled = false;
const fps = new PointerLockControls(camera, document.body);
const player = { pos: P(-7, 15, 1.7), yaw: -Math.PI / 2, pitch: 0 };
let roofVisible = true;

// requestPointerLock renvoie une promesse qui peut être rejetée : on la gère pour éviter une erreur non rattrapée
function tryLock() {
  try {
    const r = document.body.requestPointerLock && document.body.requestPointerLock();
    if (r && r.catch) r.catch(() => $('lock-hint').classList.remove('hidden'));
  } catch (e) { $('lock-hint').classList.remove('hidden'); }
}
function setRoof(v) { roofVisible = v; if (v) camera.layers.enable(ROOF); else camera.layers.disable(ROOF); $('btn-roof').classList.toggle('on', v); }

function setMode(m) {
  if (!world) return;
  const prev = mode; mode = m;
  document.querySelectorAll('.mode').forEach(b => b.classList.toggle('active', b.dataset.mode === m));
  $('crosshair').classList.toggle('hidden', m !== 'fps');
  $('tour').classList.toggle('hidden', m !== 'tour');
  document.body.classList.toggle('tour-on', m === 'tour');
  $('joystick').classList.toggle('hidden', !(m === 'fps' && isTouch));
  if (m === 'fps' && isTouch) showLookHint();
  $('lock-hint').classList.add('hidden');
  $('aim-label').classList.add('hidden');
  $('tooltip').classList.add('hidden');
  orbit.enabled = m === 'orbit';
  // la fiche ouverte se rapporte à l'ancien mode (étape de visite, objet visé) : on la ferme en changeant de mode
  if (prev !== m && isInfoOpen()) hideInfo();
  if (prev === 'fps' && fps.isLocked) fps.unlock();
  if (m === 'fps') {
    setRoof(true);
    camera.position.copy(player.pos);
    camera.rotation.set(player.pitch, player.yaw, 0, 'YXZ');
    camera.fov = 68; camera.updateProjectionMatrix();
    if (!isTouch) tryLock();
  } else if (m === 'orbit') {
    setRoof(false);
    camera.fov = 45; camera.updateProjectionMatrix();
    if (prev !== 'intro') flyTo(new THREE.Vector3(62, 46, 28), new THREE.Vector3(25, 0, -15), 1.6);
  } else if (m === 'tour') {
    camera.fov = 60; camera.updateProjectionMatrix();
    tour.index = -1; tour.playing = true; $('tour-play').textContent = 'Pause';
    goStep(0);
  }
}

// Transition de caméra générique.
// La caméra ne traverse ni les murs ni la toiture : entre l'intérieur et l'extérieur du hall, elle passe par
// une grande porte (porte 1 à l'ouest, y 9 à 21 ; porte 2 à l'est, y 8 à 20 ; 6,5 m de haut) ; depuis le ciel,
// elle descend à l'extérieur avant d'entrer. Les points de passage sont reliés par une courbe lisse.
const fly = { active: false };
const inHall = (v) => v.x > 0.2 && v.x < 49.8 && -v.z > 0.2 && -v.z < 29.8 && v.y < 9.4;
const DOOR = { west: { out: P(-6, 15, 3.4), in: P(3, 15, 3.3) }, east: { out: P(56, 14, 3.4), in: P(47, 14, 3.3) } };
function crossesHall(a, b) {
  for (let i = 1; i < 24; i++) { const k = i / 24; if (inHall(new THREE.Vector3().lerpVectors(a, b, k))) return true; }
  return false;
}
function routeVia(a, b) {
  const aIn = inHall(a), bIn = inHall(b);
  if (aIn && bIn) return [];
  const door = (v) => (v.x < 25 ? DOOR.west : DOOR.east);
  // depuis le ciel : descente à l'extérieur, du côté de la destination, avant d'approcher le sol
  const descend = (v) => { const o = new THREE.Vector3(v.x - 25, 0, v.z + 15); o.y = 0; o.setLength(10); return v.clone().add(o).setY(12); };
  if (!aIn && bIn) { const d = door(a); return a.y > 9.4 ? [descend(d.out), d.out, d.in] : [d.out, d.in]; }
  if (aIn && !bIn) { if (b.y > 9.4) return []; const d = door(b); return [d.in, d.out]; }
  if (!crossesHall(a, b)) return [];
  if (a.y > 9.4) return [descend(b)];
  // deux points bas de part et d'autre du hall : traversée de toute la ligne, d'une grande porte à l'autre
  const w = DOOR.west, e = DOOR.east;
  return a.x < b.x ? [w.out, w.in, e.in, e.out] : [e.out, e.in, w.in, w.out];
}
function flyTo(pos, target, dur = 3, { route = false } = {}) {
  const from = camera.position.clone();
  const dir = new THREE.Vector3(); camera.getWorldDirection(dir);
  const fromT = camera.position.clone().addScaledVector(dir, Math.max(4, from.distanceTo(target)));
  const via = route ? routeVia(from, pos) : [];
  let curve = null;
  if (via.length) {
    curve = new THREE.CatmullRomCurve3([from, ...via, pos.clone()], false, 'centripetal');
    dur = Math.min(7, Math.max(dur, curve.getLength() / 11));
  }
  // arc de transition : léger, et toujours sous la charpente (8 m) quand la caméra est dans le hall
  let lift = Math.min(6, from.distanceTo(pos) * 0.15);
  if (inHall(from) || inHall(pos)) lift = Math.min(lift, Math.max(0, 6.6 - Math.max(from.y, pos.y)));
  Object.assign(fly, { active: true, t: 0, dur, from, to: pos.clone(), fromT, toT: target.clone(), curve, lift });
}
const _fp = new THREE.Vector3(), _ft = new THREE.Vector3(), _fa = new THREE.Vector3();
function updateFly(dt) {
  if (!fly.active) return;
  fly.t += dt / fly.dur; const k = Math.min(1, fly.t); const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
  const t = _ft.lerpVectors(fly.fromT, fly.toT, e);
  if (fly.curve) {
    fly.curve.getPointAt(e, _fp);
    // au milieu du trajet, la caméra regarde devant elle ; au départ et à l'arrivée, vers les cibles
    fly.curve.getTangentAt(Math.min(0.999, e), _fa).setY(0);
    if (_fa.lengthSq() > 1e-6) {
      _fa.normalize().multiplyScalar(10).add(_fp); _fa.y = Math.max(0.8, _fp.y - 1.2);
      const ws = 1 - THREE.MathUtils.smoothstep(e, 0, 0.3), we = THREE.MathUtils.smoothstep(e, 0.55, 1);
      const wa = Math.max(0, 1 - ws - we);
      t.copy(fly.fromT).multiplyScalar(ws).addScaledVector(fly.toT, we).addScaledVector(_fa, wa).divideScalar(ws + we + wa);
    }
  } else {
    _fp.lerpVectors(fly.from, fly.to, e); _fp.y += Math.sin(Math.PI * e) * fly.lift;
  }
  camera.position.copy(_fp); camera.lookAt(t);
  if (mode === 'orbit') orbit.target.copy(t);
  if (k >= 1) fly.active = false;
}

// ---------------------------------------------------------------- Visite guidée
const tour = { index: 0, playing: true, timer: 0, dwell: AUTO ? 5.5 : 13 };
function goStep(i) {
  tour.index = (i + steps.length) % steps.length; tour.timer = 0;
  const s = steps[tour.index];
  // temps de lecture : environ 3,5 mots par seconde, 13 s au minimum (visite automatique : rythme fixe de la vidéo)
  tour.dwell = AUTO ? 5.5 : Math.max(13, s.text.split(/\s+/).length / 3.5);
  $('tour-index').textContent = tour.index + 1;
  $('tour-title').textContent = s.title; $('tour-desc').textContent = s.text;
  markTourDots();
  setRoof(tour.index !== steps.length - 1);
  // visite automatique : transition 2,5 s + commentaire 5,5 s = 8 s par étape
  flyTo(P(...s.pos), P(...s.target), AUTO ? 2.5 : (tour.index === 0 ? 3.0 : 4.0), { route: !AUTO });
  // sur écran étroit, la fiche ne s'ouvre pas d'elle-même : le bouton « Fiche » de la carte la propose
  if (!AUTO) { if (narrow.matches) hideInfo(); else showInfo(zoneInfo(s.zone)); }
}
const narrow = matchMedia('(max-width: 900px)');
$('tour-info').addEventListener('click', () => showInfo(zoneInfo(steps[tour.index].zone)));
$('tour-prev').addEventListener('click', () => goStep(tour.index - 1));
$('tour-next').addEventListener('click', () => goStep(tour.index + 1));
function togglePlay() { tour.playing = !tour.playing; $('tour-play').textContent = tour.playing ? 'Pause' : 'Lecture'; $('tour-play').setAttribute('aria-pressed', String(!tour.playing)); }
$('tour-play').addEventListener('click', togglePlay);
// visite guidée au doigt : glisser vers la gauche (étape suivante) ou vers la droite (étape précédente), sur la carte ou sur la vue
{
  let sw = null;
  const start = (e) => { if (mode === 'tour' && e.pointerType !== 'mouse' && e.isPrimary) sw = { x: e.clientX, y: e.clientY, t: performance.now() }; };
  const end = (e) => {
    if (!sw || mode !== 'tour') { sw = null; return; }
    const dx = e.clientX - sw.x, dy = e.clientY - sw.y, dt = performance.now() - sw.t; sw = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > 1.5 * Math.abs(dy) && dt < 700) goStep(tour.index + (dx < 0 ? 1 : -1));
  };
  for (const el of [$('tour'), canvas]) { el.addEventListener('pointerdown', start); el.addEventListener('pointerup', end); el.addEventListener('pointercancel', () => { sw = null; }); }
}
// pastilles des étapes : le flux de matière en un coup d'œil, et accès direct à chaque étape
function buildTourDots() {
  const box = $('tour-dots'); box.innerHTML = '';
  steps.forEach((s, i) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'tour__dot';
    b.setAttribute('aria-label', `Étape ${i + 1} : ${s.title}`); b.title = `${i + 1}. ${s.title}`;
    b.addEventListener('click', () => goStep(i));
    box.appendChild(b);
  });
}
function markTourDots() {
  $('tour-dots').querySelectorAll('.tour__dot').forEach((b, i) => { b.classList.toggle('done', i < tour.index); b.classList.toggle('on', i === tour.index); if (i === tour.index) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); });
}
function updateTour(dt) {
  if (fly.active) return;
  const s = steps[tour.index];
  // léger mouvement de caméra pendant le commentaire
  const t = tour.timer; const base = P(...s.pos), tg = P(...s.target);
  // nul à l'arrivée (aucun saut en fin de transition), puis installé progressivement
  const ramp = THREE.MathUtils.smoothstep(t, 0, 3);
  const off = new THREE.Vector3(Math.sin(t * 0.25) * 0.5, Math.sin(t * 0.18) * 0.15, Math.sin(t * 0.21) * 0.3).multiplyScalar(ramp);
  camera.position.copy(base).add(off); camera.lookAt(tg);
  if (tour.playing) {
    tour.timer += dt;
    $('tour-bar').style.width = Math.min(100, tour.timer / tour.dwell * 100) + '%';
    if (tour.timer > tour.dwell) goStep(tour.index + 1);
  }
}

// ---------------------------------------------------------------- Visite libre : déplacements et collisions
const keys = {};
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  keys[e.code] = true;
  if (e.code === 'Escape') {
    if (!$('help').classList.contains('hidden')) toggleHelp(); else if (isInfoOpen()) hideInfo();
    return;
  }
  if (mode === 'intro') return;
  if (e.code === 'Digit1') setMode('fps');
  if (e.code === 'Digit2') setMode('orbit');
  if (e.code === 'Digit3') setMode('tour');
  if (e.code === 'KeyT') setRoof(!roofVisible);
  if (e.code === 'KeyE' && mode === 'fps') pickCenter(true);
  if (e.code === 'KeyH') toggleHelp();
  // visite guidée au clavier : flèches gauche et droite, barre d'espace pour la pause
  if (mode === 'tour' && $('help').classList.contains('hidden')) {
    const onBtn = e.target && e.target.closest && e.target.closest('button');
    if (e.code === 'ArrowRight') goStep(tour.index + 1);
    else if (e.code === 'ArrowLeft') goStep(tour.index - 1);
    else if (e.code === 'Space' && !onBtn) { e.preventDefault(); togglePlay(); }
  }
});
addEventListener('keyup', (e) => { keys[e.code] = false; });
fps.addEventListener('unlock', () => { if (mode === 'fps' && !isTouch && $('help').classList.contains('hidden')) $('lock-hint').classList.remove('hidden'); });
fps.addEventListener('lock', () => { $('lock-hint').classList.add('hidden'); });

const joy = { x: 0, y: 0, id: null };
const look = { id: null, x: 0, y: 0 };
function collide(x, y, r = 0.3) {
  for (const c of colliders) {
    const cx = Math.max(c.x0, Math.min(x, c.x1)), cy = Math.max(c.y0, Math.min(y, c.y1));
    const dx = x - cx, dy = y - cy; const d2 = dx * dx + dy * dy;
    if (d2 < r * r) {
      if (d2 > 1e-8) { const d = Math.sqrt(d2); x = cx + dx / d * r; y = cy + dy / d * r; }
      else { // à l'intérieur : sortie par le côté le plus proche
        const opts = [[c.x0 - r, y, x - c.x0], [c.x1 + r, y, c.x1 - x], [x, c.y0 - r, y - c.y0], [x, c.y1 + r, c.y1 - y]].sort((a, b) => a[2] - b[2]);
        x = opts[0][0]; y = opts[0][1];
      }
    }
  }
  return [Math.max(-38, Math.min(93, x)), Math.max(-26, Math.min(50, y))];
}
function updateFPS(dt) {
  const fwd = (keys.KeyW || keys.KeyZ || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) + (-joy.y);
  const strafe = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.KeyQ || keys.ArrowLeft ? 1 : 0) + joy.x;
  const speed = (keys.ShiftLeft || keys.ShiftRight ? 3.6 : 1.7);
  const e = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ');
  const yaw = e.y;
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);       // avant dans le plan horizontal
  const rx = Math.cos(yaw), rz = -Math.sin(yaw);
  let mx = (fx * fwd + rx * strafe), mz = (fz * fwd + rz * strafe);
  const len = Math.hypot(mx, mz); if (len > 1) { mx /= len; mz /= len; }
  let px = camera.position.x + mx * speed * dt, py = -(camera.position.z + mz * speed * dt);
  [px, py] = collide(px, py);
  camera.position.x = px; camera.position.z = -py;
  // hauteur des yeux 1,7 m + léger balancement de marche
  const moving = len > 0.05; player.bob = (player.bob || 0) + (moving ? dt * speed * 4.2 : 0);
  camera.position.y = 1.7 + (moving ? Math.sin(player.bob) * 0.025 : 0);
  player.pos.copy(camera.position); player.yaw = e.y; player.pitch = e.x;
}

// Joystick + regard tactiles
let lookHinted = false;
function showLookHint() {
  if (lookHinted) return; lookHinted = true;
  const h = document.createElement('div'); h.className = 'look-hint'; h.textContent = 'Glissez le doigt sur la vue pour regarder';
  document.body.appendChild(h);
  setTimeout(() => h.classList.add('fade'), 4500); setTimeout(() => h.remove(), 5200);
}
const joyEl = $('joystick'), knob = joyEl.querySelector('.joystick__knob');
joyEl.addEventListener('pointerdown', (e) => { joy.id = e.pointerId; joyEl.setPointerCapture(e.pointerId); moveJoy(e); });
joyEl.addEventListener('pointermove', (e) => { if (e.pointerId === joy.id) moveJoy(e); });
const endJoy = (e) => { if (e.pointerId === joy.id) { joy.id = null; joy.x = joy.y = 0; knob.style.transform = ''; } };
joyEl.addEventListener('pointerup', endJoy); joyEl.addEventListener('pointercancel', endJoy);
function moveJoy(e) {
  const r = joyEl.getBoundingClientRect(); let dx = (e.clientX - r.left - r.width / 2) / (r.width / 2), dy = (e.clientY - r.top - r.height / 2) / (r.height / 2);
  const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; }
  joy.x = dx; joy.y = dy; knob.style.transform = `translate(${dx * 36}px, ${dy * 36}px)`;
}
canvas.addEventListener('pointerdown', (e) => {
  if (mode === 'fps' && e.pointerType === 'touch') { look.id = e.pointerId; look.x = e.clientX; look.y = e.clientY; look.moved = 0; }
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerId === look.id) {
    const dx = e.clientX - look.x, dy = e.clientY - look.y; look.x = e.clientX; look.y = e.clientY; look.moved += Math.abs(dx) + Math.abs(dy);
    const eul = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ');
    eul.y -= dx * 0.005; eul.x = Math.max(-1.45, Math.min(1.45, eul.x - dy * 0.005));
    camera.quaternion.setFromEuler(eul);
  } else if (mode === 'orbit' && e.pointerType === 'mouse') {
    // après un clic qui ouvre une fiche, l'infobulle reste masquée tant que la souris n'a pas vraiment bougé
    if (hover.block && Math.hypot(e.clientX - hover.block[0], e.clientY - hover.block[1]) < 12) return;
    hover.block = null; hover.x = e.clientX; hover.y = e.clientY; hover.dirty = true;
  }
});
canvas.addEventListener('pointerup', (e) => {
  if (e.pointerId === look.id) { if (look.moved < 8) pickAt(e.clientX, e.clientY); look.id = null; }
});

// ---------------------------------------------------------------- Sélection d'objets
const ray = new THREE.Raycaster(); ray.far = 60;
let pickList = [], pickProxies = [];
function buildPickList() {
  pickList = [];
  // maillages fusionnés : remplacés pour la sélection par les petites pièces d'origine (pickProxies)
  scene.traverse(o => { if ((o.isMesh || o.isInstancedMesh) && o.name !== 'fusion' && o.layers.test(ray.layers) && o !== sky && o.visible && o.raycast !== noRay) pickList.push(o); });
  for (const o of pickProxies) if (o.layers.test(ray.layers)) pickList.push(o);
}
function noRay() {}
function hitAt(ndcX, ndcY) {
  ray.setFromCamera(new THREE.Vector2(ndcX, ndcY), camera);
  const hits = ray.intersectObjects(pickList, false);
  for (const h of hits) {
    const m = h.object;
    const pr = m.userData.pickRanges ? pickRootAt(m, h.faceIndex) : m.userData.pickRoot;
    if (m.material && m.material.transparent && m.material.opacity < 0.5 && !pr) continue; // vitrages
    let root = pr;
    if (!root) { let o = m; while (o && !o.userData.info) o = o.parent; root = o; }
    if (root && root.userData.info) return { info: root.userData.info, point: h.point };
    // sinon : zone au sol du plan
    const px = h.point.x, py = -h.point.z;
    if (px >= 0 && px <= 50 && py >= 0 && py <= 30) { const z = zoneAt(px, py); if (z) return { info: zoneInfo(z.code), point: h.point }; }
    return null;
  }
  return null;
}
function pickAt(cx, cy) {
  const r = hitAt(cx / innerWidth * 2 - 1, -(cy / innerHeight) * 2 + 1);
  if (r) { $('tooltip').classList.add('hidden'); hover.dirty = false; hover.block = [cx, cy]; showInfo(r.info); }
}
function pickCenter(open) {
  const r = hitAt(0, 0);
  if (open) { if (r) { $('tooltip').classList.add('hidden'); showInfo(r.info); } return; }
  const el = $('aim-label');
  if (r && r.point.distanceTo(camera.position) < 14) { el.innerHTML = `<kbd>E</kbd>${r.info.title}`; el.classList.remove('hidden'); }
  else el.classList.add('hidden');
}
const hover = { x: 0, y: 0, dirty: false, t: 0, block: null };
let downAt = null;
canvas.addEventListener('mousedown', (e) => { downAt = [e.clientX, e.clientY]; });
canvas.addEventListener('click', (e) => {
  if (mode === 'fps' && !isTouch) {
    if (!fps.isLocked) { tryLock(); return; }
    pickCenter(true); return;
  }
  if (mode === 'orbit' && downAt && Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) < 5) pickAt(e.clientX, e.clientY);
});
canvas.addEventListener('mouseleave', () => $('tooltip').classList.add('hidden'));
function updateHover(dt) {
  hover.t += dt; if (!hover.dirty || hover.t < 0.1) return; hover.t = 0; hover.dirty = false;
  const r = hitAt(hover.x / innerWidth * 2 - 1, -(hover.y / innerHeight) * 2 + 1);
  const el = $('tooltip');
  if (r) { el.innerHTML = `<b>${r.info.title}</b><span class="muted">${r.info.subtitle || ''}</span>`; el.style.left = (hover.x + 16) + 'px'; el.style.top = (hover.y + 16) + 'px'; el.classList.remove('hidden'); canvas.style.cursor = 'pointer'; }
  else { el.classList.add('hidden'); canvas.style.cursor = ''; }
}

function onMiniMapClick(px, py) {
  if (mode === 'fps') {
    const [x, y] = collide(px, py);
    camera.position.set(x, 1.7, -y); player.pos.copy(camera.position);
  } else if (mode === 'orbit') {
    const t = P(px, py, 0); const off = camera.position.clone().sub(orbit.target);
    flyTo(t.clone().add(off.setLength(Math.min(off.length(), 30))), t, 1.2);
  }
}

// ---------------------------------------------------------------- Interface
// hauteurs de la barre du haut et de la carte de visite, pour que la fiche ne les recouvre jamais
if (window.ResizeObserver) {
  const track = (id, v) => { const el = $(id); new ResizeObserver(() => document.documentElement.style.setProperty(v, el.offsetHeight + 'px')).observe(el); };
  track('hud', '--hud-h'); track('tour', '--tour-h');
}
document.querySelectorAll('.mode').forEach(b => b.addEventListener('click', () => setMode(b.dataset.mode)));
$('info-close').addEventListener('click', hideInfo);
$('btn-roof').addEventListener('click', () => setRoof(!roofVisible));
// écran étroit : Toiture et Qualité sont regroupées sous « Options »
function setMore(open) { $('tools-more').classList.toggle('open', open); $('btn-more').setAttribute('aria-expanded', String(open)); }
$('btn-more').addEventListener('click', (e) => { e.stopPropagation(); setMore(!$('tools-more').classList.contains('open')); });
addEventListener('pointerdown', (e) => { if (!e.target.closest || !e.target.closest('.tools')) setMore(false); });
$('btn-quality').addEventListener('click', () => { quality = quality === 'haute' ? 'basse' : 'haute'; renderScale = 1; hiTier = 0; gov.done = true; gov2.done = true; try { localStorage.setItem('falzesid-q', quality); } catch (e) {} setQualityChips(); applyQuality(); });
$('btn-fs').addEventListener('click', () => { if (!document.fullscreenElement) document.documentElement.requestFullscreen?.(); else document.exitFullscreen?.(); });
renderGlossary($('glossary'));
$('btn-gloss').addEventListener('click', () => { const g = $('glossary-box'); g.classList.toggle('hidden'); $('btn-gloss').textContent = g.classList.contains('hidden') ? 'Afficher les sigles' : 'Masquer les sigles'; });
let helpReturn = null;
function toggleHelp() {
  const h = $('help'); h.classList.toggle('hidden');
  if (!h.classList.contains('hidden')) { if (fps.isLocked) fps.unlock(); helpReturn = document.activeElement; $('help-close').focus({ preventScroll: true }); }
  else if (helpReturn && helpReturn.focus) helpReturn.focus({ preventScroll: true });
}
$('btn-help').addEventListener('click', toggleHelp);
$('help-close').addEventListener('click', () => { toggleHelp(); if (mode === 'fps' && !isTouch) tryLock(); });
$('help').addEventListener('click', (e) => { if (e.target === $('help')) toggleHelp(); });
function enter(m) {
  $('welcome').classList.add('fade'); setTimeout(() => $('welcome').classList.add('hidden'), 650);
  $('hud').classList.remove('hidden'); $('minimap').classList.remove('hidden'); document.body.classList.add('entered');
  if (m === 'fps') { camera.position.copy(player.pos); }
  setMode(m);
}
$('btn-enter').addEventListener('click', () => enter('fps'));
$('btn-enter-orbit').addEventListener('click', () => enter('orbit'));
$('btn-enter-tour').addEventListener('click', () => enter('tour'));

addEventListener('resize', () => {
  if (!innerWidth || !innerHeight) return;
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  if (composer) composer.setSize(innerWidth, innerHeight);
  else if (quality === 'haute') applyQuality();
});

// ---------------------------------------------------------------- Animation (pas fixe, déterministe)
const STEP = 1 / 60;
let simT = 0, simAcc = 0;
function simStep(dt) {
  for (const w of people.workers) w.update(dt);
  people.forklift.update(dt);
  for (const h of animated.hoists) { h.t += dt; const k = 0.5 + 0.5 * Math.sin(h.t * 0.35); h.chain.scale.y = 0.6 + 0.4 * k; h.chain.position.y = -0.25 - 1.15 * (0.6 + 0.4 * k) / 2; h.hook.position.y = -0.25 - 1.15 * (0.6 + 0.4 * k) - 0.08; }
  simT += dt;
  if (effects) effects.update(simT, renderer);
  if (animated.cabinLight) animated.cabinLight.intensity = 18 + Math.sin(simT * 40) * 0.3;
}
function simReset() {
  for (const w of people.workers) w.reset();
  people.forklift.reset();
  for (const h of animated.hoists) h.t = h.t0;
  simT = 0; simAcc = 0;
}
// avance la simulation jusqu'au temps absolu t (multiple de 1/60 s)
function simulateTo(t) {
  const target = Math.floor(t / STEP + 1e-6);
  let cur = Math.round(simT / STEP);
  if (target < cur) { simReset(); cur = 0; }
  for (; cur < target; cur++) simStep(STEP);
}

// ---------------------------------------------------------------- Visite automatique (?tour=auto)
let timeline = null, autoT = 0, lastSub = null;
function startAuto() {
  timeline = buildTimeline();
  $('welcome').classList.add('hidden');
  $('tour').classList.remove('hidden');
  setRoof(true);
  camera.fov = 58; camera.updateProjectionMatrix();
  mode = 'auto'; autoT = 0;
  simReset();
}
function applyTimeline(t) {
  const focus = timeline.cameraAt(t, camera);
  if (bokeh && focus) { bokeh.uniforms.focus.value = focus; bokeh.uniforms.aperture.value = focus > 15 ? 0.00015 : 0.0016; }
  // toiture masquée uniquement pour la vue aérienne finale
  const aerial = camera.position.y > 20;
  if (aerial === roofVisible) setRoof(!aerial);
  const sub = timeline.subtitleAt(t);
  if (sub !== lastSub) {
    lastSub = sub;
    const card = $('title-card'), tourEl = $('tour');
    if (!sub) { card.classList.add('hidden'); tourEl.classList.add('hidden'); }
    else if (sub.kind === 'card') {
      $('card-title').textContent = sub.title; $('card-text').textContent = sub.text;
      card.classList.remove('hidden'); tourEl.classList.add('hidden');
    } else {
      $('tour-index').textContent = sub.index; $('tour-count').textContent = timeline.count;
      $('tour-title').textContent = sub.title; $('tour-desc').textContent = sub.text;
      card.classList.add('hidden'); tourEl.classList.remove('hidden');
    }
  }
}
function renderFrame(dt) {
  if (!innerWidth || !innerHeight) return;
  // cartes d'ombre : recalculées seulement quand elles ont changé (chargement, qualité)
  renderer.shadowMap.needsUpdate = shadowDirty > 0;
  if (shadowDirty > 0) shadowDirty--;
  if (quality === 'haute' && !composer && PP) applyQuality();
  updateFx(dt);
  if (composer && quality === 'haute') composer.render(dt); else renderer.render(scene, camera);
}

// API de capture vidéo (?tour=auto&capture=1)
if (CAPTURE) {
  window.captureInfo = () => ({ duree_totale_s: timeline ? +timeline.total.toFixed(2) : null, fps_conseille: 30, largeur: innerWidth, hauteur: innerHeight, pret: !!timeline });
  window.renderAt = async (t) => {
    while (!timeline || (composer && !fxReady)) await new Promise(r => setTimeout(r, 100));
    if (innerWidth && innerHeight && (camera.aspect !== innerWidth / innerHeight)) {
      camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
      renderer.setSize(innerWidth, innerHeight); if (composer) composer.setSize(innerWidth, innerHeight);
    }
    simulateTo(t);
    applyTimeline(t);
    renderFrame(STEP);
    renderer.getContext().finish();
    await Promise.race([new Promise(r => requestAnimationFrame(() => r())), new Promise(r => setTimeout(r, 50))]);
    return t;
  };
}

// ---------------------------------------------------------------- Boucle
const clock = new THREE.Clock();
let zoneT = 0, aimT = 0, introA = 0, mapT = 0, capAcc = 0;
const aimLast = new THREE.Matrix4();
// Économie d'énergie : 30 images par seconde quand la vue est calme (vue d'accueil ; sur écran tactile, dès que le doigt
// ne touche pas l'écran et que la caméra ne vole pas), sans limite pendant les déplacements. Onglet caché : aucun rendu.
const NOCAP = PARAMS.has('nocap');
let touching = 0;
addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') touching++; }, true);
const untouch = (e) => { if (e.pointerType !== 'mouse') touching = Math.max(0, touching - 1); };
addEventListener('pointerup', untouch, true); addEventListener('pointercancel', untouch, true);
function frameCap() {
  if (NOCAP || mode === 'auto') return 0;
  if (mode === 'intro') return 30;
  if (isTouch && !touching && joy.id === null && !fly.active) return 30;
  return 0;
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) { clock.getDelta(); gov.n = 0; gov2.n = 0; } });
function loop() {
  requestAnimationFrame(loop);
  if (document.hidden) return;   // onglet caché : ni simulation ni rendu
  let dt = clock.getDelta();
  if (CAPTURE) return; // rendu piloté par window.renderAt(t)
  // pendant le chargement, la scène en construction n'est pas dessinée : chaque image coûterait du temps de calcul
  // (et des compilations de shaders) au fil principal ; la vue d'introduction apparaît une fois la visite prête
  if (!loaded) return;
  const cap = frameCap();
  if (cap) {
    capAcc += dt;
    if (capAcc < 1 / cap - 0.004) return;   // image sautée : l'écran garde la précédente
    dt = capAcc; capAcc = 0;
  } else capAcc = 0;
  govern(cap); governLow(cap);
  dt = Math.min(0.05, dt);
  if (world && people) {   // les ouvriers sont créés après le hall : attendre les deux
    cullPeople();
    simAcc += dt;
    while (simAcc >= STEP) { simStep(STEP); simAcc -= STEP; }
    if (blobs) blobs.update();
  }
  if (mode === 'auto') {
    autoT = (autoT + dt) % timeline.total;
    applyTimeline(autoT);
  } else if (mode === 'intro') {
    introA += dt * 0.04;
    camera.position.set(25 + Math.cos(introA + 0.6) * 62, 30, -15 + Math.sin(introA + 0.6) * 46);
    camera.lookAt(27, 0, -15);
    if (roofVisible && world) setRoof(false);
  } else if (mode === 'orbit') {
    if (fly.active) updateFly(dt); else orbit.update();
    updateHover(dt);
  } else if (mode === 'fps') {
    if (fps.isLocked || isTouch) updateFPS(dt);
    // objet visé : recherché toutes les 0,2 s, et seulement si la caméra a bougé
    aimT += dt;
    if (aimT > 0.2) { aimT = 0; if ((fps.isLocked || isTouch) && !aimLast.equals(camera.matrixWorld)) { camera.updateMatrixWorld(); aimLast.copy(camera.matrixWorld); pickCenter(false); } }
  } else if (mode === 'tour') {
    if (fly.active) updateFly(dt); else updateTour(dt);
  }
  if (world && mode !== 'intro' && mode !== 'auto') {
    zoneT += dt;
    // en visite guidée, le bandeau donne le sujet de l'étape, et non la zone où se trouve la caméra
    // en vue d'ensemble, la zone est celle du point visé (la caméra, elle, est au-dessus de l'aire extérieure)
    if (zoneT > 0.3) {
      zoneT = 0;
      const lbl = mode === 'tour' && steps[tour.index] ? steps[tour.index].title
        : mode === 'orbit' ? zoneLabel(orbit.target.x, -orbit.target.z) : zoneLabel(camera.position.x, -camera.position.z);
      if ($('zone-label').textContent !== lbl) $('zone-label').textContent = lbl;
    }
    // plan masse : redessiné 20 fois par seconde
    mapT += dt;
    if (mapT >= 0.05) {
      mapT = 0;
      const d = new THREE.Vector3(); camera.getWorldDirection(d);
      minimap.draw({ x: camera.position.x, y: -camera.position.z, heading: Math.atan2(d.x, -d.z) }, people.workers, people.forklift);
    }
  }
  renderFrame(dt);
}
// Personnages et chariot hors du champ de vue : ni dessinés ni animés ; petits accessoires masqués au-delà de quelques mètres
const _fr = new THREE.Frustum(), _pm = new THREE.Matrix4(), _sph = new THREE.Sphere();
const ACC_DIST = isTouch ? 9 : 16;
function cullPeople() {
  camera.updateMatrixWorld();
  _fr.setFromProjectionMatrix(_pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  for (const w of people.workers) {
    _sph.center.set(w.root.position.x, w.root.position.y + 0.9, w.root.position.z); _sph.radius = 1.4;
    const vis = _fr.intersectsSphere(_sph);
    w.root.visible = vis; w.culled = !vis;
    if (vis && w.smallAcc) {
      const show = camera.position.distanceTo(_sph.center) < ACC_DIST;
      if (w.accShown !== show) { w.accShown = show; for (const a of w.smallAcc) a.visible = show; }
    }
  }
  const f = people.forklift;
  _sph.center.set(f.root.position.x, f.root.position.y + 1.2, f.root.position.z); _sph.radius = 2.8;
  f.root.visible = _fr.intersectsSphere(_sph);
}

// Régulation de la qualité haute : mesurée sur des fenêtres de 2 s (temps réel, images non limitées). Sous 40 images par
// seconde, le coût de la qualité haute baisse d'un palier (résolution, anticrénelage, échantillons d'occlusion) ; la qualité
// basse n'est choisie que si le dernier palier reste sous 25 images par seconde. Le choix n'est pas mémorisé.
const gov = { n: 0, t0: 0, warm: false, good: 0, raised: false, done: PARAMS.has('nogov') };
function govern(cap) {
  const now = performance.now();
  if (gov.done || cap || mode === 'intro' || mode === 'auto' || CAPTURE || quality !== 'haute') { gov.n = 0; gov.t0 = now; return; }
  if (!gov.n++) { gov.t0 = now; return; }
  const t = (now - gov.t0) / 1000;
  if (t < 2) return;
  const f = (gov.n - 1) / t; gov.n = 0;
  if (!gov.warm) { gov.warm = true; return; }   // la première fenêtre (compilation, transitions) est ignorée
  // très fluide (57 i/s et plus, trois fenêtres de suite) : un palier de mieux, une seule fois
  if (f >= 57) { if (++gov.good >= 3 && hiTier > 0 && hiTier === hiTierStart && !gov.raised) { gov.raised = true; gov.good = 0; gov.warm = false; hiTier--; applyQuality(); console.info('Qualité haute, palier ' + hiTier + ' (' + f.toFixed(0) + ' i/s)'); } return; }
  gov.good = 0;
  if (gov.prev) { const p = gov.prev; gov.prev = null; if (f < p.f * 1.08 && f >= 25) { hiTier = p.tier; applyQuality(); gov.done = true; console.info('Qualité haute, palier ' + hiTier + ' rétabli (le palier suivant ne gagnait rien)'); return; } }
  if (f >= 40) return;
  gov.warm = false;
  if (hiTier < HI_TIERS.length - 1) { gov.prev = { f, tier: hiTier }; hiTier++; applyQuality(); console.info('Qualité haute, palier ' + hiTier + ' (' + f.toFixed(0) + ' i/s)'); }
  else if (f < 25) { quality = 'basse'; setQualityChips(); applyQuality(); console.info('Qualité abaissée automatiquement (' + f.toFixed(0) + ' i/s)'); }
}
// En qualité basse, si l'image reste saccadée (moins de 40 images par seconde, 28 sur écran tactile), la résolution de rendu
// baisse par paliers (jusqu'à 70 %) : l'image est un peu moins nette, mais les déplacements restent fluides.
const gov2 = { n: 0, t0: 0, warm: false, done: PARAMS.has('nogov') };
function governLow(cap) {
  const now = performance.now();
  if (gov2.done || cap || quality !== 'basse' || mode === 'intro' || mode === 'auto' || CAPTURE || fly.active) { gov2.n = 0; gov2.t0 = now; return; }
  if (!gov2.n++) { gov2.t0 = now; return; }
  const t = (now - gov2.t0) / 1000;
  if (t < 2) return;
  const f = (gov2.n - 1) / t; gov2.n = 0;
  if (!gov2.warm) { gov2.warm = true; return; }
  // la baisse précédente n'a presque rien changé (le processeur, et non la carte graphique, limite) : résolution rétablie
  if (gov2.prev) { const p = gov2.prev; gov2.prev = null; if (f < p.f * 1.1) { renderScale = p.scale; applyQuality(); gov2.done = true; console.info('Résolution de rendu rétablie : ' + Math.round(renderScale * 100) + ' %'); return; } }
  if (f < (isTouch ? 28 : 40) && renderScale > 0.71) { gov2.warm = false; gov2.prev = { f, scale: renderScale }; renderScale = Math.max(0.7, renderScale - 0.15); applyQuality(); console.info('Résolution de rendu : ' + Math.round(renderScale * 100) + ' % (' + f.toFixed(0) + ' i/s)'); }
}
loop();
init();

// accès console pour le débogage et les captures : seulement avec ?debug ou ?capture
if (PARAMS.has('debug') || PARAMS.has('capture')) window.__falzesid = { THREE, mergeStatic, scene, camera, renderer, setMode, flyTo, goStep, setRoof, get world() { return world; }, get composer() { return composer; }, get people() { return people; }, P, player };
