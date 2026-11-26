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

## 3. La sortie

### Vomitoire : porte étroite (Helbing, Farkas, Vicsek 2000)

Salle de 15 × 15 m, 200 personnes, porte de 1 m, 3 graines (`data/crowd_debit_vitesse.csv`) :

| Vitesse désirée v0 (m/s) | 0,6 | 0,8 | 1 | 1,2 | 1,5 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|---|---|---|---|
| Débit (personnes/s) | 0,64 | 0,88 | 1,11 | 1,28 | 1,37 | 1,43 | 1,26 | 1,06 | 1,08 |
| Évacuation des 200 personnes (s) | plus de 600 | 327 | 212 | 182 | 163 | 152 | 165 | 188 | 193 |

- **Référence du papier** : 0,73 personne/s pour une porte effective de 1 m à v0 ≈ 0,8 m/s. Nous mesurons
  0,88 personne/s, soit 20 % de plus. Le papier ne précise pas comment la « largeur effective » est définie.
- **« Plus vite, c'est plus lent »** : le débit croît jusqu'à v0 ≈ 2 m/s puis baisse (1,06 à 4 m/s),
  comme dans la fig. 1c,d du papier, où l'optimum se situe vers 1,5 m/s. L'effet est beaucoup plus net
  pour une porte de 0,8 m : 0,69 personne/s à 0,8 m/s, mais 0,45 à 5 m/s.
- Le débit croît plus vite que la largeur de la porte (`data/crowd_debit_porte.csv`) : à 0,8 m/s,
  0,88 personne/s pour 1 m et 2,82 pour 2 m.

Dans la vue, la teinte d'une personne s'éclaircit avec la force de contact qu'elle subit
(termes k·g(r_ij − d_ij) des éq. (2) et (3)) : on voit les arches qui bouchent la porte.

### Coursive : files à contresens (Helbing et Molnár 1995)

**Écart avec le papier sur Δt.** Le papier donne Δt = 2 s (p. 8) dans la portée du pas s_β = v_β Δt
de l'ellipse d'évitement, mais décrit aussi s_β comme « de l'ordre d'une enjambée » (p. 5). Avec 2 s
(2,7 m), notre simulation ne forme pas de files ; avec 0,5 s (0,67 m, une enjambée), elle en forme.
Valeur retenue : 0,5 s.

Indicateur de files (choix du projet) : part des piétons de la même bande latérale (écart en travers
inférieur à 0,4 m) qui vont dans le même sens. 0,5 pour un mélange au hasard, 1 pour des files parfaites.

| Largeur (m), 0,3 piéton/m² | 4 | 6 | 8 | 10 | 12 |
|---|---|---|---|---|---|
| Indicateur, Δt = 0,5 s (retenu) | 0,58 | 0,58 | 0,60 | 0,62 | 0,64 |
| Indicateur, Δt = 2 s (papier) | 0,49 | 0,49 | 0,50 | 0,50 | 0,51 |
| Files comptées, Δt = 0,5 s | 2,1 | 2,9 | 3,7 | 5,3 | 5,8 |
| Files comptées, Δt = 2 s | 2,1 | 2,8 | 3,5 | 4,1 | 4,6 |
| Papier, N(W) = 0,36 W + 0,59 | 2,0 | 2,8 | 3,5 | 4,2 | 4,9 |

**Le nombre de files ne valide rien à lui seul.** Notre comptage (profil latéral moyenné sur 10 s,
bandes de 0,5 m lissées sur 1,5 m, files d'au moins 1 m) retrouve la loi du papier, mais il la
retrouve aussi avec Δt = 2 s, où l'indicateur montre un mélange au hasard. Ce comptage mesure surtout
la largeur des fluctuations ; c'est l'indicateur de files qui prouve la ségrégation. La loi linéaire
N(W) du papier pourrait souffrir du même biais : sa méthode de comptage n'est pas décrite.

Indicateur selon la densité (couloir de 10 m, `data/crowd_files_densite.csv`) :

| Densité (piétons/m²) | 0,1 | 0,2 | 0,3 | 0,5 | 0,7 | 0,9 |
|---|---|---|---|---|---|---|
| Indicateur de files | 0,71 | 0,63 | 0,62 | 0,57 | 0,54 | 0,52 |
| Débit (piétons/s par mètre) | 0,13 | 0,27 | 0,39 | 0,65 | 0,86 | 1,04 |

**Écart avec le papier.** Le papier observe des files « au-dessus d'une densité critique » (légende
de la fig. 2). Chez nous, la ségrégation est la plus nette à faible densité et s'affaiblit quand la
densité augmente. Une cause possible : l'entrée au hasard aux deux bouts du couloir (comme dans le papier)
réinjecte du désordre d'autant plus vite que le débit est grand.
