// Interface : fiches d'information, mini-carte, libellé de zone.
import { DATA, GLOSSARY, SHORT_TITLE, familyColor, glossaryFor, nb, zoneAt } from './data.js';

import { EXITS } from './hse.js';
const $ = (id) => document.getElementById(id);
const fmt = (n, d = 0) => Number(n).toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
const esc = (s) => String(nb(s) ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function showInfo(info) {
  if (!info) return;
  const b = [];
  const tag = { HSE: 'Sécurité', OP: 'Opérateur', EXT: 'Extérieur', V: 'Équipement du hall' }[info.code] || (info.code ? 'Zone ' + info.code : 'Opérateur');
  b.push(`<span class="code">${esc(tag)}</span>`);
  const scanned = [info.title, info.subtitle, info.safety, info.extra, info.qc && info.qc.role, info.zone && info.zone.zone,
    ...(info.tasks || []).map(t => t.nom + ' h·h'), info.station && (info.station.nom + ' Charge 0 takt cycle h·h')].filter(Boolean).join(' ');
  b.push(`<h2>${esc(info.title)}</h2>`);
  if (info.subtitle) b.push(`<p class="sub">${esc(info.subtitle)}</p>`);
  const st = info.station;
  if (st) {
    const hi = st.charge_pct >= 95;
    b.push(`<h3 class="station-h">Poste ${esc(st.poste)} : ${esc(st.nom)}</h3>`);
    b.push(`<div class="kpis"><div><span>Opérateurs</span><b>${st.ops}</b></div><div><span>Heures-homme par avion</span><b>${fmt(st.hh)}</b></div><div><span>Heures par opérateur</span><b>${fmt(st.h_par_op, 1)}</b></div></div>`);
    b.push(`<div class="load"><div class="load__bar"><span class="${hi ? 'high' : ''}" style="width:${Math.min(100, st.charge_pct)}%"></span></div>
      <div class="load__meta"><span>Charge ${fmt(st.charge_pct, 1)} %</span><span>Rythme effectif (takt) ${fmt(DATA.bal.takt_eff, 1)} h · cycle ${fmt(DATA.bal.cycle)} h</span></div></div>`);
  }
  if (info.tasks && info.tasks.length) {
    b.push('<h3>Tâches</h3><ul class="tasks">');
    for (const t of info.tasks) b.push(`<li><span class="id">${esc(t.id)}</span><span>${esc(t.nom)}</span><span class="hh">${t.hh} h·h</span></li>`);
    b.push('</ul>');
  }
  if (info.qc) b.push(`<h3>Point qualité ${esc(info.qc.code)}</h3><p>${esc(info.qc.role)}</p>`);
  if (info.safety) b.push(`<h3>Sécurité</h3><p class="safety">${esc(info.safety)}</p>`);
  if (info.extra) b.push(`<h3>Détail</h3><p>${esc(info.extra)}</p>`);
  const terms = glossaryFor(scanned);
  if (info.station || (info.tasks && info.tasks.length)) terms.push(GLOSSARY.find(g => g.re === null));
  if (terms.length) {
    b.push('<h3>Sigles et termes de cette fiche</h3><dl class="gloss">');
    for (const g of terms) b.push(`<dt>${esc(g.term)}</dt><dd>${esc(g.def)}</dd>`);
    b.push('</dl>');
  }
  $('info-body').innerHTML = b.join('');
  $('info-body').parentElement.scrollTop = 0;
  $('info').classList.add('open');
  document.body.classList.add('info-open');
}
export function hideInfo() { $('info').classList.remove('open'); document.body.classList.remove('info-open'); }
export function isInfoOpen() { return $('info').classList.contains('open'); }

// Liste complète des sigles, pour la fenêtre d'aide
export function renderGlossary(el) {
  el.innerHTML = GLOSSARY.map(g => `<dt>${esc(g.term)}</dt><dd>${esc(g.def)}</dd>`).join('');
}

export function zoneLabel(px, py) {
  if (px < 0 || px > 50 || py < 0 || py > 30) return 'Extérieur : aire de l’usine';
  const z = zoneAt(px, py);
  return z ? `${z.code} · ${SHORT_TITLE[z.code] || z.zone}` : 'Hall d’assemblage';
}

// ---------------- Mini-carte
export class MiniMap {
  constructor(canvas, onClick) {
    this.c = canvas; this.ctx = canvas.getContext('2d');
    this.W = canvas.width; this.H = canvas.height; this.s = this.W / 50;
    this.base = document.createElement('canvas'); this.base.width = this.W; this.base.height = this.H;
    this.drawBase();
    canvas.addEventListener('click', (e) => {
      const r = canvas.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width * 50, py = 30 - (e.clientY - r.top) / r.height * 30;
      onClick(px, py);
    });
  }
  X(x) { return x * this.s; } Y(y) { return (30 - y) * this.s; }
  drawBase() {
    const g = this.base.getContext('2d'); const s = this.s;
    g.fillStyle = '#1b2025'; g.fillRect(0, 0, this.W, this.H);
    for (const z of DATA.zones.zones) {
      g.fillStyle = familyColor(z.famille); g.globalAlpha = z.code === 'A' ? 0.35 : 0.55;
      g.fillRect(this.X(z.x), this.Y(z.y + z.l), z.L * s, z.l * s);
      g.globalAlpha = 1; g.strokeStyle = 'rgba(0,0,0,0.45)'; g.lineWidth = 1;
      g.strokeRect(this.X(z.x) + 0.5, this.Y(z.y + z.l) + 0.5, z.L * s - 1, z.l * s - 1);
    }
    g.fillStyle = 'rgba(20,24,28,0.8)';
    for (const e of DATA.zones.equipements) {
      // la cabine de peinture mesure 8 × 5 m (zones Z5b, de x 29 à 37 et de y 25 à 30)
      const r = e.nom === 'Cabine' ? { x: 29, y: 25, L: 8, l: 5 } : e;
      g.fillRect(this.X(r.x), this.Y(r.y + r.l), Math.max(2, r.L * s), Math.max(2, r.l * s));
    }
    // codes des grandes zones seulement, assez gros pour rester lisibles une fois le plan réduit (≈ 10 px à l'écran)
    g.font = `600 ${Math.round(s * 1.7)}px Segoe UI, Arial`; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const z of DATA.zones.zones) {
      if (z.L * z.l < 40 || Math.min(z.L, z.l) < 4) continue;
      g.fillStyle = 'rgba(255,255,255,0.85)';
      g.fillText(z.code, this.X(z.x + z.L / 2), this.Y(z.y + z.l / 2));
    }
    // bloc peinture REI 60 (x 29 à 44, y 20 à 30), porte EI 60 de 8 m sur l'allée
    g.strokeStyle = '#a56bbd'; g.lineWidth = 3; g.strokeRect(this.X(29), this.Y(30), 15 * s, 10 * s);
    g.strokeStyle = '#1b2025'; g.lineWidth = 5; g.beginPath(); g.moveTo(this.X(29.2), this.Y(20)); g.lineTo(this.X(36.8), this.Y(20)); g.stroke();
    g.strokeStyle = '#a56bbd'; g.lineWidth = 2; g.setLineDash([6, 4]); g.beginPath(); g.moveTo(this.X(29.2), this.Y(20)); g.lineTo(this.X(36.8), this.Y(20)); g.stroke(); g.setLineDash([]);
    // murs + grandes portes : porte 1 (ouest) de y 9 à 21, porte 2 (est) de y 8 à 20
    g.strokeStyle = '#ece9e2'; g.lineWidth = 3; g.strokeRect(1.5, 1.5, this.W - 3, this.H - 3);
    g.strokeStyle = '#3fbf72'; g.lineWidth = 5;
    for (const [x, y0] of [[0, 9], [50, 8]]) { g.beginPath(); g.moveTo(this.X(x), this.Y(y0)); g.lineTo(this.X(x), this.Y(y0 + 12)); g.stroke(); }
    // porte du personnel de B1, façade sud (x 46,2 à 47,8)
    g.lineWidth = 4; g.beginPath(); g.moveTo(this.X(46.2), this.Y(0) - 2); g.lineTo(this.X(47.8), this.Y(0) - 2); g.stroke();
    // issues de secours (plan HSE)
    g.fillStyle = '#2e8b57';
    for (const [x, y] of EXITS) g.fillRect(this.X(x) - 7, this.Y(y) - 3, 14, 6);
  }
  draw(cam, workers, fork) {
    const g = this.ctx; g.drawImage(this.base, 0, 0);
    g.fillStyle = '#e3a72f';
    for (const w of workers) { const p = w.root.position; g.beginPath(); g.arc(this.X(p.x), this.Y(-p.z), 3, 0, Math.PI * 2); g.fill(); }
    if (fork) { const p = fork.root.position; g.fillStyle = '#f2c21b'; g.fillRect(this.X(p.x) - 5, this.Y(-p.z) - 5, 10, 10); }
    // visiteur
    const x = Math.max(0, Math.min(50, cam.x)), y = Math.max(0, Math.min(30, cam.y));
    const a = cam.heading; // angle dans le plan (0 = nord)
    g.save(); g.translate(this.X(x), this.Y(y));
    g.rotate(a);
    const grad = g.createRadialGradient(0, 0, 0, 0, 0, 60);
    grad.addColorStop(0, 'rgba(255,255,255,0.35)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 60, -Math.PI / 2 - 0.5, -Math.PI / 2 + 0.5); g.closePath(); g.fill();
    g.fillStyle = '#ffffff'; g.strokeStyle = '#0d1114'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(0, -9); g.lineTo(6, 7); g.lineTo(0, 3); g.lineTo(-6, 7); g.closePath(); g.fill(); g.stroke();
    g.restore();
  }
}
