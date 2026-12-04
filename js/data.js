// Chargement des données du projet (zones.json, balancing.json), glossaire et fiches d'information.

export const DATA = { zones: null, bal: null };

// Format français : virgule décimale, espace des milliers
export const fr = (n, d = 0) => Number(n).toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
const frAuto = (n) => fr(n, Number.isInteger(Number(n)) ? 0 : 1);
// Espaces insécables : entre un nombre et son unité, et autour du signe × (« 8 × 5 m » ne se coupe plus en fin de ligne)
export const nb = (s) => typeof s !== 'string' ? s : s
  .replace(/(\d) × (?=\d)/g, '$1\u00a0×\u00a0')
  .replace(/(\d) (?=(?:m²|m\/s|m|mm|h|%|kW|kWc|kVA|kg|N|t|dB|°)(?![\p{L}\d]))/gu, '$1\u00a0');

// Nettoie les libellés du plan pour l'affichage : césure parasite (« Compres- seur ») et demi-cadratins
export function cleanLabel(s) {
  if (typeof s !== 'string') return s;
  let out = s.replace(/(\p{L})- (\p{L})/gu, '$1$2');
  const hasColon = out.includes(':');
  let n = 0;
  out = out.replace(/ – /g, () => (++n === 1 && !hasColon ? ' : ' : ', '));
  // esperluettes et abréviations, peu lisibles pour le public
  out = out.replace(/ & /g, ' et ').replace(/\bstab\b/g, 'stabilisateur').replace(/\bPrépa\. /g, 'Préparation ');
  return out;
}

// Libellés des postes et des points qualité, rédigés pour le public (les chiffres restent ceux de balancing.json)
const STATION_NAME = {
  'P1+P2': 'kitting (P1) et empennage (P2), 2 opérateurs polyvalents',
  P3: 'ailes, sur 2 bâtis rotatifs (gauche et droite)',
  P4: 'fuselage et systèmes',
  P5: 'peinture (préparation et cabine)',
  P6: 'moteur, jonction finale, inspection et livraison'
};
const QC_ROLE = {
  QC1: "Contrôle d'entrée du kit : inventaire, dimensions et certificats de matière.",
  QC2: 'Inspection de la structure avant peinture, en plus des autocontrôles faits en P3 et P4 avant la fermeture.',
  QC3: 'Inspection finale, pesée et vérification de la conformité avant le vol.'
};

export async function loadData() {
  const [z, b] = await Promise.all([
    fetch('assets/data/zones.json').then(r => r.json()),
    fetch('assets/data/balancing.json').then(r => r.json())
  ]);
  for (const q of z.zones) q.zone = cleanLabel(q.zone);
  for (const q of z.qc || []) q.role = QC_ROLE[q.code] || cleanLabel(q.role);
  for (const st of b.stations) st.nom = STATION_NAME[st.poste] || cleanLabel(st.nom);
  for (const t of b.tasks) t.nom = cleanLabel(t.nom);
  // Dégagement : bande libre de 12 m² entre l'allée et le parc chariots (clé « degagement » de zones.json)
  const d = z.degagement;
  if (d && !z.zones.some(q => q.code === 'Dég.')) {
    z.zones.push({ code: 'Dég.', zone: `${d.nom} : bande libre de ${fr(d.surface)} m² entre l'allée et le parc chariots`, x: d.x, y: d.y, L: d.L, l: d.l, surface: d.surface, famille: 'circulation' });
  }
  DATA.zones = z; DATA.bal = b;
  return DATA;
}

// Glossaire : les sigles et termes techniques sont expliqués dans les fiches et dans l'aide
export const GLOSSARY = [
  { re: /\bULM\b/, term: 'ULM', def: "ultraléger motorisé : catégorie réglementaire de l'avion léger assemblé ici." },
  { re: /\bQC1\b/, term: 'QC1', def: "premier point de contrôle qualité : à l'arrivée des kits, on vérifie l'inventaire, les dimensions et les certificats de matière." },
  { re: /\bQC2\b/, term: 'QC2', def: "deuxième point de contrôle qualité : on inspecte la structure (ailes et fuselage) avant la peinture." },
  { re: /\bQC3\b/, term: 'QC3', def: "troisième point de contrôle qualité : l'inspection finale, avec la pesée, avant le vol de réception." },
  { re: /\bATEX\b/, term: 'ATEX', def: "atmosphère explosive : zone où des vapeurs de solvant peuvent s'enflammer. En zone 1, ce risque existe en fonctionnement normal. En zone 2, il n'existe qu'en cas d'incident, et brièvement." },
  { re: /\bREI ?\d+\b/, term: 'REI 60, REI 120', def: "résistance au feu d'une paroi, qui garde sa solidité, son étanchéité aux flammes et son isolation pendant 60 minutes (120 minutes pour REI 120)." },
  { re: /\bEI ?60\b/, term: 'EI 60', def: "porte coupe-feu qui reste étanche aux flammes et isolante pendant 60 minutes." },
  { re: /\bTGBT\b/, term: 'TGBT', def: "tableau général basse tension : l'armoire électrique principale, qui répartit l'énergie dans tout le hall." },
  { re: /\bGMP\b/, term: 'GMP', def: "groupe moto-propulseur : le moteur de l'avion avec son hélice et ses accessoires." },
  { re: /\bEPI\b/, term: 'EPI', def: "équipements de protection individuelle : casque, lunettes, gants, masque, combinaison." },
  { re: /\bCOV\b/, term: 'COV', def: "composés organiques volatils : les vapeurs que dégagent les solvants et les peintures." },
  { re: /\bLIE\b/, term: 'LIE', def: "limite inférieure d'explosivité : en dessous de cette concentration de vapeur, le mélange ne peut pas s'enflammer." },
  { re: /\bFFP3\b/, term: 'FFP3', def: "masque filtrant de la classe la plus protectrice contre les poussières fines." },
  { re: /\bHVLP\b/, term: 'HVLP', def: "pistolet de peinture à haut volume et basse pression, qui projette moins de brouillard." },
  { re: /\bCACES\b/, term: 'CACES', def: "certificat d'aptitude à la conduite en sécurité, nécessaire pour conduire le chariot élévateur." },
  { re: /\bCMU\b/, term: 'CMU', def: "charge maximale d'utilisation : le poids le plus lourd que l'équipement peut lever." },
  { re: /\bRIA\b/, term: 'RIA', def: "robinet d'incendie armé : un dévidoir de tuyau relié au réseau d'eau, que l'on peut dérouler en cas de feu." },
  { re: /\bDN ?25\b/, term: 'DN 25', def: "diamètre nominal de 25 mm, soit la taille intérieure du tuyau." },
  { re: /\bANACIM\b/, term: 'ANACIM', def: "Agence nationale de l'aviation civile et de la météorologie du Sénégal, l'autorité qui contrôle la conformité des avions." },
  { re: /\bWIP\b/, term: 'WIP', def: "en-cours de fabrication : les pièces et les avions en cours de montage entre deux postes." },
  { re: /EN 14470-1/, term: 'EN 14470-1', def: "norme européenne qui définit les armoires de sécurité résistantes au feu pour liquides inflammables." },
  { re: /\bFCFA\b/, term: 'FCFA', def: "franc CFA, la monnaie utilisée au Sénégal (M FCFA : millions de francs CFA)." },
  { re: /\bHSE\b/, term: 'HSE', def: "hygiène, sécurité, environnement." },
  { re: /\bABC\b/, term: 'ABC', def: "classes de feux couvertes par l'extincteur : solides, liquides et gaz." },
  { re: /\bGN ?810\b/, term: 'GN 810', def: "sauterelle : un verrou à levier qui se ferme d'un geste et tient le collier serré." },
  { re: /\bSTOL\b/, term: 'STOL', def: "décollage et atterrissage courts (short take-off and landing)." },
  { re: /\btakt\b/i, term: 'takt', def: "rythme imposé par l'objectif : 1 920 heures d'ouverture par an pour 40 avions, soit 48 h par avion. Le takt effectif (43,2 h) déduit les arrêts prévus." },
  { re: /\bcycle\b/i, term: 'cycle', def: "temps entre deux sorties d'avion. C'est la durée d'un pulse : une semaine de 40 heures d'ouverture. Il doit rester sous le takt effectif." },
  { re: /\bpulse\b/i, term: 'pulse', def: "pas de la ligne pulsée : chaque semaine, tous les avions avancent ensemble d'un poste." },
  { re: /\bcharge \d|\bCharge \d|Charge ?:/, term: 'charge', def: "part du temps disponible qu'un poste occupe : une charge de 50 % veut dire que le poste travaille la moitié du temps disponible, et une charge de 100 %, tout le temps." },
  { re: /h·h/, term: 'h·h', def: "heure-homme : une heure de travail d'une personne." },
  { re: /ligne pulsée/i, term: 'ligne pulsée', def: "organisation dans laquelle les avions avancent ensemble d'un poste à intervalle fixe, ici une fois par semaine." },
  { re: /kitting/i, term: 'kitting', def: "préparation, pour un poste, d'un lot complet de pièces, de rivets et de visserie." },
  { re: null, term: 'P1 à P6, T1 à T10', def: "postes de travail (P) et tâches (T) de l'équilibrage de la ligne." }
];

// Sigles présents dans un texte, dans l'ordre d'apparition
export function glossaryFor(text) {
  const hits = [];
  for (const g of GLOSSARY) {
    const m = g.re && g.re.exec(text);
    if (m) hits.push({ ...g, at: m.index });
  }
  return hits.sort((a, b) => a.at - b.at);
}

// Rattachement zone -> poste de travail de l'équilibrage
const ZONE_STATION = {
  Z1a: 'P1+P2', Z1b: 'P1+P2', Z1c: 'P1+P2', Z2: 'P1+P2', Z3: 'P3', Z4: 'P4',
  Z5a: 'P5', Z5b: 'P5', Z5c: 'P5', Z5e: 'P5', Z5t: 'P5', Z6: 'P6', Z6b: 'P6', Z7: 'P6'
};
const ZONE_TASKS = {
  Z1a: ['T1'], Z1b: ['T1'], Z1c: ['T1'], Z2: ['T2'], Z3: ['T3', 'T4'], Z4: ['T5', 'T6'],
  Z5a: ['T8'], Z5b: ['T8'], Z5c: ['T8'], Z5e: ['T8'], Z5t: ['T8'], Z6: ['T7', 'T9', 'T10'], Z6b: ['T7'], Z7: ['T10']
};

export const SAFETY = {
  Z1a: "Le quai de déchargement est partagé entre le chariot élévateur de 2,5 t et les piétons, qui suivent le cheminement vert. Les opérateurs portent des chaussures de sécurité et un gilet haute visibilité. Les kits entrent par une porte sectionnelle motorisée de 12 m.",
  Z1b: "Les deux racks sont ancrés au sol et portent chacun trois niveaux de caisses de 4,3 m. La charge maximale est affichée sur toutes les lisses, les poutres horizontales qui portent les caisses. Le gerbage (l'empilage de caisses) est interdit au-delà du 3e niveau.",
  Z1c: "Les pièces non conformes sont isolées en quarantaine dans des bacs rouges identifiés, pour qu'elles ne soient jamais montées par erreur. Les fiches de données de sécurité des consommables sont affichées, et les gants anti-coupure sont obligatoires au déballage.",
  Z2: "Les riveteuses pneumatiques font beaucoup de bruit : l'équipe porte des lunettes, des gants et des protections auditives au-delà de 85 décibels. Une aspiration capte les copeaux lors de l'ébavurage, qui retire les bords coupants.",
  Z3: "Avant toute intervention, le berceau est bloqué par le doigt d'indexage, une broche qui l'empêche de tourner. La rotation se fait au volant, dont le réducteur démultiplie l'effort, et les roulettes du châssis sont freinées. Le rivetage impose des protections auditives et oculaires.",
  Z3b: "La zone d'inspection est plus fortement éclairée et réservée aux contrôleurs. Les pièces portent une étiquette conforme ou non conforme, et les écarts sont enregistrés pour pouvoir être retrouvés plus tard.",
  Z4: "Le travail en hauteur se fait depuis un escabeau à plateforme. Les protections auditives et oculaires sont obligatoires, et le câblage est réalisé hors tension.",
  Z5a: "Le ponçage se fait avec une aspiration placée à la source de la poussière, et les peintres portent un masque FFP3. On entre dans le bloc peinture par une porte coupe-feu EI 60 de 8 m côté allée. La zone ATEX 2 est limitée à une bande d'un mètre autour des ouvertures et du rejet d'extraction : une vapeur explosive ne peut y apparaître qu'en cas d'incident.",
  Z5b: "Dans la cabine, l'atmosphère peut devenir explosive en fonctionnement normal : c'est la zone ATEX 1. Le matériel électrique y est certifié pour ces atmosphères, et l'extraction assure au moins 0,4 m/s avec un rejet en toiture. Un détecteur de COV déclenche une alarme à 20 % de la LIE, puis coupe le chauffage. Le peintre porte un masque à adduction d'air et une combinaison antistatique. La cabine s'ouvre par une porte pliante sur toute sa largeur de 8 m, dans un bloc isolé par un cloisonnement REI 60.",
  Z5c: "Le mélange des peintures se fait sous une hotte aspirante, sur un sol antistatique, au-dessus d'un bac de rétention. Deux armoires de sécurité conformes à la norme EN 14470-1 contiennent le stock du jour, limité au besoin d'une journée. Le local est en zone ATEX 2, avec une petite zone ATEX 1 autour du poste de mélange. Le stock principal reste dans le local solvants extérieur, protégé par une paroi REI 120.",
  Z5e: "Le sas des peintres est le local où l'on enfile les EPI (combinaison antistatique, masque, gants) avant d'entrer en cabine, et où l'on se douche après le travail. Il est séparé des autres locaux par des cloisons REI 60 et par des portes coupe-feu de 1,2 m.",
  Z5t: "Le local technique abrite la ventilation de la cabine, avec deux ventilateurs de 11 kW, et la batterie de chauffage de 60 kW qui sert à l'étuvage, le séchage de la peinture à chaud. Il donne sur l'issue nord : depuis le fond de la cabine, un peintre atteint l'extérieur en 17 m.",
  Z6: "Un portique de levage à palan à chaîne déplace les charges lourdes, avec la charge maximale affichée. L'avion est calé, et le point fixe du moteur (essai moteur avion immobile) se fait uniquement à l'extérieur. La pesée-centrage vérifie sur 3 balances la position du centre de gravité.",
  Z6b: "Au banc moteur, le carburant est conservé dans des jerricans de sécurité, avec un extincteur à CO2 à proximité. L'outillage est étalonné : les clés dynamométriques, par exemple, serrent à un couple précis.",
  Z7: "Le corridor de sortie de 12 m reste toujours dégagé. Le point fixe du moteur et le vol de réception ont lieu sur l'aire extérieure de 10 × 10 m.",
  D: "Les chariots et les dollies, ces plateformes roulantes qui portent les ailes et le fuselage, sont freinés à l'arrêt et rangés sur des emplacements marqués au sol.",
  'Dég.': "Cette bande libre de 12 m² sépare l'allée du parc chariots. On n'y dépose aucun matériel, afin que les chariots puissent manœuvrer et que le passage reste dégagé.",
  T1: "Le compresseur à vis est insonorisé, et son réservoir d'air sous pression est contrôlé régulièrement. Le local est ventilé.",
  T2: "Le TGBT répartit l'énergie de la puissance installée de 150 kVA dans tout le hall. Seul le personnel habilité y accède, avec un tapis isolant et un extincteur à CO2 de 5 kg.",
  T3: "Les fûts de déchets chimiques sont fermés et posés sur un bac de rétention. Une filière agréée vient enlever les solvants et les chiffons souillés.",
  Q: "Ce poste, installé dans les bureaux B2, regroupe les dossiers de fabrication des avions et la documentation de conformité à remettre à l'ANACIM.",
  B1: "Les vestiaires séparent les vêtements propres et les vêtements de travail. Le bloc comprend aussi des douches, une infirmerie et une trousse de premiers secours.",
  B2: "Les bureaux de direction, de production et de qualité, ainsi que la salle de réunion, ont une vue directe sur la ligne. Le poste qualité y conserve les dossiers de fabrication.",
  A: "Les chariots circulent dans le sens des aiguilles d'une montre et roulent à 5 km/h au plus. Des cheminements piétons verts séparent les piétons des chariots. Les avions en cours de montage y attendent le prochain poste (WIP)."
};

export function zoneByCode(code) { return DATA.zones.zones.find(z => z.code === code); }

export function zoneAt(px, py) {
  // la plus petite zone contenant le point
  let best = null;
  for (const z of DATA.zones.zones) {
    if (px >= z.x && px <= z.x + z.L && py >= z.y && py <= z.y + z.l) {
      if (!best || z.surface < best.surface) best = z;
    }
  }
  return best;
}

export const SHORT_TITLE = {
  Z1a: 'Réception et déballage des kits', Z1b: 'Magasin des kits', Z1c: 'Kitting et consommables',
  Z2: 'Poste P2, empennage', Z4: 'Poste P4, fuselage et systèmes', Z3: 'Poste P3, ailes sur bâtis rotatifs',
  Z3b: 'Contrôle QC2 de la structure', Z5a: 'Poste P5, préparation et masquage', Z5b: 'Cabine de peinture',
  Z5c: 'Local de mélange des peintures', Z5e: 'Sas des peintres', Z5t: 'Local technique de la cabine',
  Z6: 'Poste P6, jonction finale et contrôle QC3', Z7: 'Sortie de l’avion', Z6b: 'Préparation du moteur et magasin d’outillage',
  D: 'Parc des chariots', A: 'Allée principale', 'Dég.': 'Dégagement devant le parc des chariots',
  T1: 'Local du compresseur', T2: 'Tableau électrique général (TGBT)', T3: 'Local des déchets chimiques',
  B1: 'Vestiaires, sanitaires et infirmerie', B2: 'Bureaux et poste qualité'
};

// Fiche complète d'une zone (ou d'un équipement d'une zone)
export function zoneInfo(code, equipment = null) {
  const z = zoneByCode(code);
  const bal = DATA.bal;
  const stCode = ZONE_STATION[code];
  const st = stCode ? bal.stations.find(s => s.poste === stCode) : null;
  const tasks = (ZONE_TASKS[code] || []).map(id => bal.tasks.find(t => t.id === id)).filter(Boolean);
  const qc = DATA.zones.qc.find(q => (code === 'Z1a' && q.code === 'QC1') || (code === 'Z3b' && q.code === 'QC2') || (code === 'Z6' && q.code === 'QC3'));
  const dim = (v) => fr(v, v % 1 ? 1 : 0);
  return {
    code, title: equipment ? equipment : (SHORT_TITLE[code] || (z ? z.zone : code)), zone: z,
    subtitle: equipment && z ? (SHORT_TITLE[z.code] || z.zone) : (z ? nb(`${fr(z.surface)} m² · ${dim(z.L)} × ${dim(z.l)} m`) : ''),
    station: st, tasks, qc, safety: SAFETY[code] || ''
  };
}

export function familyColor(f) {
  return {
    logistique: '#6f9fc9', assemblage: '#7fae6e', peinture: '#d98a4e', qualite: '#d8bf5a',
    technique: '#9a9a9a', social: '#c9c6bd', circulation: '#4a4f55'
  }[f] || '#888';
}

// Étapes de la visite guidée (ordre du flux matière). Les sigles sont expliqués à leur première apparition.
export function tourSteps() {
  const b = DATA.bal; const st = (p) => b.stations.find(s => s.poste === p);
  const t = (id) => b.tasks.find(x => x.id === id);
  const pct = (p) => fr(st(p).charge_pct, 1);
  const slots = Math.round(b.hours_year / b.cycle);   // 1 920 h / 40 h = 48 pulses d'une semaine par an
  return [
    { title: 'Réception des kits', zone: 'Z1a', pos: [-9, 15, 2.6], target: [4, 15, 1.4],
      text: `Les kits Zenith CH 750 arrivent en conteneur de 40 pieds par la porte ouest de 12 m. Le premier contrôle qualité, appelé QC1, vérifie l'inventaire, les dimensions et les certificats de matière. Avec le kitting, cette tâche demande ${frAuto(t('T1').hh)} heures-homme, une heure-homme étant une heure de travail d'une personne.` },
    { title: 'Magasin des kits', zone: 'Z1b', pos: [8.6, 17.4, 2.6], target: [3, 25.5, 1.3],
      text: `Le magasin garde un stock tampon de 7 kits et de leurs moteurs, rangés dans 12 caisses de 4,3 m sur 2 racks de 3 niveaux. Ce stock absorbe les arrivées irrégulières par bateau. La ligne peut ainsi tenir sa cadence d'un avion par semaine, pour un objectif de ${b.target} avions par an, sur le principe d'une ligne pulsée : une fois par semaine, tous les avions avancent d'un poste.` },
    { title: 'Kitting et consommables', zone: 'Z1c', pos: [7.5, 11.2, 2.3], target: [3.5, 4.0, 0.9],
      text: `Le kitting consiste à préparer, pour un poste, un lot complet de rivets, de visserie et de consommables. Les pièces non conformes partent en quarantaine. Deux opérateurs polyvalents tiennent le kitting et l'empennage, avec une charge de ${pct('P1+P2')} %, soit la part du temps disponible que ce poste occupe.` },
    { title: 'Poste P2, empennage', zone: 'Z2', pos: [15.2, 11.6, 2.5], target: [10.5, 4.5, 0.9],
      text: `Le stabilisateur, la dérive et les gouvernes de l'empennage (la queue de l'avion) sont assemblés sur deux tables, ce qui demande ${frAuto(t('T2').hh)} heures-homme. Les riveteuses pneumatiques sont alimentées par le réseau d'air comprimé du hall.` },
    { title: 'Poste P3, ailes sur bâtis rotatifs', zone: 'Z3', pos: [17.5, 17.2, 3.0], target: [12, 24.8, 0.9],
      text: `Deux bâtis rotatifs portent l'aile gauche et l'aile droite. Les ailes reposent sur 5 bras de nervure : un berceau profilé épouse le dessous de l'aile, et un collier en U se referme sur le dessus. Une fois le collier verrouillé, l'aile ne peut pas tomber. Un réducteur irréversible permet de la retourner au volant avec un effort inférieur à 100 N. ${st('P3').ops} opérateurs y consacrent ${frAuto(st('P3').hh)} heures-homme par avion, pour une charge de ${pct('P3')} % : c'est le poste le plus chargé.` },
    { title: 'Poste P4, fuselage et systèmes', zone: 'Z4', pos: [25.5, 11.2, 2.8], target: [21, 4.8, 1.1],
      text: `La structure du fuselage est montée sur un bâti (${frAuto(t('T5').hh)} heures-homme), puis viennent le train d'atterrissage, les commandes de vol, le carburant et le câblage (${frAuto(t('T6').hh)} heures-homme). ${st('P4').ops} opérateurs tiennent ce poste, dont la charge est de ${pct('P4')} %.` },
    { title: 'Contrôle QC2 de la structure', zone: 'Z3b', pos: [27.6, 17.6, 2.3], target: [24.2, 23.8, 0.9],
      text: `Le deuxième contrôle qualité, QC2, inspecte la structure avant sa fermeture et avant la peinture. C'est aussi là que les ailes terminées attendent leur tour. Un contrôleur valide les sous-ensembles avant leur passage en cabine.` },
    { title: 'Poste P5, bloc peinture', zone: 'Z5b', pos: [33.4, 15.0, 1.9], target: [33.2, 26, 1.6],
      text: `Le bloc peinture est isolé du reste du hall par des cloisons REI 60, qui résistent au feu pendant 60 minutes. On y entre par une porte coupe-feu de 8 m côté allée. La préparation et le masquage se font devant la cabine de 8 × 5 m, classée ATEX zone 1 (risque d'explosion) et d'une puissance de 85 kW. Le local de mélange et ses 2 armoires, le sas des peintres et le local technique complètent le bloc, qui dispose de sa propre issue au nord. ${st('P5').ops} peintres y consacrent ${frAuto(st('P5').hh)} heures-homme par avion, pour une charge de ${pct('P5')} %.` },
    { title: 'Poste P6, jonction finale et contrôle QC3', zone: 'Z6', pos: [34.6, 19.0, 3.4], target: [40, 14, 1.2],
      text: `Dans la baie de 12 × 12 m, on installe le moteur Rotax 912 (le groupe moto-propulseur, ou GMP), on pose les ailes et l'empennage sur le fuselage, puis on monte l'avionique. Le contrôle final QC3 et la pesée-centrage sur 3 balances terminent le travail. ${st('P6').ops} opérateurs y consacrent ${frAuto(st('P6').hh)} heures-homme, pour une charge de ${pct('P6')} %.` },
    { title: 'Sortie et livraison', zone: 'Z7', pos: [64, 15.5, 3.0], target: [55.4, 25, 1.4],
      text: `L'avion sort par la porte est de 12 m vers l'aire extérieure de 10 × 10 m, où il passe le point fixe du moteur, le vol de réception et la remise du dossier à l'ANACIM, l'autorité de l'aviation civile du Sénégal. Au total, un avion demande ${fr(b.total_hh)} heures-homme. Chaque semaine, tous les avions avancent d'un poste : ce pulse dure ${fr(b.cycle)} heures d'ouverture, sous le rythme effectif de ${fr(b.takt_eff, 1)} h qu'impose l'objectif. Les ${slots} semaines d'activité donnent ainsi ${slots} créneaux par an : ${b.target} pour l'objectif et ${slots - b.target} de réserve.` }
  ].map(s => Object.assign(s, { text: nb(s.text) }));
}
