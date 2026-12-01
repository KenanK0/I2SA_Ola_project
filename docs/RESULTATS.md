# Résultats et écarts avec le papier

Chiffres produits par `npm run exp:ola` (8 minutes sur 4 cœurs). Les CSV sont dans `data/`, avec les
paramètres en tête de chaque fichier. Les graines sont fixées : les chiffres se reproduisent à l'identique.

La première partie porte sur le modèle de Farkas, Helbing et Vicsek (2002) tel quel. La seconde porte sur
les ajouts de cette version : lancement en bloc, perception tournée vers la vague, participation, fatigue.

## 1. Le modèle du papier

### Rayon d'interaction : 3 sièges ou 3 mètres ?

La légende de la fig. 1 donne « R=3 » sans unité. Mesures en régime établi, départ dans un seul
sens, c = 0,25 (`data/ola_calibrage.csv`) :

| Disposition | R | Sièges par pas | Largeur (sièges) | dt pour 20 sièges/s |
|---|---|---|---|---|
| Tribune du papier (80 rangées) | 3 sièges | 1,62 | 20,5 | 0,081 s |
| Tribune du papier (80 rangées) | 5 sièges (3 m) | 2,40 | 12,0 | 0,120 s |
| Notre stade (62 rangées) | 3 sièges | 1,97 | 9,1 | 0,099 s |
| **Notre stade (62 rangées)** | **5 sièges (3 m)** | **3,14** | **14,8** | **0,157 s** |

Avec 5 états actifs, la largeur vaut environ 5 fois l'avance par pas. Pour atteindre la largeur
observée (environ 15 sièges), il faut avancer de 3 sièges par pas : c'est impossible avec R = 3
sièges, car un spectateur à 3 sièges du front ne voit presque aucun voisin debout. Avec R = 3 m =
5 sièges, le stade donne **20,0 sièges/s et 14,8 sièges** avec dt = 0,157 s : les deux cibles du papier
sont atteintes ensemble. C'est la lecture retenue.

### Départ dans un seul sens

Sur notre stade, mettre en réfractaire les sièges juste derrière les initiateurs suffit : aucune
activité en amont dans 8 essais sur 8 (`data/ola_lectures_R.csv`). En départ libre, une vague part
dans chaque sens : avec notre reconstruction des poids, un spectateur placé devant un front qui recule
perçoit encore assez de voisins debout. Le papier annonce que l'anisotropie choisit le sens ; notre
reconstruction ne le reproduit qu'en partie.

### Masse critique

P(N) passe de 0 à 1 en quelques initiateurs (`data/ola_masse_critique.csv`, 128 essais par point,
groupe compact, R = 5 sièges, c = 0,25) :

| | N = 10 | N = 12 | N = 14 | N = 16 | N = 22 | N = 24 | N = 26 |
|---|---|---|---|---|---|---|---|
| Tribune du papier | 0 | 0,29 | 0,99 | 1 | 1 | 1 | 1 |
| Notre stade, perception du papier | 0,66 | 0,99 | 1 | 1 | 1 | 1 | 1 |
| Notre stade, perception latérale | 0 | 0 | 0 | 0 | 0,02 | 0,60 | 0,99 |

N pour P = 0,5 sur la tribune du papier : 12,4 (c = 0,25) ; 13,1 ; 13,7 ; 14,6 ; 15,6 ; 16,9
(c = 0,30). La masse critique croît avec le seuil, comme dans la fig. 1c.

**Écart avec le papier.** La fig. 1c place la transition entre N = 20 et 40 pour c entre 0,25 et 0,30
(lecture des axes, la figure ne donne pas de valeurs). Le modèle tel que reconstruit la place entre 12 et
17 sur la tribune, et à 9,7 sur notre stade. Causes possibles : la forme des poids (reconstruite), la
forme du groupe d'initiateurs (non décrite), le critère de succès (non décrit, ici : front à 100 sièges).
Avec la perception latérale (partie 2), la masse critique sur notre stade monte à **23,5**, dans la
fourchette du papier. Ce n'est pas une preuve que la perception latérale est la bonne explication : la
perception allongée a été choisie pour la forme du front, pas pour la masse critique.

## 2. La ola « comme en vrai »

### Pourquoi la vague partait en arc

Lancée par un petit groupe (30 sièges autour d'un centre), la vague du modèle du papier grandit en
demi-cercle : elle met 4 s à couvrir toute la hauteur de la tribune, et son front est encore à 5 sièges
d'une droite au bout de 2 s. C'est ce que dit le papier (« expands over the entire tribune acquiring its
stable, close to linear shape »), mais ce n'est pas ce que l'on voit dans un stade, où la vague est lancée
par un bloc de tribune qui se lève sur toute sa hauteur.

### Forme du front

Front = siège debout le plus en avant de chaque rangée. On mesure la part des rangées atteintes, l'écart
quadratique moyen à la droite ajustée (en sièges) et l'inclinaison de cette droite par rapport à la
verticale de la tribune. Moyenne sur 8 graines (`data/ola_forme_front.csv`) :

| Lancement, perception | 0,5 s | 2 s | 4 s | 8 s | 15 s |
|---|---|---|---|---|---|
| Petit groupe, papier | 21 %, 1,3 | 71 %, 5,1 | 100 %, 3,6 | 100 %, 1,8, 22° | 100 %, 6,7, 49° |
| Petit groupe, latérale | 31 %, 1,1 | 100 %, 1,7 | 100 %, 0,7 | 100 %, 1,9, 18° | 100 %, 2,4, 20° |
| Bloc, papier | 100 %, 0,4 | 100 %, 0,5 | 100 %, 0,8 | 100 %, 3,2, 33° | 100 %, 6,5, 47° |
| **Bloc, latérale** | **100 %, 0,5** | **100 %, 0,7** | **100 %, 1,3** | **100 %, 2,1, 19°** | **100 %, 2,1, 19°** |

Deux effets distincts :

- **Le lancement en bloc supprime l'arc** : le front est droit dès la première demi-seconde, quelle que soit
  la perception (écart inférieur à un siège).
- **La perception latérale garde le front droit dans les virages.** Les rangées extérieures sont plus
  longues : si chaque rangée avance à la même vitesse en sièges, le haut de la tribune prend du retard et le
  front se couche (47° après 15 s avec le voisinage du papier). En voyant deux fois plus loin en travers des
  rangées, chacun suit davantage ses voisins du dessus et du dessous : l'inclinaison reste vers 20°.

### Calibrage

Perception latérale (κ = 2), participation 95 %, lancement en bloc, premier tour (pas 30 à 180), 8 graines
(`data/ola_calibrage_reel.csv`) : **2,77 sièges par pas**, donc dt = 0,1386 s pour 20 sièges/s. Avec
dt = 0,138 s, la vitesse vaut **20,1 sièges/s**.

**Écart.** La largeur vaut **12,4 sièges** (7,4 m), contre 14,8 avec le modèle du papier : les 5 % de
non-participants ne sont pas comptés debout, et la vague avance un peu moins par pas. Le papier donne
« 6-12 m (~15 seats) » : 7,4 m reste dans la fourchette en mètres, pas dans l'ordre de grandeur en sièges.

### Fatigue

Chaque passage ajoute en moyenne 0,06 au seuil (récupération en 5 minutes). 8 graines, limite de 15 minutes
(`data/ola_fatigue.csv`) : la vague meurt après **3 tours complets dans les 8 cas**, au bout de 166 à 186 s
(176 s en moyenne). Elle ralentit et s'amincit avant de mourir : c'est visible sur les graphiques de vitesse
et de largeur du panneau Mesures.

Le papier ne dit rien de la durée de vie d'une vague ; ces valeurs sont des choix du projet, réglés pour
qu'une vague fasse quelques tours, comme dans les stades filmés. Avec une récupération plus rapide
(2 minutes, essais exploratoires), la vague ne meurt pas : elle s'installe dans un régime plus lent et plus
étroit où chacun récupère entre deux passages.

### Un spectateur seul

Avec les paramètres par défaut, un spectateur seul ne déclenche jamais de vague (test
`tests/ola.test.ts`, 20 graines).
