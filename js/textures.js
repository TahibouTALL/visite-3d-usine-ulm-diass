// Textures procédurales générées par canvas.
// Les plus coûteuses à générer (sol, tôles, béton, tissus…) sont calculées une seule fois, par l'outil
// tools/bake_textures.py, et livrées en images WebP (assets/tex/, mises en cache par le service worker) : la visite
// les lit au lieu de les recalculer. Si une image manque, la texture est générée comme avant.
// Chaque texture n'est créée qu'une fois par visite : les appels suivants reçoivent une copie qui partage la même image
// (une seule copie en mémoire graphique, et des matériaux identiques qui peuvent être fusionnés).
import * as THREE from 'three';

const PARAMS = new URLSearchParams(location.search);
export const BAKE = { entries: new Map(), record: PARAMS.has('bake') ? new Map() : null };
const memo = new Map();

function hashStr(s) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(16).padStart(8, '0'); }
function argKey(a) { return a === undefined ? '' : (typeof a === 'object' ? hashStr(JSON.stringify(a)) : String(a)); }
function cloneRes(r) { if (r && r.isTexture) return r.clone(); const o = {}; for (const k in r) o[k] = r[k].clone(); return o; }
function texFromBaked(e, bmp) {
  const t = new THREE.Texture(bmp);
  t.flipY = false;   // l'image est retournée au décodage (createImageBitmap)
  t.colorSpace = e.cs; t.wrapS = e.ws; t.wrapT = e.wt; t.repeat.set(e.rx, e.ry); t.anisotropy = e.an;
  t.needsUpdate = true;
  return t;
}
// Enveloppe d'un générateur : image pré-calculée si elle existe, sinon génération ; résultat mémorisé
export function cached(name, fn, bake = false) {
  return (...args) => {
    const key = name + '(' + args.map(argKey).join(',') + ')';
    let r = memo.get(key);
    if (!r) {
      const b = bake && BAKE.entries.get(key);
      if (b) {
        r = b.single ? texFromBaked(b.parts.tex, b.bitmaps.tex) : Object.fromEntries(Object.keys(b.parts).map(k => [k, texFromBaked(b.parts[k], b.bitmaps[k])]));
      } else {
        r = fn(...args);
        if (bake && BAKE.record) BAKE.record.set(key, r);
      }
      memo.set(key, r);
    }
    return cloneRes(r);
  };
}

// Lecture des textures pré-calculées (assets/tex/manifest.json), en parallèle des autres téléchargements ;
// le décodage des images se fait hors du fil principal (createImageBitmap)
export async function preloadBaked(quality) {
  if (BAKE.record || PARAMS.has('nobake') || typeof createImageBitmap === 'undefined') return 0;
  let man;
  try { const r = await fetch('assets/tex/manifest.json'); if (!r.ok) return 0; man = await r.json(); } catch (e) { return 0; }
  const jobs = [];
  for (const [key, e] of Object.entries(man.textures || {})) {
    if (e.q && e.q !== quality) continue;   // variante d'une autre qualité (sol du hall)
    const ent = { parts: e.parts, single: !!e.single, bitmaps: {} };
    for (const [k, p] of Object.entries(e.parts)) {
      jobs.push(fetch('assets/tex/' + p.file).then(r => { if (!r.ok) throw new Error(p.file); return r.blob(); })
        .then(b => createImageBitmap(b, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }))
        .then(bmp => { ent.bitmaps[k] = bmp; }));
    }
    BAKE.entries.set(key, ent);
  }
  await Promise.allSettled(jobs);
  // une image manquante : la texture correspondante sera générée
  for (const [key, ent] of [...BAKE.entries]) if (Object.keys(ent.parts).some(k => !ent.bitmaps[k])) BAKE.entries.delete(key);
  return BAKE.entries.size;
}

// Outil de pré-calcul (?bake) : images WebP de toutes les textures enregistrées
export async function exportBaked(extra) {
  if (!BAKE.record) return null;
  if (extra) extra();
  const out = [];
  const toB64 = (blob) => new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.readAsDataURL(blob); });
  for (const [key, r] of BAKE.record) {
    const single = !!r.isTexture, parts = single ? { tex: r } : r, entry = { single, parts: {} }, files = {};
    const h = hashStr(key);
    for (const [k, t] of Object.entries(parts)) {
      const c = t.image, isColor = t.colorSpace === THREE.SRGBColorSpace;
      const blob = await new Promise(res => c.toBlob(res, 'image/webp', isColor ? (c.width * c.height > 1e6 ? 0.82 : 0.9) : 0.95));
      const file = 't' + h + (single ? '' : '_' + k) + '.webp';
      entry.parts[k] = { file, cs: t.colorSpace, ws: t.wrapS, wt: t.wrapT, rx: t.repeat.x, ry: t.repeat.y, an: t.anisotropy, w: c.width, h: c.height };
      files[file] = await toB64(blob);
    }
    const m = /^floorTexture\(.*,(haute|basse)\)$/.exec(key); if (m) entry.q = m[1];
    out.push({ key, entry, files });
  }
  return out;
}

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d', { willReadFrequently: true })];
}

// Bruit de valeur simple et déterministe
function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

function toTexture(c, { repeat = null, srgb = true, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  t.needsUpdate = true;
  return t;
}

// Carte de normales calculée à partir d'une carte de hauteur (canvas en niveaux de gris)
export function normalFromHeight(srcCanvas, strength = 2) {
  const w = srcCanvas.width, h = srcCanvas.height;
  const src = srcCanvas.getContext('2d').getImageData(0, 0, w, h).data;
  const [c, ctx] = canvas(w, h);
  const out = ctx.createImageData(w, h);
  const H = (x, y) => src[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (H(x + 1, y) - H(x - 1, y)) * strength;
      const dy = (H(x, y + 1) - H(x, y - 1)) * strength;
      const nz = 1 / Math.sqrt(dx * dx + dy * dy + 1);
      const i = (y * w + x) * 4;
      out.data[i] = (-dx * nz * 0.5 + 0.5) * 255;
      out.data[i + 1] = (dy * nz * 0.5 + 0.5) * 255;
      out.data[i + 2] = nz * 255;
      out.data[i + 3] = 255;
    }
  }
  ctx.putImageData(out, 0, 0);
  return c;
}

// Mouchetis de béton : taches douces + grain
function speckle(ctx, w, h, r, n, alphaMax, light = true, seed = 1) {
  const rand = rng(seed);
  for (let i = 0; i < n; i++) {
    const x = rand() * w, y = rand() * h, rr = r * (0.3 + rand());
    const g = ctx.createRadialGradient(x, y, 0, x, y, rr);
    const a = rand() * alphaMax;
    const col = light ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a})`;
    g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(x - rr, y - rr, rr * 2, rr * 2);
  }
}
function grain(ctx, w, h, amount, seed = 7) {
  const img = ctx.getImageData(0, 0, w, h); const d = img.data; const rand = rng(seed);
  for (let i = 0; i < d.length; i += 4) {
    const n = (rand() - 0.5) * amount;
    d[i] += n; d[i + 1] += n; d[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);
}

// Rugosité du sol (tuile répétée)
function concreteRoughness_(size = 512) {
  const [c, ctx] = canvas(size, size);
  ctx.fillStyle = '#9a9a9a'; ctx.fillRect(0, 0, size, size);
  speckle(ctx, size, size, size * 0.12, 60, 0.12, true, 3);
  speckle(ctx, size, size, size * 0.1, 60, 0.12, false, 4);
  grain(ctx, size, size, 40, 5);
  return toTexture(c, { repeat: [25, 15], srgb: false });
}

// ---------------- Sol du hall : béton + marquages au sol, construits depuis zones.json ----------------
function floorTexture_(data, quality) {
  const PX = quality === 'haute' ? 80 : 44; // pixels par mètre
  const L = data.hall.L, Wd = data.hall.l;
  const [c, ctx] = canvas(Math.round(L * PX), Math.round(Wd * PX));
  const w = c.width, h = c.height;
  const X = (x) => x * PX, Y = (y) => (Wd - y) * PX; // y du plan vers le haut

  // béton quartzé gris clair, légère variation
  ctx.fillStyle = '#a7a6a1'; ctx.fillRect(0, 0, w, h);
  speckle(ctx, w, h, 4 * PX, 260, 0.07, true, 11);
  speckle(ctx, w, h, 3 * PX, 260, 0.06, false, 12);
  speckle(ctx, w, h, 0.4 * PX, 1500, 0.05, false, 13);
  // joints de dallage 5 x 5 m (sciés)
  ctx.strokeStyle = 'rgba(60,58,55,0.55)'; ctx.lineWidth = Math.max(1, PX * 0.012);
  for (let x = 5; x < L; x += 5) { ctx.beginPath(); ctx.moveTo(X(x), 0); ctx.lineTo(X(x), h); ctx.stroke(); }
  for (let y = 5; y < Wd; y += 5) { ctx.beginPath(); ctx.moveTo(0, Y(y)); ctx.lineTo(w, Y(y)); ctx.stroke(); }

  // résine époxy légèrement teintée par famille (sobre)
  const tint = {
    logistique: 'rgba(70,110,150,0.10)', assemblage: 'rgba(80,120,80,0.08)', peinture: 'rgba(170,90,40,0.10)',
    qualite: 'rgba(190,160,60,0.10)', technique: 'rgba(60,60,60,0.10)', social: 'rgba(200,200,200,0.10)', circulation: 'rgba(40,40,45,0.12)'
  };
  for (const z of data.zones) {
    ctx.fillStyle = tint[z.famille] || 'rgba(0,0,0,0)';
    ctx.fillRect(X(z.x), Y(z.y + z.l), z.L * PX, z.l * PX);
  }
  // allée principale : béton plus sombre lissé
  const A = data.zones.find(z => z.code === 'A');
  ctx.fillStyle = 'rgba(70,72,75,0.22)';
  ctx.fillRect(X(0), Y(A.y + A.l), X(L), A.l * PX);

  // bordures de zones : lignes jaunes 10 cm
  ctx.strokeStyle = '#d9a417'; ctx.lineWidth = PX * 0.1;
  for (const z of data.zones) {
    if (z.code === 'A') continue;
    ctx.strokeRect(X(z.x) + PX * 0.1, Y(z.y + z.l) + PX * 0.1, z.L * PX - PX * 0.2, z.l * PX - PX * 0.2);
  }
  // allée : lignes jaunes continues 15 cm de part et d'autre + passages piétons verts/blancs 1,2 m
  ctx.fillStyle = '#e0aa16';
  ctx.fillRect(X(0), Y(A.y + A.l) - PX * 0.075, X(L), PX * 0.15);
  ctx.fillRect(X(0), Y(A.y) - PX * 0.075, X(L), PX * 0.15);
  // cheminements piétons (bande verte + bordure blanche) le long de l'allée
  for (const yy of [A.y + 0.25, A.y + A.l - 1.45]) {
    ctx.fillStyle = 'rgba(40,120,70,0.55)';
    ctx.fillRect(X(8), Y(yy + 1.2), X(26), PX * 1.2);
    ctx.fillStyle = '#ecebe6';
    ctx.fillRect(X(8), Y(yy + 1.2), X(26), PX * 0.08);
    ctx.fillRect(X(8), Y(yy) - PX * 0.08, X(26), PX * 0.08);
  }
  // flèches de sens de circulation (horaire) blanches
  ctx.fillStyle = 'rgba(240,240,235,0.9)';
  const arrow = (x, y, dir) => {
    ctx.save(); ctx.translate(X(x), Y(y)); ctx.rotate(dir);
    ctx.beginPath(); const s = PX;
    ctx.moveTo(-1.2 * s, -0.18 * s); ctx.lineTo(0.4 * s, -0.18 * s); ctx.lineTo(0.4 * s, -0.45 * s); ctx.lineTo(1.2 * s, 0);
    ctx.lineTo(0.4 * s, 0.45 * s); ctx.lineTo(0.4 * s, 0.18 * s); ctx.lineTo(-1.2 * s, 0.18 * s); ctx.closePath(); ctx.fill();
    ctx.restore();
  };
  for (const x of [12, 20, 28]) { arrow(x, 17.2, 0); arrow(x + 2, 12.8, Math.PI); }
  // ligne médiane pointillée blanche
  ctx.strokeStyle = 'rgba(240,240,235,0.85)'; ctx.lineWidth = PX * 0.1; ctx.setLineDash([PX * 1.5, PX * 1.0]);
  ctx.beginPath(); ctx.moveTo(X(1), Y(15)); ctx.lineTo(X(49), Y(15)); ctx.stroke(); ctx.setLineDash([]);

  // hachures ATEX autour du bloc peinture : zone 2 orange (bande), zone 1 rouge
  const hatch = (x, y, Lx, Ly, col, bg, step = 0.5) => {
    ctx.save(); ctx.beginPath(); ctx.rect(X(x), Y(y + Ly), Lx * PX, Ly * PX); ctx.clip();
    ctx.fillStyle = bg; ctx.fillRect(X(x), Y(y + Ly), Lx * PX, Ly * PX);
    ctx.strokeStyle = col; ctx.lineWidth = PX * step * 0.45;
    for (let k = -Ly - 2; k < Lx + Ly + 2; k += step * 1.4) {
      ctx.beginPath(); ctx.moveTo(X(x + k), Y(y)); ctx.lineTo(X(x + k + Ly + 1), Y(y + Ly + 1)); ctx.stroke();
    }
    ctx.restore();
  };
  // ATEX zone 2 (orange) : bande de 1 m devant l'ouverture de la cabine et local mélange ; zone 1 (rouge) : poste de mélange
  hatch(29, 23.5, 8, 1, '#e2731c', '#1e1e1e');
  hatch(37, 20, 4, 5, '#e2731c', 'rgba(30,30,30,0.35)', 0.8);
  hatch(37.2, 22.6, 2.2, 2.2, '#c8261c', '#efefea', 0.35);
  // QC points : cercles jaunes peints au sol
  for (const q of data.qc) {
    ctx.strokeStyle = '#e8b80f'; ctx.lineWidth = PX * 0.12;
    ctx.beginPath(); ctx.arc(X(q.x), Y(q.y), PX * 1.1, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = 'rgba(232,184,15,0.9)'; ctx.font = `700 ${PX * 0.55}px "Segoe UI", Arial, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(q.code, X(q.x), Y(q.y));
  }
  // portes : seuils zébrés jaune/noir
  const zebra = (x, y, Lx, Ly) => hatch(x, y, Lx, Ly, '#e9b10f', '#1b1b1b', 0.35);
  zebra(0, 9, 0.6, 12); zebra(49.4, 8, 0.6, 12);
  // baie de jonction : cadre blanc et repères de roues
  const Z6 = data.zones.find(z => z.code === 'Z6');
  ctx.strokeStyle = 'rgba(245,245,240,0.9)'; ctx.lineWidth = PX * 0.12;
  ctx.setLineDash([PX * 0.6, PX * 0.4]);
  ctx.strokeRect(X(Z6.x + 0.5), Y(Z6.y + Z6.l - 0.5), (Z6.L - 1) * PX, (Z6.l - 1) * PX);
  ctx.setLineDash([]);
  // dégagement : bande libre de 12 m², hachures jaunes sur fond sombre, nommée au sol
  { const dg = data.degagement; if (dg) { hatch(dg.x, dg.y, dg.L, dg.l, '#e0aa16', '#3b3b38', 0.9);
    ctx.fillStyle = 'rgba(245,245,240,0.95)'; ctx.font = `700 ${PX * 0.55}px "Segoe UI", Arial, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('DÉGAGEMENT', X(dg.x + dg.L / 2), Y(dg.y + dg.l / 2)); } }
  // marquage des codes de zones peints au sol
  ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  for (const z of data.zones) {
    if (['A', 'Z5b', 'Z5c', 'Z5e', 'Z5t', 'Q', 'B1', 'B2', 'T1', 'T2', 'T3', 'Dég.'].includes(z.code)) continue;
    ctx.fillStyle = 'rgba(235,235,230,0.75)';
    ctx.font = `700 ${PX * 0.7}px "Segoe UI", Arial, sans-serif`;
    ctx.fillText(z.code, X(z.x) + PX * 0.35, Y(z.y + z.l) + PX * 0.35);
  }
  ctx.save(); ctx.translate(X(21), Y(15.0) - PX * 1.0);
  ctx.fillStyle = 'rgba(240,240,235,0.6)'; ctx.font = `600 ${PX * 0.6}px "Segoe UI", Arial, sans-serif`;
  ctx.textAlign = 'center'; ctx.fillText('ALLÉE PRINCIPALE, 5 km/h', 0, 0); ctx.restore();

  // usure des marquages
  {
    const r = rng(91);
    for (let i = 0; i < 9000; i++) {
      const x = r() * w, y = r() * h, s2 = (0.03 + r() * 0.1) * PX;
      ctx.fillStyle = r() < 0.5 ? 'rgba(160,158,152,0.5)' : 'rgba(115,113,108,0.3)';
      ctx.fillRect(x, y, s2, s2 * (0.4 + r()));
    }
  }
  // traces de pneus du chariot élévateur (circuit horaire dans l'allée)
  {
    const r = rng(93); ctx.lineCap = 'round';
    for (const [y0, k] of [[17.4, 1], [12.6, -1], [17.1, 2], [12.9, -2]]) {
      for (const off of [-0.45, 0.45]) {
        ctx.strokeStyle = `rgba(28,28,28,${0.05 + r() * 0.05})`; ctx.lineWidth = PX * 0.16;
        ctx.beginPath(); ctx.moveTo(X(4), Y(y0 + off));
        for (let x = 4; x <= 31; x += 1.5) ctx.lineTo(X(x), Y(y0 + off + Math.sin(x * 0.7 + k) * 0.08));
        ctx.stroke();
      }
    }
    ctx.strokeStyle = 'rgba(28,28,28,0.07)'; ctx.lineWidth = PX * 0.16;
    for (const off of [-0.45, 0.45]) {
      ctx.beginPath(); ctx.arc(X(31), Y(15), (2.4 + off) * PX, -Math.PI / 2, Math.PI / 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(X(4.5), Y(15), (2.2 + off) * PX, Math.PI / 2, Math.PI * 1.5); ctx.stroke();
    }
  }
  // taches d'huile près des postes
  {
    const r = rng(95);
    const spots = [[20, 5.5], [22, 3], [41, 4], [42.5, 14.5], [29.5, 2], [12, 4.5], [33, 16], [5, 15], [24, 11.5], [39, 12], [14, 22], [10, 28.5]];
    for (const [sx, sy] of spots) for (let k = 0; k < 4; k++) {
      const x = X(sx + (r() - 0.5) * 1.5), y = Y(sy + (r() - 0.5) * 1.5), rr = (0.15 + r() * 0.45) * PX;
      const g = ctx.createRadialGradient(x, y, 0, x, y, rr);
      g.addColorStop(0, `rgba(35,30,25,${0.22 + r() * 0.2})`); g.addColorStop(0.7, 'rgba(35,30,25,0.1)'); g.addColorStop(1, 'rgba(35,30,25,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x, y, rr, rr * (0.5 + r() * 0.5), r() * 3, 0, Math.PI * 2); ctx.fill();
    }
  }
  // micro-fissures
  {
    const r = rng(97); ctx.strokeStyle = 'rgba(60,58,54,0.35)'; ctx.lineWidth = Math.max(1, PX * 0.012);
    for (let i = 0; i < 80; i++) {
      let x = r() * w, y = r() * h; ctx.beginPath(); ctx.moveTo(x, y);
      for (let k = 0; k < 8; k++) { x += (r() - 0.5) * PX * 0.5; y += (r() - 0.5) * PX * 0.5; ctx.lineTo(x, y); }
      ctx.stroke();
    }
  }
  grain(ctx, w, h, 12, 21);
  return toTexture(c, { aniso: 16 });
}

// ---------------- Tôle ondulée (murs / bardage / toiture) ----------------
function corrugated_({ base = '#d9dad6', period = 64, size = 256, rust = 0, seed = 2, vertical = true } = {}) {
  const [hc, hctx] = canvas(size, size);
  const img = hctx.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = vertical ? x : y;
    const nW = Math.max(1, Math.round(size / period));
    const v = 0.5 + 0.5 * Math.sin((u / size) * Math.PI * 2 * nW);
    const k = Math.round(v * 255); const i = (y * size + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = k; img.data[i + 3] = 255;
  }
  hctx.putImageData(img, 0, 0);
  const normal = normalFromHeight(hc, 3.0);
  const [c, ctx] = canvas(size, size);
  ctx.fillStyle = base; ctx.fillRect(0, 0, size, size);
  // ombrage léger des ondes
  ctx.globalAlpha = 0.12; ctx.drawImage(hc, 0, 0); ctx.globalAlpha = 1;
  speckle(ctx, size, size, size * 0.2, 20, 0.04, false, seed);
  if (rust) speckle(ctx, size, size, size * 0.05, 30, rust, false, seed + 1);
  grain(ctx, size, size, 8, seed + 2);
  return { map: toTexture(c), normalMap: toTexture(normal, { srgb: false }) };
}

// Peinture acier légèrement irrégulière (rugosité)
function paintedSteelRoughness_() {
  const [c, ctx] = canvas(256, 256);
  ctx.fillStyle = '#7a7a7a'; ctx.fillRect(0, 0, 256, 256);
  speckle(ctx, 256, 256, 30, 40, 0.15, true, 31); speckle(ctx, 256, 256, 20, 40, 0.15, false, 32);
  { const r = rng(34); ctx.strokeStyle = 'rgba(235,235,235,0.7)'; ctx.lineWidth = 1;
    for (let i = 0; i < 40; i++) { const x = r() * 256, y = r() * 256, a = r() * Math.PI, l = 6 + r() * 30; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke(); } }
  grain(ctx, 256, 256, 30, 33);
  return toTexture(c, { repeat: [2, 2], srgb: false });
}

// Bois des caisses de kits (planches)
function crateWood_() {
  const [c, ctx] = canvas(256, 256);
  const rand = rng(41);
  for (let i = 0; i < 8; i++) {
    const y = i * 32;
    const l = 150 + rand() * 30;
    ctx.fillStyle = `rgb(${l + 40},${l + 5},${l - 50})`; ctx.fillRect(0, y, 256, 32);
    ctx.strokeStyle = 'rgba(90,60,30,0.25)';
    for (let k = 0; k < 14; k++) { ctx.beginPath(); const yy = y + rand() * 32; ctx.moveTo(0, yy); ctx.bezierCurveTo(80, yy + rand() * 6 - 3, 170, yy + rand() * 6 - 3, 256, yy); ctx.stroke(); }
    ctx.fillStyle = 'rgba(40,25,10,0.6)'; ctx.fillRect(0, y + 31, 256, 1.5);
  }
  // cadre
  ctx.strokeStyle = 'rgba(70,45,20,0.55)'; ctx.lineWidth = 14; ctx.strokeRect(7, 7, 242, 242);
  ctx.fillStyle = 'rgba(30,30,30,0.85)'; ctx.font = '700 22px Arial'; ctx.fillText('ZENITH CH 750', 60, 120);
  ctx.font = '16px Arial'; ctx.fillText('KIT  •  FRAGILE  •  ↑↑', 64, 146);
  grain(ctx, 256, 256, 14, 42);
  return toTexture(c);
}

// Sol extérieur : latérite / sable de Diass
function groundTexture_() {
  const [c, ctx] = canvas(512, 512);
  ctx.fillStyle = '#b48a62'; ctx.fillRect(0, 0, 512, 512);
  speckle(ctx, 512, 512, 60, 120, 0.12, false, 51); speckle(ctx, 512, 512, 50, 120, 0.10, true, 52);
  speckle(ctx, 512, 512, 6, 1500, 0.15, false, 53);
  grain(ctx, 512, 512, 28, 54);
  return toTexture(c, { repeat: [40, 40] });
}
function asphaltTexture_() {
  const [c, ctx] = canvas(512, 512);
  ctx.fillStyle = '#5c5d5f'; ctx.fillRect(0, 0, 512, 512);
  speckle(ctx, 512, 512, 40, 80, 0.08, true, 61); speckle(ctx, 512, 512, 3, 3000, 0.25, true, 62);
  grain(ctx, 512, 512, 30, 63);
  return toTexture(c, { repeat: [10, 10] });
}

// Panneaux texte (enseignes de zones, issues de secours, etc.)
function signTexture_({ title, sub = '', bg = '#20262b', fg = '#f2f0ea', accent = '#e3a72f', w = 1024, h = 256, code = '' }) {
  const [c, ctx] = canvas(w, h);
  ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = accent; ctx.fillRect(0, 0, w, h * 0.06);
  let x0 = h * 0.18;
  if (code) {
    ctx.fillStyle = accent; ctx.font = `800 ${h * 0.42}px "Segoe UI", Arial, sans-serif`; ctx.textBaseline = 'middle';
    ctx.fillText(code, x0, h * 0.55);
    x0 += ctx.measureText(code).width + h * 0.18;
    ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fillRect(x0 - h * 0.09, h * 0.25, 3, h * 0.6);
  }
  ctx.fillStyle = fg; ctx.textBaseline = 'middle';
  let fs = h * 0.24; ctx.font = `600 ${fs}px "Segoe UI", Arial, sans-serif`;
  while (ctx.measureText(title).width > w - x0 - 30 && fs > 10) { fs -= 2; ctx.font = `600 ${fs}px "Segoe UI", Arial, sans-serif`; }
  ctx.fillText(title, x0, sub ? h * 0.45 : h * 0.55);
  if (sub) {
    let fs2 = h * 0.14; ctx.font = `400 ${fs2}px "Segoe UI", Arial, sans-serif`; ctx.fillStyle = 'rgba(242,240,234,0.75)';
    while (ctx.measureText(sub).width > w - x0 - 30 && fs2 > 8) { fs2 -= 1; ctx.font = `400 ${fs2}px "Segoe UI", Arial, sans-serif`; }
    ctx.fillText(sub, x0, h * 0.74);
  }
  return toTexture(c);
}

// Pictogramme issue de secours (vert, homme qui court + flèche)
function exitSignTexture_() {
  const [c, ctx] = canvas(512, 256);
  ctx.fillStyle = '#0f8a46'; ctx.fillRect(0, 0, 512, 256);
  ctx.fillStyle = '#ffffff';
  // porte
  ctx.fillRect(330, 40, 110, 176); ctx.fillStyle = '#0f8a46'; ctx.fillRect(345, 55, 80, 161);
  ctx.fillStyle = '#ffffff';
  // personnage stylisé
  ctx.beginPath(); ctx.arc(250, 62, 20, 0, Math.PI * 2); ctx.fill();
  ctx.lineCap = 'round'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 22;
  const L = (a, b, cc, d) => { ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(cc, d); ctx.stroke(); };
  L(240, 95, 215, 150); L(215, 150, 250, 185); L(250, 185, 240, 220); L(215, 150, 180, 175); L(180, 175, 150, 165);
  L(238, 100, 275, 125); L(275, 125, 300, 110); L(238, 100, 205, 110); L(205, 110, 185, 135);
  // flèche
  ctx.beginPath(); ctx.moveTo(40, 110); ctx.lineTo(110, 110); ctx.lineTo(110, 80); ctx.lineTo(150, 128); ctx.lineTo(110, 176); ctx.lineTo(110, 146); ctx.lineTo(40, 146); ctx.closePath(); ctx.fill();
  return toTexture(c);
}
// Livrée de l'avion : blanc avec trois filets fins vert, jaune et rouge
// Livrée de l'avion : blanc + liseré bleu nuit et filets vert/jaune/rouge
function liveryTexture_() {
  const [c, ctx] = canvas(1024, 256);
  ctx.fillStyle = '#f4f4f1'; ctx.fillRect(0, 0, 1024, 256);
  // u = 0 queue -> 1 nez ; v = 0 bas -> 1 haut (on dessine y inversé)
  const Y = (v) => 256 - v * 256;
  // trois bandes fines et sobres le long du flanc : vert, jaune, rouge
  const band = (o, col) => {
    ctx.strokeStyle = col; ctx.lineWidth = 9; ctx.beginPath();
    ctx.moveTo(0, Y(0.50 - o)); ctx.bezierCurveTo(300, Y(0.48 - o), 600, Y(0.24 - o), 1024, Y(0.28 - o)); ctx.stroke();
  };
  band(0.00, '#1f8a4c'); band(0.045, '#e8c21e'); band(0.09, '#c63a2b');
  return toTexture(c);
}

function registrationTexture_(text = '6V-FAL') {
  const [c, ctx] = canvas(512, 128);
  ctx.clearRect(0, 0, 512, 128);
  ctx.fillStyle = '#1c2f52'; ctx.font = '700 96px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, 256, 68);
  const t = toTexture(c); return t;
}

// Écran (bureaux) : graphiques de suivi simplifiés
function screenTexture_(seed = 1) {
  const [c, ctx] = canvas(256, 160);
  ctx.fillStyle = '#0e1a26'; ctx.fillRect(0, 0, 256, 160);
  const rand = rng(seed);
  ctx.strokeStyle = '#4fb3d9'; ctx.lineWidth = 2; ctx.beginPath();
  for (let i = 0; i < 12; i++) ctx.lineTo(16 + i * 20, 120 - rand() * 70);
  ctx.stroke();
  ctx.fillStyle = '#e3a72f'; for (let i = 0; i < 6; i++) ctx.fillRect(20 + i * 36, 150 - rand() * 30, 18, 30);
  ctx.fillStyle = '#cfd8dc'; ctx.font = '12px Arial'; ctx.fillText('TAKT 43,2 h : S48', 14, 18);
  return toTexture(c);
}

// Grillage (treillis soudé) avec transparence
function meshFenceTexture_(color = '#d9b21f') {
  const [c, ctx] = canvas(128, 128);
  ctx.clearRect(0, 0, 128, 128);
  ctx.strokeStyle = color; ctx.lineWidth = 3;
  for (let i = 0; i <= 128; i += 16) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 128); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(128, i); ctx.stroke();
  }
  const t = toTexture(c, { repeat: [1, 1] });
  return t;
}

// Conteneur maritime (tôle nervurée colorée)
function containerTexture_(color = '#2f5f8f') {
  return corrugated({ base: color, period: 21, size: 256, seed: 77, rust: 0.05 });
}

// Pictogramme carré (extincteur, RIA, danger)
function pictoTexture_(label, bg = '#c0181d', fg = '#ffffff', shape = 'square') {
  const [c, ctx] = canvas(256, 256);
  if (shape === 'triangle') {
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#f2c018'; ctx.strokeStyle = '#111'; ctx.lineWidth = 14;
    ctx.beginPath(); ctx.moveTo(128, 18); ctx.lineTo(240, 220); ctx.lineTo(16, 220); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#111'; ctx.font = '800 120px Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(label, 128, 150);
  } else {
    ctx.fillStyle = bg; ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = fg; ctx.font = '700 44px Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const lines = label.split('\n'); lines.forEach((l, i) => ctx.fillText(l, 128, 128 + (i - (lines.length - 1) / 2) * 50));
  }
  return toTexture(c);
}

// Modules photovoltaïques (ombrières du parking) : cellules bleu nuit, cadres alu, une rangée de 6 × 10 cellules par module
function pvTexture_() {
  const [c, ctx] = canvas(256, 256);
  ctx.fillStyle = '#c9cfd6'; ctx.fillRect(0, 0, 256, 256);
  for (let mx = 0; mx < 2; mx++) for (let my = 0; my < 2; my++) {
    const x0 = mx * 128 + 3, y0 = my * 128 + 3;
    ctx.fillStyle = '#152847'; ctx.fillRect(x0, y0, 122, 122);
    ctx.strokeStyle = 'rgba(150,170,205,0.55)'; ctx.lineWidth = 1;
    for (let i = 1; i < 6; i++) { ctx.beginPath(); ctx.moveTo(x0 + i * 122 / 6, y0); ctx.lineTo(x0 + i * 122 / 6, y0 + 122); ctx.stroke(); }
    for (let j = 1; j < 6; j++) { ctx.beginPath(); ctx.moveTo(x0, y0 + j * 122 / 6); ctx.lineTo(x0 + 122, y0 + j * 122 / 6); ctx.stroke(); }
  }
  return toTexture(c, { repeat: [1, 1] });
}

// ---------------- générateurs exportés : pré-calculés (bake) ou mémorisés
export const concreteRoughness = cached('concreteRoughness', concreteRoughness_, true);
export const floorTexture = cached('floorTexture', floorTexture_, true);
export const corrugated = cached('corrugated', corrugated_, true);
export const paintedSteelRoughness = cached('paintedSteelRoughness', paintedSteelRoughness_, true);
export const crateWood = cached('crateWood', crateWood_, true);
export const groundTexture = cached('groundTexture', groundTexture_, true);
export const asphaltTexture = cached('asphaltTexture', asphaltTexture_, true);
export const signTexture = cached('signTexture', signTexture_);
export const exitSignTexture = cached('exitSignTexture', exitSignTexture_);
export const liveryTexture = cached('liveryTexture', liveryTexture_);
export const registrationTexture = cached('registrationTexture', registrationTexture_);
export const screenTexture = cached('screenTexture', screenTexture_);
export const meshFenceTexture = cached('meshFenceTexture', meshFenceTexture_);
export const containerTexture = cached('containerTexture', containerTexture_);
export const pictoTexture = cached('pictoTexture', pictoTexture_);
export const pvTexture = cached('pvTexture', pvTexture_);
