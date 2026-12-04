# Visite 3D de l'unité d'assemblage d'avions ultralégers de Diass

Visite interactive, dans le navigateur, de l'usine d'assemblage d'avions légers (catégorie réglementaire ULM) étudiée par l'Équipe Fafalnaaw, dans la Zone économique spéciale de Diass (Sénégal). Le hall mesure 50 × 30 × 8 m et assemble le Zenith STOL CH 750 sur une ligne pulsée d'un avion par semaine, avec 23 personnes (15 opérateurs directs et 8 indirects). La capacité nominale est de 40 avions par an.

Site en ligne : <https://tahiboutall.github.io/visite-3d-usine-ulm-diass/>

## Utiliser la visite

| Mode | Commandes |
| --- | --- |
| Visite libre (1re personne, yeux à 1,7 m, collisions) | ZQSD, WASD ou flèches, souris (cliquer pour capturer), Maj pour marcher vite, clic ou E pour ouvrir la fiche visée |
| Vue d'ensemble (orbitale, toiture masquée) | glisser, molette, survol pour le nom, clic pour la fiche |
| Visite guidée | 10 étapes dans l'ordre du flux : réception, magasin, kitting, empennage, ailes, fuselage, contrôle QC2, peinture, jonction, sortie ; flèches gauche et droite, barre d'espace pour la pause, pastilles pour aller directement à une étape. Les transitions passent par les grandes portes, sans traverser les murs |
| Mobile | joystick virtuel à gauche, glisser pour regarder, toucher pour la fiche ; le bouton **Options** regroupe la toiture et la qualité |

Raccourcis : `1`, `2`, `3` pour les modes, `T` pour la toiture, `H` pour l'aide (avec la liste des sigles), `Échap` pour fermer l'aide puis la fiche. Le bouton **Qualité** choisit entre un mode bas (léger, par défaut sur mobile) et un mode haut (par défaut sur ordinateur : ombres fines, occlusion ambiante, halo lumineux, anticrénelage). En qualité haute, le coût du rendu s'adapte à la carte graphique (résolution, anticrénelage, échantillons d'occlusion) ; la qualité basse n'est choisie automatiquement que si l'image reste saccadée. Sur écran tactile, la visite guidée se parcourt aussi en glissant le doigt vers la gauche ou la droite.

Pour économiser l'énergie, la vue d'accueil, et sur mobile la vue immobile, sont dessinées à 30 images par seconde ; rien n'est dessiné quand l'onglet est caché.

`index.html?tour=auto` lance une visite automatique en boucle, sans interface hormis les sous-titres.

## Fonctionnement hors ligne

Après une première visite en ligne, le site se précharge dans le navigateur (service worker) et fonctionne sans connexion. Un indicateur « Disponible hors ligne » apparaît à la fin du précache, et le site peut être installé comme application. Three.js est fourni dans `vendor/`, sans CDN.

## Lancer en local

Les modules ES et les fichiers JSON doivent être servis en HTTP (le double-clic sur `index.html` ne fonctionne pas).

```bash
python -m http.server 8765
```

Ouvrez ensuite <http://localhost:8765>. Pour publier, servez ce dossier tel quel (GitHub Pages ou tout hébergeur statique) ; les chemins sont relatifs.

Après toute modification d'un fichier du site, régénérez le service worker (liste des fichiers et version du cache) : `python tools/build_sw.py`, lancé depuis ce dossier.

Les textures procédurales les plus coûteuses (sol du hall, tôles, béton, tissus) sont pré-calculées en images WebP dans `assets/tex/`, que la visite lit au lieu de les recalculer. Après une modification de `js/textures.js`, `js/textures_details.js` ou du plan masse, relancez `python tools/bake_textures.py` (module Python `playwright`, avec Edge ou Chrome), puis `python tools/build_sw.py`. Si une image manque, la texture est générée dans le navigateur.

## Contenu

- `index.html`, `css/`, `js/` : interface et scène 3D procédurale (Three.js 0.170.0).
- `assets/data/` : plan masse et équilibrage de ligne (zones, équipements, postes, charges).
- `assets/mesh/` : bâti d'aile au format binaire compact (`tools/convert_mesh.py` convertit un maillage JSON).
- `assets/tex/` : textures pré-calculées (`tools/bake_textures.py`).
- `assets/personnages/` : personnage riggé facultatif, avec repli procédural.
- `vendor/`, `icons/`, `captures/`, `sw.js`, `manifest.webmanifest`.

## Crédits et licences

- Étude et visite : Équipe Fafalnaaw.
- Moteur 3D : Three.js, licence MIT (`vendor/three/LICENSE`).
- Personnage : Quaternius, CC0 (détails dans `assets/personnages/CREDITS.md`).
- Zenith STOL CH 750 est un modèle de Zenith Aircraft Company. Les immatriculations 6V-FAL et 6V-FAK sont fictives, et le modèle 3D de l'avion est simplifié.
- Aucune licence d'utilisation n'est déclarée pour le contenu du projet : tous droits réservés à l'équipe, sauf accord.
