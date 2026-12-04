// Textures procédurales de détail : tissus des combinaisons, affiches, tableau de suivi, horloge, drapeau, halos.
import * as THREE from 'three';
import { normalFromHeight, cached } from './textures.js';

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d', { willReadFrequently: true })]; }
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
function tex(c, srgb = true) { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true; return t; }
function grain(ctx, w, h, amount, seed) {
  const img = ctx.getImageData(0, 0, w, h); const d = img.data; const r = rng(seed);
  for (let i = 0; i < d.length; i += 4) { const n = (r() - 0.5) * amount; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  ctx.putImageData(img, 0, 0);
}

// Tissu : coutures, poches, plis suggérés, bandes rétroréfléchissantes (gilets)
const fabricCache = new Map();
function fabricTextures_(color, kind = 'suit') {
  const key = color + kind;
  if (fabricCache.has(key)) return fabricCache.get(key);
  const S = 256;
  const [c, ctx] = canvas(S, S); const [hc, hx] = canvas(S, S);
  ctx.fillStyle = color; ctx.fillRect(0, 0, S, S);
  hx.fillStyle = '#808080'; hx.fillRect(0, 0, S, S);
  const r = rng(color.length * 31 + kind.length * 7 + color.charCodeAt(2));
  for (let y = 0; y < S; y += 2) { hx.fillStyle = `rgba(255,255,255,${0.04 + r() * 0.05})`; hx.fillRect(0, y, S, 1); }
  for (let i = 0; i < 14; i++) {
    const y = r() * S, hg = 6 + r() * 18;
    const g = hx.createLinearGradient(0, y, 0, y + hg);
    g.addColorStop(0, 'rgba(128,128,128,0)'); g.addColorStop(0.5, r() < 0.5 ? 'rgba(0,0,0,0.35)' : 'rgba(255,255,255,0.35)'); g.addColorStop(1, 'rgba(128,128,128,0)');
    hx.fillStyle = g; hx.fillRect(0, y, S, hg);
    const g2 = ctx.createLinearGradient(0, y, 0, y + hg);
    g2.addColorStop(0, 'rgba(0,0,0,0)'); g2.addColorStop(0.5, 'rgba(0,0,0,0.13)'); g2.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g2; ctx.fillRect(0, y, S, hg);
  }
  for (const x of [0.25, 0.5, 0.75].map(v => v * S)) {
    ctx.strokeStyle = 'rgba(0,0,0,0.18)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, S); ctx.stroke();
    ctx.setLineDash([3, 3]); ctx.strokeStyle = 'rgba(255,255,255,0.22)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x + 3, 0); ctx.lineTo(x + 3, S); ctx.stroke(); ctx.setLineDash([]);
    hx.strokeStyle = '#303030'; hx.lineWidth = 2; hx.beginPath(); hx.moveTo(x, 0); hx.lineTo(x, S); hx.stroke();
  }
  if (kind === 'suit') {
    for (const x of [0.04, 0.3]) {
      ctx.strokeStyle = 'rgba(0,0,0,0.4)'; ctx.lineWidth = 2; ctx.strokeRect(x * S, S * 0.22, S * 0.14, S * 0.13);
      ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.fillRect(x * S, S * 0.22, S * 0.14, S * 0.03);
      hx.strokeStyle = '#ffffff'; hx.lineWidth = 3; hx.strokeRect(x * S, S * 0.22, S * 0.14, S * 0.13);
    }
    ctx.strokeStyle = 'rgba(25,25,25,0.6)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(S * 0.125, 0); ctx.lineTo(S * 0.125, S); ctx.stroke();
  }
  if (kind === 'vest') {
    for (const v of [0.3, 0.58]) {
      ctx.fillStyle = '#c9cdd0'; ctx.fillRect(0, v * S, S, S * 0.07);
      ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.fillRect(0, v * S + 2, S, 2);
      hx.fillStyle = '#b4b4b4'; hx.fillRect(0, v * S, S, S * 0.07);
    }
  }
  grain(ctx, S, S, 14, 7);
  const res = { map: tex(c), normalMap: tex(normalFromHeight(hc, 1.6), false) };
  fabricCache.set(key, res);
  return res;
}

function posterTexture_(kind) {
  const [c, ctx] = canvas(256, 362);
  ctx.fillStyle = '#f4f2ec'; ctx.fillRect(0, 0, 256, 362);
  const head = { epi: ['#1f5fae', 'PORT DES EPI', 'OBLIGATOIRE'], bruit: ['#1f5fae', 'PROTECTION', 'AUDITIVE'], ligne: ['#0f8a46', 'LIGNE PULSÉE', 'TAKT 43,2 h'], atex: ['#e2731c', 'ZONE ATEX', 'NI FLAMME NI ÉTINCELLE'] }[kind];
  ctx.fillStyle = head[0]; ctx.fillRect(0, 0, 256, 70);
  ctx.fillStyle = '#fff'; ctx.font = '700 26px Arial'; ctx.textAlign = 'center'; ctx.fillText(head[1], 128, 32); ctx.font = '600 15px Arial'; ctx.fillText(head[2], 128, 56);
  for (let i = 0; i < 4; i++) {
    const x = 64 + (i % 2) * 128, y = 130 + Math.floor(i / 2) * 110;
    ctx.fillStyle = head[0]; ctx.beginPath(); ctx.arc(x, y, 42, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y - 8, 14, 0, Math.PI * 2); ctx.fill(); ctx.fillRect(x - 18, y + 8, 36, 22);
    if (i === 0) ctx.fillRect(x - 22, y - 26, 44, 8);
    if (i === 1) { ctx.fillStyle = head[0]; ctx.fillRect(x - 12, y - 12, 24, 6); }
    if (i === 2) { ctx.fillRect(x - 26, y - 12, 8, 14); ctx.fillRect(x + 18, y - 12, 8, 14); }
  }
  ctx.fillStyle = '#333'; ctx.font = '12px Arial'; ctx.fillText('FAL-ZESID · HSE', 128, 350);
  return tex(c);
}

function boardTexture_(bal) {
  const [c, ctx] = canvas(1024, 512);
  ctx.fillStyle = '#fbfbf8'; ctx.fillRect(0, 0, 1024, 512);
  ctx.fillStyle = '#1d3557'; ctx.font = '700 40px Arial'; ctx.fillText('Suivi de production : semaine 48', 30, 56);
  ctx.font = '22px Arial'; ctx.fillStyle = '#333';
  ctx.fillText(`Cible ${bal.target} avions/an · takt effectif ${String(bal.takt_eff).replace('.', ',')} h · cycle ${bal.cycle} h`, 30, 96);
  const st = bal.stations; const x0 = 40, y0 = 440, bw = 110;
  ctx.strokeStyle = '#999'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x0 + st.length * 130, y0); ctx.stroke();
  st.forEach((s, i) => {
    const hg = s.charge_pct * 2.6; ctx.fillStyle = s.charge_pct > 95 ? '#d9822b' : '#3a7d44';
    ctx.fillRect(x0 + i * 130 + 10, y0 - hg, bw, hg);
    ctx.fillStyle = '#222'; ctx.font = '700 20px Arial'; ctx.fillText(s.poste, x0 + i * 130 + 22, y0 + 28);
    ctx.font = '18px Arial'; ctx.fillText(String(s.charge_pct).replace('.', ',') + ' %', x0 + i * 130 + 24, y0 - hg - 10);
  });
  ctx.strokeStyle = '#c0392b'; ctx.setLineDash([10, 8]); ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x0, y0 - 260); ctx.lineTo(x0 + st.length * 130, y0 - 260); ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle = '#1f5fae'; ctx.font = 'italic 28px "Segoe Print", "Comic Sans MS", cursive';
  ctx.fillText('Avion n° 37 en jonction', 720, 170); ctx.fillText('214 j sans accident', 720, 220); ctx.fillText('NC ouvertes : 2', 720, 270);
  ctx.strokeStyle = '#1f5fae'; ctx.lineWidth = 3; ctx.strokeRect(705, 130, 300, 160);
  return tex(c);
}

function clockTexture_() {
  const [c, ctx] = canvas(256, 256);
  ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(128, 128, 122, 0, Math.PI * 2); ctx.fill();
  ctx.lineWidth = 10; ctx.strokeStyle = '#222'; ctx.stroke();
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; ctx.lineWidth = i % 3 ? 4 : 8; ctx.beginPath(); ctx.moveTo(128 + Math.sin(a) * 98, 128 - Math.cos(a) * 98); ctx.lineTo(128 + Math.sin(a) * 114, 128 - Math.cos(a) * 114); ctx.stroke(); }
  const hand = (a, l, wd) => { ctx.lineWidth = wd; ctx.beginPath(); ctx.moveTo(128, 128); ctx.lineTo(128 + Math.sin(a) * l, 128 - Math.cos(a) * l); ctx.stroke(); };
  ctx.lineCap = 'round'; hand((15.7 / 12) * Math.PI * 2, 58, 8); hand((42 / 60) * Math.PI * 2, 90, 5);
  ctx.strokeStyle = '#c0392b'; hand((18 / 60) * Math.PI * 2, 100, 2);
  return tex(c);
}

function senegalFlagTexture_() {
  const [c, ctx] = canvas(300, 200);
  ctx.fillStyle = '#00853f'; ctx.fillRect(0, 0, 100, 200);
  ctx.fillStyle = '#fdef42'; ctx.fillRect(100, 0, 100, 200);
  ctx.fillStyle = '#e31b23'; ctx.fillRect(200, 0, 100, 200);
  ctx.fillStyle = '#00853f'; ctx.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? 13 : 32; ctx.lineTo(150 + Math.cos(a) * rr, 104 + Math.sin(a) * rr); }
  ctx.closePath(); ctx.fill();
  return tex(c);
}

// Halo radial (cônes de lumière, poussière)
function glowTexture_() {
  const [c, ctx] = canvas(64, 64);
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,0.4)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
  const t = tex(c); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t;
}

// Normales du béton (micro-relief, fissures), tuile répétée
function concreteNormal_(size = 512) {
  const [c, ctx] = canvas(size, size);
  ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, size, size);
  const r = rng(104);
  for (let i = 0; i < 500; i++) { const x = r() * size, y = r() * size, rr = 2 + r() * 14; ctx.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,255,255'},${0.05 + r() * 0.08})`; ctx.beginPath(); ctx.arc(x, y, rr, 0, Math.PI * 2); ctx.fill(); }
  grain(ctx, size, size, 40, 103);
  ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 1.2;
  for (let i = 0; i < 7; i++) { let x = r() * size, y = r() * size; ctx.beginPath(); ctx.moveTo(x, y); for (let k = 0; k < 10; k++) { x += (r() - 0.5) * 34; y += (r() - 0.5) * 34; ctx.lineTo(x, y); } ctx.stroke(); }
  const t = tex(normalFromHeight(c, 1.4), false); t.repeat.set(25, 15); return t;
}

// générateurs exportés : pré-calculés (bake) ou mémorisés
export const fabricTextures = cached('fabricTextures', fabricTextures_, true);
export const concreteNormal = cached('concreteNormal', concreteNormal_, true);
export const posterTexture = cached('posterTexture', posterTexture_);
export const boardTexture = cached('boardTexture', boardTexture_);
export const clockTexture = cached('clockTexture', clockTexture_);
export const senegalFlagTexture = cached('senegalFlagTexture', senegalFlagTexture_);
export const glowTexture = cached('glowTexture', glowTexture_);
