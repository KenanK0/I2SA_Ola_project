# Le Stade

**Une foule de 49 000 spectateurs simulés, et trois comportements collectifs que personne ne dirige :
la ola, les applaudissements rythmés, la sortie.**

Chaque spectateur suit quelques règles simples et ne regarde que ses voisins. Aucune ligne du code ne
dit « faites une vague », « applaudissez ensemble » ou « marchez en files ». Pourtant la vague fait le
tour du stade à vitesse constante, les applaudissements se calent puis se défont, et les piétons qui se
croisent se rangent en files. Chaque phénomène est mesuré en direct et confronté au papier scientifique
qui l'a décrit.

L'application tourne entièrement dans le navigateur, sans serveur, dans un stade en 3D.

---

## Contexte

Ce projet a été réalisé dans le cadre du **M2 SIIA de l'Université de Bretagne Occidentale (Brest)**, pour
un cours sur les **systèmes émergents** : des règles locales simples qui produisent une structure globale
que personne n'a programmée.

Les sujets classiques de ce cours sont les fourmis ou les abeilles. L'idée ici était de prendre un objet
que tout le monde connaît, le stade, et d'y montrer **trois familles de phénomènes émergents** avec **une
même population** :

| Famille | Phénomène | Papier de référence |
|---|---|---|
| Milieu excitable | la ola | Farkas, Helbing, Vicsek, *Nature* 2002 |
| Synchronisation | les applaudissements rythmés | Néda, Ravasz, Vicsek, Brechet, Barabási, *Nature* et *Phys. Rev. E* 2000 |
| Flux auto-organisés | files dans une coursive, colmatage à une porte | Helbing et Molnár, *Phys. Rev. E* 1995 ; Helbing, Farkas, Vicsek, *Nature* 2000 |

Le cours utilise la plateforme multi-agents **NetBioDyn2**. Un premier prototype de la ola y a été construit
(`reference/ola_stade.json`) et a orienté ce projet :

- un modèle à trois états avec des probabilités de transition constantes rendait le stade chaotique : la
  durée de chaque état suit alors une loi exponentielle, certains spectateurs se rasseyaient trop vite et se
  relevaient derrière la vague. Avec cinq étapes actives et cinq étapes de récupération, la vague devient
  propre ;
- pour qu'une vague parte dans un seul sens, il suffit de mettre « en récupération » les sièges juste
  derrière les initiateurs ;
- dans NetBioDyn2, l'influence des voisins passait par un champ de diffusion qui écrasait au lieu
  d'additionner, ce qui masquait l'effet de masse critique. Ici, l'influence est une somme pondérée des
  voisins, et la masse critique apparaît.

Le projet est ensuite passé à une application web (Next.js, TypeScript, Three.js), pour avoir un vrai stade
en 3D, du son, des graphiques en direct, et des scripts d'expériences qui utilisent exactement le même code
que la démo.

---

## Les trois phénomènes

### 1. La ola, un milieu excitable

**Ce que l'on voit.** Un groupe de spectateurs se lève ; la vague part, s'étend à toute la hauteur de la
tribune, prend une forme régulière et fait le tour du stade.

**La règle de chaque spectateur.** Il est soit assis et prêt, soit debout (5 étapes), soit rassis mais pas
encore prêt à se relever (5 étapes). Assis et prêt, il regarde ses voisins à moins de 3 m : si la part
pondérée de voisins debout dépasse son seuil personnel (environ 25 %), il se lève. Les voisins de droite
comptent deux fois plus que ceux de gauche, ce qui donne un sens de rotation préféré (horaire, comme dans
les stades filmés).

**Ce qui émerge.** Une onde de vitesse et de largeur constantes, que personne n'a fixées, et une
**masse critique** : en dessous d'une dizaine d'initiateurs, rien ne se passe ; au-dessus, la vague part
presque à coup sûr.

**Mesures** (`npm run exp:ola`) :

| | Mesuré | Papier |
|---|---|---|
| Vitesse | 20,0 sièges/s | environ 20 sièges/s (12 m/s) |
| Largeur | 14,8 sièges | environ 15 sièges (6 à 12 m) |
| Initiateurs pour 50 % de réussite (tribune de 80 rangées, c = 0,25 à 0,30) | 12 à 17 | entre 20 et 40 (lecture de la fig. 1c) |

La transition est brutale, comme dans le papier, mais la masse critique mesurée est environ deux fois plus
basse. Le papier ne donne pas la formule exacte des poids (reconstruite ici) ni l'unité du rayon
d'interaction (« R=3 ») : seule la lecture « 3 mètres » reproduit à la fois la vitesse et la largeur.

### 2. Les applaudissements, une synchronisation

**Ce que l'on voit et entend.** Après un spectacle, chacun applaudit à son rythme : le stade scintille, le
son est un bruissement continu. Puis le rythme se cale : tout le stade clignote ensemble et le son devient
martelé. Puis il se défait.

**La règle de chaque spectateur.** Chacun a son tempo naturel et l'ajuste un peu vers le rythme qu'il
entend (modèle de Kuramoto). Il a deux façons d'applaudir : vite et de façon dispersée (mode I), ou deux
fois plus lentement avec des tempos plus proches les uns des autres (mode II).

**Ce qui émerge.** En mode rapide, les tempos sont trop dispersés et la foule ne se synchronise pas. En
mode lent, la dispersion baisse sous un seuil et la synchronie apparaît. Mais le bruit baisse aussi : les
spectateurs accélèrent pour faire plus de bruit, la dispersion remonte, et le rythme se perd. C'est la
frustration décrite par Néda et al.

**Mesures** (`npm run exp:applause`) :

- **Seuils de couplage** retrouvés numériquement : 1,46 en mode I et 0,61 en mode II, contre 1,45 et 0,58
  pour la théorie de Kuramoto. Le couplage du papier (K = 0,8) tombe bien entre les deux.
- **Protocole du papier** (périodes doublées à 21 s) : reproduit pour 70 personnes (synchronie jusqu'à
  0,55). Sur le stade entier, la synchronie a beaucoup moins le temps de s'installer : plus la foule est
  grande, plus elle part de loin. C'est cohérent avec la remarque du papier sur les grands concerts en plein air.
- **Bascule émergente** : la règle naïve (chacun passe en mode lent au hasard, puis accélère s'il trouve que
  le bruit manque) **ne synchronise jamais le stade**. Une étude d'ablation montre qu'il faut trois
  ingrédients ensemble : imiter le mode de ses voisins, garder le rythme lent un moment avant de juger le
  bruit, et revenir au rythme lent quand le bruit suffit. On obtient alors synchronie, désordre,
  synchronie, puis la fin des applaudissements.

Deux régimes sont proposés : « salle de concert » (tout le monde entend tout le monde, comme dans le papier)
et « stade réel » (on entend surtout ses voisins, avec le retard du son, jusqu'à 0,7 s d'un bout à l'autre).

### 3. La sortie, des flux auto-organisés

Deux scènes vues de dessus, avec une sous-population du stade dans la géométrie des papiers.

**La coursive à la mi-temps.** Deux flux se croisent dans un couloir. Chaque piéton veut avancer et évite
ceux qu'il voit arriver en face (forces sociales de Helbing et Molnár). Sans que personne ne le décide, les
piétons qui vont dans le même sens se rangent en files.

**Le vomitoire en fin de match.** Deux cents personnes pressées visent une porte d'un mètre. Les épaules se
coincent, des arches se forment et bouchent la porte, qui lâche par à-coups (modèle de Helbing, Farkas et
Vicsek). La teinte de chaque personne s'éclaircit avec la force de contact qu'elle subit.

**Mesures** (`npm run exp:crowd`) :

- **« Plus vite, c'est plus lent »** : le débit à la porte croît jusqu'à une vitesse désirée d'environ
  2 m/s (1,43 personne/s), puis baisse quand la foule pousse davantage. L'effet est très net à 0,8 m de
  large : 0,69 personne/s pour une foule calme, 0,45 pour une foule pressée.
- Débit de référence : 0,88 personne/s à 0,8 m/s pour une porte de 1 m, contre 0,73 dans le papier.
- **Files** : l'indicateur de files (part des voisins de même bande qui vont dans le même sens, 0,5 pour un
  mélange au hasard) monte à 0,58 à 0,64.

Deux écarts sont documentés :

- **Pas d'anticipation.** Avec la valeur de 2 s donnée par le papier pour le pas d'anticipation, aucune
  file ne se forme. Il faut 0,5 s, soit une enjambée, ce que le texte du papier décrit par ailleurs.
- **Densité.** Les files sont les plus nettes à faible densité, alors que le papier les voit apparaître
  au-dessus d'une densité critique.

Tous les chiffres, tableaux et écarts sont détaillés dans [`docs/RESULTATS.md`](docs/RESULTATS.md).

---

## Utiliser la démo

L'application s'ouvre sur la **Soirée**, le mode de présentation : quatre étapes enchaînées (arrivée, ola,
applaudissements, sortie) avec une frise en bas de l'écran.

| Touche | Action |
|---|---|
| `→` ou `Page suivante` | étape suivante (une télécommande de présentation fonctionne) |
| `←` ou `Page précédente` | étape précédente |
| `A` | enchaînement automatique |
| `Espace` | applaudir avec le stade (étape des applaudissements) |

L'arrivée est une animation de remplissage, pas un modèle. Pendant les applaudissements de la Soirée, un
« meneur de tribune » frappe le rythme lent avec le poids de 10 % de la foule, ce qui est annoncé à l'écran
et désactivable. C'est un forçage extérieur, ajouté pour que la synchronie apparaisse dans la durée d'une
présentation.

Les autres onglets permettent d'explorer chaque modèle :

- **Ola** : cliquer sur une tribune lance une vague avec les N spectateurs les plus proches. Les curseurs
  règlent N, le départ (dans un seul sens ou libre), le seuil, le rayon et le nombre de rangées. Le bouton
  « Voir la masse critique » affiche la courbe P(N, c) précalculée.
- **Applaudissements** : activer le son, puis la barre espace fait applaudir avec la foule (poids réglable).
  On peut choisir le scénario (émergent, hypothèse naïve, protocole du papier), le couplage (salle ou stade)
  et le rapport des dispersions.
- **Sortie** : choisir la coursive ou le vomitoire ; régler la largeur de la porte, la vitesse désirée, le
  nombre de personnes, la largeur et la densité du couloir.

En haut : lecture et pause, réinitialisation, vitesse ×1, ×2 ou ×4, et la graine aléatoire (même graine,
même simulation). En bas de chaque vue : trois graphiques en direct. Ce que l'œil voit dans le stade, les
graphiques le montrent en chiffres.

Les couleurs sont réservées aux spectateurs : ambre pour l'activité (debout, mode rapide, sens vers la
droite), bleu pour le calme (mode lent, sens vers la gauche).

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

Les scripts utilisent exactement le code de la démo (`src/sim`, TypeScript pur) et écrivent des CSV dans
`data/` (paramètres en tête de fichier) et des JSON dans `public/data/` (lus par l'interface). Les graines
sont fixées : les chiffres se reproduisent à l'identique.

| Commande | Contenu | Durée mesurée (4 cœurs) |
|---|---|---|
| `npm run exp:ola` | rayon d'interaction, calibrage du pas de temps, vitesse et largeur, masse critique P(N, c) avec 128 essais par point | 4 à 5 min |
| `npm run exp:applause` | seuils de couplage, stabilité de l'intégration, protocole du papier pour 70, 2 000 et 49 331 personnes, étude d'ablation, régime local | 4 min |
| `npm run exp:crowd` | débit selon la vitesse désirée et la largeur de porte, files selon la largeur du couloir et la densité | 7 à 8 min |

### Déploiement

**Vercel** : importer le dépôt sur https://vercel.com/new, sans rien régler. Next.js est détecté, il n'y a
ni variable d'environnement ni backend : le site est un export statique.

**Hors ligne**, par exemple le jour d'une soutenance sans réseau : `npm run build` produit le dossier
`out/`, que l'on sert avec `npx serve out`. Les polices sont embarquées, aucune ressource externe n'est
chargée.

---

## Organisation du code

```
app/                 Next.js (App Router) ; la page charge l'application côté client uniquement
src/sim/             les modèles, en TypeScript pur (aucune dépendance à React, Three ou au DOM)
  config.ts          tous les paramètres, chacun avec sa source (papier, page ou figure) ou « choix du projet »
  rng.ts             générateur pseudo-aléatoire à graine
  stadium.ts         géométrie des sièges, voisinages pondérés précalculés (format CSR)
  ola.ts             la ola (5 états actifs, 5 états de récupération, déterministes)
  applause.ts        les applaudissements (Kuramoto, champ moyen ou secteurs avec délai du son)
  crowd.ts           la sortie (deux modèles de forces sociales, grille de hachage spatial, mesures)
  metrics.ts         suivi de la vague, statistiques
src/render/          rendu 3D (React Three Fiber) : stade, spectateurs instanciés, vue de dessus
src/audio/           son des applaudissements, synthétisé avec la Web Audio API
src/ui/              interface : panneaux, graphiques, contrôleurs, mode Soirée
scripts/             expériences (exécutées avec tsx dans Node)
tests/               tests Vitest
reference/           prototype NetBioDyn2 de la ola
docs/                résultats et décisions du projet
```

Quelques principes : les états des agents sont stockés dans des tableaux typés ; la simulation avance à
pas fixe, indépendamment de la fréquence d'affichage ; les 49 000 spectateurs sont dessinés en un seul
appel (instanciation), mis à jour à chaque image sans passer par l'état React.

### Dépendances

| Paquet | Rôle | Pourquoi |
|---|---|---|
| `next`, `react`, `react-dom` | application | imposés par le cahier des charges ; export statique |
| `three`, `@react-three/fiber` | rendu 3D | imposés par le cahier des charges |
| `@react-three/drei` | rotation à la souris | contrôles de caméra prêts à l'emploi |
| `postprocessing`, `@react-three/postprocessing` | léger halo sur les spectateurs debout et les claquements | un seul effet |
| `uplot` | graphiques en direct | environ 50 ko, rendu canvas, fait pour des séries mises à jour en continu |
| `@fontsource/barlow`, `@fontsource/barlow-semi-condensed` | polices | embarquées, la démo marche hors ligne |
| `typescript` 5.9, `vitest`, `tsx` (développement) | typage strict, tests, scripts | légers, sans configuration lourde |

### Performances

Mesurées dans un conteneur **sans carte graphique** (rendu logiciel) ; ce sont des bornes basses. Le
compteur en bas à droite de la vue donne les vrais chiffres sur votre machine.

| Mesure | Valeur |
|---|---|
| Calcul de la ola sur le stade entier | moins de 1 ms par image |
| Calcul des applaudissements, 49 331 spectateurs | 2,2 ms par pas, environ 240 ms par seconde réelle |
| Vue de la sortie | 32 à 49 images/s |
| Vue du stade 3D | moins de 1 image/s en rendu logiciel |

Si une machine peine, le curseur « Rangées » de l'onglet Ola réduit la taille de la foule. Les images par
seconde sur une vraie carte graphique n'ont pas été mesurées.

---

## Méthode et honnêteté des résultats

- **Chaque paramètre est sourcé** dans `src/sim/config.ts` : soit une valeur lue dans un papier (avec la
  page ou la figure), soit un « choix du projet » explicitement marqué comme tel.
- **Chaque écart avec les papiers est écrit**, même quand le résultat est négatif (la règle naïve des
  applaudissements ne marche pas ; le comptage des files ne prouve rien à lui seul).
- **Les décisions** prises en cours de route (lecture des papiers, choix de mesure, ajouts aux règles) sont
  listées dans [`docs/DECISIONS.md`](docs/DECISIONS.md).
- Le projet a été développé avec l'aide de **Claude Code** (l'usage de l'IA était autorisé), à partir d'un
  cahier des charges détaillé ; les papiers ont été relus pour vérifier chaque valeur utilisée.

---

## Sources

- I. Farkas, D. Helbing, T. Vicsek, « Mexican waves in an excitable medium », *Nature* 419, 131 (2002) ;
  [arXiv cond-mat/0210073](https://arxiv.org/abs/cond-mat/0210073).
- Z. Néda, E. Ravasz, Y. Brechet, T. Vicsek, A.-L. Barabási, « The sound of many hands clapping »,
  *Nature* 403, 849 (2000) ; [arXiv cond-mat/0003001](https://arxiv.org/abs/cond-mat/0003001).
- Z. Néda, E. Ravasz, T. Vicsek, Y. Brechet, A.-L. Barabási, « Physics of the rhythmic applause »,
  *Phys. Rev. E* 61, 6987 (2000) ; [arXiv cond-mat/0006423](https://arxiv.org/abs/cond-mat/0006423).
- D. Helbing, P. Molnár, « Social force model for pedestrian dynamics », *Phys. Rev. E* 51, 4282 (1995) ;
  [arXiv cond-mat/9805244](https://arxiv.org/abs/cond-mat/9805244).
- D. Helbing, I. Farkas, T. Vicsek, « Simulating dynamical features of escape panic », *Nature* 407, 487
  (2000) ; [arXiv cond-mat/0009448](https://arxiv.org/abs/cond-mat/0009448).
- Prototype NetBioDyn2 de la ola : [`reference/ola_stade.json`](reference/ola_stade.json).
