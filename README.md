# Le Stade

Une même foule, trois comportements collectifs que personne ne dirige :

1. **La ola**, un milieu excitable (Farkas, Helbing, Vicsek 2002) ;
2. **Les applaudissements** qui se synchronisent, se défont et se reforment (Néda et al. 2000) ;
3. **La sortie** : files à contresens dans une coursive, colmatage à une porte (Helbing et Molnár 1995 ;
   Helbing, Farkas, Vicsek 2000).

Chaque modèle tourne dans le navigateur, dans un stade en 3D d'environ 49 000 places, et chaque
phénomène est mesuré en direct et comparé à son papier. Projet de M2 SIIA, UBO Brest.

## Lancer

Node 20.9 ou plus récent.

```bash
npm install
```

```bash
npm run dev
```

Puis ouvrir http://localhost:3000. L'application s'ouvre sur la **Soirée** : `→` ou `Page suivante`
pour avancer (une télécommande de présentation fonctionne), `←` pour revenir, `A` pour l'enchaînement
automatique, `Espace` pour applaudir pendant l'étape 3.

Autres commandes :

```bash
npm run build
```

```bash
npm test
```

```bash
npm run typecheck
```

## Expériences (sans interface)

Les scripts utilisent exactement le code de la démo (`src/sim`, TypeScript pur) et écrivent des CSV
dans `data/` (paramètres en tête, lignes `# clé=valeur`) et des JSON dans `public/data/` (lus par
l'interface). Graines fixées : les chiffres se reproduisent à l'identique.

| Commande | Contenu | Durée mesurée (4 cœurs) |
|---|---|---|
| `npm run exp:ola` | lectures de R, calibrage du pas de temps, vitesse et largeur selon c et dt, masse critique P(N, c) avec 128 essais par point | 4 à 5 min |
| `npm run exp:applause` | seuils K_c par mode, stabilité de l'intégration, protocole du papier pour N = 70, 2 000 et 49 331, étude d'ablation des règles émergentes, régime local | 4 min |
| `npm run exp:crowd` | débit à la porte selon la vitesse désirée et la largeur, files selon la largeur du couloir, indicateur de files selon la densité | 7 min |

Résultats et écarts avec les papiers : [`docs/RESULTATS.md`](docs/RESULTATS.md).
Décisions prises pendant le projet : [`docs/DECISIONS.md`](docs/DECISIONS.md).

## Déploiement

**Vercel** : importer le dépôt dans Vercel, sans rien régler (Next.js détecté, aucune variable
d'environnement, aucun backend). Le site est un export statique (`output: "export"`).

**Hors ligne, le jour de la soutenance** : l'export statique tient dans le dossier `out/`.

```bash
npm run build
```

```bash
npx serve out
```

Les polices sont embarquées (paquets `@fontsource`), aucune ressource externe n'est chargée : la
démo fonctionne sans réseau une fois `out/` construit (par exemple sur une clé USB, avec `serve`
installé au préalable).

## Organisation du code

```
app/                 Next.js (App Router) ; page.tsx charge <StadiumApp /> en import dynamique, ssr: false
src/sim/             modèles, TypeScript pur : aucune dépendance à React, Three ou au DOM
  config.ts          tous les paramètres, chacun avec sa source (papier, page ou figure) ou « choix du projet »
  rng.ts             générateur pseudo-aléatoire à graine (sfc32)
  stadium.ts         géométrie des sièges, voisinages pondérés au format CSR
  ola.ts             modèle à n états (5 actifs, 5 réfractaires, déterministes)
  applause.ts        Kuramoto en champ moyen ou par secteurs avec délai du son ; règles émergentes
  crowd.ts           forces sociales (deux modèles), grille de hachage spatial, mesures de files
  metrics.ts         suivi de la vague, statistiques
src/render/          composants React Three Fiber (stade instancié, vue de dessus)
src/audio/           son des applaudissements (Web Audio, synthétisé)
src/ui/              interface : panneaux, graphiques, contrôleurs, mode Soirée
scripts/             expériences (tsx dans Node)
tests/               Vitest
reference/           prototype NetBioDyn2 de la ola (ola_stade.json)
docs/                décisions, résultats
```

Principes : états en tableaux typés ; simulation à pas fixe avec accumulateur, indépendante de la
fréquence d'affichage ; un seul `InstancedMesh` pour les spectateurs, mis à jour dans `useFrame`
sans état React par image.

## Dépendances et pourquoi

| Paquet | Rôle | Pourquoi celui-là |
|---|---|---|
| `next`, `react`, `react-dom` | application | imposés par le brief ; export statique |
| `three`, `@react-three/fiber` | rendu 3D | imposés par le brief |
| `@react-three/drei` | `OrbitControls` | rotation à la souris, sans réécrire les contrôles |
| `postprocessing`, `@react-three/postprocessing` | halo léger sur les spectateurs debout et les claquements | un seul effet (bloom), décision Q18 |
| `uplot` | graphiques en direct | environ 50 ko, rendu canvas, fait pour des séries mises à jour en continu ; les bibliothèques SVG redessinent trop lentement à 4 Hz |
| `@fontsource/barlow`, `@fontsource/barlow-semi-condensed` | polices | auto-hébergées : la démo marche hors ligne |
| `typescript` 5.9 (dev) | typage strict | version que Next 16 vérifie sans problème (TypeScript 7 est trop récent) |
| `vitest` (dev) | tests | rapide, sans configuration pour TypeScript |
| `tsx` (dev) | lancer les scripts d'expériences | exécute le TypeScript de `src/sim` directement dans Node |

Pas d'ESLint (TypeScript strict et les tests couvrent l'essentiel), pas de bibliothèque d'état
(un petit magasin avec `useSyncExternalStore`), pas de Web Worker : le module le plus lourd, les
applaudissements du stade entier, demande environ 2,2 ms par pas, soit environ 240 ms de calcul par
seconde réelle à ×1 (voir « Performances »). C'est le premier candidat à un Worker si une machine peine.

## Performances

Mesurées dans le conteneur de développement, **sans carte graphique** (Chromium sans GPU, rendu
logiciel) : ces chiffres sont des bornes basses, pas ceux d'un PC portable. Le compteur en bas à
droite de la vue donne les images par seconde et le temps de calcul de la simulation sur votre machine.

| Mesure | Valeur |
|---|---|
| Calcul de la ola, stade de 49 331 places | moins de 1 ms par image |
| Pas des applaudissements, 49 331 spectateurs (Node) | 2,2 ms par pas ; 110 pas par seconde réelle à ×1, soit environ 240 ms de calcul par seconde |
| Vue de la sortie, Chromium sans GPU | 32 à 49 images/s |
| Vue du stade 3D, Chromium sans GPU | moins de 1 image/s (rendu logiciel de 49 000 silhouettes) |

Le nombre de rangées (curseur de l'onglet Ola, de 6 à 70) règle la taille de la foule si votre machine
peine. Non vérifié : les images par seconde sur une vraie carte graphique.

## Sources

- I. Farkas, D. Helbing, T. Vicsek, « Mexican waves in an excitable medium », *Nature* 419, 131 (2002) ;
  [arXiv cond-mat/0210073](https://arxiv.org/abs/cond-mat/0210073).
- Z. Néda, E. Ravasz, Y. Brechet, T. Vicsek, A.-L. Barabási, « The sound of many hands clapping »,
  *Nature* 403, 849 (2000), [arXiv cond-mat/0003001](https://arxiv.org/abs/cond-mat/0003001) ;
  Z. Néda, E. Ravasz, T. Vicsek, Y. Brechet, A.-L. Barabási, « Physics of the rhythmic applause »,
  *Phys. Rev. E* 61, 6987 (2000), [arXiv cond-mat/0006423](https://arxiv.org/abs/cond-mat/0006423).
- D. Helbing, P. Molnár, « Social force model for pedestrian dynamics », *Phys. Rev. E* 51, 4282 (1995) ;
  [arXiv cond-mat/9805244](https://arxiv.org/abs/cond-mat/9805244).
- D. Helbing, I. Farkas, T. Vicsek, « Simulating dynamical features of escape panic », *Nature* 407,
  487 (2000) ; [arXiv cond-mat/0009448](https://arxiv.org/abs/cond-mat/0009448).
- Prototype NetBioDyn2 de la ola : `reference/ola_stade.json`.
