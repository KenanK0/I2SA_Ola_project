# La ola

**49 331 spectateurs simulés un par un. Aucun ne sait ce qu'est une ola. Pourtant, quand un bloc de
tribune se lève sur un « 3, 2, 1 », la vague part, fait le tour du stade à 12 m/s, s'use et finit
par mourir.**

Chaque spectateur suit une règle simple : il regarde la vague arriver et se lève si assez de ses
voisins sont debout. Aucune ligne du code ne dit « faites une vague », ni à quelle vitesse aller.
La vitesse, la largeur, la forme du front et la masse critique émergent des individus, et chacune est
mesurée puis confrontée au papier de Farkas, Helbing et Vicsek (*Nature*, 2002).

L'application tourne entièrement dans le navigateur, sans serveur, dans un stade en 3D que l'on peut
regarder d'en haut ou depuis un siège.

---

## Contexte

Projet réalisé dans le cadre du **M2 SIIA de l'Université de Bretagne Occidentale (Brest)**, pour un
cours sur les **systèmes émergents** : des règles locales simples qui produisent une structure globale
que personne n'a programmée.

La ola est un exemple de **milieu excitable**, la même famille que la propagation d'un feu de forêt ou
de l'influx électrique dans le cœur. Chaque élément peut être excité par ses voisins, passe par une
phase active, puis une phase réfractaire pendant laquelle il ne peut pas être réexcité. Cette phase
réfractaire empêche la vague de repartir en arrière.

Le cours utilise la plateforme multi-agents **NetBioDyn2**. Un premier prototype y a été construit
(`reference/ola_stade.json`) et a orienté ce projet :

- un modèle à trois états avec des probabilités de transition constantes rendait le stade chaotique :
  la durée de chaque état suit alors une loi exponentielle, certains spectateurs se rasseyaient trop
  vite et se relevaient derrière la vague. Avec cinq étapes actives et cinq étapes de récupération
  déterministes, la vague devient propre ;
- dans NetBioDyn2, l'influence des voisins passait par un champ de diffusion qui écrasait au lieu
  d'additionner, ce qui masquait l'effet de masse critique. Ici, l'influence est une somme pondérée,
  et la masse critique apparaît.

Une première version web montrait aussi les applaudissements rythmés et la sortie du stade. Cette
version se concentre sur la ola, pour la faire mieux : un départ réaliste, un mouvement continu, une
vue depuis les tribunes. L'ancienne version reste dans l'historique git.

---

## Le modèle

### La règle de chaque spectateur (Farkas et al. 2002)

Un spectateur est dans l'un de ces états :

- **assis, prêt** : il regarde autour de lui ;
- **debout** : 5 étapes, pendant lesquelles il se lève, lève les bras et se rassoit ;
- **rassis, pas encore prêt** : 5 étapes pendant lesquelles il ne peut pas se relever.

Assis et prêt, il calcule la part pondérée de ses voisins qui sont debout. Si elle dépasse son seuil
personnel (tiré autour de 25 %), il se lève. Le poids d'un voisin décroît avec la distance, et les
voisins situés du côté d'où vient la vague comptent deux fois plus (anisotropie w0 = 0,5 du papier),
ce qui donne un sens de rotation préféré.

### Ce qui a changé pour que la vague ressemble à une vraie

Dans la première version, la vague partait d'un petit disque de 30 personnes et s'étendait en
demi-cercle : un **arc**, encore visible une dizaine de secondes plus tard. C'est ce que prédit le
modèle du papier pour un petit groupe, mais pas ce que l'on voit dans un stade. Quatre ajouts, chacun
mesuré et désactivable :

1. **Un vrai lancement.** Un bloc de tribune, 6 sièges de large sur toute la hauteur, se lève après un
   compte à rebours « 3, 2, 1 », chacun avec un léger retard. Le front est droit dès le départ.
2. **On regarde la vague arriver.** Pour voir la vague, on tourne la tête vers le côté : on voit alors
   toute la colonne voisine, pas seulement ses voisins de rangée. Le voisinage devient une ellipse,
   deux fois plus étendue en travers des rangées qu'en long. Même lancée par un petit groupe, la
   vague couvre toute la hauteur de la tribune en 2 s au lieu de 4, et son front reste presque
   droit dans les virages (incliné d'environ 20° après 15 s, contre près de 50° avec le modèle du papier).
3. **Tout le monde ne participe pas.** 5 % des spectateurs restent assis quoi qu'il arrive : la vague
   a des trous, comme en vrai.
4. **La fatigue.** Chaque passage rend un spectateur un peu plus difficile à lever. La vague ralentit,
   s'amincit et meurt après 3 tours (8 essais sur 8), au lieu de tourner indéfiniment.

Le rendu est continu : le modèle avance par pas de 0,14 s, mais chaque spectateur a son propre temps
de réaction et son amplitude (certains ne se lèvent qu'à moitié), et sa pose est calculée à chaque
image. Ces détails de rendu ne changent rien au modèle.

### Ce qui émerge, et les mesures

`npm run exp:ola` (CSV dans `data/`, détail dans [`docs/RESULTATS.md`](docs/RESULTATS.md)) :

| | Mesuré | Papier |
|---|---|---|
| Vitesse | 20 sièges/s (pas de temps calibré) | environ 20 sièges/s (12 m/s) |
| Largeur | 12,4 sièges, soit 7,4 m | 6 à 12 m, environ 15 sièges |
| Forme | front droit dès le départ (écart à une droite inférieur à un siège) | « close to linear shape » |
| Masse critique sur notre stade (50 % de réussite) | 23,5 initiateurs | entre 20 et 40 (lecture de la fig. 1c) |
| Durée de vie avec fatigue | 3 tours, environ 3 minutes | non mesurée dans le papier |

Avec le modèle du papier tel quel, la vague atteint 20,0 sièges/s et 14,8 sièges de large, mais la
masse critique tombe à 9,7 initiateurs sur notre stade (12,4 sur la tribune du papier), en dessous de la
fourchette du papier. La perception
latérale la ramène dans la fourchette du papier : chacun voit plus de voisins assis, il faut un groupe
plus grand pour l'entraîner.

---

## Utiliser la démo

- **Lancer une ola** (ou touche `L`) : un bloc de la tribune d'en face se lève après le compte à rebours.
  Cliquer sur une tribune y lance la vague.
- **Vue d'ensemble** ou **Dans la tribune** (touche `C`) : la seconde place la caméra sur un siège, à
  hauteur d'yeux. On voit la vague arriver par le côté, et on se lève avec ses voisins. Glisser pour
  tourner la tête ; « Changer de place » pour choisir un autre siège.
- **Panneau Foule** : bloc de tribune ou petit groupe (le protocole du papier), sens de rotation, ce
  que chacun regarde (la vague qui arrive, ou ses voisins proches comme dans le papier), participation,
  fatigue, seuil. « Les états du modèle » remplace les tenues par les couleurs repos, debout, réfractaire.
- **Panneau Mesures** : vitesse, largeur, nombre de spectateurs debout et fatigue en direct, avec les
  valeurs du papier en pointillés ; la courbe de masse critique P(N, c).
- En haut : pause (`Espace`), tout rasseoir, vitesse ×1, ×2 ou ×4.

---

## Lancer le projet

Node 20.9 ou plus récent.

```bash
npm install
```

```bash
npm run dev
```

Puis ouvrir http://localhost:3000.

```bash
npm test
```

```bash
npm run build
```

### Expériences sans interface

`npm run exp:ola` utilise exactement le code de la démo (`src/sim`, TypeScript pur). Il écrit des CSV
dans `data/` (paramètres en tête de fichier) et `public/data/ola.json` (lu par l'interface). Les graines
sont fixées : les chiffres se reproduisent à l'identique. Durée mesurée : 8 minutes sur 4 cœurs.

| Section | Fichier |
|---|---|
| Rayon d'interaction : 3 sièges ou 3 mètres | `ola_lectures_R.csv` |
| Vitesse et largeur selon le seuil et le pas de temps | `ola_vitesse_largeur.csv` |
| Calibrage du pas de temps (modèle du papier) | `ola_calibrage.csv` |
| Masse critique P(N, c), 128 essais par point | `ola_masse_critique.csv` |
| Forme du front au départ | `ola_forme_front.csv` |
| Calibrage de la version réaliste | `ola_calibrage_reel.csv` |
| Fatigue : durée de vie de la vague | `ola_fatigue.csv` |

### Déploiement

**Vercel** : importer le dépôt sur https://vercel.com/new, sans rien régler. Next.js est détecté, il n'y
a ni variable d'environnement ni backend : le site est un export statique.

**Hors ligne**, par exemple le jour d'une soutenance sans réseau : `npm run build` produit le dossier
`out/`, que l'on sert avec `npx serve out`. Les polices sont embarquées, aucune ressource externe n'est
chargée.

---

## Organisation du code

```
app/                 Next.js (App Router) ; la page charge l'application côté client uniquement
src/sim/             le modèle, en TypeScript pur (aucune dépendance à React, Three ou au DOM)
  config.ts          tous les paramètres, chacun avec sa source (papier, figure) ou « choix du projet »
  rng.ts             générateur pseudo-aléatoire à graine
  stadium.ts         géométrie des sièges, voisinages pondérés précalculés (format CSR)
  ola.ts             la ola : états, participation, fatigue, lancement en bloc
  metrics.ts         suivi de la vague (vitesse, largeur, tours), statistiques
src/render/          rendu 3D (React Three Fiber) : stade, projecteurs, spectateurs instanciés, caméras
src/ui/              interface : panneau, graphiques, contrôleur de la ola, moteur à pas fixe
scripts/             expériences (exécutées avec tsx dans Node)
tests/               tests Vitest
reference/           prototype NetBioDyn2 de la ola
docs/                résultats et décisions du projet
```

Les états sont stockés dans des tableaux typés ; seuls les voisins des spectateurs debout sont
réévalués à chaque pas ; la simulation avance à pas fixe, indépendamment de la fréquence d'affichage ;
les 49 331 spectateurs sont dessinés en un seul appel (instanciation) : deux nombres par personne
(hauteur du corps, bras), recalculés à chaque image, suffisent au shader pour poser la silhouette.

### Dépendances

| Paquet | Rôle | Pourquoi |
|---|---|---|
| `next`, `react`, `react-dom` | application | imposés par le cahier des charges ; export statique |
| `three`, `@react-three/fiber` | rendu 3D | imposés par le cahier des charges |
| `@react-three/drei` | rotation à la souris | contrôles de caméra prêts à l'emploi |
| `postprocessing`, `@react-three/postprocessing` | halo des projecteurs | un seul effet |
| `uplot` | graphiques en direct | environ 50 ko, rendu canvas, fait pour des séries mises à jour en continu |
| `@fontsource/barlow`, `@fontsource/barlow-semi-condensed` | polices | embarquées, la démo marche hors ligne |
| `typescript` 5.9, `vitest`, `tsx` (développement) | typage strict, tests, scripts | légers, sans configuration lourde |

### Performances

Mesurées dans un conteneur **sans carte graphique** (rendu logiciel) ; ce sont des bornes basses. Le
compteur en bas à droite de la vue donne les vrais chiffres sur votre machine.

| Mesure | Valeur |
|---|---|
| Calcul des voisinages au chargement (perception latérale, 7 millions de liens) | 3,7 à 4,1 s (Node, 3 mesures) |
| Calcul de la ola pendant une vague | 0,4 ms par pas (Node, 200 pas), pour 7 pas par seconde à vitesse ×1 |

Les images par seconde sur une vraie carte graphique n'ont pas été mesurées.

---

## Méthode et honnêteté des résultats

- **Chaque paramètre est sourcé** dans `src/sim/config.ts` : soit une valeur lue dans le papier (avec la
  figure ou la page), soit un « choix du projet » explicitement marqué comme tel. Les ajouts de cette
  version (perception, participation, fatigue, lancement) sont tous des choix du projet.
- **Chaque écart avec le papier est écrit**, y compris ceux que les ajouts ne corrigent pas.
- **Les décisions** sont listées dans [`docs/DECISIONS.md`](docs/DECISIONS.md).
- Le projet a été développé avec l'aide de **Claude Code** (l'usage de l'IA était autorisé) ; le papier a
  été relu pour vérifier chaque valeur utilisée.

---

## Sources

- I. Farkas, D. Helbing, T. Vicsek, « Mexican waves in an excitable medium », *Nature* 419, 131 (2002) ;
  [arXiv cond-mat/0210073](https://arxiv.org/abs/cond-mat/0210073).
- Prototype NetBioDyn2 de la ola : [`reference/ola_stade.json`](reference/ola_stade.json).
