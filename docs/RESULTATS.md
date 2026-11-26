# Résultats et écarts avec les papiers

Chiffres produits par `npm run exp:ola`, `npm run exp:applause` et `npm run exp:crowd`
(CSV dans `data/`, paramètres en tête de chaque fichier). Graines fixées : les chiffres se
reproduisent à l'identique.

## 1. La ola (Farkas, Helbing, Vicsek 2002)

### Rayon d'interaction : 3 sièges ou 3 mètres ?

La légende de la fig. 1 donne « R=3 » sans unité. Mesures en régime établi, départ dans un seul
sens, c = 0,25 (`data/ola_calibrage.csv`) :

| Disposition | R | Sièges par pas | Largeur (sièges) | dt pour 20 sièges/s |
|---|---|---|---|---|
| Tribune du papier (80 rangées) | 3 sièges | 1,54 | 10,6 | 0,077 s |
| Tribune du papier (80 rangées) | 5 sièges (3 m) | 2,37 | 11,9 | 0,118 s |
| Notre stade (62 rangées) | 3 sièges | 1,98 | 9,2 | 0,099 s |
| **Notre stade (62 rangées)** | **5 sièges (3 m)** | **3,14** | **14,8** | **0,157 s** |

Avec 5 états actifs, la largeur vaut environ 5 fois l'avance par pas. Pour atteindre la largeur
observée (environ 15 sièges), il faut avancer de 3 sièges par pas : c'est impossible avec R = 3
sièges, car un spectateur à 3 sièges du front ne « voit » presque aucun voisin debout
(S ≈ 0,03, bien sous le seuil). Avec R = 3 m = 5 sièges, le stade donne **20,0 sièges/s et
14,8 sièges** avec dt = 0,157 s : les deux cibles du papier sont atteintes ensemble.
C'est la lecture retenue par défaut ; la lecture « 3 sièges » reste disponible dans l'interface.

Le pas de temps calibré (0,157 s) est proche du point de départ du brief (0,15 s).
Sur notre stade, vitesse et largeur oscillent au fil du tour (environ 2,8 à 3,6 sièges par pas,
13 à 18 sièges de large) : la vague s'élargit et accélère dans les virages, où les rangées
extérieures sont plus longues. Les chiffres ci-dessus sont des moyennes sur plusieurs passages.

### Départ dans un seul sens

Sur notre stade, mettre en réfractaire les sièges juste derrière les initiateurs suffit :
aucune activité en amont dans 8 essais sur 8, pour les deux lectures de R (`data/ola_lectures_R.csv`).
Sur la tribune de 80 rangées du papier, le même procédé laisse repartir une vague en arrière :
la vague monte et descend dans les rangées plus vite que les sièges réfractaires ne se rétablissent,
puis contourne la zone réfractaire par le haut et le bas.

**Écart avec le papier.** Avec la reconstruction des poids (1 en amont, w0 = 0,5 en aval), un
spectateur placé devant un front qui recule perçoit encore S ≈ 0,29 à 0,33, au-dessus de la plupart
des seuils : en départ libre, une vague part dans chaque sens (celle qui va vers la gauche est plus
lente et plus étroite). Le papier annonce que l'anisotropie choisit le sens ; notre reconstruction
ne le reproduit qu'en partie (les deux sens n'ont pas la même vitesse, mais les deux survivent).

### Masse critique

P(N) passe de 0 à 1 en quelques initiateurs (`data/ola_masse_critique.csv`, 128 essais par point) :

| Disposition, R = 5 sièges, c = 0,25 | N = 8 | N = 10 | N = 12 | N = 14 | N = 16 |
|---|---|---|---|---|---|
| Tribune du papier | 0 | 0 | 0,28 | 0,98 | 1 |
| Notre stade | 0 | 0,67 | 0,99 | 1 | 1 |

N pour P = 0,5 sur la tribune : 12,4 (c = 0,25) ; 13,0 ; 13,9 ; 14,6 ; 15,5 ; 17,0 (c = 0,30).
La masse critique croît avec le seuil, comme dans la fig. 1c.

**Écart avec le papier.** La fig. 1c place la transition entre N = 20 et 40 pour c entre 0,25 et 0,30
(lecture des axes, la figure ne donne pas de valeurs). Nous la trouvons entre 12 et 17, environ deux fois
plus bas. Avec R = 3 sièges, elle tombe vers N = 5, encore plus loin. Causes possibles : la forme des
poids (reconstruite), la forme du groupe d'initiateurs (non décrite), le critère de succès (non décrit,
ici : front à 100 sièges).

### Un spectateur seul

Avec les paramètres par défaut, un spectateur seul ne déclenche jamais de vague (P = 0 pour N ≤ 8,
test `tests/ola.test.ts`, 20 graines).

## 2. Les applaudissements (Néda et al. 2000)

### Seuils de couplage

La formule de K_c est illisible dans le PDF. Seuils mesurés (`data/applause_seuils.csv`,
q moyen entre 30 et 60 s, critère : q dépasse son niveau à K = 0 de plus de 0,2) :

| Mode | N = 70 | N = 2 000 | Kuramoto, loi normale (N infini) |
|---|---|---|---|
| Mode I (ω = 2π, D = 0,91) | 1,26 | 1,46 | 1,45 |
| Mode II, rapport 2 (simulation du papier) | 0,63 | 0,73 | 0,73 |
| Mode II, rapport 2,5 (mesure du papier) | 0,51 | 0,61 | 0,58 |

Avec N = 2 000, les seuils mesurés retrouvent K_c = √(8/π)·D. Le K = 0,8 du papier tombe bien
entre les deux seuils : pas de synchronie en mode I, synchronie en mode II.

### Stabilité de l'intégration

Méthode de Heun, dt = 0,02 s : l'écart maximal de q entre dt et dt/2 est 0,005 (`data/applause_pas.csv`).

### Protocole du papier (bascule imposée)

Maximum de q pendant le protocole (périodes doublées de 21 à 35 s, retour de 35 à 65 s) :

| N | Rapport 2 | Rapport 2,5 |
|---|---|---|
| 70 (papier) | 0,55 | 0,75 |
| 2 000 | 0,25 | 0,60 |
| 49 331 (notre stade) | 0,06 | 0,35 |

Le scénario du papier est reproduit pour N = 70. Plus la foule est grande, moins la synchronie a le
temps de s'installer pendant les 14 s du plateau : elle part de fluctuations d'ordre 1/√N. Cela va dans
le sens de la discussion du papier (point 2 : pas d'applaudissements rythmés dans les grands concerts).

### Bascule émergente : hypothèse H1 et étude d'ablation

`data/applause_ablation.csv`, 200 s, épisodes comptés quand q dépasse 0,35 puis redescend sous 0,15 :

| Variante | N = 2 000 (3 graines) | N = 49 331 |
|---|---|---|
| H1, telle que décrite dans le brief | 0 épisode | 0 |
| H1 + patience (14 s en mode lent avant de réagir au bruit) | 0 | 0 |
| H1 + imitation de la synchronie perçue (H2a) | 0 | 0 |
| H1 + imitation du mode des voisins | 0 | 0 |
| imitation du mode + patience | 1 épisode (vers 13 à 20 s) | 0 |
| **H2 retenue** : imitation du mode + patience + retour au rythme lent quand le bruit suffit | **2 épisodes** | 1 (vers 107 s) |

**H1 ne produit aucune alternance, ni même de synchronie.** Les bascules individuelles au hasard
mélangent rapides et lents : la dispersion du mélange reste au-dessus du seuil, et ceux qui viennent de
ralentir accélèrent aussitôt puisque le bruit a baissé. Il faut trois ingrédients ensemble :

1. **imitation** : la probabilité de passer en mode lent croît avec la part de voisins déjà lents ;
   la bascule devient collective (imiter q ne suffit pas : q reste faible tant que la foule est mélangée) ;
2. **patience** : on garde le rythme lent 14 s avant de juger le bruit (durée du plateau du protocole) ;
3. **retour au rythme lent** quand le bruit perçu suffit à son envie.

Avec H2, la foule de 2 000 personnes se synchronise vers 15 s, perd le rythme en accélérant, puis le
retrouve quand l'envie retombe, avant de s'arrêter : synchronie, désordre, synchronie, fin. Sur le stade
entier (49 331 personnes), le premier épisode n'a pas le temps de se former et seule la synchronie finale
apparaît. Dans la démo, la barre espace (poids réglable) ou un stade réduit (curseur des rangées)
permettent de voir le premier épisode.

### Régime local avec délai du son

Sur le stade (64 secteurs, délai d/343 m/s, atténuation 1/(1 + (d/15 m)²)), la synchronie globale est
plus faible qu'en champ moyen : 0,13 contre 0,26 pour le protocole, 0,58 contre 0,77 pour H2
(`data/applause_local.csv`).
